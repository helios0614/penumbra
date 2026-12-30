import { afterEach, describe, expect, it, vi } from "vitest";
import { readProxyConsoleMessage, readProxyServiceStatus } from "./proxy-service-client";

afterEach(() => vi.unstubAllGlobals());

describe("Proxy service Settings link", () => {
  it("reads the same-origin summary and projects an external HTTPS link", async () => {
    const fetch = vi.fn(async () => Response.json({
      state: "warning", console_url: "https://proxy.fixture.invalid/",
      observed_at: "2026-12-30T03:14:41+00:00", arbitrary: "private",
    }));
    vi.stubGlobal("fetch", fetch);
    expect(await readProxyServiceStatus(new AbortController().signal)).toEqual({
      state: "warning", url: "https://proxy.fixture.invalid/", observedAt: "2026-12-30T03:14:41+00:00",
    });
    expect(fetch).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/\/api\/proxy-service\/status$/),
      expect.objectContaining({method: "GET", credentials: "include", cache: "no-store"}));
  });

  it.each([null, "javascript:void(0)", "https://me@host.invalid/"])("keeps an unavailable status unknown", async url => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({state: "unavailable", console_url: url})));
    expect(await readProxyServiceStatus(new AbortController().signal)).toEqual({state: "unknown", url: null, observedAt: null});
  });

  it.each([{state: "healthy", observed_at: "bad"}, {state: "unknown", observed_at: "2026-12-30T03:14:41Z"}])(
    "omits a timestamp that does not describe a usable snapshot", async raw => {
      vi.stubGlobal("fetch", vi.fn(async () => Response.json(raw)));
      expect((await readProxyServiceStatus(new AbortController().signal)).observedAt).toBeNull();
    },
  );
});

describe("Embedded console session messages", () => {
  it("accepts only the console origin and current iframe", () => {
    const source = {} as Window;
    const origin = "https://proxy.fixture.invalid";
    const ready = {source, origin, data: {type: "proxy-console", state: "ready"}};
    expect(readProxyConsoleMessage(ready, source, origin)).toBe("ready");
    expect(readProxyConsoleMessage({...ready, data: {...ready.data, state: "access-required"}}, source, origin))
      .toBe("access-required");
    expect(readProxyConsoleMessage({...ready, origin: "https://login.cloudflareaccess.com"}, source, origin)).toBeNull();
    expect(readProxyConsoleMessage({...ready, source: {} as Window}, source, origin)).toBeNull();
    expect(readProxyConsoleMessage({...ready, data: {type: "other", state: "ready"}}, source, origin)).toBeNull();
    expect(readProxyConsoleMessage({...ready, data: {type: "proxy-console", state: "unexpected"}}, source, origin)).toBeNull();
  });
});
