import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import {
  createMenstrualPeriod, deleteMenstrualDay, deleteMenstrualPeriod, getMenstrualDays, getMenstrualOverview,
  getMenstrualPeriods, getMenstrualSettings, menstrualDayWriteError, menstrualReadError, menstrualWriteError,
  patchMenstrualPeriod, patchMenstrualSettings, putMenstrualDay,
} from "./menstrual-client";

afterEach(() => vi.unstubAllGlobals());

describe("menstrual read client", () => {
  it("uses the three same-origin calendar GET shapes, forwards cancellation, and bypasses HTTP cache", async () => {
    const fetch = vi.fn(async () => Response.json([]));
    vi.stubGlobal("fetch", fetch);
    const { signal } = new AbortController();
    await getMenstrualPeriods(signal);
    await getMenstrualOverview("2026-02-28", signal);
    await getMenstrualDays("test-period", signal);
    expect(fetch.mock.calls).toEqual([
      ["/api/menstrual/periods", expect.objectContaining({ method: "GET", cache: "no-store", credentials: "include", signal: expect.any(AbortSignal) })],
      ["/api/menstrual/overview?as_of=2026-02-28", expect.objectContaining({ method: "GET", cache: "no-store", credentials: "include" })],
      ["/api/menstrual/periods/test-period/days", expect.objectContaining({ method: "GET", cache: "no-store", credentials: "include" })],
    ]);
  });

  it("writes only supplied date fields and accepts a bodyless delete", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ id: "example" }, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ id: "example" }))
      .mockResolvedValueOnce(Response.json({ id: "example" }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetch);
    const { signal } = new AbortController();
    await createMenstrualPeriod({ start_date: "2026-01-02" }, signal);
    await patchMenstrualPeriod("example", { start_date: "2026-01-01" }, signal);
    await patchMenstrualPeriod("example", { actual_end_date: null }, signal);
    await deleteMenstrualPeriod("example", signal);
    expect(fetch.mock.calls.map(([url, init]) => [url, init.method, init.body && JSON.parse(init.body)])).toEqual([
      ["/api/menstrual/periods", "POST", { start_date: "2026-01-02" }],
      ["/api/menstrual/periods/example", "PATCH", { start_date: "2026-01-01" }],
      ["/api/menstrual/periods/example", "PATCH", { actual_end_date: null }],
      ["/api/menstrual/periods/example", "DELETE", undefined],
    ]);
  });

  it("writes daily data to its period and date with explicit cleared fields and a bodyless delete", async () => {
    const row = { period_id: "example", date: "2026-01-02", flow: null, symptom_status: "none", symptoms: null };
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json(row))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetch);
    const { signal } = new AbortController();
    const values = { flow: null, symptom_status: "none", symptoms: null } as const;
    expect(await putMenstrualDay("example", "2026-01-02", values, signal)).toEqual(row);
    await deleteMenstrualDay("example", "2026-01-02", signal);
    const url = "/api/menstrual/periods/example/days/2026-01-02";
    expect(fetch.mock.calls).toEqual([
      [url, expect.objectContaining({
        method: "PUT", cache: "no-store", credentials: "include", signal: expect.any(AbortSignal), body: JSON.stringify(values),
      })],
      [url, expect.objectContaining({ method: "DELETE", cache: "no-store", credentials: "include", signal: expect.any(AbortSignal) })],
    ]);
    expect(fetch.mock.calls[1][1].body).toBeUndefined();
  });

  it("reads and patches authenticated settings, preserving explicit null and omitting untouched values", async () => {
    const settings = { reference_cycle_length_days: 28, reference_period_duration_days: 5,
      include_predicted_end_dates_in_statistics: false, updated_at: null };
    const saved = { ...settings, reference_period_duration_days: null, include_predicted_end_dates_in_statistics: true };
    const fetch = vi.fn().mockResolvedValueOnce(Response.json(settings)).mockResolvedValueOnce(Response.json(saved));
    vi.stubGlobal("fetch", fetch);
    const { signal } = new AbortController();
    const patch = { reference_period_duration_days: null, include_predicted_end_dates_in_statistics: true };
    expect(await getMenstrualSettings(signal)).toEqual(settings);
    expect(await patchMenstrualSettings(patch, signal)).toEqual(saved);
    const init = { cache: "no-store", credentials: "include", signal: expect.any(AbortSignal) };
    expect(fetch.mock.calls).toEqual([
      ["/api/menstrual/settings", expect.objectContaining({ ...init, method: "GET" })],
      ["/api/menstrual/settings", expect.objectContaining({ ...init, method: "PATCH", body: JSON.stringify(patch) })],
    ]);
  });

  it("explains a daily date conflict without disclosing the backend payload", () => {
    const conflict = new ApiError("private data", 409, { detail: { code: "daily_record_date_conflict" } });
    expect(menstrualDayWriteError(conflict)).toBe("这一天已不在该次经期的范围内。请核对经期日期后再试。");
  });

  it.each([
    [404, "period_not_found", "这次经期已不存在，正在更新记录。"],
    [409, "duplicate_start_date", "这个开始日期已有经期记录。"],
    [409, "daily_record_date_conflict", "调整后的范围会排除已有每日记录。请调整日期；每日记录已保留。"],
    [422, "invalid_date_range", "日期范围无效，请重新选择。"],
    [422, "actual_end_before_start", "结束日期不能早于开始日期。"],
    [503, "main_migration_only", "服务正在维护，请稍后重试。"],
  ])("maps structured write errors without exposing the payload", (status, code, message) => {
    expect(menstrualWriteError(new ApiError("private content", status, { detail: { code } }))).toBe(message);
  });

  it("never uses a raw error payload as UI text", () => {
    expect(menstrualReadError(new ApiError("private content", 503, { detail: { code: "main_migration_only" } }))).toBe("服务正在维护，请稍后重试。");
    expect(menstrualReadError(new ApiError("private content", 500, { detail: { code: "unknown" } }))).toBe("暂时无法加载，请重试。");
  });
});
