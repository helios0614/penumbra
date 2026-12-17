import { useChatRenderTrace } from "./useChatRenderTrace";
import { format } from "date-fns";
import { CircleHelp, X } from "lucide-react";
import { ChatAttachments } from "@/components/media/ChatAttachments";
import { useAiName } from "@/components/identity/AiNameContext";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { readMessageSelection } from "./message-selection";
import { insertableBody } from "./insertable-body";
import { splitAssistantBubbles, splitUserBubbles } from "./bubble-chunks";

import type { ChatMessageViewModel } from "./chat-ui-types";
import { AppearanceAvatar } from "@/components/identity/AppearanceAvatar";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

import { QuestionCard, type QuestionReplyHandler } from "./QuestionCard";
import { SearchableBubbleSegments } from "./BubbleSegment";
import { MessageActions } from "./MessageActions";
import { GenerationIndicator } from "./GenerationIndicator";
import { GenerationErrorCard } from "./GenerationErrorCard";
import { dismissGenerationError } from "@/domain/message/message-client";
import { useToast } from "@/components/ui/toast";
import "./chat.css";
import { SimpleThink, ThinkingBlock } from "./system-command/InlineIndicator";
import { CapabilityMessage } from "./capabilities/CapabilityMessage";
import { ToolResult } from "./capabilities/ToolResult";
import { HeartMarker } from "./capabilities/HeartMarker";

function NeutralMessage({
  message,
}: {
  readonly message: Extract<ChatMessageViewModel, { kind: "unknown" }>;
}) {
  return (
    <div
      data-message-id={message.id}
      tabIndex={-1}
      className="mist-glass mx-auto flex w-full max-w-[560px] items-start gap-2 rounded-lg px-3 py-2 text-muted-foreground shadow-sm! sm:px-4"
      role="note"
    >
      <CircleHelp className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium leading-4">
          <span>暂不支持的消息类型</span>
          <code className="max-w-full break-all rounded bg-background/45 px-1.5 py-0.5 font-mono text-muted-strong">
            {message.rawRole}
          </code>
          <span className="font-normal">
            {format(new Date(message.createdAt * 1000), "HH:mm")}
          </span>
        </div>
        <p
          className="mt-0.5 min-h-5 whitespace-pre-wrap break-words text-sm leading-[1.55] text-foreground"
        >
          {message.content}
        </p>
      </div>
    </div>
  );
}

interface BubbleProps {
  readonly onQuestionReply?: QuestionReplyHandler;
  readonly questionDisabled?: boolean;
  readonly showActions?: boolean;
  readonly message: ChatMessageViewModel;
  readonly userName?: string;
  readonly onRegenerate?: () => void;
  readonly regenerateDisabled?: boolean;
  readonly regenerateUnavailableReason?: string | null;
  readonly onInsert?: (text: string) => void;
  readonly onEdit?: () => void;
  readonly onDelete?: () => void;
  readonly deleteUnavailableReason?: string | null;
  readonly onExtract?: () => void;
  readonly editUnavailableReason?: string | null;
}

function SystemMessageBubble({ message, showActions, onDelete, deleteUnavailableReason }: {
  message: Extract<ChatMessageViewModel, { kind: "system" }>;
} & Pick<BubbleProps, "showActions" | "onDelete" | "deleteUnavailableReason">) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pointerTypeRef = useRef<string | null>(null);
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const canDelete = showActions && !!onDelete;
  const revealed = canDelete && revealedId === message.id;

  useEffect(() => {
    if (!revealed) return;
    const document = containerRef.current?.ownerDocument;
    if (!document) return;
    const dismissOutside = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setRevealedId(null);
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setRevealedId(null);
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [revealed]);

  return <div ref={containerRef} data-message-id={message.id} tabIndex={-1}
    data-actions-revealed={revealed || undefined}
    className={cn("chat-system-message relative min-w-0 w-full outline-none", canDelete && "pe-7")}
    onPointerDownCapture={canDelete ? event => { pointerTypeRef.current = event.pointerType; } : undefined}
    onPointerCancel={() => { pointerTypeRef.current = null; }}
    onClick={canDelete ? () => {
      const pointerType = pointerTypeRef.current;
      pointerTypeRef.current = null;
      // Reveal after this click is dispatched, so the first tap cannot hit the newly shown X.
      if (pointerType === "touch" || pointerType === "pen") setRevealedId(message.id);
    } : undefined}>
    {canDelete && <div className="chat-system-message-actions flex justify-end">
      <Button type="button" variant="ghost" size="icon-xs" aria-label="删除系统通知"
        title={deleteUnavailableReason ?? "删除系统通知"} disabled={!!deleteUnavailableReason}
        className="text-muted-foreground hover:text-destructive" onClick={onDelete}>
        <X className="size-3" aria-hidden="true" />
      </Button>
    </div>}
    <CapabilityMessage record={message.capabilities?.display} identity={message.id} />
  </div>;
}

