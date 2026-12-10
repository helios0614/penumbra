import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppearanceConfig } from "./appearance-client";

const readAppearanceMock = vi.fn<() => Promise<AppearanceConfig>>();

vi.mock("./appearance-client", () => ({
  readAppearance: () => readAppearanceMock(),
  appearanceImageUrl: () => null,
}));

function config(overrides: Partial<AppearanceConfig> = {}): AppearanceConfig {
  return {
    themeMode: "light",
    themeColor: "#F4845F",
    aiColor: "#7BA7BC",
    wallpaper: { mode: "ambient", fit: "cover", position: "center", shade: "balanced", textTone: "auto", image: null },
    avatars: { user: null, assistant: null },
    stickerImage: null,
    stickers: [],
    ...overrides,
  };
}

describe("appearance-store cross-window sync", () => {
  const listeners = new Map<string, Set<(event: StorageEvent) => void>>();
  const storage = new Map<string, string>();
  const styleProperties = new Map<string, string>();
  const classes = new Set<string>();

  beforeEach(() => {
    vi.resetModules();
    readAppearanceMock.mockReset();
    listeners.clear();
    storage.clear();
    styleProperties.clear();
    classes.clear();

    vi.stubGlobal("window", {
      location: { origin: "https://penumbra.example" },
      matchMedia: () => ({ matches: false, addEventListener: vi.fn() }),
      addEventListener: (type: string, fn: (event: StorageEvent) => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      },
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => { storage.set(key, value); },
      },
    });
    vi.stubGlobal("document", {
      documentElement: {
        classList: {
          toggle: (name: string, force?: boolean) => {
            if (force) classes.add(name);
            else classes.delete(name);
          },
        },
        style: {
          colorScheme: "light",
          setProperty: (name: string, value: string) => { styleProperties.set(name, value); },
          removeProperty: (name: string) => { styleProperties.delete(name); },
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("notifies sibling windows via storage revision on save and re-reads authoritative server config on storage event", async () => {
    readAppearanceMock.mockResolvedValueOnce(config({ themeMode: "light", themeColor: "#F4845F" }));
    const store = await import("./appearance-store");
    store.startAppearance();
    await vi.waitFor(() => {
      expect(readAppearanceMock).toHaveBeenCalledTimes(1);
    });

    await store.saveAppearance(async () => config({ themeMode: "dark", themeColor: "#4A8F6B", aiColor: "#5F9E91" }));
    expect(storage.has(store.APPEARANCE_SYNC_KEY)).toBe(true);
    expect(classes.has("dark")).toBe(true);
    expect(styleProperties.get("--color-theme")).toBe("#4A8F6B");
    expect(styleProperties.get("--ai-theme-color")).toBe("#5F9E91");

    readAppearanceMock.mockResolvedValueOnce(config({ themeMode: "light", themeColor: "#8B6BC4", aiColor: "#527FA8" }));
    for (const listener of listeners.get("storage") ?? []) {
      listener({ key: store.APPEARANCE_SYNC_KEY } as StorageEvent);
    }

    await vi.waitFor(() => {
      expect(readAppearanceMock).toHaveBeenCalledTimes(2);
      expect(classes.has("dark")).toBe(false);
      expect(styleProperties.get("--color-theme")).toBe("#8B6BC4");
      expect(styleProperties.get("--ai-theme-color")).toBe("#527FA8");
    });
  });

  it("retains ready appearance when a background cross-window refresh fails", async () => {
    readAppearanceMock.mockResolvedValueOnce(config({ themeMode: "dark", themeColor: "#D4924A" }));
    const store = await import("./appearance-store");
    store.startAppearance();
    await vi.waitFor(() => expect(classes.has("dark")).toBe(true));

    readAppearanceMock.mockRejectedValueOnce(new Error("offline"));
    await store.refreshAppearance();

    expect(classes.has("dark")).toBe(true);
    expect(styleProperties.get("--color-theme")).toBe("#D4924A");
  });
});
