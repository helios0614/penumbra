import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import type { MainConfiguration } from "@/domain/runtime";
import type { ModelDraft } from "./useMainModelSelectionDraft";
import { Button } from "@/components/ui/button";
import { AppSelect } from "@/components/ui/app-select";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/components/ui/toast";
import { ModelDiscoveryPopover } from "@/components/settings/connections/ModelDiscovery";

export interface ModelSelectionEditor {
  readonly draft: ModelDraft; readonly pending: boolean; readonly notice: string | null;
  readonly dirty: boolean; readonly locked: boolean; readonly complete: boolean;
  change(patch: Partial<ModelDraft>): ModelDraft | null;
  commit(value?: ModelDraft): void;
  refresh(): Promise<unknown>;
}
const protocolName = (value: string) => ({ openai_chat_completions: "OpenAI", anthropic_messages: "Anthropic" })[value] ?? "其他协议";
const quickKey = (connectionId: string | undefined, model: string) => JSON.stringify([connectionId, model]);
const modelLabel = (model: string, connection: string) => <span className="grid min-w-0 gap-0.5 text-left">
  <span data-model-name title={model} className="whitespace-normal break-words [overflow-wrap:anywhere]">{model || "填写模型名称"}</span>
  <span data-connection-name title={connection} className="whitespace-normal break-words text-xs font-normal text-muted-foreground [overflow-wrap:anywhere]">{connection}</span>
</span>;

