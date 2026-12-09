import { Copy } from "lucide-react";
import type { JsonValue } from "@/domain/message";
import { Button } from "@/components/ui/button";
import { useCopyFeedback } from "@/components/ui/copy-feedback";
import { JsonViewer } from "@/components/ui/json-viewer";
import { LogDisclosure } from "./LogDisclosure";
import { LogTextPreview } from "./LogTextPreview";
import { objectValue, wireStructure } from "./system-log-presentation";
const leaf = (value: JsonValue) => value === null ? "null" : typeof value !== "object" ? String(value) : undefined;
function Scalar({ name, value }: { name: string; value: JsonValue }) {
  return <div className="min-w-0" data-wire-field={name}>
    <div className="system-log-hint">{name}</div>
    <div className="system-log-text text-xs" data-log-reading-anchor>{leaf(value)}</div>
  </div>;
}
function JsonField({ name, value }: { name: string; value: JsonValue }) {
  return <div data-wire-field={name}><LogDisclosure title={name} keepMounted><JsonViewer data={value} label={name} showCopy={false} defaultMode="raw" /></LogDisclosure></div>;
}
export function WireField({ name, value }: { name: string; value: JsonValue }) {
  if (leaf(value) !== undefined) return <Scalar name={name} value={value} />;
  const object = objectValue(value);
  if (object && Object.values(object).every(item => leaf(item) !== undefined)) return <div className="min-w-0" data-wire-field={name}>
    <div className="system-log-hint">{name}</div>
    <div className="system-log-inline-fields">{Object.entries(object).map(([key, item]) => <Scalar key={key} name={key} value={item} />)}</div>
  </div>;
  return <JsonField name={name} value={value} />;
}
function BlockExtraField({ name, value }: { name: string; value: JsonValue }) {
  const scalarVal = leaf(value);
  if (scalarVal !== undefined) {
    return <span className="system-log-inline-meta" data-wire-field={name}>
      <span className="system-log-inline-meta-key">{name}</span>
      <span data-log-reading-anchor>{scalarVal}</span>
    </span>;
  }
  const object = objectValue(value);
  if (object && Object.values(object).every(item => leaf(item) !== undefined)) {
    return <span className="system-log-inline-meta" data-wire-field={name}>
      <span className="system-log-inline-meta-key">{name}</span>
      {Object.entries(object).map(([key, item]) => <span key={key} className="system-log-inline-meta-pair" data-wire-subfield={key}>
        {key !== "type" && <span className="system-log-inline-meta-subkey">{key}:</span>}
        <span data-log-reading-anchor>{leaf(item)}</span>
      </span>)}
    </span>;
  }
  return <WireField name={name} value={value} />;
}
function Block({ name, value, collapse, copyable = true }: { name: string; value: JsonValue; collapse: boolean; copyable?: boolean }) {
  const row = objectValue(value);
  if (!row) return <Content name={name} value={value} collapse={collapse} copyable={copyable} />;
  if (typeof row.text === "string" && (row.type === undefined || row.type === "text")) {
    const extras = Object.entries(row).filter(([key, item]) => key !== "text" && !(key === "type" && item === "text"));
    return <div className="system-log-text-block" data-wire-block={name}>
      <LogTextPreview text={row.text} label={name} copyable={copyable} collapse={collapse} />
      {!!extras.length && <div className="system-log-block-extras">{extras.map(([key, item]) => <BlockExtraField key={key} name={key} value={item} />)}</div>}
    </div>;
  }
  const source = objectValue(row.source) ?? objectValue(row.inlineData) ?? objectValue(row.inline_data) ?? objectValue(objectValue(row.image_url)?.url);
  const metadata = source && Object.entries(source).filter(([key, value]) => ["media_type", "mime_type", "mimeType", "estimated_bytes", "_capture"].includes(key) && leaf(value) !== undefined);
  return <div className="system-log-content-block" data-wire-block={name}>
    <div className="system-log-hint system-log-text">{wireStructure(value)}{metadata?.map(([key, value]) => ` · ${key}: ${leaf(value)}`).join("")}</div>
    {row.type === "tool_result" && typeof row.content === "string" && <LogTextPreview text={row.content} label={name} copyable={copyable} collapse={collapse} />}
    <LogDisclosure title={`原始内容块 · ${name}`} keepMounted><JsonViewer data={value} label={name} showCopy={false} defaultMode="raw" /></LogDisclosure>
  </div>;
}
function Content({ name, value, collapse = true, copyable = true }: { name: string; value: JsonValue; collapse?: boolean; copyable?: boolean }) {
  if (typeof value === "string") return <div data-wire-field={name}><LogTextPreview text={value} label={name} copyable={copyable} collapse={collapse} /></div>;
  if (!Array.isArray(value) || value.length > 100) return <WireField name={name} value={value} />;
  return <div data-wire-field={name} className="system-log-content-blocks">{value.map((block, index) => <Block key={index} name={`${name}[${index}]`} value={block} collapse={collapse} copyable={copyable} />)}</div>;
}
export function WireSystem({ name, value }: { name: string; value: JsonValue }) {
  const row = objectValue(value);
  return row && Array.isArray(row.parts) ? <div>{Object.entries(row).map(([key, item]) => key === "parts" ? <Content key={key} name={key} value={item} collapse={false} /> : <WireField key={key} name={key} value={item} />)}</div>
    : <Content name={name} value={value} collapse={false} />;
}
const roleTone = (role: string) => {
  const normalized = role.toLowerCase();
  if (normalized === "user") return "user";
  if (normalized === "assistant" || normalized === "model") return "assistant";
  if (normalized === "system" || normalized === "developer") return "system";
  if (normalized === "tool" || normalized === "function") return "tool";
  return "other";
};
function singleTextCopy(row: { readonly [key: string]: JsonValue }): { key: string; label: string; text: string } | null {
  for (const key of ["content", "parts"] as const) {
    const value = row[key];
    if (typeof value === "string") return { key, label: key, text: value };
    if (Array.isArray(value) && value.length === 1) {
      const only = objectValue(value[0]);
      if (only && typeof only.text === "string" && (only.type === undefined || only.type === "text")) {
        return { key, label: `${key}[0]`, text: only.text };
      }
    }
  }
  return null;
}
function MessageCopyButton({ text, label }: { text: string; label: string }) {
  const copy = useCopyFeedback(text);
  return <Button size="xs" variant="ghost" className="system-log-copy-btn system-log-message-copy" onClick={copy} aria-label={`复制 ${label}`}><Copy className="size-3" aria-hidden="true" />复制</Button>;
}
export function WireMessage({ name, value, index }: { name: string; value: JsonValue; index: number }) {
  const row = objectValue(value);
  if (!row) return <div data-wire-message={index}><Content name={`${name}[${index}]`} value={value} /></div>;
  const roleLabel = typeof row.role === "string" ? row.role : "role 未提供";
  const hoistedCopy = singleTextCopy(row);
  return <article className="system-log-message" data-wire-message={index}>
    <div className="system-log-message-bar">
      <h5 className="system-log-message-heading">
        <span className="system-log-index tabular-nums">{String(index + 1).padStart(2, "0")}</span>
        <span className="system-log-heading-sep" aria-hidden="true"> · </span>
        <span className="system-log-role" data-role={roleTone(roleLabel)}>{roleLabel}</span>
      </h5>
      {hoistedCopy && <MessageCopyButton text={hoistedCopy.text} label={hoistedCopy.label} />}
    </div>
    {Object.entries(row).filter(([key]) => key !== "role").map(([key, item]) => key === "content" || key === "parts"
      ? <Content key={key} name={key} value={item} copyable={hoistedCopy?.key !== key} />
      : key === "tool_calls" ? <WireTools key={key} name={key} value={item} /> : <WireField key={key} name={key} value={item} />)}
  </article>;
}
export function WireMessages({ name, value }: { name: string; value: JsonValue }) {
  const showWireName = name.toLowerCase() !== "messages";
  if (!Array.isArray(value) || value.length > 200) {
    return <>
      <h4 className="system-log-section-title"><span>Messages</span>{showWireName && <span className="system-log-section-count">{name}</span>}</h4>
      <JsonField name={name} value={value} />
    </>;
  }
  const earlier = Math.max(0, value.length - 5);
  const systems = value.slice(0, earlier).filter(item => ["system", "developer"].includes(String(objectValue(item)?.role))).length;
  return <div data-wire-messages>
    <div className="system-log-messages-header">
      <h4 className="system-log-section-title mb-0">
        <span>Messages</span>
        <span className="system-log-section-count">{value.length} 条</span>
        {showWireName && <span className="system-log-section-count">{name}</span>}
      </h4>
      {earlier > 0 && <span className="system-log-hint">默认展示最近 5 条</span>}
    </div>
    {earlier > 0 && <LogDisclosure title={`展开较早的 ${earlier} 条消息${systems ? `（含 ${systems} 条 system / developer）` : ""}`} className="system-log-earlier-messages" keepMounted>
      <div className="system-log-message-list">{value.slice(0, earlier).map((message, index) => <WireMessage key={index} name={name} value={message} index={index} />)}</div>
    </LogDisclosure>}
    <div className="system-log-message-list">{value.slice(earlier).map((message, index) => <WireMessage key={index + earlier} name={name} value={message} index={index + earlier} />)}</div>
  </div>;
}
function ToolFields({ value }: { value: { readonly [key: string]: JsonValue } }) {
  return <div className="space-y-1">{Object.entries(value).map(([key, item]) => key === "function" && objectValue(item)
    ? <div key={key} data-wire-field={key}><div className="system-log-hint">function</div><ToolFields value={objectValue(item)!} /></div>
    : key === "functionDeclarations" && Array.isArray(item) ? <WireTools key={key} name={key} value={item} /> : <WireField key={key} name={key} value={item} />)}</div>;
}
export function WireTools({ name, value }: { name: string; value: JsonValue }) {
  if (!Array.isArray(value) || value.length > 100) return <JsonField name={name} value={value} />;
  return <div>{value.map((tool, index) => {
    const row = objectValue(tool); if (!row) return <WireField key={index} name={`${name}[${index}]`} value={tool} />;
    const fn = objectValue(row.function); const label = row.name ?? fn?.name ?? row.type ?? (Array.isArray(row.functionDeclarations) ? `${row.functionDeclarations.length} functionDeclarations` : undefined);
    return <LogDisclosure key={index} title={`${String(index + 1).padStart(2, "0")}${typeof label === "string" ? ` · ${label}` : ""}`} keepMounted><ToolFields value={row} /></LogDisclosure>;
  })}</div>;
}
