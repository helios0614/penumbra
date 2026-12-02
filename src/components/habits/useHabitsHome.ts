import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import {
  adjustHabitDay,
  createHabit,
  getHabitsOverview,
  habitErrorCode,
  habitReadError,
  habitWriteError,
  listHabits,
  reorderHabits,
  restoreHabit,
  setHabitDay,
  updateHabitDayNote,
} from "@/domain/habits/habits-client";
import type {
  Habit,
  HabitCreate,
  HabitDay,
  HabitsOverview,
  OverviewHabit,
} from "@/domain/habits/habits-types";
import type { DayEditorSubmit } from "./HabitDayEditor";
import { patchOverviewWithDay } from "./habits-state";

export interface UseHabitsHomeResult {
  readonly overview: HabitsOverview | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly refreshError: string | null;
  readonly expired: boolean;
  readonly togglingIds: ReadonlySet<string>;
  readonly archivedHabits: readonly Habit[];
  readonly archivedLoading: boolean;
  readonly archivedError: string | null;
  readonly activeListForOrder: readonly Habit[];
  readonly refreshOverview: (options?: { readonly silentOnError?: boolean }) => Promise<boolean>;
  readonly loadArchived: () => Promise<void>;
  readonly retrySession: () => void;
  readonly toggleCompletion: (item: OverviewHabit) => Promise<{ readonly ok: boolean; readonly error?: string }>;
  readonly quickIncrement: (item: OverviewHabit) => Promise<{ readonly ok: boolean; readonly error?: string }>;
  readonly submitDayEdit: (
    habit: Habit,
    day: HabitDay,
    action: DayEditorSubmit,
  ) => Promise<{ readonly ok: boolean; readonly error?: string; readonly updatedDay?: HabitDay }>;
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
  const [togglingIds, setTogglingIds] = useState<ReadonlySet<string>>(() => new Set());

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
    async (options?: { readonly silentOnError?: boolean }): Promise<boolean> => {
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
          setRefreshError(`记录已保存，但统计刷新失败：${message}`);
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

  const toggleCompletion = useCallback(
    async (item: OverviewHabit) => {
      const habitId = item.habit.id;
      if (sessionExpired.current || togglingIds.has(habitId)) {
        return { ok: false };
      }
      const nextCompleted = !item.today.record?.completed;
      setTogglingIds((current) => new Set(current).add(habitId));
      try {
        const updatedDay = await setHabitDay(habitId, item.today.date, { completed: nextCompleted });
        if (!mounted.current) return { ok: true };
        overviewReq.current?.abort();
        overviewReq.current = null;
        setOverview((current) => (current ? patchOverviewWithDay(current, habitId, updatedDay) : current));
        void refreshOverview({ silentOnError: true });
        return { ok: true };
      } catch (err) {
        if (!mounted.current) return { ok: false };
        if (err instanceof ApiError && err.status === 401) {
          expireSession();
          return { ok: false };
        }
        return { ok: false, error: habitWriteError(err) };
      } finally {
        if (mounted.current) {
          setTogglingIds((current) => {
            const next = new Set(current);
            next.delete(habitId);
            return next;
          });
        }
      }
    },
    [expireSession, refreshOverview, togglingIds],
  );

  const quickIncrement = useCallback(
    async (item: OverviewHabit) => {
      const habitId = item.habit.id;
      const delta = item.habit.quick_increment;
      if (sessionExpired.current || delta === null || delta <= 0 || togglingIds.has(habitId)) {
        return { ok: false };
      }
      setTogglingIds((current) => new Set(current).add(habitId));
      try {
        const updatedDay = await adjustHabitDay(habitId, item.today.date, { delta });
        if (!mounted.current) return { ok: true };
        overviewReq.current?.abort();
        overviewReq.current = null;
        setOverview((current) => (current ? patchOverviewWithDay(current, habitId, updatedDay) : current));
        void refreshOverview({ silentOnError: true });
        return { ok: true };
      } catch (err) {
        if (!mounted.current) return { ok: false };
        if (err instanceof ApiError && err.status === 401) {
          expireSession();
          return { ok: false };
        }
        return { ok: false, error: habitWriteError(err) };
      } finally {
        if (mounted.current) {
          setTogglingIds((current) => {
            const next = new Set(current);
            next.delete(habitId);
            return next;
          });
        }
      }
    },
    [expireSession, refreshOverview, togglingIds],
  );

  const submitDayEdit = useCallback(
    async (habit: Habit, day: HabitDay, action: DayEditorSubmit) => {
      if (sessionExpired.current) return { ok: false };
      let writtenDay: HabitDay | undefined;
      try {
        if (action.kind === "completion") {
          writtenDay = await setHabitDay(habit.id, day.date, {
            completed: action.completed,
            ...(action.note !== undefined ? { note: action.note } : {}),
          });
        } else if (action.kind === "numeric-set") {
          writtenDay = await setHabitDay(habit.id, day.date, {
            value: action.value,
            ...(action.note !== undefined ? { note: action.note } : {}),
          });
        } else if (action.kind === "note-only") {
          writtenDay = await updateHabitDayNote(habit.id, day.date, { note: action.note });
        } else {
          writtenDay = await adjustHabitDay(habit.id, day.date, { delta: action.delta });
          if (mounted.current) {
            const adjusted = writtenDay;
            overviewReq.current?.abort();
            overviewReq.current = null;
            setOverview((current) => (current ? patchOverviewWithDay(current, habit.id, adjusted) : current));
          }
          if (action.noteChanged) {
            try {
              writtenDay = await updateHabitDayNote(habit.id, day.date, { note: action.note ?? null });
            } catch (noteErr) {
              if (!mounted.current) return { ok: false };
              if (noteErr instanceof ApiError && noteErr.status === 401) {
                expireSession();
                return { ok: false };
              }
              void refreshOverview({ silentOnError: true });
              return {
                ok: false,
                updatedDay: writtenDay,
                error: `数值已保存，但备注更新失败：${habitWriteError(noteErr)}`,
              };
            }
          }
        }

        if (!mounted.current) return { ok: true, updatedDay: writtenDay };
        if (writtenDay) {
          const finalDay = writtenDay;
          overviewReq.current?.abort();
          overviewReq.current = null;
          setOverview((current) => (current ? patchOverviewWithDay(current, habit.id, finalDay) : current));
        }
        void refreshOverview({ silentOnError: true });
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
    [expireSession, refreshOverview],
  );

  const submitCreate = useCallback(
    async (body: HabitCreate) => {
      if (sessionExpired.current) return { ok: false };
      try {
        await createHabit(body);
        if (!mounted.current) return { ok: true };
        void refreshOverview({ silentOnError: true });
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
        void refreshOverview({ silentOnError: true });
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
      try {
        await restoreHabit(habit.id);
        if (!mounted.current) return { ok: true };
        setArchivedHabits((current) => current.filter((item) => item.id !== habit.id));
        void refreshOverview({ silentOnError: true });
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
    togglingIds,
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
