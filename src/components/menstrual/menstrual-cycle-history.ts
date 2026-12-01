import type { Period } from "@/domain/menstrual/menstrual-client";

export interface CompleteCycle {
  readonly key: string;
  readonly startDate: string;
  readonly nextStartDate: string;
  readonly cycleDays: number;
  readonly year: number;
}

export type CycleYearFilter = "all" | number;

export interface CycleYearGroup {
  readonly year: number;
  readonly cycles: readonly CompleteCycle[];
}

export const DEFAULT_VISIBLE_CYCLE_YEARS = 2;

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

/**
 * Derive complete cycles from consecutive period start dates in reverse chronological order.
 * Only start dates participate; end dates, daily records, and elapsed time since the latest start are excluded.
 */
export function buildCompleteCycles(periods: readonly Pick<Period, "start_date">[]): readonly CompleteCycle[] {
  const validStarts = periods
    .map(period => period.start_date)
    .filter(date => parseDateParts(date) !== null)
    .sort((a, b) => a.localeCompare(b));

  const uniqueStarts: string[] = [];
  for (const date of validStarts) {
    if (uniqueStarts[uniqueStarts.length - 1] !== date) uniqueStarts.push(date);
  }

  const cycles: CompleteCycle[] = [];
  for (let i = 0; i < uniqueStarts.length - 1; i++) {
    const startDate = uniqueStarts[i];
    const nextStartDate = uniqueStarts[i + 1];
    const cycleDays = calendarDayDiff(startDate, nextStartDate);
    if (cycleDays <= 0) continue;
    cycles.push({
      key: `${startDate}_${nextStartDate}`,
      startDate,
      nextStartDate,
      cycleDays,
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
  let max = 0;
  for (const cycle of cycles) {
    if (cycle.cycleDays > max) max = cycle.cycleDays;
  }
  return max;
}

export function cycleBarWidthPercent(cycleDays: number, scaleMaxDays: number): number {
  if (cycleDays <= 0 || scaleMaxDays <= 0) return 0;
  return Math.min(100, (cycleDays / scaleMaxDays) * 100);
}

export function formatCycleDateRange(startDate: string, nextStartDate: string): string {
  const start = parseDateParts(startDate);
  const next = parseDateParts(nextStartDate);
  if (!start || !next) return `${startDate} → ${nextStartDate}`;
  const startText = `${start[1]}月${start[2]}日`;
  const nextText = next[0] === start[0] ? `${next[1]}月${next[2]}日` : `${next[0]}年${next[1]}月${next[2]}日`;
  return `${startText} → ${nextText}`;
}
