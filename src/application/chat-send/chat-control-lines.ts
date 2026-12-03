// Habit controls are standalone lines. Keep Markdown examples and inline mentions as prose.
const controlPrefixes = ["HABIT_QUERY", "HABIT_WRITE", "HABIT_CANCEL"].flatMap(name =>
  [`[${name}]`, `[${name}:`],
);

export type ChatControlLines = {
  readonly pendingLine: string | null;
  readonly fence: string | null;
};

export const initialChatControlLines: ChatControlLines = { pendingLine: "", fence: null };

function classifyLine(text: string): "prefix" | "control" | "text" {
  const marker = controlPrefixes.find(prefix => text.startsWith(prefix));
  if (!marker) return controlPrefixes.some(prefix => prefix.startsWith(text)) ? "prefix" : "text";
  if (marker.endsWith("]")) return text.slice(marker.length).trim() ? "text" : "control";
  let depth = 1;
  let quoted = false;
  let escaped = false;
  for (let index = marker.length; index < text.length; index += 1) {
    const char = text[index];
    if (escaped) { escaped = false; continue; }
    if (char === "\\") { escaped = true; continue; }
    if (char === '"') { quoted = !quoted; continue; }
    if (quoted) continue;
    if (char === "[") depth += 1;
    if (char === "]" && --depth === 0) return text.slice(index + 1).trim() ? "text" : "control";
  }
  // The producer discards unterminated controls at the line boundary.
  return "control";
}

/** Keep only a possible control or fence line pending; ordinary lines stream immediately. */
export function consumeChatControlLines(state: ChatControlLines, chunk: string, finish = false) {
  let { pendingLine, fence } = state;
  let content = "";
  const segments = chunk.split("\n");
  segments.forEach((part, index) => {
    const newline = index < segments.length - 1;
    if (pendingLine === null) {
      content += part + (newline ? "\n" : "");
      if (newline) pendingLine = "";
      return;
    }
    const line: string = pendingLine + part;
    const head = line.replace(/^ {0,3}/, "");
    const delimiter = /^(\x60{3,}|~{3,})(.*)$/.exec(head.trimEnd());
    const kind = fence ? "text" : classifyLine(head);
    const hold = !head || delimiter || /^(?:\x60{1,2}|~{1,2})$/.test(head) || kind !== "text";
    if (!newline && !finish && hold) {
      pendingLine = line;
      return;
    }
    if (delimiter) {
      const [, marker, trailing] = delimiter;
      if (!fence) fence = marker;
      else if (marker.startsWith(fence) && !trailing.trim()) fence = null;
      content += line + (newline ? "\n" : "");
    } else if (kind !== "control" && !(kind === "prefix" && finish && !newline && head.startsWith("[HABIT"))) {
      content += line + (newline ? "\n" : "");
    }
    pendingLine = newline ? "" : null;
  });
  return { content, state: { pendingLine, fence } };
}
