import { chatTraceIdentity, traceChat, type TimelineIdentity } from "@/lib/chat-timeline";
import { debugExecution, observeDebugStream, observeDebugHttpError, streamErrorObserver } from "@/application/chat-system-log/chat-system-log-client";
import { projectDiagnostic, record } from "@/application/chat-system-log/chat-system-log-projection";
import type { LogContext } from "@/application/chat-system-log/chat-system-log-types";
import {
  mapChatExecutionEvent,
  mapDuplicateSendAcknowledgement,
} from "@/application/chat-execution/chat-execution-events";
import {
  mapRegenerateQuery,
  mapSendMessageRequest,
} from "@/application/chat-execution/chat-execution-request";
import {
  ChatExecutionContractError,
  type ChatExecutionEvent,
  type ChatExecutionRequestOptions,
  type ChatExecutionStream,
  type RegenerateInput,
  type SendExecutionResult,
  type SendMessageInput,
} from "@/application/chat-execution/chat-execution-types";
import { openApiStream } from "@/lib/api";
import { parseSseJsonData, parseSseStream } from "@/lib/sse";

const DUPLICATE_ACKNOWLEDGEMENT_MAX_BYTES = 64 * 1024;

export async function openSendExecution(
  conversationId: string,
  input: SendMessageInput,
  options?: ChatExecutionRequestOptions,
): Promise<SendExecutionResult> {
  const path = chatExecutionPath(conversationId, "send");
  const body = mapSendMessageRequest(input);
  const debug = debugExecution(conversationId, "send", input.clientMessageId ?? undefined);
  try {
    const headers = new Headers(options?.headers);
    headers.set("X-Aion-Question-Version", "1");
    headers.set("X-Aion-Generation-Error-Version", "1");
    Object.entries(debug.headers).forEach(([key, value]) => headers.set(key, value));
    const response = await openApiStream(path, {
      // Main preparation (and proxies waiting for the first SSE byte) has no
      // bounded header deadline. A client timeout cannot cancel persisted work.
      timeoutMs: 0,
      streamIdleTimeoutMs: 120_000,
      ...options,
      method: "POST",
      body,
      headers,
    });
    traceChat("http.headers", chatTraceIdentity(options?.signal));
    const mediaType = normalizeMediaType(response.contentType);

    if (mediaType === "text/event-stream") {
      return streamResult(response.body, debug.context, debug.finish, chatTraceIdentity(options?.signal));
    }
    if (mediaType === "application/json") {
      const acknowledgement = await readLimitedJsonBody(response.body);
      debug.finish();
      return mapDuplicateSendAcknowledgement(acknowledgement);
    }

    await cancelUnreadBody(response.body);
    throw new ChatExecutionContractError(
      "Chat send response has a missing or unsupported media type",
    );
  } catch (error) { observeDebugHttpError(error, debug.context); debug.finish(); throw error; }
}

export async function openRegenerateExecution(
  conversationId: string,
  messageId: string,
  input: RegenerateInput = {},
  options?: ChatExecutionRequestOptions,
): Promise<ChatExecutionStream> {
  const path = regenerateExecutionPath(conversationId, messageId);
  const query = mapRegenerateQuery(input);
  const debug = debugExecution(conversationId, "regenerate", undefined, messageId);
  try {
    const headers = new Headers(options?.headers);
    headers.set("X-Aion-Question-Version", "1");
    headers.set("X-Aion-Generation-Error-Version", "1");
    Object.entries(debug.headers).forEach(([key, value]) => headers.set(key, value));
    const response = await openApiStream(path, {
      timeoutMs: 0,
      streamIdleTimeoutMs: 120_000,
      ...options,
      method: "POST",
      query,
      body: undefined,
      headers,
    });

    traceChat("http.headers", chatTraceIdentity(options?.signal));
    if (normalizeMediaType(response.contentType) === "text/event-stream") {
      return streamResult(response.body, debug.context, debug.finish, chatTraceIdentity(options?.signal));
    }

    await cancelUnreadBody(response.body);
    throw new ChatExecutionContractError(
      "Chat regenerate response has a missing or unsupported media type",
    );
  } catch (error) { observeDebugHttpError(error, debug.context); debug.finish(); throw error; }
}

function chatExecutionPath(
  conversationId: string,
  operation: "send",
): string {
  if (
    typeof conversationId !== "string" ||
    conversationId.trim().length === 0
  ) {
    throw new ChatExecutionContractError(
      "Chat execution conversation ID must be a non-empty string",
    );
  }

  return `/api/conversations/${encodeURIComponent(conversationId)}/${operation}`;
}

