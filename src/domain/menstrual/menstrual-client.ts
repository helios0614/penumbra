import { ApiError, apiGet } from "@/lib/api";

export interface Period {
  readonly id: string;
  readonly start_date: string;
  readonly actual_end_date: string | null;
  readonly actual_end_date_source: "user" | "import" | null;
  readonly estimated_end_date: string | null;
  readonly record_source: "manual" | "import";
  readonly created_at: string;
  readonly updated_at: string;
}

export interface DailyRecord {
  readonly period_id: string;
  readonly date: string;
  readonly flow: "spotting" | "light" | "medium" | "heavy" | null;
  readonly symptom_status: "unrecorded" | "none" | "recorded";
  readonly symptoms: readonly string[] | null;
  readonly created_at: string;
  readonly updated_at: string;
}

interface DayStatistics {
  readonly mean_days: number | null;
  readonly median_days: number | null;
  readonly min_days: number | null;
  readonly max_days: number | null;
}

export interface NextStartPrediction {
  readonly anchor_date: string | null;
  readonly center_date: string | null;
  readonly cycle_days: number | null;
  readonly source: "history" | "reference" | null;
  readonly algorithm: "mean" | "median" | "weighted_mean";
  readonly window: number | null;
  readonly sample_count: number;
  readonly limited_data: boolean;
  readonly range_start_date: string | null;
  readonly range_end_date: string | null;
  readonly range_kind: "empirical_min_max" | null;
  readonly status: "insufficient_data" | "upcoming" | "in_range" | "at_center" | "past_center" | "past_range" | "date_out_of_range";
  readonly days_until_center: number | null;
  readonly data_note: "no_period_records" | "reference_only" | "no_complete_cycles" | "limited_cycles" | null;
}

export interface PeriodEndPrediction {
  readonly period_id: string;
  readonly predicted_end_date: string | null;
  readonly estimated_end_date: string | null;
  readonly actual_end_date: string | null;
  readonly duration_days: number | null;
  readonly source: "history" | "reference" | null;
  readonly actual_sample_count: number;
  readonly estimated_sample_count: number;
  readonly status: "actual_end_recorded" | "insufficient_data" | "predicted" | "date_out_of_range";
  readonly days_until_end: number | null;
}

export interface MenstrualOverview {
  readonly as_of: string;
  readonly cycle_statistics: DayStatistics & {
    readonly period_count: number;
    readonly complete_cycle_count: number;
    readonly latest_start_date: string | null;
    readonly recent_cycle_lengths: readonly number[];
    readonly recent_statistics: DayStatistics;
    readonly sample_count: number;
  };
  readonly duration_statistics: DayStatistics & {
    readonly actual_sample_count: number;
    readonly estimated_sample_count: number;
  };
  readonly next_start_prediction: NextStartPrediction;
  readonly period_end_prediction: PeriodEndPrediction | null;
}

const base = "/api/menstrual";

export function getMenstrualPeriods(signal: AbortSignal) {
  return apiGet<readonly Period[]>(`${base}/periods`, { cache: "no-store", signal });
}

export function getMenstrualOverview(today: string, signal: AbortSignal) {
  return apiGet<MenstrualOverview>(`${base}/overview`, { query: { as_of: today }, cache: "no-store", signal });
}

export function getMenstrualDays(periodId: string, signal: AbortSignal) {
  return apiGet<readonly DailyRecord[]>(`${base}/periods/${encodeURIComponent(periodId)}/days`, { cache: "no-store", signal });
}

export function menstrualReadError(error: unknown): string {
  if (error instanceof ApiError) {
    const code = (error.data as { detail?: { code?: unknown } } | null)?.detail?.code;
    if (code === "period_not_found") return "这条经期记录可能已变更，请重新打开经期日历。";
    if (code === "main_migration_only") return "服务正在维护，请稍后重试。";
    if (error.code === "NETWORK_ERROR") return "连接失败，请检查网络后重试。";
    if (error.code === "TIMEOUT") return "读取超时，请重试。";
  }
  return "暂时无法读取，请重试。";
}
