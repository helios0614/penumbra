import type { MessageHistoryState } from "@/application/message-history";
import type { RealtimeEvent } from "@/application/realtime";
import { readMessageWindow, readPublicMessage, type Message } from "@/domain/message";
import { ApiError, type ApiRequestOptions } from "@/lib/api";
import { RealtimeReconciliationContractError } from "./realtime-reconciliation-types";

export type QuestionRefresh = "pending" | "all" | RealtimeEvent;

/** Invalidate only retained anchors the authoritative read did not replace.
 * A new user message can settle a pending card whose answer identity is unknown.
 */
export function invalidatedQuestionAnchors(
  previous: MessageHistoryState,
  retained: MessageHistoryState,
  refresh: QuestionRefresh | undefined,
): readonly Message[] {
  if (!refresh) return [];
  const oldCards = new Set(previous.messages.filter(message => message.question));
  if (!oldCards.size) return [];
  return retained.messages.filter(message => {
    const question = message.question;
    if (!question || !oldCards.has(message)) return false;
    if (refresh === "all") return true;
    if (refresh === "pending") return question.state === "pending";
    if (refresh.type !== "message-created" && refresh.type !== "message-updated" && refresh.type !== "message-deleted") return false;
    if (refresh.conversationId !== previous.conversationId) return false;
    if (refresh.type === "message-deleted" && refresh.messageId === message.id) return false;
    return question.state === "pending" || message.id === refresh.messageId ||
      ("responseMessageId" in question && question.responseMessageId === refresh.messageId);
  });
}

export async function readQuestionAnchor(anchor: Message, windowed: boolean, options: ApiRequestOptions): Promise<Message | null> {
  const { id, conversationId, question: _previousQuestion, ...display } = anchor;
  try {
    const message = windowed
      ? (await readMessageWindow(conversationId, { anchorId: id, beforeLimit: 0, afterLimit: 0 }, options)).messages[0]
      : await readPublicMessage(id, options);
    if (message?.id !== id || message.conversationId !== conversationId) {
      throw new RealtimeReconciliationContractError("Question anchor response violates its identity");
    }
    // The legacy point response can omit window decorations. The old question
    // was excluded above because absence in the new response removes the card.
    return { ...display, ...message };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}
