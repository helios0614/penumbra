import { describe, expect, it } from "vitest";

import type {
  ChatSendState,
  OptimisticUserMessage,
  StreamingAssistantMessage,
} from "@/application/chat-send";
import { composeVisibleChatMessages } from "@/components/chat-workspace/presentation";
import {
  createStreamingAssistantAccumulator,
  flushAssistantAccumulator,
  reduceChatExecutionEvent,
  streamingAssistantMessage,
} from "@/application/chat-send/chat-send-accumulator";
import { mapMessage, type Message } from "@/domain/message";
import { assistantFailureCode } from "@/domain/message/assistant-failure";
import { findStreamQuestion, projectStreamQuestion } from "@/domain/message/question-preview";
import { executionReader } from "@/test-fixtures/chat-execution";
import { questionMessageWire } from "@/test-fixtures/question-wire";

const questionLine = "[QUESTION:single|吃什么？|甲|乙]";
const failureLine = "[错误] 合成失败";
const readableQuestionLine = "问题：吃什么？\n选项：甲、乙";

function receiveQuestionStream(chunks: readonly string[]) {
  let accumulator = createStreamingAssistantAccumulator("question-test", 1, true);
  let failure: ReturnType<typeof reduceChatExecutionEvent>["failure"] = null;
  for (const content of chunks) {
    const reduction = reduceChatExecutionEvent(accumulator, { type: "chunk", content });
    accumulator = reduction.accumulator;
    failure ??= reduction.failure;
  }
  return { accumulator, failure };
}

describe("QUESTION stream boundaries", () => {
  it.each([
    { label: "inline marker and legacy failure", raw: `正文 ${questionLine} ${failureLine}`, body: `正文 ${questionLine} `, fails: true, preview: false },
    { label: "filtered pseudo line start and legacy failure", raw: `[HEART:示例]${questionLine} ${failureLine}`, body: `${questionLine} `, fails: true, preview: false },
    { label: "valid question with text around it", raw: `前文\r\n\r\n${questionLine}\r\n\r\n后文`, body: `前文\r\n\r\n${readableQuestionLine}\r\n\r\n后文`, fails: false, preview: true },
    { label: "question and later provider failure", raw: `${questionLine}\n\n${failureLine}`, body: `${readableQuestionLine}\n\n`, fails: true, preview: true },
    { label: "long legacy provider header after inline question", raw: `正文 ${questionLine} [Anthropic API 错误 503] provider_request_failed\n合成失败`, body: `正文 ${questionLine} `, fails: true, preview: false },
    { label: "invalid closed candidate", raw: "[QUESTION:multi|吃什么？|甲|乙]", body: "[QUESTION:multi|吃什么？|甲|乙]", fails: false, preview: false },
    { label: "invalid candidate cannot mask failure", raw: `[QUESTION:single|吃什么？|甲|${failureLine}]`, body: "[QUESTION:single|吃什么？|甲|", fails: true, preview: false },
    { label: "unterminated candidate followed by prose", raw: "前文\n\n[QUESTION:single|标题|甲\n\n后文", body: "前文\n\n[QUESTION:single|标题|甲\n\n后文", fails: false, preview: false },
    { label: "unfinished prefix at EOF", raw: "前文\n\n[", body: "前文\n\n[", fails: false, preview: false },
    { label: "markdown continuation", raw: `${questionLine}\n后文`, body: `${questionLine}\n后文`, fails: false, preview: false },
    { label: "valid field with legacy diagnostic spelling", raw: "[QUESTION:single|错误码|provider_request_failed|略过]", body: "问题：错误码\n选项：provider\\_request\\_failed、略过", fails: false, preview: true },
  ])("produces the same visible body and diagnosis for $label", ({ raw, body, fails, preview }) => {
    const partitions = [[raw], [...raw], ...Array.from({ length: raw.length - 1 }, (_, index) =>
      [raw.slice(0, index + 1), raw.slice(index + 1)])];
    const whole = flushAssistantAccumulator(receiveQuestionStream([raw]).accumulator);
    for (const chunks of partitions) {
      const result = receiveQuestionStream(chunks);
      const final = flushAssistantAccumulator(result.accumulator);
      expect(result.failure ?? assistantFailureCode(final.failureText ?? "")).toBe(fails ? "provider_request_failed" : null);
      expect(final.message.error).toEqual(fails ? expect.stringContaining("合成失败") : undefined);
      expect(final.message.error).toBe(whole.message.error);
      const live = projectStreamQuestion(final.message.content, "live", final.message.questionPreview ?? null);
      expect(live.content).toBe(body);
      expect(!!live.preview).toBe(preview);
    }
  });

  it("settles the admitted preview as text when the provider sends a structured failure", () => {
    const { accumulator } = receiveQuestionStream([...questionLine]);
    expect(streamingAssistantMessage(accumulator).questionPreview?.title).toBe("吃什么？");
    const failure = reduceChatExecutionEvent(accumulator, {
      type: "failure", messageId: "assistant-a", code: "provider_execution_failed", error: "合成失败",
    });
    const rows = composeVisibleChatMessages([], {
      kind: "error", conversationId: "conv-a", error: safeError(), assistant: streamingAssistantMessage(failure.accumulator),
    }, "conv-a");
    expect(failure.failure).toBe("provider_execution_failed");
    expect(rows[0]).toMatchObject({ content: readableQuestionLine, error: "合成失败" });
    expect(rows[0]).not.toHaveProperty("questionPresentation");
  });

  it("keeps the independent stopped result as read-only server text", async () => {
    const execution = await executionReader({ outcome: "cancelled", partialText: "前文\n\n[QUESTION:single|未结束" })("conv-a", "send.c3RvcA");
    const rows = composeVisibleChatMessages([], {
      kind: "idle",
      stoppedExecutions: [{ execution, createdAt: 1 }],
    }, "conv-a");
    expect(rows[0]).toMatchObject({ content: "前文\n\n", executionStatus: "stopped" });
    expect(rows[0]).not.toHaveProperty("questionPresentation");
  });
});