function regenerateExecutionPath(
  conversationId: string,
  messageId: string,
): string {
  if (
    typeof conversationId !== "string" ||
    conversationId.trim().length === 0 ||
    typeof messageId !== "string" ||
    messageId.trim().length === 0
  ) {
    throw new ChatExecutionContractError(
      "Chat regenerate conversation and target IDs must be non-empty strings",
    );
  }

  return `/api/conversations/${encodeURIComponent(conversationId)}` +
    `/messages/${encodeURIComponent(messageId)}/regenerate`;
}

function streamResult(body: ReadableStream<Uint8Array>, context: LogContext, finish: () => void, trace?: TimelineIdentity): ChatExecutionStream {
  return {
    kind: "stream",
    events: mapChatExecutionStream(body, context, finish, trace),
  };
}

async function* mapChatExecutionStream(
  body: ReadableStream<Uint8Array>,
  context: LogContext,
  finish: () => void,
  trace?: TimelineIdentity,
): AsyncGenerator<ChatExecutionEvent, void, void> {
  const errorSuffix = streamErrorObserver(context);
  try {
    for await (const frame of parseSseStream(body)) {
      traceChat("sse.frame", trace, { size: frame.data.length });
      const input = parseSseJsonData(frame);
      traceChat("sse.json", trace);
      try { observeDebugStream(input, context); errorSuffix(input); } catch { /* Observation is optional. */ }
      traceChat("sse.observed", trace);
      const row = record(input);
      if (row?.type === "debug") {
        if (typeof row.msg_id !== "string" || !row.msg_id.trim()) { yield { type: "unknown", rawType: "debug" }; continue; }
        let usage = null;
        try { usage = projectDiagnostic(row)?.usage ?? null; } catch { /* Optional detail failure is isolated. */ }
        const event = mapChatExecutionEvent({ ...row, model: typeof row.model === "string" ? row.model : "", has_error: row.has_error === true, usage }, frame.event);
        traceChat("sse.mapped", trace, { event: event.type });
        yield event;
      } else {
        const event = mapChatExecutionEvent(input, frame.event);
        traceChat("sse.mapped", trace, { event: event.type });
        yield event;
      }
    }
  } catch (error) { observeDebugHttpError(error, context); throw error; }
  finally { traceChat("sse.end", trace); finish(); }
}

function normalizeMediaType(contentType: string | null): string | null {
  if (contentType === null) {
    return null;
  }

  const separator = contentType.indexOf(";");
  const mediaType = (separator < 0
    ? contentType
    : contentType.slice(0, separator)
  )
    .trim()
    .toLowerCase();

  return mediaType || null;
}

async function readLimitedJsonBody(
  body: ReadableStream<Uint8Array>,
): Promise<unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let byteLength = 0;
  let text = "";
  let reachedEof = false;
  let failure: unknown;

  try {
    while (true) {
      const result = await reader.read();
      if (result.done) {
        reachedEof = true;
        break;
      }

      byteLength += result.value.byteLength;
      if (byteLength > DUPLICATE_ACKNOWLEDGEMENT_MAX_BYTES) {
        throw new ChatExecutionContractError(
          "Duplicate send acknowledgement exceeds the safe body limit",
        );
      }

      text += decodeJsonBytes(decoder, result.value, true);
    }

    text += decodeJsonBytes(decoder, undefined, false);
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new ChatExecutionContractError(
        "Duplicate send acknowledgement is not valid JSON",
      );
    }
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    if (!reachedEof) {
      try {
        await reader.cancel(failure);
      } catch {
        // Preserve the primary transport or contract error.
      }
    }
    reader.releaseLock();
  }
}

function decodeJsonBytes(
  decoder: TextDecoder,
  chunk: Uint8Array | undefined,
  stream: boolean,
): string {
  try {
    return chunk === undefined
      ? decoder.decode()
      : decoder.decode(chunk, { stream });
  } catch {
    throw new ChatExecutionContractError(
      "Duplicate send acknowledgement is not valid UTF-8",
    );
  }
}

async function cancelUnreadBody(
  body: ReadableStream<Uint8Array>,
): Promise<void> {
  try {
    await body.cancel(
      new DOMException("Unsupported Chat response body", "AbortError"),
    );
  } catch {
    // Media type mismatch remains the actionable contract error.
  }
}
