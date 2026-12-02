import { addMonths, endOfMonth, format, startOfMonth } from "date-fns";
import type { Habit, HabitRule } from "@/domain/habits/habits-types";

export const ISO_WEEKDAYS: readonly { readonly value: number; readonly short: string; readonly label: string }[] = [
  { value: 1, short: "一", label: "周一" },
  { value: 2, short: "二", label: "周二" },
  { value: 3, short: "三", label: "周三" },
  { value: 4, short: "四", label: "周四" },
  { value: 5, short: "五", label: "周五" },
  { value: 6, short: "六", label: "周六" },
  { value: 7, short: "日", label: "周日" },
];

const WEEKDAY_NAMES_FULL = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"] as const;
const WEEKDAY_NAMES_SHORT = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;

export function parseIsoDate(iso: string): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function toIsoDate(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

export function toMonthKey(date: Date): string {
  return format(date, "yyyy-MM");
}

export function monthKeyFromIso(iso: string): string {
  return iso.slice(0, 7);
}

export function parseMonthKey(month: string): Date {
  const [year, m] = month.split("-").map(Number);
  return new Date(year, m - 1, 1);
}

export function shiftMonthKey(month: string, delta: number): string {
  return toMonthKey(addMonths(parseMonthKey(month), delta));
}

export function monthBounds(month: string): { readonly startDate: string; readonly endDate: string } {
  const base = parseMonthKey(month);
  return {
    startDate: toIsoDate(startOfMonth(base)),
    endDate: toIsoDate(endOfMonth(base)),
  };
}

export function formatBusinessHeaderDate(iso: string): string {
  const date = parseIsoDate(iso);
  return `${date.getMonth() + 1}月${date.getDate()}日 · ${WEEKDAY_NAMES_FULL[date.getDay()]}`;
}

export function formatShortDateWithWeekday(iso: string, referenceDate?: string): string {
  const date = parseIsoDate(iso);
  const sameYear = !referenceDate || referenceDate.slice(0, 4) === iso.slice(0, 4);
  const prefix = sameYear ? "" : `${date.getFullYear()}年`;
  return `${prefix}${date.getMonth() + 1}月${date.getDate()}日 · ${WEEKDAY_NAMES_SHORT[date.getDay()]}`;
}

export function formatShortMonthDay(iso: string): string {
  const date = parseIsoDate(iso);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

export function formatMonthHeading(month: string): string {
  const date = parseMonthKey(month);
  return `${date.getFullYear()} 年 ${date.getMonth() + 1} 月`;
}

export function dayOfMonthLabel(iso: string): string {
  return iso.slice(8, 10);
}

export function formatHabitNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 10000) / 10000;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export function formatWeekdaysSummary(weekdays: readonly number[] | null): string {
  if (weekdays === null || weekdays.length === 7) return "每天";
  const sorted = [...weekdays].sort((a, b) => a - b);
  if (sorted.length === 5 && sorted.every((d, i) => d === i + 1)) return "工作日";
  if (sorted.length === 2 && sorted[0] === 6 && sorted[1] === 7) return "周末";
  return `每周${sorted.map((d) => ISO_WEEKDAYS.find((item) => item.value === d)?.short ?? d).join("、")}`;
}

export function formatRuleSummary(habit: Pick<Habit, "type" | "unit">, rule: HabitRule): string {
  const schedule = formatWeekdaysSummary(rule.weekdays);
  if (habit.type === "numeric" && rule.target_value !== null) {
    const unit = habit.unit ? ` ${habit.unit}` : "";
    return `${schedule} · 目标 ${formatHabitNumber(rule.target_value)}${unit}`;
  }
  return schedule;
}

/**
 * Derive compact, non-hardcoded quick input helper deltas from a habit's current target.
 * These are purely input shortcuts to reduce typing cost in the day editor.
 */
export function suggestQuickSteps(target: number | null): readonly number[] {
  if (!target || !Number.isFinite(target) || target <= 0) return [1];
  const candidates = [target * 0.1, target * 0.25, target * 0.5];
  const unique = new Set<number>();
  for (const raw of candidates) {
    const step = roundNiceStep(raw);
    if (step > 0 && step <= target) unique.add(step);
  }
  if (unique.size === 0) unique.add(roundNiceStep(target));
  return [...unique].sort((a, b) => a - b).slice(0, 3);
}

function roundNiceStep(raw: number): number {
  if (raw <= 0) return 0;
  if (raw < 0.5) return Math.max(0.1, Math.round(raw * 10) / 10);
  if (raw < 1) return 0.5;
  if (raw < 3) return Math.round(raw * 2) / 2;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const scaled = raw / magnitude;
  const nice = scaled < 1.5 ? 1 : scaled < 3.5 ? 2.5 : scaled < 7.5 ? 5 : 10;
  const result = nice * magnitude;
  return Number.isInteger(result) ? result : Math.round(result * 10) / 10;
}
