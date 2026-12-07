import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { presentChatMessage } from "@/components/chat-workspace/presentation/chat-message-presenter";
import { mapMessage } from "@/domain/message";
import { optionIds, questionBefore, questionMessageWire } from "@/test-fixtures/question-wire";
import { Bubble } from "./Bubble";

function render(wire: Record<string, unknown> = questionMessageWire()) {
  return renderToStaticMarkup(<TooltipProvider><Bubble
    message={presentChatMessage(mapMessage(wire))!}
    onQuestionReply={vi.fn()}
  /></TooltipProvider>);
}

describe("QUESTION in the original assistant bubble", () => {
  it("slices the original UTF-16 body and preserves Markdown on both sides", () => {
    const output = render();
    expect(output).toMatch(/前文列表.*前文引用.*data-question-card="pending".*吃什么？.*<table.*<code.*后文/s);
    expect(output).toContain("[overflow-wrap:anywhere]");
    expect(output).not.toContain("问题：");
    expect(output).not.toContain("选项：");
    expect(output.match(/data-question-card=/g)).toHaveLength(1);
  });

  it("falls back to the entire original body for malformed coordinates or untrusted syntax", () => {
    const wire = questionMessageWire();
    const [block] = wire.question_blocks;
    const originalRange = block.range_utf16 as { start: number; end: number };
    const misplaced = render({ ...wire, question_blocks: [{ ...block,
      range_utf16: { start: [...questionBefore].length, end: originalRange.end } }] });
    expect(misplaced).toMatch(/前文引用.*问题：吃什么？.*后文/s);
    expect(misplaced).not.toContain("data-question-card");
    const raw = render({ ...wire, content: "[QUESTION:single|吃什么？|面条|寿司]", question_blocks: undefined });
    expect(raw).toContain("[QUESTION:single|吃什么？|面条|寿司]");
    expect(raw).not.toContain("data-question-card");
  });

  it.each([
    ["selected", "已作答"], ["skipped", "已跳过"],
    ["continued_without_selection", "已继续聊天"], ["inactive", "此题已关闭"],
  ] as const)("renders %s as read-only", (state, label) => {
    const output = render(questionMessageWire(state));
    expect(output).toContain(`data-question-card="${state}"`);
    expect(output).toContain(label);
    expect(output).not.toContain(">跳过</button>");
    expect(output).not.toContain(">确认选择</button>");
    expect(output.match(/data-selected="true"/g) ?? []).toHaveLength(state === "selected" ? optionIds.length : 0);
  });
});
