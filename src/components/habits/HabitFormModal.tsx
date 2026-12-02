import { useId, useState } from "react";
import { Check } from "lucide-react";
import { ThemeColorDialog } from "@/components/settings/ThemeColorDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Habit, HabitCreate, HabitPatch, HabitType } from "@/domain/habits/habits-types";
import { cn } from "@/lib/utils";
import {
  DEFAULT_HABIT_COLOR,
  HABIT_COLOR_PRESETS,
  habitColorStyle,
  isValidHabitHex,
  toSixDigitHex,
} from "./habits-colors";
import { formatRuleSummary, ISO_WEEKDAYS } from "./habits-format";
import { DEFAULT_HABIT_ICON, HABIT_ICON_OPTIONS, HabitIcon } from "./habits-icons";
import { HabitSegmentedControl, HabitStartDateField } from "./HabitFormControls";
import { HabitResponsiveSheet } from "./HabitResponsiveSheet";

interface HabitFormModalProps {
  readonly mode: "create" | "edit";
  readonly businessDate: string;
  readonly initialHabit?: Habit;
  readonly semanticsLocked?: boolean;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onClose: () => void;
  readonly onCreate?: (body: HabitCreate) => void;
  readonly onUpdate?: (habitId: string, body: HabitPatch) => void;
}

function sameWeekdays(a: readonly number[] | null, b: readonly number[] | null): boolean {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  if (a.length !== b.length) return false;
  return a.every((day, idx) => day === b[idx]);
}

const TYPE_OPTIONS = [
  { value: "completion", label: "完成型" },
  { value: "numeric", label: "数值型" },
] as const;

const REPEAT_OPTIONS = [
  { value: "daily", label: "每天" },
  { value: "custom", label: "指定星期" },
] as const;

