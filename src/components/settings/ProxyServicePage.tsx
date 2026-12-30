import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { readProxyConsoleMessage, readProxyServiceStatus, type ProxyServiceStatus } from "@/domain/proxy-service/proxy-service-client";
import { cn } from "@/lib/utils";

const unknown: ProxyServiceStatus = { state: "unknown", url: null, observedAt: null };
const observedTime = new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "short" });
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
        if (!controller.signal.aborted) setStatus(previous => ({ ...unknown, url: previous.url }));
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

export function ProxyServicePage({ status }: { readonly status: ProxyServiceStatus }) {
  const { url } = status;
  return url ? <ProxyServiceFrame key={url} url={url} status={status} /> : <ProxyStatusFallback
    status={status} message="代理控制台地址暂不可用。" />;
}

const SLOW_LOAD_NOTICE_MS = 8000;

function ProxyServiceFrame({ url, status }: { readonly url: string; readonly status: ProxyServiceStatus }) {
  const [state, setState] = useState<"loading" | "slow" | "ready" | "access-required">("loading");
  const [attempt, setAttempt] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const mounted = state !== "access-required";
  const origin = new URL(url).origin;

  useLayoutEffect(() => {
    if (!mounted) return;
    // A secure cross-origin frame may be slow or blocked. Only its own message can confirm its session state.
    const timeout = window.setTimeout(() => setState("slow"), SLOW_LOAD_NOTICE_MS);
    const onMessage = (event: MessageEvent) => {
      const notice = readProxyConsoleMessage(event, frame.current?.contentWindow, origin);
      if (!notice) return;
      window.clearTimeout(timeout);
      setState(notice);
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener("message", onMessage);
    };
  }, [attempt, mounted, origin]);

  const reload = () => {
    setState("loading");
    setAttempt(previous => previous + 1);
  };

  return <div className="relative h-full overflow-hidden rounded-[22px]">
    {mounted && <iframe key={attempt} ref={frame} title="代理服务控制台" src={new URL("embedded", url).href}
      sandbox="allow-scripts allow-same-origin allow-forms" tabIndex={state === "ready" ? 0 : -1}
      className={cn("size-full border-0", state !== "ready" && "invisible")} />}
    {state === "loading" && <SkeletonRegion label="正在打开代理控制台…" className="mist-glass absolute inset-0 space-y-3 p-4">
      <Skeleton className="h-24 w-full rounded-2xl" />
      <Skeleton className="h-32 w-full rounded-2xl" />
    </SkeletonRegion>}
    {(state === "slow" || state === "access-required") && <div className="absolute inset-0 overflow-y-auto scrollbar-none">
      <ProxyStatusFallback status={status} reload={reload} message={state === "access-required"
        ? "请独立打开控制台并登录，再回到这里重新载入。"
        : "内嵌控制台尚未就绪。可以继续等待，或独立打开控制台。"} />
    </div>}
  </div>;
}

function ProxyStatusFallback({ status, message, reload }: {
  readonly status: ProxyServiceStatus;
  readonly message: string;
  readonly reload?: () => void;
}) {
  return <div className="mist-glass space-y-3 rounded-[22px] p-4">
    <dl className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
      <dt>代理健康状态</dt>
      <dd><ProxyServiceSummary state={status.state} /></dd>
      {status.observedAt && <dd className="ml-auto text-xs text-muted-foreground">
        更新于 <time dateTime={status.observedAt}>{observedTime.format(new Date(status.observedAt))}</time>
      </dd>}
    </dl>
    <p role="status" className="text-sm text-muted-foreground">{message}</p>
    {reload && <Button variant="outline" onClick={reload}>重新载入</Button>}
  </div>;
}
