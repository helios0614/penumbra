import { createStreamingAssistantAccumulator, reduceChatExecutionEvent, streamingAssistantMessage } from "@/application/chat-send/chat-send-accumulator";
import { projectStreamQuestion } from "./question-preview";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mapMessage } from "./message-mappers";
import { mapSendMessageRequest } from "@/application/chat-execution";

// Source commit and update instructions live beside the vendored fixture.
const fixture = JSON.parse(readFileSync(new URL("../../test-fixtures/question-v1.fixture.json", import.meta.url), "utf8"));
if (fixture.contract !== "question-v1" || fixture.version !== 1 ||
    Object.keys(fixture.public_messages ?? {}).length !== 14 ||
    fixture.send_cases?.length !== 9 || fixture.parse_cases?.length !== 37 || fixture.stream_cases?.length !== 2) {
  throw new Error("The pinned QUESTION v1 golden fixture must include all 62 contract cases.");
}

describe("AionHome QUESTION v1 golden contract", () => {
  for (const [key, raw] of Object.entries(fixture.public_messages)) {
    const wire = raw as Record<string, any>;
    it(`maps ${key} without changing the original content`, () => {
      const mapped = mapMessage(wire);
      expect(mapped.content).toBe(wire.content);
      expect(mapped.question?.questionId).toBe(wire.question_blocks?.[0]?.question_id);
      expect(mapped.question?.state).toBe(wire.question_blocks?.[0]?.state);
      expect(mapped.questionResponse?.questionId).toBe(wire.question_response?.question_id);
      if (mapped.question?.state === "selected") {
        expect(mapped.question.selectedOptionIds).toEqual(wire.question_blocks[0].selected_option_ids);
      }
    });
  }
  for (const { id, request } of fixture.send_cases) {
    it(`serializes ${id}`, () => {
      const reply = request.question_reply;
      expect(mapSendMessageRequest({
        content: request.content,
        clientMessageId: request.client_msg_id,
        attachments: request.attachments,
        ...(reply ? { questionReply: { questionId: reply.question_id, action: reply.action,
          ...(reply.option_ids ? { optionIds: reply.option_ids } : {}) } } : {}),
      })).toEqual(request);
    });
  }
});


function stream(chunks: Iterable<string>, admitted = true) {
  let accumulator = createStreamingAssistantAccumulator("golden", 1, admitted);
  return [...chunks].map(content => {
    accumulator = reduceChatExecutionEvent(accumulator, { type: "chunk", content }).accumulator;
    const message = streamingAssistantMessage(accumulator);
    return admitted ? projectStreamQuestion(message.content, "live", message.questionPreview ?? null) : { content: message.content };
  });
}

describe("AionHome QUESTION v1 golden stream grammar", () => {
  for (const { id, input, expected } of fixture.parse_cases) {
    it(id, () => {
      const admitted = input.admitted && input.source === "main_assistant";
      const result = stream(input.text, admitted);
      const last = result[result.length - 1];
      if (expected.disposition !== "accepted") {
        expect(last).not.toHaveProperty("preview");
      } else {
        expect(last).toMatchObject({ preview: { title: expected.parsed.title, labels: expected.parsed.options } });
      }
    });
  }
  for (const { id, chunks, expected } of fixture.stream_cases) {
    it(id, () => {
      const presentations = stream(chunks);
      expect(presentations[0].content).toBe(expected.before_close_visible);
      expect(presentations[1].content).toBe(expected.before_close_visible);
      const last = presentations[presentations.length - 1];
      if (expected.committed === false) {
        expect(last).not.toHaveProperty("preview");
        expect(projectStreamQuestion(chunks.join(""), "stopped")).toEqual({ content: expected.after_stop.content });
        expect(projectStreamQuestion(chunks.join(""), "settled")).toEqual({ content: chunks.join("") });
      } else {
        const raw = chunks.join("");
        for (let cut = 0; cut <= raw.length; cut++) {
          expect(stream([raw.slice(0, cut), raw.slice(cut)])[1]).toEqual(last);
        }
        expect(last).toMatchObject({ preview: { title: "今晚吃什么？" } });
        expect(last).not.toHaveProperty("preview.questionId");
      }
    });
  }
});

it("does not turn a same-line QUESTION into a top-level paragraph after removing a hidden control", () => {
  const marker = "[QUESTION:single|吃什么？|面条|寿司]";
  for (let cut = 0; cut <= marker.length; cut++) {
    const result = stream(["[HEART:private]", marker.slice(0, cut), marker.slice(cut)]);
    expect(result[2]).toEqual({ content: marker });
  }
  const result = stream(["[HEART:private]\n\n", marker, "\n\n结尾"]);
  expect(result[2]).toMatchObject({ preview: { title: "吃什么？" }, content: "\n\n问题：吃什么？\n选项：面条、寿司\n\n结尾" });
});
