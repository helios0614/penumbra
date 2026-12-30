import { useEffect, useState } from "react";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { readProxyServiceStatus, type ProxyServiceStatus } from "@/domain/proxy-service/proxy-service-client";
import { cn } from "@/lib/utils";

const unknown: ProxyServiceStatus = { state: "unknown", url: null };
const descriptions = {
  healthy: { label: "健康", color: "text-success" },
  warning: { label: "预警", color: "text-warning" },
  fault: { label: "异常", color: "text-error" },
  unknown: { label: "未知", color: "text-muted-foreground" },
};

export function ProxyServiceEntry() {
  const [status, setStatus] = useState(unknown);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const value = await readProxyServiceStatus(controller.signal);
        if (!controller.signal.aborted) setStatus(value);
      } catch {
        if (!controller.signal.aborted) setStatus(previous => ({ ...previous, state: "unknown" }));
      }
    };
    void load();
    const interval = setInterval(load, 30_000);
    return () => {
      controller.abort();
      clearInterval(interval);
    };
  }, []);

  const state = descriptions[status.state];
  const contents = <>
    <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
    <span className="min-w-0 flex-1 font-medium">代理服务</span>
    <span className={cn("text-xs", state.color)}>{state.label}</span>
    {status.url && <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />}
  </>;
  const row = "flex min-h-11 items-center gap-3 rounded-2xl px-3 py-3 text-sm text-foreground";
  return status.url
    ? <a href={status.url} target="_blank" rel="noopener noreferrer"
        className={cn(row, "hover:bg-background/35 focus-visible:outline-2 focus-visible:outline-ring")}>
        {contents}
      </a>
    : <div className={row}>{contents}</div>;
}
