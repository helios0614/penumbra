import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mapCapabilityRecord } from "@/domain/message/capability-mappers";
import { readPublicMessage } from "@/domain/message";
import { loadInitialMessageHistory } from "@/application/message-history";
import { reconcileMessageHistoryAfterReconnect, reconcileRealtimeEvent } from "@/application/realtime-reconciliation";
import { mapRealtimeEvent } from "@/application/realtime";
import { CapabilityMessage } from "./CapabilityMessage";
import { SystemOperationDetails } from "./SystemOperationDetails";

const businessDate = "2026-11-27";
const water = { habit_name: "喝水", business_date: businessDate, unit: "ml" };
const read = { habit_name: "阅读", business_date: businessDate, unit: null };
const day = (value: number, target: number, completed: boolean) => ({ value, target_value: target, completed });
type Facts = Record<string, unknown>;

function display(capability: string, facts: Facts, details?: Facts, status = "success") {
  return {
    version: 1, kind: "operation", status, capability, ai_delivery: "unknown",
    title: { HABIT_QUERY: "查询打卡数据", HABIT_WRITE: "代为打卡", HABIT_CANCEL: "取消打卡" }[capability] ?? "系统通知",
    facts, fields: details ? [{ label: "查询详情", text: JSON.stringify(details, null, 2) }] : [],
  };
}

function render(capability: string, facts: Facts, details?: Facts, status?: string) {
  const record = mapCapabilityRecord(display(capability, facts, details, status))!;
  return {
    closed: renderToStaticMarkup(<CapabilityMessage record={record} identity="fixture" />).replace(/<[^>]*>/g, ""),
    detail: renderToStaticMarkup(<SystemOperationDetails record={record} identity="fixture" />),
  };
}

describe("Habit public receipts", () => {
  it.each([
    ["HABIT_WRITE", { ...read, operation: "complete", record: { value: null, target_value: null, completed: true } }, "阅读 · 已完成"],
    ["HABIT_WRITE", { ...water, operation: "adjust_value", delta: 250, record: day(1000, 1500, false) }, "喝水 · +250 ml · 1000/1500 ml"],
    ["HABIT_WRITE", { ...water, operation: "adjust_value", delta: -100, record: day(900, 1500, false) }, "喝水 · -100 ml · 900/1500 ml"],
    ["HABIT_WRITE", { ...water, operation: "adjust_value", delta: 700, record: day(1700, 1500, true) }, "喝水 · +700 ml · 1700/1500 ml"],
    ["HABIT_CANCEL", { ...read, operation: "cancel_day", record: { value: null, target_value: null, completed: false } }, "阅读 · 已取消打卡"],
    ["HABIT_CANCEL", { ...water, operation: "cancel_day", record: day(0, 1500, false) }, "喝水 · 已清零"],
  ] as const)("renders %s from business facts and includes the historical date", (kind, facts, summary) => {
    const view = render(kind, facts);
    expect(view.closed).toContain(summary);
    expect(view.closed).toContain(businessDate);
    expect(view.detail).toContain("业务日期");
    expect(view.detail).toContain(businessDate);
    if ("delta" in facts) {
      expect(view.closed).not.toContain("已清零");
      expect(view.detail).toContain("本次变动");
    }
  });

  it("shows list, single date, range and cumulative statistics as readable fields", () => {
    const habit = { id: "read", name: "阅读", type: "completion", archived: false, start_date: "2026-11-20",
      rule: { weekdays: [1, 3, 5], target_value: null } };
    const list = render("HABIT_QUERY", { mode: "list", business_date: businessDate }, { habits: [habit], more: true });
    expect(list.closed).toContain("查询习惯 · 1 项");
    expect(list.detail).toContain("阅读");
    expect(list.detail).toContain("还有其他结果");
    expect(list.detail).not.toContain("weekdays");
    expect(render("HABIT_QUERY", { mode: "list" }, { habits: [] }).closed).toContain("暂无习惯");

    const missing = render("HABIT_QUERY", { ...read, mode: "day" },
      { day: { date: businessDate, planned: true, availability: "active", target_value: null, record: null } });
    expect(missing.closed).toContain("未记录");
    expect(missing.detail).not.toContain("未完成");

    const range = render("HABIT_QUERY", { ...water, mode: "recorded_days", start_date: businessDate, end_date: "2026-12-03" },
      { days: [{ date: businessDate, planned: true, availability: "active", record: day(900, 1500, false) }] });
    expect(range.closed).toContain("2026-11-27 至 2026-12-03 · 1 条实际记录");
    expect(range.detail).toContain("900/1500 ml");
    expect(range.detail).toContain("仅显示实际存在的记录");
    expect(range.detail).not.toContain("累计统计");

    const cumulative = render("HABIT_QUERY", { ...read, mode: "cumulative", as_of: businessDate },
      { habit, stats: { completed_days: 8, longest_streak: 4, planned_days: 10, completed_planned_days: 7, planned_completion_rate: 0.7 } });
    expect(cumulative.closed).toContain("阅读 · 累计统计");
    expect(cumulative.detail).toContain("累计完成");
    expect(cumulative.detail).toContain("70%");
  });

  it("shows genuine rejection and replay independently of model prose or delivery status", () => {
    const rejected = render("HABIT_WRITE", { error_code: "habit_name_ambiguous" }, undefined, "failed");
    expect(rejected.closed).toContain("同名习惯");
    expect(rejected.closed).not.toContain("已完成");
    const replayed = render("HABIT_WRITE", { ...water, operation: "adjust_value", delta: 250, record: day(1000, 1500, false), replayed: true });
    expect(replayed.closed).toContain("本次未重复执行");
    expect(replayed.closed).not.toContain("+250 ml");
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
