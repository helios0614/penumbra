import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MenstrualOverview, MenstrualSettings, Period } from "@/domain/menstrual/menstrual-client";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { FilterChip } from "@/components/ui/selection-control";
import { elements, find, hookSession } from "@/components/chat/test-utils/hook-session";
import { MenstrualCycleDetail } from "./MenstrualCycleDetail";
import { MenstrualPageHeader } from "./MenstrualPageHeader";
import { MenstrualSettingsView } from "./MenstrualSettingsView";
import { MenstrualStatistics, PredictionSummary } from "./MenstrualStatistics";
import { MenstrualView } from "./MenstrualView";

vi.mock("react", async original => {
  const actual = await original<typeof React>();
  return {
    ...actual,
    ...Object.fromEntries(
      ["useState", "useRef", "useCallback", "useId", "useEffect", "useLayoutEffect", "useSyncExternalStore"].map(key => [
        key,
        vi.fn(actual[key as keyof typeof actual] as never),
      ]),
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

const sampleSettings: MenstrualSettings = {
  reference_cycle_length_days: null,
  reference_period_duration_days: null,
  include_predicted_end_dates_in_statistics: false,
  updated_at: null,
};

const sampleOverview: MenstrualOverview = {
  as_of: "2026-11-18",
  cycle_statistics: {
    mean_days: 63,
    median_days: 63,
    min_days: 30,
    max_days: 96,
    period_count: 3,
    complete_cycle_count: 2,
    latest_start_date: "2026-11-04",
    recent_cycle_lengths: [30, 96],
    recent_statistics: { mean_days: 63, median_days: 63, min_days: 30, max_days: 96 },
    sample_count: 2,
  },
  duration_statistics: {
    mean_days: 5.33,
    median_days: 6,
    min_days: 4,
    max_days: 6,
    actual_sample_count: 1,
    estimated_sample_count: 2,
  },
  next_start_prediction: {
    anchor_date: "2026-11-04",
    center_date: "2027-01-06",
    cycle_days: 63,
    source: "history",
    algorithm: "median",
    window: 6,
    sample_count: 2,
    limited_data: true,
    range_start_date: null,
    range_end_date: null,
    range_kind: null,
    status: "upcoming",
    days_until_center: 49,
    data_note: "limited_cycles",
  },
  period_end_prediction: null,
};

describe("MenstrualStatistics follow-up contract", () => {
  it("omits the redundant estimated-end hint while keeping sample counts, recent cycle tags, and detail entry", () => {
    const onOpenCycleDetail = vi.fn();
    const html = renderToStaticMarkup(
      <MenstrualStatistics overview={{ data: sampleOverview }} onRetry={vi.fn()} onOpenCycleDetail={onOpenCycleDetail} />,
    );
    expect(html).toContain("实际结束记录");
    expect(html).toContain("预计结束记录");
    expect(html).toContain("5.33");
    expect(html).toContain("30 天");
    expect(html).toContain("96 天");
    expect(html).toContain("查看明细");
    expect(html).not.toContain("本次统计包含已保存的预计结束日期");
    expect(html).not.toContain("data-cycle-bar");
  });

  it("renders a compact forecast summary with countdown badge, scaled typography, and distinct status states", () => {
    const upcoming = renderToStaticMarkup(
      <PredictionSummary
        titleId="menstrual-forecast-title"
        today="2026-12-02"
        next={{
          ...sampleOverview.next_start_prediction,
          center_date: "2026-12-10",
          range_start_date: "2026-12-06",
          range_end_date: "2026-12-16",
          range_kind: "empirical_min_max",
          limited_data: false,
          status: "upcoming",
          days_until_center: 8,
          data_note: null,
        }}
      />,
    );
    expect(upcoming).toContain('id="menstrual-forecast-title"');
    expect(upcoming).toContain("下次经期预计");
    expect(upcoming).toContain("12月10日");
    expect(upcoming).toContain('data-forecast-badge="countdown"');
    expect(upcoming).toContain("还有 8 天");
    expect(upcoming).toContain("开始范围参考 12月6日 – 12月16日");
    expect(upcoming).not.toContain("text-xl");

    const preliminary = renderToStaticMarkup(
      <PredictionSummary
        titleId="menstrual-forecast-title"
        today="2026-11-18"
        next={sampleOverview.next_start_prediction}
      />,
    );
    expect(preliminary).toContain("2027年1月6日");
    expect(preliminary).toContain("还有 49 天");
    expect(preliminary).toContain("初步预测");

    const elapsed = renderToStaticMarkup(
      <PredictionSummary
        titleId="menstrual-forecast-title"
        today="2026-12-18"
        next={{
          ...sampleOverview.next_start_prediction,
          center_date: "2026-12-10",
          range_start_date: "2026-12-06",
          range_end_date: "2026-12-16",
          range_kind: "empirical_min_max",
          limited_data: false,
          status: "past_range",
          days_until_center: -8,
          data_note: null,
        }}
      />,
    );
    expect(elapsed).toContain('data-forecast-badge="status"');
    expect(elapsed).toContain("已过参考范围");
    expect(elapsed).not.toContain("还有");

    const coldStart = renderToStaticMarkup(
      <PredictionSummary
        titleId="menstrual-forecast-title"
        today="2026-12-02"
        next={{
          ...sampleOverview.next_start_prediction,
          anchor_date: null,
          center_date: null,
          cycle_days: null,
          source: null,
          sample_count: 0,
          status: "insufficient_data",
          days_until_center: null,
          data_note: "no_period_records",
        }}
      />,
    );
    expect(coldStart).toContain("记录经期后可查看预测");
    expect(coldStart).not.toContain("data-forecast-badge");
  });
});

describe("MenstrualCycleDetail rendering and interactions", () => {
  it("renders clean empty states for 0 and 1 period without blank charts", () => {
    const empty0 = renderToStaticMarkup(<MenstrualCycleDetail periods={{ data: [] }} onRetry={vi.fn()} />);
    expect(empty0).toContain("暂无完整周期记录");
    expect(empty0).not.toContain("data-cycle-bar");
    expect(empty0).not.toContain("按年份筛选周期");

    const empty1 = renderToStaticMarkup(
      <MenstrualCycleDetail periods={{ data: [period("p1", "2026-11-04")] }} onRetry={vi.fn()} />,
    );
    expect(empty1).toContain("暂无完整周期记录");
    expect(empty1).toContain("目前有 1 条经期记录");
    expect(empty1).not.toContain("data-cycle-bar");
  });

  it("renders 1.2x median scale bars with period front segments, caps long gaps, and honors the estimated-end setting", () => {
    const periods = [
      period("p1", "2025-11-07", "2025-11-12"),
      period("p2", "2025-12-08", null, "2025-12-14"),
      period("p3", "2026-01-12", "2026-01-19"),
      period("p4", "2026-07-01"),
      period("p5", "2026-11-04", "2026-11-09"),
    ];
    // Cycles: 31, 35, 170, 126 -> sorted [31, 35, 126, 170], median = 80.5, scaleMax = 80.5 * 1.2 = 96.6.
    const scaleMax = 80.5 * 1.2;
    const actualOnlyHtml = renderToStaticMarkup(
      <MenstrualCycleDetail periods={{ data: periods }} settings={{ data: sampleSettings }} onRetry={vi.fn()} />,
    );
    expect(actualOnlyHtml).toContain("2026 年");
    expect(actualOnlyHtml).toContain("2025 年");
    expect(actualOnlyHtml).toContain("7月1日 → 11月4日");
    expect(actualOnlyHtml).toContain("1月12日 → 7月1日");
    expect(actualOnlyHtml).toContain("12月8日 → 2026年1月12日");
    expect(actualOnlyHtml).toContain("11月7日 → 12月8日");
    expect(actualOnlyHtml.indexOf("7月1日 → 11月4日")).toBeLessThan(actualOnlyHtml.indexOf("1月12日 → 7月1日"));
    expect(actualOnlyHtml.indexOf("1月12日 → 7月1日")).toBeLessThan(actualOnlyHtml.indexOf("12月8日 → 2026年1月12日"));
    expect(actualOnlyHtml.indexOf("12月8日 → 2026年1月12日")).toBeLessThan(actualOnlyHtml.indexOf("11月7日 → 12月8日"));
    expect(actualOnlyHtml).not.toContain("11月4日 →");
    expect(actualOnlyHtml).not.toMatch(/提前|推迟|正常范围|当前周期|bg-pink|#[0-9a-f]{3,6}/i);
    // 170-day gap caps at 100% of 1.2x median scale; 31-day cycle is 31 / scaleMax.
    expect(actualOnlyHtml).toContain('data-cycle-days="170"');
    expect(actualOnlyHtml).toContain('style="width:100%"');
    expect(actualOnlyHtml).toContain(`style="width:${(31 / scaleMax) * 100}%"`);
    // Actual period durations render inner dark pills (8d for 1/12->1/19, 6d for 11/7->11/12); estimated 12/8 is hidden.
    expect(actualOnlyHtml.match(/data-period-bar="true"/g)).toHaveLength(2);
    expect(actualOnlyHtml).toContain('data-period-days="8"');
    expect(actualOnlyHtml).toContain('data-period-days="6"');
    expect(actualOnlyHtml).toContain(`style="width:${(8 / scaleMax) * 100}%"`);
    expect(actualOnlyHtml).toContain(`style="width:${(6 / 31) * 100}%"`);
    expect(actualOnlyHtml).not.toContain('data-period-source="estimated"');

    // Enabling include_predicted_end_dates_in_statistics falls back to estimated_end_date (12/8->12/14 = 7d).
    const withEstimatedHtml = renderToStaticMarkup(
      <MenstrualCycleDetail
        periods={{ data: periods }}
        settings={{ data: { ...sampleSettings, include_predicted_end_dates_in_statistics: true } }}
        onRetry={vi.fn()}
      />,
    );
    expect(withEstimatedHtml.match(/data-period-bar="true"/g)).toHaveLength(3);
    expect(withEstimatedHtml).toContain('data-period-days="7"');
    expect(withEstimatedHtml).toContain('data-period-source="estimated"');
    expect(withEstimatedHtml).toContain(`style="width:${(7 / 35) * 100}%"`);
  });

  it("filters by year using a shared scale and recovers gracefully when a selected year becomes empty", () => {
    let currentPeriods: readonly Period[] = [
      period("p1", "2025-11-07"),
      period("p2", "2025-12-08"),
      period("p3", "2026-01-12"),
      period("p4", "2026-04-18"),
    ];
    const onRetry = vi.fn();
    const hooks = hookSession(() => {
      const outer = MenstrualCycleDetail({ periods: { data: currentPeriods }, onRetry });
      const content = elements(outer).find(node => typeof node.type === "function" && node.type.name === "CycleDetailContent")!;
      return (content.type as (props: Record<string, unknown>) => React.ReactNode)(content.props);
    });
    try {
      const initial = hooks.render();
      const chips = elements(initial).filter(node => node.type === FilterChip);
      expect(chips.map(chip => React.Children.toArray(chip.props.children as React.ReactNode).join(""))).toEqual([
        "全部",
        "2026 年",
        "2025 年",
      ]);
      expect(elements(initial).some(node => node.type === Popover)).toBe(false);

      // Select 2025: shared scale remains 1.2x full-dataset median (35 * 1.2 = 42), NOT re-normalized to 2025 only.
      const chip2025 = chips.find(chip => React.Children.toArray(chip.props.children as React.ReactNode).join("") === "2025 年")!;
      (chip2025.props.onClick as () => void)();
      const filtered = hooks.render();
      const rows = elements(filtered).filter(node => node.type === "li");
      expect(rows.map(row => row.props["data-cycle-key"])).toEqual([
        "2025-12-08_2026-01-12",
        "2025-11-07_2025-12-08",
      ]);
      const bars = elements(filtered).filter(node => node.props["data-cycle-bar"] === "true");
      expect((bars[0].props.style as { width: string }).width).toBe(`${(35 / (35 * 1.2)) * 100}%`);
      expect((bars[1].props.style as { width: string }).width).toBe(`${(31 / (35 * 1.2)) * 100}%`);

      // Simulate backend refresh removing 2025 records while 2025 is still selected.
      currentPeriods = [period("p3", "2026-01-12"), period("p4", "2026-04-18")];
      const emptyFiltered = hooks.render();
      const emptyHtml = renderToStaticMarkup(<>{emptyFiltered}</>);
      expect(emptyHtml).toContain("2025 年暂无完整周期记录。");
      const showAll = find(emptyFiltered, Button, props => React.Children.toArray(props.children as React.ReactNode).includes("查看全部记录"));
      (showAll.props.onClick as () => void)();
      const recovered = hooks.render();
      expect(elements(recovered).filter(node => node.type === "li")).toHaveLength(1);
    } finally {
      hooks.dispose();
    }
  });

  it("shows All plus the two most recent years inline and puts older years into a More dropdown", () => {
    let currentPeriods: readonly Period[] = [
      period("p1", "2023-10-01"),
      period("p2", "2023-11-01"),
      period("p3", "2024-02-01"),
      period("p4", "2024-03-02"),
      period("p5", "2025-11-07"),
      period("p6", "2025-12-08"),
      period("p7", "2026-01-12"),
      period("p8", "2026-04-18"),
    ];
    const onRetry = vi.fn();

    const ssrHtml = renderToStaticMarkup(<MenstrualCycleDetail periods={{ data: currentPeriods }} onRetry={onRetry} />);
    expect(ssrHtml).toContain("全部");
    expect(ssrHtml).toContain("2026 年");
    expect(ssrHtml).toContain("2025 年");
    expect(ssrHtml).toContain("更多");
    expect(ssrHtml.match(/data-slot="popover-trigger"/g)).toHaveLength(1);
    expect(ssrHtml).not.toMatch(/#[0-9a-f]{3,6}/i);

    const hooks = hookSession(() => {
      const outer = MenstrualCycleDetail({ periods: { data: currentPeriods }, onRetry });
      const content = elements(outer).find(node => typeof node.type === "function" && node.type.name === "CycleDetailContent")!;
      return (content.type as (props: Record<string, unknown>) => React.ReactNode)(content.props);
    });
    const textOf = (node: React.ReactNode) => renderToStaticMarkup(<>{node}</>).replace(/<[^>]*>/g, "").trim();
    try {
      const initial = hooks.render();
      const inlineChips = elements(initial).filter(node => node.type === FilterChip);
      expect(inlineChips.map(chip => textOf(chip.props.children as React.ReactNode))).toEqual([
        "全部",
        "2026 年",
        "2025 年",
      ]);

      const popover = find(initial, Popover);
      expect(popover.props.open).toBe(false);
      const trigger = find(initial, PopoverTrigger);
      expect(trigger.props["aria-haspopup"]).toBe("menu");
      expect(textOf(trigger.props.children as React.ReactNode)).toBe("更多");
      const triggerChip = trigger.props.render as React.ReactElement<React.ComponentProps<typeof FilterChip>>;
      expect(triggerChip.type).toBe(FilterChip);
      expect(triggerChip.props.selected).toBe(false);

      const menuButtons = elements(find(initial, PopoverContent).props.children as React.ReactNode).filter(
        node => node.type === Button && node.props.role === "menuitemradio",
      );
      expect(menuButtons.map(item => textOf(item.props.children as React.ReactNode))).toEqual([
        "2024 年",
        "2023 年",
      ]);
      expect(menuButtons.every(item => item.props["aria-checked"] === false)).toBe(true);

      // Open dropdown and select 2024 年.
      popover.props.onOpenChange?.(true, {} as never);
      expect(find(hooks.render(), Popover).props.open).toBe(true);

      const option2024 = menuButtons[0];
      (option2024.props.onClick as () => void)();
      const selected2024 = hooks.render();
      expect(find(selected2024, Popover).props.open).toBe(false);

      const activeTrigger = find(selected2024, PopoverTrigger);
      expect(textOf(activeTrigger.props.children as React.ReactNode)).toBe("2024 年");
      expect((activeTrigger.props.render as React.ReactElement<React.ComponentProps<typeof FilterChip>>).props.selected).toBe(true);

      const checked2024 = elements(find(selected2024, PopoverContent).props.children as React.ReactNode).filter(
        node => node.type === Button && node.props.role === "menuitemradio",
      );
      expect(checked2024[0].props["aria-checked"]).toBe(true);
      expect(checked2024[1].props["aria-checked"]).toBe(false);

      const rows = elements(selected2024).filter(node => node.type === "li");
      expect(rows.map(row => row.props["data-cycle-key"])).toEqual([
        "2024-03-02_2025-11-07",
        "2024-02-01_2024-03-02",
      ]);
      // Shared 1.2x median scale across all years: sorted [30, 31, 31, 35, 92, 96, 615], median = 35, scaleMax = 42.
      const bars = elements(selected2024).filter(node => node.props["data-cycle-bar"] === "true");
      expect((bars[0].props.style as { width: string }).width).toBe("100%");
      expect((bars[1].props.style as { width: string }).width).toBe(`${(30 / (35 * 1.2)) * 100}%`);

      // Switching back to 全部 resets the More trigger to unselected "更多".
      const allChip = elements(selected2024).filter(node => node.type === FilterChip)[0];
      (allChip.props.onClick as () => void)();
      const backToAll = hooks.render();
      const resetTrigger = find(backToAll, PopoverTrigger);
      expect(textOf(resetTrigger.props.children as React.ReactNode)).toBe("更多");
      expect((resetTrigger.props.render as React.ReactElement<React.ComponentProps<typeof FilterChip>>).props.selected).toBe(false);

      // Re-select 2024 年, then simulate backend refresh removing older years so overflow becomes empty.
      const reOption2024 = elements(find(backToAll, PopoverContent).props.children as React.ReactNode).filter(
        node => node.type === Button && node.props.role === "menuitemradio",
      )[0];
      (reOption2024.props.onClick as () => void)();
      hooks.render();
      currentPeriods = [
        period("p5", "2025-11-07"),
        period("p6", "2025-12-08"),
        period("p7", "2026-01-12"),
        period("p8", "2026-04-18"),
      ];
      const emptied = hooks.render();
      expect(elements(emptied).some(node => node.type === Popover)).toBe(false);
      expect(renderToStaticMarkup(<>{emptied}</>)).toContain("2024 年暂无完整周期记录。");
    } finally {
      hooks.dispose();
    }
  });
});

describe("MenstrualView cycle detail navigation, refresh, and auth", () => {
  it("opens cycle detail from statistics, refreshes periods on entry, returns to statistics, and clears data on 401", async () => {
    let periodList: Period[] = [
      period("p1", "2026-07-01"),
      period("p2", "2026-07-31"),
    ];
    let rejectWith401 = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (rejectWith401) {
        return new Response(JSON.stringify({ detail: "unauthorized" }), { status: 401 });
      }
      if (url.endsWith("/api/menstrual/periods")) return Response.json(periodList);
      if (url.includes("/api/menstrual/overview")) return Response.json(sampleOverview);
      if (url.endsWith("/api/menstrual/settings")) {
        return Response.json({ ...sampleSettings, include_predicted_end_dates_in_statistics: true });
      }
      if (url.includes("/days")) return Response.json([]);
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const hooks = hookSession(() => MenstrualView({ onBack: vi.fn() }));
    try {
      hooks.render();
      hooks.commit();
      let tree = hooks.render();
      await vi.waitFor(() => {
        tree = hooks.render();
        hooks.commit();
        expect(find(tree, MenstrualPageHeader)).toBeDefined();
        expect(fetchMock).toHaveBeenCalledWith("/api/menstrual/periods", expect.objectContaining({ cache: "no-store", credentials: "include" }));
      });
      // Navigate calendar -> statistics and wait for overview + periods reads to commit.
      find(tree, MenstrualPageHeader).props.onNavigate("statistics");
      await vi.waitFor(() => {
        tree = hooks.render();
        hooks.commit();
        const statsNode = find(tree, MenstrualStatistics);
        expect(statsNode.props.overview?.data?.cycle_statistics.complete_cycle_count).toBe(2);
      });

      const stats = find(tree, MenstrualStatistics);
      expect(find(tree, MenstrualPageHeader).props.page).toBe("statistics");

      // Backend adds a new period before user enters cycle detail.
      periodList = [...periodList, period("p3", "2026-11-04")];
      const periodCallsBefore = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/api/menstrual/periods")).length;

      stats.props.onOpenCycleDetail();
      await vi.waitFor(() => {
        tree = hooks.render();
        hooks.commit();
        const periodCallsAfter = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/api/menstrual/periods")).length;
        expect(periodCallsAfter).toBe(periodCallsBefore + 1);
      });
      await vi.waitFor(() => {
        tree = hooks.render();
        hooks.commit();
        const detail = find(tree, MenstrualCycleDetail);
        expect(detail.props.periods?.data?.map(item => item.start_date)).toEqual(["2026-07-01", "2026-07-31", "2026-11-04"]);
        expect(detail.props.settings?.data?.include_predicted_end_dates_in_statistics).toBe(true);
      });
      // Fetching settings for cycle detail must not prematurely mount the settings view.
      expect(elements(tree).some(node => node.type === MenstrualSettingsView)).toBe(false);

      const headerCycles = find(tree, MenstrualPageHeader);
      expect(headerCycles.props.page).toBe("cycles");

      // Header back from cycles returns to statistics, not calendar.
      const renderedHeader = MenstrualPageHeader(headerCycles.props);
      const backTrigger = elements(renderedHeader.props.actions as React.ReactNode).find(
        node => React.isValidElement<Record<string, unknown>>(node.props.render) && node.props.render.props["aria-label"] === "返回经期统计",
      )!;
      const backButton = backTrigger.props.render as React.ReactElement<{ onClick?: () => void }>;
      backButton.props.onClick!();
      tree = hooks.render();
      hooks.commit();
      expect(find(tree, MenstrualPageHeader).props.page).toBe("statistics");

      // Re-enter cycles with expired session (401): detail unmounts and login-expired UI takes over.
      rejectWith401 = true;
      find(tree, MenstrualStatistics).props.onOpenCycleDetail();
      tree = hooks.render();
      hooks.commit();
      await vi.waitFor(() => {
        tree = hooks.render();
        expect(find(tree, MenstrualPageHeader).props.loginExpired).toBe(true);
      });
      expect(elements(tree).some(node => node.type === MenstrualCycleDetail)).toBe(false);
    } finally {
      hooks.dispose();
    }
  });
});
