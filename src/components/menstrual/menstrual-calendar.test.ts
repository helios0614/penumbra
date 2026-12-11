import { describe, expect, it } from "vitest";
import type { DailyRecord, Period, PeriodEndPrediction, NextStartPrediction } from "@/domain/menstrual/menstrual-client";
import {
  calendarDate, dateKey, menstrualDayMarkers, nextPeriodRange, nextStartCountdown, nextStartNote, ongoingPeriod, periodsForDays, projectMenstrualDay,
} from "./menstrual-calendar";

function period(id: string, start_date: string, actual_end_date: string | null, estimated_end_date: string | null = null): Period {
  return { id, start_date, actual_end_date, estimated_end_date, actual_end_date_source: actual_end_date ? "user" : null,
    record_source: "manual", created_at: "", updated_at: "" };
}

function day(period_id: string, date: string, symptom_status: DailyRecord["symptom_status"]): DailyRecord {
  return { period_id, date, symptom_status, flow: null, symptoms: null, created_at: "", updated_at: "" };
}

const nextStart: NextStartPrediction = {
  anchor_date: null, center_date: null, cycle_days: null, source: null, algorithm: "median", window: 6,
  sample_count: 0, limited_data: true, range_start_date: null, range_end_date: null, range_kind: null,
  status: "insufficient_data", days_until_center: null, data_note: "no_period_records",
};

const forecastStart: NextStartPrediction = {
  ...nextStart, anchor_date: "2026-11-12", center_date: "2026-12-10", status: "upcoming", source: "history",
  range_start_date: "2026-12-06", range_end_date: "2026-12-16", range_kind: "empirical_min_max",
  predicted_duration_days: 8,
};
const today = "2026-12-01";

