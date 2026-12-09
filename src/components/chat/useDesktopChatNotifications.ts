import { useEffect, useRef, useState } from "react";
import {
  getDesktopRealtimeBridge,
  type DesktopMessageTarget,
} from "@/application/realtime/desktop-realtime";
import type { UseChatWorkspaceResult } from "@/components/chat-workspace/useChatWorkspace";

export async function openNotificationMessage(
  target: DesktopMessageTarget,
  selectConversation: UseChatWorkspaceResult["selectConversation"],
  navigateHistory: UseChatWorkspaceResult["navigateHistory"],
  isCurrent: () => boolean,
) {
  await selectConversation(target.conversationId);
  if (!isCurrent()) return false;
  await navigateHistory(target.conversationId, target.messageId);
  return isCurrent();
}

export function useDesktopChatNotifications(workspace: UseChatWorkspaceResult) {
  const { getState, navigateHistory, refreshConversationList, selectConversation, state } = workspace;
  const [jump, setJump] = useState<{ target: DesktopMessageTarget; revision: number }>();
  const [unavailable, setUnavailable] = useState(false);
  const sequence = useRef(0);
  const ready = state.status === "ready";
  const selected = ready && state.pendingConversationId === null ? state.workspace.selectedConversationId : null;

  useEffect(() => {
    const bridge = getDesktopRealtimeBridge();
    if (!bridge?.reading) return;
    void bridge.reading(selected).catch(() => {});
    return () => { void bridge.reading?.(null).catch(() => {}); };
  }, [selected]);

  useEffect(() => {
    const bridge = getDesktopRealtimeBridge();
    if (!ready || !bridge?.takeNotification) return;
    let disposed = false;
    const open = async () => {
      const target = bridge.takeNotification?.();
      if (!target) return;
      const revision = ++sequence.current;
      const current = () => !disposed && sequence.current === revision;
      setUnavailable(false);
      try {
        const snapshot = getState();
        if (snapshot.status === "ready" && !snapshot.workspace.conversations.some(item => item.id === target.conversationId)) {
          await refreshConversationList();
        }
        if (!current()) return;
        if (await openNotificationMessage(target, selectConversation, navigateHistory, current)) {
          setJump({ target, revision });
        }
      } catch {
        if (current()) setUnavailable(true);
      }
    };
    const handle = () => { void open(); };
    window.addEventListener("penumbra-desktop-notification", handle);
    handle();
    return () => {
      disposed = true;
      window.removeEventListener("penumbra-desktop-notification", handle);
    };
  }, [getState, navigateHistory, ready, refreshConversationList, selectConversation]);

  return { jump, unavailable };
}
