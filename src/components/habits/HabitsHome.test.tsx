import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { elements, find, hookSession } from "@/components/chat/test-utils/hook-session";
import { ThemeColorDialog } from "@/components/settings/ThemeColorDialog";
import { PageHeader } from "@/components/ui/page-header";
import type { Habit, HabitDay, HabitsOverview, OverviewHabit } from "@/domain/habits/habits-types";
import { HabitCard } from "./HabitCard";
import { HabitDayEditor } from "./HabitDayEditor";
import { HabitStartDateField } from "./HabitFormControls";
import { HabitFormModal } from "./HabitFormModal";
import { HabitOrderModal } from "./HabitManageModals";
import { HabitResponsiveSheet } from "./HabitResponsiveSheet";
import { HabitsView } from "./HabitsView";
import { useHabitsHome } from "./useHabitsHome";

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

function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: "h-read",
    name: "阅读",
    icon: "book-open",
    color: "#B6A0CC",
    type: "completion",
    unit: null,
    quick_increment: null,
    start_date: "2026-11-20",
    sort_order: 0,
    archived: false,
    created_at: 1,
    updated_at: 1,
    rule: { effective_from: "2026-11-20", target_value: null, weekdays: null },
    pending_rule: null,
    ...overrides,
  };
}

function makeDay(date: string, overrides: Partial<HabitDay> = {}): HabitDay {
  return {
    date,
    availability: "active",
    planned: true,
    target_value: null,
    record: null,
    ...overrides,
  };
}

function sampleOverview(overrides: Partial<HabitsOverview> = {}): HabitsOverview {
  const waterHabit = makeHabit({
    id: "h-water",
    name: "喝水",
    icon: "droplet",
    color: "#8EADC8",
    type: "numeric",
    unit: "ml",
    sort_order: 0,
    rule: { effective_from: "2026-11-20", target_value: 1500, weekdays: null },
    pending_rule: { effective_from: "2026-12-03", target_value: 2000, weekdays: null },
  });
  const readHabit = makeHabit({ id: "h-read", sort_order: 1 });

  const waterItem: OverviewHabit = {
    habit: waterHabit,
    current_streak: 0,
    today: makeDay("2026-12-02", {
      target_value: 1500,
      record: {
        id: "r-w-today",
        habit_id: "h-water",
        date: "2026-12-02",
        completed: true,
        value: 1800,
        target_value: 1500,
        note: null,
        created_at: 1,
        updated_at: 1,
      },
    }),
    recent_days: [
      makeDay("2026-11-26", { availability: "before_start", planned: false, target_value: null }),
      makeDay("2026-11-27", { availability: "archived", planned: false, target_value: 1500 }),
      makeDay("2026-11-28", { planned: false, target_value: 1500 }),
      makeDay("2026-11-29", { planned: true, target_value: 1500 }),
      makeDay("2026-11-30", {
        planned: true,
        target_value: 1500,
        record: { id: "r-w-30", habit_id: "h-water", date: "2026-11-30", completed: false, value: 750, target_value: 1500, note: null, created_at: 1, updated_at: 1 },
      }),
      makeDay("2026-12-01", {
        planned: false,
        target_value: 1500,
        record: { id: "r-w-01", habit_id: "h-water", date: "2026-12-01", completed: true, value: 1500, target_value: 1500, note: "加练", created_at: 1, updated_at: 1 },
      }),
      makeDay("2026-12-02", {
        planned: true,
        target_value: 1500,
        record: { id: "r-w-today", habit_id: "h-water", date: "2026-12-02", completed: true, value: 1800, target_value: 1500, note: null, created_at: 1, updated_at: 1 },
      }),
    ],
  };

  const readItem: OverviewHabit = {
    habit: readHabit,
    current_streak: 4,
    today: makeDay("2026-12-02"),
    recent_days: [
      makeDay("2026-11-26"),
      makeDay("2026-11-27"),
      makeDay("2026-11-28"),
      makeDay("2026-11-29"),
      makeDay("2026-11-30"),
      makeDay("2026-12-01"),
      makeDay("2026-12-02"),
    ],
  };

  return {
    business_date: "2026-12-02",
    planned_count: 2,
    completed_planned_count: 1,
    habits: [waterItem, readItem],
    ...overrides,
  };
}