describe("menstrual calendar display contract", () => {
  it("round-trips local calendar dates and keeps inclusive year-crossing ranges", () => {
    const crossing = period("crossing", "2025-12-30", "2026-01-02");
    expect(dateKey(calendarDate("2025-12-31"))).toBe("2025-12-31");
    expect(dateKey(calendarDate("0001-01-01"))).toBe("0001-01-01");
    expect(periodsForDays([crossing], "2026-01-01", "2026-01-31", "2026-01-01")).toEqual([crossing]);
    const jan2 = projectMenstrualDay("2026-01-02", [crossing], [], null, null, "2026-01-05");
    expect(jan2.records).toEqual([{ period: crossing, dayNumber: 4, daily: undefined, isStart: false, isEnd: true, isOngoing: false }]);
    expect(projectMenstrualDay("2026-01-03", [crossing], [], null, null, "2026-01-05").records).toEqual([]);
  });

  it("projects the November 6–12 confirmed period inclusively without daily or estimate data", () => {
    const confirmed = period("confirmed", "2026-11-06", "2026-11-12");
    for (let day = 5; day <= 13; day++) {
      const date = `2026-11-${String(day).padStart(2, "0")}`;
      const result = projectMenstrualDay(date, [confirmed], [], null, null, "2026-11-18");
      if (day === 5 || day === 13) expect(result.records).toEqual([]);
      else expect(result.records).toEqual([{
        period: confirmed, dayNumber: day - 5, daily: undefined, isStart: day === 6, isEnd: day === 12, isOngoing: false,
      }]);
      expect(result.endEstimates).toEqual([]);
      expect(menstrualDayMarkers(date, result)).toMatchObject({
        actual: day >= 6 && day <= 12,
        actualBefore: day >= 7 && day <= 12,
        actualAfter: day >= 6 && day <= 11,
        forecast: false,
      });
    }
  });

  it("keeps an older superseded open period separate from a newer ongoing period across months", () => {
    const open = period("open", "2026-01-30", null, "2026-02-03");
    const newer = period("newer", "2026-02-14", null);
    const saved = day(open.id, "2026-02-20", "none");
    expect(periodsForDays([open, newer], "2026-02-01", "2026-02-28", "2026-02-20")).toEqual([open, newer]);
    expect(ongoingPeriod([open, newer], "2026-02-20")).toBe(newer);
    expect(projectMenstrualDay(open.start_date, [open], [], null, null, "2026-01-30").records[0]?.isStart).toBe(true);
    const estimated = projectMenstrualDay("2026-02-01", [open, newer], [], null, null, "2026-02-20");
    expect(estimated.records).toEqual([]);
    expect(estimated.endEstimates).toEqual([{ period: open, date: "2026-02-03", kind: "saved" }]);
    const feb19 = projectMenstrualDay("2026-02-19", [open, newer], [], null, null, "2026-02-20");
    expect(feb19.records).toEqual([{ period: newer, dayNumber: 6, daily: undefined, isStart: false, isEnd: false, isOngoing: true }]);
    const feb20 = projectMenstrualDay(saved.date, [open, newer], [saved], null, null, "2026-02-20");
    expect(feb20.records.map(r => [r.period.id, r.isOngoing, r.daily])).toEqual([
      ["open", false, saved],
      ["newer", true, undefined],
    ]);
  });

  it("preserves coincident records and keeps a visible month and selected date relevant independently", () => {
    const a = period("a", "2026-01-30", "2026-02-05");
    const b = period("b", "2026-02-01", "2026-02-04");
    const c = period("c", "2026-03-08", "2026-03-10");
    const date = "2026-02-03";
    expect(periodsForDays([a, b, c], "2026-03-01", "2026-03-31", date)).toEqual([a, b, c]);
    const result = projectMenstrualDay(date, [a, b, c], [day(a.id, date, "unrecorded"), day(b.id, date, "none")], null, null, "2026-03-15");
    expect(result.records.map(r => [r.period.id, r.dayNumber, r.daily?.symptom_status])).toEqual([
      ["a", 5, "unrecorded"], ["b", 3, "none"],
    ]);
  });

  it("uses an end prediction only for its own open event", () => {
    const old = period("old", "2026-02-01", null, "2026-02-03");
    const latest = period("latest", "2026-02-02", null, "2026-02-04");
    const end: PeriodEndPrediction = { period_id: latest.id, status: "predicted", source: "history", actual_end_date: null,
      predicted_end_date: "2026-02-06", estimated_end_date: "2026-02-04", duration_days: 5,
      actual_sample_count: 1, estimated_sample_count: 0, days_until_end: 2 };
    expect(projectMenstrualDay("2026-02-05", [old, latest], [], null, end, "2026-02-02").endEstimates).toEqual([
      { period: latest, date: "2026-02-06", kind: "dynamic" },
    ]);
    expect(projectMenstrualDay("2026-02-05", [old], [], null, end, "2026-02-02").endEstimates).toEqual([]);
  });

  it("connects future estimated days on day 1 without extending the start or an isolated observed day", () => {
    const open = period("open", "2026-11-06", null, "2026-11-12");
    const saved = day(open.id, "2026-11-15", "none");
    const markers = (date: string) => menstrualDayMarkers(date, projectMenstrualDay(
      date, [open], date === saved.date ? [saved] : [], null, null, "2026-11-06",
    ));
    expect(markers(open.start_date)).toMatchObject({ actual: true, actualAfter: false, forecast: false });
    expect(markers("2026-11-07")).toMatchObject({ actual: false, estimated: true, estimatedBefore: false, estimatedAfter: true });
    expect(markers("2026-11-09")).toMatchObject({ actual: false, estimated: true, estimatedBefore: true, estimatedAfter: true });
    expect(markers("2026-11-12")).toMatchObject({ actual: false, estimated: true, estimatedBefore: true, estimatedAfter: false });
    expect(markers("2026-11-13")).toMatchObject({ actual: false, forecast: false });
    expect(markers(saved.date)).toMatchObject({ actual: true, daily: true, actualBefore: false, actualAfter: false, forecast: false });
  });

  it("keeps range joins across the year and does not join adjacent separate events", () => {
    const crossing = period("crossing", "2026-12-31", "2027-01-02");
    const next = period("next", "2027-01-03", "2027-01-04");
    const markers = (date: string) => menstrualDayMarkers(date, projectMenstrualDay(date, [crossing, next], [], null, null, "2027-01-05"));
    expect(markers("2026-12-31")).toMatchObject({ actualBefore: false, actualAfter: true });
    expect(markers("2027-01-01")).toMatchObject({ actualBefore: true, actualAfter: true });
    expect(markers("2027-01-02")).toMatchObject({ actualBefore: true, actualAfter: false });
    expect(markers("2027-01-03")).toMatchObject({ actualBefore: false, actualAfter: true });
  });

  it("renders cold start, an initial center without a range, and elapsed predictions distinctly", () => {
    expect(nextStartNote(nextStart)).toBe("记录经期后可查看预测");
    expect(nextStartNote({ ...nextStart, status: "date_out_of_range" })).toBe("预计日期超出可显示范围");
    expect(nextStartNote({ ...nextStart, data_note: "no_complete_cycles" })).toBe("预测数据不足");
    const initial: NextStartPrediction = { ...nextStart, center_date: "2026-02-28", status: "upcoming",
      source: "history", data_note: "limited_cycles", sample_count: 1 };
    expect(nextStartNote(initial)).toBe("初步预测");
    expect(projectMenstrualDay("2026-02-27", [], [], initial, null, "2026-02-20").nextStart).toBeNull();
    expect(projectMenstrualDay(initial.center_date!, [], [], initial, null, "2026-02-20")).toMatchObject({ records: [], nextStart: "center" });
    const elapsed: NextStartPrediction = { ...initial, range_start_date: "2026-02-26", range_end_date: "2026-03-02",
      status: "past_range", range_kind: "empirical_min_max" };
    expect(nextStartNote(elapsed)).toBe("已过参考范围");
    expect(projectMenstrualDay("2026-03-01", [], [], elapsed, null, "2026-03-05")).toMatchObject({ records: [], nextStart: "range" });
    expect(projectMenstrualDay("2026-03-01", [], [], { ...elapsed, range_end_date: null }, null, "2026-03-05")).toMatchObject({ nextStart: null });
  });

  it("formats backend days_until_center only for active upcoming or current-day forecasts", () => {
    expect(nextStartCountdown({ ...forecastStart, status: "upcoming", days_until_center: 8 })).toBe("还有 8 天");
    expect(nextStartCountdown({ ...forecastStart, status: "in_range", days_until_center: 2 })).toBe("还有 2 天");
    expect(nextStartCountdown({ ...forecastStart, status: "at_center", days_until_center: 0 })).toBe("预计今天");
    expect(nextStartCountdown({ ...forecastStart, status: "past_center", days_until_center: -1 })).toBeNull();
    expect(nextStartCountdown({ ...forecastStart, status: "past_range", days_until_center: -7 })).toBeNull();
    expect(nextStartCountdown({ ...forecastStart, status: "upcoming", days_until_center: null })).toBeNull();
    expect(nextStartCountdown({ ...forecastStart, status: "upcoming", days_until_center: 2.5 })).toBeNull();
    expect(nextStartCountdown({ ...nextStart, status: "insufficient_data", days_until_center: 5 })).toBeNull();
    expect(nextStartCountdown({ ...nextStart, status: "date_out_of_range", days_until_center: 5 })).toBeNull();
  });
});

