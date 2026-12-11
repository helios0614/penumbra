import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DailyRecord, MenstrualOverview, Period } from "@/domain/menstrual/menstrual-client";
import { find, hookSession } from "@/components/chat/test-utils/hook-session";
import { MenstrualCalendar } from "./MenstrualCalendar";
import { MenstrualDailySheet } from "./MenstrualDailySheet";
import { MenstrualDateDetail } from "./MenstrualDateDetail";
import { PeriodActions } from "./MenstrualPeriodActions";
import { MenstrualView } from "./MenstrualView";
import { menstrualDayMarkers } from "./menstrual-calendar";

vi.mock("react", async original => {
  const actual = await original<typeof React>();
  return {
    ...actual,
    ...Object.fromEntries(
      ["useState", "useRef", "useCallback", "useId", "useEffect", "useLayoutEffect", "useSyncExternalStore"].map(key => [
        key,
        vi.fn(actual[key as keyof typeof actual] as never),
      ]),
    ),
  };
});

vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ show: vi.fn(), clear: vi.fn(), dismiss: vi.fn() }),
}));

function makePeriod(
  id: string,
  start_date: string,
  actual_end_date: string | null = null,
  estimated_end_date: string | null = null,
): Period {
  return {
    id,
    start_date,
    actual_end_date,
    actual_end_date_source: actual_end_date ? "user" : null,
    estimated_end_date,
    record_source: "manual",
    created_at: "2026-12-10T01:00:00.000Z",
    updated_at: "2026-12-10T01:00:00.000Z",
  };
}

function makeDaily(
  period_id: string,
  date: string,
  patch: Partial<Pick<DailyRecord, "flow" | "symptom_status" | "symptoms">> = {},
): DailyRecord {
  return {
    period_id,
    date,
    flow: null,
    symptom_status: "unrecorded",
    symptoms: null,
    created_at: "2026-12-10T01:00:00.000Z",
    updated_at: "2026-12-10T01:00:00.000Z",
    ...patch,
  };
}

