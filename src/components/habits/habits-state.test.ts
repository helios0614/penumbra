import { describe, expect, it } from "vitest";
import type { Habit, HabitCalendar, HabitDay, HabitsOverview } from "@/domain/habits/habits-types";
import { HABIT_COLOR_PRESETS, habitColorStyle, isValidHabitHex, toSixDigitHex } from "./habits-colors";
import {
  formatBusinessHeaderDate,
  formatHabitNumber,
  formatRuleSummary,
  formatWeekdaysSummary,
  monthBounds,
  shiftMonthKey,
  suggestQuickSteps,
} from "./habits-format";
import { resolveHabitIcon } from "./habits-icons";
import {
  computeProgressPercent,
  getDayTarget,
  getDayVisualState,
  isDayInteractive,
  isTodayWriteBlockedByArchive,
  patchCalendarWithDay,
  patchHistoryWithDay,
  patchOverviewWithDay,
} from "./habits-state";

function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: "h1",
    name: "喝水",
    icon: "droplet",
    color: "#8EADC8",
    type: "numeric",
    unit: "ml",
    quick_increment: null,
    start_date: "2026-11-20",
    sort_order: 0,
    archived: false,
    created_at: 1,
    updated_at: 1,
    rule: { effective_from: "2026-11-20", target_value: 1500, weekdays: null },
    pending_rule: null,
    ...overrides,
  };
}

function makeDay(date: string, overrides: Partial<HabitDay> = {}): HabitDay {
  return {
    date,
    availability: "active",
    planned: true,
    target_value: 1500,
    record: null,
    ...overrides,
  };
}

describe("habits color, icon, and formatting utilities", () => {
  it("validates backend HEX formats and derives light/dark readable inks", () => {
    expect(HABIT_COLOR_PRESETS).toHaveLength(12);
    expect(isValidHabitHex("#8EADC8")).toBe(true);
    expect(isValidHabitHex("#fFa")).toBe(true);
    expect(isValidHabitHex("#8EADC8CC")).toBe(true);
    expect(isValidHabitHex("red")).toBe(false);
    expect(toSixDigitHex("#fFa")).toBe("#FFFFAA");

    const paleStyle = habitColorStyle("#DFCA88") as Record<string, string>;
    expect(paleStyle["--habit-color"]).toBe("#DFCA88");
    expect(paleStyle["--habit-ink-light"]).not.toBe("#DFCA88");
    expect(paleStyle["--habit-fg"]).toBe("#1A1A1A");
  });

  it("falls back safely for unknown legacy icons", () => {
    expect(resolveHabitIcon("droplet")).toBeDefined();
    expect(resolveHabitIcon("footsteps")).toBe(resolveHabitIcon("footprints"));
    expect(resolveHabitIcon("legacy-unknown-icon")).toBe(resolveHabitIcon("sparkles"));
  });

  it("formats backend business dates, ISO weekdays, numeric targets, and quick steps", () => {
    expect(formatBusinessHeaderDate("2026-12-02")).toBe("12月2日 · 星期三");
    expect(formatWeekdaysSummary(null)).toBe("每天");
    expect(formatWeekdaysSummary([1, 2, 3, 4, 5])).toBe("工作日");
    expect(formatWeekdaysSummary([6, 7])).toBe("周末");
    expect(formatWeekdaysSummary([1, 3, 5])).toBe("每周一、三、五");
    expect(formatHabitNumber(6.300000000000001)).toBe("6.3");
    expect(formatRuleSummary(makeHabit(), makeHabit().rule)).toBe("每天 · 目标 1500 ml");
    expect(shiftMonthKey("2026-12", 1)).toBe("2027-01");
    expect(monthBounds("2024-02")).toEqual({ startDate: "2024-02-01", endDate: "2024-02-29" });
    expect(suggestQuickSteps(1500)).toEqual([250, 500, 1000]);
    expect(suggestQuickSteps(5)).toEqual([0.5, 1.5, 2.5]);
  });
});

