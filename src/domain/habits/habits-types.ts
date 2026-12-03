export type HabitType = "completion" | "numeric";

export const habitAISettingsFields = ["enabled", "inject_today", "query_records", "write_records"] as const;
export type HabitAISetting = typeof habitAISettingsFields[number];
export type HabitAISettings = Readonly<Record<HabitAISetting, boolean>>;

export type DayAvailability = "before_start" | "active" | "archived";

export interface HabitRule {
  readonly effective_from: string;
  readonly target_value: number | null;
  readonly weekdays: readonly number[] | null;
}

export interface Habit {
  readonly id: string;
  readonly name: string;
  readonly icon: string;
  readonly color: string;
  readonly type: HabitType;
  readonly unit: string | null;
  readonly quick_increment: number | null;
  readonly start_date: string;
  readonly sort_order: number;
  readonly archived: boolean;
  readonly created_at: number;
  readonly updated_at: number;
  readonly rule: HabitRule;
  readonly pending_rule: HabitRule | null;
}

export interface HabitRecord {
  readonly id: string;
  readonly habit_id: string;
  readonly date: string;
  readonly completed: boolean;
  readonly value: number | null;
  readonly target_value: number | null;
  readonly note: string | null;
  readonly created_at: number;
  readonly updated_at: number;
}

export interface HabitDay {
  readonly date: string;
  readonly availability: DayAvailability;
  readonly planned: boolean;
  readonly target_value: number | null;
  readonly record: HabitRecord | null;
}

export interface HabitStats {
  readonly completed_days: number;
  readonly current_streak: number;
  readonly longest_streak: number;
  readonly planned_days: number;
  readonly completed_planned_days: number;
  readonly planned_completion_rate: number | null;
}

export interface HabitDetail {
  readonly business_date: string;
  readonly habit: Habit;
  readonly stats: HabitStats;
  readonly record_semantics_locked: boolean;
}

export interface OverviewHabit {
  readonly habit: Habit;
  readonly today: HabitDay;
  readonly recent_days: readonly HabitDay[];
  readonly current_streak: number;
}

export interface HabitsOverview {
  readonly business_date: string;
  readonly planned_count: number;
  readonly completed_planned_count: number;
  readonly habits: readonly OverviewHabit[];
}

export interface HabitCalendar {
  readonly business_date: string;
  readonly month: string;
  readonly days: readonly HabitDay[];
}

export interface HabitCreate {
  readonly name: string;
  readonly icon: string;
  readonly color: string;
  readonly type: HabitType;
  readonly unit?: string | null;
  readonly quick_increment?: number | null;
  readonly target_value?: number | null;
  readonly weekdays?: readonly number[] | null;
  readonly start_date?: string | null;
  readonly sort_order?: number | null;
}

export interface HabitPatch {
  readonly name?: string;
  readonly icon?: string;
  readonly color?: string;
  readonly type?: HabitType;
  readonly unit?: string | null;
  readonly quick_increment?: number | null;
  readonly target_value?: number | null;
  readonly weekdays?: readonly number[] | null;
  readonly sort_order?: number;
}

export type DaySet =
  | { readonly completed: boolean; readonly note?: string | null }
  | { readonly value: number; readonly note?: string | null };

export interface DayNote {
  readonly note: string | null;
}

export interface DayAdjust {
  readonly delta: number;
  readonly note?: string | null;
}

export interface HabitOrder {
  readonly habit_ids: readonly string[];
}
