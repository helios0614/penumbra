import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ChartNoAxesColumnIncreasing, Settings } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { DailyRecord, Period } from "@/domain/menstrual/menstrual-client";
import { elements } from "@/components/chat/test-utils/hook-session";
import { projectMenstrualDay } from "./menstrual-calendar";
import { DailyRecordAction, hasDailySummary, MenstrualDateDetail } from "./MenstrualDateDetail";
import { MenstrualPageHeader } from "./MenstrualPageHeader";
import { PeriodActions } from "./MenstrualPeriodActions";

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

function dailyRecord(
  period_id: string,
  date: string,
  patch: Partial<Pick<DailyRecord, "flow" | "symptom_status" | "symptoms">> = {},
): DailyRecord {
  return {
    period_id,
    date,
    flow: null,
    symptom_status: "unrecorded",
    symptoms: null,
    created_at: "",
    updated_at: "",
    ...patch,
  };
}

function renderDetail(
  date: string,
  periods: readonly Period[],
  dailyRows: readonly DailyRecord[] = [],
  today = "2026-11-18",
) {
  const day = projectMenstrualDay(date, periods, dailyRows, null, null, today);
  return renderToStaticMarkup(
    <TooltipProvider>
      <MenstrualDateDetail
        date={date}
        today={today}
        day={day}
        next={null}
        busy={false}
        deleting={false}
        canEditDaily={() => true}
        onEditDaily={vi.fn()}
        onAdjust={vi.fn()}
        onDelete={vi.fn()}
      />
    </TooltipProvider>,
  );
}

