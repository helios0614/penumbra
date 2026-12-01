import type { Period, PeriodCreate, PeriodPatch } from "@/domain/menstrual/menstrual-client";

type PeriodDates = Pick<Period, "id" | "start_date" | "actual_end_date">;
export type RangeEndpoint = "start" | "end";
export type RangeStep = RangeEndpoint | "start-only" | "complete";

export interface PeriodDraft {
  readonly original: PeriodDates | null;
  readonly start: string;
  readonly end: string | null;
  readonly step: RangeStep;
  readonly clearedEnd?: string;
}

export function periodDraft(date: string, original: PeriodDates | null = null): PeriodDraft {
  return { original, start: original?.start_date ?? date, end: original?.actual_end_date ?? null, step: "start" };
}

export function pickRangeDate(draft: PeriodDraft, date: string): PeriodDraft {
  if (draft.step === "end") return { ...draft, end: date, step: "complete", clearedEnd: undefined };
  if (draft.step === "start-only") return { ...draft, start: date, step: "complete" };
  return { ...draft, start: date, step: "end" };
}

export function selectDraftEndpoint(draft: PeriodDraft, endpoint: RangeEndpoint): PeriodDraft {
  if (endpoint === "end") return { ...draft, step: "end" };
  return { ...draft, step: draft.original || draft.end ? "start-only" : "start" };
}

export function clearDraftEnd(draft: PeriodDraft): PeriodDraft {
  if (!draft.original?.actual_end_date || !draft.end) return draft;
  return { ...draft, end: null, clearedEnd: draft.end, step: "complete" };
}

export function restoreDraftEnd(draft: PeriodDraft): PeriodDraft {
  if (!draft.clearedEnd) return draft;
  return { ...draft, end: draft.clearedEnd, clearedEnd: undefined, step: "complete" };
}

export function isInvertedRange(draft: PeriodDraft): boolean {
  return draft.end !== null && draft.end < draft.start;
}

type RangeWrite =
  | { readonly kind: "create"; readonly body: PeriodCreate }
  | { readonly kind: "patch"; readonly id: string; readonly body: PeriodPatch };

export function rangeWrite(draft: PeriodDraft): RangeWrite | null {
  if (isInvertedRange(draft)) return null;
  if (!draft.original) {
    return draft.end ? { kind: "create", body: { start_date: draft.start, actual_end_date: draft.end } } : null;
  }

  const startChanged = draft.start !== draft.original.start_date;
  const endChanged = draft.end !== draft.original.actual_end_date;
  if (!startChanged && !endChanged) return null;

  return {
    kind: "patch",
    id: draft.original.id,
    body: {
      ...(startChanged && { start_date: draft.start }),
      ...(endChanged && { actual_end_date: draft.end }),
    },
  };
}

export function endCandidates<T extends PeriodDates>(periods: readonly T[], selected: string): T[] {
  return periods.filter(period => period.actual_end_date === null && period.start_date <= selected);
}
