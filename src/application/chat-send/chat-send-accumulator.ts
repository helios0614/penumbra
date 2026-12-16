import { findStreamQuestion, parseQuestionLine, QUESTION_MARKER } from "@/domain/message/question-preview";
import type { QuestionPreview } from "@/domain/message/question-types";
import type {
  ChatExecutionEvent,
  ChatProviderFailureCode,
} from "@/application/chat-execution";
import type { StreamingAssistantMessage } from "@/application/chat-send/chat-send-types";
import { ASSISTANT_FAILURE_PREFIXES, assistantFailureIndex, assistantFailureCode, formatAssistantFailure } from "@/domain/message/assistant-failure";
import { consumeChatControlLines, initialChatControlLines, type ChatControlLines } from "./chat-control-lines";

const THINKING_START = "[THINKING_START]";
const THINKING_END = "[THINKING_END]";
const SIMPLE_THINK_START = "[SIMPLETHINK:";
const DRIFT_START = "[DRIFT:";
const THINKING_FAMILY = "[THINKING_";
// Display filtering only. Commands remain exclusively owned/executed by AionHome.
const HIDDEN_MARKERS = [THINKING_END, "[HEART:", "[MCP:", "[MUSIC:", "[TOY:", "[CAM_CHECK]", "[查看动态:",
  "[POI_SEARCH:", "[WEBSEARCH:", "[ROUTE_PLAN:", "[Location]", "[REACTION:", "[ALARM:",
  "[REMINDER:", "[Monitor:", "[SCHEDULE_DEL:", "[SCHEDULE_LIST]", "[TODO:", "[TODO_DONE:",
  "[MEMORY_WRITE:", "<meta>"];
const CONTENT_MARKERS = [THINKING_START, SIMPLE_THINK_START, DRIFT_START, ...HIDDEN_MARKERS, THINKING_FAMILY];
const PROVIDER_FAILURE_MARKERS = [
  ...ASSISTANT_FAILURE_PREFIXES,
  "provider_request_failed", "provider_execution_failed",
] as const;

type AccumulatorMode = "content" | "thinking" | "hidden" | "meta";

export type StreamingAssistantAccumulator = {
  readonly message: StreamingAssistantMessage;
  readonly mode: AccumulatorMode;
  readonly questionSource: string | null;
  readonly questionPending: number | null;
  readonly pending: string;
  readonly providerPending: string;
  readonly bodyOnly: boolean;
  readonly controlLines: ChatControlLines;
  readonly failureText: string | null;
  readonly hiddenDepth: number;
  readonly hiddenQuote: boolean;
  readonly hiddenEscape: boolean;
  readonly hiddenReturnMode: "content" | "thinking";
  readonly metaDepth: number;
  readonly thinkingDepth: number;
  readonly thinkingMalformed: boolean;
  readonly completedThinking: string;
  readonly currentThinking: string;
  readonly driftEnabled: boolean;
  readonly driftSeen: boolean;
  readonly currentDrift: string | null;
};

export type ChatExecutionReduction = {
  readonly accumulator: StreamingAssistantAccumulator;
  readonly failure: ChatProviderFailureCode | "provider-failure" | null;
};

export function createStreamingAssistantAccumulator(
  executionId: string,
  createdAt: number,
  previewQuestions = false,
): StreamingAssistantAccumulator {
  return {
    message: {
      overlayId: `${executionId}:assistant`,
      assistantMessageId: null,
      content: "",
      thinking: null,
      simpleThink: null,
      usage: null,
      createdAt,
    },
    mode: "content",
    questionSource: previewQuestions ? "" : null,
    questionPending: null,
    pending: "",
    providerPending: "",
    bodyOnly: false,
    controlLines: initialChatControlLines,
    failureText: null,
    hiddenDepth: 0,
    hiddenQuote: false,
    hiddenEscape: false,
    hiddenReturnMode: "content",
    metaDepth: 0,
    thinkingDepth: 0,
    thinkingMalformed: false,
    completedThinking: "",
    currentThinking: "",
    driftEnabled: false,
    driftSeen: false,
    currentDrift: null,
  };
}

