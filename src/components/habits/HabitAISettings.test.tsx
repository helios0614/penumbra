import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { find, hookSession } from "@/components/chat/test-utils/hook-session";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Switch } from "@/components/ui/switch";
import { HabitsView } from "./HabitsView";
import { HabitAISettingsView } from "./HabitAISettingsView";
import { useHabitAISettings } from "./useHabitAISettings";

vi.mock("react", async (original) => {
  const actual = await original<typeof React>();
  return { ...actual, ...Object.fromEntries(
    ["useState", "useRef", "useCallback", "useId", "useEffect", "useLayoutEffect", "useSyncExternalStore"].map(
      key => [key, vi.fn(actual[key as keyof typeof actual] as never)],
    ),
  ) };
});
const toastShow = vi.fn();
vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ show: toastShow, clear: vi.fn(), dismiss: vi.fn() }),
}));
afterEach(() => { toastShow.mockReset(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const saved = { enabled: false, inject_today: true, query_records: true, write_records: false };
const response = (value: unknown) => Response.json(value);
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
function sw(tree: React.ReactNode, label: string) {
  return find(tree, Switch, props => props["aria-labelledby"]?.endsWith("-" + label + "-label") === true).props;
}

describe("打卡 AI 设置合同", () => {
  it("从打卡管理菜单进入独立页，再返回打卡", () => {
    vi.stubGlobal("fetch", vi.fn());
    const session = hookSession(() => HabitsView({ onBack: vi.fn() }));
    const actions = find(session.render(), PageHeader).props.actions;
    const button = find(actions, Button, props => React.Children.toArray(props.children).includes("设置"));
    button.props.onClick?.({} as never);
    const page = find(session.render(), HabitAISettingsView);
    page.props.onBack();
    expect(() => find(session.render(), HabitAISettingsView)).toThrow();
    session.dispose();
  });

  it("回读真实设置，保留总关的保存值，并串行提交互不覆盖的子项", async () => {
    const pendingToday = deferred<Response>();
    const requests: Array<{ method: string; body: unknown }> = [];
    let server = { ...saved };
    vi.stubGlobal("fetch", vi.fn(async (url: string, request: RequestInit) => {
      expect(url).toBe("/api/habits/ai-settings");
      if (request.method === "GET") return response(server);
      const body = JSON.parse(String(request.body));
      requests.push({ method: String(request.method), body });
      server = { ...server, ...body };
      return "inject_today" in body ? pendingToday.promise : response(server);
    }));
    const session = hookSession(() => HabitAISettingsView({ onBack: vi.fn(), settings: useHabitAISettings(true) }));
    expect(() => sw(session.render(), "enabled")).toThrow();
    session.commit();
    await vi.waitFor(() => expect(sw(session.render(), "enabled").checked).toBe(false));
    expect(sw(session.render(), "query_records")).toMatchObject({ checked: true, disabled: true });
    expect(sw(session.render(), "write_records")).toMatchObject({ checked: false, disabled: true });
    sw(session.render(), "enabled").onCheckedChange(true);
    await vi.waitFor(() => expect(sw(session.render(), "enabled").checked).toBe(true));
    sw(session.render(), "inject_today").onCheckedChange(false);
    expect(sw(session.render(), "query_records").disabled).toBeFalsy();
    sw(session.render(), "query_records").onCheckedChange(false);
    await vi.waitFor(() => expect(requests).toEqual([
      { method: "PATCH", body: { enabled: true } },
      { method: "PATCH", body: { inject_today: false } },
    ]));
    expect(sw(session.render(), "inject_today")).toMatchObject({ checked: true, busy: true });
    expect(sw(session.render(), "enabled").disabled).toBe(true);
    pendingToday.resolve(response(server));
    await vi.waitFor(() => expect(sw(session.render(), "query_records").checked).toBe(false));
    expect(requests[requests.length - 1]).toEqual({ method: "PATCH", body: { query_records: false } });
    expect(sw(session.render(), "inject_today").checked).toBe(false);
    sw(session.render(), "enabled").onCheckedChange(false);
    await vi.waitFor(() => expect(sw(session.render(), "enabled").checked).toBe(false));
    expect(sw(session.render(), "query_records")).toMatchObject({ checked: false, disabled: true });
    session.dispose();
  });

  it("offers reread after a GET error and checks the saved value after an uncertain PATCH", async () => {
    let reads = 0;
    let server = { ...saved, enabled: true };
    const fetch = vi.fn(async (_url: string, request: RequestInit) => {
      if (request.method === "PATCH") {
        server = { ...server, ...JSON.parse(String(request.body)) };
        throw new Error("connection lost after commit");
      }
      if (++reads === 1) return new Response(null, { status: 503 });
      return response(server);
    });
    vi.stubGlobal("fetch", fetch);
    const session = hookSession(() => HabitAISettingsView({ onBack: vi.fn(), settings: useHabitAISettings(true) }));
    session.render();
    session.commit();
    await vi.waitFor(() => expect(find(session.render(), Button).props.children).toBe("重新读取设置"));
    expect(() => sw(session.render(), "enabled")).toThrow();
    find(session.render(), Button).props.onClick?.({} as never);
    session.render();
    session.commit();
    await vi.waitFor(() => expect(sw(session.render(), "write_records").checked).toBe(false));
    sw(session.render(), "write_records").onCheckedChange(true);
    await vi.waitFor(() => expect(sw(session.render(), "write_records").checked).toBe(true));
    expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ type: "info", text: "未收到保存确认，已重新读取设置。" }));
    expect(JSON.stringify(session.render())).not.toContain("未收到保存确认，已重新读取设置");
    expect(fetch.mock.calls.map(([, request]) => request.method)).toEqual(["GET", "GET", "PATCH", "GET"]);
    session.dispose();
  });

  it("keeps the last confirmed values when the server rejects a PATCH", async () => {
    const fetch = vi.fn(async (_url: string, request: RequestInit) => request.method === "PATCH"
      ? new Response(null, { status: 422 }) : response({ ...saved, enabled: true }));
    vi.stubGlobal("fetch", fetch);
    const session = hookSession(() => HabitAISettingsView({ onBack: vi.fn(), settings: useHabitAISettings(true) }));
    session.render();
    session.commit();
    await vi.waitFor(() => expect(sw(session.render(), "inject_today").checked).toBe(true));
    sw(session.render(), "inject_today").onCheckedChange(false);
    await vi.waitFor(() => expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ type: "error", text: "保存失败，请稍后重试。" })));
    expect(JSON.stringify(session.render())).not.toContain("保存失败，请稍后重试。");
    expect(sw(session.render(), "inject_today")).toMatchObject({ checked: true, busy: false });
    expect(sw(session.render(), "query_records").checked).toBe(true);
    expect(fetch.mock.calls.map(([, request]) => request.method)).toEqual(["GET", "PATCH"]);
    session.dispose();
  });
});
