import { useMemo } from "react";
import { Copy } from "lucide-react";
import type { SystemLogEntry } from "@/application/chat-system-log/chat-system-log-types";
import { Button } from "@/components/ui/button";
import { JsonViewer } from "@/components/ui/json-viewer";
import { useCopyFeedback } from "@/components/ui/copy-feedback";
import { LogTextPreview } from "./LogTextPreview";
import { LogDisclosure } from "./LogDisclosure";
import { diagnosticPresentation, objectValue, type DetailField, type MemoryItem, type Body } from "./system-log-presentation";
const NARRATIVE_FIELD_KEYS = new Set(["话题", "关键词", "召回查询", "任务说明"]);
const splitKeywords = (text: string) => {
  const parts = text.split(/[、,，]+/).map(item => item.trim()).filter(Boolean);
  return parts.length > 1 ? parts : null;
};
export function LogFields({ fields }: { fields: readonly DetailField[] }) {
  return <dl className="system-log-fields">{fields.map(field => <div key={field.key} className="system-log-field min-w-0" data-diagnostic-field={field.key}>
    <dt className="system-log-field-label">{field.label}</dt>
    <dd className="system-log-text system-log-field-value" data-log-reading-anchor>{field.text}</dd>
  </div>)}</dl>;
}
function DiagnosticOverview({ fields }: { fields: readonly DetailField[] }) {
  const meta = fields.filter(field => !NARRATIVE_FIELD_KEYS.has(field.key) && field.text.length <= 24 && !field.text.includes("\n"));
  const narrative = fields.filter(field => !meta.includes(field));
  // Display topic -> keywords -> recall query in natural reading order.
  const order = ["话题", "关键词", "召回查询", "任务说明"];
  const ordered = [...narrative].sort((a, b) => {
    const ai = order.indexOf(a.key), bi = order.indexOf(b.key);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });
  return <div className="system-log-overview">
    {!!meta.length && <dl className="system-log-meta-strip">{meta.map(field => <div key={field.key} className="system-log-meta-item" data-diagnostic-field={field.key}>
      <dt>{field.label}</dt>
      <dd className="system-log-text" data-log-reading-anchor>{field.text}</dd>
    </div>)}</dl>}
    {!!ordered.length && <dl className="system-log-kv-rows">{ordered.map(field => {
      const keywords = field.key === "关键词" ? splitKeywords(field.text) : null;
      return <div key={field.key} className="system-log-kv-row" data-diagnostic-field={field.key}>
        <dt className="system-log-kv-label">{field.label}</dt>
        <dd className="system-log-kv-value min-w-0">
          {keywords ? <div className="system-log-keyword-list" data-log-reading-anchor>{keywords.map((word, index) => <span key={index} className="system-log-keyword-chip">{word}</span>)}</div>
            : field.key === "召回查询" ? <LogTextPreview text={field.text} label="召回查询" />
            : <span className="system-log-text" data-log-reading-anchor>{field.text}</span>}
        </dd>
      </div>;
    })}</dl>}
  </div>;
}
function BodyText({ body }: { body: Body }) {
  return body.kind === "text" ? <LogTextPreview text={body.text} />
    : <span className="text-[11px] text-muted-foreground">{body.kind === "hidden" ? "已隐藏" : body.kind === "empty" ? "正文为空" : "正文未提供"}</span>;
}
function MemoryItems({ list }: { list: { items: readonly MemoryItem[] } }) {
  if (!list.items.length) return <p className="system-log-empty-note">本次未召回记忆</p>;
  return <div className="system-log-memory-list">{list.items.map(item => <div key={item.index} className="system-log-memory" data-memory-index={item.index}>
    <div className="system-log-memory-heading">
      <span className="system-log-memory-meta">
        <span className="system-log-index tabular-nums">{String(item.index + 1).padStart(2, "0")}</span>
        {item.type && <span className="system-log-tag">{item.type}</span>}
      </span>
      {item.scores.find(field => field.key === "score") && <span className="system-log-score" data-diagnostic-field="score">score {item.scores.find(field => field.key === "score")!.text}</span>}
    </div>
    <BodyText body={item.body} />
    {item.scores.some(field => field.key !== "score") && <dl className="system-log-scores">{item.scores.filter(field => field.key !== "score").map(field => <div key={field.key} data-diagnostic-field={field.key}>
      <dt>{field.label}</dt><dd>{field.text}</dd>
    </div>)}</dl>}
  </div>)}</div>;
}
function MemoryList({ title, list, candidate = false }: { title: string; list: { count: number; items: readonly MemoryItem[] }; candidate?: boolean }) {
  return <section className="system-log-section" aria-label={title}>
    {candidate ? <>
      <LogDisclosure title={`${title} · ${list.count} 条`} keepMounted><MemoryItems list={list} /></LogDisclosure>
      <p className="system-log-hint system-log-disclosure-note">候选不代表实际注入 · score 与 vec_sim 为不同评分</p>
    </> : <>
      <h4 className="system-log-section-title"><span>{title}</span><span className="system-log-section-count">{list.count} 条</span></h4>
      <MemoryItems list={list} />
    </>}
  </section>;
}
export function SystemLogDiagnostics({ entry }: { entry: SystemLogEntry }) {
  const view = useMemo(() => diagnosticPresentation(entry.details), [entry.details]);
  const notesHidden = !!view.notes?.length && view.notes.every(note => note.body.kind === "hidden");
  const hasDetails = view.fields.length || view.actual || view.candidates || view.notes?.length || view.metadata !== undefined || view.errorFields.length;
  const copy = useCopyFeedback(useMemo(() => JSON.stringify(entry.details ?? {}, null, 2), [entry.details]));
  return <div className="min-w-0" data-log-diagnostics>
    {!!view.fields.length && <section className="system-log-section" aria-label="本轮诊断"><DiagnosticOverview fields={view.fields} /></section>}
    {view.actual && <MemoryList title="RAG 实际召回" list={view.actual} />}
    {view.candidates && <MemoryList title="RAG 候选评分" list={view.candidates} candidate />}
    {!!view.notes?.length && <section className="system-log-section" aria-label="生活速记">
      <h4 className="system-log-section-title"><span>生活速记</span><span className="system-log-section-count">{view.notes.length} 个时段{notesHidden && " · 正文已隐藏"}</span></h4>
      <div className="system-log-notes-list">
        {view.notes.map(note => <div key={note.index} className={`system-log-note ${note.body.kind === "text" ? "system-log-note-with-body" : ""}`} data-quick-note={note.index}>
          <div className="system-log-note-context system-log-hint">
            {[note.date, note.period, note.range].filter(Boolean).map((value, index) => <span key={index}>{value}</span>)}
            {!note.date && !note.period && !note.range && <span>速记 {note.index + 1}</span>}
          </div>
          {note.body.kind === "text" ? <LogTextPreview text={note.body.text} copyable label={`速记 ${note.index + 1} 正文`} /> : !notesHidden && <BodyText body={note.body} />}
        </div>)}
      </div>
    </section>}
    {view.metadata !== undefined && <section className="system-log-section" aria-label="Provider 返回 metadata">
      <LogDisclosure title="Provider 返回 metadata"><JsonViewer data={view.metadata} label="Provider 返回 metadata" /></LogDisclosure>
    </section>}
    {hasDetails && <div className="system-log-section-footer"><Button variant="ghost" size="xs" className="system-log-copy-btn" onClick={copy} aria-label="复制日志诊断"><Copy className="size-3" aria-hidden="true" />复制诊断</Button></div>}
  </div>;
}
export function SystemLogError({ entry }: { entry: SystemLogEntry }) {
  const { errorFields } = useMemo(() => diagnosticPresentation(entry.details), [entry.details]);
  const details = objectValue(entry.details);
  const source = JSON.stringify({
    ...(entry.error ? { message: entry.error } : {}),
    ...(details?.error_code !== undefined ? { error_code: details.error_code } : {}),
    ...(details?.["安全上游错误"] !== undefined ? { provider_error: details["安全上游错误"] } : {}),
  }, null, 2);
  const copy = useCopyFeedback(source);
  if (!entry.error && !errorFields.length) return null;
  return <section className="system-log-section system-log-error-box" aria-label="错误详情" data-log-error-detail>
    <div className="mb-1.5 flex items-center justify-between gap-2"><h4 className="text-xs font-medium text-destructive-foreground">错误详情</h4><Button variant="ghost" size="xs" className="system-log-copy-btn" onClick={copy} aria-label="复制安全错误详情"><Copy className="size-3" aria-hidden="true" />复制</Button></div>
    {entry.error && <p className="system-log-text mb-1.5 text-xs leading-relaxed text-destructive-foreground" data-log-reading-anchor>{entry.error}</p>}
    {!!errorFields.length && <LogFields fields={errorFields} />}
  </section>;
}
