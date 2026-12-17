import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Bubble } from "@/components/chat/Bubble";
import { presentChatMessage } from "@/components/chat-workspace/presentation/chat-message-presenter";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ToastProvider } from "@/components/ui/toast";
import { mapMessage } from "@/domain/message";
import type { GenerationError } from "@/domain/message/message-types";
import { messageWire } from "@/test-fixtures/main-chat-wire";
import "@/index.css";
import "@/components/chat/chat.css";

type PreviewCase = {
  readonly id: string;
  readonly label: string;
  readonly content: string;
  readonly generationError: GenerationError;
};

const CASES: readonly PreviewCase[] = [
  {
    id: "case-504",
    label: "1. HTTP 504 + 原始 JSON（仅错误）",
    content: "",
    generationError: {
      id: "err-504",
      text: [
        "[Anthropic API 错误 504] provider_request_failed",
        "上游类型：<nil>",
        "上游信息：Bedrock error: service error (request id: 202612161034265806334118268d9d6p2SaFnoX) (request id: 202612161034264107769528268d9d6DkIaaTv0)",
      ].join("\n"),
      diagnostic: {
        status: 504,
        body_truncated: false,
        body_kind: "json",
        error: {
          error: {
            type: "<nil>",
            message:
              "Bedrock error: service error (request id: 202612161034265806334118268d9d6p2SaFnoX) (request id: 202612161034264107769528268d9d6DkIaaTv0)",
          },
          type: "error",
        },
      },
    },
  },
  {
    id: "case-body-403",
    label: "2. 正文伴随 HTTP 403（含错误类型 + 诊断 ID）",
    content: "这是已经生成并保存的一部分正文内容，后续流式调用发生错误时不应丢失。",
    generationError: {
      id: "err-403",
      text: [
        "[Anthropic API 错误 403] provider_request_failed",
        "上游类型：permission_error",
        "上游信息：Adaptive thinking is disabled by this workspace policy. Please contact your administrator or switch to a supported model configuration.",
        "请求 ID：req_019b7a2c88d97e2aa91844201f9bc821a7740e12",
        "诊断 ID：diag_9921a8e4c0b7421188a1",
      ].join("\n"),
      diagnostic: {
        status: 403,
        request_id: "req_019b7a2c88d97e2aa91844201f9bc821a7740e12",
        diagnostic_id: "diag_9921a8e4c0b7421188a1",
        error: {
          type: "permission_error",
          message:
            "Adaptive thinking is disabled by this workspace policy. Please contact your administrator or switch to a supported model configuration.",
        },
      },
    },
  },
  {
    id: "case-connect",
    label: "3. ConnectError 连接异常",
    content: "",
    generationError: {
      id: "err-connect",
      text: "[请求出错: provider_execution_failed]\n异常类型：ConnectError\n异常阶段：读取生成响应",
      diagnostic: {
        request_id: "req-synthetic-transport-202612170001999888777",
      },
    },
  },
  {
    id: "case-timeout",
    label: "4. RemoteProtocolError（无附加诊断）",
    content: "",
    generationError: {
      id: "err-stream",
      text: "[请求出错: provider_execution_failed]\n异常类型：RemoteProtocolError\n异常阶段：读取流式响应",
    },
  },
  {
    id: "case-unparsed",
    label: "5. 无法结构化解析的原始错误",
    content: "",
    generationError: {
      id: "err-raw",
      text: "Upstream reverse proxy closed the TCP connection unexpectedly before sending response headers (gateway-node-ap-east-04).",
    },
  },
];

function Preview() {
  const [dark, setDark] = useState(
    () => new URLSearchParams(location.search).get("theme") === "dark",
  );
  const [statusNote, setStatusNote] = useState<string>("");

  const toggleTheme = () => {
    setDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      return next;
    });
  };

  return (
    <main className="min-h-dvh bg-background text-foreground">
      <header className="mist-glass sticky top-0 z-10 border-b border-border px-4 py-2.5">
        <div className="mx-auto flex max-w-[720px] items-center justify-between gap-2">
          <h1 className="text-sm font-semibold">生成错误卡片预览</h1>
          <div className="flex items-center gap-2">
            {statusNote && (
              <span data-status-note className="text-xs text-muted-foreground">
                {statusNote}
              </span>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg border border-border-strong/50 px-2.5 py-1 text-xs text-muted-strong hover:text-foreground"
            >
              {dark ? "浅色主题" : "深色主题"}
            </button>
          </div>
        </div>
      </header>
      <div className="mx-auto flex max-w-[720px] flex-col gap-5 px-4 py-4">
        {CASES.map((item) => {
          const message = presentChatMessage(
            mapMessage(
              messageWire({
                id: item.id,
                content: item.content,
                thinking: null,
                drift: null,
                generation_error: item.generationError,
              }),
            ),
          );
          if (!message) return null;
          return (
            <div key={item.id} data-preview-case={item.id} className="min-w-0">
              <div className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                {item.label}
              </div>
              <Bubble
                message={message}
                showActions
                onRegenerate={() => setStatusNote(`已触发重新生成：${item.id}`)}
              />
            </div>
          );
        })}
      </div>
    </main>
  );
}

document.documentElement.classList.toggle(
  "dark",
  new URLSearchParams(location.search).get("theme") === "dark",
);
const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <ToastProvider>
      <TooltipProvider>
        <Preview />
      </TooltipProvider>
    </ToastProvider>,
  );
}