describe("MenstrualDateDetail three-layer layout and daily summary", () => {
  const novPeriod = period("p-nov", "2026-11-07", "2026-11-17");

  it("renders flow-only summary with droplet tag and no symptom or none tags", () => {
    const html = renderDetail("2026-11-16", [novPeriod], [dailyRecord("p-nov", "2026-11-16", { flow: "light" })]);
    expect(html).toContain("11月16日 · 星期一");
    expect(html).toContain("第 10 天");
    expect(html).toContain("经期中");
    expect(html).toContain('data-daily-chip="flow"');
    expect(html).toContain("少量");
    expect(html).not.toContain('data-daily-chip="symptom"');
    expect(html).not.toContain('data-daily-chip="none"');
    expect(html).not.toContain("没有不适");
    expect(html).not.toContain("身体感受");
  });

  it("renders symptoms-only summary as wrapping independent chips without flow", () => {
    const html = renderDetail("2026-11-16", [novPeriod], [
      dailyRecord("p-nov", "2026-11-16", {
        symptom_status: "recorded",
        symptoms: ["cramps", "lower_back_pain", "fatigue", "cramps"],
      }),
    ]);
    expect(html).not.toContain('data-daily-chip="flow"');
    expect(html.match(/data-daily-chip="symptom"/g)).toHaveLength(3);
    expect(html).toContain("腹痛 / 痛经");
    expect(html).toContain("腰酸");
    expect(html).toContain("疲劳");
    expect(html).toContain("flex-wrap");
  });

  it("renders flow plus multiple long symptoms together cleanly", () => {
    const html = renderDetail("2026-11-17", [novPeriod], [
      dailyRecord("p-nov", "2026-11-17", {
        flow: "medium",
        symptom_status: "recorded",
        symptoms: ["cramps", "breast_tenderness", "low_appetite", "mood_changes", "fatigue"],
      }),
    ]);
    expect(html).toContain("11月17日 · 星期二");
    expect(html).toContain("第 11 天");
    expect(html).toContain("经期结束");
    expect(html).not.toContain("经期第 11 天");
    expect(html).toContain('data-daily-chip="flow"');
    expect(html).toContain("中等");
    expect(html.match(/data-daily-chip="symptom"/g)).toHaveLength(5);
    expect(html).toContain("乳房胀痛");
    expect(html).toContain("食欲不振");
    expect(html).toContain("情绪变化");
  });

  it("renders explicit none as a neutral checkmark chip without green medical-success styling", () => {
    const html = renderDetail("2026-11-17", [novPeriod], [
      dailyRecord("p-nov", "2026-11-17", { flow: "light", symptom_status: "none" }),
    ]);
    expect(html).toContain('data-daily-chip="flow"');
    expect(html).toContain('data-daily-chip="none"');
    expect(html).toContain("没有不适");
    expect(html).not.toContain("text-success");
    expect(html).not.toContain("bg-success");
  });

  it("omits the summary area when unrecorded and never renders unrecorded as none", () => {
    expect(hasDailySummary(undefined)).toBe(false);
    expect(hasDailySummary(dailyRecord("p-nov", "2026-11-16"))).toBe(false);

    const noRow = renderDetail("2026-11-16", [novPeriod], []);
    expect(noRow).toContain("第 10 天");
    expect(noRow).toContain("经期中");
    expect(noRow).not.toContain("data-daily-summary");
    expect(noRow).not.toContain("没有不适");

    const unrecordedRow = renderDetail("2026-11-16", [novPeriod], [dailyRecord("p-nov", "2026-11-16")]);
    expect(unrecordedRow).not.toContain("data-daily-summary");
    expect(unrecordedRow).not.toContain("没有不适");

    const emptyDate = renderDetail("2026-11-27", [novPeriod], []);
    expect(emptyDate).toContain("11月27日 · 星期五");
    expect(emptyDate).not.toContain("当天暂无经期记录");
  });

  it("binds overlap edit, adjust, and delete actions strictly to each period's own ID", () => {
    const p1 = period("p-1", "2025-12-22", "2025-12-25");
    const p2 = period("p-2", "2025-12-23", "2025-12-25");
    const day = projectMenstrualDay("2025-12-24", [p1, p2], [dailyRecord("p-2", "2025-12-24", { flow: "spotting" })], null, null, "2025-12-24");
    const onEditDaily = vi.fn();
    const onAdjust = vi.fn();
    const onDelete = vi.fn();

    const html = renderToStaticMarkup(
      <TooltipProvider>
        <MenstrualDateDetail
          date="2025-12-24"
          today="2025-12-24"
          day={day}
          next={null}
          busy={false}
          deleting={false}
          canEditDaily={() => true}
          onEditDaily={onEditDaily}
          onAdjust={onAdjust}
          onDelete={onDelete}
        />
      </TooltipProvider>,
    );
    // Date heading appears once; both periods have compact entries with their own menus.
    expect(html.match(/id="menstrual-date-heading"/g)).toHaveLength(1);
    expect(html).toContain('data-overlap-period="p-1"');
    expect(html).toContain('data-overlap-period="p-2"');
    expect(html).toContain('aria-label="更多经期操作，12月22日开始"');
    expect(html).toContain('aria-label="更多经期操作，12月23日开始"');
    expect(html).toContain("点滴");
    // Secondary actions live inside the menus, not inline on the row.
    expect(html).not.toContain(">调整范围<");

    // Inspect the actual element tree callbacks to verify period_id binding.
    const tree = MenstrualDateDetail({
      date: "2025-12-24",
      today: "2025-12-24",
      day,
      next: null,
      busy: false,
      deleting: false,
      canEditDaily: () => true,
      onEditDaily,
      onAdjust,
      onDelete,
    });
    const menus = elements(tree).filter(node => typeof node.type === "function" && node.type.name === "OverlapPeriodMenu");
    expect(menus).toHaveLength(2);
    expect((menus[0].props.period as Period).id).toBe("p-1");
    expect((menus[1].props.period as Period).id).toBe("p-2");
    (menus[1].props.onAdjust as (p: Period) => void)(menus[1].props.period as Period);
    (menus[0].props.onDelete as (p: Period, trigger: null) => void)(menus[0].props.period as Period, null);
    expect(onAdjust).toHaveBeenCalledExactlyOnceWith(p2);
    expect(onDelete).toHaveBeenCalledExactlyOnceWith(p1, null);
  });

  it("renders day 2 of an ongoing period with day badge, phase, estimate note, and add-daily copy when unrecorded", () => {
    const ongoing = period("p-open", "2026-12-10", null, "2026-12-17");
    const html = renderDetail("2026-12-11", [ongoing], [], "2026-12-11");
    expect(html).toContain("12月11日 · 星期五");
    expect(html).toContain("第 2 天");
    expect(html).toContain("经期中");
    expect(html).toContain("结束日未确认");
    expect(html).toContain("12月17日");
    expect(html).not.toContain("data-daily-summary");
    expect(html).not.toContain("没有不适");

    const pastEstimateHtml = renderDetail("2026-12-20", [ongoing], [], "2026-12-20");
    expect(pastEstimateHtml).toContain("第 11 天");
    expect(pastEstimateHtml).toContain("经期中");
    expect(pastEstimateHtml).toContain("结束日未确认");

    const addButtonHtml = renderToStaticMarkup(
      <DailyRecordAction period={ongoing} daily={undefined} busy={false} onEdit={vi.fn()} />,
    );
    expect(addButtonHtml).toContain("添加当天记录");
    const editButtonHtml = renderToStaticMarkup(
      <DailyRecordAction period={ongoing} daily={dailyRecord("p-open", "2026-12-11", { flow: "light" })} busy={false} onEdit={vi.fn()} />,
    );
    expect(editButtonHtml).toContain("编辑当天记录");
  });
});

