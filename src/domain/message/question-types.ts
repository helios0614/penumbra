export type QuestionType = "single" | "multiple";
export type QuestionAction = "selected" | "skipped" | "continued_without_selection";
export type QuestionState = "pending" | "inactive" | QuestionAction;
export type QuestionRange = Readonly<{ start: number; end: number }>;

export type QuestionBlock = Readonly<{
  questionId: string;
  type: QuestionType;
  title: string;
  options: readonly Readonly<{ optionId: string; label: string }>[];
  range: QuestionRange;
}> & (
  | { readonly state: "pending" | "inactive" }
  | { readonly state: "skipped" | "continued_without_selection"; readonly responseMessageId: string }
  | { readonly state: "selected"; readonly responseMessageId: string; readonly selectedOptionIds: readonly string[] }
);

export type QuestionReply =
  | { readonly questionId: string; readonly action: "selected"; readonly optionIds: readonly string[] }
  | { readonly questionId: string; readonly action: "skipped" };

export type QuestionResponse = QuestionReply & { readonly assistantMessageId: string }
  | { readonly assistantMessageId: string; readonly questionId: string; readonly action: "continued_without_selection" };

export type QuestionPreview = Readonly<{
  title: string;
  labels: readonly string[];
  range: QuestionRange;
}>;
