import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import {
  adjustHabitDay,
  archiveHabit,
  getHabitCalendar,
  getHabitDays,
  getHabitDetail,
  habitReadError,
  habitWriteError,
  restoreHabit,
  setHabitDay,
  updateHabit,
  updateHabitDayNote,
} from "@/domain/habits/habits-client";
import type {
  HabitCalendar,
  HabitDay,
  HabitDetail,
  HabitPatch,
} from "@/domain/habits/habits-types";
import type { DayEditorSubmit } from "./HabitDayEditor";
import { monthBounds, monthKeyFromIso } from "./habits-format";
import { patchCalendarWithDay, patchHistoryWithDay } from "./habits-state";

export interface UseHabitDetailResult {
  readonly detail: HabitDetail | null;
  readonly calendar: HabitCalendar | null;
  readonly history: readonly HabitDay[];
  readonly month: string | null;
  readonly loading: boolean;
  readonly calendarLoading: boolean;
  readonly historyLoading: boolean;
  readonly error: string | null;
  readonly calendarError: string | null;
  readonly historyError: string | null;
  readonly refreshError: string | null;
  readonly expired: boolean;
  readonly setMonth: (month: string) => void;
  readonly refreshAll: (options?: { readonly silentOnError?: boolean }) => Promise<void>;
  readonly retryCalendar: () => void;
  readonly retryHistory: () => void;
  readonly retrySession: () => void;
  readonly submitDayEdit: (
    day: HabitDay,
    action: DayEditorSubmit,
  ) => Promise<{ readonly ok: boolean; readonly error?: string; readonly updatedDay?: HabitDay }>;
  readonly submitUpdate: (body: HabitPatch) => Promise<{ readonly ok: boolean; readonly error?: string }>;
  readonly submitArchive: () => Promise<{ readonly ok: boolean; readonly error?: string }>;
  readonly submitRestore: () => Promise<{ readonly ok: boolean; readonly error?: string }>;
}