describe("chat execution presentation composition", () => {
  it("retains raw text at a filtered pseudo line start throughout live display and recovery", () => {
    const { accumulator } = receiveQuestionStream(["[HEART:示例]", questionLine]);
    const core = assistantState("streaming");
    const partial = streamingAssistantMessage(accumulator);
    const live = composeVisibleChatMessages([], { ...core, assistant: partial } as ChatSendState, "conv-a");
    const failed = composeVisibleChatMessages([], {
      kind: "error", conversationId: "conv-a", error: safeError(), assistant: partial,
    }, "conv-a");
    for (const rows of [live, failed]) {
      expect(rows.find(row => row.kind === "assistant")).toMatchObject({ content: questionLine });
      expect(rows.find(row => row.kind === "assistant")).not.toHaveProperty("questionPresentation");
    }
  });

  it("hands a read-only stream preview over to exactly one authoritative HTTP card", () => {
    const core = assistantState("streaming");
    expect(core.kind).toBe("streaming");
    if (core.kind !== "streaming") throw new Error("Test state must stream");
    const content = "开头\n\n[QUESTION:multiple|吃什么？|面条|寿司🍣]\n\n结尾";
    const committed = mapMessage({ ...questionMessageWire("pending"), conv_id: "conv-a" });
    const candidate = findStreamQuestion(content);
    if (!candidate || !("question" in candidate)) throw new Error("Test stream must contain a question");
    const stream = { ...core, assistant: { ...core.assistant, content, assistantMessageId: committed.id, questionPreview: candidate.question } };
    const live = composeVisibleChatMessages([], stream, "conv-a");
    expect(live.find(row => row.kind === "assistant")).toMatchObject({ content: "开头\n\n问题：吃什么？\n选项：面条、寿司🍣\n\n结尾",
      questionPresentation: { before: "开头\n\n", after: "\n\n结尾", preview: { title: "吃什么？" } } });
    expect(JSON.stringify(live)).not.toContain("[QUESTION:");
    const hydrated = composeVisibleChatMessages([committed], stream, "conv-a");
    const assistants = hydrated.filter(row => row.kind === "assistant");
    expect(assistants).toHaveLength(1);
    expect(assistants[0]).toMatchObject({ id: committed.id, questionPresentation: { question: { state: "pending" } } });
    expect(assistants[0].questionPresentation).not.toHaveProperty("preview");
    const failed = composeVisibleChatMessages([], { ...stream, assistant: { ...stream.assistant, error: "生成失败" } }, "conv-a");
    expect(failed.some(row => row.kind === "assistant" && row.questionPresentation)).toBe(false);
    const regenerated = composeVisibleChatMessages([], regenerateState("regenerate-streaming", content), "conv-a");
    expect(regenerated.some(row => row.kind === "assistant" && row.questionPresentation)).toBe(false);
  });

  it("returns only mapped persistent messages while idle and hides runtime roles", () => {
    const persistent = Object.freeze([
      Object.freeze(message("persisted-user", "user", "same text")),
      Object.freeze(message("runtime", "hidden-runtime", "private runtime")),
    ]);

    const visible = composeVisibleChatMessages(
      persistent,
      { kind: "idle" },
      "conv-a",
    );

    expect(visible.map(({ id }) => id)).toEqual(["persisted-user"]);
    expect(JSON.stringify(visible)).not.toContain("private runtime");
    expect(persistent).toHaveLength(2);
  });

  it("adds optimistic user without changing persistent history or count", () => {
    const persistent = Object.freeze([Object.freeze(
      message("persisted-user", "user", "same text"),
    )]);
    const visible = composeVisibleChatMessages(
      persistent,
      sendingState(),
      "conv-a",
    );

    expect(visible).toHaveLength(2);
    expect(visible.map(({ id }) => id)).toEqual([
      "persisted-user",
      "execution:1:user",
    ]);
    expect(visible[1]).toMatchObject({
      kind: "user",
      content: "same text",
      executionStatus: "optimistic",
    });
    expect(persistent).toHaveLength(1);
  });

  it.each([
    ["streaming", "streaming"],
    ["finalizing", "finalizing"],
    ["finalization-uncertain", "unconfirmed"],
  ] as const)("composes assistant overlay for %s", (kind, executionStatus) => {
    const state = assistantState(kind);
    const visible = composeVisibleChatMessages([], state, "conv-a");

    expect(visible).toHaveLength(2);
    expect(visible[1]).toMatchObject({
      kind: "assistant",
      id: "execution:1:assistant",
      content: "partial",
      thinking: "thinking",
      simpleThink: "simple",
      executionStatus,
    });
  });

  it("keeps partial assistant explicitly unconfirmed in an error overlay", () => {
    const visible = composeVisibleChatMessages([], {
      kind: "error",
      conversationId: "conv-a",
      error: safeError(),
      optimisticUser: optimisticUser(),
      assistant: assistant(),
    }, "conv-a");

    expect(visible.map((item) => item.executionStatus)).toEqual([
      "unconfirmed",
      "unconfirmed",
    ]);
  });

  it("does not attach an execution to another conversation", () => {
    const visible = composeVisibleChatMessages(
      [message("persisted-b", "assistant", "B")],
      assistantState("streaming"),
      "conv-b",
    );
    expect(visible.map(({ id }) => id)).toEqual(["persisted-b"]);
  });

  it("keeps an unlinked user overlay until identity or completion evidence arrives", () => {
    const persistedUser = message("server-user", "user", "same text");
    const persistedAssistant = message("server-assistant", "assistant", "final");
    const before = composeVisibleChatMessages(
      [persistedUser],
      assistantState("finalizing"),
      "conv-a",
    );
    const after = composeVisibleChatMessages(
      [persistedUser, persistedAssistant],
      { kind: "idle" },
      "conv-a",
    );

    expect(before.map(({ id }) => id)).toEqual([
      "server-user",
      "execution:1:user",
      "execution:1:assistant",
    ]);
    expect(after.map(({ id }) => id)).toEqual([
      "server-user",
      "server-assistant",
    ]);
  });

  it.each(["sending-user", "streaming", "finalizing", "finalization-uncertain"] as const)("uses the authoritative exact user while retaining %s generation", kind => {
    const state = kind === "sending-user" ? sendingState() : assistantState(kind);
    const linked = { ...state, optimisticUser: { ...optimisticUser(), persistedMessageId: "server-user" } };
    const visible = composeVisibleChatMessages([message("server-user", "user", "server authority")], linked, "conv-a");
    expect(visible.filter(row => row.kind === "user")).toMatchObject([{ id: "server-user", content: "server authority" }]);
    expect(visible.find(row => row.kind === "user")).not.toHaveProperty("executionStatus");
    expect(visible.find(row => row.kind === "assistant")?.executionStatus).toBe(kind === "finalization-uncertain" ? "unconfirmed" : kind === "finalizing" ? "finalizing" : "streaming");
  });

  it("requires the linked row to be a user of this conversation", () => {
    const state = { ...sendingState(), optimisticUser: { ...optimisticUser(), persistedMessageId: "server-user" } };
    for (const row of [message("server-user", "assistant", "same text"), { ...message("server-user", "user", "same text"), conversationId: "other" }]) {
      expect(composeVisibleChatMessages([row], state, "conv-a").some(row => row.id === "execution:1:user")).toBe(true);
    }
  });

  it("allows reconciliation to contain only the persisted user", () => {
    const visible = composeVisibleChatMessages(
      [message("server-user", "user", "same text")],
      { kind: "idle" },
      "conv-a",
    );
    expect(visible.map(({ id }) => id)).toEqual(["server-user"]);
  });

  it.each([
    ["regenerate-streaming", "streaming", ""],
    ["regenerate-finalizing", "finalizing", "partial"],
    ["regenerate-finalization-uncertain", "unconfirmed", "partial"],
  ] as const)("hides only the persistent target during an active %s attempt", (
    kind,
    executionStatus,
    content,
  ) => {
    const oldTarget = Object.freeze(
      message("assistant-target", "assistant", "original persisted content"),
    );
    const persistent = Object.freeze([
      Object.freeze(message("persisted-user", "user", "question")),
      oldTarget,
    ]);
    const state = regenerateState(kind, content);

    const visible = composeVisibleChatMessages(persistent, state, "conv-a");

    expect(visible).toHaveLength(2);
    expect(visible.some(row => row.id === "assistant-target")).toBe(false);
    expect(visible[visible.length - 1]).toMatchObject({
      kind: "assistant",
      content,
      thinking: content ? "thinking" : null,
      simpleThink: content ? "simple" : null,
      executionStatus,
    });
    expect(oldTarget.content).toBe("original persisted content");
    expect(persistent).toHaveLength(2);
  });

  it("uses authoritative same-ID persistent content after regenerate becomes idle", () => {
    const targetBefore = message(
      "assistant-target",
      "assistant",
      "original persisted content",
    );
    const targetAfter = message(
      "assistant-target",
      "assistant",
      "authoritative regenerated content",
    );

    const during = composeVisibleChatMessages(
      [targetBefore],
      regenerateState("regenerate-finalizing", "temporary content"),
      "conv-a",
    );
    const after = composeVisibleChatMessages(
      [targetAfter],
      { kind: "idle" },
      "conv-a",
    );

    expect(during).toHaveLength(1);
    expect(during[0]).toMatchObject({ content: "temporary content" });
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({
      id: "assistant-target",
      content: "authoritative regenerated content",
    });
  });

  it("restores the target in uncertainty only after this history read succeeds", () => {
    const state = regenerateState("regenerate-finalization-uncertain", "partial");
    const edited = message("assistant-target", "assistant", "current authority");
    const visible = composeVisibleChatMessages([edited], { ...state, recoveryReadSucceeded: true } as ChatSendState, "conv-a");
    expect(visible.map(row => row.content)).toEqual([edited.content, "partial"]);
    expect(visible[0]).not.toHaveProperty("executionStatus");
  });

  it("does not replace a missing target or a target in another conversation", () => {
    const persistent = [message("assistant-target", "assistant", "original")];
    const missingTarget = regenerateState("regenerate-streaming", "temporary");
    if (missingTarget.kind !== "regenerate-streaming") {
      throw new Error("invalid regenerate fixture");
    }
    expect(composeVisibleChatMessages(
      persistent,
      { ...missingTarget, targetMessageId: "missing" },
      "conv-a",
    )[0]).toMatchObject({ content: "original" });
    expect(composeVisibleChatMessages(
      persistent,
      regenerateState("regenerate-streaming", "temporary"),
      "conv-b",
    )).toHaveLength(1);
  });

  it.each(["failed", "cancelled", "conflict"] as const)("restores current authority and actions after %s, never a snapshot", outcome => {
    const edited = message("assistant-target", "assistant", "edited during generation");
    const running = regenerateState("regenerate-streaming", "new attempt");
    expect(composeVisibleChatMessages([edited], running, "conv-a").map(row => row.id)).not.toContain(edited.id);
    const settled: ChatSendState = outcome === "cancelled" ? { kind: "idle" }
      : { kind: "error", conversationId: "conv-a", error: safeError(), confirmedFailure: true,
        failedMessageId: edited.id, failedTargetContent: "old snapshot" };
    const visible = composeVisibleChatMessages([edited], settled, "conv-a");
    expect(visible).toHaveLength(1);
    expect(visible[0]).toMatchObject({ id: edited.id, content: edited.content });
    expect(visible[0]).not.toHaveProperty("executionStatus");
    expect(visible[0]).not.toHaveProperty("error");
    expect(composeVisibleChatMessages([], running, "conv-a").some(row => row.id === edited.id)).toBe(false);
    expect(composeVisibleChatMessages([], settled, "conv-a")).toEqual([]);
  });
});

