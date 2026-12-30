import { afterEach, describe, expect, it, vi } from "vitest";
import { readProxyServiceStatus } from "./proxy-service-client";

afterEach(() => vi.unstubAllGlobals());

describe("Proxy service Settings link", () => {
  it("reads the same-origin summary and projects an external HTTPS link", async () => {
    const fetch = vi.fn(async () => Response.json({
      state: "warning", console_url: "https://proxy.fixture.invalid/", arbitrary: "private",
    }));
    vi.stubGlobal("fetch", fetch);
    expect(await readProxyServiceStatus(new AbortController().signal)).toEqual({
      state: "warning", url: "https://proxy.fixture.invalid/",
    });
    expect(fetch).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/\/api\/proxy-service\/status$/),
      expect.objectContaining({method: "GET", credentials: "include", cache: "no-store"}));
  });

  it.each([null, "javascript:void(0)", "https://me@host.invalid/"])("keeps an unavailable status unknown", async url => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({state: "unavailable", console_url: url})));
    expect(await readProxyServiceStatus(new AbortController().signal)).toEqual({state: "unknown", url: null});
  });
});
