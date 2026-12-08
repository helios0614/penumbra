import { useState } from "react";
import { Archive, ArrowLeft, LoaderCircle, MoreHorizontal, Pencil, RotateCcw } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { PageHeaderAction } from "@/components/ui/page-header";
import { PageScrollArea } from "@/components/ui/page-scroll-area";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/components/ui/toast";
import type { HabitDay } from "@/domain/habits/habits-types";
import { habitColorStyle } from "./habits-colors";
import { formatRuleSummary, monthKeyFromIso } from "./habits-format";
import { HabitIcon } from "./habits-icons";
import { HabitCalendar } from "./HabitCalendar";
import { HabitDayEditor } from "./HabitDayEditor";
import type { DayEditorSubmit } from "./habit-day-write";
import type { HabitWrites } from "./useHabitWrites";
import { getHabitDay, habitReadError } from "@/domain/habits/habits-client";
import { HabitFormModal } from "./HabitFormModal";
import { HabitHistoryList } from "./HabitHistoryList";
import { useHabitDetail } from "./useHabitDetail";

interface HabitDetailViewProps {
  readonly habitId: string;
  readonly initialBusinessDate?: string | null;
  readonly onBack: () => void;
  readonly writes?: HabitWrites;
}

export function HabitDetailView({ habitId, initialBusinessDate, onBack, writes }: HabitDetailViewProps) {
  const state = useHabitDetail(habitId, initialBusinessDate, writes);
  const toast = useToast(`habit-detail:${habitId}`);

  const [menuOpen, setMenuOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState(false);
  const [habitEditBusy, setHabitEditBusy] = useState(false);
  const [habitEditError, setHabitEditError] = useState<string | null>(null);

  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  const [editingDay, setEditingDay] = useState<HabitDay | null>(null);
  const [dayBusy, setDayBusy] = useState(false);
  const [dayError, setDayError] = useState<string | null>(null);
  const [dayUnconfirmed, setDayUnconfirmed] = useState(false);

  const detail = state.detail;
  const habit = detail?.habit ?? null;
  const businessDate = detail?.business_date ?? state.calendar?.business_date ?? initialBusinessDate ?? "";
  const activeMonth = state.month ?? (businessDate ? monthKeyFromIso(businessDate) : null);

  async function handleDaySubmit(action: DayEditorSubmit) {
    if (!editingDay || dayBusy || state.writeBusy || dayUnconfirmed) return;
    setDayBusy(true);
    setDayError(null);
    const result = await state.submitDayEdit(editingDay, action);
    setDayBusy(false);
    if (result.ok) {
      setEditingDay(null);
      toast.show({ type: "success", text: "已保存打卡记录", dedupeKey: "habit-day-save" });
    } else if (result.error) {
      setDayError(result.error);
      setDayUnconfirmed(Boolean(result.unconfirmed));
    }
  }

  async function reconcileDay() {
    if (!editingDay || dayBusy) return;
    setDayBusy(true);
    try {
      setEditingDay(await getHabitDay(habitId, editingDay.date));
      setDayUnconfirmed(false);
      setDayError(null);
      void state.refreshAll({ silentOnError: true });
    } catch (error) {
      setDayError(habitReadError(error));
    } finally {
      setDayBusy(false);
    }
  }

  async function handleArchiveConfirm() {
    if (archiveBusy || state.writeBusy) return;
    setArchiveBusy(true);
    setArchiveError(null);
    const result = await state.submitArchive();
    setArchiveBusy(false);
    if (result.ok) {
      setArchiveConfirmOpen(false);
      toast.show({ type: "success", text: "已归档习惯，历史记录已保留", dedupeKey: "habit-archive" });
    } else if (result.error) {
      setArchiveError(result.error);
    }
  }

  async function handleRestore() {
    setMenuOpen(false);
    const result = await state.submitRestore();
    if (result.ok) {
      toast.show({ type: "success", text: "已恢复习惯", dedupeKey: "habit-restore" });
    } else if (result.error) {
      toast.show({ type: "error", text: result.error, dedupeKey: "habit-restore-err" });
    }
  }

  return (
    <main
      className="habit-scope mx-auto flex h-full min-h-0 w-full max-w-3xl flex-col overflow-hidden px-4 pb-4 pt-5 sm:px-0 sm:pb-8 sm:pt-8"
      style={habit ? habitColorStyle(habit.color) : undefined}
      aria-labelledby="habit-detail-title"
    >
      <header className="mist-glass shrink-0 rounded-[24px] px-4 py-3.5 sm:px-5 sm:py-4">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <Tooltip>
              <TooltipTrigger render={<PageHeaderAction aria-label="返回打卡首页" onClick={onBack} />}>
                <ArrowLeft aria-hidden="true" />
              </TooltipTrigger>
              <TooltipContent>返回打卡首页</TooltipContent>
            </Tooltip>

            {habit && (
              <span className="habit-icon-badge grid size-10 shrink-0 place-items-center rounded-[14px]">
                <HabitIcon icon={habit.icon} className="size-5" />
              </span>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 id="habit-detail-title" className="truncate text-lg font-semibold leading-6 text-foreground">
                  {habit?.name ?? "习惯详情"}
                </h1>
                {habit?.archived && (
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-strong">
                    已归档
                  </span>
                )}
              </div>
              {habit && (
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {formatRuleSummary(habit, habit.rule)}
                </p>
              )}
            </div>
          </div>

          {habit && !state.expired && (
            <Popover open={menuOpen} onOpenChange={setMenuOpen}>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <PopoverTrigger
                      render={<PageHeaderAction aria-label="管理习惯" />}
                    />
                  }
                >
                  <MoreHorizontal aria-hidden="true" />
                </TooltipTrigger>
                <TooltipContent>管理习惯</TooltipContent>
              </Tooltip>
              <PopoverContent align="end" className="w-44 p-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="default"
                  className="w-full justify-start"
                  disabled={state.writeBusy}
                  onClick={() => {
                    setMenuOpen(false);
                    setHabitEditError(null);
                    setEditingHabit(true);
                  }}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  编辑习惯
                </Button>
                {habit.archived ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="default"
                    className="w-full justify-start"
                    disabled={state.writeBusy}
                    onClick={() => void handleRestore()}
                  >
                    <RotateCcw className="size-4" aria-hidden="true" />
                    恢复习惯
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="default"
                    className="w-full justify-start text-destructive-foreground hover:bg-destructive/10 hover:text-destructive-foreground"
                    disabled={state.writeBusy}
                    onClick={() => {
                      setMenuOpen(false);
                      setArchiveError(null);
                      setArchiveConfirmOpen(true);
                    }}
                  >
                    <Archive className="size-4" aria-hidden="true" />
                    归档习惯
                  </Button>
                )}
              </PopoverContent>
            </Popover>
          )}
        </div>

        {habit?.pending_rule && (
          <p
            className="mt-2.5 rounded-xl bg-background/40 px-3 py-1.5 text-xs text-muted-strong"
            data-slot="detail-pending-rule"
          >
            将于 {habit.pending_rule.effective_from} 起变更：{formatRuleSummary(habit, habit.pending_rule)}
          </p>
        )}
      </header>

      <PageScrollArea
        label="习惯详情内容"
        topLabel="回到顶部"
        className="mt-3 sm:mt-4"
        contentClassName="space-y-3 sm:space-y-4 pb-2"
      >
        {state.expired ? (
          <section className="mist-glass flex flex-wrap items-center justify-between gap-3 rounded-[24px] px-4 py-3.5">
            <p role="alert" className="text-sm text-muted-strong">
              登录状态不可用，请登录后重新读取。
            </p>
            <Button type="button" variant="soft-primary" size="compact" onClick={state.retrySession}>
              重新读取
            </Button>
          </section>
        ) : state.loading && !detail ? (
          <section className="mist-glass flex items-center justify-center gap-2 rounded-[24px] px-4 py-10 text-sm text-muted-strong" role="status">
            <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            正在读取习惯详情…
          </section>
        ) : state.error && !detail ? (
          <section className="mist-glass flex flex-wrap items-center justify-between gap-3 rounded-[24px] px-4 py-4">
            <p role="alert" className="min-w-0 flex-1 text-sm text-muted-strong">
              {state.error}
            </p>
            <Button type="button" variant="soft-primary" size="compact" onClick={() => void state.refreshAll()}>
              重试
            </Button>
          </section>
        ) : detail && habit ? (
          <>
            {state.refreshError && (
              <div className="mist-glass flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-xs text-muted-strong" role="status">
                <span className="min-w-0 flex-1">{state.refreshError}</span>
                <Button type="button" variant="soft-primary" size="compact" onClick={() => void state.refreshAll()}>
                  重新刷新
                </Button>
              </div>
            )}

            {/* 6.1 Compact horizontal stats strip */}
            <section className="mist-glass rounded-[24px] px-4 py-3.5 sm:px-5" aria-label="打卡统计">
              <dl className="grid grid-cols-3 divide-x divide-border text-center">
                <div className="px-2">
                  <dt className="text-xs text-muted-foreground">累计完成</dt>
                  <dd className="habit-ink-text mt-1 text-xl font-semibold tabular-nums" data-stat="completed_days">
                    {detail.stats.completed_days}
                    <span className="ml-0.5 text-xs font-normal text-muted-foreground">天</span>
                  </dd>
                </div>
                <div className="px-2">
                  <dt className="text-xs text-muted-foreground">当前连续</dt>
                  <dd className="habit-ink-text mt-1 text-xl font-semibold tabular-nums" data-stat="current_streak">
                    {detail.stats.current_streak}
                    <span className="ml-0.5 text-xs font-normal text-muted-foreground">天</span>
                  </dd>
                </div>
                <div className="px-2">
                  <dt className="text-xs text-muted-foreground">最长连续</dt>
                  <dd className="habit-ink-text mt-1 text-xl font-semibold tabular-nums" data-stat="longest_streak">
                    {detail.stats.longest_streak}
                    <span className="ml-0.5 text-xs font-normal text-muted-foreground">天</span>
                  </dd>
                </div>
              </dl>

              {detail.stats.planned_days > 0 && detail.stats.planned_completion_rate !== null && (
                <p className="mt-3 border-t border-border pt-2.5 text-center text-xs text-muted-foreground tabular-nums">
                  计划完成率 {Math.round(detail.stats.planned_completion_rate * 100)}%（
                  {detail.stats.completed_planned_days} / {detail.stats.planned_days}）
                </p>
              )}
            </section>

            {activeMonth && businessDate && (
              <>
                <HabitCalendar
                  habit={habit}
                  month={activeMonth}
                  businessDate={businessDate}
                  calendar={state.calendar}
                  loading={state.calendarLoading}
                  error={state.calendarError}
                  onMonthChange={state.setMonth}
                  onRetry={state.retryCalendar}
                  onSelectDay={(day) => {
                    setDayError(null);
                    setDayUnconfirmed(false);
                    setEditingDay(day);
                  }}
                />

                <HabitHistoryList
                  habit={habit}
                  month={activeMonth}
                  businessDate={businessDate}
                  days={state.history}
                  loading={state.historyLoading}
                  error={state.historyError}
                  onRetry={state.retryHistory}
                  onSelectDay={(day) => {
                    setDayError(null);
                    setDayUnconfirmed(false);
                    setEditingDay(day);
                  }}
                />
              </>
            )}
          </>
        ) : null}
      </PageScrollArea>

      {habit && editingDay && businessDate && (
        <HabitDayEditor
          key={`${habit.id}:${editingDay.date}`}
          habit={habit}
          day={editingDay}
          businessDate={businessDate}
          busy={dayBusy}
          writeBlocked={state.writeBusy}
          onReconcile={dayUnconfirmed ? () => void reconcileDay() : undefined}
          error={dayError}
          onClose={() => {
            setEditingDay(null);
            setDayError(null);
          }}
          onSubmit={(action) => void handleDaySubmit(action)}
        />
      )}

      {habit && editingHabit && businessDate && (
        <HabitFormModal
          mode="edit"
          businessDate={businessDate}
          initialHabit={habit}
          semanticsLocked={detail?.record_semantics_locked}
          busy={habitEditBusy}
          error={habitEditError}
          onClose={() => {
            setEditingHabit(false);
            setHabitEditError(null);
          }}
          onUpdate={async (_id, patch) => {
            setHabitEditBusy(true);
            setHabitEditError(null);
            const result = await state.submitUpdate(patch);
            setHabitEditBusy(false);
            if (result.ok) {
              setEditingHabit(false);
              toast.show({ type: "success", text: "已更新习惯配置", dedupeKey: "habit-edit" });
            } else if (result.error) {
              setHabitEditError(result.error);
            }
          }}
        />
      )}

      <AlertDialog
        open={archiveConfirmOpen}
        onOpenChange={(nextOpen, details) => {
          if (!nextOpen && archiveBusy) {
            details.cancel();
            return;
          }
          setArchiveConfirmOpen(nextOpen);
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>归档“{habit?.name}”？</AlertDialogTitle>
            <AlertDialogDescription>
              归档后该习惯不再出现在首页，但全部历史记录都会保留，你仍可在已归档列表中查看、修正历史记录或随时恢复。
            </AlertDialogDescription>
            {archiveError && (
              <p className="mt-2 text-xs text-destructive-foreground" role="alert">
                {archiveError}
              </p>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={archiveBusy}>取消</AlertDialogCancel>
            <AlertDialogAction variant="destructive" loading={archiveBusy} onClick={() => void handleArchiveConfirm()}>
              确认归档
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
