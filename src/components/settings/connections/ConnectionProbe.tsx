import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DialogBody, DialogFooter } from "@/components/ui/dialog";
import { AppSelect } from "@/components/ui/app-select";
import { streamConnectionTest, testConnection } from "@/domain/registry/registry-client";
import { PROBE_PROTOCOLS, RegistryError, validLiteral, type Connection, type ProbeProtocol, type ProbeResult } from "@/domain/registry/registry-types";
import { protocolName } from "@/domain/registry/feature-bindings";

const modes = [
  { value: "nonstream", label: "非流式" },
  { value: "stream", label: "流式" },
] as const;
type ProbeMode = typeof modes[number]["value"];
type Entry = {
  input: string;
  protocol: ProbeProtocol;
  model: string;
  mode: ProbeMode;
  partial?: string;
  result?: ProbeResult;
  error?: RegistryError;
};
export function ConnectionProbe({ connection, onClose }: { connection: Connection; onClose?: () => void }) {
  const [protocol, setProtocol] = useState<ProbeProtocol>("anthropic_messages");
  const [model, setModel] = useState(connection.default_model ?? "");
  const [prompt, setPrompt] = useState("你好");
  const [mode, setMode] = useState<ProbeMode>("nonstream");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [streaming, setStreaming] = useState<Entry | null>(null);
  const [loading, setLoading] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => { active.current?.abort(); active.current = null; }, []);
  const clear = () => {
    active.current?.abort(); active.current = null;
    setLoading(false); setPrompt(""); setEntries([]); setStreaming(null);
  };
  const send = async () => {
    if (active.current) return;
    const controller = new AbortController(); active.current = controller; setLoading(true);
    let entry: Entry = { input: prompt, protocol, model: model.trim(), mode };
    try {
      if (mode === "stream") {
        setStreaming(entry);
        const result = await streamConnectionTest(connection.id, protocol, model, {
          signal: controller.signal,
          onDelta: chunk => {
            if (active.current !== controller) return;
            entry = { ...entry, partial: (entry.partial ?? "") + chunk };
            setStreaming(entry);
          },
        }, prompt);
        entry = { ...entry, result };
      } else {
        entry.result = await testConnection(connection.id, protocol, model, { signal: controller.signal }, prompt);
      }
    }
    catch (error) { entry = { ...entry, error: error instanceof RegistryError ? error : new RegistryError("unknown") }; }
    if (active.current !== controller || controller.signal.aborted) return;
    active.current = null;
    setEntries(previous => [...previous, entry]); setStreaming(null); setLoading(false);
  };
  const unsupported = connection.transport !== "direct" && protocol !== "anthropic_messages";
  const unavailable = !connection.enabled || !connection.credential.configured;
  return <><DialogBody className="space-y-4">
    <div className="grid gap-2"><p className="text-xs font-medium text-muted-strong">本次协议</p>
      <AppSelect surface="translucent" controlSize="comfortable" className="text-sm text-foreground" contentClassName="text-sm" ariaLabel="本次协议" value={protocol} options={PROBE_PROTOCOLS.map(value => ({ value, label: protocolName(value) }))}
        onValueChange={setProtocol} />
    </div>
    <label className="grid gap-2 text-xs font-medium text-muted-strong"><span>测试模型（可手填）</span>
      <Input surface="translucent" controlSize="comfortable" aria-label="测试模型" value={model} onChange={event => setModel(event.target.value)} />
    </label>
    <div className="grid gap-2"><p className="text-xs font-medium text-muted-strong">响应方式</p>
      <AppSelect surface="translucent" controlSize="comfortable" className="text-sm text-foreground" contentClassName="text-sm"
        ariaLabel="响应方式" value={mode} options={modes} onValueChange={setMode} />
    </div>
    <p className="text-xs leading-relaxed text-muted-foreground">每次发送一条独立文本请求。关闭弹窗后清除记录。取消请求后，上游仍可能继续执行或计费。</p>
    {unsupported && <p className="rounded-xl bg-warning/10 px-3 py-2 text-xs text-warning-foreground">当前接入方式仅支持 Anthropic 协议。</p>}
    {unavailable && <p className="rounded-xl bg-warning/10 px-3 py-2 text-xs text-warning-foreground">请先启用连接并配置 Key。</p>}
    <label className="grid gap-2 text-xs font-medium text-muted-strong"><span>测试内容</span>
      <Textarea aria-label="测试内容" surface="translucent" controlSize="comfortable" className="max-h-48 min-h-24 resize-y overflow-y-auto" value={prompt} onChange={event => setPrompt(event.target.value)} />
    </label>
    {[...prompt].length > 10000 && <p role="alert" className="text-xs text-destructive-foreground">测试内容不能超过 10000 个字符。</p>}
    <div aria-label="临时测试记录" className="space-y-3">
      {(streaming ? [...entries, streaming] : entries).map((entry, index) => <section key={index} aria-label={`测试记录 ${index + 1}`} className="min-w-0 space-y-3 rounded-xl border border-border-strong/40 bg-background/20 p-3 text-sm [overflow-wrap:anywhere]">
        <p className="text-xs text-muted-foreground">{protocolName(entry.protocol)} · {entry.model} · {entry.mode === "stream" ? "流式" : "非流式"}</p>
        <div><p className="mb-1 text-xs text-muted-foreground">输入内容</p><p className="whitespace-pre-wrap">{entry.input}</p></div>
        {(entry.partial || entry.result) &&
          <div><p className="mb-1 text-xs text-muted-foreground">输出内容</p><p className="whitespace-pre-wrap">{entry.result?.content || entry.partial || "（空响应）"}</p></div>}
        {entry.error && <p role="alert" className="whitespace-pre-wrap text-xs text-destructive-foreground">{entry.error.status > 0 ? `HTTP ${entry.error.status} · ` : ""}{entry.error.code}：{entry.error.message}{entry.error.safeMessage ? `\n${entry.error.safeMessage}` : ""}</p>}
        {entry.result &&
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-primary-ink"><span>Input Tokens：{entry.result.input_tokens ?? "未返回"}</span><span>Output Tokens：{entry.result.output_tokens ?? "未返回"}</span></p>}
      </section>)}
    </div>
  </DialogBody><DialogFooter><Button variant="ghost" onClick={() => { clear(); onClose?.(); }}>关闭</Button>
    <Button variant="outline" onClick={clear}>清空</Button>
    <Button loading={loading} disabled={loading || unavailable || unsupported || !validLiteral(model) || !prompt.trim() || [...prompt].length > 10000}
      onClick={() => { void send(); }}>发送</Button>
  </DialogFooter></>;
}
