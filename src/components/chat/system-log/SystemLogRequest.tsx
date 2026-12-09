import { useMemo, useState } from "react";
import { Copy } from "lucide-react";
import type { RequestSnapshot } from "@/application/chat-system-log/chat-system-log-types";
import { Button } from "@/components/ui/button";
import { useCopyFeedback } from "@/components/ui/copy-feedback";
import { JsonViewer } from "@/components/ui/json-viewer";
import { LogDisclosure } from "./LogDisclosure";
import { LogViewSwitch } from "./LogViewSwitch";
import { objectValue, requestParameters, requestPresentation, wireStructure } from "./system-log-presentation";
import { WireField, WireMessages, WireSystem, WireTools } from "./SystemLogWire";
const compactPreview = (text: string) => text.replace(/\s+/g, " ").trim();
const sectionDisclosureTitle = (kind: "system" | "tools", count: number, name: string) => {
  const base = kind === "system" ? `System · ${count} 块` : `Tools · ${count} 项`;
  const canonical = kind === "system" ? "system" : "tools";
  return name.toLowerCase() === canonical ? base : `${base} · ${name}`;
};
export function SystemLogRequestBody({ request }: { request: RequestSnapshot }) {
  const [allowLarge, setAllowLarge] = useState(false);
  const view = useMemo(() => requestPresentation(request.payloadJson, allowLarge), [request.payloadJson, allowLarge]);
  const parameters = useMemo(() => view.kind === "grouped" ? requestParameters(view.sections.filter(section => section.kind === "parameters").flatMap(section => section.entries), request.protocol) : null, [view, request.protocol]);
  const copy = useCopyFeedback(request.payloadJson);
  const modelField = parameters?.groups.find(group => group.label === "生成参数" && group.fields.length === 1 && group.fields[0].path === "model")?.fields[0];
  const parameterGroups = parameters?.groups.filter(group => !(modelField && group.label === "生成参数")) ?? [];
  return <div className="min-w-0" data-private-request-body>
    <LogViewSwitch label="请求阅读方式" className="system-log-mode-switch" action={<Button size="xs" variant="ghost" className="system-log-copy-btn" onClick={copy} aria-label="复制安全请求投影"><Copy className="size-3" aria-hidden="true" />复制完整 JSON</Button>} views={[
      { id: "grouped", label: "分组", content: <>
      {view.kind === "deferred" ? <div className="system-log-deferred-notice"><span>请求较大，按需加载分组。</span><Button size="xs" variant="outline" onClick={() => setAllowLarge(true)}>加载分组</Button></div>
        : view.kind === "raw" ? <JsonViewer rawText={request.payloadJson} label="安全请求投影" showCopy={false} defaultMode="raw" /> : <>
          {parameters && (!!modelField || !!parameterGroups.length || !!parameters.other.length) && <section className="system-log-section" aria-label="生成参数" data-wire-section="parameters">
            {(!!modelField || !!parameterGroups.length) && <div className="system-log-parameters-panel">
              {modelField && <dl className="system-log-param-model-row"><div data-parameter-path={modelField.path} title={modelField.path}>
                <dt>{modelField.label}</dt>
                <dd className="system-log-text" data-log-reading-anchor>{modelField.value === null ? "null" : String(modelField.value)}</dd>
              </div></dl>}
              {!!parameterGroups.length && <div className="system-log-parameter-grid">
                {parameterGroups.map(group => <div key={group.label} className="system-log-parameter-group">
                  <h4 className="system-log-parameter-group-title">{group.label}</h4>
                  <dl className="system-log-parameter-fields">{group.fields.map(field => <div key={field.path} data-parameter-path={field.path} title={field.path}>
                    <dt>{field.label}</dt><dd className="system-log-text" data-log-reading-anchor>{field.value === null ? "null" : String(field.value)}</dd>
                  </div>)}</dl>
                </div>)}
              </div>}
            </div>}
            {!!parameters.other.length && <LogDisclosure title="其他请求字段" className="mt-1.5" keepMounted>
              <div className="space-y-1.5">{parameters.other.map(([name, value]) => <WireField key={name} name={name} value={value} />)}</div>
            </LogDisclosure>}
          </section>}
          {view.sections.filter(section => section.kind !== "parameters").flatMap(section => section.entries.map(([name, value]) => {
            const count = Array.isArray(value) ? value.length : Array.isArray(objectValue(value)?.parts) ? (objectValue(value)!.parts as unknown[]).length : 1;
            const tools = Array.isArray(value) ? value.slice(0, 4).map(tool => { const row = objectValue(tool); return row?.name ?? objectValue(row?.function)?.name ?? row?.type; }).filter(item => typeof item === "string").join(" · ") : wireStructure(value);
            return <section key={name} className="system-log-section" data-wire-section={name}>
              {section.kind === "messages" ? <WireMessages name={name} value={value} /> : <LogDisclosure title={sectionDisclosureTitle(section.kind === "system" ? "system" : "tools", count, name)} keepMounted
                preview={<p className="system-log-hint system-log-disclosure-preview">{compactPreview(section.kind === "system" ? wireStructure(value) : tools)}</p>}>
                {section.kind === "system" ? <WireSystem name={name} value={value} /> : <WireTools name={name} value={value} />}
              </LogDisclosure>}
            </section>;
          }))}
        </>}
      </> },
      { id: "json", label: "原始 JSON", content: <JsonViewer rawText={request.payloadJson} label="安全请求投影" showCopy={false} defaultMode="raw" /> },
    ]} />
  </div>;
}
const requestLabel = (request: RequestSnapshot, ordinal: number) => `${String(ordinal).padStart(2, "0")} · ${new Date(request.time).toLocaleTimeString("zh-CN", { hour12: false })} · ${request.model || "模型未提供"}${request.source ? ` · ${request.source}` : ""}`;
export function SystemLogRequest({ request }: { request: RequestSnapshot }) {
  return <div className="system-log-request" data-request-id={request.id}>
    {!request.complete && <p role="status" className="system-log-warning-banner">未完整捕获：{request.limitations.join("、") || "内容受限"}</p>}
    <SystemLogRequestBody request={request} />
    <LogDisclosure title="请求辅助信息" className="system-log-request-meta" keepMounted>
      <dl>
        <div><dt>协议</dt><dd className="system-log-text">{request.protocol.toUpperCase()}</dd></div>
        <div><dt>捕获阶段</dt><dd className="system-log-text">{request.stage}</dd></div>
        {request.endpoint && <div><dt>请求 URL</dt><dd className="system-log-text">{request.endpoint}</dd></div>}
      </dl>
    </LogDisclosure>
  </div>;
}
export function SystemLogRequests({ requests }: { requests: readonly RequestSnapshot[] }) {
  return <section aria-label="本次模型请求">
    {requests.length === 1 ? <div className="system-log-single-request-header">
      <h4 className="system-log-section-title mb-0"><span>Provider 请求</span></h4>
      <span className="system-log-request-caption system-log-text">{requestLabel(requests[0], 1)}</span>
    </div> : <h4 className="system-log-section-title"><span>Provider 请求</span><span className="system-log-section-count">{requests.length} 次</span></h4>}
    <LogViewSwitch label="选择 Provider 请求" className="system-log-request-switch" views={requests.map((request, index) => ({
      id: request.id, label: requestLabel(request, index + 1), content: <SystemLogRequest request={request} />,
    }))} />
  </section>;
}
