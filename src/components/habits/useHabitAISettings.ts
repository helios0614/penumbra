import { useEffect, useRef, useState } from "react";
import { getHabitAISettings, habitReadError, habitWriteError, isHabitWriteUnconfirmed, patchHabitAISettings } from "@/domain/habits/habits-client";
import type { HabitAISetting, HabitAISettings } from "@/domain/habits/habits-types";

export function useHabitAISettings(active: boolean) {
  const [saved, setSaved] = useState<HabitAISettings | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [saveErrors, setSaveErrors] = useState<Partial<Record<HabitAISetting, string>>>({});
  const [busy, setBusy] = useState<ReadonlySet<HabitAISetting>>(new Set());
  const [readAttempt, setReadAttempt] = useState(0);
  const pending = useRef(new Set<HabitAISetting>());
  const writes = useRef(Promise.resolve());
  const readRevision = useRef(0);

  useEffect(() => {
    if (!active) return;
    const request = new AbortController();
    const version = ++readRevision.current;
    const current = () => !request.signal.aborted && version === readRevision.current;
    setSaved(null);
    setReadError(null);
    setSaveErrors({});
    void writes.current.then(async () => {
      if (!current()) return;
      try {
        const settings = await getHabitAISettings(request.signal);
        if (current()) setSaved(settings);
      } catch (error) {
        if (current()) setReadError(habitReadError(error));
      }
    });
    return () => request.abort();
  }, [active, readAttempt]);

  function change(field: HabitAISetting, checked: boolean) {
    if (!active || !saved || saved[field] === checked || pending.current.has(field)) return;
    if (field === "enabled" ? pending.current.size > 0 : !saved.enabled || pending.current.has("enabled")) return;
    pending.current.add(field);
    setBusy(new Set(pending.current));
    readRevision.current += 1;
    setSaveErrors(previous => ({ ...previous, [field]: undefined }));

    // Each PATCH returns the whole settings document. Serialize dispatch to
    // prevent an older full snapshot overwriting another field's newer value.
    writes.current = writes.current.then(async () => {
      try {
        setSaved(await patchHabitAISettings({ [field]: checked }));
        setReadError(null);
      } catch (error) {
        let message = habitWriteError(error);
        if (isHabitWriteUnconfirmed(error)) {
          try {
            setSaved(await getHabitAISettings());
            setReadError(null);
            message = "未收到保存确认，已重新读取设置。";
          } catch {
            setSaved(null);
            setReadError("保存结果未确认，请重新读取设置。");
          }
        }
        setSaveErrors(previous => ({ ...previous, [field]: message }));
      } finally {
        pending.current.delete(field);
        setBusy(new Set(pending.current));
      }
    });
  }

  return { saved, readError, saveErrors, busy, change, retry: () => setReadAttempt(value => value + 1) };
}
