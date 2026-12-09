import type { ActivityReadFailure, ActivityReads, ActivityState } from "@/application/activity/activity-state";
import type { ActivityController } from "@/application/activity/activity-controller";
import type { ActivityConnectionState } from "@/application/activity/activity-realtime";
import { activityReadGroup } from "@/application/activity/activity-feedback";
import { Button } from "@/components/ui/button";

const READ_LABELS: Record<keyof ActivityReads, string> = {
  phone: "手机状态",
  visibility: "AI 查看权限",
  wifi: "Wi-Fi 标记",
  dates: "归档日期",
  logs: "活动记录",
  legacyEnabled: "AI 活动参考",
  summary: "活动摘要",
};

export function activityFailureReason(failure?: ActivityReadFailure): string {
  if (failure?.code === "NETWORK_ERROR") return "网络连接异常";
  if (failure?.code === "TIMEOUT") return "请求超时";
  if (failure?.code === "INVALID_RESPONSE") return "数据格式异常";
  if (failure?.code === "ABORTED") return "请求已取消";
  if (failure?.kind === "auth") return "登录状态异常";
  return failure?.message || "加载失败";
}

export function ActivityReadIssue({ state, name, text, onRetry }: { readonly state: ActivityState; readonly name: keyof ActivityReads; readonly text: string; readonly onRetry: () => void }) {
  const read = state[name];
  if (!read.error) return null;
  const grouped = activityReadGroup(state).includes(name);
  const retryLabel = { phone: "重试手机状态", visibility: "重试权限", wifi: "重试标记", dates: "重试日期", logs: "重试活动", legacyEnabled: "重试配置", summary: "重试摘要" }[name];
  return <div className="py-2 text-xs leading-5 text-muted-strong" role={grouped ? undefined : "status"}>
    <div className="flex flex-wrap items-center justify-between gap-2"><p>{text}{read.data !== null && name === "logs" ? "，保留上次记录。" : ""}</p>
      {!grouped && <Button variant="ghost" className="h-11 text-xs" disabled={read.loading} onClick={onRetry}>{retryLabel}</Button>}
    </div>
    {!grouped && <details className="text-muted-foreground"><summary className="cursor-pointer py-1">排查信息</summary><p className="break-words">{READ_LABELS[name]}：{activityFailureReason(read.failure)}</p></details>}
  </div>;
}
export function ActivityPageFeedback({ state, controller, connection, reconnect }: { readonly state: ActivityState; readonly controller: ActivityController | null; readonly connection: ActivityConnectionState; readonly reconnect: () => void }) {
  const grouped = activityReadGroup(state), disconnected = connection === "blocked" || connection === "reconnecting";
  const busy = grouped.some((key) => state[key].loading);
  if (!grouped.length && !disconnected) return null;
  const text = grouped.length ? "连接异常，部分信息暂不可用" : connection === "blocked" ? "实时连接受限，请检查登录状态" : "实时连接中断，正在重连";
  return <section className="mist-glass-strong rounded-[24px] px-4 py-3 text-xs leading-5 text-muted-strong" aria-label="活动连接状态" role="status">
    <div className="flex flex-wrap items-center justify-between gap-2"><p>{text}</p><Button variant="soft-primary" disabled={busy || Boolean(state.pending)} onClick={() => { if (grouped.length) void controller?.refresh(); if (disconnected) reconnect(); }}>{grouped.length ? disconnected ? "刷新并恢复连接" : "刷新" : "重新连接"}</Button></div>
    {grouped.length > 0 && <details className="text-muted-foreground"><summary className="cursor-pointer py-1">排查信息</summary>
      {grouped.map((key) => <p key={key} className="break-words">{key === "legacyEnabled" ? `AI 活动参考：暂时无法确认状态（${activityFailureReason(state[key].failure)}）` : `${READ_LABELS[key]}：${activityFailureReason(state[key].failure)}`}</p>)}
      {disconnected && <p>{connection === "blocked" ? "实时连接受限，请检查登录状态。" : "实时连接正在恢复。"}</p>}
    </details>}
  </section>;
}