export function reduceChatExecutionEvent(
  accumulator: StreamingAssistantAccumulator,
  event: ChatExecutionEvent,
): ChatExecutionReduction {
  switch (event.type) {
    case "failure":
      if (accumulator.questionPending !== null) accumulator = appendQuestionStream(accumulator, "", true);
      return { accumulator: { ...accumulator, providerPending: "", message: {
        ...accumulator.message, assistantMessageId: accumulator.message.assistantMessageId ?? event.messageId,
        error: detailedError(accumulator.message.error, event.error),
      } }, failure: event.code ?? "provider-failure" };
    case "start":
      return unchanged({
        ...accumulator,
        // This is the backend feature gate, never the AI history echo setting.
        driftEnabled: event.driftEnabled === true,
        bodyOnly: event.bodyOnly === true,
        message: {
          ...accumulator.message,
          assistantMessageId: event.assistantMessageId,
        },
      });
    case "chunk":
      accumulator = accumulator.questionSource === null
        ? appendLegacyStream(accumulator, event.content)
        : appendQuestionStream(accumulator, event.content);
      return { accumulator, failure: assistantFailureCode(accumulator.failureText ?? "") };
    case "debug-summary":
      return {
        accumulator: {
          ...accumulator,
          providerPending: event.hasError ? "" : accumulator.providerPending,
          message: { ...accumulator.message, usage: event.usage, error: detailedError(accumulator.message.error, event.error) },
        },
        failure: event.hasError
          ? event.failureCode ?? "provider-failure"
          : null,
      };
    case "mcp-loading":
      return unchanged(event.messageId === accumulator.message.assistantMessageId
        ? { ...accumulator, message: { ...accumulator.message, toolPending: true } } : accumulator);
    default:
      return unchanged(accumulator);
  }
}

function appendLegacyStream(accumulator: StreamingAssistantAccumulator, chunk: string, finish = false) {
  const filtered = consumeChatControlLines(accumulator.controlLines, chunk, finish);
  accumulator = { ...accumulator, controlLines: filtered.state };
  const input = accumulator.providerPending + filtered.content;
  if (!input) return accumulator;
  if (accumulator.bodyOnly) return appendScannedChunk(accumulator, input);
  const index = accumulator.failureText === null ? assistantFailureIndex(input) : 0;
  if (index >= 0) {
    const rawFailure = (accumulator.failureText ?? "") + input.slice(index);
    const failureText = ASSISTANT_FAILURE_PREFIXES.some(prefix => rawFailure.startsWith(prefix))
      ? rawFailure : assistantFailureCode(rawFailure) ?? "";
    const next = index > 0 ? appendScannedChunk(accumulator, input.slice(0, index)) : accumulator;
    return { ...next, providerPending: "", failureText,
      message: { ...next.message, error: formatAssistantFailure(failureText) } };
  }
  const providerPending = finish ? "" : retainedMarkerPrefix(input, PROVIDER_FAILURE_MARKERS);
  return {
    ...appendScannedChunk(accumulator, input.slice(0, input.length - providerPending.length)),
    providerPending,
  };
}

/** Buffer only a candidate at an original line boundary. A following line can
 * extend its Markdown paragraph (or turn it into a heading), so leave that
 * decision reversible until the next line ends or the source closes. */
