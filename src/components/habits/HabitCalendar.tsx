import { createContext, useContext, useMemo } from "react";
import { zhCN } from "date-fns/locale";
import { ChevronLeft, ChevronRight, LoaderCircle } from "lucide-react";
import type { DayButton } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar, CalendarDayButton } from "@/components/ui/calendar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Habit, HabitCalendar as HabitCalendarData, HabitDay } from "@/domain/habits/habits-types";
import {
  formatHabitNumber,
  formatMonthHeading,
  formatShortMonthDay,
  monthKeyFromIso,
  parseIsoDate,
  parseMonthKey,
  shiftMonthKey,
  toIsoDate,
} from "./habits-format";
import { getDayTarget, getDayVisualState, isDayInteractive } from "./habits-state";

interface HabitCalendarProps {
  readonly habit: Habit;
  readonly month: string;
  readonly businessDate: string;
  readonly calendar: HabitCalendarData | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly onMonthChange: (nextMonth: string) => void;
  readonly onRetry: () => void;
  readonly onSelectDay: (day: HabitDay) => void;
}

interface CalendarCellContextValue {
  readonly habitType: Habit["type"];
  readonly businessDate: string;
  readonly dayMap: ReadonlyMap<string, HabitDay>;
  readonly onSelectDay: (day: HabitDay) => void;
}

const CalendarCellContext = createContext<CalendarCellContextValue | null>(null);
const FIRST_MONTH = new Date(2000, 0, 1);
const LAST_MONTH = new Date(2099, 11, 1);

function HabitCalendarDayButton(props: React.ComponentProps<typeof DayButton>) {
  const ctx = useContext(CalendarCellContext);
  const iso = toIsoDate(props.day.date);
  const day = ctx?.dayMap.get(iso);
  const visual = day && ctx ? getDayVisualState(day, ctx.habitType, ctx.businessDate) : null;
  const interactive = day && ctx ? isDayInteractive(day, ctx.businessDate) : false;

  return (
    <CalendarDayButton
      {...props}
      disabled={!interactive}
      onClick={(event) => {
        props.onClick?.(event);
      }}
    >
      <span>{props.day.date.getDate()}</span>
      {visual?.kind === "partial" && (
        <span
          aria-hidden="true"
          className="habit-bar-track pointer-events-none absolute inset-x-1.5 bottom-1 h-1 overflow-hidden rounded-full"
        >
          <span
            className="habit-solid-fill block h-full rounded-full"
            style={{ width: `${visual.progressPercent}%` }}
          />
        </span>
      )}
    </CalendarDayButton>
  );
}

const CALENDAR_COMPONENTS = { DayButton: HabitCalendarDayButton };

