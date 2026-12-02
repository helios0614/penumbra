import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import {
  adjustHabitDay,
  createHabit,
  getHabitsOverview,
  habitChangedDay,
  habitErrorCode,
  habitReadError,
  habitWriteError,
  isHabitWriteUnconfirmed,
  listHabits,
  reorderHabits,
  restoreHabit,
  toggleHabitToday,
} from "@/domain/habits/habits-client";
import type {
  Habit,
  HabitCreate,
  HabitDay,
  HabitsOverview,
  OverviewHabit,
} from "@/domain/habits/habits-types";
import { saveHabitDayEdit, type DayEditorSubmit, type DayEditResult } from "./habit-day-write";
import { useHabitWrites, type HabitWrites } from "./useHabitWrites";
import { patchOverviewWithDay } from "./habits-state";

interface OverviewRefreshOptions {
  readonly silentOnError?: boolean;
  readonly afterWrite?: true | string;
}

type QuickResult =
  | { readonly ok: true; readonly updatedDay: HabitDay }
  | { readonly ok: false; readonly error?: string; readonly unconfirmed?: boolean };

export interface UseHabitsHomeResult {
  readonly overview: HabitsOverview | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly refreshError: string | null;
  readonly expired: boolean;
  readonly writes: HabitWrites;
  readonly archivedHabits: readonly Habit[];
  readonly archivedLoading: boolean;
  readonly archivedError: string | null;
  readonly activeListForOrder: readonly Habit[];
  readonly refreshOverview: (options?: OverviewRefreshOptions) => Promise<boolean>;
  readonly loadArchived: () => Promise<void>;
  readonly retrySession: () => void;
  readonly toggleCompletion: (item: OverviewHabit) => Promise<QuickResult>;
  readonly quickIncrement: (item: OverviewHabit) => Promise<QuickResult>;
  readonly submitDayEdit: (
    habit: Habit,
    day: HabitDay,
    action: DayEditorSubmit,
    today?: boolean,
  ) => Promise<DayEditResult>;
  readonly submitCreate: (body: HabitCreate) => Promise<{ readonly ok: boolean; readonly error?: string }>;
  readonly submitReorder: (habitIds: readonly string[]) => Promise<{ readonly ok: boolean; readonly error?: string }>;
  readonly submitRestore: (habit: Habit) => Promise<{ readonly ok: boolean; readonly error?: string }>;
}

