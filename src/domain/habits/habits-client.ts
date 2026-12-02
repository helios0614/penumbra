import { ApiError, apiGet, apiPost, apiRequest } from "@/lib/api";
import type {
  DayAdjust,
  DayNote,
  DaySet,
  Habit,
  HabitCalendar,
  HabitCreate,
  HabitDay,
  HabitDetail,
  HabitPatch,
  HabitsOverview,
} from "./habits-types";

const BASE = "/api/habits";
const habitPath = (id: string) => `${BASE}/${encodeURIComponent(id)}`;
const dayPath = (id: string, day: string) => `${habitPath(id)}/days/${encodeURIComponent(day)}`;

export function getHabitsOverview(signal?: AbortSignal) {
  return apiGet<HabitsOverview>(`${BASE}/overview`, { cache: "no-store", signal });
}

export function listHabits(archived = false, signal?: AbortSignal) {
  return apiGet<readonly Habit[]>(BASE, { query: { archived }, cache: "no-store", signal });
}

export function createHabit(body: HabitCreate, signal?: AbortSignal) {
  return apiPost<Habit>(BASE, { ...body }, { cache: "no-store", signal });
}

export function reorderHabits(habitIds: readonly string[], signal?: AbortSignal) {
  return apiRequest<readonly Habit[]>(`${BASE}/order`, {
    method: "PUT",
    body: { habit_ids: [...habitIds] },
    cache: "no-store",
    signal,
  });
}

export function getHabitDetail(id: string, signal?: AbortSignal) {
  return apiGet<HabitDetail>(habitPath(id), { cache: "no-store", signal });
}

export function updateHabit(id: string, body: HabitPatch, signal?: AbortSignal) {
  return apiRequest<Habit>(habitPath(id), {
    method: "PATCH",
    body: { ...body },
    cache: "no-store",
    signal,
  });
}

export function archiveHabit(id: string, signal?: AbortSignal) {
  return apiPost<Habit>(`${habitPath(id)}/archive`, undefined, { cache: "no-store", signal });
}

export function restoreHabit(id: string, signal?: AbortSignal) {
  return apiPost<Habit>(`${habitPath(id)}/restore`, undefined, { cache: "no-store", signal });
}

export function getHabitCalendar(id: string, month?: string, signal?: AbortSignal) {
  return apiGet<HabitCalendar>(`${habitPath(id)}/calendar`, {
    query: month ? { month } : undefined,
    cache: "no-store",
    signal,
  });
}

export function getHabitDays(id: string, startDate: string, endDate: string, signal?: AbortSignal) {
  return apiGet<readonly HabitDay[]>(`${habitPath(id)}/days`, {
    query: { start_date: startDate, end_date: endDate },
    cache: "no-store",
    signal,
  });
}

export function getHabitDay(id: string, day: string, signal?: AbortSignal) {
  return apiGet<HabitDay>(dayPath(id, day), { cache: "no-store", signal });
}

export function setHabitDay(id: string, day: string, body: DaySet, signal?: AbortSignal) {
  return apiRequest<HabitDay>(dayPath(id, day), {
    method: "PUT",
    body: { ...body },
    cache: "no-store",
    signal,
  });
}

export function updateHabitDayNote(id: string, day: string, body: DayNote, signal?: AbortSignal) {
  return apiRequest<HabitDay>(dayPath(id, day), {
    method: "PATCH",
    body: { ...body },
    cache: "no-store",
    signal,
  });
}

export function adjustHabitDay(id: string, day: string, body: DayAdjust, signal?: AbortSignal) {
  return apiPost<HabitDay>(`${dayPath(id, day)}/adjust`, { ...body }, { cache: "no-store", signal });
}

interface HabitErrorDetail {
  readonly code?: unknown;
  readonly message?: unknown;
}

function habitErrorDetail(error: ApiError): HabitErrorDetail | null {
  const data = error.data as { detail?: unknown } | null;
  if (!data || typeof data !== "object" || !data.detail || typeof data.detail !== "object") {
    return null;
  }
  return data.detail as HabitErrorDetail;
}

export function habitErrorCode(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const code = habitErrorDetail(error)?.code;
  return typeof code === "string" ? code : null;
}

export function habitErrorDetailMessage(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const message = habitErrorDetail(error)?.message;
  return typeof message === "string" && message.trim() ? message.trim() : null;
}

function mapCommonHabitError(error: ApiError): string | null {
  const code = habitErrorCode(error);
  if (error.status === 401) return "登录状态不可用，请登录后重新读取。";
  if (code === "habit_not_found") return "该习惯不存在或已变更，请刷新后再试。";
  if (code === "habit_record_not_found") return "当天暂无可更新的打卡记录。";
  if (code === "habit_archived") return "已归档习惯不能在今日打卡，如需继续请先恢复习惯。";
  if (code === "habit_order_conflict") return "进行中的习惯列表已变化，已重新获取最新顺序。";
  if (code === "habit_record_semantics_locked") return "该习惯已有打卡记录，不能直接修改打卡类型或数值单位。";
  if (code === "future_habit_date") return "不能记录未来的日期。";
  if (code === "habit_date_before_start") return "该日期早于习惯的开始日期，无法记录。";
  if (code === "habit_type_mismatch") return "打卡数据与习惯类型不匹配，请刷新后重试。";
  if (code === "invalid_value") return "调整后的数值不能小于 0，且必须为有效数字。";
  if (code === "numeric_habit_requires_unit_and_target") return "数值型习惯必须填写大于 0 的目标值和单位。";
  if (code === "completion_habit_has_numeric_fields") return "完成型习惯不支持设置数值目标或单位。";
  if (code === "invalid_date" || code === "invalid_date_range") return "日期格式或日期范围无效，请重新选择。";
  if (code === "invalid_request") return "输入内容不符合格式要求，请检查后再提交。";
  if (error.status === 503) {
    if (code === "time_zone_unavailable") return "速记业务日时区配置不可用，请联系维护或稍后重试。";
    return habitErrorDetailMessage(error) ?? "速记业务日期配置暂不可用，请稍后重试。";
  }
  if (error.code === "NETWORK_ERROR") return "网络连接失败，请检查网络后重试。";
  if (error.code === "TIMEOUT") return "请求超时，请稍后重试。";
  return null;
}

export function habitReadError(error: unknown): string {
  if (error instanceof ApiError) {
    const mapped = mapCommonHabitError(error);
    if (mapped) return mapped;
  }
  return "暂时无法读取打卡数据，请稍后重试。";
}

export function habitWriteError(error: unknown): string {
  if (error instanceof ApiError) {
    const mapped = mapCommonHabitError(error);
    if (mapped) return mapped;
    if (error.code === "NETWORK_ERROR" || error.code === "TIMEOUT") {
      return "未收到保存结果，请刷新核对后再试。";
    }
  }
  return "保存失败，请稍后重试。";
}
