import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { BellRing, Camera } from "lucide-react";
import { createScheduleRealtime, initialScheduleRealtime, type ScheduleRealtimeState } from "@/application/schedule/schedule-realtime";
import { scheduleTime, validMinute } from "@/domain/schedule";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

const Context = createContext({ ...initialScheduleRealtime, reconnect: () => {} });
export const useScheduleRealtime = () => useContext(Context);

export function ScheduleRuntime({ children }: { readonly children: ReactNode }) {
  const [state, setState] = useState<ScheduleRealtimeState>(initialScheduleRealtime);
  const [runtime, setRuntime] = useState<ReturnType<typeof createScheduleRealtime> | null>(null);
  useEffect(() => {
    const active = createScheduleRealtime(); setRuntime(active);
    const unsubscribe = active.subscribe(setState);
    return () => { unsubscribe(); active.dispose(); };
  }, []);
  return <Context.Provider value={{ ...state, reconnect: () => runtime?.reconnect() }}>
    {children}
    <ScheduleReminder notice={state.notices[0]} count={state.notices.length} dismiss={() => runtime?.dismissNotice()} />
  </Context.Provider>;
}

export function ScheduleReminder({ notice, count, dismiss }: {
  readonly notice?: ScheduleRealtimeState["notices"][number]; readonly count: number; readonly dismiss: () => void;
}) {
  const monitor = notice?.type === "monitor-alert";
  const alarmTimeValid = notice?.type === "schedule-alarm" && validMinute(notice.triggerAt);
  const remaining = Math.max(0, count - 1);
  return <Dialog open={Boolean(notice)} onOpenChange={(open) => { if (!open) dismiss(); }}>
    <DialogContent
      className="z-[200] max-w-[400px] min-h-[272px]"
      overlayClassName="z-[200]"
      closeButtonProps={{ "aria-label": monitor ? "关闭本条摄像头提醒" : "关闭本条闹钟提醒" }}
    >
      <DialogHeader className="border-b-0 pb-2 pt-6 sm:pb-2 sm:pt-6">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary-ink"
            aria-hidden="true"
          >
            {monitor ? <Camera className="size-3.5" /> : <BellRing className="size-3.5" />}
          </span>
          <span className="font-decorative text-xs font-normal uppercase tracking-[0.14em] text-primary-ink">
            {monitor ? "CHECK-IN" : "ALARM"}
          </span>
          <span className="text-xs text-muted-foreground" aria-hidden="true">·</span>
          <DialogTitle className="mt-0 text-xs font-normal leading-4 text-muted-foreground">
            {monitor ? "查岗提醒" : "闹钟提醒"}
          </DialogTitle>
          {count > 1 && (
            <span
              className="ml-1 inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium tabular-nums text-primary-ink"
              aria-label={`共 ${count} 条提醒`}
            >
              共 {count} 条
            </span>
          )}
        </div>
      </DialogHeader>
      <DialogBody className="flex-1 px-5 pb-5 pt-3 sm:px-6">
        {notice?.type === "schedule-alarm" && (
          alarmTimeValid ? (
            <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <p
                className="font-decorative text-[42px] leading-none font-normal not-italic normal-nums text-foreground"
                aria-label="提醒时间"
                data-schedule-reminder-time="true"
              >
                {notice.triggerAt.slice(11)}
              </p>
              <p className="text-xs leading-5 tabular-nums text-muted-foreground" data-schedule-reminder-date="true">
                {notice.triggerAt.slice(0, 10)}
              </p>
            </div>
          ) : (
            <p className="mb-3 text-xs leading-5 text-muted-strong [overflow-wrap:anywhere]">
              {scheduleTime(notice.triggerAt)}
            </p>
          )
        )}
        {monitor && (
          <p className="mb-3 text-lg font-semibold leading-7 text-foreground">开始查看摄像头</p>
        )}
        <p
          className="whitespace-pre-wrap text-base leading-7 font-normal text-foreground [overflow-wrap:anywhere]"
          data-schedule-reminder-content="true"
        >
          {notice?.content || (monitor ? "收到摄像头查看通知" : "闹钟已触发")}
        </p>
      </DialogBody>
      <DialogFooter className="border-t-0 px-5 pb-6 pt-2 sm:px-6">
        <Button size="comfortable" className="w-full" onClick={dismiss}>
          {remaining > 0 ? `下一条（还有 ${remaining} 条）` : "知道了"}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
