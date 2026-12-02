import { useCallback, useRef, useState } from "react";

export interface HabitWrites {
  readonly busyIds: ReadonlySet<string>;
  readonly begin: (id: string) => (() => void) | null;
}

// Home and its detail view share one reservation per habit. Reads stay independent.
export function useHabitWrites(): HabitWrites {
  const pending = useRef(new Set<string>());
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(() => new Set());

  const begin = useCallback((id: string) => {
    if (pending.current.has(id)) return null;
    pending.current.add(id);
    setBusyIds(new Set(pending.current));
    return () => {
      pending.current.delete(id);
      setBusyIds(new Set(pending.current));
    };
  }, []);

  return { busyIds, begin };
}
