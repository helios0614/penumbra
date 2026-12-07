import { parseChatMarkdown } from "@/lib/chat-markdown";
import { distinctQuestionLabels, isQuestionField, readableQuestion } from "./question-mappers";
import type { QuestionPreview } from "./question-types";

export const QUESTION_MARKER = "[QUESTION:";

export function parseQuestionLine(line: string): Pick<QuestionPreview, "title" | "labels"> | undefined {
  const candidate = line.replace(/[ \t]+$/u, "");
  if (!candidate.startsWith(QUESTION_MARKER) || !candidate.endsWith("]")) return;
  const [type, title, ...labels] = candidate.slice(QUESTION_MARKER.length, -1).split("|").map(field => field.trim());
  if ((type === "single" || type === "multiple") && isQuestionField(title, 120) &&
      labels.length >= 2 && labels.length <= 6 && labels.every(label => isQuestionField(label, 60)) &&
      distinctQuestionLabels(labels) && !/[\x00-\x1f\x7f-\x9f\u2028\u2029\ufeff]/u.test(candidate)) {
    return { title, labels };
  }
}

type StreamCandidate = { readonly question: QuestionPreview } | { readonly openStart: number };

export function findStreamQuestion(content: string, sourceStart?: number): StreamCandidate | undefined {
  if (!content.includes("[")) return;
  const lastLineStart = Math.max(content.lastIndexOf("\n"), content.lastIndexOf("\r")) + 1;
  const tail = content.slice(lastLineStart);
  const openCandidate = tail !== "" &&
    (QUESTION_MARKER.startsWith(tail) || (tail.startsWith(QUESTION_MARKER) && !tail.includes("]")));
  if (!content.includes(QUESTION_MARKER) && !openCandidate) return;

  const privateTags: string[] = [];
  for (const node of parseChatMarkdown(content).children) {
    const pos = node.position;
    if (node.type === "paragraph" && pos?.start.column === 1 && pos.start.line === pos.end.line &&
        pos.start.offset !== undefined && pos.end.offset !== undefined && !privateTags.length &&
        (sourceStart === undefined || sourceStart === pos.start.offset)) {
      const start = pos.start.offset;
      const end = pos.end.offset;
      const line = content.slice(start, end);
      const question = parseQuestionLine(line);
      if (question) return { question: { ...question, range: { start, end } } };
      if (openCandidate && start === lastLineStart) return { openStart: start };
    }
    const html = node.type === "html" ? [node] : node.type === "paragraph" ? node.children.filter(child => child.type === "html") : [];
    for (const part of html) {
      for (const [, close, kind] of part.value.matchAll(/<(\/?)(think|thinking)>/gi)) {
        if (!close) privateTags.push(kind.toLowerCase());
        else if (privateTags[privateTags.length - 1] === kind.toLowerCase()) privateTags.pop();
      }
    }
  }
}

/** Keep IDs and activation out of provisional stream content. */
export function projectStreamQuestion(
  content: string,
  phase: "live" | "settled" | "stopped",
  admitted?: QuestionPreview | null,
): { readonly content: string; readonly preview?: QuestionPreview } {
  const candidate = phase === "stopped" ? findStreamQuestion(content) : admitted ? { question: admitted } : undefined;
  if (candidate && "question" in candidate) {
    const question = candidate.question;
    const { start, end } = question.range;
    const readable = readableQuestion(question.title, question.labels);
    const display = content.slice(0, start) + readable + content.slice(end);
    return phase === "live"
      ? { content: display, preview: { ...question, range: { start, end: start + readable.length } } }
      : { content: display };
  }
  if (candidate && "openStart" in candidate) {
    return { content: content.slice(0, candidate.openStart) };
  }
  return { content };
}
