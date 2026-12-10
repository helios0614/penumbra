import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { syncThemeMode } from "@/lib/theme";
import type { ChatSetupViewModel } from "@/application/chat-setup";
import type { ChatWorkspaceControllerState } from "@/components/chat-workspace";
import { AiNameContext } from "@/components/identity/AiNameContext";
import { ToastProvider, useToast } from "@/components/ui/toast";
import type { ConversationSummary } from "@/domain/conversation";
import type { Message } from "@/domain/message";
import { ChatWorkspaceView } from "@/components/chat/ChatView";
import type { FloatingChatChromeProps, FloatingChatMode } from "@/components/chat/floating-chat-types";
import "@/components/chat/floating-chat.css";

const now = Math.floor(Date.now() / 1000);

const CONVERSATIONS: readonly ConversationSummary[] = [
  { id: "conv-evening", title: "晚间随聊 · 下雨与赶工", modelKey: "claude-sonnet-4", createdAt: now - 3600, updatedAt: now - 60, messageCount: 6 },
  { id: "conv-coffee", title: "周末书单与咖啡馆", modelKey: "claude-sonnet-4", createdAt: now - 14400, updatedAt: now - 7200, messageCount: 2 },
];

function makeMessage(id: string, conversationId: string, rawRole: string, roleKind: Message["roleKind"], content: string, createdAt: number, overrides: Partial<Message> = {}): Message {
  return {
    id, conversationId, rawRole, roleKind, content, createdAt,
    simpleThink: null, thinking: null, isCarryover: false, attachments: [], mcpToolCalls: [], cacheRegion: null, voice: null,
    ...overrides,
  };
}

const INITIAL_MESSAGES: Record<string, Message[]> = {
  "conv-evening": [
    makeMessage("m-wake", "conv-evening", "system", "system", "", now - 620, {
      capabilities: {
        conversationId: "conv-evening",
        display: {
          kind: "trigger", capability: "keepalive_night", title: "主动唤醒 · 桌面活动感知", status: "sent",
          fields: [{ label: "缘由", text: "检测到连续编码 2 小时且窗外开始下雨" }], notices: [], calls: [],
        },
        results: [], reaction: null, hasHeart: false, heartRevision: null,
      },
    }),
    makeMessage("m-ai-1", "conv-evening", "assistant", "assistant", "窗外刚下起小雨，你已经盯着编辑器快两个小时啦。\n\n先给你放一首轻一点的曲子垫在背景里，顺手喝口温水？", now - 600, {
      thinking: "用户已经连续在编辑器里停留两小时，先放一首轻音乐，用不打扰的语气打个招呼。",
      simpleThink: "雨声刚好盖住风扇的嗡嗡声，先别催他停下来。",
      attachments: [{ type: "music", id: 1894094482, name: "雨の日の珈琲", artist: "Haruka Nakamura", album: "Twilight" }],
    }),
    makeMessage("m-user-1", "conv-evening", "user", "user", "帮我查下无边框悬浮窗样式压缩要点，再记一下明早 9:30 开设计评审，今天护眼打卡也完成了。", now - 420, {
      capabilities: {
        conversationId: "conv-evening", display: null, results: [],
        reaction: { id: "r-1", targetMessageId: "m-user-1", sourceMessageId: "m-ai-2", emoji: "🫂" },
        hasHeart: false, heartRevision: null,
      },
    }),
    makeMessage("m-search", "conv-evening", "system", "system", "", now - 410, {
      capabilities: {
        conversationId: "conv-evening",
        display: {
          kind: "result", capability: "WEBSEARCH", title: "联网搜索", summary: "2 条来源",
          preview: "Tauri v2 frameless window macOS rounded corners", status: "success",
          fields: [{ label: "查询词", text: "Tauri v2 frameless window macOS rounded corners" }, { label: "摘要", text: "结合无边框透明圆角与原生阴影，避免移动端 767px 断点干扰桌面小窗。" }],
          notices: [], calls: [],
        },
        results: [], reaction: null, hasHeart: false, heartRevision: null,
      },
    }),
    makeMessage("m-mcp", "conv-evening", "system", "system", "", now - 405, {
      capabilities: {
        conversationId: "conv-evening",
        display: {
          kind: "result", capability: "MCP", title: "MCP 工具调用", summary: "1 项调用",
          preview: "calendar:create_event", status: "success", fields: [], notices: [],
          calls: [{
            identifier: "calendar:create_event", capability: "MCP", status: "success",
            fields: [{ label: "结果", text: "已创建明早 09:30「Penumbra 悬浮窗设计评审」" }], notices: [],
          }],
        },
        results: [], reaction: null, hasHeart: false, heartRevision: null,
      },
    }),
    makeMessage("m-habit", "conv-evening", "system", "system", "", now - 402, {
      capabilities: {
        conversationId: "conv-evening",
        display: {
          kind: "operation", capability: "HABIT_WRITE", title: "习惯打卡 · 夜间护眼休息",
          summary: "当日累计 3 / 4 次", preview: "2026-12-10 · 本次 +1 次", status: "success",
          fields: [], notices: [], calls: [],
          habit: { kind: "numeric", habitName: "夜间护眼休息", businessDate: "2026-12-10", outcome: "recorded", delta: 1, value: 3, targetValue: 4, unit: "次" },
        },
        results: [], reaction: null, hasHeart: false, heartRevision: null,
      },
    }),
    makeMessage("m-ai-2", "conv-evening", "assistant", "assistant", "明早 **09:30 的设计评审** 已记入日程，护眼打卡也更新到 **3/4** 了。\n\n悬浮窗复用同一套 `ChatWorkspaceView` 与 `Sender`，切模式不会重载会话与草稿：\n```json\n{\n  \"mode\": \"compact | full\",\n  \"compactSize\": [376, 540],\n  \"fullSize\": [688, 584]\n}\n```", now - 390, {
      simpleThink: "把关键配置收成短短几行，扫一眼就能用。",
    }),
  ],
  "conv-coffee": [
    makeMessage("c2-1", "conv-coffee", "user", "user", "周末想去雾岛书房咖啡看书，还记得我喜欢哪款豆子吗？", now - 7300),
    makeMessage("c2-2", "conv-coffee", "assistant", "assistant", "当然记得，是浅烘 **耶加雪菲**，二楼靠窗那排浅木桌下午三点阳光最好。", now - 7200, {
      simpleThink: "记得他上次拍过窗边那束光。",
    }),
  ],
};