/** Shared presentation; callers own selection, persistence and draft policy. */
export function ModelSelectionPanel({ configuration, ownerId, editor, canSave, canRefresh, needsRecovery,
  recoveryMessage, description, sourceLabel, diagnostic = configuration?.diagnostic ?? null, explicitSave = false, allowSaveUnchanged = false, onCancel, onManageConnections }: {
  readonly configuration: MainConfiguration | null | undefined; readonly ownerId: string | null;
  readonly editor: ModelSelectionEditor; readonly canSave: boolean; readonly canRefresh: boolean;
  readonly needsRecovery: boolean; readonly recoveryMessage: string; readonly description: string;
  readonly diagnostic?: string | null; readonly sourceLabel?: string; readonly explicitSave?: boolean; readonly allowSaveUnchanged?: boolean; readonly onCancel?: () => void;
  readonly onManageConnections?: () => void;
}) {
  const { draft } = editor;
  const toast = useToast(`model-selection:${ownerId ?? "default"}`);
  const lastToastedNotice = useRef<string | null>(null);
  const transientNotice = editor.notice && !editor.dirty ? editor.notice.replace(/协议/g, "接口格式") : null;
  useEffect(() => {
    if (transientNotice && transientNotice !== lastToastedNotice.current) {
      toast.show({
        type: transientNotice.includes("无法") ? "error" : transientNotice.includes("刷新") ? "info" : "success",
        text: transientNotice,
        dedupeKey: `model-selection:${ownerId ?? "default"}`,
      });
    }
    lastToastedNotice.current = transientNotice;
  }, [transientNotice, ownerId, toast]);
  const [advanced, setAdvanced] = useState(false);
  const composing = useRef(false);
  const modelInputId = useId();
  const connections = configuration?.connections ?? [];
  const selectedConnection = connections.find(({ id }) => id === draft.connectionId);
  const saved = configuration?.selection;
  const savedConnection = connections.find(({ id }) => id === saved?.connectionId);
  const connectionName = savedConnection?.name || "当前连接不可用";
  const connectionOptions = connections.map((item) => ({ value: item.id,
    label: `${item.name}${!item.enabled ? " · 已停用" : !item.credentialConfigured ? " · 尚未配置凭据" : ""}` }));
  if (draft.connectionId && !connections.some(({ id }) => id === draft.connectionId)) {
    connectionOptions.unshift({ value: draft.connectionId, label: "已保存的连接（当前不可用）" });
  }
  const quickOptions = connections.map((item) => ({ value: quickKey(item.id, item.defaultModel ?? ""),
    label: modelLabel(item.defaultModel ?? "", `${item.name}${!item.enabled ? " · 已停用" : !item.credentialConfigured ? " · 尚未配置凭据" : ""}`) }));
  const savedKey = saved ? quickKey(saved.connectionId, saved.model) : "";
  // A custom literal or unavailable saved connection stays visible without inventing a fallback.
  if (saved && !quickOptions.some(({ value }) => value === savedKey)) {
    quickOptions.unshift({ value: savedKey, label: modelLabel(saved.model, connectionName) });
  }
  const draftKey = quickKey(draft.connectionId, draft.model);
  if (editor.dirty && !quickOptions.some(({ value }) => value === draftKey)) {
    quickOptions.unshift({ value: draftKey, label: modelLabel(draft.model, connections.find(({ id }) => id === draft.connectionId)?.name || "当前连接不可用") });
  }
  // Server-wide choices only. Changing a connection never infers or clears the protocol.
  const protocols = [...(configuration?.allowedProtocols ?? [])];
  if (draft.protocol && !protocols.includes(draft.protocol)) protocols.unshift(draft.protocol);
  const selectConnection = (id: string) => {
    const next = editor.change({ connectionId: id, model: connections.find((item) => item.id === id)?.defaultModel ?? "" });
    if (next) {
      if (!next.model.trim() || !next.protocol.trim()) setAdvanced(true);
      if (!explicitSave) editor.commit(next);
    }
  };
  const controlsLocked = editor.locked || !configuration || !canSave;

  return <ScrollArea className="chat-model-scroll"><section className="min-w-0 space-y-3 p-3 text-sm leading-5" aria-label="模型选择">
    <header className="flex items-center justify-between gap-2">
      <h2 className="font-medium">{ownerId ? editor.dirty && !explicitSave ? "切换模型" : "当前模型" : "新会话默认（只读）"}</h2>
      {onManageConnections && <Button type="button" variant="ghost" size="compact"
        className="-mr-2 h-7 min-h-7 px-2 text-xs text-muted-strong hover:bg-ai/8 hover:text-foreground"
        onClick={onManageConnections} aria-label="管理 API 与连接" title="前往 API 与连接">
        API 与连接<ArrowUpRight className="size-3.5" aria-hidden="true" />
      </Button>}
    </header>
    {!advanced && (ownerId ? <AppSelect surface="translucent" controlSize="comfortable" ariaLabel="切换模型"
      className="chat-model-picker text-sm" contentClassName="chat-model-options text-sm"
      options={quickOptions} placeholder="选择模型" value={editor.dirty ? draftKey : savedKey} disabled={controlsLocked}
      onValueChange={(key) => {
        const connection = connections.find((item) => quickKey(item.id, item.defaultModel ?? "") === key);
        if (connection) selectConnection(connection.id);
        else if (key === savedKey && saved?.connectionId) {
          const next = editor.change({ connectionId: saved.connectionId, model: saved.model });
          if (next && !explicitSave) editor.commit(next);
        }
      }} /> : <p className="break-words [overflow-wrap:anywhere]">{saved?.model ?? "尚未选择"}<span className="mt-1 block text-xs text-muted-foreground">{connectionName}</span></p>)}
    {sourceLabel && <p className="text-xs text-muted-strong">{sourceLabel}</p>}
    {!advanced && editor.dirty && <p data-confirmed-model className="truncate text-xs text-muted-foreground" title={`${saved?.model ?? "尚未选择"} · ${connectionName}`}>当前：{saved?.model ?? "尚未选择"} · {connectionName}</p>}
    {editor.pending && <p role="status" className="text-xs text-muted-strong">正在切换并确认…</p>}
    {!advanced && editor.dirty && !editor.pending && !editor.notice && <p className="text-xs text-muted-foreground">选择尚未应用，请继续手动调整。</p>}
    {editor.notice && editor.dirty && <p role="status" className="break-words text-xs text-muted-strong">{editor.notice.replace(/协议/g, "接口格式")}</p>}
    {needsRecovery && <p role="status" className="text-xs text-muted-strong">{recoveryMessage.replace(/协议/g, "接口格式")}</p>}
    {ownerId && <details open={advanced} onToggle={(event) => setAdvanced(event.currentTarget.open)} className="text-muted-strong">
      <summary className="w-fit cursor-pointer rounded-sm text-xs">{advanced ? "收起详情" : "手动调整"}</summary>
      {advanced && <div className="mt-3 space-y-3">
        <label className="grid gap-1.5 text-xs">连接
          <AppSelect surface="translucent" controlSize="comfortable" ariaLabel="连接" className="text-sm" contentClassName="chat-model-options text-sm"
            options={connectionOptions} placeholder="请选择连接" value={draft.connectionId} disabled={controlsLocked} onValueChange={selectConnection} />
        </label>
        <div className="grid gap-1.5">
          <label htmlFor={modelInputId} className="text-xs">模型名称</label>
          <div className="flex min-w-0 items-stretch gap-2">
            <div className="min-w-0 flex-1">
              <Input id={modelInputId} surface="translucent" controlSize="comfortable" className="text-sm" value={draft.model} disabled={controlsLocked}
                autoComplete="off" autoCapitalize="none" spellCheck={false}
                onChange={(event) => { editor.change({ model: event.target.value }); }}
                onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
                onBlur={() => { if (!explicitSave && !composing.current) editor.commit(); }}
                onKeyDown={(event) => {
                  if (!explicitSave && event.key === "Enter" && !composing.current && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
                    event.preventDefault(); editor.commit();
                  }
                }} placeholder="输入模型名称" />
            </div>
            <ModelDiscoveryPopover
              key={selectedConnection?.id ?? "none"}
              connection={selectedConnection}
              value={draft.model}
              disabled={controlsLocked}
              onSelect={(model) => {
                const next = editor.change({ model });
                if (next && !explicitSave) editor.commit(next);
              }}
            />
          </div>
        </div>
        {selectedConnection?.transport && selectedConnection.transport !== "direct" && <p className="text-xs text-muted-foreground">此接入方式暂不支持获取模型，仍可手动输入。</p>}
        {!draft.model.trim() && <p className="text-xs text-muted-foreground">此连接没有默认模型，请填写模型名称。</p>}
        <label className="grid gap-1.5 text-xs">接口格式
          <AppSelect surface="translucent" controlSize="comfortable" ariaLabel="接口格式" className="text-sm" contentClassName="chat-model-options text-sm"
            value={draft.protocol} options={protocols.map((value) => ({ value, label: protocolName(value) }))}
            placeholder="请选择接口格式" disabled={controlsLocked} onValueChange={(protocol) => {
              const next = editor.change({ protocol }); if (next && !explicitSave) editor.commit(next);
            }} />
        </label>
        {!explicitSave && editor.dirty && <p className="text-xs text-muted-foreground">编辑完成后自动应用。</p>}
        {!explicitSave && diagnostic && <div className="space-y-1 break-all text-xs text-muted-foreground">
          {saved && <dl className="grid gap-1"><dt>协议</dt><dd>{saved.protocol ? protocolName(saved.protocol) : "兼容格式"}</dd></dl>}
        </div>}
      </div>}
    </details>}
    {!explicitSave && (needsRecovery || (editor.dirty && editor.notice)) && <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="compact" disabled={editor.pending || editor.locked || !canRefresh} onClick={() => { void editor.refresh(); }}>刷新状态</Button>
      {editor.dirty && editor.notice && <Button type="button" variant="outline" size="compact"
        disabled={editor.pending || editor.locked || !editor.complete || !canSave} onClick={() => editor.commit()}>重试切换</Button>}
    </div>}
    {explicitSave && <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="outline" size="compact" disabled={editor.pending || !canRefresh} onClick={() => void editor.refresh()}>刷新状态</Button>
      <Button type="button" variant="ghost" size="compact" disabled={editor.pending} onClick={() => { onCancel?.(); setAdvanced(false); }}>取消修改</Button>
      <Button type="button" size="compact" disabled={controlsLocked || (!editor.dirty && !allowSaveUnchanged) || !editor.complete} onClick={() => editor.commit()}>{editor.pending ? "正在保存…" : "保存模型"}</Button>
    </div>}
    {ownerId && <p className="text-xs leading-5 text-muted-foreground">{description}</p>}
  </section></ScrollArea>;
}
