import { describe, expect, it, vi } from "vitest";
import { desktopRealtimeFactory } from "@/application/realtime/desktop-realtime";
import { openWebSocketConnection } from "@/lib/websocket";

const endpoint = "wss://test.example:8443/ws";

function fixture() {
  type Packet = Awaited<ReturnType<NonNullable<
    NonNullable<Parameters<typeof desktopRealtimeFactory>[1]>["__PENUMBRA_DESKTOP_REALTIME__"]
  >["next"]>>;
  const pending: ((packet: Packet) => void)[] = [];
  const bridge = {
    version: 1 as const,
    subscribe: vi.fn(async () => ({ ticket: 7, initial: { kind: "open" as const } })),
    next: vi.fn(() => new Promise<Packet>((resolve) => pending.push(resolve))),
    unsubscribe: vi.fn(async () => {}),
  };
  const page = { location: new URL("https://test.example:8443/penumbra/") as unknown as Location,
    __PENUMBRA_DESKTOP_REALTIME__: bridge };
  return { bridge, page, emit: (packet: Packet) => pending.shift()!(packet) };
}

describe("desktop realtime transport", () => {
  it("leaves unbridged pages and nonmatching endpoints on the browser transport", () => {
    const { page } = fixture();
    expect(desktopRealtimeFactory(endpoint, { location: page.location })).toBeUndefined();
    expect(desktopRealtimeFactory("wss://test.example/ws", page)).toBeUndefined();
    expect(desktopRealtimeFactory(endpoint + "?other=1", page)).toBeUndefined();
  });

  it("passes the original event into the existing transport and surfaces auth loss", async () => {
    const { page, bridge, emit } = fixture();
    const connection = await openWebSocketConnection(endpoint, {
      createSocket: desktopRealtimeFactory(endpoint, page),
      parseMessage: (text) => JSON.parse(String(text)),
    });
    const live = { type: "fixture", delivery_source: "live", data: { id: "1" } };
    emit({ kind: "event", text: JSON.stringify(live) });
    const events = connection.events[Symbol.asyncIterator]();
    expect(await events.next()).toEqual({ value: live, done: false });
    emit({ kind: "closed", code: 1008 });
    expect(await connection.closed).toMatchObject({ code: 1008, initiatedLocally: false });
    expect(bridge.unsubscribe).toHaveBeenCalledExactlyOnceWith(7);
  });

  it("rejects an invalid lease without opening a browser socket", async () => {
    const { page, bridge } = fixture();
    bridge.subscribe.mockRejectedValueOnce(new Error("denied"));
    await expect(openWebSocketConnection(endpoint, {
      createSocket: desktopRealtimeFactory(endpoint, page),
      parseMessage: String,
    })).rejects.toMatchObject({ closeCode: 1012 });
    expect(bridge.next).not.toHaveBeenCalled();
  });
});
