import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { getDesktopFloatingBridge } from "@/application/realtime/desktop-realtime";
import type { ChatSetupViewModel } from "@/application/chat-setup";
import type { ChatWorkspaceControllerState } from "@/components/chat-workspace";
import { ChatWorkspaceView } from "@/components/chat/ChatView";
import type { FloatingChatChromeProps } from "@/components/chat/floating-chat-types";
import type { ConversationSummary } from "@/domain/conversation";
import type { Message } from "@/domain/message";
import { isFloatingChatRoute } from "@/lib/app-paths";

const sampleConv: ConversationSummary = {
  id: "conv_1",
  title: "晚间随聊",
  modelKey: "claude-sonnet-4",
  createdAt: 100,
  updatedAt: 200,
  messageCount: 2,
};

const sampleSetup: ChatSetupViewModel = {
  conversationId: "conv_1",
  conversationTitle: "晚间随聊",
  modelKey: "claude-sonnet-4",
  modelLabel: "Claude Sonnet 4",
  modelKnown: true,
  models: [{ key: "claude-sonnet-4", label: "Claude Sonnet 4", provider: "Anthropic", selected: true }],
  status: "ready",
  setupActionRequired: false,
  readiness: { kind: "available", value: { ready: true, modelKey: "claude-sonnet-4", reason: "ready", setupActionRequired: false } },
};

const sampleMessages: readonly Message[] = [
  {
    id: "m_wake",
    conversationId: "conv_1",
    rawRole: "system",
    roleKind: "system",
    content: "",
    createdAt: 180,
    simpleThink: null,
    thinking: null,
    isCarryover: false,
    attachments: [],
    mcpToolCalls: [],
    cacheRegion: null,
    voice: null,
    capabilities: {
      conversationId: "conv_1",
      display: {
        kind: "trigger",
        capability: "keepalive_night",
        title: "主动唤醒",
        status: "sent",
        fields: [{ label: "缘由", text: "窗外开始下雨" }],
        notices: [],
        calls: [],
      },
      results: [],
      reaction: null,
      hasHeart: false,
      heartRevision: null,
    },
  },
  {
    id: "m_ai",
    conversationId: "conv_1",
    rawRole: "assistant",
    roleKind: "assistant",
    content: "记得喝点温水。",
    createdAt: 190,
    simpleThink: "轻声提醒一下。",
    thinking: "检测到工作较久，温和提醒休息。",
    isCarryover: false,
    attachments: [],
    mcpToolCalls: [],
    cacheRegion: null,
    voice: null,
  },
];

const readyState: ChatWorkspaceControllerState = {
  status: "ready",
  workspace: {
    conversations: [sampleConv],
    selectedConversationId: "conv_1",
    selectedConversation: sampleConv,
    setup: sampleSetup,
    history: {
      conversationId: "conv_1",
      messages: sampleMessages,
      pageSize: 50,
      oldestCursor: 180,
      olderPageStatus: "exhausted",
    },
  },
  pendingConversationId: null,
  switchError: null,
  olderHistoryPending: false,
  olderHistoryError: null,
  newerHistoryPending: false,
  newerHistoryError: null,
  historyNavigationPending: false,
  searchRevision: 0,
};

function makeFloating(mode: "compact" | "full"): FloatingChatChromeProps {
  return {
    mode,
    topmost: true,
    onToggleMode: vi.fn(),
    onToggleTopmost: vi.fn(),
    onHide: vi.fn(),
    onOpenMain: vi.fn(),
  };
}

describe("floating chat routing and bridge safety", () => {
  it("matches only chat routes carrying surface=floating", () => {
    expect(isFloatingChatRoute("/penumbra/app/chat", "?surface=floating", "/penumbra/")).toBe(true);
    expect(isFloatingChatRoute("/penumbra/editorial/app/chat", "?surface=floating&mode=full", "/penumbra/")).toBe(true);
    expect(isFloatingChatRoute("/penumbra/app/chat", "", "/penumbra/")).toBe(false);
    expect(isFloatingChatRoute("/penumbra/app/memory", "?surface=floating", "/penumbra/")).toBe(false);
  });

  it("returns undefined safely when no desktop bridge is injected in ordinary browsers", () => {
    expect(getDesktopFloatingBridge({ location: { protocol: "http:" } as Location })).toBeUndefined();
    expect(getDesktopFloatingBridge({ location: { protocol: "https:" } as Location })).toBeUndefined();
  });

  it("supports standalone __PENUMBRA_DESKTOP_FLOATING__ on HTTPS without realtime transport", () => {
    const standalone = { version: 1 as const, nativeVibrancy: true, hide: vi.fn() };
    expect(
      getDesktopFloatingBridge({
        location: { protocol: "https:" } as Location,
        __PENUMBRA_DESKTOP_FLOATING__: standalone,
      }),
    ).toBe(standalone);
    expect(
      getDesktopFloatingBridge({
        location: { protocol: "http:" } as Location,
        __PENUMBRA_DESKTOP_FLOATING__: standalone,
      }),
    ).toBeUndefined();
  });
});

describe("ChatWorkspaceView floating surface", () => {
  it("renders compact floating header without docked sidebar while keeping capabilities intact", () => {
    const html = renderToStaticMarkup(
      <ChatWorkspaceView
        state={readyState}
        onRetry={() => {}}
        onSelectConversation={() => {}}
        onRetryConversationSwitch={() => {}}
        floating={makeFloating("compact")}
      />,
    );

    expect(html).toContain("data-floating-drag-region");
    expect(html).toContain('aria-label="切换到完整模式"');
    expect(html).toContain('aria-label="取消窗口置顶"');
    expect(html).toContain('aria-label="收起悬浮窗"');
    expect(html).not.toContain("floating-chat-sidebar");
    expect(html).toContain("主动唤醒");
    expect(html).toContain("思考过程");
    expect(html).toContain("轻声提醒一下。");
    expect(html).toContain("记得喝点温水。");
  });

  it("renders docked sidebar and full-mode controls in full mode", () => {
    const html = renderToStaticMarkup(
      <ChatWorkspaceView
        state={readyState}
        onRetry={() => {}}
        onSelectConversation={() => {}}
        onRetryConversationSwitch={() => {}}
        floating={makeFloating("full")}
      />,
    );

    expect(html).toContain('aria-label="切换到简洁模式"');
    expect(html).toContain('aria-label="打开应用主窗口"');
    expect(html).toContain("floating-chat-sidebar");
    expect(html).toContain("晚间随聊");
  });

  it("keeps floating header controls available during loading and error states", () => {
    const loadingHtml = renderToStaticMarkup(
      <ChatWorkspaceView
        state={{ status: "loading" }}
        onRetry={() => {}}
        onSelectConversation={() => {}}
        onRetryConversationSwitch={() => {}}
        floating={makeFloating("compact")}
      />,
    );
    expect(loadingHtml).toContain("data-floating-drag-region");
    expect(loadingHtml).toContain("正在加载会话");

    const errorHtml = renderToStaticMarkup(
      <ChatWorkspaceView
        state={{ status: "error", error: { code: "authentication", message: "请先登录。" } }}
        onRetry={() => {}}
        onSelectConversation={() => {}}
        onRetryConversationSwitch={() => {}}
        floating={makeFloating("compact")}
      />,
    );
    expect(errorHtml).toContain("data-floating-drag-region");
    expect(errorHtml).toContain("需要登录");
  });
});
