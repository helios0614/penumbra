import { ApiError, apiGet, apiPost, apiRequest } from "@/lib/api";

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

export type DailyFlow = "spotting" | "light" | "medium" | "heavy";
export type DailySymptom = "cramps" | "lower_back_pain" | "diarrhea" | "breast_tenderness" | "low_appetite"
  | "headache" | "fatigue" | "mood_changes" | "other";

export interface DailyPut {
  readonly flow: DailyFlow | null;
  readonly symptom_status: "unrecorded" | "none" | "recorded";
  readonly symptoms: readonly DailySymptom[] | null;
}

export interface DailyRecord extends DailyPut {
  readonly period_id: string;
  readonly date: string;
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
  readonly predicted_duration_days?: number | null;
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

export interface MenstrualSettings {
  readonly reference_cycle_length_days: number | null;
  readonly reference_period_duration_days: number | null;
  readonly include_predicted_end_dates_in_statistics: boolean;
  readonly updated_at: string | null;
}

export type MenstrualSettingsPatch = Partial<Omit<MenstrualSettings, "updated_at">>;

export interface PeriodCreate {
  readonly start_date: string;
  readonly actual_end_date?: string;
}

export interface PeriodPatch {
  readonly start_date?: string;
  readonly actual_end_date?: string | null;
}

const base = "/api/menstrual";
const periodPath = (id: string) => `${base}/periods/${encodeURIComponent(id)}`;

export function getMenstrualPeriods(signal: AbortSignal) {
  return apiGet<readonly Period[]>(`${base}/periods`, { cache: "no-store", signal });
}

export function getMenstrualOverview(today: string, signal: AbortSignal) {
  return apiGet<MenstrualOverview>(`${base}/overview`, { query: { as_of: today }, cache: "no-store", signal });
}

export function getMenstrualSettings(signal: AbortSignal) {
  return apiGet<MenstrualSettings>(`${base}/settings`, { cache: "no-store", signal });
}

export function patchMenstrualSettings(body: MenstrualSettingsPatch, signal: AbortSignal) {
  return apiRequest<MenstrualSettings>(`${base}/settings`, { method: "PATCH", body: { ...body }, cache: "no-store", signal });
}

export function getMenstrualDays(periodId: string, signal: AbortSignal) {
  return apiGet<readonly DailyRecord[]>(`${periodPath(periodId)}/days`, { cache: "no-store", signal });
}

export function putMenstrualDay(id: string, date: string, body: DailyPut, signal: AbortSignal) {
  return apiRequest<DailyRecord>(`${periodPath(id)}/days/${encodeURIComponent(date)}`, {
    method: "PUT", body: { ...body }, cache: "no-store", signal,
  });
}

export async function deleteMenstrualDay(id: string, date: string, signal: AbortSignal) {
  try {
    await apiRequest<void>(`${periodPath(id)}/days/${encodeURIComponent(date)}`, { method: "DELETE", cache: "no-store", signal });
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 404 && menstrualErrorCode(error) === "daily_record_not_found")) throw error;
  }
}

export function createMenstrualPeriod(body: PeriodCreate, signal: AbortSignal) {
  return apiPost<Period>(`${base}/periods`, { ...body }, { cache: "no-store", signal });
}

export function patchMenstrualPeriod(id: string, body: PeriodPatch, signal: AbortSignal) {
  return apiRequest<Period>(periodPath(id), { method: "PATCH", body: { ...body }, cache: "no-store", signal });
}

export function deleteMenstrualPeriod(id: string, signal: AbortSignal) {
  return apiRequest<void>(periodPath(id), { method: "DELETE", cache: "no-store", signal });
}

export function menstrualErrorCode(error: ApiError): unknown {
  return (error.data as { detail?: { code?: unknown } } | null)?.detail?.code;
}

export function menstrualWriteError(error: unknown): string {
  if (error instanceof ApiError) {
    const code = menstrualErrorCode(error);
    if (code === "period_not_found") return "这次经期已不存在，正在更新记录。";
    if (code === "duplicate_start_date") return "这个开始日期已有经期记录。";
    if (code === "daily_record_date_conflict") return "调整后的范围会排除已有每日记录。请调整日期；每日记录已保留。";
    if (code === "invalid_date_range") return "日期范围无效，请重新选择。";
    if (code === "actual_end_before_start") return "结束日期不能早于开始日期。";
    if (error.status === 503) return "服务正在维护，请稍后重试。";
    if (error.code === "NETWORK_ERROR" || error.code === "TIMEOUT") return "未收到操作结果，请核对最新记录后再试。";
  }
  return "经期记录操作失败，请重试。";
}

export function menstrualDayWriteError(error: unknown): string {
  if (error instanceof ApiError && menstrualErrorCode(error) === "daily_record_date_conflict") {
    return "这一天已不在该次经期的范围内。请核对经期日期后再试。";
  }
  return menstrualWriteError(error);
}

export function menstrualSettingsWriteError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 422) return "请检查参考天数。可留空，或填写 1–366 的整数。";
    if (error.status === 503) return "服务正在维护，请稍后重试。";
    if (error.code === "NETWORK_ERROR" || error.code === "TIMEOUT") return "未收到保存结果，请重试。";
  }
  return "暂时无法保存设置，请重试。";
}

export function menstrualReadError(error: unknown): string {
  if (error instanceof ApiError) {
    const code = menstrualErrorCode(error);
    if (code === "period_not_found") return "这条经期记录可能已变更，请重新打开经期日历。";
    if (code === "main_migration_only") return "服务正在维护，请稍后重试。";
    if (error.code === "NETWORK_ERROR") return "连接失败，请检查网络后重试。";
    if (error.code === "TIMEOUT") return "加载超时，请重试。";
  }
  return "暂时无法加载，请重试。";
}
