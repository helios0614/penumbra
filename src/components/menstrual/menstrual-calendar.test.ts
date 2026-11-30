import { describe, expect, it } from "vitest";
import type { DailyRecord, Period, PeriodEndPrediction, NextStartPrediction } from "@/domain/menstrual/menstrual-client";
import { calendarDate, dateKey, nextStartNote, periodsForDays, projectMenstrualDay } from "./menstrual-calendar";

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

describe("menstrual calendar display contract", () => {
  it("round-trips local calendar dates and keeps inclusive year-crossing ranges", () => {
    const crossing = period("crossing", "2025-12-30", "2026-01-02");
    expect(dateKey(calendarDate("2025-12-31"))).toBe("2025-12-31");
    expect(dateKey(calendarDate("0001-01-01"))).toBe("0001-01-01");
    expect(periodsForDays([crossing], "2026-01-01", "2026-01-31", "2026-01-01")).toEqual([crossing]);
    const jan2 = projectMenstrualDay("2026-01-02", [crossing], [], null, null);
    expect(jan2.records).toEqual([{ period: crossing, dayNumber: 4, daily: undefined, isStart: false, isEnd: true }]);
    expect(projectMenstrualDay("2026-01-03", [crossing], [], null, null).records).toEqual([]);
  });

  it("keeps an open start, its estimate and a later saved day separate across months", () => {
    const open = period("open", "2026-01-30", null, "2026-02-03");
    const newer = period("newer", "2026-02-14", null);
    const saved = day(open.id, "2026-02-20", "none");
    expect(periodsForDays([open, newer], "2026-02-01", "2026-02-28", "2026-02-20")).toEqual([open, newer]);
    expect(projectMenstrualDay(open.start_date, [open], [], null, null).records[0]?.isStart).toBe(true);
    const estimated = projectMenstrualDay("2026-02-01", [open, newer], [], null, null);
    expect(estimated.records).toEqual([]);
    expect(estimated.endEstimates).toEqual([{ period: open, date: "2026-02-03", kind: "saved" }]);
    expect(projectMenstrualDay("2026-02-19", [open, newer], [], null, null).records).toEqual([]);
    expect(projectMenstrualDay(saved.date, [open, newer], [saved], null, null).records[0]?.daily).toBe(saved);
  });

  it("preserves coincident records and keeps a visible month and selected date relevant independently", () => {
    const a = period("a", "2026-01-30", "2026-02-05");
    const b = period("b", "2026-02-01", "2026-02-04");
    const c = period("c", "2026-03-08", "2026-03-10");
    const date = "2026-02-03";
    expect(periodsForDays([a, b, c], "2026-03-01", "2026-03-31", date)).toEqual([a, b, c]);
    const result = projectMenstrualDay(date, [a, b, c], [day(a.id, date, "unrecorded"), day(b.id, date, "none")], null, null);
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
    expect(projectMenstrualDay("2026-02-05", [old, latest], [], null, end).endEstimates).toEqual([
      { period: latest, date: "2026-02-06", kind: "dynamic" },
    ]);
    expect(projectMenstrualDay("2026-02-05", [old], [], null, end).endEstimates).toEqual([]);
  });

  it("renders cold start, an initial center without a range, and elapsed predictions distinctly", () => {
    expect(nextStartNote(nextStart)).toBe("记录经期后可查看预测");
    expect(nextStartNote({ ...nextStart, status: "date_out_of_range" })).toBe("预计日期超出可显示范围");
    expect(nextStartNote({ ...nextStart, data_note: "no_complete_cycles" })).toBe("预测数据不足");
    const initial: NextStartPrediction = { ...nextStart, center_date: "2026-02-28", status: "upcoming",
      source: "history", data_note: "limited_cycles", sample_count: 1 };
    expect(nextStartNote(initial)).toBe("初步预测");
    expect(projectMenstrualDay("2026-02-27", [], [], initial, null).nextStart).toBeNull();
    expect(projectMenstrualDay(initial.center_date!, [], [], initial, null)).toMatchObject({ records: [], nextStart: "center" });
    const elapsed: NextStartPrediction = { ...initial, range_start_date: "2026-02-26", range_end_date: "2026-03-02",
      status: "past_range", range_kind: "empirical_min_max" };
    expect(nextStartNote(elapsed)).toBe("已过参考范围");
    expect(projectMenstrualDay("2026-03-01", [], [], elapsed, null)).toMatchObject({ records: [], nextStart: "range" });
    expect(projectMenstrualDay("2026-03-01", [], [], { ...elapsed, range_end_date: null }, null).nextStart).toBeNull();
  });
});
