import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import {
  adjustHabitDay,
  archiveHabit,
  createHabit,
  getHabitCalendar,
  getHabitDay,
  getHabitDays,
  getHabitDetail,
  getHabitsOverview,
  habitErrorCode,
  habitReadError,
  habitWriteError,
  listHabits,
  reorderHabits,
  restoreHabit,
  setHabitDay,
  updateHabit,
  updateHabitDayNote,
} from "./habits-client";

afterEach(() => vi.unstubAllGlobals());

describe("habits HTTP client contracts", () => {
  it("calls all 14 PR1 habit endpoints with expected methods, queries, payloads, credentials, and no-store cache", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/overview")) return Response.json({habits: []});
      if (url.includes("?archived=") || url.endsWith("/order")) return Response.json([]);
      if (url === "/api/habits/h1" && init?.method === "GET") return Response.json({habit: {}});
      return Response.json({});
    });
    vi.stubGlobal("fetch", fetchMock);
    const { signal } = new AbortController();

    await getHabitsOverview(signal);
    await listHabits(false, signal);
    await listHabits(true, signal);
    await createHabit(
      { name: "喝水", icon: "droplet", color: "#8EADC8", type: "numeric", target_value: 1500, unit: "ml", quick_increment: 250, weekdays: null, start_date: "2026-12-02" },
      signal,
    );
    await reorderHabits(["h1", "h2"], signal);
    await getHabitDetail("h1", signal);
    await updateHabit("h1", { target_value: 2000, weekdays: [1, 3, 5], quick_increment: null }, signal);
    await archiveHabit("h1", signal);
    await restoreHabit("h1", signal);
    await getHabitCalendar("h1", "2026-12", signal);
    await getHabitDays("h1", "2026-12-01", "2026-12-31", signal);
    await getHabitDay("h1", "2026-12-02", signal);
    await setHabitDay("h1", "2026-12-02", { value: 750, note: "上午" }, signal);
    await updateHabitDayNote("h1", "2026-12-02", { note: null }, signal);
    await adjustHabitDay("h1", "2026-12-02", { delta: 250 }, signal);

    expect(
      fetchMock.mock.calls.map(([url, init]) => [
        url,
        (init as RequestInit).method,
        (init as RequestInit).cache,
        (init as RequestInit).credentials,
        (init as RequestInit).body ? JSON.parse(String((init as RequestInit).body)) : undefined,
      ]),
    ).toEqual([
      ["/api/habits/overview", "GET", "no-store", "include", undefined],
      ["/api/habits?archived=false", "GET", "no-store", "include", undefined],
      ["/api/habits?archived=true", "GET", "no-store", "include", undefined],
      [
        "/api/habits",
        "POST",
        "no-store",
        "include",
        { name: "喝水", icon: "droplet", color: "#8EADC8", type: "numeric", target_value: 1500, unit: "ml", quick_increment: 250, weekdays: null, start_date: "2026-12-02" },
      ],
      ["/api/habits/order", "PUT", "no-store", "include", { habit_ids: ["h1", "h2"] }],
      ["/api/habits/h1", "GET", "no-store", "include", undefined],
      ["/api/habits/h1", "PATCH", "no-store", "include", { target_value: 2000, weekdays: [1, 3, 5], quick_increment: null }],
      ["/api/habits/h1/archive", "POST", "no-store", "include", undefined],
      ["/api/habits/h1/restore", "POST", "no-store", "include", undefined],
      ["/api/habits/h1/calendar?month=2026-12", "GET", "no-store", "include", undefined],
      ["/api/habits/h1/days?start_date=2026-12-01&end_date=2026-12-31", "GET", "no-store", "include", undefined],
      ["/api/habits/h1/days/2026-12-02", "GET", "no-store", "include", undefined],
      ["/api/habits/h1/days/2026-12-02", "PUT", "no-store", "include", { value: 750, note: "上午" }],
      ["/api/habits/h1/days/2026-12-02", "PATCH", "no-store", "include", { note: null }],
      ["/api/habits/h1/days/2026-12-02/adjust", "POST", "no-store", "include", { delta: 250 }],
    ]);
  });

  it("preserves omitted note on completion quick toggle so backend keeps existing note", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => Response.json({}));
    vi.stubGlobal("fetch", fetchMock);
    await setHabitDay("h1", "2026-12-02", { completed: true });
    const body = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body));
    expect(body).toEqual({ completed: true });
    expect("note" in body).toBe(false);
  });

  it.each([
    [401, undefined, "登录状态不可用，请登录后重新读取。"],
    [404, "habit_not_found", "该习惯不存在或已变更，请刷新后再试。"],
    [404, "habit_record_not_found", "当天暂无可更新的打卡记录。"],
    [409, "habit_archived", "已归档习惯不能在今日打卡，如需继续请先恢复习惯。"],
    [409, "habit_order_conflict", "进行中的习惯列表已变化，已重新获取最新顺序。"],
    [409, "habit_record_semantics_locked", "该习惯已有打卡记录，不能直接修改打卡类型或数值单位。"],
    [422, "future_habit_date", "不能记录未来的日期。"],
    [422, "habit_date_before_start", "该日期早于习惯的开始日期，无法记录。"],
    [422, "habit_type_mismatch", "打卡数据与习惯类型不匹配，请刷新后重试。"],
    [422, "invalid_value", "调整后的数值不能小于 0，且必须为有效数字。"],
    [422, "numeric_habit_requires_unit_and_target", "数值型习惯必须填写大于 0 的目标值和单位。"],
    [422, "completion_habit_has_numeric_fields", "完成型习惯不支持设置数值目标或单位。"],
    [422, "invalid_date_range", "日期格式或日期范围无效，请重新选择。"],
    [422, "invalid_request", "输入内容不符合格式要求，请检查后再提交。"],
    [503, "time_zone_unavailable", "速记业务日时区配置不可用，请联系维护或稍后重试。"],
  ])("maps structured error code (%s / %s) accurately", (status, code, expected) => {
    const err = new ApiError("raw", status, code ? { detail: { code } } : { error: "未登录" });
    expect(habitErrorCode(err)).toBe(code ?? null);
    expect(habitWriteError(err)).toBe(expected);
  });

  it("uses backend 503 detail.message when quick note config returns another code", () => {
    const err = new ApiError("raw", 503, {
      detail: { code: "quick_note_config_invalid", message: "速记时段配置不可用" },
    });
    expect(habitReadError(err)).toBe("速记时段配置不可用");
  });
});


