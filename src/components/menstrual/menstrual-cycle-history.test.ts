import { describe, expect, it } from "vitest";
import type { Period } from "@/domain/menstrual/menstrual-client";
import {
  buildCompleteCycles,
  calendarDayDiff,
  cycleBarWidthPercent,
  cycleScaleMaxDays,
  cycleYears,
  filterCyclesByYear,
  formatCycleDateRange,
  groupCyclesByYear,
  partitionCycleYears,
} from "./menstrual-cycle-history";

function period(
  id: string,
  start_date: string,
  actual_end_date: string | null = null,
  estimated_end_date: string | null = null,
): Period {
  return {
    id,
    start_date,
    actual_end_date,
    estimated_end_date,
    actual_end_date_source: actual_end_date ? "user" : null,
    record_source: "manual",
    created_at: "",
    updated_at: "",
  };
}

describe("menstrual cycle history calculation contract", () => {
  it("computes calendar day differences accurately across months, leap years, and year boundaries", () => {
    expect(calendarDayDiff("2026-11-07", "2026-12-08")).toBe(31);
    expect(calendarDayDiff("2025-12-22", "2026-01-24")).toBe(33);
    expect(calendarDayDiff("2024-02-01", "2024-03-01")).toBe(29);
    expect(calendarDayDiff("2025-02-01", "2025-03-01")).toBe(28);
    expect(calendarDayDiff("2026-03-01", "2026-04-01")).toBe(31);
    expect(calendarDayDiff("2026-10-15", "2026-11-15")).toBe(31);
    expect(calendarDayDiff("2026-07-31", "2026-11-04")).toBe(96);
    expect(calendarDayDiff("0001-01-01", "0001-01-02")).toBe(1);
  });

  it("returns no complete cycles for 0 or 1 period and never counts an open latest period", () => {
    expect(buildCompleteCycles([])).toEqual([]);
    expect(buildCompleteCycles([period("p1", "2026-01-01", "2026-01-05", "2026-01-06")])).toEqual([]);
  });

  it("computes adjacent start-date intervals in reverse chronological order and ignores end dates", () => {
    const periods = [
      period("p3", "2026-11-04", "2026-11-07", "2026-11-09"),
      period("p1", "2026-07-01", null, "2026-07-06"),
      period("p2", "2026-07-31", "2026-08-05", null),
    ];
    expect(buildCompleteCycles(periods)).toEqual([
      {
        key: "2026-07-31_2026-11-04",
        startDate: "2026-07-31",
        nextStartDate: "2026-11-04",
        cycleDays: 96,
        year: 2026,
      },
      {
        key: "2026-07-01_2026-07-31",
        startDate: "2026-07-01",
        nextStartDate: "2026-07-31",
        cycleDays: 30,
        year: 2026,
      },
    ]);
  });

  it("keeps very long gaps without excluding or clamping them", () => {
    const periods = [
      period("p1", "2024-01-10"),
      period("p2", "2025-06-15"),
      period("p3", "2025-07-16"),
    ];
    const cycles = buildCompleteCycles(periods);
    expect(cycles.map(c => [c.startDate, c.nextStartDate, c.cycleDays, c.year])).toEqual([
      ["2025-06-15", "2025-07-16", 31, 2025],
      ["2024-01-10", "2025-06-15", 522, 2024],
    ]);
    expect(cycleScaleMaxDays(cycles)).toBe(522);
    expect(cycleBarWidthPercent(522, 522)).toBe(100);
    expect(cycleBarWidthPercent(31, 522)).toBeCloseTo((31 / 522) * 100, 6);
  });

  it("deduplicates duplicate start dates defensively after sorting", () => {
    const periods = [
      period("b", "2026-02-01"),
      period("a1", "2026-01-01"),
      period("a2", "2026-01-01"),
    ];
    expect(buildCompleteCycles(periods)).toEqual([
      {
        key: "2026-01-01_2026-02-01",
        startDate: "2026-01-01",
        nextStartDate: "2026-02-01",
        cycleDays: 31,
        year: 2026,
      },
    ]);
  });

  it("categorizes year-crossing cycles by start date year, extracts descending years, and filters cleanly", () => {
    const periods = [
      period("p1", "2024-11-20"),
      period("p2", "2024-12-22"),
      period("p3", "2025-01-24"),
      period("p4", "2025-12-10"),
      period("p5", "2026-01-12"),
    ];
    const cycles = buildCompleteCycles(periods);
    expect(cycleYears(cycles)).toEqual([2025, 2024]);
    expect(filterCyclesByYear(cycles, "all")).toHaveLength(4);
    expect(filterCyclesByYear(cycles, 2025).map(c => c.key)).toEqual([
      "2025-12-10_2026-01-12",
      "2025-01-24_2025-12-10",
    ]);
    expect(filterCyclesByYear(cycles, 2024).map(c => c.key)).toEqual([
      "2024-12-22_2025-01-24",
      "2024-11-20_2024-12-22",
    ]);
    expect(filterCyclesByYear(cycles, 2026)).toEqual([]);

    expect(groupCyclesByYear(cycles).map(g => [g.year, g.cycles.length])).toEqual([
      [2025, 2],
      [2024, 2],
    ]);
  });

  it("formats same-year and cross-year date ranges clearly", () => {
    expect(formatCycleDateRange("2026-11-07", "2026-12-08")).toBe("11月7日 → 12月8日");
    expect(formatCycleDateRange("2025-12-10", "2026-01-12")).toBe("12月10日 → 2026年1月12日");
  });

  it("keeps bar length proportional to a shared dataset scale across filtered years", () => {
    const all = buildCompleteCycles([
      period("p1", "2025-10-01"),
      period("p2", "2025-11-01"),
      period("p3", "2026-01-01"),
      period("p4", "2026-04-07"),
    ]);
    const scaleMax = cycleScaleMaxDays(all);
    expect(scaleMax).toBe(96);
    const in2025 = filterCyclesByYear(all, 2025);
    expect(cycleBarWidthPercent(in2025[1].cycleDays, scaleMax)).toBeCloseTo((31 / 96) * 100, 6);
    expect(cycleBarWidthPercent(0, scaleMax)).toBe(0);
    expect(cycleBarWidthPercent(30, 0)).toBe(0);
  });

  it("partitions years into the two most recent inline tabs and older overflow years", () => {
    expect(partitionCycleYears([])).toEqual({ visibleYears: [], overflowYears: [] });
    expect(partitionCycleYears([2026])).toEqual({ visibleYears: [2026], overflowYears: [] });
    expect(partitionCycleYears([2026, 2025])).toEqual({ visibleYears: [2026, 2025], overflowYears: [] });
    expect(partitionCycleYears([2026, 2025, 2024])).toEqual({
      visibleYears: [2026, 2025],
      overflowYears: [2024],
    });
    expect(partitionCycleYears([2026, 2025, 2024, 2023])).toEqual({
      visibleYears: [2026, 2025],
      overflowYears: [2024, 2023],
    });
  });
});