describe("next period calendar forecast", () => {
  it.each([
    ["2026-12-01", 4, "2026-12-04"],
    ["2026-12-10", 8, "2026-12-17"],
    ["2026-12-30", 5, "2027-01-03"],
    ["2027-01-30", 4, "2027-02-02"],
    ["2026-12-10", 1, "2026-12-10"],
  ])("projects an inclusive range from %s for %s days", (start, predicted_duration_days, end) => {
    expect(nextPeriodRange({ ...forecastStart, center_date: start, predicted_duration_days }, today)).toEqual({ start, end });
  });

  it("requires the center and a usable duration prediction, even when the reference bounds exist", () => {
    expect(nextPeriodRange({ ...forecastStart, center_date: null }, today)).toBeNull();
    expect(nextPeriodRange(null, today)).toBeNull();
    for (const predicted_duration_days of [null, undefined, 0, 2.5]) {
      expect(nextPeriodRange({ ...forecastStart, predicted_duration_days }, today)).toBeNull();
    }
    expect(nextPeriodRange({ ...forecastStart, center_date: "2026-02-30" }, today)).toBeNull();
    expect(nextPeriodRange({ ...forecastStart, center_date: "9999-12-30" }, today)).toBeNull();
  });

  it("omits elapsed forecasts while retaining a range that still includes today", () => {
    const elapsed = { ...forecastStart, status: "past_range" } as const;
    expect(nextPeriodRange(elapsed, "2026-12-18")).toBeNull();
    expect(nextPeriodRange(elapsed, "2026-12-17")).toEqual({ start: "2026-12-10", end: "2026-12-17" });
  });

  it("uses the projected period for the band and keeps it out of actual records", () => {
    const range = nextPeriodRange(forecastStart, today);
    const markers = (date: string, periods: readonly Period[] = []) => {
      const day = projectMenstrualDay(date, periods, [], forecastStart, null, today);
      return menstrualDayMarkers(date, day, range);
    };
    expect(markers("2026-12-06")).toMatchObject({ nextPeriod: false, forecast: false });
    expect(markers("2026-12-10")).toMatchObject({ nextPeriod: true, forecast: true, actual: false, daily: false });
    expect(markers("2026-12-17")).toMatchObject({ nextPeriod: true, forecast: true, actual: false });
    expect(markers("2026-12-18")).toMatchObject({ nextPeriod: false, forecast: false });
    expect(markers("2026-12-10", [period("actual", "2026-12-10", "2026-12-11")])).toMatchObject({ nextPeriod: false, forecast: false, actual: true });
    expect(markers("2026-12-10", [period("older-open", "2026-12-09", null, "2026-12-11")])).toMatchObject({ nextPeriod: false, forecast: true, estimated: true });
  });
});

