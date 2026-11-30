import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { getMenstrualDays, getMenstrualOverview, getMenstrualPeriods, menstrualReadError } from "./menstrual-client";

afterEach(() => vi.unstubAllGlobals());

describe("menstrual read client", () => {
  it("only uses the three same-origin GET shapes, forwards cancellation, and bypasses HTTP cache", async () => {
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

  it("never uses a raw error payload as UI text", () => {
    expect(menstrualReadError(new ApiError("private content", 503, { detail: { code: "main_migration_only" } }))).toBe("服务正在维护，请稍后重试。");
    expect(menstrualReadError(new ApiError("private content", 500, { detail: { code: "unknown" } }))).toBe("暂时无法读取，请重试。");
  });
});
