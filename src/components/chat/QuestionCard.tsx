import { Check } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { QuestionBlock, QuestionReply } from "@/domain/message/question-types";
import { cn } from "@/lib/utils";
import { SearchText } from "./search-highlight";

export type QuestionReplyHandler = (messageId: string, reply: QuestionReply) => Promise<boolean>;

export type QuestionPresentation =
  | { readonly before: string; readonly after: string; readonly question: QuestionBlock; readonly preview?: never }
  | { readonly before: string; readonly after: string; readonly question?: never;
      readonly preview: { readonly title: string; readonly labels: readonly string[] } };

const statusText = {
  selected: "已作答",
  skipped: "已跳过",
  continued_without_selection: "已继续聊天",
  inactive: "此题已关闭",
} as const;

export function QuestionCard({ presentation, disabled = false, onSubmit }: {
  readonly presentation: QuestionPresentation;
  readonly disabled?: boolean;
  readonly onSubmit?: (reply: QuestionReply) => Promise<boolean>;
}) {
  const titleId = useId();
  const flight = useRef(false);
  const [sending, setSending] = useState(false);
  const [selection, setSelection] = useState<readonly string[]>([]);
  const question = presentation.question;
  const pending = question?.state === "pending";
  const interactive = pending && !!onSubmit;
  const locked = disabled || sending;
  const multiple = question?.type === "multiple";
  const options = question?.options ?? presentation.preview!.labels.map((label, index) => ({ optionId: String(index), label }));
  const selected = question?.state === "selected" ? question.selectedOptionIds : pending ? selection : [];
  const submit = async (reply: QuestionReply) => {
    if (!interactive || locked || flight.current) return;
    flight.current = true;
    setSending(true);
    try { await onSubmit?.(reply); }
    finally { flight.current = false; setSending(false); }
  };
  const choose = (optionId: string) => {
    if (!question || locked || flight.current) return;
    if (!multiple) {
      void submit({ action: "selected", questionId: question.questionId, optionIds: [optionId] });
      return;
    }
    setSelection(previous => previous.includes(optionId) ? previous.filter(id => id !== optionId) : [...previous, optionId]);
  };

  return <section aria-labelledby={titleId} data-question-card={question?.state ?? "preview"}
    className="chat-question-card w-full min-w-0 max-w-sm rounded-lg border px-3 py-3 text-sm">
    <h3 id={titleId} className="mb-2 text-[15px] font-semibold leading-snug [overflow-wrap:anywhere]">
      <SearchText text={question?.title ?? presentation.preview!.title} />
    </h3>
    <ul className="m-0 grid min-w-0 list-none gap-1 p-0">
      {options.map(({ label, optionId }) => {
        const checked = selected.includes(optionId);
        const indicator = <span aria-hidden="true" className={cn(
          "chat-question-indicator grid size-4 shrink-0 place-items-center border border-current", multiple ? "rounded-[4px]" : "rounded-full",
          !checked && "opacity-45",
        )}>{checked && <Check className="size-3" />}</span>;
        return <li key={optionId} className="min-w-0">
          {interactive
            ? <Button type="button" size="sm" variant="ghost" disabled={locked}
                aria-pressed={multiple ? checked : undefined} onClick={() => choose(optionId)}
                className={cn("chat-question-option h-auto min-h-9 w-full justify-start gap-2 whitespace-normal rounded-md px-2 py-1.5 text-left text-[14px] leading-[1.6] font-normal [overflow-wrap:anywhere] max-sm:min-h-11", checked && "chat-question-option-selected")}>
                {indicator}<span className="min-w-0"><SearchText text={label} /></span>
              </Button>
            : <div data-selected={checked || undefined} aria-label={checked ? `${label}，已选` : undefined}
                className={cn("chat-question-option flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-[14px] leading-[1.6] [overflow-wrap:anywhere]", checked && "chat-question-option-selected")}>
                {question && indicator}<span className="min-w-0"><SearchText text={label} /></span>
              </div>}
        </li>;
      })}
    </ul>
    {interactive && question ? <div className="mt-2 flex flex-wrap justify-end gap-1">
      <Button type="button" size="sm" variant="ghost" disabled={locked} className="chat-question-skip max-sm:min-h-11"
        onClick={() => void submit({ questionId: question.questionId, action: "skipped" })}>跳过</Button>
      {multiple && <Button type="button" size="sm" variant="outline" disabled={locked || selection.length === 0} className="chat-question-confirm max-sm:min-h-11"
        onClick={() => void submit({ questionId: question.questionId, action: "selected", optionIds: selection })}>确认选择</Button>}
    </div> : question && question.state !== "pending" ? <p className="mt-2 text-xs text-muted-strong">{statusText[question.state]}</p> : null}
  </section>;
}
