export type JsonPrimitive = string | number | boolean | null;

export type JsonValue =
  | JsonPrimitive
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

export type MessageRoleKind =
  | "user"
  | "assistant"
  | "system"
  | "hidden-runtime"
  | "unknown";

export type MessageVoice = {
  readonly audioId: string;
  readonly messageId: string;
  readonly provider: string;
  readonly voiceId: string;
  readonly url: string;
  readonly duration: number | null;
  readonly favorited: boolean;
  readonly createdAt: number;
  readonly updatedAt: number;
};

/** A message that has already been persisted and can be read from HTTP history. */
export type GenerationError = {
  readonly id: string;
  readonly text: string;
  readonly diagnostic?: Readonly<Record<string, JsonValue>>;
};

export type Message = {
  readonly generationError?: GenerationError | null;
  readonly id: string;
  readonly conversationId: string;
  readonly rawRole: string;
  readonly roleKind: MessageRoleKind;
  readonly content: string;
  readonly createdAt: number;
  readonly simpleThink: string | null;
  readonly thinking: string | null;
  readonly isCarryover: boolean | null;
  readonly attachments: readonly JsonValue[];
  readonly mcpToolCalls: readonly JsonValue[];
  readonly cacheRegion: string | null;
  readonly voice: MessageVoice | null;
  readonly capabilities?: import("./capability-types").MessageCapabilities;
  readonly question?: import("./question-types").QuestionBlock;
  readonly questionResponse?: import("./question-types").QuestionResponse;
  readonly searchSegments?: readonly import("./message-window").PublicSearchSegment[];
};

export type MessageHistoryQuery = {
  readonly limit?: number;
  readonly before?: number;
  readonly beforeId?: string;
};

export class MessageContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MessageContractError";
  }
}