describe("PeriodActions primary buttons and overflow menu", () => {
  const single = period("p-single", "2026-11-07", "2026-11-17");
  const open = period("p-open", "2026-11-14", null);

  it("shows only the primary daily action directly and places adjust/backfill/delete in the overflow menu", () => {
    const html = renderToStaticMarkup(
      <TooltipProvider>
        <PeriodActions
          singlePeriod={single}
          hasDivider={true}
          dailyAction={<DailyRecordAction period={single} daily={dailyRecord("p-single", "2026-11-17", { flow: "light" })} busy={false} onEdit={vi.fn()} />}
          candidates={[]}
          canStart={false}
          canBackfill={true}
          busy={false}
          onAdjust={vi.fn()}
          onDelete={vi.fn()}
          onStart={vi.fn()}
          onBackfill={vi.fn()}
          onEnd={vi.fn(async () => true)}
        />
      </TooltipProvider>,
    );
    expect(html).toContain("编辑当天记录");
    expect(html).toContain("bg-primary text-primary-foreground");
    expect(html).toContain('aria-label="更多经期操作"');
    expect(html).toContain("border-t");
    // Secondary items are inside Popover portal, not rendered inline on the main row.
    expect(html).not.toContain("调整经期范围");
    expect(html).not.toContain("补录完整经期");
    expect(html).not.toContain("删除经期");
  });

  it("switches primary actions cleanly for non-period start and open-period end states", () => {
    const startHtml = renderToStaticMarkup(
      <TooltipProvider>
        <PeriodActions
          candidates={[open]}
          canStart={true}
          canBackfill={true}
          busy={false}
          onAdjust={vi.fn()}
          onDelete={vi.fn()}
          onStart={vi.fn()}
          onBackfill={vi.fn()}
          onEnd={vi.fn(async () => true)}
        />
      </TooltipProvider>,
    );
    expect(startHtml).toContain("月经来了");
    expect(startHtml).toContain("月经结束了");
    expect(startHtml).toContain("始于 2026年11月14日");
    expect(startHtml).toContain('aria-label="更多日期操作"');
    expect(startHtml).not.toContain("补录完整经期");
  });
});

describe("MenstrualPageHeader settings gear icon", () => {
  it("uses Lucide Settings icon for settings entry while preserving statistics icon and accessible labels", () => {
    const onNavigate = vi.fn();
    let header!: React.ReactElement<{ actions?: React.ReactNode }>;
    function Capture() {
      header = MenstrualPageHeader({
        page: "calendar",
        disabled: false,
        loginExpired: false,
        onNavigate,
        onBack: vi.fn(),
      }) as React.ReactElement<{ actions?: React.ReactNode }>;
      return null;
    }
    renderToStaticMarkup(<Capture />);
    const all = elements(header.props.actions);
    expect(all.some(node => node.type === Settings)).toBe(true);
    expect(all.some(node => node.type === ChartNoAxesColumnIncreasing)).toBe(true);

    const settingsTrigger = all.find(
      node => React.isValidElement<Record<string, unknown>>(node.props.render) && node.props.render.props["aria-label"] === "经期设置",
    )!;
    const settingsButton = settingsTrigger.props.render as React.ReactElement<{ onClick?: () => void }>;
    settingsButton.props.onClick!();
    expect(onNavigate).toHaveBeenCalledExactlyOnceWith("settings");
  });
});
