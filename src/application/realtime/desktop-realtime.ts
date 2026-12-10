import type { WebSocketReceiver } from "@/lib/websocket/websocket-types";

type Packet =
  | { kind: "open" }
  | { kind: "event"; text: string }
  | { kind: "closed"; code: number };

export type DesktopMessageTarget = { readonly conversationId: string; readonly messageId: string };
export type FloatingChatMode = "compact" | "full";

export type DesktopFloatingWindowBridge = {
  readonly version?: 1;
  readonly nativeVibrancy?: boolean;
  getInitialState?(): { readonly mode?: FloatingChatMode; readonly topmost?: boolean };
  takeWakeFocus?(): boolean;
  setMode?(mode: FloatingChatMode): Promise<void>;
  setTopmost?(enabled: boolean): Promise<void>;
  hide?(): Promise<void>;
  startDragging?(): Promise<void>;
  openMain?(target?: { readonly conversationId?: string }): Promise<void>;
};

type DesktopBridge = {
  version: 1;
  subscribe(): Promise<{ ticket: number; initial: Packet | null }>;
  next(ticket: number): Promise<Packet>;
  unsubscribe(ticket: number): Promise<void>;
  reading?(conversationId: string | null): Promise<void>;
  hasNotification?(): boolean;
  takeNotification?(): DesktopMessageTarget | undefined;
  logout?(): Promise<void>;
  floatingWindow?: DesktopFloatingWindowBridge;
};

type DesktopWindow = Pick<Window, "location"> & {
  __PENUMBRA_DESKTOP_REALTIME__?: DesktopBridge;
  __PENUMBRA_DESKTOP_FLOATING__?: DesktopFloatingWindowBridge;
};

export function getDesktopRealtimeBridge(page: DesktopWindow | undefined = globalThis.window) {
  const bridge = page?.__PENUMBRA_DESKTOP_REALTIME__;
  return bridge?.version === 1 && page?.location.protocol === "https:" ? bridge : undefined;
}

export function getDesktopFloatingBridge(page: DesktopWindow | undefined = globalThis.window) {
  const standalone = page?.__PENUMBRA_DESKTOP_FLOATING__;
  if (standalone?.version === 1 && page?.location.protocol === "https:") {
    return standalone;
  }
  return getDesktopRealtimeBridge(page)?.floatingWindow;
}

export function desktopRealtimeFactory(url: string, page: DesktopWindow | undefined = globalThis.window) {
  const bridge = getDesktopRealtimeBridge(page);
  if (!bridge || url !== `wss://${page?.location.host}/ws`) {
    return undefined;
  }
  return (): WebSocketReceiver => new DesktopRealtimeReceiver(bridge);
}

class DesktopRealtimeReceiver extends EventTarget {
  private ticket: number | undefined;
  private closed = false;

  constructor(private readonly bridge: DesktopBridge) {
    super();
    void this.receive();
  }

  close(code = 1000) {
    if (this.closed) return;
    this.closed = true;
    if (this.ticket !== undefined) this.release(this.ticket);
    this.dispatchEvent(Object.assign(new Event("close"), {
      code, reason: "", wasClean: code === 1000,
    }));
  }

  private release(ticket: number) {
    void this.bridge.unsubscribe(ticket).catch(() => {});
  }

  private async receive() {
    try {
      const { ticket, initial } = await this.bridge.subscribe();
      if (this.closed) {
        this.release(ticket);
        return;
      }
      this.ticket = ticket;
      if (initial) this.deliver(initial);
      while (!this.closed) {
        const packet = await this.bridge.next(ticket);
        if (!this.closed) this.deliver(packet);
      }
    } catch {
      // A desktop lease that has ended must never start a second browser socket.
      this.close(1012);
    }
  }

  private deliver(packet: Packet) {
    switch (packet.kind) {
      case "open":
        this.dispatchEvent(new Event("open"));
        break;
      case "event":
        this.dispatchEvent(new MessageEvent("message", { data: packet.text }));
        break;
      case "closed":
        this.close(packet.code);
        break;
    }
  }
}