export function useHabitDetail(habitId: string, initialBusinessDate?: string | null): UseHabitDetailResult {
  const [detail, setDetail] = useState<HabitDetail | null>(null);
  const [calendar, setCalendar] = useState<HabitCalendar | null>(null);
  const [history, setHistory] = useState<readonly HabitDay[]>([]);
  const [month, setMonthState] = useState<string | null>(() =>
    initialBusinessDate ? monthKeyFromIso(initialBusinessDate) : null,
  );

  const [loading, setLoading] = useState(true);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);

  const detailReq = useRef<AbortController | null>(null);
  const calendarReq = useRef<AbortController | null>(null);
  const historyReq = useRef<AbortController | null>(null);
  const refreshSeq = useRef(0);
  const sessionExpired = useRef(false);
  const mounted = useRef(true);
  const monthRef = useRef<string | null>(month);
  monthRef.current = month;

  const expireSession = useCallback(() => {
    sessionExpired.current = true;
    detailReq.current?.abort();
    calendarReq.current?.abort();
    historyReq.current?.abort();
    setDetail(null);
    setCalendar(null);
    setHistory([]);
    setError(null);
    setCalendarError(null);
    setHistoryError(null);
    setRefreshError(null);
    setLoading(false);
    setCalendarLoading(false);
    setHistoryLoading(false);
    setExpired(true);
  }, []);

  const loadMonthData = useCallback(
    async (targetMonth: string, options?: { readonly silentOnError?: boolean }): Promise<boolean> => {
      if (sessionExpired.current) return false;
      calendarReq.current?.abort();
      historyReq.current?.abort();
      const calController = new AbortController();
      const histController = new AbortController();
      calendarReq.current = calController;
      historyReq.current = histController;

      setCalendarLoading(true);
      setHistoryLoading(true);
      if (!options?.silentOnError) {
        setCalendarError(null);
        setHistoryError(null);
      }

      const { startDate, endDate } = monthBounds(targetMonth);
      let ok = true;

      const calPromise = getHabitCalendar(habitId, targetMonth, calController.signal).then(
        (data) => {
          if (!mounted.current || calendarReq.current !== calController) return;
          setCalendar(data);
          setCalendarError(null);
        },
        (err) => {
          if (!mounted.current || calendarReq.current !== calController) return;
          if (err instanceof ApiError && err.code === "ABORTED") return;
          ok = false;
          if (err instanceof ApiError && err.status === 401) {
            expireSession();
            return;
          }
          if (!options?.silentOnError) setCalendarError(habitReadError(err));
        },
      ).finally(() => {
        if (mounted.current && calendarReq.current === calController) {
          setCalendarLoading(false);
        }
      });

      const histPromise = getHabitDays(habitId, startDate, endDate, histController.signal).then(
        (items) => {
          if (!mounted.current || historyReq.current !== histController) return;
          setHistory(items);
          setHistoryError(null);
        },
        (err) => {
          if (!mounted.current || historyReq.current !== histController) return;
          if (err instanceof ApiError && err.code === "ABORTED") return;
          ok = false;
          if (err instanceof ApiError && err.status === 401) {
            expireSession();
            return;
          }
          if (!options?.silentOnError) setHistoryError(habitReadError(err));
        },
      ).finally(() => {
        if (mounted.current && historyReq.current === histController) {
          setHistoryLoading(false);
        }
      });

      await Promise.all([calPromise, histPromise]);
      return ok;
    },
    [expireSession, habitId],
  );

  const loadDetail = useCallback(
    async (options?: { readonly silentOnError?: boolean }): Promise<HabitDetail | null> => {
      if (sessionExpired.current) return null;
      detailReq.current?.abort();
      const controller = new AbortController();
      detailReq.current = controller;

      if (!options?.silentOnError) {
        setError(null);
      }

      try {
        const data = await getHabitDetail(habitId, controller.signal);
        if (!mounted.current || detailReq.current !== controller) return null;
        setDetail(data);
        setError(null);
        setRefreshError(null);
        setLoading(false);
        if (!monthRef.current) {
          const initialMonth = monthKeyFromIso(data.business_date);
          monthRef.current = initialMonth;
          setMonthState(initialMonth);
        }
        return data;
      } catch (err) {
        if (!mounted.current || detailReq.current !== controller) return null;
        if (err instanceof ApiError && err.code === "ABORTED") return null;
        if (err instanceof ApiError && err.status === 401) {
          expireSession();
          return null;
        }
        const message = habitReadError(err);
        setLoading(false);
        if (options?.silentOnError) {
          setRefreshError(`记录已保存，但统计刷新失败：${message}`);
        } else {
          setError(message);
        }
        return null;
      }
    },
    [expireSession, habitId],
  );

  const refreshAll = useCallback(
    async (options?: { readonly silentOnError?: boolean }) => {
      const seq = ++refreshSeq.current;
      const loadedDetail = await loadDetail(options);
      if (!mounted.current || sessionExpired.current || seq !== refreshSeq.current) return;
      const targetMonth = monthRef.current ?? (loadedDetail ? monthKeyFromIso(loadedDetail.business_date) : null);
      if (!targetMonth) return;
      const monthOk = await loadMonthData(targetMonth, options);
      if (!mounted.current || seq !== refreshSeq.current) return;
      if (loadedDetail && monthOk) {
        setRefreshError(null);
      } else if (options?.silentOnError && loadedDetail && !monthOk) {
        setRefreshError("记录已保存，但月历或历史刷新失败，请点击重新刷新。");
      }
    },
    [loadDetail, loadMonthData],
  );

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      detailReq.current?.abort();
      calendarReq.current?.abort();
      historyReq.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (expired) return;
    void loadDetail();
  }, [expired, loadDetail]);

  useEffect(() => {
    if (expired || !month) return;
    void loadMonthData(month);
  }, [expired, loadMonthData, month]);

  useEffect(() => {
    if (expired || typeof document === "undefined") return;
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshAll({ silentOnError: true });
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [expired, refreshAll]);

  const applySavedDayLocally = useCallback((savedDay: HabitDay) => {
    calendarReq.current?.abort();
    calendarReq.current = null;
    historyReq.current?.abort();
    historyReq.current = null;
    setCalendar((current) => (current ? patchCalendarWithDay(current, savedDay) : current));
    const currentMonth = monthRef.current;
    if (currentMonth) {
      const { startDate, endDate } = monthBounds(currentMonth);
      setHistory((current) => patchHistoryWithDay(current, savedDay, startDate, endDate));
    }
  }, []);

  const submitDayEdit = useCallback(
    async (day: HabitDay, action: DayEditorSubmit) => {
      if (sessionExpired.current) return { ok: false };
      let writtenDay: HabitDay | undefined;
      try {
        if (action.kind === "completion") {
          writtenDay = await setHabitDay(habitId, day.date, {
            completed: action.completed,
            ...(action.note !== undefined ? { note: action.note } : {}),
          });
        } else if (action.kind === "numeric-set") {
          writtenDay = await setHabitDay(habitId, day.date, {
            value: action.value,
            ...(action.note !== undefined ? { note: action.note } : {}),
          });
        } else if (action.kind === "note-only") {
          writtenDay = await updateHabitDayNote(habitId, day.date, { note: action.note });
        } else {
          writtenDay = await adjustHabitDay(habitId, day.date, { delta: action.delta });
          if (mounted.current) applySavedDayLocally(writtenDay);
          if (action.noteChanged) {
            try {
              writtenDay = await updateHabitDayNote(habitId, day.date, { note: action.note ?? null });
            } catch (noteErr) {
              if (!mounted.current) return { ok: false };
              if (noteErr instanceof ApiError && noteErr.status === 401) {
                expireSession();
                return { ok: false };
              }
              void refreshAll({ silentOnError: true });
              return {
                ok: false,
                updatedDay: writtenDay,
                error: `数值已保存，但备注更新失败：${habitWriteError(noteErr)}`,
              };
            }
          }
        }

        if (!mounted.current) return { ok: true, updatedDay: writtenDay };
        if (writtenDay) applySavedDayLocally(writtenDay);
        void refreshAll({ silentOnError: true });
        return { ok: true, updatedDay: writtenDay };
      } catch (err) {
        if (!mounted.current) return { ok: false };
        if (err instanceof ApiError && err.status === 401) {
          expireSession();
          return { ok: false };
        }
        return { ok: false, error: habitWriteError(err) };
      }
    },
    [applySavedDayLocally, expireSession, habitId, refreshAll],
  );

  const submitUpdate = useCallback(
    async (body: HabitPatch) => {
      if (sessionExpired.current) return { ok: false };
      try {
        const updatedHabit = await updateHabit(habitId, body);
        if (!mounted.current) return { ok: true };
        setDetail((current) => (current ? { ...current, habit: updatedHabit } : current));
        void refreshAll({ silentOnError: true });
        return { ok: true };
      } catch (err) {
        if (!mounted.current) return { ok: false };
        if (err instanceof ApiError && err.status === 401) {
          expireSession();
          return { ok: false };
        }
        return { ok: false, error: habitWriteError(err) };
      }
    },
    [expireSession, habitId, refreshAll],
  );

  const submitArchive = useCallback(async () => {
    if (sessionExpired.current) return { ok: false };
    try {
      const updatedHabit = await archiveHabit(habitId);
      if (!mounted.current) return { ok: true };
      setDetail((current) => (current ? { ...current, habit: updatedHabit } : current));
      void refreshAll({ silentOnError: true });
      return { ok: true };
    } catch (err) {
      if (!mounted.current) return { ok: false };
      if (err instanceof ApiError && err.status === 401) {
        expireSession();
        return { ok: false };
      }
      return { ok: false, error: habitWriteError(err) };
    }
  }, [expireSession, habitId, refreshAll]);

  const submitRestore = useCallback(async () => {
    if (sessionExpired.current) return { ok: false };
    try {
      const updatedHabit = await restoreHabit(habitId);
      if (!mounted.current) return { ok: true };
      setDetail((current) => (current ? { ...current, habit: updatedHabit } : current));
      void refreshAll({ silentOnError: true });
      return { ok: true };
    } catch (err) {
      if (!mounted.current) return { ok: false };
      if (err instanceof ApiError && err.status === 401) {
        expireSession();
        return { ok: false };
      }
      return { ok: false, error: habitWriteError(err) };
    }
  }, [expireSession, habitId, refreshAll]);

  const setMonth = useCallback((nextMonth: string) => {
    monthRef.current = nextMonth;
    setMonthState(nextMonth);
  }, []);

  const retrySession = useCallback(() => {
    sessionExpired.current = false;
    setExpired(false);
    setLoading(true);
    void refreshAll();
  }, [refreshAll]);

  return {
    detail,
    calendar,
    history,
    month,
    loading,
    calendarLoading,
    historyLoading,
    error,
    calendarError,
    historyError,
    refreshError,
    expired,
    setMonth,
    refreshAll,
    retryCalendar: () => { if (monthRef.current) void loadMonthData(monthRef.current); },
    retryHistory: () => { if (monthRef.current) void loadMonthData(monthRef.current); },
    retrySession,
    submitDayEdit,
    submitUpdate,
    submitArchive,
    submitRestore,
  };
}