function appendQuestionStream(accumulator: StreamingAssistantAccumulator, chunk: string, finish = false): StreamingAssistantAccumulator {
  const previous = accumulator.questionSource!;
  const source = previous + chunk;
  let offset = accumulator.questionPending ?? previous.length;
  const pending = accumulator.questionPending;
  accumulator = { ...accumulator, questionSource: source, questionPending: null };
  if (accumulator.failureText !== null) return appendLegacyStream(accumulator, source.slice(offset));
  const markers = /(?:^|(?<=[\r\n]))\[QUESTION:/gu;
  const tail = source.slice(-QUESTION_MARKER.length);
  const bracket = tail.lastIndexOf("[");
  const tailStart = source.length - tail.length + bracket;
  const partial = bracket >= 0 && QUESTION_MARKER.startsWith(tail.slice(bracket)) &&
    (tailStart === 0 || /[\r\n]/u.test(source[tailStart - 1])) ? tailStart : source.length;
  while (offset < source.length) {
    markers.lastIndex = offset;
    const start = Math.min(markers.exec(source)?.index ?? source.length, partial < offset ? source.length : partial);
    if (start > offset) accumulator = appendLegacyStream(accumulator, source.slice(offset, start));
    if (start === source.length) break;
    if (accumulator.mode !== "content" || accumulator.failureText !== null ||
        (start !== pending && !findStreamQuestion(source.slice(0, start + QUESTION_MARKER.length), start))) {
      offset = start + Math.min(QUESTION_MARKER.length, source.length - start);
      accumulator = appendLegacyStream(accumulator, source.slice(start, offset));
      continue;
    }
    const line = questionLineBounds(source, start);
    const text = source.slice(start, line.end);
    const complete = parseQuestionLine(text);
    if (!finish && ((!line.terminated && !text.includes("]")) || (complete && !line.contextComplete))) {
      return { ...accumulator, questionPending: start };
    }
    const candidate = complete ? findStreamQuestion(source.slice(0, line.contextEnd), start) : undefined;
    accumulator = candidate && "question" in candidate
      ? appendLiteralQuestion(accumulator, text, candidate.question)
      : appendLegacyStream(accumulator, text);
    offset = line.end;
  }
  return accumulator;
}

function questionLineBounds(source: string, start: number) {
  const newline = /\r\n?|\n/gu;
  newline.lastIndex = start;
  const lineEnd = newline.exec(source);
  const end = lineEnd?.index ?? source.length;
  const nextEnd = lineEnd ? newline.exec(source) : null;
  const contextEnd = nextEnd ? newline.lastIndex : source.length;
  return { end, terminated: !!lineEnd, contextComplete: !!nextEnd, contextEnd };
}

function appendLiteralQuestion(accumulator: StreamingAssistantAccumulator, text: string, question: QuestionPreview) {
  const start = accumulator.message.content.length;
  const range = { start, end: start + question.range.end - question.range.start };
  return {
    ...accumulator,
    controlLines: consumeChatControlLines(accumulator.controlLines, text).state,
    message: {
      ...accumulator.message,
      content: accumulator.message.content + text,
      questionPreview: accumulator.message.questionPreview ?? { ...question, range },
    },
  };
}

export function streamingAssistantMessage(accumulator: StreamingAssistantAccumulator): StreamingAssistantMessage {
  const { questionSource, questionPending } = accumulator;
  if (questionSource === null || questionPending === null) return accumulator.message;
  const { end } = questionLineBounds(questionSource, questionPending);
  const text = questionSource.slice(questionPending, end);
  if (!parseQuestionLine(text)) return accumulator.message;
  const candidate = findStreamQuestion(questionSource, questionPending);
  if (!candidate || !("question" in candidate)) return appendLegacyStream(accumulator, questionSource.slice(questionPending)).message;
  return appendLegacyStream(appendLiteralQuestion(accumulator, text, candidate.question), questionSource.slice(end)).message;
}

export function appendAssistantChunk(
  accumulator: StreamingAssistantAccumulator,
  chunk: string,
): StreamingAssistantAccumulator {
  const filtered = consumeChatControlLines(accumulator.controlLines, chunk);
  return appendScannedChunk({ ...accumulator, controlLines: filtered.state }, filtered.content);
}

function appendScannedChunk(
  accumulator: StreamingAssistantAccumulator,
  chunk: string,
): StreamingAssistantAccumulator {
  let input = accumulator.pending + chunk;
  let { mode, hiddenDepth, hiddenQuote, hiddenEscape, hiddenReturnMode, metaDepth,
    thinkingDepth, thinkingMalformed, completedThinking, currentThinking, driftSeen, currentDrift } = accumulator;
  let { content, simpleThink } = accumulator.message;
  const emit = (text: string) => {
    if (mode === "content") content += text;
    else if (mode === "thinking" && !thinkingMalformed) currentThinking += text;
  };

  while (input.length > 0) {
    if (mode === "hidden") {
      let index = 0;
      for (; index < input.length; index += 1) {
        const character = input[index];
        // Only a complete, flat DRIFT can be previewed. Nested/quoted brackets
        // remain isolated and await the existing authoritative HTTP projection.
        if (character === "[" || (character === "]" && (hiddenQuote || hiddenDepth > 1))) currentDrift = null;
        if (hiddenEscape) { hiddenEscape = false; continue; }
        if (hiddenQuote && character === "\\") { hiddenEscape = true; continue; }
        if (character === '"') hiddenQuote = !hiddenQuote;
        if (!hiddenQuote) {
          if (character === "[") hiddenDepth += 1;
          if (character === "]" && --hiddenDepth === 0) {
            if (currentDrift && accumulator.driftEnabled) simpleThink = currentDrift;
            currentDrift = null;
            index += 1;
            mode = hiddenReturnMode;
            break;
          }
        }
        if (currentDrift !== null) currentDrift += character;
      }
      input = input.slice(index);
      continue;
    }
    if (mode === "meta") {
      const marker = firstMarker(input, ["<meta>", "</meta>"]);
      if (marker === null) { input = retainedMarkerPrefix(input, ["<meta>", "</meta>"]); break; }
      metaDepth += marker.value === "<meta>" ? 1 : -1;
      input = input.slice(marker.index + marker.value.length);
      if (metaDepth === 0) mode = hiddenReturnMode;
      continue;
    }

    const marker = firstMarker(input, CONTENT_MARKERS);
    if (marker === null) {
      const retained = retainedMarkerPrefix(input, CONTENT_MARKERS);
      emit(input.slice(0, input.length - retained.length));
      input = retained;
      break;
    }
    emit(input.slice(0, marker.index));
    input = input.slice(marker.index);
    // Wait for a split START/END before classifying a known but malformed tag.
    if (marker.value === THINKING_FAMILY && [THINKING_START, THINKING_END].some(value => value.startsWith(input))) break;
    const malformedStart = input.startsWith("[THINKING_START");
    input = input.slice(marker.value.length);
    if (marker.value === THINKING_START || marker.value === THINKING_FAMILY) {
      if (mode === "content") {
        thinkingDepth = 1;
        currentThinking = "";
        thinkingMalformed = marker.value === THINKING_FAMILY;
      } else {
        if (marker.value === THINKING_START || malformedStart) thinkingDepth += 1;
        thinkingMalformed = true;
        currentThinking = "";
      }
      mode = "thinking";
    } else if (marker.value === THINKING_END) {
      if (mode === "thinking" && --thinkingDepth === 0) {
        if (!thinkingMalformed && currentThinking.trim()) {
          completedThinking = joinThinking(completedThinking, currentThinking.trim());
        }
        currentThinking = "";
        thinkingMalformed = false;
        mode = "content";
      }
    } else {
      hiddenReturnMode = mode;
      if (marker.value === "<meta>") {
        mode = "meta";
        metaDepth = 1;
      } else if (!marker.value.endsWith("]")) {
        const drift = marker.value === DRIFT_START || marker.value === SIMPLE_THINK_START;
        currentDrift = drift && mode === "content" && !driftSeen ? "" : null;
        if (drift && mode === "content") driftSeen = true;
        mode = "hidden";
        hiddenDepth = 1;
        hiddenQuote = false;
        hiddenEscape = false;
      }
    }
  }

  return {
    ...accumulator,
    message: { ...accumulator.message, content, simpleThink,
      thinking: joinThinking(completedThinking, thinkingMalformed ? "" : currentThinking.trim()) || null },
    mode, pending: input, hiddenDepth, hiddenQuote, hiddenEscape, hiddenReturnMode, metaDepth,
    thinkingDepth, thinkingMalformed, completedThinking, currentThinking, driftSeen, currentDrift,
  };
}

export function flushAssistantAccumulator(
  accumulator: StreamingAssistantAccumulator,
): StreamingAssistantAccumulator {
  if (accumulator.questionPending !== null) accumulator = appendQuestionStream(accumulator, "", true);
  if (accumulator.questionSource !== null) {
    accumulator = appendLegacyStream(accumulator, "", true);
    // At EOF an otherwise ambiguous opening bracket remains ordinary prose.
    const message = accumulator.mode === "content" && accumulator.pending === "["
      ? { ...accumulator.message, content: accumulator.message.content + "[" } : accumulator.message;
    return { ...accumulator, message, pending: "", providerPending: "" };
  }
  const filtered = consumeChatControlLines(accumulator.controlLines, "", true);
  const remainder = accumulator.failureText === null ? accumulator.providerPending + filtered.content : "";
  accumulator = appendScannedChunk({ ...accumulator, controlLines: filtered.state }, remainder);
  // Keep legitimate open Thinking as temporary output for PR7-A recovery, but
  // never synthesize a closing tag or flush an incomplete control prefix.
  return { ...accumulator, pending: "", providerPending: "" };
}

/** Filter persisted Thinking at presentation only; receipt values stay intact. */
export function filterThinkingDisplay(content: string | null): string | null {
  if (!content) return content;
  const initial = createStreamingAssistantAccumulator("display-thinking", 0);
  return flushAssistantAccumulator(appendAssistantChunk({ ...initial, mode: "thinking", thinkingDepth: 1 }, content)).message.thinking;
}

function joinThinking(complete: string, current: string): string {
  return complete && current ? complete + "\n\n" + current : complete || current;
}

function firstMarker(
  input: string,
  markers: readonly string[],
): { readonly index: number; readonly value: string } | null {
  let match: { readonly index: number; readonly value: string } | null = null;
  for (const marker of markers) {
    const index = input.indexOf(marker);
    if (index >= 0 && (match === null || index < match.index)) {
      match = { index, value: marker };
    }
  }
  return match;
}

function retainedMarkerPrefix(
  input: string,
  markers: readonly string[],
): string {
  const maxLength = Math.min(
    input.length,
    Math.max(...markers.map((marker) => marker.length - 1)),
  );
  for (let length = maxLength; length > 0; length -= 1) {
    const suffix = input.slice(-length);
    if (markers.some((marker) => marker.startsWith(suffix))) {
      return suffix;
    }
  }
  return "";
}

function unchanged(
  accumulator: StreamingAssistantAccumulator,
): ChatExecutionReduction {
  return { accumulator, failure: null };
}

function detailedError(previous: string | undefined, next: string | undefined): string | undefined {
  return next && (!previous || next.includes("\n")) ? next : previous;
}
