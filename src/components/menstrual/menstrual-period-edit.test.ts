import { describe, expect, it } from "vitest";
import { endCandidates, periodDraft, pickRangeDate, rangeWrite } from "./menstrual-period-edit";

describe("menstrual range writes", () => {
  const closed = { id: "closed", start_date: "2025-12-28", actual_end_date: "2026-01-04" };
  const open = { ...closed, id: "open", actual_end_date: null };

  it("keeps a closed period's actual end on the first click and only patches changed fields", () => {
    const draft = pickRangeDate(periodDraft("2025-12-28", closed), "2025-12-30");
    expect(draft).toMatchObject({ start: "2025-12-30", end: closed.actual_end_date, step: "end" });
    expect(rangeWrite(draft)).toEqual({ kind: "patch", id: "closed", body: { start_date: "2025-12-30" } });
    expect(rangeWrite(pickRangeDate(draft, "2026-01-06"))).toEqual({
      kind: "patch", id: "closed", body: { start_date: "2025-12-30", actual_end_date: "2026-01-06" },
    });
  });

  it("only sends null after an explicit clear and allows a start-only edit on an open period", () => {
    expect(rangeWrite({ ...periodDraft("2025-12-28", closed), end: null })).toEqual({
      kind: "patch", id: "closed", body: { actual_end_date: null },
    });
    expect(rangeWrite(pickRangeDate(periodDraft("2025-12-28", open), "2025-12-27"))).toEqual({
      kind: "patch", id: "open", body: { start_date: "2025-12-27" },
    });
    expect(rangeWrite(periodDraft("2025-12-28", open))).toBeNull();
  });

  it("allows the same date twice and rejects an inverted draft", () => {
    const first = pickRangeDate(periodDraft("2026-01-02"), "2026-01-05");
    expect(first).toMatchObject({ end: null, step: "end" });
    expect(rangeWrite(first)).toBeNull();
    expect(rangeWrite(pickRangeDate(first, "2026-01-04"))).toBeNull();
    expect(rangeWrite(pickRangeDate(first, "2026-01-05"))).toEqual({
      kind: "create", body: { start_date: "2026-01-05", actual_end_date: "2026-01-05" },
    });
  });

  it("returns every eligible open event and excludes a future start and closed records", () => {
    const late = { ...open, id: "late", start_date: "2026-02-01" };
    const second = { ...open, id: "second", start_date: "2026-01-02" };
    expect(endCandidates([closed, open, late, second], "2026-01-02")).toEqual([open, second]);
    expect(endCandidates([open], "2025-12-27")).toEqual([]);
  });
});
