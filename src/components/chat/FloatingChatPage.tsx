import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";

import {
  getDesktopFloatingBridge,
  getDesktopRealtimeBridge,
  type FloatingChatMode,
} from "@/application/realtime/desktop-realtime";
import { ToastProvider, useToast } from "@/components/ui/toast";
import { getDesktopAppPath } from "@/lib/app-paths";
import type { FloatingChatChromeProps } from "./floating-chat-types";
import "./floating-chat.css";

const ChatView = lazy(() =>
  import("./ChatView").then((module) => ({ default: module.ChatView })),
);

function resolveInitialMode(): FloatingChatMode {
  const bridged = getDesktopFloatingBridge()?.getInitialState?.().mode;
  if (bridged === "compact" || bridged === "full") return bridged;
  if (typeof window !== "undefined") {
    const param = new URLSearchParams(window.location.search).get("mode");
    if (param === "full" || param === "compact") return param;
  }
  return "compact";
}

function resolveInitialTopmost(): boolean {
  const bridged = getDesktopFloatingBridge()?.getInitialState?.().topmost;
  return typeof bridged === "boolean" ? bridged : true;
}

function FloatingChatPageContent({
  viewportRef,
}: {
  readonly viewportRef: React.RefObject<HTMLDivElement | null>;
}) {
  const toast = useToast("floating-chat");
  const [mode, setMode] = useState<FloatingChatMode>(resolveInitialMode);
  const [topmost, setTopmost] = useState<boolean>(resolveInitialTopmost);
  const [focusToken, setFocusToken] = useState(0);

  useEffect(() => {
    const consumeWakeFocus = () => {
      const shouldFocus = getDesktopFloatingBridge()?.takeWakeFocus?.() === true;
      if (shouldFocus && !getDesktopRealtimeBridge()?.hasNotification?.()) {
        setFocusToken((token) => token + 1);
      }
    };
    const handleWakeFocus = () => {
      getDesktopFloatingBridge()?.takeWakeFocus?.();
      if (getDesktopRealtimeBridge()?.hasNotification?.()) return;
      setFocusToken((token) => token + 1);
    };
    const handleCancelFocus = () => setFocusToken(0);
    consumeWakeFocus();
    window.addEventListener("penumbra-floating-focus", handleWakeFocus);
    window.addEventListener("penumbra-floating-cancel-focus", handleCancelFocus);
    window.addEventListener("penumbra-desktop-notification", handleCancelFocus);
    return () => {
      window.removeEventListener("penumbra-floating-focus", handleWakeFocus);
      window.removeEventListener("penumbra-floating-cancel-focus", handleCancelFocus);
      window.removeEventListener("penumbra-desktop-notification", handleCancelFocus);
    };
  }, []);

  const onToggleMode = useCallback(() => {
    setMode((current) => {
      const next: FloatingChatMode = current === "compact" ? "full" : "compact";
      const bridge = getDesktopFloatingBridge();
      if (bridge?.setMode) {
        void bridge.setMode(next).catch(() => {
          setMode(current);
          toast.show({ type: "error", text: "切换悬浮窗模式失败，请重试。" });
        });
      }
      return next;
    });
  }, [toast]);

  const onToggleTopmost = useCallback(() => {
    setTopmost((current) => {
      const next = !current;
      const bridge = getDesktopFloatingBridge();
      if (bridge?.setTopmost) {
        void bridge.setTopmost(next).catch(() => {
          setTopmost(current);
          toast.show({ type: "error", text: "更新窗口置顶状态失败，请重试。" });
        });
      }
      return next;
    });
  }, [toast]);

  const onHide = useCallback(() => {
    const bridge = getDesktopFloatingBridge();
    if (bridge?.hide) {
      void bridge.hide().catch(() => {
        toast.show({ type: "error", text: "暂时无法隐藏悬浮窗。" });
      });
      return;
    }
    toast.show({ type: "info", text: "浏览器预览模式无法隐藏原生窗口。" });
  }, [toast]);

  const onOpenMain = useCallback((conversationId?: string) => {
    const bridge = getDesktopFloatingBridge();
    if (bridge?.openMain) {
      void bridge.openMain(conversationId ? { conversationId } : undefined).catch(() => {
        toast.show({ type: "error", text: "无法唤起主窗口，请重试。" });
      });
      return;
    }
    window.open(getDesktopAppPath("chat"), "_blank", "noopener,noreferrer");
  }, [toast]);

  const onStartDragging = useCallback(() => {
    const bridge = getDesktopFloatingBridge();
    if (bridge?.startDragging) void bridge.startDragging().catch(() => {});
  }, []);

  const floating = useMemo<FloatingChatChromeProps>(() => ({
    mode,
    topmost,
    focusToken,
    onToggleMode,
    onToggleTopmost,
    onHide,
    onOpenMain,
    onStartDragging,
  }), [mode, topmost, focusToken, onToggleMode, onToggleTopmost, onHide, onOpenMain, onStartDragging]);

  const nativeVibrancy = getDesktopFloatingBridge()?.nativeVibrancy === true;

  return (
    <div
      ref={viewportRef}
      data-floating-chat=""
      data-floating-mode={mode}
      data-native-vibrancy={nativeVibrancy ? "true" : undefined}
      className="floating-chat-root"
    >
      <Suspense
        fallback={
          <div className="grid min-h-0 flex-1 place-items-center text-primary">
            <LoaderCircle className="size-6 animate-spin motion-reduce:animate-none" aria-label="正在打开悬浮对话" />
          </div>
        }
      >
        <ChatView floating={floating} />
      </Suspense>
    </div>
  );
}

export function FloatingChatPage() {
  const viewportRef = useRef<HTMLDivElement>(null);
  return (
    <ToastProvider viewportRef={viewportRef} mobileClearance={12}>
      <FloatingChatPageContent viewportRef={viewportRef} />
    </ToastProvider>
  );
}

export default FloatingChatPage;