export function useHabitsHome(active: boolean): UseHabitsHomeResult {
  const [overview, setOverview] = useState<HabitsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const writes = useHabitWrites();
  const { begin } = writes;

  const [archivedHabits, setArchivedHabits] = useState<readonly Habit[]>([]);
  const [archivedLoading, setArchivedLoading] = useState(false);
  const [archivedError, setArchivedError] = useState<string | null>(null);
  const [orderListOverride, setOrderListOverride] = useState<readonly Habit[] | null>(null);

  const overviewReq = useRef<AbortController | null>(null);
  const archivedReq = useRef<AbortController | null>(null);
  const sessionExpired = useRef(false);
  const mounted = useRef(true);

  const expireSession = useCallback(() => {
    sessionExpired.current = true;
    overviewReq.current?.abort();
    archivedReq.current?.abort();
    setOverview(null);
    setArchivedHabits([]);
    setError(null);
    setRefreshError(null);
    setLoading(false);
    setExpired(true);
  }, []);

  const refreshOverview = useCallback(
    async (options?: OverviewRefreshOptions): Promise<boolean> => {
      if (sessionExpired.current) return false;
      overviewReq.current?.abort();
      const controller = new AbortController();
      overviewReq.current = controller;

      if (!options?.silentOnError) {
        setError(null);
      }

      try {
        const data = await getHabitsOverview(controller.signal);
        if (!mounted.current || overviewReq.current !== controller) return false;
        setOverview(data);
        setOrderListOverride(null);
        setError(null);
        setRefreshError(null);
        setLoading(false);
        return true;
      } catch (err) {
        if (!mounted.current || overviewReq.current !== controller) return false;
        if (err instanceof ApiError && err.code === "ABORTED") return false;
        if (err instanceof ApiError && err.status === 401) {
          expireSession();
          return false;
        }
        const message = habitReadError(err);
        setLoading(false);
        if (options?.silentOnError) {
          const saved = options.afterWrite === true ? "记录已保存" : options.afterWrite;
          setRefreshError(saved ? `${saved}，但统计刷新失败：${message}` : message);
        } else {
          setError(message);
        }
        return false;
      }
    },
    [expireSession],
  );

  const loadArchived = useCallback(async () => {
    if (sessionExpired.current) return;
    archivedReq.current?.abort();
    const controller = new AbortController();
    archivedReq.current = controller;
    setArchivedLoading(true);
    setArchivedError(null);
    try {
      const items = await listHabits(true, controller.signal);
      if (!mounted.current || archivedReq.current !== controller) return;
      setArchivedHabits(items);
    } catch (err) {
      if (!mounted.current || archivedReq.current !== controller) return;
      if (err instanceof ApiError && err.code === "ABORTED") return;
      if (err instanceof ApiError && err.status === 401) {
        expireSession();
        return;
      }
      setArchivedError(habitReadError(err));
    } finally {
      if (mounted.current && archivedReq.current === controller) {
        setArchivedLoading(false);
      }
    }
  }, [expireSession]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      overviewReq.current?.abort();
      archivedReq.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!active || expired) return;
    void refreshOverview();
  }, [active, expired, refreshOverview]);

  useEffect(() => {
    if (!active || expired || typeof document === "undefined") return;
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshOverview({ silentOnError: true });
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [active, expired, refreshOverview]);

  const applySavedDay = useCallback((habitId: string, day: HabitDay, displayedDate?: string) => {
    overviewReq.current?.abort();
    overviewReq.current = null;
    setOverview((current) => (current ? patchOverviewWithDay(current, habitId, day) : current));
    let afterWrite: true | string = true;
    if (displayedDate && displayedDate !== day.date) {
      const value = day.record?.value;
      afterWrite = `已保存 ${day.date} 的打卡${value == null ? "" : `，累计 ${value}`}`;
    }
    void refreshOverview({ silentOnError: true, afterWrite });
  }, [refreshOverview]);

  const runQuickWrite = useCallback(async (
    item: OverviewHabit,
    write: () => Promise<HabitDay>,
  ): Promise<QuickResult> => {
    if (sessionExpired.current) return { ok: false };
    const end = begin(item.habit.id);
    if (!end) return { ok: false };
    try {
      const updatedDay = await write();
      if (mounted.current) applySavedDay(item.habit.id, updatedDay, item.today.date);
      return { ok: true, updatedDay };
    } catch (err) {
      if (!mounted.current) return { ok: false };
      if (err instanceof ApiError && err.status === 401) {
        expireSession();
        return { ok: false };
      }
      const error = habitWriteError(err);
      const unconfirmed = isHabitWriteUnconfirmed(err);
      if (unconfirmed) setRefreshError(error);
      return { ok: false, error, unconfirmed };
    } finally {
      end();
    }
  }, [applySavedDay, begin, expireSession]);

  const toggleCompletion = useCallback(
    (item: OverviewHabit) => runQuickWrite(item, () => toggleHabitToday(item.habit.id)),
    [runQuickWrite],
  );

  const quickIncrement = useCallback((item: OverviewHabit): Promise<QuickResult> => {
    const delta = item.habit.quick_increment;
    if (delta === null || delta <= 0) return Promise.resolve({ ok: false });
    return runQuickWrite(item, () => adjustHabitDay(item.habit.id, "today", { delta }));
  }, [runQuickWrite]);

  const submitDayEdit = useCallback(async (
    habit: Habit,
    day: HabitDay,
    action: DayEditorSubmit,
    today = false,
  ): Promise<DayEditResult> => {
    if (sessionExpired.current) return { ok: false };
    const end = begin(habit.id);
    if (!end) return { ok: false };
    try {
      const target = today ? { expectedBusinessDate: day.date } : day.date;
      const updatedDay = await saveHabitDayEdit(habit.id, target, action);
      if (mounted.current) applySavedDay(habit.id, updatedDay, day.date);
      return { ok: true, updatedDay };
    } catch (err) {
      if (!mounted.current) return { ok: false };
      if (err instanceof ApiError && err.status === 401) {
        expireSession();
        return { ok: false };
      }
      const changedDay = today ? habitChangedDay(err) : undefined;
      if (changedDay) {
        void refreshOverview({ silentOnError: true });
        return { ok: false, changedDay };
      }
      return { ok: false, error: habitWriteError(err), unconfirmed: isHabitWriteUnconfirmed(err) };
    } finally {
      end();
    }
  }, [applySavedDay, begin, expireSession, refreshOverview]);

  const submitCreate = useCallback(
    async (body: HabitCreate) => {
      if (sessionExpired.current) return { ok: false };
      try {
        await createHabit(body);
        if (!mounted.current) return { ok: true };
        void refreshOverview({ silentOnError: true, afterWrite: true });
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
    [expireSession, refreshOverview],
  );

  const submitReorder = useCallback(
    async (habitIds: readonly string[]) => {
      if (sessionExpired.current) return { ok: false };
      try {
        await reorderHabits(habitIds);
        if (!mounted.current) return { ok: true };
        void refreshOverview({ silentOnError: true, afterWrite: true });
        return { ok: true };
      } catch (err) {
        if (!mounted.current) return { ok: false };
        if (err instanceof ApiError && err.status === 401) {
          expireSession();
          return { ok: false };
        }
        if (habitErrorCode(err) === "habit_order_conflict") {
          try {
            const latest = await listHabits(false);
            if (mounted.current) setOrderListOverride(latest);
          } catch {
            // Fall through to overview refresh below.
          }
          void refreshOverview({ silentOnError: true });
        }
        return { ok: false, error: habitWriteError(err) };
      }
    },
    [expireSession, refreshOverview],
  );

  const submitRestore = useCallback(
    async (habit: Habit) => {
      if (sessionExpired.current) return { ok: false };
      const end = begin(habit.id);
      if (!end) return { ok: false };
      try {
        await restoreHabit(habit.id);
        if (!mounted.current) return { ok: true };
        setArchivedHabits((current) => current.filter((item) => item.id !== habit.id));
        void refreshOverview({ silentOnError: true, afterWrite: true });
        return { ok: true };
      } catch (err) {
        if (!mounted.current) return { ok: false };
        if (err instanceof ApiError && err.status === 401) {
          expireSession();
          return { ok: false };
        }
        return { ok: false, error: habitWriteError(err) };
      } finally {
        end();
      }
    },
    [begin, expireSession, refreshOverview],
  );

  const retrySession = useCallback(() => {
    sessionExpired.current = false;
    setExpired(false);
    setLoading(true);
    void refreshOverview();
  }, [refreshOverview]);

  const activeListForOrder = orderListOverride ?? overview?.habits.map((item) => item.habit) ?? [];

  return {
    overview,
    loading,
    error,
    refreshError,
    expired,
    writes,
    archivedHabits,
    archivedLoading,
    archivedError,
    activeListForOrder,
    refreshOverview,
    loadArchived,
    retrySession,
    toggleCompletion,
    quickIncrement,
    submitDayEdit,
    submitCreate,
    submitReorder,
    submitRestore,
  };
}