describe("habits day visual states and optimistic/authoritative patching", () => {
  it("distinguishes completed, partial, planned, unplanned, archived, before_start, and future days", () => {
    const today = "2026-12-02";
    expect(getDayVisualState(makeDay("2026-11-19", { availability: "before_start", planned: false }), "numeric", today).kind).toBe("before_start");
    expect(getDayVisualState(makeDay("2026-12-03", { planned: true }), "numeric", today).kind).toBe("future");
    expect(getDayVisualState(makeDay("2026-12-01", { planned: true }), "numeric", today).kind).toBe("planned_empty");
    expect(getDayVisualState(makeDay("2026-12-01", { planned: false }), "numeric", today).kind).toBe("unplanned_empty");
    expect(getDayVisualState(makeDay("2026-12-01", { availability: "archived", planned: false }), "numeric", today).kind).toBe("archived_empty");

    const partial = getDayVisualState(
      makeDay("2026-12-02", {
        planned: false,
        record: { id: "r1", habit_id: "h1", date: "2026-12-02", completed: false, value: 750, target_value: 1500, note: null, created_at: 1, updated_at: 1 },
      }),
      "numeric",
      today,
    );
    expect(partial.kind).toBe("partial");
    expect(partial.progressPercent).toBe(50);
    expect(partial.isUnplanned).toBe(true);

    const overTarget = getDayVisualState(
      makeDay("2026-12-02", {
        record: { id: "r2", habit_id: "h1", date: "2026-12-02", completed: true, value: 2100, target_value: 1500, note: null, created_at: 1, updated_at: 1 },
      }),
      "numeric",
      today,
    );
    expect(overTarget.kind).toBe("completed");
    expect(overTarget.progressPercent).toBe(100);
    expect(computeProgressPercent(2100, 1500)).toBe(100);
  });

  it("uses historical record target snapshot over current rule target and respects archive write rules", () => {
    const historicalDay = makeDay("2026-11-28", {
      target_value: 1000,
      record: { id: "r1", habit_id: "h1", date: "2026-11-28", completed: true, value: 1000, target_value: 1000, note: null, created_at: 1, updated_at: 1 },
    });
    expect(getDayTarget(historicalDay, 2000)).toBe(1000);
    expect(isDayInteractive(makeDay("2026-12-03"), "2026-12-02")).toBe(false);
    expect(isDayInteractive(makeDay("2026-11-19", { availability: "before_start" }), "2026-12-02")).toBe(false);
    expect(isDayInteractive(makeDay("2026-11-28", { availability: "archived" }), "2026-12-02")).toBe(true);
    expect(isTodayWriteBlockedByArchive({ archived: true }, "2026-12-02", "2026-12-02")).toBe(true);
    expect(isTodayWriteBlockedByArchive({ archived: true }, "2026-12-01", "2026-12-02")).toBe(false);
  });

  it("patches overview, calendar, and history in place without counting unplanned completions as planned", () => {
    const plannedHabit = makeHabit({ id: "h1", type: "completion", unit: null, rule: { effective_from: "2026-11-20", target_value: null, weekdays: null } });
    const unplannedHabit = makeHabit({ id: "h2", name: "拉伸", type: "completion", unit: null, rule: { effective_from: "2026-11-20", target_value: null, weekdays: [2] } });
    const overview: HabitsOverview = {
      business_date: "2026-12-02",
      planned_count: 1,
      completed_planned_count: 0,
      habits: [
        { habit: plannedHabit, today: makeDay("2026-12-02", { target_value: null, planned: true }), recent_days: [makeDay("2026-12-02", { target_value: null, planned: true })], current_streak: 0 },
        { habit: unplannedHabit, today: makeDay("2026-12-02", { target_value: null, planned: false }), recent_days: [makeDay("2026-12-02", { target_value: null, planned: false })], current_streak: 0 },
      ],
    };

    const unplannedDone = makeDay("2026-12-02", {
      target_value: null,
      planned: false,
      record: { id: "r2", habit_id: "h2", date: "2026-12-02", completed: true, value: null, target_value: null, note: null, created_at: 1, updated_at: 1 },
    });
    const afterUnplanned = patchOverviewWithDay(overview, "h2", unplannedDone);
    expect(afterUnplanned.planned_count).toBe(1);
    expect(afterUnplanned.completed_planned_count).toBe(0);
    expect(afterUnplanned.habits[1].today.record?.completed).toBe(true);

    const plannedDone = makeDay("2026-12-02", {
      target_value: null,
      planned: true,
      record: { id: "r1", habit_id: "h1", date: "2026-12-02", completed: true, value: null, target_value: null, note: null, created_at: 1, updated_at: 1 },
    });
    const afterPlanned = patchOverviewWithDay(afterUnplanned, "h1", plannedDone);
    expect(afterPlanned.completed_planned_count).toBe(1);

    const calendar: HabitCalendar = { business_date: "2026-12-02", month: "2026-12", days: [makeDay("2026-12-01"), makeDay("2026-12-02")] };
    expect(patchCalendarWithDay(calendar, plannedDone).days[1].record?.completed).toBe(true);
    expect(patchHistoryWithDay([], plannedDone, "2026-12-01", "2026-12-31")).toHaveLength(1);
  });
});
