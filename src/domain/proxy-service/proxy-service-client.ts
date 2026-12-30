import { apiGet } from "@/lib/api";

export type ProxyServiceState = "healthy" | "warning" | "fault" | "unknown";
export interface ProxyServiceStatus {
  state: ProxyServiceState;
  url: string | null;
}

export function readProxyServiceStatus(signal: AbortSignal): Promise<ProxyServiceStatus> {
  return apiGet<unknown>("/api/proxy-service/status", { signal, cache: "no-store" }).then(raw => {
    const data = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const state = data.state;
    const safeState = state === "healthy" || state === "warning" || state === "fault" ? state : "unknown";
    const url = typeof data.console_url === "string" && /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+\/$/.test(data.console_url)
      ? data.console_url : null;
    return { state: safeState, url };
  });
}

export function readProxyConsoleMessage(event: Pick<MessageEvent, "origin" | "source" | "data">,
                                         frame: Window | null | undefined, origin: string) {
  if (!frame || event.source !== frame || event.origin !== origin || event.data?.type !== "proxy-console") return null;
  const state: unknown = event.data.state;
  return state === "ready" || state === "access-required" ? state : null;
}