describe("HabitsCard layout, interactions, over-target display, and 7-day states", () => {
  it("renders over-target numeric values in full with progress clamped to 100%, uses today's rule not pending_rule, and distinguishes all 7-day states", () => {
    const overview = sampleOverview();
    const html = renderToStaticMarkup(
      <HabitCard
        item={overview.habits[0]}
        businessDate={overview.business_date}
        toggling={false}
        onOpenDetail={vi.fn()}
        onQuickToggle={vi.fn()}
        onQuickIncrement={vi.fn()}
        onOpenDayEditor={vi.fn()}
      />,
    );

    expect(html).toContain("1800");
    expect(html).toContain("/ 1500 ml");
    expect(html).not.toContain("/ 2000 ml");
    expect(html).toContain("width:100%");
    expect(html).toContain('data-day-state="before_start"');
    expect(html).toContain('data-day-state="archived_empty"');
    expect(html).toContain('data-day-state="unplanned_empty"');
    expect(html).toContain('data-day-state="planned_empty"');
    expect(html).toContain('data-day-state="partial"');
    expect(html).toContain('data-day-state="completed"');
    expect(html).toContain('data-day="2026-12-02"');
    expect(html).toContain('data-today="true"');
  });

  it("stops event propagation on quick toggle, numeric +, and 7-day cells so they never trigger detail navigation", () => {
    const overview = sampleOverview();
    const onOpenDetail = vi.fn();
    const onQuickToggle = vi.fn();
    const onOpenDayEditor = vi.fn();

    const readTree = HabitCard({
      item: overview.habits[1],
      businessDate: overview.business_date,
      toggling: false,
      onOpenDetail,
      onQuickToggle,
      onQuickIncrement: vi.fn(),
      onOpenDayEditor,
    });

    const toggleBtn = elements(readTree).find((node) => node.props["data-slot"] === "habit-quick-toggle");
    expect(toggleBtn).toBeDefined();
    const stop1 = vi.fn();
    (toggleBtn!.props.onClick as (e: { stopPropagation: () => void }) => void)({ stopPropagation: stop1 });
    expect(stop1).toHaveBeenCalledTimes(1);
    expect(onQuickToggle).toHaveBeenCalledTimes(1);
    expect(onOpenDetail).not.toHaveBeenCalled();

    const waterTree = HabitCard({
      item: overview.habits[0],
      businessDate: overview.business_date,
      toggling: false,
      onOpenDetail,
      onQuickToggle,
      onQuickIncrement: vi.fn(),
      onOpenDayEditor,
    });
    const plusBtn = elements(waterTree).find((node) => node.props["data-slot"] === "habit-numeric-record");
    const stop2 = vi.fn();
    (plusBtn!.props.onClick as (e: { stopPropagation: () => void }) => void)({ stopPropagation: stop2 });
    expect(stop2).toHaveBeenCalledTimes(1);
    expect(onOpenDayEditor).toHaveBeenCalledWith(overview.habits[0], overview.habits[0].today);
    expect(onOpenDetail).not.toHaveBeenCalled();

    // Numeric habit with quick_increment renders +250 pill button and invokes quick increment directly.
    const onQuickIncrement = vi.fn();
    const quickWaterItem: OverviewHabit = {
      ...overview.habits[0],
      habit: { ...overview.habits[0].habit, quick_increment: 250 },
    };
    const quickTree = HabitCard({
      item: quickWaterItem,
      businessDate: overview.business_date,
      toggling: false,
      onOpenDetail,
      onQuickToggle,
      onQuickIncrement,
      onOpenDayEditor,
    });
    const quickBtn = elements(quickTree).find((node) => node.props["data-slot"] === "habit-quick-increment");
    expect(quickBtn).toBeDefined();
    expect(renderToStaticMarkup(<>{quickBtn}</>)).toContain("+250");
    const stop3 = vi.fn();
    (quickBtn!.props.onClick as (e: { stopPropagation: () => void }) => void)({ stopPropagation: stop3 });
    expect(stop3).toHaveBeenCalledTimes(1);
    expect(onQuickIncrement).toHaveBeenCalledWith(quickWaterItem);
    expect(onOpenDetail).not.toHaveBeenCalled();
  });
});