function sendingState(): ChatSendState {
  return {
    kind: "sending-user",
    executionId: "execution:1",
    conversationId: "conv-a",
    optimisticUser: optimisticUser(),
  };
}

function assistantState(
  kind: "streaming" | "finalizing" | "finalization-uncertain",
): ChatSendState {
  const base = {
    executionId: "execution:1",
    conversationId: "conv-a",
    optimisticUser: optimisticUser(),
    assistant: assistant(),
    executionError: null,
  };
  return kind === "finalization-uncertain"
    ? { ...base, kind, error: safeError() }
    : { ...base, kind };
}

function regenerateState(
  kind:
    | "regenerate-streaming"
    | "regenerate-finalizing"
    | "regenerate-finalization-uncertain",
  content: string,
): ChatSendState {
  const base = {
    executionId: "execution:regenerate",
    conversationId: "conv-a",
    targetMessageId: "assistant-target",
    assistant: {
      ...assistant(),
      assistantMessageId: content ? "assistant-target" : null,
      content,
      thinking: content ? "thinking" : null,
      simpleThink: content ? "simple" : null,
    },
    executionError: null,
  };
  return kind === "regenerate-finalization-uncertain"
    ? { ...base, kind, error: safeError() }
    : { ...base, kind };
}

function optimisticUser(): OptimisticUserMessage {
  return {
    overlayId: "execution:1:user",
    clientMessageId: "client-1",
    content: "same text",
    createdAt: 11,
  };
}

function assistant(): StreamingAssistantMessage {
  return {
    overlayId: "execution:1:assistant",
    assistantMessageId: "server-candidate",
    content: "partial",
    thinking: "thinking",
    simpleThink: "simple",
    usage: null,
    createdAt: 11,
  };
}

function safeError() {
  return {
    code: "provider-failure" as const,
    message: "safe failure",
    field: null,
    providerFailure: "provider_execution_failed" as const,
  };
}

function message(
  id: string,
  roleKind: Message["roleKind"],
  content: string,
): Message {
  return {
    id,
    conversationId: "conv-a",
    rawRole: roleKind === "hidden-runtime" ? "cam_trigger" : roleKind,
    roleKind,
    content,
    createdAt: 10,
    simpleThink: null,
    thinking: null,
    isCarryover: false,
    attachments: [],
    mcpToolCalls: [],
    cacheRegion: null,
    voice: null,
  };
}
