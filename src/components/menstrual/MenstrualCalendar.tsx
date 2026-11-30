import { addMonths, format, isSameMonth } from "date-fns";
import { zhCN } from "date-fns/locale";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { calendarDate, dateKey, type MenstrualDay } from "./menstrual-calendar";
import "./menstrual-calendar.css";

const firstMonth = calendarDate("0001-01-01");
const lastMonth = calendarDate("9999-12-01");

interface MenstrualCalendarProps {
  readonly today: string;
  readonly month: Date;
  readonly selected: string;
  readonly onMonthChange: (month: Date) => void;
  readonly onSelect: (date: string) => void;
  readonly describeDay: (date: string) => MenstrualDay;
}

export function MenstrualCalendar({ today, month, selected, onMonthChange, onSelect, describeDay }: MenstrualCalendarProps) {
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
    <Calendar
      mode="single"
      required
      hideNavigation
      showOutsideDays={false}
      locale={zhCN}
      weekStartsOn={1}
      startMonth={firstMonth}
      endMonth={lastMonth}
      today={calendarDate(today)}
      month={month}
      onMonthChange={onMonthChange}
      selected={calendarDate(selected)}
      onSelect={date => onSelect(dateKey(date))}
      className="menstrual-calendar w-full p-0 [--cell-size:0px]"
      classNames={{
        month: "w-full",
        month_grid: "w-full table-fixed",
        weekdays: "table-row",
        weekday: "h-7 text-center text-xs font-normal text-muted-strong",
        week: "table-row",
        day: "group/day relative p-0.5 text-center",
        day_button: "aspect-auto h-9 min-w-0 sm:h-11",
        today: "font-semibold",
      }}
      modifiers={{
        actual: date => describeDay(dateKey(date)).records.length > 0,
        forecast: date => {
          const day = describeDay(dateKey(date));
          return Boolean(day.nextStart || day.endEstimates.length);
        },
        daily: date => describeDay(dateKey(date)).records.some(record => record.daily),
      }}
      modifiersClassNames={{ actual: "menstrual-actual", forecast: "menstrual-forecast", daily: "menstrual-daily" }}
      labels={{
        labelDayButton: (date, modifiers) => [
          format(date, "yyyy年M月d日 EEEE", { locale: zhCN }),
          modifiers.today && "今天",
          modifiers.selected && "已选中",
          modifiers.actual && "已记录经期",
          modifiers.daily && "有每日记录",
          modifiers.forecast && "有预测信息",
        ].filter(Boolean).join("，"),
      }}
    />
    <ul aria-label="日历图例" className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-strong">
      <li className="flex items-center gap-1.5"><span className="size-3 rounded bg-primary-subtle ring-1 ring-primary/35" aria-hidden="true" />已记录经期</li>
      <li className="flex items-center gap-1.5"><span className="size-3 rounded border border-dashed border-primary-ink/60" aria-hidden="true" />预计</li>
      <li className="flex items-center gap-1.5"><span className="size-1 rounded-full bg-current" aria-hidden="true" />有每日记录</li>
    </ul>
  </>;
}
