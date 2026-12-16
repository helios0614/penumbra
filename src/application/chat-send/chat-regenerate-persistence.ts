import type { GenerationError } from "@/domain/message/message-types";

export type RegeneratePersistenceProjection = {
  readonly id: string;
  readonly content: string;
  readonly generationError?: GenerationError | null;
  readonly thinking: string | null;
  readonly simpleThink: string | null;
};

type RegeneratePersistenceSource = {
  readonly id: string;
  readonly content: string;
  readonly generationError?: GenerationError | null;
  readonly thinking?: string | null;
  readonly simpleThink?: string | null;
};

export type ChatHistoryReconciliationResult = {
  readonly persistedMessageIds: readonly string[];
  readonly regenerateTarget: RegeneratePersistenceProjection | null;
  /** Authoritative assistant rows only; user/tool rows cannot finish a send. */
  readonly assistants?: readonly RegeneratePersistenceProjection[];
};

export function createRegeneratePersistenceProjection(
  source: RegeneratePersistenceSource,
): RegeneratePersistenceProjection {
  return Object.freeze({
    id: source.id,
    content: source.content,
    ...(source.generationError !== undefined ? { generationError: source.generationError } : {}),
    thinking: normalizeOptionalText(source.thinking),
    simpleThink: normalizeOptionalText(source.simpleThink),
  });
}

export function areRegeneratePersistenceProjectionsEqual(
  left: RegeneratePersistenceProjection,
  right: RegeneratePersistenceProjection,
): boolean {
  return left.id === right.id &&
    left.content === right.content &&
    left.thinking === right.thinking &&
    left.simpleThink === right.simpleThink;
}

function normalizeOptionalText(
  value: string | null | undefined,
): string | null {
  return value === undefined || value === null || value.length === 0
    ? null
    : value;
}
