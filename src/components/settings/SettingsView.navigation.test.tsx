import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsAppearance } from "./SettingsAppearance";
import { SettingsShell, type SettingsPage } from "./SettingsShell";
import { PageHeader, PageHeaderAction } from "@/components/ui/page-header";
import { find, hookSession } from "@/components/chat/test-utils/hook-session";
import { AppearanceWallpaper } from "./AppearanceWallpaper";
import { uploadAppearanceImage, type AppearanceConfig } from "@/domain/appearance/appearance-client";
import { loadAppearance } from "@/domain/appearance/appearance-store";
import { DEFAULT_WALLPAPER_SETTINGS } from "@/lib/wallpaper";

vi.mock("react", async original => {
  const actual = await original<typeof React>();
  return { ...actual, ...Object.fromEntries(["useState", "useRef", "useCallback", "useId", "useEffect", "useLayoutEffect", "useSyncExternalStore"].map(key => [key, vi.fn(actual[key as keyof typeof actual] as never)])) };
});
vi.mock("@/domain/appearance/appearance-client", async original => ({
  ...await original<typeof import("@/domain/appearance/appearance-client")>(),
  uploadAppearanceImage: vi.fn(),
}));
const toastShow = vi.fn();
vi.mock("@/components/ui/toast", () => ({
  ToastProvider: ({ children }: { children: React.ReactNode }) => children,
  useToast: () => ({ show: toastShow, clear: vi.fn(), dismiss: vi.fn() }),
}));
afterEach(() => { toastShow.mockReset(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("Settings version switch", () => {
  it("labels the legacy link with the configured AI name", async () => {
    const fetch = vi.fn(async () => Response.json({ ai_name: " 合成助手 ", user_name: "合成用户" }));
    vi.stubGlobal("fetch", fetch);
    const hooks = hookSession(() => SettingsShell({ pages: [] }));
    try {
      hooks.render();
      hooks.commit();
      await vi.waitFor(() => {
        const link = find(hooks.render(), "a", props => props.target === "_top");
        expect(React.Children.toArray(link.props.children)[0]).toBe("返回旧版合成助手");
        expect(link.props.href).toBe("/legacy");
      });
      expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/api\/worldbook$/), expect.objectContaining({ method: "GET" }));
    } finally {
      hooks.dispose();
    }
  });

  it("restores Web and task bindings on browser Back/Forward without a service group entry", () => {
    vi.stubGlobal("requestAnimationFrame", (callback: () => void) => { callback(); return 1; });
    const host = new EventTarget();
    const entries: { penumbraSettingsPath: string[]; penumbraSettingsDepth: number }[] = [{ penumbraSettingsPath: [], penumbraSettingsDepth: 0 }];
    let index = 0;
    const history = {
      get state() { return entries[index]; },
      pushState(state: (typeof entries)[number]) { entries.splice(index + 1); entries.push(state); index++; },
      back() { index--; host.dispatchEvent(new Event("popstate")); },
    };
    vi.stubGlobal("window", Object.assign(host, { history, location: { pathname: "/app/settings", href: "https://test.invalid/app/settings" } }));
    const remove = vi.spyOn(host, "removeEventListener");
    let context!: import("./SettingsShell").SettingsPageContext;
    const pages: SettingsPage[] = [
      { id: "web", title: "Web 服务", description: "", icon: () => null, group: "服务集成", render: value => { if (value.active) context = value; return null; } },
      { id: "features", title: "模型与任务分配", description: "", icon: () => null, render: value => { if (value.active) context = value; return null; } },
    ];
    const hooks = hookSession(() => SettingsShell({ pages }));
    find(hooks.render(), "button", props => props.children !== undefined && props["aria-current"] === undefined).props.onClick!({} as never);
    hooks.render(); hooks.commit(); context.navigate("features"); hooks.render(); hooks.commit();
    expect(entries.map(entry => entry.penumbraSettingsPath)).toEqual([[], ["web"], ["web", "features"]]);
    expect(context.previousPageId).toBe("web");
    history.back();
    expect(find(hooks.render(), "h2").props.children).toBe("Web 服务"); hooks.commit();
    history.back();
    expect(find(hooks.render(), "h2").props.children).toBe("设置分类"); hooks.commit();
    index++; host.dispatchEvent(new Event("popstate"));
    expect(find(hooks.render(), "h2").props.children).toBe("Web 服务"); hooks.commit();
    index++; host.dispatchEvent(new Event("popstate"));
    expect(find(hooks.render(), "h2").props.children).toBe("模型与任务分配");
    expect(context.previousPageId).toBe("web");
    hooks.dispose(); expect(remove).toHaveBeenCalledWith("popstate", expect.any(Function));
  });
  it("uses a native link to the legacy home under a base path", () => {
    const hooks = hookSession(() => SettingsShell({ pages: [] }));
    const link = find(hooks.render(), "a", props => props.href === "/legacy");
    expect(link.props.target).toBe("_top");
    expect(link.props.onClick).toBeUndefined();
    hooks.dispose();
  });

  it("returns from task bindings to Web and Settings before closing, resets when reopened", () => {
    vi.stubGlobal("requestAnimationFrame", (callback: () => void) => { callback(); return 1; });
    const close = vi.fn();
    let context!: import("./SettingsShell").SettingsPageContext;
    const pages: SettingsPage[] = [
      { id: "web", title: "Web 服务", description: "", icon: () => null, group: "服务集成", render: value => { if (value.active) context = value; return null; } },
      { id: "features", title: "模型与任务分配", description: "", icon: () => null, render: () => null },
    ];
    const hooks = hookSession(() => SettingsShell({ pages, onClose: close }));
    find(hooks.render(), "button", props => props.children !== undefined && props["aria-current"] === undefined).props.onClick!({} as never);
    hooks.render(); context.navigate("features");
    find(hooks.render(), "button", props => props["aria-label"] === "返回上级设置").props.onClick!({} as never);
    expect(find(hooks.render(), "h2").props.children).toBe("Web 服务");
    find(hooks.render(), "button", props => props["aria-label"] === "返回设置分类").props.onClick!({} as never);
    expect(close).not.toHaveBeenCalled();
    const tree = hooks.render();
    expect(find(tree, "h2").props.children).toBe("设置分类");
    const header = find(tree, PageHeader);
    const action = header.props.actions as React.ReactElement<React.ComponentProps<typeof PageHeaderAction>>;
    action.props.onClick!({} as never); expect(close).toHaveBeenCalledOnce();
    hooks.dispose();
    const reopened = hookSession(() => SettingsShell({ pages, onClose: close }));
    expect(() => find(reopened.render(), "button", props => props["aria-label"] === "返回设置分类")).toThrow();
    reopened.dispose();
  });

  it("defaults to selecting the first category on desktop viewports without breaking mobile drill-down", () => {
    vi.stubGlobal("requestAnimationFrame", (callback: () => void) => { callback(); return 1; });
    const host = new EventTarget();
    const entries: { penumbraSettingsPath: string[]; penumbraSettingsDepth: number }[] = [{ penumbraSettingsPath: [], penumbraSettingsDepth: 0 }];
    let index = 0;
    const history = {
      get state() { return entries[index]; },
      pushState(state: (typeof entries)[number]) { entries.splice(index + 1); entries.push(state); index++; },
      back() { index--; host.dispatchEvent(new Event("popstate")); },
    };
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    const media = {
      matches: true,
      media: "(min-width: 768px)",
      addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => { listeners.add(listener); },
      removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => { listeners.delete(listener); },
    };
    vi.stubGlobal("window", Object.assign(host, {
      history,
      location: { pathname: "/app/settings", href: "https://test.invalid/app/settings" },
      matchMedia: vi.fn(() => media),
    }));
    const activeIds: string[] = [];
    let webContext!: import("./SettingsShell").SettingsPageContext;
    const pages: SettingsPage[] = [
      { id: "appearance", title: "外观", description: "主题、头像与桌面壁纸", icon: () => null, render: value => { if (value.active) activeIds.push("appearance"); return null; } },
      { id: "web", title: "Web 服务", description: "联网访问", icon: () => null, render: value => { if (value.active) { activeIds.push("web"); webContext = value; } return null; } },
      { id: "features", title: "模型与任务分配", description: "模型分配", icon: () => null, render: value => { if (value.active) activeIds.push("features"); return null; } },
    ];
    const hooks = hookSession(() => SettingsShell({ pages }));
    try {
      const initial = hooks.render();
      hooks.commit();
      expect(find(initial, "h2").props.children).toBe("外观");
      expect(find(initial, "button", props => props["aria-current"] === "page")).toBeDefined();
      expect(activeIds).toEqual(["appearance"]);
      expect(() => find(initial, "button", props => props["aria-label"] === "返回设置分类")).toThrow();

      // Clicking the already-default first category does not push a redundant history entry.
      find(initial, "button", props => props["aria-current"] === "page").props.onClick!({} as never);
      expect(entries.map(entry => entry.penumbraSettingsPath)).toEqual([[]]);

      // Clicking another category selects it, hides the single-level back button on desktop, and Browser Back returns to the default first category.
      const webButton = find(initial, "button", props => props["aria-current"] === undefined && props.type === "button" && typeof props.className === "string" && props.className.includes("rounded-2xl"));
      webButton.props.onClick!({} as never);
      const webTree = hooks.render();
      hooks.commit();
      expect(find(webTree, "h2").props.children).toBe("Web 服务");
      expect(find(webTree, "button", props => props["aria-label"] === "返回设置分类").props.className).toContain("md:hidden");

      // Nested drill-down keeps the back button visible on desktop.
      webContext.navigate("features");
      const nestedTree = hooks.render();
      hooks.commit();
      expect(find(nestedTree, "h2").props.children).toBe("模型与任务分配");
      expect(find(nestedTree, "button", props => props["aria-label"] === "返回上级设置").props.className).not.toContain("md:hidden");

      history.back();
      expect(find(hooks.render(), "h2").props.children).toBe("Web 服务");
      hooks.commit();
      history.back();
      expect(find(hooks.render(), "h2").props.children).toBe("外观");
      hooks.commit();

      // Shrinking to mobile restores the category-list root when path is empty.
      media.matches = false;
      listeners.forEach(listener => listener({ matches: false } as MediaQueryListEvent));
      expect(find(hooks.render(), "h2").props.children).toBe("设置分类");
    } finally {
      hooks.dispose();
    }
  });

  it("protects an in-flight wallpaper save, then removes the leave guard", async () => {
    const host = new EventTarget();
    vi.stubGlobal("window", host);
    const config: AppearanceConfig = {
      themeMode: "system", themeColor: null, aiColor: null,
      wallpaper: { ...DEFAULT_WALLPAPER_SETTINGS, image: null },
      avatars: { user: null, assistant: null }, stickerImage: null, stickers: [],
    };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(config)));
    await loadAppearance();
    let finish!: (config: AppearanceConfig) => void;
    vi.mocked(uploadAppearanceImage).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const hooks = hookSession(() => SettingsAppearance());
    const wallpaper = find(hooks.render(), AppearanceWallpaper);
    hooks.commit();
    const idle = new Event("beforeunload", { cancelable: true }); host.dispatchEvent(idle);
    expect(idle.defaultPrevented).toBe(false);
    const saving = wallpaper.props.onUpload(new File(["image"], "wallpaper.png", { type: "image/png" }));
    hooks.render(); hooks.commit();
    const busy = new Event("beforeunload", { cancelable: true }); host.dispatchEvent(busy);
    expect(busy.defaultPrevented).toBe(true);
    await Promise.resolve();
    finish(config); await saving;
    hooks.render(); hooks.commit();
    const saved = new Event("beforeunload", { cancelable: true }); host.dispatchEvent(saved);
    expect(saved.defaultPrevented).toBe(false);
    hooks.dispose();
  });

  it("reports transient wallpaper upload failure via Toast instead of a top-of-page inline alert", async () => {
    const config: AppearanceConfig = {
      themeMode: "system", themeColor: null, aiColor: null,
      wallpaper: { ...DEFAULT_WALLPAPER_SETTINGS, image: null },
      avatars: { user: null, assistant: null }, stickerImage: null, stickers: [],
    };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(config)));
    await loadAppearance();
    vi.mocked(uploadAppearanceImage).mockRejectedValueOnce("network");
    const hooks = hookSession(() => SettingsAppearance());
    const wallpaper = find(hooks.render(), AppearanceWallpaper);
    hooks.commit();
    const ok = await wallpaper.props.onUpload(new File(["image"], "wallpaper.png", { type: "image/png" }));
    expect(ok).toBe(false);
    expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({
      type: "error",
      text: "保存图片失败，请稍后重试",
    }));
    hooks.dispose();
  });
});
