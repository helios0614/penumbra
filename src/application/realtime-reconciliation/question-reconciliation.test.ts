import { afterEach, describe, expect, it, vi } from "vitest";
import { createMessageHistoryState } from "@/application/message-history";
import { mapMessage } from "@/domain/message";
import { messageWire } from "@/test-fixtures/main-chat-wire";
import { optionIds, questionMessageWire, responseMessageId } from "@/test-fixtures/question-wire";
import type { ApiRequestOptions } from "@/lib/api";
import { invalidatedQuestionAnchors, readQuestionAnchor, type QuestionRefresh } from "./question-reconciliation";

const owner = "conv_a";
const anchor = "assistant-a";
const messageCreated = { type: "message-created", conversationId: owner, messageId: responseMessageId } as const;
const newest = () => createMessageHistoryState(owner, [mapMessage(messageWire({ id: "latest", created_at: 30 }))]);
const older = (state: Parameters<typeof questionMessageWire>[0] = "pending") =>
  createMessageHistoryState(owner, [mapMessage(questionMessageWire(state))]);

async function readInvalidatedQuestions(
  previous: ReturnType<typeof older>, incoming: ReturnType<typeof newest>, refresh: QuestionRefresh, options: ApiRequestOptions,
) {
  const freshIds = new Set(incoming.messages.map(({ id }) => id));
  const retained = { ...incoming, messages: [...previous.messages.filter(({ id }) => !freshIds.has(id)), ...incoming.messages] };
  const anchors = invalidatedQuestionAnchors(previous, retained, refresh);
  return new Map(await Promise.all(anchors.map(async message =>
    [message.id, await readQuestionAnchor(message, false, options)] as const)));
}

function serve(wire: Record<string, unknown> | null) {
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => wire
    ? new Response(JSON.stringify(wire), { headers: { "content-type": "application/json" } })
    : new Response(null, { status: 404 }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("targeted authority for already loaded historical QUESTION cards", () => {
  it.each(["selected", "skipped", "continued_without_selection"] as const)("reads %s from an older loaded anchor even before its response ID is known", async state => {
    const signal = new AbortController().signal;
    const request = serve(questionMessageWire(state));
    const result = await readInvalidatedQuestions(older(), newest(), messageCreated, { signal });
    expect(request).toHaveBeenCalledExactlyOnceWith("/api/messages/assistant-a/public", expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(result.get(anchor)?.question).toMatchObject({ state, responseMessageId,
      ...(state === "selected" ? { selectedOptionIds: optionIds } : {}) });
  });

  it.each(["message-updated", "message-deleted"] as const)("turns a card read-only after %s of its known answer", async type => {
    serve(questionMessageWire("inactive"));
    const result = await readInvalidatedQuestions(older("selected"), newest(), { ...messageCreated, type }, {});
    expect(result.get(anchor)?.question).toMatchObject({ state: "inactive" });
  });

  it("handles an edited source and a source deleted while offline", async () => {
    serve(messageWire());
    const edit = await readInvalidatedQuestions(older("selected"), newest(), { ...messageCreated, type: "message-updated", messageId: anchor }, {});
    expect(edit.get(anchor)?.question).toBeUndefined();
    serve(null);
    const reconnect = await readInvalidatedQuestions(older("selected"), newest(), "all", {});
    expect(reconnect.get(anchor)).toBeNull();
  });

  it("uses the same targeted read after an ordinary local Send", async () => {
    const request = serve(questionMessageWire("continued_without_selection"));
    const done = await readInvalidatedQuestions(older(), newest(), "pending", {});
    expect(done.get(anchor)?.question?.state).toBe("continued_without_selection");
    expect(request).toHaveBeenCalledOnce();
  });

  it("does not re-read already refreshed cards, another conversation, or the deleted source", async () => {
    const request = serve(questionMessageWire("selected"));
    expect((await readInvalidatedQuestions(older(), older("selected"), messageCreated, {})).size).toBe(0);
    expect((await readInvalidatedQuestions(older(), newest(), { ...messageCreated, conversationId: "other" }, {})).size).toBe(0);
    expect((await readInvalidatedQuestions(older(), newest(), { ...messageCreated, type: "message-deleted", messageId: anchor }, {})).size).toBe(0);
    expect(request).not.toHaveBeenCalled();
  });

  it("rejects a cross-conversation response and aborts in-flight requests through the existing signal", async () => {
    serve({ ...questionMessageWire(), conv_id: "other" });
    await expect(readInvalidatedQuestions(older(), newest(), messageCreated, {})).rejects.toThrow("identity");
    const controller = new AbortController();
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockImplementation(async (_, init) => new Promise((_, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal!.reason), { once: true });
    })));
    const operation = readInvalidatedQuestions(older(), newest(), messageCreated, { signal: controller.signal });
    controller.abort();
    await expect(operation).rejects.toThrow();
  });
});
