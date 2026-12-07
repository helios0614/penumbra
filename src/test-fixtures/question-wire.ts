import type { QuestionState } from "@/domain/message/question-types";
import { messageWire } from "./main-chat-wire";

export const questionId = "ba381edf-a94c-4e4f-8b32-047a9b1a3b32";
export const optionIds = ["48977ff7-88ca-4ae2-901b-da485e119bb2", "08ede23b-0206-4fad-9f31-70fb679492be"] as const;
export const responseMessageId = "question-answer";
export const questionBefore = "👩‍🍳 中文 é\n\n- 前文列表\n\n> 前文引用\n\n";
export const questionAfter = "\n\n| 表头 | 值 |\n|---|---|\n| 例子 | `code` |\n\n~~~js\nconst example = true;\n~~~\n\n后文";
export const questionPlaceholder = "问题：吃什么？\n选项：面条、寿司🍣";

export function questionMessageWire(state: QuestionState = "pending", type: "single" | "multiple" = "multiple") {
  return {
    ...messageWire(),
    content: questionBefore + questionPlaceholder + questionAfter,
    question_blocks: [{
      question_id: questionId, title: "吃什么？", type,
      options: [{ option_id: optionIds[0], label: "面条" }, { option_id: optionIds[1], label: "寿司🍣" }],
      range_utf16: { start: questionBefore.length, end: (questionBefore + questionPlaceholder).length },
      state,
      ...(state === "pending" || state === "inactive" ? {} : { response_message_id: responseMessageId }),
      ...(state === "selected" ? { selected_option_ids: type === "single" ? [optionIds[0]] : optionIds } : {}),
    }],
  };
}
