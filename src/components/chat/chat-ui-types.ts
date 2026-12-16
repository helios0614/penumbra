/** Display-only values. Business adapters own persistence and execution. */
export type ChatAttachmentViewModel = import("@/domain/media/media-types").MediaAttachment;

type ChatVisibleMessageBase = {
  readonly id: string;
  readonly content: string;
  readonly createdAt: number;
  readonly executionStatus?: "optimistic" | "streaming" | "finalizing" | "unconfirmed" | "stopped";
  readonly capabilities?: import("@/domain/message/capability-types").MessageCapabilities;
  readonly toolPending?: boolean;
};

export type ChatMessageViewModel =
  | (ChatVisibleMessageBase & {
      readonly kind: "user";
      readonly attachments: readonly ChatAttachmentViewModel[];
    })
  | (ChatVisibleMessageBase & {
      readonly kind: "assistant";
      readonly questionPresentation?: import("./QuestionCard").QuestionPresentation;
      readonly insertable?: boolean;
      readonly error?: string;
      readonly generationError?: import("@/domain/message/message-types").GenerationError | null;
      readonly thinking: string | null;
      readonly simpleThink: string | null;
      readonly attachments: readonly ChatAttachmentViewModel[];
    })
  | (ChatVisibleMessageBase & { readonly kind: "system" })
  | (ChatVisibleMessageBase & { readonly kind: "unknown"; readonly rawRole: string });
