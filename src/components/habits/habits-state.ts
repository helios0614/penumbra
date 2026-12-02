import type {
  Habit,
  HabitCalendar,
  HabitDay,
  HabitsOverview,
} from "@/domain/habits/habits-types";

export type DayBarKind =
  | "before_start"
  | "future"
  | "completed"
  | "partial"
  | "planned_empty"
  | "archived_empty"
  | "unplanned_empty";

export interface DayVisualState {
  readonly kind: DayBarKind;
  readonly progressPercent: number;
  readonly hasRecord: boolean;
  readonly isArchivedPeriod: boolean;
  readonly isUnplanned: boolean;
  readonly isToday: boolean;
}

export function getDayTarget(day: HabitDay, fallbackRuleTarget: number | null): number | null {
  return day.record?.target_value ?? day.target_value ?? fallbackRuleTarget;
}

export function computeProgressPercent(value: number | null | undefined, target: number | null | undefined): number {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return 0;
  if (target === null || target === undefined || !Number.isFinite(target) || target <= 0) return 0;
  return Math.max(0, Math.min(100, (value / target) * 100));
}

export function getDayVisualState(
  day: HabitDay,
  habitType: Habit["type"],
  businessDate: string,
): DayVisualState {
  const isToday = day.date === businessDate;
  const isFuture = day.date > businessDate;
  const isArchivedPeriod = day.availability === "archived";
  const hasRecord = day.record !== null;
  const isUnplanned = !day.planned && day.availability === "active";

  if (day.availability === "before_start") {
    return {
      kind: "before_start",
      progressPercent: 0,
      hasRecord: false,
      isArchivedPeriod: false,
      isUnplanned: false,
      isToday,
    };
  }

  if (isFuture) {
    return {
      kind: "future",
      progressPercent: 0,
      hasRecord: false,
      isArchivedPeriod,
      isUnplanned,
      isToday: false,
    };
  }

  if (day.record?.completed) {
    return {
      kind: "completed",
      progressPercent: 100,
      hasRecord: true,
      isArchivedPeriod,
      isUnplanned,
      isToday,
    };
  }

  if (habitType === "numeric" && day.record && (day.record.value ?? 0) > 0) {
    const target = day.record.target_value ?? day.target_value;
    const percent = computeProgressPercent(day.record.value, target);
    return {
      kind: "partial",
      progressPercent: Math.max(8, percent),
      hasRecord: true,
      isArchivedPeriod,
      isUnplanned,
      isToday,
    };
  }

  if (isArchivedPeriod) {
    return {
      kind: "archived_empty",
      progressPercent: 0,
      hasRecord,
      isArchivedPeriod: true,
      isUnplanned: false,
      isToday,
    };
  }

  if (day.planned) {
    return {
      kind: "planned_empty",
      progressPercent: 0,
      hasRecord,
      isArchivedPeriod: false,
      isUnplanned: false,
      isToday,
    };
  }

  return {
    kind: "unplanned_empty",
    progressPercent: 0,
    hasRecord,
    isArchivedPeriod: false,
    isUnplanned: true,
    isToday,
  };
}

export function isDayInteractive(day: HabitDay, businessDate: string): boolean {
  return day.availability !== "before_start" && day.date <= businessDate;
}

export function isTodayWriteBlockedByArchive(habit: Pick<Habit, "archived">, dayDate: string, businessDate: string): boolean {
  return habit.archived && dayDate === businessDate;
}

export function patchOverviewWithDay(
  overview: HabitsOverview,
  habitId: string,
  updatedDay: HabitDay,
): HabitsOverview {
  let changed = false;
  const habits = overview.habits.map((item) => {
    if (item.habit.id !== habitId) return item;
    changed = true;
    const today = updatedDay.date === overview.business_date ? updatedDay : item.today;
    const recent_days = item.recent_days.map((day) =>
      day.date === updatedDay.date ? updatedDay : day,
    );
    return { ...item, today, recent_days };
  });
  if (!changed) return overview;

  let planned_count = 0;
  let completed_planned_count = 0;
  for (const item of habits) {
    if (item.today.planned) {
      planned_count += 1;
      if (item.today.record?.completed) {
        completed_planned_count += 1;
      }
    }
  }
  return { ...overview, habits, planned_count, completed_planned_count };
}

export function patchCalendarWithDay(
  calendar: HabitCalendar,
  updatedDay: HabitDay,
): HabitCalendar {
  const exists = calendar.days.some((day) => day.date === updatedDay.date);
  if (!exists) return calendar;
  return {
    ...calendar,
    days: calendar.days.map((day) => (day.date === updatedDay.date ? updatedDay : day)),
  };
}

export function patchHistoryWithDay(
  history: readonly HabitDay[],
  updatedDay: HabitDay,
  monthStart: string,
  monthEnd: string,
): readonly HabitDay[] {
  if (updatedDay.date < monthStart || updatedDay.date > monthEnd) return history;
  const remaining = history.filter((item) => item.date !== updatedDay.date);
  if (!updatedDay.record) return remaining;
  return [...remaining, updatedDay].sort((a, b) => a.date.localeCompare(b.date));
}