function makeOverview(as_of: string, period: Period): MenstrualOverview {
  return {
    as_of,
    cycle_statistics: {
      period_count: 1,
      complete_cycle_count: 0,
      latest_start_date: period.start_date,
      recent_cycle_lengths: [],
      recent_statistics: { mean_days: null, median_days: null, min_days: null, max_days: null },
      mean_days: null,
      median_days: null,
      min_days: null,
      max_days: null,
      sample_count: 0,
    },
    duration_statistics: {
      mean_days: 8,
      median_days: 8,
      min_days: 8,
      max_days: 8,
      actual_sample_count: 1,
      estimated_sample_count: 0,
    },
    next_start_prediction: {
      anchor_date: period.start_date,
      center_date: "2027-01-07",
      predicted_duration_days: 8,
      cycle_days: 28,
      source: "reference",
      algorithm: "median",
      window: 6,
      sample_count: 0,
      limited_data: true,
      range_start_date: null,
      range_end_date: null,
      range_kind: null,
      status: "upcoming",
      days_until_center: 27,
      data_note: "reference_only",
    },
    period_end_prediction: period.actual_end_date
      ? {
          period_id: period.id,
          predicted_end_date: null,
          estimated_end_date: period.estimated_end_date,
          actual_end_date: period.actual_end_date,
          duration_days: null,
          source: null,
          actual_sample_count: 1,
          estimated_sample_count: 0,
          status: "actual_end_recorded",
          days_until_end: null,
        }
      : {
          period_id: period.id,
          predicted_end_date: period.estimated_end_date,
          estimated_end_date: period.estimated_end_date,
          actual_end_date: null,
          duration_days: 8,
          source: "history",
          actual_sample_count: 1,
          estimated_sample_count: 0,
          status: "predicted",
          days_until_end: 6,
        },
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("MenstrualView ongoing period lifecycle contract", () => {
  it("keeps day 2 of an ongoing period active with daily record entry, no duplicate start, and saves daily without creating a period", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 11, 10, 0, 0));

    let periodList: Period[] = [makePeriod("p1", "2026-12-10", null, "2026-12-17")];
    const dailyRows: DailyRecord[] = [
      makeDaily("p1", "2026-12-10", { flow: "spotting", symptom_status: "none" }),
    ];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/api/menstrual/periods") && method === "GET") return Response.json(periodList);
      if (url.includes("/api/menstrual/overview") && method === "GET") {
        return Response.json(makeOverview("2026-12-11", periodList[0]));
      }
      if (url.endsWith("/api/menstrual/periods/p1/days") && method === "GET") return Response.json(dailyRows);
      if (url.endsWith("/api/menstrual/periods/p1/days/2026-12-11") && method === "PUT") {
        const body = JSON.parse(String(init?.body)) as Pick<DailyRecord, "flow" | "symptom_status" | "symptoms">;
        const saved = makeDaily("p1", "2026-12-11", body);
        dailyRows.push(saved);
        return Response.json(saved);
      }
      if (url.endsWith("/api/menstrual/periods/p1") && method === "PATCH") {
        const body = JSON.parse(String(init?.body)) as { actual_end_date?: string | null };
        periodList = [{ ...periodList[0], actual_end_date: body.actual_end_date ?? null, actual_end_date_source: body.actual_end_date ? "user" : null }];
        return Response.json(periodList[0]);
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const hooks = hookSession(() => MenstrualView({ onBack: vi.fn() }));
    try {
      let tree = hooks.render();
      hooks.commit();
      await vi.waitFor(() => {
        tree = hooks.render();
        hooks.commit();
        const actions = find(tree, PeriodActions);
        expect(actions.props.dailyAction).toBeTruthy();
      });

      const detail = find(tree, MenstrualDateDetail);
      expect(detail.props.date).toBe("2026-12-11");
      expect(detail.props.day.records).toHaveLength(1);
      expect(detail.props.day.records[0]).toMatchObject({
        period: periodList[0],
        dayNumber: 2,
        daily: undefined,
        isStart: false,
        isEnd: false,
      });

      const actions = find(tree, PeriodActions);
      expect(actions.props.singlePeriod).toEqual(periodList[0]);
      expect(actions.props.canStart).toBe(false);
      expect(actions.props.candidates).toEqual([periodList[0]]);

      const calendar = find(tree, MenstrualCalendar);
      expect(menstrualDayMarkers("2026-12-10", calendar.props.describeDay("2026-12-10"))).toMatchObject({
        actual: true, actualBefore: false, actualAfter: true, daily: true, forecast: false,
      });
      expect(menstrualDayMarkers("2026-12-11", calendar.props.describeDay("2026-12-11"))).toMatchObject({
        actual: true, actualBefore: true, actualAfter: false, daily: false, estimated: false, forecast: false,
      });
      expect(menstrualDayMarkers("2026-12-12", calendar.props.describeDay("2026-12-12"))).toMatchObject({
        actual: false, estimated: true, estimatedBefore: false, estimatedAfter: true, forecast: true,
      });

      // Open daily sheet on day 2 and save body record without creating a new period.
      detail.props.onEditDaily(periodList[0], undefined, {} as HTMLButtonElement);
      tree = hooks.render();
      hooks.commit();
      const sheet = find(tree, MenstrualDailySheet);
      expect(sheet.props.target).toMatchObject({ id: "p1", date: "2026-12-11", initial: undefined });

      sheet.props.onSave({ flow: "light", symptom_status: "recorded", symptoms: ["cramps"] });
      await vi.waitFor(() => {
        tree = hooks.render();
        hooks.commit();
        expect(find(tree, MenstrualDateDetail).props.day.records[0]?.daily?.flow).toBe("light");
      });

      const postPeriodCalls = fetchMock.mock.calls.filter(([url, init]) =>
        String(url).endsWith("/api/menstrual/periods") && (init?.method ?? "GET") === "POST");
      expect(postPeriodCalls).toHaveLength(0);
      expect(menstrualDayMarkers("2026-12-11", find(tree, MenstrualCalendar).props.describeDay("2026-12-11"))).toMatchObject({
        actual: true, daily: true,
      });

      // End period on 2026-12-11 and verify subsequent forecast clears.
      const ended = await find(tree, PeriodActions).props.onEnd(periodList[0]);
      expect(ended).toBe(true);
      await vi.waitFor(() => {
        tree = hooks.render();
        hooks.commit();
        expect(find(tree, MenstrualDateDetail).props.day.records[0]?.isEnd).toBe(true);
      });
      expect(find(tree, PeriodActions).props.candidates).toEqual([]);
      expect(menstrualDayMarkers("2026-12-12", find(tree, MenstrualCalendar).props.describeDay("2026-12-12"))).toMatchObject({
        actual: false, estimated: false, forecast: false,
      });
    } finally {
      hooks.dispose();
    }
  });

  it("keeps ongoing period active past estimated end date and allows backfilling an earlier missed day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0));

    const open = makePeriod("p1", "2026-12-10", null, "2026-12-17");
    const dailyRows: DailyRecord[] = [makeDaily("p1", "2026-12-10", { flow: "medium", symptom_status: "none" })];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/api/menstrual/periods")) return Response.json([open]);
      if (url.includes("/api/menstrual/overview")) return Response.json(makeOverview("2026-12-20", open));
      if (url.endsWith("/api/menstrual/periods/p1/days") && method === "GET") return Response.json(dailyRows);
      if (url.endsWith("/api/menstrual/periods/p1/days/2026-12-13") && method === "PUT") {
        const body = JSON.parse(String(init?.body)) as Pick<DailyRecord, "flow" | "symptom_status" | "symptoms">;
        const saved = makeDaily("p1", "2026-12-13", body);
        dailyRows.push(saved);
        return Response.json(saved);
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const hooks = hookSession(() => MenstrualView({ onBack: vi.fn() }));
    try {
      let tree = hooks.render();
      hooks.commit();
      await vi.waitFor(() => {
        tree = hooks.render();
        hooks.commit();
        expect(find(tree, PeriodActions).props.dailyAction).toBeTruthy();
      });

      // Past estimated end date (Dec 20 > Dec 17): still day 11 ongoing, can record and end, no duplicate start.
      const dec20 = find(tree, MenstrualDateDetail);
      expect(dec20.props.date).toBe("2026-12-20");
      expect(dec20.props.day.records[0]).toMatchObject({ dayNumber: 11, daily: undefined });
      expect(find(tree, PeriodActions).props.canStart).toBe(false);
      expect(find(tree, PeriodActions).props.candidates).toEqual([open]);

      // Future day Dec 21 is NOT treated as already occurred.
      const cal = find(tree, MenstrualCalendar);
      expect(cal.props.describeDay("2026-12-21").records).toEqual([]);

      // Select earlier missed day Dec 13 and backfill daily record.
      cal.props.onSelect("2026-12-13");
      tree = hooks.render();
      hooks.commit();
      const dec13 = find(tree, MenstrualDateDetail);
      expect(dec13.props.date).toBe("2026-12-13");
      expect(dec13.props.day.records[0]).toMatchObject({ dayNumber: 4, daily: undefined });
      expect(find(tree, PeriodActions).props.dailyAction).toBeTruthy();

      dec13.props.onEditDaily(open, undefined, {} as HTMLButtonElement);
      tree = hooks.render();
      hooks.commit();
      find(tree, MenstrualDailySheet).props.onSave({ flow: "heavy", symptom_status: "none", symptoms: null });
      await vi.waitFor(() => {
        tree = hooks.render();
        hooks.commit();
        expect(find(tree, MenstrualDateDetail).props.day.records[0]?.daily?.flow).toBe("heavy");
      });
    } finally {
      hooks.dispose();
    }
  });

  it("advances today across midnight on focus/visibilitychange and refreshes overview and ongoing state", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 10, 23, 55, 0));

    const open = makePeriod("p1", "2026-12-10", null, "2026-12-17");
    const listeners = new Map<string, Set<() => void>>();
    const docTarget = {
      visibilityState: "visible",
      addEventListener: (name: string, fn: () => void) => {
        const set = listeners.get(`doc:${name}`) ?? new Set();
        set.add(fn);
        listeners.set(`doc:${name}`, set);
      },
      removeEventListener: (name: string, fn: () => void) => {
        listeners.get(`doc:${name}`)?.delete(fn);
      },
    };
    const winTarget = {
      addEventListener: (name: string, fn: () => void) => {
        const set = listeners.get(`win:${name}`) ?? new Set();
        set.add(fn);
        listeners.set(`win:${name}`, set);
      },
      removeEventListener: (name: string, fn: () => void) => {
        listeners.get(`win:${name}`)?.delete(fn);
      },
    };
    vi.stubGlobal("document", docTarget);
    vi.stubGlobal("window", winTarget);

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/menstrual/periods")) return Response.json([open]);
      if (url.includes("/api/menstrual/overview")) {
        const asOf = new URL(url, "http://localhost").searchParams.get("as_of") ?? "2026-12-10";
        return Response.json(makeOverview(asOf, open));
      }
      if (url.endsWith("/api/menstrual/periods/p1/days")) return Response.json([]);
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const hooks = hookSession(() => MenstrualView({ onBack: vi.fn() }));
    try {
      let tree = hooks.render();
      hooks.commit();
      await vi.waitFor(() => {
        tree = hooks.render();
        hooks.commit();
        expect(find(tree, MenstrualDateDetail).props.day.records[0]?.dayNumber).toBe(1);
      });

      // Cross midnight to 2026-12-11 and return to foreground.
      vi.setSystemTime(new Date(2026, 11, 11, 8, 0, 0));
      listeners.get("doc:visibilitychange")?.forEach(fn => fn());

      await vi.waitFor(() => {
        tree = hooks.render();
        hooks.commit();
        expect(find(tree, MenstrualDateDetail).props.date).toBe("2026-12-11");
        expect(find(tree, MenstrualDateDetail).props.day.records[0]?.dayNumber).toBe(2);
      });
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/menstrual/overview?as_of=2026-12-11",
        expect.objectContaining({ method: "GET", cache: "no-store" }),
      );
    } finally {
      hooks.dispose();
    }
  });
});