export function HabitCalendar({
  habit,
  month,
  businessDate,
  calendar,
  loading,
  error,
  onMonthChange,
  onRetry,
  onSelectDay,
}: HabitCalendarProps) {
  const currentBusinessMonth = monthKeyFromIso(businessDate);
  const isCurrentMonth = month === currentBusinessMonth;
  const monthDate = useMemo(() => parseMonthKey(month), [month]);

  const dayMap = useMemo(() => {
    const map = new Map<string, HabitDay>();
    for (const day of calendar?.days ?? []) {
      map.set(day.date, day);
    }
    return map;
  }, [calendar]);

  const cellContext = useMemo<CalendarCellContextValue>(
    () => ({ habitType: habit.type, businessDate, dayMap, onSelectDay }),
    [businessDate, dayMap, habit.type, onSelectDay],
  );

  function getVisual(date: Date) {
    const iso = toIsoDate(date);
    const day = dayMap.get(iso);
    if (!day) return null;
    return { day, state: getDayVisualState(day, habit.type, businessDate) };
  }

  return (
    <section className="mist-glass rounded-[24px] p-4 sm:p-5" aria-labelledby="habit-calendar-heading">
      <div className="mb-3 flex items-center justify-between gap-2">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                className="size-10 rounded-xl"
                aria-label="上一个月"
                onClick={() => onMonthChange(shiftMonthKey(month, -1))}
              />
            }
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent>上一个月</TooltipContent>
        </Tooltip>

        <div className="flex items-center gap-2">
          <h2 id="habit-calendar-heading" className="text-sm font-semibold text-foreground" aria-live="polite">
            {formatMonthHeading(month)}
          </h2>
          {!isCurrentMonth && (
            <Button
              type="button"
              variant="soft-primary"
              size="xs"
              onClick={() => onMonthChange(currentBusinessMonth)}
            >
              回到本月
            </Button>
          )}
          {loading && (
            <LoaderCircle
              className="size-3.5 animate-spin text-muted-foreground motion-reduce:animate-none"
              aria-label="正在加载月历"
            />
          )}
        </div>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                className="size-10 rounded-xl"
                aria-label="下一个月"
                onClick={() => onMonthChange(shiftMonthKey(month, 1))}
              />
            }
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent>下一个月</TooltipContent>
        </Tooltip>
      </div>

      {error && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-destructive-subtle px-3 py-2 text-xs text-destructive-foreground">
          <p role="alert" className="min-w-0 flex-1">{error}</p>
          <Button type="button" variant="soft-primary" size="compact" onClick={onRetry}>
            重试
          </Button>
        </div>
      )}

      <CalendarCellContext.Provider value={cellContext}>
        <Calendar
          mode="single"
          selected={undefined}
          onSelect={(date) => {
            if (!date) return;
            const day = dayMap.get(toIsoDate(date));
            if (day && isDayInteractive(day, businessDate)) {
              onSelectDay(day);
            }
          }}
          disabled={(date) => {
            const day = dayMap.get(toIsoDate(date));
            return !day || !isDayInteractive(day, businessDate);
          }}
          hideNavigation
          showOutsideDays={false}
          locale={zhCN}
          weekStartsOn={1}
          startMonth={FIRST_MONTH}
          endMonth={LAST_MONTH}
          month={monthDate}
          today={parseIsoDate(businessDate)}
          onMonthChange={(next) =>
            onMonthChange(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`)
          }
          className="habit-calendar w-full p-0 [--cell-size:0px]"
          classNames={{
            month: "w-full",
            month_grid: "w-full table-fixed",
            weekdays: "table-row",
            weekday: "h-7 text-center text-xs font-normal text-muted-foreground",
            week: "table-row",
            day: "group/day relative p-0.5 text-center",
            day_button: "aspect-auto h-10 min-w-0 rounded-xl text-xs sm:h-11",
            today: "bg-transparent",
            disabled: "text-muted-foreground",
          }}
          modifiers={{
            completed: (date) => getVisual(date)?.state.kind === "completed",
            partial: (date) => getVisual(date)?.state.kind === "partial",
            planned: (date) => getVisual(date)?.state.kind === "planned_empty",
            unplanned: (date) => getVisual(date)?.state.kind === "unplanned_empty",
            archived: (date) => Boolean(getVisual(date)?.state.isArchivedPeriod),
            beforeStart: (date) => getVisual(date)?.state.kind === "before_start",
            future: (date) => getVisual(date)?.state.kind === "future",
            futurePlanned: (date) => {
              const item = getVisual(date);
              return Boolean(item && item.state.kind === "future" && item.day.planned);
            },
          }}
          modifiersClassNames={{
            completed: "habit-cal-completed",
            partial: "habit-cal-partial",
            planned: "habit-cal-planned",
            unplanned: "habit-cal-unplanned",
            archived: "habit-cal-archived",
            beforeStart: "habit-cal-before-start",
            future: "habit-cal-future",
            futurePlanned: "habit-cal-future-planned",
          }}
          components={CALENDAR_COMPONENTS}
          labels={{
            labelDayButton: (date) => {
              const iso = toIsoDate(date);
              const day = dayMap.get(iso);
              const parts: string[] = [formatShortMonthDay(iso)];
              if (iso === businessDate) parts.push("今天");
              if (!day) return parts.join("，");
              if (day.availability === "before_start") parts.push("开始日期之前");
              else if (iso > businessDate) parts.push(day.planned ? "未来计划日，不可记录" : "未来日期，不可记录");
              else {
                if (day.availability === "archived") parts.push("归档期间");
                else if (!day.planned) parts.push("非计划日");
                if (habit.type === "numeric" && day.record) {
                  const target = getDayTarget(day, habit.rule.target_value);
                  const unit = habit.unit ? ` ${habit.unit}` : "";
                  parts.push(
                    target !== null
                      ? `${formatHabitNumber(day.record.value ?? 0)} / ${formatHabitNumber(target)}${unit}`
                      : `${formatHabitNumber(day.record.value ?? 0)}${unit}`,
                  );
                } else {
                  parts.push(day.record?.completed ? "已完成" : "未完成");
                }
              }
              return parts.join("，");
            },
          }}
        />
      </CalendarCellContext.Provider>
    </section>
  );
}
