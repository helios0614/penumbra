import { readFileSync } from "node:fs";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { find, hookSession } from "@/components/chat/test-utils/hook-session";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Habit, HabitCalendar as HabitCalendarData, HabitDay, HabitDetail } from "@/domain/habits/habits-types";
import { HabitCalendar } from "./HabitCalendar";
import { HabitDetailView } from "./HabitDetailView";
import { HabitHistoryList } from "./HabitHistoryList";
import { useHabitDetail } from "./useHabitDetail";

vi.mock("react", async (original) => {
  const actual = await original<typeof React>();
  return {
    ...actual,
    ...Object.fromEntries(
      ["useState", "useRef", "useCallback", "useId", "useEffect", "useLayoutEffect", "useSyncExternalStore"].map(
        (key) => [key, vi.fn(actual[key as keyof typeof actual] as never)],
      ),
    ),
  };
});

vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ show: vi.fn(), clear: vi.fn(), dismiss: vi.fn() }),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function makeNumericHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: "h-water",
    name: "喝水",
    icon: "droplet",
    color: "#8EADC8",
    type: "numeric",
    unit: "ml",
    quick_increment: null,
    start_date: "2026-11-10",
    sort_order: 0,
    archived: false,
    created_at: 1,
    updated_at: 1,
    rule: { effective_from: "2026-12-01", target_value: 2000, weekdays: [1, 3, 5] },
    pending_rule: { effective_from: "2026-12-05", target_value: 2500, weekdays: [1, 2, 3, 4, 5] },
    ...overrides,
  };
}

function makeDetail(overrides: Partial<HabitDetail> = {}): HabitDetail {
  return {
    business_date: "2026-12-02",
    habit: makeNumericHabit(),
    record_semantics_locked: true,
    stats: {
      completed_days: 14,
      current_streak: 4,
      longest_streak: 9,
      planned_days: 20,
      completed_planned_days: 14,
      planned_completion_rate: 0.7,
    },
    ...overrides,
  };
}

function makeCalendar(month = "2026-12"): HabitCalendarData {
  const days: HabitDay[] = [
    {
      date: `${month}-01`,
      availability: "active",
      planned: false,
      target_value: 1500,
      record: {
        id: "r-1",
        habit_id: "h-water",
        date: `${month}-01`,
        completed: true,
        value: 1500,
        target_value: 1500,
        note: "非计划日也达标",
        created_at: 1,
        updated_at: 1,
      },
    },
    {
      date: `${month}-02`,
      availability: "active",
      planned: true,
      target_value: 2000,
      record: {
        id: "r-2",
        habit_id: "h-water",
        date: `${month}-02`,
        completed: false,
        value: 1000,
        target_value: 2000,
        note: "上午喝了一半",
        created_at: 1,
        updated_at: 1,
      },
    },
    {
      date: `${month}-03`,
      availability: "active",
      planned: true,
      target_value: 2000,
      record: null,
    },
  ];
  return { business_date: "2026-12-02", month, days };
}

