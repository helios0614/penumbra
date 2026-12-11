import { addDays, differenceInCalendarDays, format, isValid } from "date-fns";
import type { DailyRecord, NextStartPrediction, Period, PeriodEndPrediction } from "@/domain/menstrual/menstrual-client";

export function dateKey(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

// Keep the transport date as text. DayPicker uses local calendar dates.
export function calendarDate(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(0);
  date.setHours(12, 0, 0, 0);
  date.setFullYear(year, month - 1, day);
  return date;
}

export function shortDate(date: string, reference: string): string {
  return format(calendarDate(date), date.slice(0, 4) === reference.slice(0, 4) ? "M月d日" : "yyyy年M月d日");
}

export function mayHaveDailyRecord(period: Period, date: string): boolean {
  return period.start_date <= date && (!period.actual_end_date || date <= period.actual_end_date);
}

export function ongoingPeriod(periods: readonly Period[], today: string): Period | null {
  let latest: Period | null = null;
  for (const period of periods) {
    if (period.start_date <= today && (!latest || period.start_date > latest.start_date)) {
      latest = period;
    }
  }
  return latest && latest.actual_end_date === null ? latest : null;
}

export function periodsForDays(periods: readonly Period[], monthStart: string, monthEnd: string, selected: string) {
  return periods.filter(period => mayHaveDailyRecord(period, selected) ||
    (period.start_date <= monthEnd && (!period.actual_end_date || period.actual_end_date >= monthStart)));
}

interface DayRecord {
  readonly period: Period;
  readonly dayNumber: number;
  readonly daily: DailyRecord | undefined;
  readonly isStart: boolean;
  readonly isEnd: boolean;
  readonly isOngoing: boolean;
}

interface EndEstimate {
  readonly period: Period;
  readonly date: string;
  readonly kind: "saved" | "dynamic";
}

export interface MenstrualDay {
  readonly records: readonly DayRecord[];
  readonly endEstimates: readonly EndEstimate[];
  readonly nextStart: "center" | "range" | null;
  readonly ongoingPeriodId: string | null;
  readonly asOf: string;
}

export function projectMenstrualDay(
  date: string,
  periods: readonly Period[],
  dailyOnDate: readonly DailyRecord[],
  next: NextStartPrediction | null,
  predictedEnd: PeriodEndPrediction | null,
  today: string,
): MenstrualDay {
  const records: DayRecord[] = [];
  const endEstimates: EndEstimate[] = [];
  const dailyByPeriod = new Map(dailyOnDate.map(row => [row.period_id, row]));
  const active = ongoingPeriod(periods, today);

  for (const period of periods) {
    const isStart = date === period.start_date;
    const isEnd = date === period.actual_end_date;
    const isOngoing = period.id === active?.id && period.start_date <= date && date <= today;
    const daily = dailyByPeriod.get(period.id);
    if (isStart || isOngoing || daily || (period.actual_end_date && mayHaveDailyRecord(period, date))) {
      records.push({
        period,
        dayNumber: differenceInCalendarDays(calendarDate(date), calendarDate(period.start_date)) + 1,
        daily,
        isStart,
        isEnd,
        isOngoing,
      });
    }

    if (period.actual_end_date || date < period.start_date) continue;
    const dynamic = predictedEnd?.period_id === period.id && predictedEnd.status === "predicted"
      ? predictedEnd.predicted_end_date : null;
    const estimate = dynamic ?? period.estimated_end_date;
    if (estimate && date <= estimate) {
      endEstimates.push({ period, date: estimate, kind: dynamic ? "dynamic" : "saved" });
    }
  }

  const inNextStartRange = next?.range_start_date && next.range_end_date &&
    next.range_start_date <= date && date <= next.range_end_date;
  return {
    records,
    endEstimates,
    nextStart: next?.center_date === date ? "center" : inNextStartRange ? "range" : null,
    ongoingPeriodId: active?.id ?? null,
    asOf: today,
  };
}

export interface NextPeriodRange {
  readonly start: string;
  readonly end: string;
}

export function nextPeriodRange(
  next: NextStartPrediction | null,
  today: string,
): NextPeriodRange | null {
  const start = next?.center_date;
  const duration = next?.predicted_duration_days;
  if (!start || duration == null || !Number.isSafeInteger(duration) || duration < 1) return null;

  const startDate = calendarDate(start);
  if (!isValid(startDate) || dateKey(startDate) !== start) return null;
  const endDate = addDays(startDate, duration - 1);
  if (!isValid(endDate) || endDate.getFullYear() > 9999) return null;

  const end = dateKey(endDate);
  return end >= today ? { start, end } : null;
}

export function menstrualDayMarkers(date: string, day: MenstrualDay, nextRange: NextPeriodRange | null = null) {
  const actual = day.records.length > 0;
  const estimateStart = (period: Period) => period.id === day.ongoingPeriodId ? day.asOf : period.start_date;
  const estimates = actual ? [] : day.endEstimates.filter(({ period }) => estimateStart(period) < date);
  const previous = estimates.length ? dateKey(addDays(calendarDate(date), -1)) : "";
  const nextPeriod = !actual && estimates.length === 0 && nextRange !== null && nextRange.start <= date && date <= nextRange.end;

  return {
    actual,
    actualBefore: day.records.some(record => (record.period.actual_end_date !== null || record.isOngoing) && !record.isStart),
    actualAfter: day.records.some(record => (record.period.actual_end_date !== null && !record.isEnd) || (record.isOngoing && date < day.asOf)),
    forecast: nextPeriod || estimates.length > 0,
    nextPeriod,
    estimated: estimates.length > 0,
    estimatedBefore: estimates.some(({ period }) => estimateStart(period) < previous),
    estimatedAfter: estimates.some(estimate => date < estimate.date),
    daily: day.records.some(record => Boolean(record.daily)),
  };
}

export function nextStartNote(next: NextStartPrediction): string | null {
  if (next.status === "past_range") return "已过参考范围";
  if (next.status === "past_center") return "已过预计开始日";
  if (next.status === "date_out_of_range") return "预计日期超出可显示范围";
  if (!next.center_date) return next.data_note === "no_period_records" ? "记录经期后可查看预测" : "预测数据不足";
  return next.limited_data || next.source === "reference" ? "初步预测" : null;
}

export function nextStartCountdown(next: NextStartPrediction): string | null {
  if (!next.center_date) return null;
  if (next.status === "insufficient_data" || next.status === "date_out_of_range"
    || next.status === "past_center" || next.status === "past_range") return null;
  const days = next.days_until_center;
  if (days === null || !Number.isSafeInteger(days) || days < 0) return null;
  return days === 0 ? "预计今天" : `还有 ${days} 天`;
}