describe("Habit rollout and failure mapping", () => {
  it("normalizes a PR1 overview response that omits the shortcut", async () => {
    const habit = {
      id:"old", name:"Drink", icon:"droplet", color:"#123", type:"numeric", unit:"L",
      start_date:"2026-01-10", sort_order:0, archived:false, created_at:1, updated_at:1,
      rule:{effective_from:"2026-01-10",target_value:2,weekdays:null}, pending_rule:null,
    };
    const today = {date:"2026-01-12",availability:"active",planned:true,target_value:2,record:null};
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      business_date:"2026-01-12", planned_count:1, completed_planned_count:0,
      habits:[{habit,today,recent_days:[today],current_streak:0}],
    })));
    expect((await getHabitsOverview()).habits[0].habit.quick_increment).toBeNull();
  });

  it.each(["NETWORK_ERROR", "TIMEOUT", "INVALID_RESPONSE"] as const)("treats a %s write as unconfirmed until read back", (code) => {
    expect(habitWriteError(new ApiError("raw", 0, undefined, code))).toBe("未收到保存结果，请刷新核对后再试。");
  });

  it("distinguishes Main maintenance, unclassified server errors, and Quick Note configuration", () => {
    const maintenance = new ApiError("raw", 503, {detail:{code:"main_migration_only"}});
    expect(habitReadError(maintenance)).toContain("维护");
    expect(habitWriteError(maintenance)).not.toContain("速记");
    expect(habitWriteError(new ApiError("raw", 503))).toBe("未收到保存结果，请刷新核对后再试。");
    const config = new ApiError("raw", 503, {detail:{code:"invalid_trigger_config",message:"请检查速记时间"}});
    expect(habitWriteError(config)).toBe("请检查速记时间");
  });
});