describe("ongoing period calendar projection contract", () => {
  it("selects only the latest period started on or before today when it has no actual end date", () => {
    const closed = period("closed", "2026-11-10", "2026-11-15");
    const olderOpen = period("older-open", "2026-11-28", null, "2026-12-03");
    const currentOpen = period("current-open", "2026-12-10", null, "2026-12-17");
    const futureOpen = period("future-open", "2026-12-20", null);
    expect(ongoingPeriod([closed], "2026-12-11")).toBeNull();
    expect(ongoingPeriod([olderOpen, closed], "2026-12-11")).toBe(olderOpen);
    expect(ongoingPeriod([olderOpen, period("newer-closed", "2026-12-10", "2026-12-12")], "2026-12-15")).toBeNull();
    expect(ongoingPeriod([olderOpen, currentOpen, futureOpen], "2026-12-11")).toBe(currentOpen);
    expect(ongoingPeriod([futureOpen], "2026-12-11")).toBeNull();
  });

  it("projects ongoing days through today as actual without daily records and starts forecast on tomorrow", () => {
    const open = period("open", "2026-12-10", null, "2026-12-17");
    const day1Daily = day(open.id, "2026-12-10", "none");
    const asOf = "2026-12-11";
    const project = (date: string) => projectMenstrualDay(
      date, [open], date === day1Daily.date ? [day1Daily] : [], null, null, asOf,
    );

    const dec10 = project("2026-12-10");
    const dec11 = project("2026-12-11");
    const dec12 = project("2026-12-12");
    const dec17 = project("2026-12-17");

    expect(dec10.records).toEqual([{ period: open, dayNumber: 1, daily: day1Daily, isStart: true, isEnd: false, isOngoing: true }]);
    expect(dec11.records).toEqual([{ period: open, dayNumber: 2, daily: undefined, isStart: false, isEnd: false, isOngoing: true }]);
    expect(dec11.endEstimates).toEqual([{ period: open, date: "2026-12-17", kind: "saved" }]);
    expect(dec12.records).toEqual([]);

    expect(menstrualDayMarkers("2026-12-10", dec10)).toMatchObject({
      actual: true, actualBefore: false, actualAfter: true, estimated: false, forecast: false, daily: true,
    });
    expect(menstrualDayMarkers("2026-12-11", dec11)).toMatchObject({
      actual: true, actualBefore: true, actualAfter: false, estimated: false, forecast: false, daily: false,
    });
    expect(menstrualDayMarkers("2026-12-12", dec12)).toMatchObject({
      actual: false, estimated: true, estimatedBefore: false, estimatedAfter: true, forecast: true, daily: false,
    });
    expect(menstrualDayMarkers("2026-12-17", dec17)).toMatchObject({
      actual: false, estimated: true, estimatedBefore: true, estimatedAfter: false, forecast: true, daily: false,
    });
  });

  it("continues ongoing status past estimated end date, across year boundaries, and overrides overlapping next-period forecast", () => {
    const open = period("open", "2026-12-30", null, "2027-01-02");
    const asOf = "2027-01-05";
    const overlapForecast: NextStartPrediction = {
      ...forecastStart, anchor_date: "2026-12-30", center_date: "2027-01-04", predicted_duration_days: 5,
    };
    const nextRange = nextPeriodRange(overlapForecast, asOf);

    const project = (date: string) => projectMenstrualDay(date, [open], [], overlapForecast, null, asOf);
    expect(project("2027-01-01").records[0]).toMatchObject({ dayNumber: 3, isOngoing: true });
    expect(project("2027-01-05").records[0]).toMatchObject({ dayNumber: 7, isOngoing: true });
    expect(project("2027-01-06").records).toEqual([]);

    expect(menstrualDayMarkers("2026-12-30", project("2026-12-30"), nextRange)).toMatchObject({
      actual: true, actualBefore: false, actualAfter: true, forecast: false,
    });
    expect(menstrualDayMarkers("2027-01-04", project("2027-01-04"), nextRange)).toMatchObject({
      actual: true, actualBefore: true, actualAfter: true, nextPeriod: false, forecast: false,
    });
    expect(menstrualDayMarkers("2027-01-05", project("2027-01-05"), nextRange)).toMatchObject({
      actual: true, actualBefore: true, actualAfter: false, nextPeriod: false, forecast: false,
    });
    expect(menstrualDayMarkers("2027-01-06", project("2027-01-06"), nextRange)).toMatchObject({
      actual: false, nextPeriod: true, forecast: true,
    });
  });
});
