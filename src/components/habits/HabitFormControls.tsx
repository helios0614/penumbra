import { useState } from "react";
import { zhCN } from "date-fns/locale";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  formatMonthHeading,
  monthKeyFromIso,
  parseIsoDate,
  parseMonthKey,
  shiftMonthKey,
  toIsoDate,
} from "./habits-format";

export interface HabitSegmentOption<T extends string> {
  readonly value: T;
  readonly label: string;
}

/**
 * Habits-local segmented control sized to match Penumbra's 44px (h-11 / comfortable)
 * input controls, with nested 8px inner radius and 36px inner selection pills.
 * Keeps global SegmentedControlItem defaults unchanged for other pages.
 */
export function HabitSegmentedControl<T extends string>({
  options,
  value,
  disabled = false,
  ariaLabel,
  onChange,
}: {
  readonly options: readonly HabitSegmentOption<T>[];
  readonly value: T;
  readonly disabled?: boolean;
  readonly ariaLabel?: string;
  readonly onChange: (next: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      data-slot="habit-segmented-control"
      className="grid min-h-11 grid-cols-2 items-stretch gap-1 rounded-[var(--radius-control)] border border-border-strong/35 bg-muted/60 p-1"
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            disabled={disabled}
            aria-pressed={selected}
            onClick={() => {
              if (!disabled && !selected) onChange(option.value);
            }}
            className={cn(
              "inline-flex min-h-9 cursor-pointer items-center justify-center rounded-[8px] px-3 py-1 text-xs font-medium leading-4 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none",
              selected
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-strong hover:bg-background/50 hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Date picker reusing Penumbra's Popover + Calendar composition (matching ScheduleDateField)
 * while anchoring `today` to the backend business date rather than browser local time.
 */
export function HabitStartDateField({
  id,
  label,
  value,
  businessDate,
  disabled = false,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly businessDate: string;
  readonly disabled?: boolean;
  readonly onChange: (next: string) => void;
}) {
  const validIso = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const selected = validIso ? parseIsoDate(value) : undefined;
  const today = parseIsoDate(businessDate);
  const businessMonth = monthKeyFromIso(businessDate);

  const [open, setOpen] = useState(false);
  const [monthKey, setMonthKey] = useState(() => (validIso ? monthKeyFromIso(value) : businessMonth));

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen && disabled) return;
        if (nextOpen) {
          setMonthKey(validIso ? monthKeyFromIso(value) : businessMonth);
        }
        setOpen(nextOpen);
      }}
    >
      <PopoverTrigger
        id={id}
        disabled={disabled}
        aria-label={`${label}，${value || "未设置"}`}
        data-slot="habit-start-date-trigger"
        render={
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 w-full min-w-0 justify-between rounded-[var(--radius-control)] border border-border-strong/50 bg-background/25 px-3 text-sm font-normal text-foreground shadow-sm hover:bg-background/35"
          />
        }
      >
        <span className="min-w-0 tabular-nums [overflow-wrap:anywhere]">{value || "选择日期"}</span>
        <CalendarDays className="size-4 text-muted-strong" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="scrollbar-none max-h-(--available-height) w-auto max-w-[calc(100vw-2rem)] gap-1 overflow-auto p-2.5"
        aria-label={label}
      >
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            className="size-9 rounded-xl"
            aria-label="上个月"
            title="上个月"
            disabled={disabled}
            onClick={() => setMonthKey((current) => shiftMonthKey(current, -1))}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
          <span className="text-sm font-medium text-foreground">{formatMonthHeading(monthKey)}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            className="size-9 rounded-xl"
            aria-label="下个月"
            title="下个月"
            disabled={disabled}
            onClick={() => setMonthKey((current) => shiftMonthKey(current, 1))}
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <Calendar
          mode="single"
          locale={zhCN}
          weekStartsOn={1}
          month={parseMonthKey(monthKey)}
          onMonthChange={(next) =>
            setMonthKey(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`)
          }
          selected={selected}
          today={today}
          disabled={disabled}
          className="[--cell-size:min(2.5rem,calc((100vw-5rem)/7))] px-0 py-1"
          onSelect={(date) => {
            if (disabled || !date) return;
            onChange(toIsoDate(date));
            setOpen(false);
          }}
        />

        {value !== businessDate && (
          <div className="flex justify-end border-t border-border pt-1.5">
            <Button
              type="button"
              variant="ghost"
              size="compact"
              disabled={disabled}
              onClick={() => {
                onChange(businessDate);
                setMonthKey(businessMonth);
                setOpen(false);
              }}
            >
              回到今天
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
