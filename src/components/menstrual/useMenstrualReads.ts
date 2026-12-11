import { useCallback, useEffect, useRef, useState } from "react";
import { endOfMonth, startOfMonth } from "date-fns";
import { ApiError } from "@/lib/api";
import {
  getMenstrualDays, getMenstrualOverview, getMenstrualPeriods, getMenstrualSettings, menstrualReadError,
  type DailyRecord, type MenstrualOverview, type MenstrualSettings, type Period,
} from "@/domain/menstrual/menstrual-client";
import { dateKey, periodsForDays } from "./menstrual-calendar";

export type MenstrualRead<T> = { readonly data: T; readonly error?: never } | { readonly error: string; readonly data?: T };
const emptyPeriods: readonly Period[] = [];

export function useSyncLocalToday(today: string, onDayChange: (current: string) => void) {
  const onChange = useRef(onDayChange);
  onChange.current = onDayChange;
  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    const sync = () => {
      if (document.visibilityState === "hidden") return;
      const current = dateKey(new Date());
      if (current !== today) onChange.current(current);
    };
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
    };
  }, [today]);
}

export function useMenstrualReads(today: string, month: Date, selected: string, settingsRequested: boolean) {
  const [periods, setPeriods] = useState<MenstrualRead<readonly Period[]>>();
  const [periodsRefreshing, setPeriodsRefreshing] = useState(false);
  const [overview, setOverview] = useState<MenstrualRead<MenstrualOverview>>();
  const [settings, setSettings] = useState<MenstrualRead<MenstrualSettings>>();
  const [days, setDays] = useState<ReadonlyMap<string, MenstrualRead<readonly DailyRecord[]>>>(() => new Map());
  const [expired, setExpired] = useState(false);
  const sessionExpired = useRef(false);
  const overviewAsOf = useRef<string | null>(null);
  const requests = useRef(new Map<string, AbortController>()).current;

  const cancel = useCallback((key: string) => {
    const controller = requests.get(key);
    requests.delete(key);
    controller?.abort();
  }, [requests]);

  const cancelAll = useCallback(() => {
    for (const key of requests.keys()) cancel(key);
  }, [cancel, requests]);

  const expireSession = useCallback(() => {
    sessionExpired.current = true;
    overviewAsOf.current = null;
    cancelAll();
    setPeriods(undefined);
    setPeriodsRefreshing(false);
    setOverview(undefined);
    setSettings(undefined);
    setDays(new Map());
    setExpired(true);
  }, [cancelAll]);

  const load = useCallback(<T,>(key: string, read: (signal: AbortSignal) => Promise<T>, settle: (result: MenstrualRead<T>) => void) => {
    const controller = new AbortController();
    requests.set(key, controller);
    void read(controller.signal).then(data => {
      if (requests.get(key) !== controller) return;
      settle({ data });
    }, error => {
      if (requests.get(key) !== controller) return;
      if (error instanceof ApiError && error.status === 401) {
        expireSession();
      } else {
        settle({ error: menstrualReadError(error) });
      }
    });
  }, [expireSession, requests]);

  useEffect(() => cancelAll, [cancelAll]);

  const periodData = periods?.data ?? emptyPeriods;
  const monthStart = dateKey(startOfMonth(month));
  const monthEnd = dateKey(endOfMonth(month));
  useEffect(() => {
    if (expired) return;
    // Keep request ownership until React has committed the result. A different
    // read can re-render the page before this result reaches state.
    if (periods && !periodsRefreshing) requests.delete("periods");
    else if (!requests.has("periods")) {
      load("periods", getMenstrualPeriods, result => {
        setPeriods(current => result.error ? { error: result.error, data: current?.data } : result);
        setPeriodsRefreshing(false);
      });
    }
    if (overview && overviewAsOf.current === today) requests.delete("overview");
    else if (!requests.has("overview") || overviewAsOf.current !== today) {
      cancel("overview");
      overviewAsOf.current = today;
      load("overview", signal => getMenstrualOverview(today, signal), setOverview);
    }
    if (settings) requests.delete("settings");
    else if (settingsRequested && !requests.has("settings")) load("settings", getMenstrualSettings, setSettings);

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
  }, [cancel, days, expired, load, monthStart, monthEnd, overview, periodData, periods, periodsRefreshing, requests, selected, settings, settingsRequested, today]);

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

  function refreshPeriods() {
    cancel("periods");
    setPeriods(current => current?.data ? { data: current.data } : undefined);
    setPeriodsRefreshing(true);
  }

  function refreshDaysFor(id: string) {
    cancel(`days:${id}`);
    setDays(current => {
      const next = new Map(current);
      next.delete(id);
      return next;
    });
  }

  function applyDailyRecord(id: string, date: string, saved: DailyRecord | undefined) {
    cancel(`days:${id}`);
    setDays(current => {
      const next = new Map(current);
      const rows = current.get(id)?.data;
      if (!rows) next.delete(id);
      else {
        const remaining = rows.filter(row => row.date !== date);
        if (saved) remaining.push(saved);
        next.set(id, { data: remaining });
      }
      return next;
    });
  }

  function refreshAfterWrite(id?: string, confirmed?: Period, deleted = false) {
    if (sessionExpired.current) return;
    refreshPeriods();
    cancel("overview");
    setOverview(undefined);
    if (!id) return;

    refreshDaysFor(id);
    if (confirmed || deleted) {
      setPeriods(current => {
        const remaining = (current?.data ?? []).filter(period => period.id !== id);
        if (confirmed) remaining.push(confirmed);
        return { data: remaining.sort((a, b) => a.start_date.localeCompare(b.start_date)) };
      });
    }
  }

  return {
    periods, overview, settings, days, expired, periodsRefreshing,
    expireSession, sessionAvailable: () => !sessionExpired.current,
    refreshAfterWrite, refreshDaysFor, applyDailyRecord,
    retryPeriods: refreshPeriods,
    retryOverview: () => { overviewAsOf.current = null; cancel("overview"); setOverview(undefined); },
    retrySettings: () => { cancel("settings"); setSettings(undefined); },
    applySettings: (data: MenstrualSettings) => { cancel("settings"); setSettings({ data }); },
    retryDays,
    retrySession: () => {
      sessionExpired.current = false;
      setExpired(false);
    },
  };
}
