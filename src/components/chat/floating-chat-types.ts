import type { FloatingChatMode } from "@/application/realtime/desktop-realtime";

export type { FloatingChatMode };

export interface FloatingChatChromeProps {
  readonly mode: FloatingChatMode;
  readonly topmost: boolean;
  readonly focusToken?: number;
  readonly onToggleMode: () => void;
  readonly onToggleTopmost: () => void;
  readonly onHide: () => void;
  readonly onOpenMain: (conversationId?: string) => void;
  readonly onStartDragging?: () => void;
}
