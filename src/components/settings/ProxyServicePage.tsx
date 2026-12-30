import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { readProxyConsoleMessage, readProxyServiceStatus, type ProxyServiceStatus } from "@/domain/proxy-service/proxy-service-client";
import { cn } from "@/lib/utils";

const unknown: ProxyServiceStatus = { state: "unknown", url: null };
const descriptions = {
  healthy: { label: "健康", color: "text-success" },
  warning: { label: "预警", color: "text-warning" },
  fault: { label: "异常", color: "text-error" },
  unknown: { label: "未知", color: "text-muted-foreground" },
};

export function useProxyServiceStatus() {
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
  return status;
}

export function ProxyServiceSummary({ state }: { readonly state: ProxyServiceStatus["state"] }) {
  const description = descriptions[state];
  return <span className={cn("shrink-0 text-xs", description.color)}>{description.label}</span>;
}

export function ProxyServicePage({ url }: { readonly url: string | null }) {
  return url ? <ProxyServiceFrame key={url} url={url} /> : <p role="status" className="p-4 text-sm text-muted-foreground">
    代理控制台地址暂不可用。
  </p>;
}

const FRAME_LOAD_LIMIT_MS = 8000;

function ProxyServiceFrame({ url }: { readonly url: string }) {
  const [state, setState] = useState<"loading" | "ready" | "unavailable">("loading");
  const frame = useRef<HTMLIFrameElement>(null);
  const mounted = state !== "unavailable";
  const origin = new URL(url).origin;

  useEffect(() => {
    if (!mounted) return;
    // An iframe load event also fires if Access or the browser blocks the document.
    const timeout = window.setTimeout(() => setState("unavailable"), FRAME_LOAD_LIMIT_MS);
    const onMessage = (event: MessageEvent) => {
      const notice = readProxyConsoleMessage(event, frame.current?.contentWindow, origin);
      if (!notice) return;
      window.clearTimeout(timeout);
      setState(notice === "ready" ? "ready" : "unavailable");
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener("message", onMessage);
    };
  }, [mounted, origin]);

  return <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden">
    <div className="flex shrink-0 justify-end px-1">
      <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 text-sm font-medium text-primary-ink focus-visible:outline-2 focus-visible:outline-ring">
        独立打开 <ArrowUpRight className="size-4" aria-hidden="true" />
      </a>
    </div>
    <div className="relative min-h-0 flex-1 overflow-hidden rounded-[22px]">
      {mounted && <iframe ref={frame} title="代理服务控制台" src={new URL("embedded", url).href}
        sandbox="allow-scripts allow-same-origin allow-forms" tabIndex={state === "ready" ? 0 : -1}
        className={cn("size-full border-0", state !== "ready" && "invisible")} />}
      {state === "loading" && <SkeletonRegion label="正在打开代理控制台…" className="mist-glass absolute inset-0 space-y-3 p-4">
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-32 w-full rounded-2xl" />
      </SkeletonRegion>}
      {state === "unavailable" && <div className="mist-glass space-y-3 rounded-[22px] p-4">
        <p role="status" className="text-sm text-muted-foreground">内嵌控制台暂不可用。可独立打开并登录，再回到这里重新载入。</p>
        <Button variant="outline" onClick={() => setState("loading")}>重新载入</Button>
      </div>}
    </div>
  </div>;
}
