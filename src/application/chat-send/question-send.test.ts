import { afterEach, describe, expect, it, vi } from "vitest";
import { optionIds, questionId } from "@/test-fixtures/question-wire";
import { executionReader, pendingExecutionReader } from "@/test-fixtures/chat-execution";
import { ApiError } from "@/lib/api";
import { createChatSendController } from "./chat-send-controller";

const questionReply = { questionId, action: "selected", optionIds } as const;
const input = { conversationId: "conv_a", content: "关于吃什么，我选面条和寿司🍣。", questionReply };
const history = async () => ({ persistedMessageIds: ["saved-answer"], regenerateTarget: null });

afterEach(() => vi.unstubAllGlobals());

describe("QUESTION on the normal Send execution", () => {
  it("posts the ordinary Send once and keeps its confirmed user message after provider failure", async () => {
    const wire = [
      'data: {"type":"start","id":"assistant-reply"}',
      'data: {"type":"error","id":"assistant-reply","code":"provider_execution_failed"}',
      'data: {"type":"debug","msg_id":"assistant-reply","has_error":true,"error_code":"provider_execution_failed"}',
    ].join("\n\n") + "\n\n";
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(wire, { headers: { "content-type": "text/event-stream" } }));
    vi.stubGlobal("fetch", request);
    const lookupSendResult = vi.fn(async (conversationId: string, clientMessageId: string) => ({
      conversationId, clientMessageId, userMessageId: "saved-answer", assistantMessageId: null,
    }));
    const controller = createChatSendController({
      createUuid: () => "answer-client",
      readExecution: executionReader({ outcome: "failed", userMessageId: "saved-answer" }),
      lookupSendResult, reconcileHistory: history,
    });
    expect(await controller.send(input)).toBe(true);
    await vi.waitFor(() => expect(controller.getState()).toMatchObject({ kind: "error",
      acceptedSend: { conversationId: "conv_a", clientMessageId: "answer-client" } }));
    const [[url, options]] = request.mock.calls;
    expect(url).toBe("/api/conversations/conv_a/send");
    expect(JSON.parse(options!.body as string)).toEqual({
      content: input.content, client_msg_id: "answer-client",
      question_reply: { question_id: questionId, action: "selected", option_ids: optionIds },
    });
    expect(request).toHaveBeenCalledOnce();
    controller.dispose();
  });

  it.each([
    [409, "question_already_resolved", "question-already-resolved"],
    [409, "question_unavailable", "question-unavailable"],
    [422, "invalid_question_reply", "invalid-question-reply"],
  ] as const)("keeps rejection %s %s distinct", async (status, code, errorCode) => {
    const lookupSendResult = vi.fn();
    const controller = createChatSendController({ createUuid: () => "answer-client", lookupSendResult, reconcileHistory: history,
      openExecution: async () => { throw new ApiError("synthetic", status, { detail: { code, message: "upstream synthetic" } }); } });
    expect(await controller.send(input)).toBe(false);
    expect(controller.getState()).toMatchObject({ kind: "error", error: { code: errorCode },
      rejectedSubmission: { questionReply } });
    expect(lookupSendResult).not.toHaveBeenCalled();
    expect(JSON.stringify(controller.getState())).not.toContain("upstream synthetic");
    controller.dispose();
  });

  it("uses execution discovery and authoritative history when the gate rejects a card", async () => {
    const readActiveExecution = vi.fn(async () => null);
    const reconcileHistory = vi.fn(history);
    const controller = createChatSendController({ createUuid: () => "answer-client",
      readActiveExecution, reconcileHistory,
      openExecution: async () => { throw new ApiError("synthetic", 409, { detail: { code: "chat_execution_active" } }); } });
    expect(await controller.send(input)).toBe(false);
    expect(readActiveExecution).toHaveBeenCalledOnce();
    expect(reconcileHistory).toHaveBeenCalledExactlyOnceWith("conv_a");
    expect(controller.getState()).toMatchObject({ kind: "error", rejectedSubmission: { questionReply } });
    controller.dispose();
  });

  it("retains the same receipt identity and does not resend after an unknown transport result", async () => {
    const openExecution = vi.fn(async () => { throw new ApiError("synthetic", 0, null, "NETWORK_ERROR"); });
    const lookupSendResult = vi.fn(async (_conversationId: string, _clientMessageId: string) => {
      throw new ApiError("synthetic missing receipt", 404);
    });
    const controller = createChatSendController({ readExecution: pendingExecutionReader, openExecution, lookupSendResult,
      reconcileHistory: history, createUuid: () => "same-answer-client" });
    expect(await controller.send(input)).toBe(false);
    await vi.waitFor(() => expect(controller.getState().kind).toBe("finalization-uncertain"));
    expect(await controller.send(input)).toBe(false);
    await controller.retryFinalization();
    expect(openExecution).toHaveBeenCalledOnce();
    expect(lookupSendResult).toHaveBeenCalled();
    expect(lookupSendResult.mock.calls).toEqual(lookupSendResult.mock.calls.map(() => ["conv_a", "same-answer-client"]));
    controller.dispose();
  });
});
