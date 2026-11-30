import { useCallback, useEffect, useRef, useState } from "react";
import { endOfMonth, startOfMonth } from "date-fns";
import { ApiError } from "@/lib/api";
import {
  getMenstrualDays, getMenstrualOverview, getMenstrualPeriods, menstrualReadError,
  type DailyRecord, type MenstrualOverview, type Period,
} from "@/domain/menstrual/menstrual-client";
import { dateKey, periodsForDays } from "./menstrual-calendar";

type Read<T> = { readonly data: T; readonly error?: never } | { readonly error: string; readonly data?: never };
const emptyPeriods: readonly Period[] = [];

export function useMenstrualReads(today: string, month: Date, selected: string) {
  const [periods, setPeriods] = useState<Read<readonly Period[]>>();
  const [overview, setOverview] = useState<Read<MenstrualOverview>>();
  const [days, setDays] = useState<ReadonlyMap<string, Read<readonly DailyRecord[]>>>(() => new Map());
  const [expired, setExpired] = useState(false);
  const requests = useRef(new Map<string, AbortController>()).current;

  const cancel = useCallback((key: string) => {
    const controller = requests.get(key);
    requests.delete(key);
    controller?.abort();
  }, [requests]);

  const cancelAll = useCallback(() => {
    for (const key of requests.keys()) cancel(key);
  }, [cancel, requests]);

  const load = useCallback(<T,>(key: string, read: (signal: AbortSignal) => Promise<T>, settle: (result: Read<T>) => void) => {
    const controller = new AbortController();
    requests.set(key, controller);
    void read(controller.signal).then(data => {
      if (requests.get(key) !== controller) return;
      settle({ data });
    }, error => {
      if (requests.get(key) !== controller) return;
      if (error instanceof ApiError && error.status === 401) {
        cancelAll();
        setPeriods(undefined);
        setOverview(undefined);
        setDays(new Map());
        setExpired(true);
      } else {
        settle({ error: menstrualReadError(error) });
      }
    });
  }, [cancelAll, requests]);

  useEffect(() => cancelAll, [cancelAll]);

  const periodData = periods?.data ?? emptyPeriods;
  const monthStart = dateKey(startOfMonth(month));
  const monthEnd = dateKey(endOfMonth(month));
  useEffect(() => {
    if (expired) return;
    // Keep request ownership until React has committed the result. A different
    // read can re-render the page before this result reaches state.
    if (periods) requests.delete("periods");
    else if (!requests.has("periods")) load("periods", getMenstrualPeriods, setPeriods);
    if (overview) requests.delete("overview");
    else if (!requests.has("overview")) load("overview", signal => getMenstrualOverview(today, signal), setOverview);

    const needed = new Set(periodsForDays(periodData, monthStart, monthEnd, selected).map(period => period.id));
    for (const key of requests.keys()) {
      if (!key.startsWith("days:")) continue;
      const id = key.slice(5);
      if (days.has(id)) requests.delete(key);
      else if (!needed.has(id)) cancel(key);
    }
    for (const id of needed) {
      const key = `days:${id}`;
      if (days.has(id) || requests.has(key)) continue;
      load(key, signal => getMenstrualDays(id, signal), result => {
        setDays(current => new Map(current).set(id, result));
      });
    }
  }, [cancel, days, expired, load, monthStart, monthEnd, overview, periodData, periods, requests, selected, today]);

  function retryDays() {
    const needed = periodsForDays(periodData, monthStart, monthEnd, selected);
    setDays(current => {
      const next = new Map(current);
      for (const { id } of needed) {
        if (next.get(id)?.error) next.delete(id);
      }
      return next;
    });
  }

  return {
    periods, overview, days, expired,
    retryPeriods: () => setPeriods(undefined),
    retryOverview: () => setOverview(undefined),
    retryDays,
    retrySession: () => setExpired(false),
  };
}
