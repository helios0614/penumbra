import { describe, expect, it } from "vitest";
import { settingsDraft, settingsChanges } from "./menstrual-settings-form";

const saved = { reference_cycle_length_days: 28, reference_period_duration_days: 5,
  include_predicted_end_dates_in_statistics: false, updated_at: null };

describe("menstrual settings draft", () => {
  it("seeds optional references and diffs the parsed values against the saved settings", () => {
    const draft = settingsDraft(saved);
    expect(draft).toEqual({ cycle: "28", duration: "5", includeEstimates: false });
    expect(settingsDraft({ ...saved, reference_cycle_length_days: null }).cycle).toBe("");
    expect(settingsChanges({ ...draft, cycle: "028" }, saved).patch).toEqual({});
    expect(settingsChanges({ cycle: " ", duration: "366", includeEstimates: true }, saved).patch).toEqual({
      reference_cycle_length_days: null,
      reference_period_duration_days: 366,
      include_predicted_end_dates_in_statistics: true,
    });
    expect(settingsChanges({ ...draft, cycle: "1", duration: "" }, saved).patch).toEqual({
      reference_cycle_length_days: 1, reference_period_duration_days: null,
    });
  });

  it.each(["0", "367", "1.5", "1e2", "-1", "+5", "NaN", "abc"])("rejects invalid day input %s", value => {
    const draft = settingsDraft(saved);
    expect(settingsChanges({ ...draft, cycle: value }, saved)).toEqual({
      invalidCycle: true, invalidDuration: false, patch: null,
    });
    expect(settingsChanges({ ...draft, duration: value }, saved)).toEqual({
      invalidCycle: false, invalidDuration: true, patch: null,
    });
  });
});
