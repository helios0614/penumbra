import type { Period } from "@/domain/menstrual/menstrual-client";

export type PeriodDurationSource = "actual" | "estimated";

export interface CompleteCycle {
  readonly key: string;
  readonly startDate: string;
  readonly nextStartDate: string;
  readonly cycleDays: number;
  readonly periodDays: number | null;
  readonly periodDaysSource: PeriodDurationSource | null;
  readonly year: number;
}

export interface BuildCompleteCyclesOptions {
  readonly includeEstimatedEnd?: boolean;
}

export type CycleYearFilter = "all" | number;

export interface CycleYearGroup {
  readonly year: number;
  readonly cycles: readonly CompleteCycle[];
}

export const DEFAULT_VISIBLE_CYCLE_YEARS = 2;
export const CYCLE_BAR_SCALE_MEDIAN_MULTIPLIER = 1.2;

export interface CycleYearTabs {
  readonly visibleYears: readonly number[];
  readonly overflowYears: readonly number[];
}

const isoDatePattern = /^(\d{4})-(\d{2})-(\d{2})$/;
const msPerDay = 86_400_000;

function parseDateParts(key: string): readonly [year: number, month: number, day: number] | null {
  const match = isoDatePattern.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return [year, month, day];
}

function utcDayNumber(key: string): number | null {
  const parts = parseDateParts(key);
  if (!parts) return null;
  const date = new Date(0);
  date.setUTCFullYear(parts[0], parts[1] - 1, parts[2]);
  return Math.round(date.getTime() / msPerDay);
}

/** Natural calendar day difference using UTC dates to avoid timezone or DST drift. */
export function calendarDayDiff(startDate: string, nextStartDate: string): number {
  const start = utcDayNumber(startDate);
  const next = utcDayNumber(nextStartDate);
  if (start === null || next === null) return 0;
  return next - start;
}

function inclusivePeriodDays(startDate: string, endDate: string | null | undefined): number | null {
  if (!endDate || parseDateParts(endDate) === null) return null;
  const diff = calendarDayDiff(startDate, endDate);
  return diff >= 0 ? diff + 1 : null;
}

/**
 * Derive complete cycles from consecutive period start dates in reverse chronological order.
 * Period duration uses actual_end_date, falling back to estimated_end_date only when enabled by settings.
 */
export function buildCompleteCycles(
  periods: readonly Pick<Period, "start_date" | "actual_end_date" | "estimated_end_date">[],
  options: BuildCompleteCyclesOptions = {},
): readonly CompleteCycle[] {
  const includeEstimatedEnd = Boolean(options.includeEstimatedEnd);
  const validPeriods = periods
    .filter(period => parseDateParts(period.start_date) !== null)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));

  const uniquePeriods: Pick<Period, "start_date" | "actual_end_date" | "estimated_end_date">[] = [];
  for (const period of validPeriods) {
    if (uniquePeriods[uniquePeriods.length - 1]?.start_date !== period.start_date) {
      uniquePeriods.push(period);
    }
  }

  const cycles: CompleteCycle[] = [];
  for (let i = 0; i < uniquePeriods.length - 1; i++) {
    const current = uniquePeriods[i];
    const next = uniquePeriods[i + 1];
    const startDate = current.start_date;
    const nextStartDate = next.start_date;
    const cycleDays = calendarDayDiff(startDate, nextStartDate);
    if (cycleDays <= 0) continue;

    const actualDays = inclusivePeriodDays(startDate, current.actual_end_date);
    const estimatedDays = actualDays === null && includeEstimatedEnd
      ? inclusivePeriodDays(startDate, current.estimated_end_date)
      : null;
    const periodDays = actualDays ?? estimatedDays;
    const periodDaysSource: PeriodDurationSource | null = actualDays !== null
      ? "actual"
      : estimatedDays !== null
        ? "estimated"
        : null;

    cycles.push({
      key: `${startDate}_${nextStartDate}`,
      startDate,
      nextStartDate,
      cycleDays,
      periodDays,
      periodDaysSource,
      year: Number(startDate.slice(0, 4)),
    });
  }

  return cycles.reverse();
}

export function cycleYears(cycles: readonly CompleteCycle[]): readonly number[] {
  const years = new Set<number>();
  for (const cycle of cycles) years.add(cycle.year);
  return Array.from(years).sort((a, b) => b - a);
}

export function partitionCycleYears(
  years: readonly number[],
  visibleCount: number = DEFAULT_VISIBLE_CYCLE_YEARS,
): CycleYearTabs {
  const limit = Math.max(0, Math.floor(visibleCount));
  return {
    visibleYears: years.slice(0, limit),
    overflowYears: years.slice(limit),
  };
}

export function filterCyclesByYear(
  cycles: readonly CompleteCycle[],
  filter: CycleYearFilter,
): readonly CompleteCycle[] {
  return filter === "all" ? cycles : cycles.filter(cycle => cycle.year === filter);
}

export function groupCyclesByYear(cycles: readonly CompleteCycle[]): readonly CycleYearGroup[] {
  const groups: { year: number; cycles: CompleteCycle[] }[] = [];
  for (const cycle of cycles) {
    const current = groups[groups.length - 1];
    if (current && current.year === cycle.year) current.cycles.push(cycle);
    else groups.push({ year: cycle.year, cycles: [cycle] });
  }
  return groups;
}

export function cycleScaleMaxDays(cycles: readonly CompleteCycle[]): number {
  const days = cycles
    .map(cycle => cycle.cycleDays)
    .filter(value => value > 0)
    .sort((a, b) => a - b);
  if (days.length === 0) return 0;
  const mid = Math.floor(days.length / 2);
  const median = days.length % 2 === 1 ? days[mid] : (days[mid - 1] + days[mid]) / 2;
  return median * CYCLE_BAR_SCALE_MEDIAN_MULTIPLIER;
}

export function cycleBarWidthPercent(cycleDays: number, scaleMaxDays: number): number {
  if (cycleDays <= 0 || scaleMaxDays <= 0) return 0;
  return Math.min(100, (cycleDays / scaleMaxDays) * 100);
}

/**
 * Period bar width relative to its outer cycle bar, keeping the exact same daily pixel width
 * as the outer bar across short, normal, and capped cycles without overflowing.
 */
export function periodBarWidthPercent(
  periodDays: number | null,
  cycleDays: number,
  scaleMaxDays: number,
): number {
  if (!periodDays || periodDays <= 0 || cycleDays <= 0 || scaleMaxDays <= 0) return 0;
  const renderedCycleDays = Math.min(cycleDays, scaleMaxDays);
  const renderedPeriodDays = Math.min(periodDays, renderedCycleDays);
  return (renderedPeriodDays / renderedCycleDays) * 100;
}

export function formatCycleDateRange(startDate: string, nextStartDate: string): string {
  const start = parseDateParts(startDate);
  const next = parseDateParts(nextStartDate);
  if (!start || !next) return `${startDate} → ${nextStartDate}`;
  const startText = `${start[1]}月${start[2]}日`;
  const nextText = next[0] === start[0] ? `${next[1]}月${next[2]}日` : `${next[0]}年${next[1]}月${next[2]}日`;
  return `${startText} → ${nextText}`;
}
