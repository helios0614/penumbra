import { useId, useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Habit, HabitDay } from "@/domain/habits/habits-types";
import { cn } from "@/lib/utils";
import { habitColorStyle } from "./habits-colors";
import {
  formatHabitNumber,
  formatShortDateWithWeekday,
  suggestQuickSteps,
} from "./habits-format";
import { HabitIcon } from "./habits-icons";
import { HabitSegmentedControl } from "./HabitFormControls";
import { HabitResponsiveSheet } from "./HabitResponsiveSheet";
import {
  computeProgressPercent,
  getDayTarget,
  isTodayWriteBlockedByArchive,
} from "./habits-state";

import type { DayEditorSubmit } from "./habit-day-write";

interface HabitDayEditorProps {
  readonly habit: Habit;
  readonly day: HabitDay;
  readonly businessDate: string;
  readonly busy: boolean;
  readonly writeBlocked?: boolean;
  readonly dateChanged?: boolean;
  readonly onReconcile?: () => void;
  readonly error: string | null;
  readonly onClose: () => void;
  readonly onSubmit: (action: DayEditorSubmit) => void;
}

function normalizeOptionalNote(raw: string): string | null {
  const trimmed = raw.trim();
  return trimmed.length > 0 ? raw : null;
}

export function HabitDayEditor({
  habit,
  day,
  businessDate,
  busy,
  writeBlocked = false,
  dateChanged = false,
  onReconcile,
  error,
  onClose,
  onSubmit,
}: HabitDayEditorProps) {
  const isToday = day.date === businessDate;
  const blockedByArchive = isTodayWriteBlockedByArchive(habit, day.date, businessDate);
  const unavailable = blockedByArchive || day.availability === "before_start";
  const existingRecord = day.record;
  const target = getDayTarget(day, habit.rule.target_value);
  const currentValue = existingRecord?.value ?? 0;

  const [completedDraft, setCompleted] = useState<boolean | null>(null);
  const completed = completedDraft ?? existingRecord?.completed ?? true;
  const [numericMode, setNumericMode] = useState<"adjust" | "set">("adjust");
  const [adjustSign, setAdjustSign] = useState<1 | -1>(1);
  const [deltaInput, setDeltaInput] = useState("");
  const [setValueDraft, setSetValueInput] = useState<string | null>(null);
  const [noteDraft, setNote] = useState<string | null>(null);
  const setValueInput = setValueDraft ?? (existingRecord?.value == null ? "" : String(existingRecord.value));
  const note = noteDraft ?? existingRecord?.note ?? "";
  const [validationError, setValidationError] = useState<string | null>(null);

  const formId = useId();
  const amountId = useId();
  const noteId = useId();

  const initialNote = existingRecord?.note ?? null;
  const nextNote = noteDraft === null ? initialNote : normalizeOptionalNote(noteDraft);
  const noteChanged = nextNote !== initialNote;
  const steps = suggestQuickSteps(target);
  const unitSuffix = habit.unit ? ` ${habit.unit}` : "";

  const parsedDeltaMagnitude = deltaInput.trim() === "" ? null : Number(deltaInput);
  const signedDelta =
    parsedDeltaMagnitude !== null && Number.isFinite(parsedDeltaMagnitude) && parsedDeltaMagnitude > 0
      ? adjustSign * parsedDeltaMagnitude
      : null;
  const previewValue =
    numericMode === "adjust"
      ? signedDelta !== null
        ? currentValue + signedDelta
        : currentValue
      : setValueInput.trim() === ""
        ? currentValue
        : Number(setValueInput);
  const validPreviewValue = Number.isFinite(previewValue) && previewValue >= 0 ? previewValue : currentValue;
  const progressPercent = computeProgressPercent(validPreviewValue, target);

  function handleFormSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || writeBlocked || onReconcile || unavailable) return;
    setValidationError(null);

    if (note.length > 4000) {
      setValidationError("备注长度不能超过 4000 字。");
      return;
    }

    if (habit.type === "completion") {
      if (existingRecord && existingRecord.completed === completed) {
        if (!noteChanged) {
          onClose();
          return;
        }
        onSubmit({ kind: "note-only", note: nextNote });
        return;
      }
      onSubmit({
        kind: "completion",
        completed,
        ...(noteChanged || (!existingRecord && nextNote !== null) ? { note: nextNote } : {}),
      });
      return;
    }

    if (numericMode === "adjust") {
      if (deltaInput.trim() === "") {
        if (existingRecord && noteChanged) {
          onSubmit({ kind: "note-only", note: nextNote });
          return;
        }
        setValidationError("请输入要增加或减少的数值。");
        return;
      }
      if (parsedDeltaMagnitude === null || !Number.isFinite(parsedDeltaMagnitude) || parsedDeltaMagnitude <= 0) {
        setValidationError("请输入大于 0 的有效数值。");
        return;
      }
      const delta = adjustSign * parsedDeltaMagnitude;
      if (currentValue + delta < 0) {
        setValidationError("减少后的累计值不能小于 0。");
        return;
      }
      onSubmit({
        kind: "numeric-adjust",
        delta,
        note: nextNote,
        noteChanged,
      });
      return;
    }

    if (setValueInput.trim() === "") {
      if (existingRecord && noteChanged) {
        onSubmit({ kind: "note-only", note: nextNote });
        return;
      }
      setValidationError("请输入累计数值。");
      return;
    }
    const nextValue = Number(setValueInput);
    if (!Number.isFinite(nextValue) || nextValue < 0) {
      setValidationError("累计数值必须为不小于 0 的数字。");
      return;
    }
    if (existingRecord && existingRecord.value === nextValue) {
      if (!noteChanged) {
        onClose();
        return;
      }
      onSubmit({ kind: "note-only", note: nextNote });
      return;
    }
    onSubmit({
      kind: "numeric-set",
      value: nextValue,
      ...(noteChanged || (!existingRecord && nextNote !== null) ? { note: nextNote } : {}),
    });
  }

  const tags: string[] = [];
  if (isToday) tags.push("今天");
  if (day.availability === "archived") tags.push("归档期间");
  else if (!day.planned) tags.push("非计划日");

  const activeError = validationError ?? error;

  return (
    <HabitResponsiveSheet
      open
      busy={busy}
      closeLabel="关闭单日记录"
      onClose={onClose}
      contentClassName="habit-scope"
      contentStyle={habitColorStyle(habit.color)}
      title={
        <span className="flex items-center gap-2.5">
          <span className="habit-icon-badge grid size-8 shrink-0 place-items-center rounded-[10px]">
            <HabitIcon icon={habit.icon} className="size-4" />
          </span>
          <span className="truncate">{habit.name}</span>
        </span>
      }
      description={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <time dateTime={day.date}>{formatShortDateWithWeekday(day.date, businessDate)}</time>
          {tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-strong"
            >
              {tag}
            </span>
          ))}
        </span>
      }
      footer={
        <>
          <Button type="button" variant="ghost" size="comfortable" disabled={busy} onClick={onClose}>
            取消
          </Button>
          {!unavailable && (
            <Button type="submit" form={formId} size="comfortable" loading={busy} disabled={writeBlocked || Boolean(onReconcile)}>
              保存
            </Button>
          )}
        </>
      }
    >
      <form id={formId} className="space-y-4" onSubmit={handleFormSubmit} noValidate>
        {dateChanged && (
          <p className="text-xs leading-5 text-muted-strong" role="status">
            业务日期已更新为 {day.date}，请核对当天记录后保存。
          </p>
        )}
        {blockedByArchive && (
          <p className="rounded-xl bg-muted/80 px-3 py-2.5 text-xs leading-5 text-muted-strong" role="status">
            已归档习惯不能在今日打卡，如需继续请先恢复习惯；历史日期记录仍可查看与修正。
          </p>
        )}

        {habit.type === "completion" ? (
          <fieldset className="space-y-2" disabled={busy || unavailable}>
            <legend className="text-xs font-medium text-muted-strong">完成状态</legend>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                size="comfortable"
                variant="outline"
                aria-pressed={completed}
                onClick={() => {
                  setCompleted(true);
                  setValidationError(null);
                }}
                className={cn(
                  completed && "habit-solid-fill border-transparent hover:brightness-95",
                )}
              >
                <Check className="size-4" aria-hidden="true" />
                已完成
              </Button>
              <Button
                type="button"
                size="comfortable"
                variant="outline"
                aria-pressed={!completed}
                onClick={() => {
                  setCompleted(false);
                  setValidationError(null);
                }}
                className={cn(!completed && "border-foreground/30 bg-muted text-foreground")}
              >
                未完成
              </Button>
            </div>
          </fieldset>
        ) : (
          <div className="space-y-3.5">
            <div className="rounded-2xl bg-muted/55 p-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-muted-foreground">当日进度</span>
                <div className="tabular-nums">
                  <span className="habit-ink-text text-lg font-semibold">
                    {formatHabitNumber(validPreviewValue)}
                  </span>
                  {target !== null && (
                    <span className="text-xs text-muted-foreground">
                      {" / "}
                      {formatHabitNumber(target)}
                      {unitSuffix}
                    </span>
                  )}
                </div>
              </div>
              <div className="habit-bar-track mt-2 h-2 w-full overflow-hidden rounded-full" aria-hidden="true">
                <div
                  className="habit-solid-fill h-full rounded-full transition-[width] duration-200 motion-reduce:transition-none"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              {numericMode === "adjust" && signedDelta !== null && (
                <p className="mt-1.5 text-right text-xs text-muted-foreground tabular-nums">
                  当前 {formatHabitNumber(currentValue)}
                  {adjustSign > 0 ? " + " : " - "}
                  {formatHabitNumber(parsedDeltaMagnitude ?? 0)} = {formatHabitNumber(currentValue + signedDelta)}
                  {unitSuffix}
                </p>
              )}
            </div>

            {!blockedByArchive && (
              <>
                <HabitSegmentedControl
                  ariaLabel="数值录入方式"
                  value={numericMode}
                  disabled={busy}
                  options={[
                    { value: "adjust", label: "增减数值" },
                    { value: "set", label: "设置累计" },
                  ]}
                  onChange={(nextMode) => {
                    setNumericMode(nextMode);
                    setValidationError(null);
                  }}
                />

                {numericMode === "adjust" ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2">
                      <div className="flex shrink-0 gap-1" role="group" aria-label="增减方向">
                        <Button
                          type="button"
                          size="comfortable"
                          variant={adjustSign === 1 ? "soft-primary" : "outline"}
                          aria-pressed={adjustSign === 1}
                          disabled={busy}
                          onClick={() => {
                            setAdjustSign(1);
                            setValidationError(null);
                          }}
                          className="px-3"
                          aria-label="增加数值"
                        >
                          <Plus className="size-4" aria-hidden="true" />
                          增加
                        </Button>
                        <Button
                          type="button"
                          size="comfortable"
                          variant={adjustSign === -1 ? "soft-primary" : "outline"}
                          aria-pressed={adjustSign === -1}
                          disabled={busy}
                          onClick={() => {
                            setAdjustSign(-1);
                            setValidationError(null);
                          }}
                          className="px-3"
                          aria-label="减少数值"
                        >
                          <Minus className="size-4" aria-hidden="true" />
                          减少
                        </Button>
                      </div>
                      <Input
                        id={amountId}
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        surface="translucent"
                        controlSize="comfortable"
                        placeholder={habit.unit ? `数值 (${habit.unit})` : "输入数值"}
                        value={deltaInput}
                        disabled={busy}
                        aria-label="调整数值"
                        onChange={(event) => {
                          setDeltaInput(event.currentTarget.value);
                          setValidationError(null);
                        }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">快捷填入</span>
                      {steps.map((step) => (
                        <Button
                          key={step}
                          type="button"
                          size="compact"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            setDeltaInput(String(step));
                            setValidationError(null);
                          }}
                        >
                          {adjustSign > 0 ? "+" : "-"}
                          {formatHabitNumber(step)}
                          {unitSuffix}
                        </Button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <label htmlFor={amountId} className="block text-xs font-medium text-muted-strong">
                      当日累计值{habit.unit ? ` (${habit.unit})` : ""}
                    </label>
                    <div className="flex items-center gap-2">
                      <Input
                        id={amountId}
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        surface="translucent"
                        controlSize="comfortable"
                        placeholder="0"
                        value={setValueInput}
                        disabled={busy}
                        onChange={(event) => {
                          setSetValueInput(event.currentTarget.value);
                          setValidationError(null);
                        }}
                      />
                      {target !== null && (
                        <Button
                          type="button"
                          size="comfortable"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            setSetValueInput(String(target));
                            setValidationError(null);
                          }}
                        >
                          设为目标
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor={noteId} className="block text-xs font-medium text-muted-strong">
            备注（选填）
          </label>
          <Textarea
            id={noteId}
            surface="translucent"
            rows={2}
            maxLength={4000}
            disabled={busy || unavailable}
            placeholder="记录一点补充说明…"
            value={note}
            onChange={(event) => {
              setNote(event.currentTarget.value);
              setValidationError(null);
            }}
          />
        </div>

        {onReconcile && (
          <Button type="button" variant="soft-primary" size="compact" disabled={busy} onClick={onReconcile}>
            刷新并核对记录
          </Button>
        )}

        {activeError && (
          <p className="text-xs leading-5 text-destructive-foreground" role="alert">
            {activeError}
          </p>
        )}
      </form>
    </HabitResponsiveSheet>
  );
}