describe("HabitCalendar & HabitHistoryList contracts", () => {
  it("renders historical target snapshots (1500 ml instead of current 2000 ml) and sorts history most-recent first", () => {
    const habit = makeNumericHabit();
    const cal = makeCalendar("2026-12");
    const html = renderToStaticMarkup(
      <HabitHistoryList
        habit={habit}
        month="2026-12"
        businessDate="2026-12-02"
        days={cal.days.slice(0, 2)}
        loading={false}
        error={null}
        onRetry={vi.fn()}
        onSelectDay={vi.fn()}
      />,
    );

    // Most recent date (12-02) appears before older date (12-01)
    expect(html.indexOf("12月2日")).toBeLessThan(html.indexOf("12月1日"));
    // Historical snapshot target (1500 ml) is displayed for 12-01, NOT current 2000 ml
    expect(html).toContain("1500");
    expect(html).toContain("/ 1500 ml");
    expect(html).toContain("非计划日");
    expect(html).toContain("非计划日也达标");
    expect(html).toContain("上午喝了一半");
  });

  it("shows return-to-current-month button on other months and disables future dates from writing", () => {
    const habit = makeNumericHabit();
    const cal = makeCalendar("2026-12");
    const onMonthChange = vi.fn();

    const currentMonthHtml = renderToStaticMarkup(
      <TooltipProvider>
        <HabitCalendar
          habit={habit}
          month="2026-12"
          businessDate="2026-12-02"
          calendar={cal}
          loading={false}
          error={null}
          onMonthChange={onMonthChange}
          onRetry={vi.fn()}
          onSelectDay={vi.fn()}
        />
      </TooltipProvider>,
    );
    expect(currentMonthHtml).toContain("2026 年 12 月");
    expect(currentMonthHtml).not.toContain("回到本月");
    expect(currentMonthHtml).toContain("habit-cal-future");
    expect(currentMonthHtml).toContain("未来计划日，不可记录");

    const prevMonthHtml = renderToStaticMarkup(
      <TooltipProvider>
        <HabitCalendar
          habit={habit}
          month="2026-11"
          businessDate="2026-12-02"
          calendar={{ business_date: "2026-12-02", month: "2026-11", days: [] }}
          loading={false}
          error={null}
          onMonthChange={onMonthChange}
          onRetry={vi.fn()}
          onSelectDay={vi.fn()}
        />
      </TooltipProvider>,
    );
    expect(prevMonthHtml).toContain("回到本月");

    const css = readFileSync(new URL("./habits.css", import.meta.url), "utf8");
    expect(css).toContain("box-shadow: inset 0 0 0 1.5px var(--habit-color, var(--color-primary));");
    expect(css).not.toContain("box-shadow: inset 0 0 0 1.5px var(--habit-ink);");
    expect(css).toMatch(/\.habit-calendar \.habit-cal-future > button \{[\s\S]*?opacity: 0\.72;/);
  });
});

describe("HabitDetailView & useHabitDetail stats, month switching, backfill, archive, and restore", () => {
  it("loads backend stats, pending_rule, and month-scoped calendar/history, and updates on month switch", async () => {
    const detail = makeDetail();
    const decCal = makeCalendar("2026-12");
    const novCal = makeCalendar("2026-11");
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/habits/h-water")) return Response.json(detail);
      if (url.includes("/calendar?month=2026-12")) return Response.json(decCal);
      if (url.includes("/calendar?month=2026-11")) return Response.json(novCal);
      if (url.includes("/days?start_date=2026-12-01&end_date=2026-12-31")) return Response.json(decCal.days.slice(0, 2));
      if (url.includes("/days?start_date=2026-11-01&end_date=2026-11-30")) return Response.json([]);
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const hooks = hookSession(() => HabitDetailView({ habitId: "h-water", initialBusinessDate: "2026-12-02", onBack: vi.fn() }));
    try {
      hooks.render();
      hooks.commit();
      let tree = hooks.render();
      await vi.waitFor(() => {
        tree = hooks.render();
        hooks.commit();
        expect(find(tree, HabitCalendar).props.calendar?.month).toBe("2026-12");
      });

      const html = renderToStaticMarkup(<TooltipProvider>{tree}</TooltipProvider>);
      expect(html).toContain('data-stat="completed_days"');
      expect(html).toContain("14");
      expect(html).toContain('data-stat="current_streak"');
      expect(html).toContain("4");
      expect(html).toContain('data-stat="longest_streak"');
      expect(html).toContain("9");
      expect(html).toContain("计划完成率 70%");
      expect(html).toContain("将于 2026-12-05 起变更");

      // Switch to previous month -> requests month-scoped calendar & days
      find(tree, HabitCalendar).props.onMonthChange("2026-11");
      await vi.waitFor(() => {
        tree = hooks.render();
        hooks.commit();
        expect(find(tree, HabitCalendar).props.month).toBe("2026-11");
        expect(fetchMock).toHaveBeenCalledWith(
          "/api/habits/h-water/days?start_date=2026-11-01&end_date=2026-11-30",
          expect.objectContaining({ method: "GET" }),
        );
      });
    } finally {
      hooks.dispose();
    }
  });

  it("supports historical note update, archive, and restore while preserving written records if refresh fails", async () => {
    const initialDetail = makeDetail();
    const archivedDetail = makeDetail({ habit: makeNumericHabit({ archived: true }) });
    const restoredDetail = makeDetail({ habit: makeNumericHabit({ archived: false }) });
    const cal = makeCalendar("2026-12");
    const updatedHistoricalDay: HabitDay = {
      ...cal.days[0],
      record: { ...cal.days[0].record!, note: "已修改历史备注" },
    };

    let failDetailRefresh = false;
    let currentDetail = initialDetail;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/habits/h-water") && init?.method === "GET") {
        if (failDetailRefresh) return new Response(null, { status: 500 });
        return Response.json(currentDetail);
      }
      if (url.includes("/calendar")) {
        if (failDetailRefresh) return new Response(null, { status: 500 });
        return Response.json(cal);
      }
      if (url.includes("/days?start_date=")) {
        if (failDetailRefresh) return new Response(null, { status: 500 });
        return Response.json(cal.days.slice(0, 2));
      }
      if (url.endsWith("/days/2026-12-01") && init?.method === "PATCH") {
        return Response.json(updatedHistoricalDay);
      }
      if (url.endsWith("/archive") && init?.method === "POST") {
        currentDetail = archivedDetail;
        return Response.json(archivedDetail.habit);
      }
      if (url.endsWith("/restore") && init?.method === "POST") {
        currentDetail = restoredDetail;
        return Response.json(restoredDetail.habit);
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const hooks = hookSession(() => useHabitDetail("h-water", "2026-12-02"));
    try {
      hooks.render();
      hooks.commit();
      await vi.waitFor(() => {
        const s = hooks.render();
        hooks.commit();
        expect(s.detail?.habit.id).toBe("h-water");
        expect(s.history).toHaveLength(2);
      });

      // Archive then restore
      expect((await hooks.render().submitArchive()).ok).toBe(true);
      expect(hooks.render().detail?.habit.archived).toBe(true);
      expect((await hooks.render().submitRestore()).ok).toBe(true);
      expect(hooks.render().detail?.habit.archived).toBe(false);

      // Edit historical note while detail refresh fails -> written note is preserved!
      failDetailRefresh = true;
      const noteRes = await hooks.render().submitDayEdit(cal.days[0], {
        kind: "note-only",
        note: "已修改历史备注",
      });
      expect(noteRes.ok).toBe(true);

      await vi.waitFor(() => {
        const s = hooks.render();
        expect(s.refreshError).toContain("记录已保存");
      });

      const after = hooks.render();
      expect(after.history.find((d) => d.date === "2026-12-01")?.record?.note).toBe("已修改历史备注");
      expect(after.calendar?.days.find((d) => d.date === "2026-12-01")?.record?.note).toBe("已修改历史备注");
    } finally {
      hooks.dispose();
    }
  });
});

it("keeps calendar and history scoped to the displayed month through delay, failure and same-month refresh", async () => {
  const december = makeCalendar("2026-12");
  let failDecember = false;
  let failNovember: (response: Response) => void = () => { throw Error("November request not started"); };
  const fetchMock = vi.fn(async (url: string) => {
    if (url.includes("2026-11")) {
      if (url.includes("/days?")) return new Promise<Response>(resolve=>{ failNovember=resolve; });
      return Response.json({}, {status:500});
    }
    if (url.includes("2026-12")) {
      if (failDecember) return Response.json({}, {status:500});
      return Response.json(url.includes("/calendar") ? december : december.days);
    }
    return Response.json(makeDetail());
  });
  vi.stubGlobal("fetch",fetchMock);
  const hooks = hookSession(() => useHabitDetail("h-water","2026-12-02"));
  try {
    hooks.render(); hooks.commit();
    await vi.waitFor(() => expect(hooks.render().calendar?.month).toBe("2026-12"));
    const loaded = hooks.render();
    expect(loaded.history).toEqual(december.days);
    loaded.setMonth("2026-11");
    let state = hooks.render();
    expect(state.calendar).toBeNull();
    expect(state.history).toEqual([]);
    hooks.commit();
    failNovember(Response.json({}, {status:500}));
    await vi.waitFor(() => expect(hooks.render().historyError).toBeTruthy());
    expect(hooks.render().history).toEqual([]);
    expect(hooks.render().calendar).toBeNull();

    hooks.render().setMonth("2026-12");
    hooks.render(); hooks.commit();
    await vi.waitFor(() => expect(hooks.render().history).toEqual(december.days));
    failDecember = true;
    await hooks.render().refreshAll({silentOnError:true});
    state = hooks.render();
    expect(state.history).toEqual(december.days);
    expect(state.calendar?.month).toBe("2026-12");
    expect(state.refreshError).toMatch(/月历或历史刷新失败/);
  } finally { hooks.dispose(); }
});
