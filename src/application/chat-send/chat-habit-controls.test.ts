import { describe, expect, it } from "vitest";
import {
  createStreamingAssistantAccumulator,
  flushAssistantAccumulator,
  reduceChatExecutionEvent,
} from "./chat-send-accumulator";

const id = "79e6880e-4ea1-4a50-9ee3-c88d5844ce60";
const controls = [
  "[HABIT_QUERY]",
  `[HABIT_QUERY:${id}|2026-11-27|2026-12-03]`,
  String.raw`[HABIT_WRITE:"水|杯]\"大"|250|2026-12-03]`,
  `[HABIT_WRITE:${id}|-100]`,
  `[HABIT_CANCEL:${id}|2026-12-03]`,
];

function stream(chunks: readonly string[]) {
  let state = createStreamingAssistantAccumulator("execution", 1);
  return {
    live: chunks.map(content => {
      state = reduceChatExecutionEvent(state, { type: "chunk", content }).accumulator;
      expect(state.message.error).toBeUndefined();
      return state.message.content;
    }),
    final: () => flushAssistantAccumulator(state).message.content,
  };
}

describe("Habit control text in the shared chat accumulator", () => {
  it.each(controls)("hides %s at every chunk boundary with no flashes", control => {
    const source = "前文\n  " + control + "\r\n后文";
    for (let split = 0; split <= source.length; split += 1) {
      const result = stream([source.slice(0, split), source.slice(split)]);
      expect(result.live.every(text => "前文\n后文".startsWith(text))).toBe(true);
      expect(result.final()).toBe("前文\n后文");
    }
  });

  it("keeps non-executable prose, inline examples, block quotes and Markdown code", () => {
    const source = [
      "可以提到 HABIT_QUERY 或 `[HABIT_QUERY]`。",
      "> [HABIT_QUERY]",
      "    [HABIT_QUERY]",
      "```text", "[HABIT_QUERY]", "```",
      "````", "```", "[HABIT_QUERY]", "````",
      "~~~", `[HABIT_CANCEL:${id}]`, "~~~",
      "[HABIT_QUERY] 可以列出习惯。",
    ].join("\n");
    expect(stream([...source]).final()).toBe(source);
    const mention = stream(["[HABIT_QUERY]", " 可以列出习惯。"]);
    expect(mention.live).toEqual(["", "[HABIT_QUERY] 可以列出习惯。"]);
  });

  it("drops partial controls when stopped and leaves other control handling intact", () => {
    const source = `开头\n[HABIT_QUERY]\n[HABIT_WRITE:${id}|250]\n后文[MCP:demo:read|{"x":"x]"}]\n[HABIT_CAN`;
    const result = stream([...source]);
    expect(result.live.every(text => !text.includes("[HABIT") && !text.includes("[MCP"))).toBe(true);
    expect(result.final()).toBe("开头\n后文\n");
    expect(stream(["正常\n[HABIT_WRITE:", '"provider_execution_failed"']).final()).toBe("正常\n");
    expect(stream(["正常\n[HABIT_", "QUERY]"]).final()).toBe("正常\n");
  });
});
