import { useEffect, useRef, useState } from "react";
import { Archive, ArrowUpDown, MoreHorizontal, Plus, Settings, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { PageHeader, PageHeaderAction } from "@/components/ui/page-header";
import { PageScrollArea } from "@/components/ui/page-scroll-area";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/components/ui/toast";
import type { Habit, HabitDay, OverviewHabit } from "@/domain/habits/habits-types";
import { formatBusinessHeaderDate } from "./habits-format";
import { HabitCard } from "./HabitCard";
import { HabitDayEditor } from "./HabitDayEditor";
import type { DayEditorSubmit } from "./habit-day-write";
import { getHabitDay, habitReadError } from "@/domain/habits/habits-client";
import { HabitDetailView } from "./HabitDetailView";
import { HabitAISettingsView } from "./HabitAISettingsView";
import { useHabitAISettings } from "./useHabitAISettings";
import { HabitFormModal } from "./HabitFormModal";
import { HabitArchivedModal, HabitOrderModal } from "./HabitManageModals";
import { useHabitsHome } from "./useHabitsHome";
import "./habits.css";

interface DayEditorTarget {
  readonly habit: Habit;
  readonly day: HabitDay;
  readonly today: boolean;
  readonly dateChanged?: boolean;
}

export function HabitsView({ onBack }: { readonly onBack: () => void }) {
  const [selectedHabitId, setSelectedHabitId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settings = useHabitAISettings(settingsOpen);
  const home = useHabitsHome(selectedHabitId === null && !settingsOpen);
  const toast = useToast("habits-home");

  const menuButton = useRef<HTMLButtonElement>(null);
  const returningFromSettings = useRef(false);
  useEffect(() => {
    if (!settingsOpen && returningFromSettings.current) {
      returningFromSettings.current = false;
      menuButton.current?.focus({ preventScroll: true });
    }
  }, [settingsOpen]);

  const [menuOpen, setMenuOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [orderOpen, setOrderOpen] = useState(false);
  const [orderBusy, setOrderBusy] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);

  const [archivedOpen, setArchivedOpen] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const [dayEditor, setDayEditor] = useState<DayEditorTarget | null>(null);
  const [dayBusy, setDayBusy] = useState(false);
  const [dayError, setDayError] = useState<string | null>(null);
  const [dayUnconfirmed, setDayUnconfirmed] = useState(false);

  const overview = home.overview;
  const businessDate = overview?.business_date ?? null;
  const todayHabitId = dayEditor?.today ? dayEditor.habit.id : null;
  const todayItem = overview?.habits.find((item) => item.habit.id === todayHabitId);
  useEffect(() => {
    if (!todayItem) return;
    setDayEditor((current) => current?.today && current.habit.id === todayItem.habit.id && current.day !== todayItem.today
      ? {
          ...current, habit: todayItem.habit, day: todayItem.today,
          dateChanged: current.dateChanged || current.day.date !== todayItem.today.date,
        }
      : current);
    // New server snapshots update the base. User-authored drafts stay inside the editor.
  }, [todayItem]);

  if (settingsOpen) {
    return <HabitAISettingsView settings={settings} onBack={() => {
      returningFromSettings.current = true;
      setSettingsOpen(false);
    }} />;
  }

  if (selectedHabitId) {
    return (
      <TooltipProvider>
        <HabitDetailView
          habitId={selectedHabitId}
          initialBusinessDate={businessDate}
          writes={home.writes}
          onBack={() => setSelectedHabitId(null)}
        />
      </TooltipProvider>
    );
  }

  const headerDateLabel = businessDate
    ? formatBusinessHeaderDate(businessDate)
    : home.loading
      ? "正在同步业务日期…"
      : "每日习惯与持续轨迹";

  const plannedCount = overview?.planned_count ?? 0;
  const completedPlannedCount = overview?.completed_planned_count ?? 0;
  const todayProgressPercent =
    plannedCount > 0 ? Math.max(0, Math.min(100, (completedPlannedCount / plannedCount) * 100)) : 0;

  async function handleQuickToggle(item: OverviewHabit) {
    const result = await home.toggleCompletion(item);
    if (!result.ok && result.error && !result.unconfirmed) {
      toast.show({ type: "error", text: result.error, dedupeKey: `toggle:${item.habit.id}` });
    }
  }

  async function handleQuickIncrement(item: OverviewHabit) {
    const result = await home.quickIncrement(item);
    if (!result.ok && result.error && !result.unconfirmed) {
      toast.show({ type: "error", text: result.error, dedupeKey: `quick-inc:${item.habit.id}` });
    }
  }

  async function handleDaySubmit(action: DayEditorSubmit) {
    if (!dayEditor || dayBusy || dayUnconfirmed) return;
    setDayBusy(true);
    setDayError(null);
    const result = await home.submitDayEdit(dayEditor.habit, dayEditor.day, action, dayEditor.today);
    setDayBusy(false);
    if (result.ok) {
      setDayEditor(null);
      toast.show({ type: "success", text: "已保存打卡记录", dedupeKey: "habit-home-day" });
    } else if (result.changedDay) {
      const day = result.changedDay;
      setDayEditor((current) => current && { ...current, day, dateChanged: true });
    } else if (result.error) {
      setDayError(result.error);
      setDayUnconfirmed(Boolean(result.unconfirmed));
    }
  }

  async function reconcileDay() {
    if (!dayEditor || dayBusy) return;
    setDayBusy(true);
    try {
      const day = await getHabitDay(dayEditor.habit.id, dayEditor.today ? "today" : dayEditor.day.date);
      setDayEditor((current) => current && {
        ...current, day,
        dateChanged: current.dateChanged || (current.today && current.day.date !== day.date),
      });
      setDayUnconfirmed(false);
      setDayError(null);
      void home.refreshOverview({ silentOnError: true });
    } catch (error) {
      setDayError(habitReadError(error));
    } finally {
      setDayBusy(false);
    }
  }

  return (
    <TooltipProvider>
      <main
        className="mx-auto flex h-full min-h-0 w-full max-w-3xl flex-col overflow-hidden px-4 pb-4 pt-5 sm:px-0 sm:pb-8 sm:pt-8"
        aria-labelledby="habits-title"
      >
        <PageHeader
          eyebrow="DAILY RITUALS"
          title="打卡"
          titleId="habits-title"
          description={headerDateLabel}
          actions={
            <>
              {!home.expired && (
                <>
                  <Popover open={menuOpen} onOpenChange={setMenuOpen}>
                    <Tooltip>
                      <TooltipTrigger
                        render={<PopoverTrigger render={<PageHeaderAction aria-label="习惯管理" ref={menuButton} />} />}
                      >
                        <MoreHorizontal aria-hidden="true" />
                      </TooltipTrigger>
                      <TooltipContent>习惯管理</TooltipContent>
                    </Tooltip>
                    <PopoverContent align="end" className="w-44 p-1.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="default"
                        className="w-full justify-start"
                        disabled={!overview || overview.habits.length < 2}
                        onClick={() => {
                          setMenuOpen(false);
                          setOrderError(null);
                          setOrderOpen(true);
                        }}
                      >
                        <ArrowUpDown className="size-4" aria-hidden="true" />
                        排序管理
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="default"
                        className="w-full justify-start"
                        onClick={() => {
                          setMenuOpen(false);
                          setArchivedOpen(true);
                          void home.loadArchived();
                        }}
                      >
                        <Archive className="size-4" aria-hidden="true" />
                        已归档习惯
                      </Button>
                      <Button type="button" variant="ghost" className="w-full justify-start" onClick={() => {
                        setMenuOpen(false);
                        setSettingsOpen(true);
                      }}>
                        <Settings className="size-4" aria-hidden="true" />
                        设置
                      </Button>
                    </PopoverContent>
                  </Popover>

                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <PageHeaderAction
                          aria-label="新建习惯"
                          disabled={!businessDate}
                          onClick={() => {
                            setCreateError(null);
                            setCreateOpen(true);
                          }}
                        />
                      }
                    >
                      <Plus aria-hidden="true" />
                    </TooltipTrigger>
                    <TooltipContent>新建习惯</TooltipContent>
                  </Tooltip>
                </>
              )}

              <Tooltip>
                <TooltipTrigger render={<PageHeaderAction aria-label="返回桌面" onClick={onBack} />}>
                  <X aria-hidden="true" />
                </TooltipTrigger>
                <TooltipContent>返回桌面</TooltipContent>
              </Tooltip>
            </>
          }
        />

        <PageScrollArea
          label="打卡页面内容"
          topLabel="回到打卡顶部"
          className="mt-3 sm:mt-4"
          contentClassName="space-y-3 sm:space-y-4 pb-2"
        >
          {home.expired ? (
            <section className="mist-glass flex flex-wrap items-center justify-between gap-3 rounded-[24px] px-4 py-3.5">
              <p role="alert" className="text-sm text-muted-strong">
                登录状态不可用，请登录后重新读取。
              </p>
              <Button type="button" variant="soft-primary" size="compact" onClick={home.retrySession}>
                重新读取
              </Button>
            </section>
          ) : home.loading && !overview ? (
            <SkeletonRegion
              label="正在读取今日打卡…"
              className="mist-glass divide-y divide-border/50 rounded-[24px] px-4 py-2 sm:px-5"
            >
              {[0, 1, 2].map((item) => (
                <div key={item} className="flex items-center justify-between gap-3 py-3.5">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Skeleton className="size-10 shrink-0 rounded-2xl" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <Skeleton className="h-3.5 w-32" />
                      <Skeleton className="h-3 w-20" />
                    </div>
                  </div>
                  <Skeleton className="size-9 shrink-0 rounded-full" />
                </div>
              ))}
            </SkeletonRegion>
          ) : home.error && !overview ? (
            <section className="mist-glass flex flex-wrap items-center justify-between gap-3 rounded-[24px] px-4 py-4">
              <p role="alert" className="min-w-0 flex-1 text-sm text-muted-strong">
                {home.error}
              </p>
              <Button type="button" variant="soft-primary" size="compact" onClick={() => void home.refreshOverview()}>
                重试
              </Button>
            </section>
          ) : overview && businessDate ? (
            <>
              {home.refreshError && (
                <div
                  className="mist-glass flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-xs text-muted-strong"
                  role="status"
                  data-slot="habits-refresh-error"
                >
                  <span className="min-w-0 flex-1">{home.refreshError}</span>
                  <Button
                    type="button"
                    variant="soft-primary"
                    size="compact"
                    onClick={() => void home.refreshOverview({ silentOnError: true })}
                  >
                    重新刷新
                  </Button>
                </div>
              )}

              {/* 5.2 Today progress card */}
              <section
                className="mist-glass rounded-[24px] px-4 py-3.5 sm:px-5"
                aria-label="今日打卡进度"
                data-slot="habits-today-progress"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">今日打卡</span>
                  {plannedCount > 0 ? (
                    <span className="text-sm font-semibold tabular-nums text-foreground">
                      {completedPlannedCount}
                      <span className="mx-0.5 font-normal text-muted-foreground">/</span>
                      <span className="text-muted-strong">{plannedCount}</span>
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">今日暂无计划</span>
                  )}
                </div>
                <div
                  className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-muted/85"
                  role="progressbar"
                  aria-label="今日计划完成进度"
                  aria-valuemin={0}
                  aria-valuemax={plannedCount}
                  aria-valuenow={completedPlannedCount}
                >
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-200 motion-reduce:transition-none"
                    style={{ width: `${todayProgressPercent}%` }}
                  />
                </div>
              </section>

              {/* 5.3 Habit cards list */}
              {overview.habits.length === 0 ? (
                <section className="mist-glass flex flex-col items-center rounded-[24px] px-5 py-10 text-center">
                  <span className="grid size-12 place-items-center rounded-2xl bg-primary/12 text-primary-ink">
                    <Sparkles className="size-6" aria-hidden="true" />
                  </span>
                  <p className="mt-3.5 text-sm font-medium text-foreground">还没有进行中的习惯</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    添加一个想坚持的小习惯，轻轻松松记下每天的节奏。
                  </p>
                  <Button
                    type="button"
                    size="comfortable"
                    className="mt-4"
                    onClick={() => {
                      setCreateError(null);
                      setCreateOpen(true);
                    }}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    新建习惯
                  </Button>
                </section>
              ) : (
                <section aria-labelledby="habits-list-heading" className="space-y-3">
                  <h2 id="habits-list-heading" className="sr-only">
                    我的习惯
                  </h2>
                  {overview.habits.map((item) => (
                    <HabitCard
                      key={item.habit.id}
                      item={item}
                      businessDate={businessDate}
                      toggling={home.writes.busyIds.has(item.habit.id)}
                      onOpenDetail={(id) => setSelectedHabitId(id)}
                      onQuickToggle={(target) => void handleQuickToggle(target)}
                      onQuickIncrement={(target) => void handleQuickIncrement(target)}
                      onOpenDayEditor={(target, day, today = false) => {
                        setDayError(null);
                        setDayUnconfirmed(false);
                        setDayEditor({ habit: target.habit, day, today });
                      }}
                    />
                  ))}
                </section>
              )}
            </>
          ) : null}
        </PageScrollArea>

        {createOpen && businessDate && (
          <HabitFormModal
            mode="create"
            businessDate={businessDate}
            busy={createBusy}
            error={createError}
            onClose={() => {
              setCreateOpen(false);
              setCreateError(null);
            }}
            onCreate={async (body) => {
              setCreateBusy(true);
              setCreateError(null);
              const result = await home.submitCreate(body);
              setCreateBusy(false);
              if (result.ok) {
                setCreateOpen(false);
                toast.show({ type: "success", text: "已创建习惯", dedupeKey: "habit-create" });
              } else if (result.error) {
                setCreateError(result.error);
              }
            }}
          />
        )}

        {dayEditor && businessDate && (
          <HabitDayEditor
            key={`${dayEditor.habit.id}:${dayEditor.today ? "today" : dayEditor.day.date}`}
            habit={dayEditor.today ? { ...dayEditor.habit, archived: dayEditor.day.availability === "archived" } : dayEditor.habit}
            day={dayEditor.day}
            businessDate={dayEditor.today ? dayEditor.day.date : businessDate}
            busy={dayBusy}
            writeBlocked={home.writes.busyIds.has(dayEditor.habit.id)}
            dateChanged={dayEditor.dateChanged}
            onReconcile={dayUnconfirmed ? () => void reconcileDay() : undefined}
            error={dayError}
            onClose={() => {
              setDayEditor(null);
              setDayError(null);
            }}
            onSubmit={(action) => void handleDaySubmit(action)}
          />
        )}

        <HabitOrderModal
          open={orderOpen}
          habits={home.activeListForOrder}
          busy={orderBusy}
          error={orderError}
          onClose={() => {
            setOrderOpen(false);
            setOrderError(null);
          }}
          onSave={async (ids) => {
            setOrderBusy(true);
            setOrderError(null);
            const result = await home.submitReorder(ids);
            setOrderBusy(false);
            if (result.ok) {
              setOrderOpen(false);
              toast.show({ type: "success", text: "已更新习惯顺序", dedupeKey: "habit-order" });
            } else if (result.error) {
              setOrderError(result.error);
            }
          }}
        />

        <HabitArchivedModal
          open={archivedOpen}
          loading={home.archivedLoading}
          habits={home.archivedHabits}
          error={home.archivedError}
          restoringId={restoringId}
          onClose={() => setArchivedOpen(false)}
          onRetry={() => void home.loadArchived()}
          onOpenDetail={(habitId) => {
            setArchivedOpen(false);
            setSelectedHabitId(habitId);
          }}
          onRestore={async (habit) => {
            setRestoringId(habit.id);
            const result = await home.submitRestore(habit);
            setRestoringId(null);
            if (result.ok) {
              toast.show({ type: "success", text: `已恢复“${habit.name}”`, dedupeKey: "habit-restore" });
            } else if (result.error) {
              toast.show({ type: "error", text: result.error, dedupeKey: "habit-restore-err" });
            }
          }}
        />
      </main>
    </TooltipProvider>
  );
}

export default HabitsView;
