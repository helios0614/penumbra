import type { Habit, HabitDay } from "@/domain/habits/habits-types";
import { cn } from "@/lib/utils";
import { dayOfMonthLabel, formatHabitNumber, formatShortMonthDay } from "./habits-format";
import { getDayTarget, getDayVisualState, isDayInteractive } from "./habits-state";

interface HabitSevenDayBarProps {
  readonly habit: Habit;
  readonly days: readonly HabitDay[];
  readonly businessDate: string;
  readonly onSelectDay: (day: HabitDay) => void;
}

function describeDayLabel(habit: Habit, day: HabitDay, businessDate: string): string {
  const parts: string[] = [formatShortMonthDay(day.date)];
  if (day.date === businessDate) parts.push("今天");
  if (day.availability === "before_start") {
    parts.push("开始日期之前，不可记录");
    return parts.join("，");
  }
  if (day.availability === "archived") parts.push("归档期间");
  else if (!day.planned) parts.push("非计划日");

  if (habit.type === "numeric") {
    const target = getDayTarget(day, habit.rule.target_value);
    const val = day.record?.value ?? 0;
    const unit = habit.unit ? ` ${habit.unit}` : "";
    if (day.record) {
      parts.push(
        target !== null
          ? `${formatHabitNumber(val)} / ${formatHabitNumber(target)}${unit}`
          : `${formatHabitNumber(val)}${unit}`,
      );
      if (day.record.completed) parts.push("已完成");
    } else {
      parts.push("未记录");
    }
  } else {
    parts.push(day.record?.completed ? "已完成" : "未完成");
  }
  return `${parts.join("，")}，点击查看或编辑`;
}

export function HabitSevenDayBar({
  habit,
  days,
  businessDate,
  onSelectDay,
}: HabitSevenDayBarProps) {
  return (
    <div
      className="mt-3 grid grid-cols-7 gap-1.5"
      role="group"
      aria-label={`${habit.name} 最近七日记录`}
      data-slot="habit-seven-day-bar"
    >
      {days.map((day) => {
        const state = getDayVisualState(day, habit.type, businessDate);
        const interactive = isDayInteractive(day, businessDate);
        const isToday = day.date === businessDate;

        return (
          <button
            key={day.date}
            type="button"
            disabled={!interactive}
            aria-label={describeDayLabel(habit, day, businessDate)}
            data-day={day.date}
            data-day-state={state.kind}
            data-today={isToday || undefined}
            onClick={(event) => {
              event.stopPropagation();
              if (interactive) onSelectDay(day);
            }}
            onKeyDown={(event) => {
              event.stopPropagation();
            }}
            className={cn(
              "group/day flex min-w-0 flex-col items-center gap-1.5 rounded-lg py-1 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/30 motion-reduce:transition-none",
              interactive ? "cursor-pointer hover:bg-background/35" : "cursor-default",
            )}
          >
            <span
              className={cn(
                "text-[11px] leading-none tabular-nums",
                isToday ? "font-semibold text-foreground" : "font-normal text-muted-foreground",
                state.kind === "before_start" && "opacity-45",
              )}
            >
              {dayOfMonthLabel(day.date)}
            </span>

            <span
              aria-hidden="true"
              className={cn(
                "relative flex h-[7px] w-full items-center justify-center overflow-hidden rounded-full",
                state.kind === "before_start" && "bg-muted/40 opacity-35",
                state.kind === "planned_empty" && "habit-bar-track",
                state.kind === "partial" && "habit-bar-track",
                state.kind === "completed" && "habit-solid-fill",
                state.kind === "unplanned_empty" && "bg-muted/75 dark:bg-muted/50",
                state.kind === "archived_empty" && "habit-bar-archived bg-muted/45",
                state.isArchivedPeriod && state.hasRecord && "ring-1 ring-inset ring-foreground/20",
              )}
            >
              {state.kind === "partial" && (
                <span
                  className="habit-solid-fill absolute inset-y-0 left-0 rounded-full"
                  style={{ width: `${state.progressPercent}%` }}
                />
              )}
              {state.kind === "unplanned_empty" && (
                <span className="h-[1.5px] w-2 rounded-full bg-muted-foreground/45" />
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