function BubbleInner({
  showActions = true,
  message,
  userName = "你",
  onQuestionReply,
  questionDisabled,
  onRegenerate,
  regenerateDisabled = false,
  regenerateUnavailableReason,
  onInsert,
  onEdit,
  onDelete,
  deleteUnavailableReason,
  onExtract,
  editUnavailableReason,
}: BubbleProps) {
  const aiName = useAiName();
  const bodyRef = useRef<HTMLDivElement>(null);
  const [dismissedError, setDismissedError] = useState<string>();
  const toast = useToast("chat-generation-error");
  useChatRenderTrace(message);
  const question = message.kind === "assistant" ? message.questionPresentation : undefined;
  const before = question?.before ?? message.content;
  const after = question?.after;
  const chunks = useMemo(() => message.kind === "user" ? splitUserBubbles(before)
    : message.kind === "assistant" ? splitAssistantBubbles(before) : [], [message.kind, before]);
  const afterChunks = useMemo(() => after ? splitAssistantBubbles(after) : [], [after]);
  const canInsert = message.kind === "assistant" && message.insertable !== false && message.executionStatus === undefined && !!onInsert;
  const insertText = useMemo(() => canInsert ? insertableBody(message.content) : "", [canInsert, message.content]);
  if (message.kind === "system") {
    return <SystemMessageBubble message={message} showActions={showActions} onDelete={onDelete}
      deleteUnavailableReason={deleteUnavailableReason} />;
  }
  if (message.kind === "unknown") {
    return <NeutralMessage message={message} />;
  }

  const isUser = message.kind === "user";
  const hasBody = chunks.length > 0 || !!question;
  const generationError = message.kind === "assistant" ? message.generationError : undefined;
  const activeError = generationError?.id === dismissedError ? undefined : generationError;
  const fallbackError = message.kind === "assistant" ? message.error : undefined;
  const showsError = !!(activeError || fallbackError);
  const dismiss = activeError && showActions ? async () => {
    setDismissedError(activeError.id);
    try {
      await dismissGenerationError(message.id, activeError.id);
    } catch {
      setDismissedError(previous => previous === activeError.id ? undefined : previous);
      toast.show({ type: "error", text: "移除错误失败，请重试。" });
    }
  } : undefined;
  const time = format(new Date(message.createdAt * 1000), "HH:mm");
  const executionLabel = message.executionStatus === undefined
    ? null
    : !isUser ? (message.executionStatus === "stopped" ? "已停止" : hasBody && message.executionStatus === "finalizing" ? "正在确认保存"
      : hasBody && message.executionStatus === "unconfirmed" ? "结果待确认" : null) : {
        optimistic: "正在发送",
        streaming: "正在生成",
        finalizing: "正在确认",
        unconfirmed: "未确认保存",
        stopped: "已停止",
      }[message.executionStatus];
  const generationLabel = isUser || message.executionStatus === undefined ? null
    : message.executionStatus === "streaming"
      ? (hasBody ? null : "思考中")
      : message.executionStatus === "finalizing" ? "正在确认保存"
      : message.executionStatus === "unconfirmed" ? "结果待确认" : message.executionStatus === "stopped" ? "已停止" : "正在发送";
  const showEmptyFallback = message.kind === "assistant" && !hasBody && !generationLabel &&
    !message.thinking && !message.simpleThink && generationError === undefined && !showsError && !message.toolPending &&
    !message.attachments.length && !message.capabilities?.hasHeart && !message.capabilities?.results.length;

  return (
    <div
      data-message-id={message.id}
      tabIndex={-1}
      className={cn(
        "group flex w-full max-w-full flex-col outline-none",
        isUser ? "items-end" : "items-start",
      )}
    >
      <div
        className={cn(
          "mb-1 flex items-center gap-1.5",
          isUser ? "chat-user-meta flex-row-reverse" : "chat-ai-meta flex-row",
        )}
      >
        <AppearanceAvatar kind={message.kind} className="size-7 sm:size-8" />
        <span className="text-xs font-medium">{isUser ? userName : aiName}</span>
        <span className="text-xs opacity-60">{time}</span>
        {executionLabel && (
          <span
            className="text-[11px] text-muted-strong"
            role={message.executionStatus === "unconfirmed" ? "alert" : "status"}
          >
            {executionLabel}
          </span>
        )}
        {showActions && message.executionStatus === undefined && (
          <div className="chat-message-actions shrink-0 opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100">
            <MessageActions
              role={message.kind}
              content={message.content}
              onDelete={onDelete}
              deleteUnavailableReason={deleteUnavailableReason}
              onExtract={onExtract}
              onEdit={onEdit}
              editUnavailableReason={editUnavailableReason}
              onRegenerate={showsError ? undefined : onRegenerate}
              regenerateDisabled={regenerateDisabled}
              onInsert={insertText ? onInsert : undefined}
              insertContent={insertText}
              getSelectedText={() => readMessageSelection(bodyRef.current)}
              canUseCapturedSelection={() => {
                const selection = bodyRef.current?.ownerDocument.getSelection();
                return !!bodyRef.current?.isConnected && (!selection || selection.isCollapsed || selection.rangeCount === 0);
              }}
            />
          </div>
        )}
      </div>

      <div className={cn("min-w-0", showsError ? "w-full sm:max-w-[560px]" : "max-w-[85%]")}>
        {message.kind === "assistant" && message.thinking && (
          <ThinkingBlock content={message.thinking} className="mb-1.5 w-full" />
        )}

        {message.kind === "assistant" && message.simpleThink && (
          <SimpleThink content={message.simpleThink} className="mb-1.5" />
        )}

        <div
          ref={bodyRef}
          data-message-body
          className={cn(
            "flex min-w-0 flex-col gap-0.5",
            showsError && "max-w-[85%] sm:max-w-full",
            isUser ? "items-end" : "items-start",
          )}
        >
          <SearchableBubbleSegments identity={message.id} chunks={chunks}
            kind={message.kind} reaction={message.kind==="user"?message.capabilities?.reaction:null}/>
          {question && <>
            <QuestionCard key={question.question?.questionId ?? "preview"} presentation={question}
              disabled={questionDisabled}
              onSubmit={onQuestionReply ? reply => onQuestionReply(message.id, reply) : undefined} />
            <SearchableBubbleSegments identity={`${message.id}:after-question`} chunks={afterChunks} kind="assistant" />
          </>}
          {showEmptyFallback && <p data-message-empty data-chat-non-body className="px-1 py-1 text-xs text-muted-foreground">暂无可显示内容</p>}
          {generationLabel && !hasBody && !showsError && <GenerationIndicator label={generationLabel} messageId={message.id}
            rotating={message.executionStatus === "streaming"}
            active={message.executionStatus === "streaming" || message.executionStatus === "finalizing"} />}
        </div>
        {showsError && <GenerationErrorCard key={activeError?.id ?? fallbackError} error={activeError ?? undefined} fallback={fallbackError}
          className={hasBody ? "mt-2" : "mt-1"}
          onDismiss={dismiss} onRegenerate={showActions && message.executionStatus === undefined && !regenerateDisabled ? onRegenerate : undefined}
          unavailableReason={showActions && message.executionStatus === undefined ? regenerateUnavailableReason : undefined} />}

        {message.attachments.length > 0 && <ChatAttachments attachments={message.attachments} messageId={message.id} kind={message.kind}
          reaction={!hasBody && message.kind === "user" ? message.capabilities?.reaction : null} />}
        {message.capabilities?.results.map(result => <div key={result.id} className="mt-2 min-w-0 w-full">
          <ToolResult record={result} identity={`${message.id}:${result.id}`} />
        </div>)}
        {message.toolPending && <p role="status" className="px-2 py-1 text-[11px] text-muted-foreground">
          {message.executionStatus === "streaming" ? "远程调用中 · 结果待确认" : "远程调用结果待确认"}
        </p>}
        {message.kind === "assistant" && message.capabilities?.hasHeart && <HeartMarker key={`${message.id}:${message.capabilities.heartRevision ?? ""}`} messageId={message.id}
          conversationId={message.capabilities.conversationId} />}
      </div>
    </div>
  );
}

export const Bubble = memo(BubbleInner);
