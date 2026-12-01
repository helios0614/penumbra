import type { MenstrualSettings, MenstrualSettingsPatch } from "@/domain/menstrual/menstrual-client";

export interface SettingsDraft {
  readonly cycle: string;
  readonly duration: string;
  readonly includeEstimates: boolean;
}

export function settingsDraft(saved: MenstrualSettings): SettingsDraft {
  return {
    cycle: saved.reference_cycle_length_days?.toString() ?? "",
    duration: saved.reference_period_duration_days?.toString() ?? "",
    includeEstimates: saved.include_predicted_end_dates_in_statistics,
  };
}

function referenceDays(input: string): number | null | undefined {
  const value = input.trim();
  if (!value) return null;
  const days = Number(value);
  return /^\d+$/.test(value) && days >= 1 && days <= 366 ? days : undefined;
}

export function settingsChanges(draft: SettingsDraft, saved: MenstrualSettings): {
  invalidCycle: boolean;
  invalidDuration: boolean;
  patch: MenstrualSettingsPatch | null;
} {
  const cycle = referenceDays(draft.cycle);
  const duration = referenceDays(draft.duration);
  return {
    invalidCycle: cycle === undefined,
    invalidDuration: duration === undefined,
    patch: cycle === undefined || duration === undefined ? null : {
      ...(cycle !== saved.reference_cycle_length_days && { reference_cycle_length_days: cycle }),
      ...(duration !== saved.reference_period_duration_days && { reference_period_duration_days: duration }),
      ...(draft.includeEstimates !== saved.include_predicted_end_dates_in_statistics
        && { include_predicted_end_dates_in_statistics: draft.includeEstimates }),
    },
  };
}