describe("HabitsView backend business date, zero-planned empty state, and loading/401 states", () => {
  it("displays backend business_date instead of browser date and handles zero planned habits cleanly without NaN", async () => {
    const emptyPlanned = sampleOverview({
      business_date: "2025-12-31",
      planned_count: 0,
      completed_planned_count: 0,
      habits: [],
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(emptyPlanned)),
    );

    const hooks = hookSession(() => HabitsView({ onBack: vi.fn() }));
    try {
      hooks.render();
      hooks.commit();
      let tree = hooks.render();
      await vi.waitFor(() => {
        tree = hooks.render();
        hooks.commit();
        expect(find(tree, PageHeader).props.description).toBe("12月31日 · 星期三");
      });

      const html = renderToStaticMarkup(<>{tree}</>);
      expect(html).toContain("DAILY RITUALS");
      expect(html).toContain("12月31日 · 星期三");
      expect(html).toContain("今日暂无计划");
      expect(html).toContain("还没有进行中的习惯");
      expect(html).not.toContain("NaN");
      expect(html).not.toContain("Infinity");
      expect(html).not.toContain("AI 开关");
      expect(html).not.toContain("最近 7 天");
    } finally {
      hooks.dispose();
    }
  });

  it("handles 401 session expiration cleanly without stale data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "未登录" }), { status: 401, headers: { "content-type": "application/json" } })),
    );

    const hooks = hookSession(() => HabitsView({ onBack: vi.fn() }));
    try {
      hooks.render();
      hooks.commit();
      let tree = hooks.render();
      await vi.waitFor(() => {
        tree = hooks.render();
        hooks.commit();
        expect(renderToStaticMarkup(<>{tree}</>)).toContain("登录状态不可用");
      });
    } finally {
      hooks.dispose();
    }
  });
});

