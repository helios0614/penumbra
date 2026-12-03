import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mapCapabilityRecord } from "@/domain/message/capability-mappers";
import { readPublicMessage } from "@/domain/message";
import { loadInitialMessageHistory } from "@/application/message-history";
import { reconcileMessageHistoryAfterReconnect, reconcileRealtimeEvent } from "@/application/realtime-reconciliation";
import { mapRealtimeEvent } from "@/application/realtime";
import { CapabilityMessage } from "./CapabilityMessage";
import { CapabilityExpansionProvider } from "./CapabilityDisclosure";
import { SystemOperationDetails } from "./SystemOperationDetails";
import { SearchHighlightContext } from "../search-highlight";

const businessDate = "2026-11-27";
const water = { habit_name: "喝水", business_date: businessDate, unit: "ml" };
const bridge = { habit_name: "臀桥", business_date: businessDate, unit: null };
const read = { habit_name: "阅读", business_date: businessDate, unit: null };
const day = (value: number, target: number, completed: boolean) => ({ value, target_value: target, completed });
type Facts = Record<string, unknown>;

function display(capability: string, facts: Facts, details?: Facts, status = "success", ai_delivery = "unknown") {
  return {
    version: 1, kind: "operation", status, capability, ai_delivery,
    title: { HABIT_QUERY: "查询打卡数据", HABIT_WRITE: "代为打卡", HABIT_CANCEL: "取消打卡" }[capability] ?? "系统通知",
    facts, fields: details ? [{ label: "查询详情", text: JSON.stringify(details, null, 2) }] : [],
  };
}

function render(capability: string, facts: Facts, details?: Facts, status?: string, ai_delivery?: string) {
  const record = mapCapabilityRecord(display(capability, facts, details, status, ai_delivery))!;
  const closedHtml = renderToStaticMarkup(<CapabilityMessage record={record} identity="fixture" />);
  return {
    record,
    closedHtml,
    closed: closedHtml.replace(/<[^>]*>/g, ""),
    detail: renderToStaticMarkup(<SystemOperationDetails record={record} identity="fixture" />),
  };
}

