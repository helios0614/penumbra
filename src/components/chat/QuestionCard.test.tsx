import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";
import { mapMessage } from "@/domain/message";
import { optionIds, questionId, questionMessageWire } from "@/test-fixtures/question-wire";
import { QuestionCard } from "./QuestionCard";
import { elements, find, hookSession } from "./test-utils/hook-session";

vi.mock("react", async original => {
  const actual = await original<typeof React>();
  return { ...actual, ...Object.fromEntries(["useState", "useRef", "useCallback", "useId", "useEffect", "useLayoutEffect", "useSyncExternalStore"].map(key => [key, vi.fn(actual[key as keyof typeof actual] as never)])) };
});
afterEach(() => vi.restoreAllMocks());

function card(props: React.ComponentProps<typeof QuestionCard>) {
  const hooks = hookSession(() => QuestionCard(props));
  return {
    action: (text: string) => find(hooks.render(), Button, element => element.children === text).props,
    options: () => elements(hooks.render()).flatMap(node => node.type === Button && Array.isArray(node.props.children)
      ? [node.props as React.ComponentProps<typeof Button>] : []),
  };
}
function click(props: React.ComponentProps<typeof Button>) {
  props.onClick?.({} as Parameters<NonNullable<typeof props.onClick>>[0]);
}

describe("QUESTION card interactions", () => {
  it("submits a single option immediately and ignores repeated clicks while pending", async () => {
    let finish!: (value: boolean) => void;
    const onSubmit = vi.fn(() => new Promise<boolean>(resolve => { finish = resolve; }));
    const question = mapMessage(questionMessageWire("pending", "single")).question!;
    const ui = card({ presentation: { question, before: "", after: "" }, onSubmit });
    const [first, second] = ui.options();
    click(first);
    click(second);
    click(ui.action("跳过"));
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({ questionId, action: "selected", optionIds: [optionIds[0]] });
    finish(false);
    await Promise.resolve();
    click(ui.action("跳过"));
    expect(onSubmit).toHaveBeenLastCalledWith({ questionId, action: "skipped" });
    finish(true);
  });

  it("allows toggling multiple choices and retains the draft after a rejected submission", async () => {
    const onSubmit = vi.fn(async () => false);
    const question = mapMessage(questionMessageWire()).question!;
    const ui = card({ presentation: { question, before: "", after: "" }, onSubmit });
    expect(ui.action("确认选择").disabled).toBe(true);
    click(ui.options()[1]);
    click(ui.options()[0]);
    click(ui.options()[1]);
    click(ui.options()[1]);
    expect(ui.options().map(option => option["aria-pressed"])).toEqual([true, true]);
    expect(onSubmit).not.toHaveBeenCalled();
    click(ui.action("确认选择"));
    await Promise.resolve();
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({ questionId, action: "selected", optionIds });
    expect(ui.options().map(option => option["aria-pressed"])).toEqual([true, true]);
  });

  it("has no submit actions for a model preview with no IDs", () => {
    const ui = card({ presentation: { before: "", after: "", preview: { title: "吃什么？", labels: ["面条", "寿司"] } }, onSubmit: vi.fn() });
    expect(ui.options()).toEqual([]);
    expect(() => ui.action("跳过")).toThrow();
  });
});