function makeSetup(conv: ConversationSummary): ChatSetupViewModel {
  return {
    conversationId: conv.id, conversationTitle: conv.title, modelKey: conv.modelKey, modelLabel: "Claude Sonnet 4",
    modelKnown: true, models: [{ key: "claude-sonnet-4", label: "Claude Sonnet 4", provider: "Anthropic", selected: true }],
    status: "ready", setupActionRequired: false,
    readiness: { kind: "available", value: { ready: true, modelKey: "claude-sonnet-4", reason: "ready", setupActionRequired: false } },
  };
}

function FloatingChatDevInner({ viewportRef }: { readonly viewportRef: React.RefObject<HTMLDivElement | null> }) {
  const toast = useToast("floating-dev");
  const [mode, setMode] = useState<FloatingChatMode>(() =>
    new URLSearchParams(window.location.search).get("mode") === "full" ? "full" : "compact",
  );
  useEffect(() => {
    const theme = new URLSearchParams(window.location.search).get("theme");
    if (theme === "dark" || theme === "light") syncThemeMode(theme);
  }, []);
  const [topmost, setTopmost] = useState(true);
  const [selectedId, setSelectedId] = useState("conv-evening");
  const [messagesByConv, setMessagesByConv] = useState<Record<string, Message[]>>(INITIAL_MESSAGES);

  const selectedConv = CONVERSATIONS.find((c) => c.id === selectedId) ?? CONVERSATIONS[0];
  const currentMessages = messagesByConv[selectedConv.id] ?? [];

  const workspaceState = useMemo<ChatWorkspaceControllerState>(() => ({
    status: "ready",
    workspace: {
      conversations: CONVERSATIONS,
      selectedConversationId: selectedConv.id,
      selectedConversation: selectedConv,
      setup: makeSetup(selectedConv),
      history: {
        conversationId: selectedConv.id,
        messages: currentMessages,
        pageSize: 50,
        oldestCursor: currentMessages[0]?.createdAt ?? null,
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
  }), [selectedConv, currentMessages]);

  const onSend = useCallback(async (content: string) => {
    const trimmed = content.trim();
    if (!trimmed) return false;
    const ts = Math.floor(Date.now() / 1000);
    setMessagesByConv((prev) => ({
      ...prev,
      [selectedConv.id]: [
        ...(prev[selectedConv.id] ?? []),
        makeMessage(`u-${ts}`, selectedConv.id, "user", "user", trimmed, ts),
        makeMessage(`a-${ts + 1}`, selectedConv.id, "assistant", "assistant", `已收到「${trimmed}」，当前处于 **${mode === "compact" ? "简洁模式" : "完整模式"}** 真实组件预览。`, ts + 1, {
          simpleThink: "悬浮窗实时交互响应正常。",
        }),
      ],
    }));
    return true;
  }, [selectedConv.id, mode]);

  const floating = useMemo<FloatingChatChromeProps>(() => ({
    mode,
    topmost,
    onToggleMode: () => setMode((m) => (m === "compact" ? "full" : "compact")),
    onToggleTopmost: () => setTopmost((v) => !v),
    onHide: () => toast.show({ type: "info", text: "浏览器预览模式无法隐藏原生窗口。" }),
    onOpenMain: () => toast.show({ type: "info", text: "桌面端将唤起主窗口并定位到当前会话。" }),
  }), [mode, topmost, toast]);

  return (
    <AiNameContext.Provider value="Aion">
      <div
        ref={viewportRef}
        data-floating-chat=""
        data-floating-mode={mode}
        className="floating-chat-root"
      >
        <ChatWorkspaceView
          state={workspaceState}
          userName="你"
          onRetry={() => {}}
          onSelectConversation={setSelectedId}
          onRetryConversationSwitch={() => {}}
          onSend={onSend}
          floating={floating}
        />
      </div>
    </AiNameContext.Provider>
  );
}

/** DEV-only synthetic preview for real floating ChatWorkspaceView verification. */
export default function FloatingChatDevPage() {
  const viewportRef = useRef<HTMLDivElement>(null);
  return (
    <ToastProvider viewportRef={viewportRef} mobileClearance={12}>
      <FloatingChatDevInner viewportRef={viewportRef} />
    </ToastProvider>
  );
}
