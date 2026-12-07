import { parseChatMarkdown } from "@/lib/chat-markdown";
import type { QuestionBlock, QuestionReply, QuestionResponse } from "./question-types";

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const reserved = /[\x00-\x1f\x7f-\x9f\[\]\\|\u2028\u2029\ud800-\udfff\ufeff]/u;
const markdownPunctuation = /[!-/:-@\[-`{-~]/g;

export function isQuestionId(value: unknown): value is string {
  return typeof value === "string" && uuidV4.test(value);
}

export function isQuestionField(value: unknown, limit: number): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim() &&
    [...value].length <= limit && !reserved.test(value);
}

export function distinctQuestionLabels(labels: readonly string[]) {
  return new Set(labels.map(label => label.normalize("NFC"))).size === labels.length;
}

export function questionOptionIds(value: unknown): string[] | undefined {
  return Array.isArray(value) && value.length >= 1 && value.length <= 6 &&
    Array.from(value).every(isQuestionId) && new Set(value).size === value.length ? [...value] : undefined;
}

export function readableQuestion(title: string, labels: readonly string[]): string {
  const literal = (text: string) => text.replace(markdownPunctuation, "\\$&");
  return `问题：${literal(title)}\n选项：${labels.map(literal).join("、")}`;
}

export function mapQuestionBlock(value: unknown, content: string): QuestionBlock | undefined {
  if (!Array.isArray(value) || value.length !== 1) return;
  const item = value[0];
  if (!isRecord(item) || !isQuestionId(item.question_id) || !isQuestionField(item.title, 120) ||
      (item.type !== "single" && item.type !== "multiple") || !Array.isArray(item.options) ||
      item.options.length < 2 || item.options.length > 6) return;
  const options: { optionId: string; label: string }[] = [];
  for (const option of item.options) {
    if (!isRecord(option) || !isQuestionId(option.option_id) || !isQuestionField(option.label, 60)) return;
    options.push({ optionId: option.option_id, label: option.label });
  }
  const ids = options.map(option => option.optionId);
  const labels = options.map(option => option.label);
  if (new Set(ids).size !== ids.length || !distinctQuestionLabels(labels)) return;
  const range = item.range_utf16;
  if (!isRecord(range) || typeof range.start !== "number" || typeof range.end !== "number" ||
      !Number.isSafeInteger(range.start) || !Number.isSafeInteger(range.end) ||
      range.start < 0 || range.end > content.length || range.start >= range.end ||
      content.slice(range.start, range.end) !== readableQuestion(item.title, labels)) return;
  // An exact slice can also occur inside a fence or quote. Replace only a full
  // top-level paragraph from the original, unnormalized HTTP body.
  if (!parseChatMarkdown(content).children.some(node => node.type === "paragraph" &&
      node.position?.start.offset === range.start && node.position?.end.offset === range.end)) return;
  const base = { questionId: item.question_id, type: item.type, title: item.title, options,
    range: { start: range.start, end: range.end } } as const;
  const state = item.state;
  if (state === "pending" || state === "inactive") {
    return item.response_message_id === undefined && item.selected_option_ids === undefined
      ? { ...base, state } : undefined;
  }
  const responseMessageId = item.response_message_id;
  if (typeof responseMessageId !== "string" || !responseMessageId.trim()) return;
  if (state === "skipped" || state === "continued_without_selection") {
    return item.selected_option_ids === undefined ? { ...base, state, responseMessageId } : undefined;
  }
  const selectedOptionIds = questionOptionIds(item.selected_option_ids);
  if (state !== "selected" || !selectedOptionIds || (item.type === "single" && selectedOptionIds.length !== 1)) return;
  if (!selectedOptionIds.every((id, index) => ids.filter(id => selectedOptionIds.includes(id))[index] === id)) return;
  return { ...base, state, responseMessageId, selectedOptionIds };
}

export function mapQuestionResponse(value: unknown): QuestionResponse | undefined {
  if (!isRecord(value) || !isQuestionId(value.question_id) ||
      typeof value.assistant_message_id !== "string" || !value.assistant_message_id.trim()) return;
  const base = { assistantMessageId: value.assistant_message_id, questionId: value.question_id };
  if (value.action === "selected") {
    const optionIds = questionOptionIds(value.option_ids);
    return optionIds ? { ...base, action: value.action, optionIds } : undefined;
  }
  if ((value.action === "skipped" || value.action === "continued_without_selection") && value.option_ids === undefined) {
    return { ...base, action: value.action };
  }
}

export function questionReplyPreview(block: QuestionBlock, reply: QuestionReply): string {
  const title = block.title.replace(/[？?。！!]+$/u, "") || block.title;
  if (reply.action === "skipped") return `${title}这个问题，我先跳过。`;
  const labels = block.options.filter(option => reply.optionIds.includes(option.optionId)).map(option => option.label);
  const names = labels.length > 1 ? [labels.slice(0, -1).join("、"), labels[labels.length - 1]].join("和") : labels[0];
  return `关于${title}，我选${names}。`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
