import { useEffect, useRef, type RefObject } from "react";
import { addMonths, format, isSameMonth } from "date-fns";
import { zhCN } from "date-fns/locale";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { calendarDate, dateKey, menstrualDayMarkers, type MenstrualDay, type NextPeriodRange } from "./menstrual-calendar";
import { isInvertedRange, type PeriodDraft } from "./menstrual-period-edit";
import "./menstrual-calendar.css";

const markerClasses = {
  actual: "menstrual-actual",
  actualBefore: "menstrual-actual-before",
  actualAfter: "menstrual-actual-after",
  forecast: "menstrual-forecast",
  nextPeriod: "menstrual-next-period",
  nextPeriodStart: "menstrual-next-period-start",
  estimated: "menstrual-estimated",
  estimatedBefore: "menstrual-estimated-before",
  estimatedAfter: "menstrual-estimated-after",
  daily: "menstrual-daily",
} as const;

const firstMonth = calendarDate("0001-01-01");
const lastMonth = calendarDate("9999-12-01");

export function focusMenstrualCalendar(grid: HTMLDivElement | null, preferredDate?: string | null) {
  const preferred = preferredDate
    ? grid?.querySelector<HTMLButtonElement>(`td[data-day="${preferredDate}"]:not([data-hidden]) > button`)
    : null;
  (preferred ?? grid?.querySelector<HTMLButtonElement>('tbody button[tabindex="0"]'))?.focus({ preventScroll: true });
}

interface MenstrualCalendarProps {
  readonly gridRef: RefObject<HTMLDivElement | null>;
  readonly today: string;
  readonly draft: PeriodDraft | null;
  readonly busy: boolean;
  readonly month: Date;
  readonly selected: string;
  readonly nextRange: NextPeriodRange | null;
  readonly onMonthChange: (month: Date) => void;
  readonly onSelect: (date: string) => void;
  readonly describeDay: (date: string) => MenstrualDay;
}

export function MenstrualCalendar({ gridRef, today, month, selected, nextRange, draft, busy, onMonthChange, onSelect, describeDay }: MenstrualCalendarProps) {
  const editing = Boolean(draft);
  const wasEditing = useRef(editing);
  useEffect(() => {
    if (wasEditing.current === editing) return;
    wasEditing.current = editing;
    focusMenstrualCalendar(gridRef.current);
  }, [editing, gridRef]);

  const range = draft ? {
    mode: "range" as const,
    selected: { from: calendarDate(draft.start), to: draft.end && !isInvertedRange(draft) ? calendarDate(draft.end) : undefined },
    // Consume the clicked date; DayPicker's default range can finish on the first click.
    onSelect: (_range: unknown, date: Date) => { if (!busy) onSelect(dateKey(date)); },
  } : {
    mode: "single" as const,
    required: true as const,
    selected: calendarDate(selected),
    onSelect: (date: Date) => onSelect(dateKey(date)),
  };
  const markersByDate = new Map<string, ReturnType<typeof menstrualDayMarkers>>();
  function markers(date: Date) {
    const key = dateKey(date);
    const existing = markersByDate.get(key);
    if (existing) return existing;
    const result = menstrualDayMarkers(key, describeDay(key), isSameMonth(date, month) ? nextRange : null);
    markersByDate.set(key, result);
    return result;
  }

  return <>
    <div className="flex items-center justify-between gap-2">
      <Tooltip>
        <TooltipTrigger render={<Button variant="ghost" className="size-11" aria-label="上个月" disabled={isSameMonth(month, firstMonth)}
          onClick={() => onMonthChange(addMonths(month, -1))} />}>
          <ChevronLeft aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent>上个月</TooltipContent>
      </Tooltip>
      <h2 className="text-center text-base font-semibold" aria-live="polite">{format(month, "yyyy 年 M 月")}</h2>
      <Tooltip>
        <TooltipTrigger render={<Button variant="ghost" className="size-11" aria-label="下个月" disabled={isSameMonth(month, lastMonth)}
          onClick={() => onMonthChange(addMonths(month, 1))} />}>
          <ChevronRight aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent>下个月</TooltipContent>
      </Tooltip>
    </div>
    <div ref={gridRef}>
      <Calendar
        {...range}
        hideNavigation
        showOutsideDays={false}
        locale={zhCN}
        weekStartsOn={1}
        startMonth={firstMonth}
        endMonth={lastMonth}
        today={calendarDate(today)}
        month={month}
        onMonthChange={onMonthChange}
        className={`menstrual-calendar w-full p-0 [--cell-size:0px]${editing ? " menstrual-calendar--editing" : ""}`}
        classNames={{
          month: "w-full",
          month_grid: "w-full table-fixed",
          weekdays: "table-row",
          weekday: "h-7 text-center text-xs font-normal text-muted-strong",
          week: "table-row",
          day: "group/day relative p-0.5 text-center",
          day_button: "aspect-auto h-9 min-w-0 sm:h-11",
          today: "font-semibold",
          range_start: "menstrual-draft-start",
          range_middle: "menstrual-draft-middle",
          range_end: "menstrual-draft-end",
        }}
        modifiers={{
          actual: date => markers(date).actual,
          actualBefore: date => markers(date).actualBefore,
          actualAfter: date => markers(date).actualAfter,
          forecast: date => markers(date).forecast,
          nextPeriod: date => markers(date).nextPeriod,
          nextPeriodStart: date => dateKey(date) === nextRange?.start && markers(date).nextPeriod,
          estimated: date => markers(date).estimated,
          estimatedBefore: date => markers(date).estimatedBefore,
          estimatedAfter: date => markers(date).estimatedAfter,
          daily: date => markers(date).daily,
        }}
        modifiersClassNames={markerClasses}
        labels={{
          labelDayButton: (date, modifiers) => [
            format(date, "yyyy年M月d日 EEEE", { locale: zhCN }),
            modifiers.today && "今天",
            modifiers.selected && (draft ? "范围草稿" : "已选中"),
            draft?.start === dateKey(date) && "草稿开始日",
            draft?.end === dateKey(date) && "草稿结束日",
            modifiers.actual && "已记录经期",
            modifiers.daily && "有每日记录",
            modifiers.nextPeriodStart ? "预计开始日" : modifiers.forecast && "有预测信息",
          ].filter(Boolean).join("，"),
        }}
      />
    </div>
    <ul aria-label="日历图例" className="menstrual-range-legend mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-strong">
      {draft && <li className="flex items-center gap-1.5"><span className="h-0.5 w-3 rounded-full bg-primary-ink" aria-hidden="true" />范围草稿</li>}
      <li className="flex items-center gap-1.5"><span className="size-3 rounded bg-(--menstrual-actual-fill)" aria-hidden="true" />已记录经期</li>
      <li className="flex items-center gap-1.5"><span className="size-3 rounded border border-dashed border-primary-ink/60" aria-hidden="true" />预计</li>
      <li className="flex items-center gap-1.5"><span className="size-1 rounded-full bg-primary" aria-hidden="true" />有每日记录</li>
    </ul>
  </>;
}
