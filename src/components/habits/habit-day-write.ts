import { adjustHabitDay, setHabitDay, updateHabitDayNote, type HabitDayWriteTarget } from "@/domain/habits/habits-client";
import type { HabitDay } from "@/domain/habits/habits-types";

export type DayEditorSubmit =
  | { readonly kind: "completion"; readonly completed: boolean; readonly note?: string | null }
  | { readonly kind: "numeric-set"; readonly value: number; readonly note?: string | null }
  | { readonly kind: "numeric-adjust"; readonly delta: number; readonly note?: string | null; readonly noteChanged: boolean }
  | { readonly kind: "note-only"; readonly note: string | null };

export type DayEditResult =
  | { readonly ok: true; readonly updatedDay: HabitDay }
  | { readonly ok: false; readonly error?: string; readonly changedDay?: HabitDay; readonly unconfirmed?: boolean };

export function saveHabitDayEdit(habitId: string, day: HabitDayWriteTarget, action: DayEditorSubmit) {
  switch (action.kind) {
    case "note-only":
      return updateHabitDayNote(habitId, day, { note: action.note });
    case "numeric-adjust":
      return adjustHabitDay(habitId, day, {
        delta: action.delta,
        ...(action.noteChanged ? { note: action.note ?? null } : {}),
      });
    case "completion":
      return setHabitDay(habitId, day, { completed: action.completed, note: action.note });
    case "numeric-set":
      return setHabitDay(habitId, day, { value: action.value, note: action.note });
  }
}