export function HabitFormModal({
  mode,
  businessDate,
  initialHabit,
  semanticsLocked = false,
  busy,
  error,
  onClose,
  onCreate,
  onUpdate,
}: HabitFormModalProps) {
  const effectiveRule = initialHabit ? (initialHabit.pending_rule ?? initialHabit.rule) : null;

  const [name, setName] = useState(() => initialHabit?.name ?? "");
  const [icon, setIcon] = useState(() => initialHabit?.icon ?? DEFAULT_HABIT_ICON);
  const [color, setColor] = useState(() => initialHabit?.color ?? DEFAULT_HABIT_COLOR);
  const [type, setType] = useState<HabitType>(() => initialHabit?.type ?? "completion");
  const [targetInput, setTargetInput] = useState(() =>
    effectiveRule?.target_value !== null && effectiveRule?.target_value !== undefined
      ? String(effectiveRule.target_value)
      : "",
  );
  const [unit, setUnit] = useState(() => initialHabit?.unit ?? "");
  const [quickIncrementInput, setQuickIncrementInput] = useState(() =>
    initialHabit?.quick_increment !== null && initialHabit?.quick_increment !== undefined
      ? String(initialHabit.quick_increment)
      : "",
  );
  const [repeatMode, setRepeatMode] = useState<"daily" | "custom">(() =>
    effectiveRule?.weekdays ? "custom" : "daily",
  );
  const [weekdays, setWeekdays] = useState<number[]>(() =>
    effectiveRule?.weekdays ? [...effectiveRule.weekdays] : [1, 2, 3, 4, 5],
  );
  const [startDate, setStartDate] = useState(() => initialHabit?.start_date ?? businessDate);
  const [validationError, setValidationError] = useState<string | null>(null);

  const formId = useId();
  const nameId = useId();
  const colorId = useId();
  const targetId = useId();
  const unitId = useId();
  const quickIncrementId = useId();
  const startDateId = useId();

  const locked = mode === "edit" && semanticsLocked;
  const previewHex = toSixDigitHex(color) ?? DEFAULT_HABIT_COLOR;
  const normalizedWeekdays = repeatMode === "daily" ? null : [...weekdays].sort((a, b) => a - b);

  const ruleModifiedInEdit =
    mode === "edit" &&
    effectiveRule !== null &&
    (!sameWeekdays(normalizedWeekdays, effectiveRule.weekdays) ||
      (type === "numeric" && Number(targetInput) !== effectiveRule.target_value));

  function toggleWeekday(dayValue: number) {
    setWeekdays((current) => {
      if (current.includes(dayValue)) {
        if (current.length <= 1) return current;
        return current.filter((item) => item !== dayValue);
      }
      return [...current, dayValue].sort((a, b) => a - b);
    });
    setValidationError(null);
  }

  function handleSubmit(event: React.FormEvent) {
    // Ignore submit events bubbling through React portals from nested ThemeColorDialog.
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    if (busy) return;
    setValidationError(null);

    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > 120) {
      setValidationError("请输入 1–120 字的习惯名称。");
      return;
    }

    const trimmedColor = color.trim();
    if (!isValidHabitHex(trimmedColor)) {
      setValidationError("请输入合法的 HEX 颜色值，例如 #8EADC8。");
      return;
    }

    let parsedTarget: number | null = null;
    let trimmedUnit: string | null = null;
    let parsedQuickIncrement: number | null = null;

    if (type === "numeric") {
      parsedTarget = Number(targetInput);
      if (!targetInput.trim() || !Number.isFinite(parsedTarget) || parsedTarget <= 0) {
        setValidationError("数值型习惯的目标值必须大于 0。");
        return;
      }
      trimmedUnit = unit.trim();
      if (!trimmedUnit || trimmedUnit.length > 32) {
        setValidationError("请填写 1–32 字的数值单位，例如 ml、km、页。");
        return;
      }
      if (quickIncrementInput.trim() !== "") {
        const candidate = Number(quickIncrementInput);
        if (!Number.isFinite(candidate) || candidate <= 0) {
          setValidationError("快捷打卡值必须为大于 0 的有效数字。");
          return;
        }
        parsedQuickIncrement = candidate;
      }
    }

    if (repeatMode === "custom" && weekdays.length === 0) {
      setValidationError("请至少选择一个重复星期。");
      return;
    }

    const scheduleWeekdays = repeatMode === "daily" ? null : [...weekdays].sort((a, b) => a - b);

    if (mode === "create") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
        setValidationError("请选择有效的开始日期。");
        return;
      }
      const payload: HabitCreate = {
        name: trimmedName,
        icon,
        color: trimmedColor,
        type,
        weekdays: scheduleWeekdays,
        start_date: startDate,
        ...(type === "numeric"
          ? {
              target_value: parsedTarget,
              unit: trimmedUnit,
              ...(parsedQuickIncrement !== null ? { quick_increment: parsedQuickIncrement } : {}),
            }
          : {}),
      };
      onCreate?.(payload);
      return;
    }

    if (!initialHabit || !effectiveRule) return;
    const patch: Record<string, unknown> = {};
    if (trimmedName !== initialHabit.name) patch.name = trimmedName;
    if (icon !== initialHabit.icon) patch.icon = icon;
    if (trimmedColor !== initialHabit.color) patch.color = trimmedColor;

    const typeChanged = type !== initialHabit.type;
    if (typeChanged) {
      patch.type = type;
      if (type === "completion") {
        patch.unit = null;
        patch.target_value = null;
        patch.quick_increment = null;
      } else {
        patch.unit = trimmedUnit;
        patch.target_value = parsedTarget;
        patch.quick_increment = parsedQuickIncrement;
      }
    } else if (type === "numeric") {
      if (trimmedUnit !== initialHabit.unit) patch.unit = trimmedUnit;
      if (parsedTarget !== effectiveRule.target_value) patch.target_value = parsedTarget;
      if (parsedQuickIncrement !== (initialHabit.quick_increment ?? null)) {
        patch.quick_increment = parsedQuickIncrement;
      }
    }

    if (!sameWeekdays(scheduleWeekdays, effectiveRule.weekdays)) {
      patch.weekdays = scheduleWeekdays;
    }

    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }
    onUpdate?.(initialHabit.id, patch as HabitPatch);
  }

  const activeError = validationError ?? error;

  return (
    <HabitResponsiveSheet
      open
      busy={busy}
      closeLabel={mode === "create" ? "关闭新建习惯" : "关闭编辑习惯"}
      onClose={onClose}
      title={mode === "create" ? "新建习惯" : "编辑习惯"}
      contentClassName="max-w-lg"
      footer={
        <>
          <Button type="button" variant="ghost" size="comfortable" disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button type="submit" form={formId} size="comfortable" loading={busy}>
            {mode === "create" ? "创建" : "保存"}
          </Button>
        </>
      }
    >
      <form id={formId} className="space-y-4" onSubmit={handleSubmit} noValidate>
        {/* Lightweight live preview */}
        <div
          className="habit-scope flex items-center justify-between gap-3 rounded-2xl border border-border bg-muted/45 px-3.5 py-2.5"
          style={habitColorStyle(previewHex)}
          aria-hidden="true"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="habit-icon-badge grid size-9 shrink-0 place-items-center rounded-[12px]">
              <HabitIcon icon={icon} className="size-[18px]" />
            </span>
            <span className="truncate text-sm font-semibold text-foreground">
              {name.trim() || "习惯预览"}
            </span>
          </div>
          <div className="flex items-center gap-1">
            {[100, 100, 55, 0, 100].map((pct, index) => (
              <span key={index} className="habit-bar-track relative h-1.5 w-4 overflow-hidden rounded-full">
                {pct > 0 && (
                  <span className="habit-solid-fill absolute inset-y-0 left-0 rounded-full" style={{ width: `${pct}%` }} />
                )}
              </span>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor={nameId} className="block text-xs font-medium text-muted-strong">
            习惯名称
          </label>
          <Input
            id={nameId}
            surface="translucent"
            controlSize="comfortable"
            maxLength={120}
            placeholder="例如：喝水、阅读、散步"
            value={name}
            disabled={busy}
            onChange={(event) => {
              setName(event.currentTarget.value);
              setValidationError(null);
            }}
          />
        </div>

        <fieldset className="space-y-2" disabled={busy}>
          <legend className="text-xs font-medium text-muted-strong">图标</legend>
          <div className="grid grid-cols-7 gap-1.5" data-slot="habit-icon-grid">
            {HABIT_ICON_OPTIONS.map((option) => {
              const selected = option.id === icon;
              const IconComp = option.icon;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-label={option.label}
                  aria-pressed={selected}
                  onClick={() => setIcon(option.id)}
                  style={selected ? habitColorStyle(previewHex) : undefined}
                  className={cn(
                    "habit-scope grid h-9 w-full cursor-pointer place-items-center rounded-xl border transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/30",
                    selected
                      ? "habit-icon-badge border-foreground/25"
                      : "border-border bg-background/25 text-muted-strong hover:bg-background/50 hover:text-foreground",
                  )}
                >
                  <IconComp className="size-4" strokeWidth={1.85} aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="space-y-2" disabled={busy}>
          <legend className="text-xs font-medium text-muted-strong">专属颜色</legend>
          <div className="grid grid-cols-6 justify-items-center gap-x-1 gap-y-1.5 sm:grid-cols-12" data-slot="habit-color-grid">
            {HABIT_COLOR_PRESETS.map((preset) => {
              const selected = toSixDigitHex(color) === preset.value;
              return (
                <button
                  key={preset.value}
                  type="button"
                  aria-label={`${preset.name} ${preset.value}`}
                  aria-pressed={selected}
                  onClick={() => {
                    setColor(preset.value);
                    setValidationError(null);
                  }}
                  className="grid size-8 cursor-pointer place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  <span
                    style={{ backgroundColor: preset.value }}
                    className={cn(
                      "grid size-6 place-items-center rounded-full border border-black/10 transition-transform",
                      selected && "ring-2 ring-foreground/60 ring-offset-2 ring-offset-background",
                    )}
                  >
                    {selected && <Check className="size-3 text-white drop-shadow-xs" aria-hidden="true" />}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2 pt-0.5">
            <ThemeColorDialog
              title="自定义习惯颜色"
              value={previewHex}
              disabled={busy}
              onApply={async (nextHex) => {
                setColor(nextHex);
                setValidationError(null);
                return true;
              }}
            />
            <Input
              id={colorId}
              surface="translucent"
              controlSize="default"
              className="font-mono text-xs"
              value={color}
              aria-label="自定义 HEX 色值"
              placeholder="#8EADC8"
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                setColor(event.currentTarget.value);
                setValidationError(null);
              }}
            />
          </div>
        </fieldset>

        <fieldset className="space-y-2" disabled={busy || locked}>
          <legend className="text-xs font-medium text-muted-strong">打卡类型</legend>
          <HabitSegmentedControl
            options={TYPE_OPTIONS}
            value={type}
            disabled={busy || locked}
            ariaLabel="选择打卡类型"
            onChange={(nextType) => {
              setType(nextType);
              setValidationError(null);
            }}
          />
          {locked && (
            <p className="text-xs text-muted-foreground">已有打卡记录，打卡类型与单位不可修改。</p>
          )}
        </fieldset>

        {type === "numeric" && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor={targetId} className="block text-xs font-medium text-muted-strong">
                  每日目标
                </label>
                <Input
                  id={targetId}
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  surface="translucent"
                  controlSize="comfortable"
                  placeholder="例如：1500"
                  value={targetInput}
                  disabled={busy}
                  onChange={(event) => {
                    setTargetInput(event.currentTarget.value);
                    setValidationError(null);
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor={unitId} className="block text-xs font-medium text-muted-strong">
                  单位
                </label>
                <Input
                  id={unitId}
                  surface="translucent"
                  controlSize="comfortable"
                  maxLength={32}
                  placeholder="例如：ml、km、页"
                  value={unit}
                  disabled={busy || locked}
                  onChange={(event) => {
                    setUnit(event.currentTarget.value);
                    setValidationError(null);
                  }}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor={quickIncrementId} className="block text-xs font-medium text-muted-strong">
                快捷打卡值（选填）{unit.trim() ? ` · ${unit.trim()}` : ""}
              </label>
              <Input
                id={quickIncrementId}
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                surface="translucent"
                controlSize="comfortable"
                placeholder={unit.trim() ? `例如：250 (${unit.trim()})` : "例如：250"}
                value={quickIncrementInput}
                disabled={busy}
                onChange={(event) => {
                  setQuickIncrementInput(event.currentTarget.value);
                  setValidationError(null);
                }}
              />
              <p className="text-xs text-muted-foreground">设置后，可在首页一键增加该数值。</p>
            </div>
          </div>
        )}

        <fieldset className="space-y-2" disabled={busy}>
          <legend className="text-xs font-medium text-muted-strong">重复周期</legend>
          <HabitSegmentedControl
            options={REPEAT_OPTIONS}
            value={repeatMode}
            disabled={busy}
            ariaLabel="选择重复周期"
            onChange={(nextMode) => {
              setRepeatMode(nextMode);
              if (nextMode === "custom" && weekdays.length === 0) setWeekdays([1, 2, 3, 4, 5]);
              setValidationError(null);
            }}
          />

          {repeatMode === "custom" && (
            <div className="grid grid-cols-7 gap-1 pt-1" role="group" aria-label="选择重复星期">
              {ISO_WEEKDAYS.map((dayItem) => {
                const active = weekdays.includes(dayItem.value);
                return (
                  <button
                    key={dayItem.value}
                    type="button"
                    aria-label={dayItem.label}
                    aria-pressed={active}
                    onClick={() => toggleWeekday(dayItem.value)}
                    className={cn(
                      "min-h-9 cursor-pointer rounded-xl border text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/30",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border-strong/40 bg-background/25 text-muted-strong hover:bg-background/50",
                    )}
                  >
                    {dayItem.short}
                  </button>
                );
              })}
            </div>
          )}
        </fieldset>

        <div className="space-y-1.5">
          <label htmlFor={startDateId} className="block text-xs font-medium text-muted-strong">
            开始日期
          </label>
          {mode === "create" ? (
            <HabitStartDateField
              id={startDateId}
              label="开始日期"
              value={startDate}
              businessDate={businessDate}
              disabled={busy}
              onChange={(nextDate) => {
                setStartDate(nextDate);
                setValidationError(null);
              }}
            />
          ) : (
            <p id={startDateId} className="text-sm text-muted-foreground tabular-nums">
              {initialHabit?.start_date}（创建后固定）
            </p>
          )}
        </div>

        {mode === "edit" && initialHabit?.pending_rule && (
          <p className="rounded-xl bg-muted/70 px-3 py-2 text-xs leading-5 text-muted-strong" data-slot="pending-rule-notice">
            已计划于 {initialHabit.pending_rule.effective_from} 起生效：
            {formatRuleSummary(initialHabit, initialHabit.pending_rule)}（今日仍沿用当前规则）。
          </p>
        )}

        {ruleModifiedInEdit && (
          <p className="text-xs leading-5 text-muted-foreground">
            目标或重复周期的修改将默认从下一业务日起生效。
          </p>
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
