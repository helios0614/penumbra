import { Check, LoaderCircle, Plus } from "lucide-react";
import type { HabitDay, OverviewHabit } from "@/domain/habits/habits-types";
import { cn } from "@/lib/utils";
import { habitColorStyle } from "./habits-colors";
import { formatHabitNumber, formatShortMonthDay } from "./habits-format";
import { HabitIcon } from "./habits-icons";
import { HabitSevenDayBar } from "./HabitSevenDayBar";
import { computeProgressPercent, getDayTarget } from "./habits-state";

interface HabitCardProps {
  readonly item: OverviewHabit;
  readonly businessDate: string;
  readonly toggling: boolean;
  readonly onOpenDetail: (habitId: string) => void;
  readonly onQuickToggle: (item: OverviewHabit) => void;
  readonly onQuickIncrement: (item: OverviewHabit) => void;
  readonly onOpenDayEditor: (item: OverviewHabit, day: HabitDay, today?: boolean) => void;
}

function habitStatusCaption(item: OverviewHabit): string {
  const { habit, today, current_streak } = item;
  if (today.availability === "before_start") {
    return `将于 ${formatShortMonthDay(habit.start_date)} 开始`;
  }
  if (current_streak > 0) {
    return `连续 ${current_streak} 天`;
  }
  if (habit.type === "numeric") {
    if (!today.planned && !today.record) return "今日非计划";
    return "今日累计";
  }
  if (!today.planned) {
    return today.record?.completed ? "非计划已完成" : "今日非计划";
  }
  return today.record?.completed ? "今日已完成" : "今日待完成";
}

export function HabitCard({
  item,
  businessDate,
  toggling,
  onOpenDetail,
  onQuickToggle,
  onQuickIncrement,
  onOpenDayEditor,
}: HabitCardProps) {
  const { habit, today, recent_days } = item;
  const beforeStart = today.availability === "before_start";
  const isCompleted = Boolean(today.record?.completed);
  const currentValue = today.record?.value ?? 0;
  const targetValue = getDayTarget(today, habit.rule.target_value);
  const progressPercent = computeProgressPercent(currentValue, targetValue);

  return (
    <article
      className="habit-scope mist-glass rounded-[22px] p-3.5 transition-colors hover:bg-white/55 dark:hover:bg-white/[0.06] sm:p-4"
      style={habitColorStyle(habit.color)}
      data-slot="habit-card"
      data-habit-id={habit.id}
      onClick={() => onOpenDetail(habit.id)}
    >
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onOpenDetail(habit.id);
          }}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
          aria-label={`查看 ${habit.name} 详情`}
        >
          <span className="habit-icon-badge grid size-10 shrink-0 place-items-center rounded-[14px]">
            <HabitIcon icon={habit.icon} className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold leading-5 text-foreground">
              {habit.name}
            </span>
            <span className="mt-0.5 block truncate text-xs leading-4 text-muted-foreground">
              {habitStatusCaption(item)}
            </span>
          </span>
        </button>

        {habit.type === "completion" ? (
          <button
            type="button"
            disabled={beforeStart || toggling}
            aria-pressed={isCompleted}
            aria-busy={toggling || undefined}
            aria-label={isCompleted ? `撤销 ${habit.name} 今日打卡` : `完成 ${habit.name} 今日打卡`}
            data-slot="habit-quick-toggle"
            onClick={(event) => {
              event.stopPropagation();
              if (!beforeStart && !toggling) onQuickToggle(item);
            }}
            onKeyDown={(event) => event.stopPropagation()}
            className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <span
              className={cn(
                "grid size-9 place-items-center rounded-full border transition-colors motion-reduce:transition-none",
                isCompleted
                  ? "habit-solid-fill border-transparent"
                  : "border-border-strong/75 bg-background/30 text-muted-foreground hover:border-foreground/35",
              )}
            >
              {toggling ? (
                <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : isCompleted ? (
                <Check className="size-4" strokeWidth={2.5} aria-hidden="true" />
              ) : null}
            </span>
          </button>
        ) : (
          <div className="flex shrink-0 items-center gap-2">
            <div className="text-right">
              <div className="text-xs leading-4 tabular-nums">
                <span className="habit-ink-text text-sm font-semibold">
                  {formatHabitNumber(currentValue)}
                </span>
                {targetValue !== null && (
                  <span className="text-muted-foreground">
                    {" / "}
                    {formatHabitNumber(targetValue)}
                    {habit.unit ? ` ${habit.unit}` : ""}
                  </span>
                )}
              </div>
              <div
                className="habit-bar-track mt-1.5 h-1.5 w-20 overflow-hidden rounded-full sm:w-24"
                aria-hidden="true"
              >
                <div
                  className="habit-solid-fill h-full rounded-full transition-[width] duration-200 motion-reduce:transition-none"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            {habit.quick_increment !== null ? (
              <button
                type="button"
                disabled={beforeStart || toggling}
                aria-busy={toggling || undefined}
                aria-label={`为 ${habit.name} 快速增加 ${String(habit.quick_increment)}${habit.unit ? ` ${habit.unit}` : ""}`}
                data-slot="habit-quick-increment"
                onClick={(event) => {
                  event.stopPropagation();
                  if (!beforeStart && !toggling) onQuickIncrement(item);
                }}
                onKeyDown={(event) => event.stopPropagation()}
                className="inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <span className="habit-quick-pill inline-flex h-9 min-w-[3.25rem] items-center justify-center rounded-full border px-2.5 text-xs font-semibold tabular-nums transition-colors hover:brightness-95 dark:hover:brightness-110">
                  {toggling ? (
                    <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  ) : (
                    `+${String(habit.quick_increment)}`
                  )}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={beforeStart}
                aria-label={`记录 ${habit.name} 今日数值`}
                data-slot="habit-numeric-record"
                onClick={(event) => {
                  event.stopPropagation();
                  if (!beforeStart) onOpenDayEditor(item, today, true);
                }}
                onKeyDown={(event) => event.stopPropagation()}
                className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <span className="habit-icon-badge grid size-9 place-items-center rounded-full border border-transparent transition-colors hover:brightness-95 dark:hover:brightness-110">
                  <Plus className="size-4" strokeWidth={2.2} aria-hidden="true" />
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      <HabitSevenDayBar
        habit={habit}
        days={recent_days}
        businessDate={businessDate}
        onSelectDay={(day) => onOpenDayEditor(item, day)}
      />
    </article>
  );
}