describe("Habit public receipts", () => {
  it.each([
    ["HABIT_WRITE", { ...bridge, operation: "complete", record: { value: null, target_value: null, completed: true } }, "臀桥 · 已打卡"],
    ["HABIT_WRITE", { ...water, operation: "adjust_value", delta: 250, record: day(1000, 1500, false) }, "喝水 · +250 ml · 1000/1500 ml"],
    ["HABIT_WRITE", { ...water, operation: "adjust_value", delta: -200, record: day(300, 1500, false) }, "喝水 · -200 ml · 300/1500 ml"],
    ["HABIT_WRITE", { ...water, operation: "adjust_value", delta: 700, record: day(1700, 1500, true) }, "喝水 · +700 ml · 1700/1500 ml"],
    ["HABIT_CANCEL", { ...bridge, operation: "cancel_day", record: { value: null, target_value: null, completed: false } }, "臀桥 · 已取消打卡"],
    ["HABIT_CANCEL", { ...water, operation: "cancel_day", record: day(0, 1500, false) }, "喝水 · 已清零"],
  ] as const)("renders %s from business facts and includes the historical date", (kind, facts, summary) => {
    const view = render(kind, facts);
    expect(view.closed).toContain(summary);
    expect(view.closed).toContain(businessDate);
    expect(view.closed).not.toContain("已完成");
    expect(view.closedHtml).not.toContain("data-capability-preview");
    expect(view.detail).toContain("日期");
    expect(view.detail).not.toContain("业务日期");
    expect(view.detail).toContain(businessDate);
    expect(view.detail).not.toContain("今日累计");
    expect(view.detail).not.toContain("历史记录未确认结果是否送达 AI");
    expect(view.detail).not.toMatch(/adjust_value|cancel_day|aria-label="复制/);
    if ("delta" in facts) {
      expect(view.closed).not.toContain("已清零");
      expect(view.detail).toContain("记录成功");
      expect(view.detail).toContain("本次记录");
      expect(view.detail).toContain("当日累计");
      expect(view.detail).toContain('role="progressbar"');
    }
  });

  it("renders numeric positive, negative, over-target, decimal and cleared receipts cleanly", () => {
    const over = render("HABIT_WRITE", { ...water, operation: "adjust_value", delta: 700, record: day(1700, 1500, true) }, undefined, "success", "response_received");
    expect(over.detail).toContain("+700 ml");
    expect(over.detail).toContain("1700");
    expect(over.detail).toContain("1500 ml");
    expect(over.detail).toContain("width:100%");
    expect(over.detail).not.toContain("历史记录未确认");

    const minusToZero = render("HABIT_WRITE", { ...water, operation: "adjust_value", delta: -300, record: day(0, 1500, false) });
    expect(minusToZero.closed).toContain("喝水 · -300 ml · 0/1500 ml");
    expect(minusToZero.closed).not.toContain("已清零");
    expect(minusToZero.detail).toContain("-300 ml");
    expect(minusToZero.detail).toContain("记录成功");
    expect(minusToZero.detail).not.toContain("已清零");

    const decimal = render("HABIT_WRITE", { habit_name: "跑步", business_date: businessDate, unit: "km", operation: "adjust_value", delta: 1.5, record: day(3.25, 5.0, false) });
    expect(decimal.closed).toContain("跑步 · +1.5 km · 3.25/5 km");
    expect(decimal.detail).toContain("+1.5 km");
    expect(decimal.detail).toContain("3.25");
    expect(decimal.detail).toContain("5 km");
    expect(decimal.detail).not.toContain("5.0");

    const cleared = render("HABIT_CANCEL", { ...water, operation: "cancel_day", record: day(0, 1500, false) });
    expect(cleared.detail).toContain("取消成功");
    expect(cleared.detail).toContain("已清零");
    expect(cleared.detail).toContain("当日累计");
    expect(cleared.detail).toContain('role="progressbar"');
    expect(cleared.detail).toContain("width:0%");
    expect(cleared.detail).not.toContain("destructive");
  });

  it("renders completion check-in and neutral completion cancel without progress bars", () => {
    const done = render("HABIT_WRITE", { ...bridge, operation: "complete", record: { value: null, target_value: null, completed: true } }, undefined, "success", "response_received");
    expect(done.detail).toContain("记录成功");
    expect(done.detail).toContain("已完成打卡");
    expect(done.detail).not.toContain('role="progressbar"');
    expect(done.detail).not.toContain("当日累计");

    const cancelled = render("HABIT_CANCEL", { ...bridge, operation: "cancel_day", record: { value: null, target_value: null, completed: false } }, undefined, "success", "response_received");
    expect(cancelled.detail).toContain("取消成功");
    expect(cancelled.detail).toContain("已恢复为未完成");
    expect(cancelled.detail).not.toContain('role="progressbar"');
    expect(cancelled.detail).not.toContain("destructive");
  });

  it("reuses icon and color when provided by receipt and falls back cleanly otherwise", () => {
    const styled = render("HABIT_WRITE", { ...water, icon: "droplet", color: "#8EADC8", operation: "adjust_value", delta: 250, record: day(1000, 1500, false) });
    expect(styled.detail).toContain("lucide-droplet");
    expect(styled.detail).toContain("--habit-color:#8EADC8");

    const plain = render("HABIT_WRITE", { ...water, operation: "adjust_value", delta: 250, record: day(1000, 1500, false) });
    expect(plain.detail).not.toContain("lucide-droplet");
    expect(plain.detail).not.toContain("--habit-color:");
  });

  it("shows list, single date, range and cumulative statistics as readable compact layouts", () => {
    const habit = { id: "read", name: "阅读", type: "completion", archived: false, start_date: "2026-11-20",
      rule: { weekdays: [1, 3, 5], target_value: null } };
    const list = render("HABIT_QUERY", { mode: "list", business_date: businessDate }, { habits: [habit], more: true });
    expect(list.closed).toContain("查询习惯 · 1 项");
    expect(list.detail).toContain("阅读");
    expect(list.detail).toContain("完成型");
    expect(list.detail).toContain("还有其他结果");
    expect(list.detail).not.toMatch(/weekdays|aria-label="复制/);
    expect(render("HABIT_QUERY", { mode: "list" }, { habits: [] }).closed).toContain("暂无习惯");

    const missing = render("HABIT_QUERY", { ...read, mode: "day" },
      { day: { date: businessDate, planned: true, availability: "active", target_value: null, record: null } });
    expect(missing.closed).toContain("未记录");
    expect(missing.detail).toContain("未记录");
    expect(missing.detail).not.toContain("未完成");

    const range = render("HABIT_QUERY", { ...water, mode: "recorded_days", start_date: businessDate, end_date: "2026-12-03" },
      { days: [{ date: businessDate, planned: true, availability: "active", record: day(900, 1500, false) }] });
    expect(range.closed).toContain("2026-11-27 至 2026-12-03 · 1 条实际记录");
    expect(range.detail).toContain("900/1500 ml");
    expect(range.detail).not.toContain("仅显示实际存在的记录");
    expect(range.detail).not.toContain("累计统计");

    const cumulative = render("HABIT_QUERY", { ...read, mode: "cumulative", as_of: businessDate },
      { habit, stats: { completed_days: 12, current_streak: 4, longest_streak: 6, planned_days: 15, completed_planned_days: 12, planned_completion_rate: 0.8 } });
    expect(cumulative.closed).toContain("阅读 · 累计统计");
    expect(cumulative.detail).toContain("累计完成");
    expect(cumulative.detail).toContain("当前连续");
    expect(cumulative.detail).toContain("最长连续");
    expect(cumulative.detail).toContain("计划完成");
    expect(cumulative.detail).toContain("12/15 天");
    expect(cumulative.detail).toContain("80%");
    expect(cumulative.detail).toContain('role="progressbar"');
    expect(cumulative.detail).toContain("width:80%");
    expect(cumulative.detail).not.toContain("planned_completion_rate");

    const cumulativeNullRate = render("HABIT_QUERY", { ...read, mode: "cumulative", as_of: businessDate },
      { habit, stats: { completed_days: 0, current_streak: 0, longest_streak: 0, planned_days: 0, completed_planned_days: 0, planned_completion_rate: null } });
    expect(cumulativeNullRate.detail).toContain("0/0 天");
    expect(cumulativeNullRate.detail).not.toContain("0%");
    expect(cumulativeNullRate.detail).not.toContain('role="progressbar"');
  });

  it("distinguishes rejection, unconfirmed result, replay and keeps delivery diagnostics out of visible card", () => {
    const rejected = render("HABIT_WRITE", { error_code: "habit_name_ambiguous" },
      { candidates: [{ name: "阅读", type: "completion", rule: { weekdays: null, target_value: null } }] }, "failed");
    expect(rejected.closed).toContain("同名习惯");
    expect(rejected.closed).not.toContain("已完成");
    expect(rejected.detail).toContain("执行失败");
    expect(rejected.detail).toContain("阅读");
    expect(rejected.detail).not.toContain("历史记录未确认结果是否送达 AI");

    const unconfirmed = render("HABIT_WRITE", { ...water, error_code: "habit_write_unconfirmed" }, undefined, "unknown");
    expect(unconfirmed.detail).toContain("结果待确认");
    expect(unconfirmed.detail).not.toContain("记录成功");
    expect(unconfirmed.detail).not.toContain("执行失败");
    expect(unconfirmed.detail).not.toContain("历史记录未确认结果是否送达 AI");

    const replayed = render("HABIT_WRITE", { ...water, operation: "adjust_value", delta: 250, record: day(1000, 1500, false), replayed: true });
    expect(replayed.closed).toContain("本次未重复执行");
    expect(replayed.closed).not.toContain("+250 ml");
    expect(replayed.detail).toContain("未重复执行");
    expect(replayed.detail).toContain("1000/1500 ml");

    const unknownDelivery = render("HABIT_WRITE", { ...water, operation: "adjust_value", delta: 250, record: day(1000, 1500, false) }, undefined, "success", "unknown");
    expect(unknownDelivery.detail).toContain("记录成功");
    expect(unknownDelivery.detail).not.toContain("历史记录未确认结果是否送达 AI");
    expect(unknownDelivery.detail).not.toContain("执行失败");
    // Underlying diagnostic notice remains intact on the record.
    expect(unknownDelivery.record.notices.some(notice => notice.includes("未确认"))).toBe(true);
    expect(unknownDelivery.record.noticeFacts?.some(fact => fact.kind === "ai-delivery")).toBe(true);
  });

  it("uses the unified habit glass surface when expanded and supports in-chat search highlighting", () => {
    const record = mapCapabilityRecord(display("HABIT_WRITE", { ...water, operation: "adjust_value", delta: 250, record: day(1000, 1500, false) }, undefined, "success", "response_received"))!;
    const expandedHtml = renderToStaticMarkup(
      <CapabilityExpansionProvider>
        <SearchHighlightContext value={{ query: "喝水", active: true }}>
          <CapabilityMessage record={record} identity="habit-open" />
        </SearchHighlightContext>
      </CapabilityExpansionProvider>,
    );
    expect(expandedHtml).toContain('aria-expanded="true"');
    expect(expandedHtml).toContain("habit-receipt-surface");
    expect(expandedHtml).not.toContain("capability-detail-surface");
    expect(expandedHtml).toContain('<mark class="chat-search-term">喝水</mark>');
    // Business date stays once (inside the card) rather than repeating in the open header.
    expect(expandedHtml.split(businessDate)).toHaveLength(2);
  });
});

const wire = (id: string, role: string, created_at: number, extra: Record<string, unknown> = {}) => ({
  id, conv_id: "habit-chat", role, created_at, content: "", attachments: [], cache_region: "slide",
  is_carryover: 0, mcp_tool_calls: [], thinking: null, drift: null, ...extra,
});

afterEach(() => vi.unstubAllGlobals());

it("recovers one committed receipt after duplicate notifications, replacement and reconnect", async () => {
  const assistant = wire("reply", "assistant", 1, { content: "我帮你记录。" });
  const receipt = wire("habit_stable", "system", 2, {
    public_display: display("HABIT_WRITE", { ...water, call_id: "habit_stable", operation: "adjust_value", delta: 250, record: day(1000, 1500, false) }),
  });
  let rows = [assistant];
  const fetch = vi.fn(async (url: string) => Response.json(url.endsWith("/public") ? receipt : {
    conversation_id: "habit-chat", anchor_id: new URL(url, "http://test.local").searchParams.get("anchor_id"), messages: rows,
    older_cursor: null, newer_cursor: null, has_older: false, has_newer: false, reaches_latest: true,
  }));
  vi.stubGlobal("fetch", fetch);
  const event = mapRealtimeEvent({ type: "msg_created", data: { id: receipt.id, conv_id: receipt.conv_id, role: "system", content: "不能作为回执的 WS 文本" } });
  const state = await loadInitialMessageHistory("habit-chat");
  rows = [assistant, receipt];
  const realtime = await reconcileRealtimeEvent(state, event);
  const replay = await reconcileRealtimeEvent(realtime.state, event);
  rows = [{ ...assistant, content: "续写失败，未收到模型回复。" }, receipt];
  const regenerate = await reconcileRealtimeEvent(replay.state, mapRealtimeEvent({ type: "msg_updated", data: { id: assistant.id, conv_id: assistant.conv_id, role: "assistant" } }));
  const recovered = await reconcileMessageHistoryAfterReconnect(regenerate.state);
  const exact = await readPublicMessage(receipt.id);
  for (const snapshot of [realtime.state, replay.state, regenerate.state, recovered.state]) {
    expect(snapshot.messages.map(message => message.id)).toEqual(["reply", "habit_stable"]);
    const shown = snapshot.messages[1].capabilities!.display!;
    expect(shown).toEqual(exact.capabilities!.display);
    expect(renderToStaticMarkup(<CapabilityMessage record={shown} identity={receipt.id} />)).toContain("1000/1500 ml");
    expect(shown.status).toBe("success");
  }
  expect(recovered.state.messages[0].content).toBe(rows[0].content);
  expect(fetch.mock.calls.every(([url]) => url.endsWith("/public") || url.includes("/messages/window?"))).toBe(true);
});