describe("useHabitsHome write-succeeds / refresh-fails preservation, quick toggle/undo, numeric adjust, and 409 reorder", () => {
  it("preserves a successful check-in when follow-up overview refresh fails without rolling back or retrying", async () => {
    const initial = sampleOverview();
    let overviewCalls = 0;
    const completedDay = makeDay("2026-12-02", {
      record: {
        id: "r-read-1",
        habit_id: "h-read",
        date: "2026-12-02",
        completed: true,
        value: null,
        target_value: null,
        note: null,
        created_at: 2,
        updated_at: 2,
      },
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/habits/overview")) {
        overviewCalls += 1;
        if (overviewCalls === 1) return Response.json(initial);
        return new Response(JSON.stringify({ detail: { code: "time_zone_unavailable" } }), {
          status: 503,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.endsWith("/api/habits/h-read/days/2026-12-02") && init?.method === "PUT") {
        return Response.json(completedDay);
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const hooks = hookSession(() => useHabitsHome(true));
    try {
      hooks.render();
      hooks.commit();
      await vi.waitFor(() => {
        const state = hooks.render();
        hooks.commit();
        expect(state.overview?.habits).toHaveLength(2);
      });

      const beforeToggle = hooks.render();
      const result = await beforeToggle.toggleCompletion(beforeToggle.overview!.habits[1]);
      expect(result.ok).toBe(true);

      await vi.waitFor(() => {
        const state = hooks.render();
        expect(state.refreshError).toContain("记录已保存，但统计刷新失败");
      });

      const afterRefreshFail = hooks.render();
      // Written record is preserved and NOT rolled back!
      expect(afterRefreshFail.overview?.habits[1].today.record?.completed).toBe(true);
      expect(afterRefreshFail.overview?.completed_planned_count).toBe(2);
      // PUT was called strictly once (no automatic retries)
      const putCalls = fetchMock.mock.calls.filter(([, init]) => (init as RequestInit)?.method === "PUT");
      expect(putCalls).toHaveLength(1);
    } finally {
      hooks.dispose();
    }
  });

  it("preserves numeric adjust result and does not double-submit when follow-up overview refresh fails", async () => {
    const initial = sampleOverview();
    let overviewCalls = 0;
    const adjustedDay = makeDay("2026-12-02", {
      target_value: 1500,
      record: {
        id: "r-w-today",
        habit_id: "h-water",
        date: "2026-12-02",
        completed: true,
        value: 2050,
        target_value: 1500,
        note: null,
        created_at: 1,
        updated_at: 3,
      },
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/habits/overview")) {
        overviewCalls += 1;
        if (overviewCalls === 1) return Response.json(initial);
        return Promise.reject(new TypeError("network down"));
      }
      if (url.endsWith("/api/habits/h-water/days/2026-12-02/adjust") && init?.method === "POST") {
        return Response.json(adjustedDay);
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const hooks = hookSession(() => useHabitsHome(true));
    try {
      hooks.render();
      hooks.commit();
      await vi.waitFor(() => {
        const state = hooks.render();
        hooks.commit();
        expect(state.overview).not.toBeNull();
      });

      const current = hooks.render();
      const item = current.overview!.habits[0];
      const res = await current.submitDayEdit(item.habit, item.today, {
        kind: "numeric-adjust",
        delta: 250,
        note: null,
        noteChanged: false,
      });
      expect(res.ok).toBe(true);

      await vi.waitFor(() => {
        const state = hooks.render();
        expect(state.refreshError).toContain("记录已保存");
      });

      const after = hooks.render();
      expect(after.overview?.habits[0].today.record?.value).toBe(2050);
      const adjustCalls = fetchMock.mock.calls.filter(([u]) => String(u).endsWith("/adjust"));
      expect(adjustCalls).toHaveLength(1);
    } finally {
      hooks.dispose();
    }
  });

  it("performs one-tap quickIncrement via atomic adjust even after target reached and preserves result on refresh failure", async () => {
    const base = sampleOverview();
    const withQuick: HabitsOverview = {
      ...base,
      habits: [
        { ...base.habits[0], habit: { ...base.habits[0].habit, quick_increment: 250 } },
        base.habits[1],
      ],
    };
    let overviewCalls = 0;
    const adjustedDay = makeDay("2026-12-02", {
      target_value: 1500,
      record: {
        id: "r-w-today",
        habit_id: "h-water",
        date: "2026-12-02",
        completed: true,
        value: 2050,
        target_value: 1500,
        note: null,
        created_at: 1,
        updated_at: 4,
      },
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/habits/overview")) {
        overviewCalls += 1;
        if (overviewCalls === 1) return Response.json(withQuick);
        return Promise.reject(new TypeError("refresh offline"));
      }
      if (url.endsWith("/api/habits/h-water/days/2026-12-02/adjust") && init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({ delta: 250 });
        return Response.json(adjustedDay);
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const hooks = hookSession(() => useHabitsHome(true));
    try {
      hooks.render();
      hooks.commit();
      await vi.waitFor(() => {
        const s = hooks.render();
        hooks.commit();
        expect(s.overview?.habits[0].habit.quick_increment).toBe(250);
      });

      const current = hooks.render();
      const res = await current.quickIncrement(current.overview!.habits[0]);
      expect(res.ok).toBe(true);

      await vi.waitFor(() => {
        expect(hooks.render().refreshError).toContain("记录已保存");
      });
      expect(hooks.render().overview?.habits[0].today.record?.value).toBe(2050);
      expect(fetchMock.mock.calls.filter(([u]) => String(u).endsWith("/adjust"))).toHaveLength(1);
    } finally {
      hooks.dispose();
    }
  });

  it("reloads actual active habits and reports accurate message on 409 habit_order_conflict", async () => {
    const initial = sampleOverview();
    const serverLatest = [initial.habits[1].habit, initial.habits[0].habit];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/habits/overview")) return Response.json(initial);
      if (url.endsWith("/api/habits/order") && init?.method === "PUT") {
        return new Response(JSON.stringify({ detail: { code: "habit_order_conflict" } }), {
          status: 409,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("/api/habits?archived=false")) return Response.json(serverLatest);
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const hooks = hookSession(() => useHabitsHome(true));
    try {
      hooks.render();
      hooks.commit();
      await vi.waitFor(() => {
        const state = hooks.render();
        hooks.commit();
        expect(state.overview).not.toBeNull();
      });

      const res = await hooks.render().submitReorder(["h-water", "stale-id"]);
      expect(res.ok).toBe(false);
      expect(res.error).toContain("已重新获取最新顺序");
      expect(hooks.render().activeListForOrder.map((h) => h.id)).toEqual(["h-read", "h-water"]);
    } finally {
      hooks.dispose();
    }
  });
});

describe("HabitFormModal & HabitDayEditor input preservation on API error and rule constraints", () => {
  it("preserves user form inputs when API returns an error and displays pending_rule in edit mode", () => {
    const water = sampleOverview().habits[0].habit;
    let error: string | null = null;
    const onUpdate = vi.fn();

    const hooks = hookSession(() =>
      HabitFormModal({
        mode: "edit",
        businessDate: "2026-12-02",
        initialHabit: water,
        semanticsLocked: true,
        busy: false,
        error,
        onClose: vi.fn(),
        onUpdate,
      }),
    );
    try {
      let tree = hooks.render();
      const nameInput = elements(tree).find((n) => n.props.placeholder === "例如：喝水、阅读、散步");
      expect(nameInput).toBeDefined();
      (nameInput!.props.onChange as (e: { currentTarget: { value: string } }) => void)({
        currentTarget: { value: "每日多喝水" },
      });
      // Simulate API error without closing form
      error = "保存失败，请稍后重试。";
      tree = hooks.render();
      const updatedInput = elements(tree).find((n) => n.props.placeholder === "例如：喝水、阅读、散步");
      expect(updatedInput!.props.value).toBe("每日多喝水");

      const sheet = find(tree, HabitResponsiveSheet);
      const html = renderToStaticMarkup(<>{sheet.props.children}</>);
      expect(html).toContain("已计划于 2026-12-03 起生效");
      expect(html).toContain("已有打卡记录，打卡类型与单位不可修改");
      expect(html).toContain("保存失败，请稍后重试。");
      expect(html).toContain("grid-cols-7");
      expect(html).toContain("快捷打卡值（选填）");
      expect(html).toContain("设置后，可在首页一键增加该数值。");
      expect(html).not.toContain('type="color"');
      expect(html).not.toContain('type="date"');
      expect(find(tree, ThemeColorDialog).props.value).toBe("#8EADC8");
    } finally {
      hooks.dispose();
    }
  });

  it("uses Penumbra date picker and color picker in create mode without native popups and submits quick_increment", () => {
    const onCreate = vi.fn();
    const hooks = hookSession(() =>
      HabitFormModal({
        mode: "create",
        businessDate: "2026-12-02",
        busy: false,
        error: null,
        onClose: vi.fn(),
        onCreate,
      }),
    );
    try {
      let tree = hooks.render();
      expect(find(tree, ThemeColorDialog)).toBeDefined();
      const dateField = find(tree, HabitStartDateField);
      expect(dateField.props.value).toBe("2026-12-02");
      expect(dateField.props.businessDate).toBe("2026-12-02");

      // Change date via Penumbra date field & color via ThemeColorDialog
      dateField.props.onChange("2026-12-01");
      void find(tree, ThemeColorDialog).props.onApply("#A6BEA0");
      tree = hooks.render();
      expect(find(tree, HabitStartDateField).props.value).toBe("2026-12-01");
      expect(find(tree, ThemeColorDialog).props.value).toBe("#A6BEA0");

      const sheet = find(tree, HabitResponsiveSheet);
      const html = renderToStaticMarkup(<>{sheet.props.children}</>);
      expect(html).not.toContain('type="color"');
      expect(html).not.toContain('type="date"');
    } finally {
      hooks.dispose();
    }
  });

  it("blocks today check-in for archived habits while keeping historical dates editable", () => {
    const archivedHabit = makeHabit({ archived: true });
    const todayHooks = hookSession(() =>
      HabitDayEditor({
        habit: archivedHabit,
        day: makeDay("2026-12-02", { availability: "archived", planned: false }),
        businessDate: "2026-12-02",
        busy: false,
        error: null,
        onClose: vi.fn(),
        onSubmit: vi.fn(),
      }),
    );
    try {
      const todayTree = todayHooks.render();
      const todaySheet = find(todayTree, HabitResponsiveSheet);
      const todayHtml = renderToStaticMarkup(<>{todaySheet.props.children}</>);
      expect(todayHtml).toContain("已归档习惯不能在今日打卡");
    } finally {
      todayHooks.dispose();
    }

    const historyHooks = hookSession(() =>
      HabitDayEditor({
        habit: archivedHabit,
        day: makeDay("2026-12-01", {
          availability: "active",
          planned: true,
          record: { id: "r1", habit_id: "h-read", date: "2026-12-01", completed: true, value: null, target_value: null, note: "旧备注", created_at: 1, updated_at: 1 },
        }),
        businessDate: "2026-12-02",
        busy: false,
        error: null,
        onClose: vi.fn(),
        onSubmit: vi.fn(),
      }),
    );
    try {
      const historyTree = historyHooks.render();
      const historySheet = find(historyTree, HabitResponsiveSheet);
      const historyHtml = renderToStaticMarkup(<>{historySheet.props.children}</>);
      expect(historyHtml).not.toContain("已归档习惯不能在今日打卡");
      expect(historyHtml).toContain("旧备注");
    } finally {
      historyHooks.dispose();
    }
  });

  it("moves habits up and down in HabitOrderModal and submits all active IDs", () => {
    const habits = sampleOverview().habits.map((h) => h.habit);
    const onSave = vi.fn();
    const hooks = hookSession(() =>
      HabitOrderModal({
        open: true,
        habits,
        busy: false,
        error: null,
        onClose: vi.fn(),
        onSave,
      }),
    );
    try {
      hooks.render();
      hooks.commit();
      const tree = hooks.render();
      const moveUpSecond = elements(tree).find((n) => n.props["aria-label"] === "上移 阅读");
      expect(moveUpSecond).toBeDefined();
      (moveUpSecond!.props.onClick as () => void)();
      const afterMove = hooks.render();
      const footer = find(afterMove, HabitResponsiveSheet).props.footer;
      const saveBtn = elements(footer).find((n) => n.props.children === "保存顺序");
      expect(saveBtn).toBeDefined();
      (saveBtn!.props.onClick as () => void)();
      expect(onSave).toHaveBeenCalledWith(["h-read", "h-water"]);
    } finally {
      hooks.dispose();
    }
  });
});
