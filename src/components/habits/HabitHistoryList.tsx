import { Check, LoaderCircle, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Habit, HabitDay } from "@/domain/habits/habits-types";
import { cn } from "@/lib/utils";
import {
  formatHabitNumber,
  formatMonthHeading,
  formatShortDateWithWeekday,
} from "./habits-format";
import { getDayTarget } from "./habits-state";

interface HabitHistoryListProps {
  readonly habit: Habit;
  readonly month: string;
  readonly businessDate: string;
  readonly days: readonly HabitDay[];
  readonly loading: boolean;
  readonly error: string | null;
  readonly onRetry: () => void;
  readonly onSelectDay: (day: HabitDay) => void;
}

export function HabitHistoryList({
  habit,
  month,
  businessDate,
  days,
  loading,
  error,
  onRetry,
  onSelectDay,
}: HabitHistoryListProps) {
  const sortedDesc = [...days]
    .filter((day) => day.record !== null)
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <section className="mist-glass rounded-[24px] p-4 sm:p-5" aria-labelledby="habit-history-heading">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="habit-history-heading" className="text-sm font-semibold text-foreground">
          {formatMonthHeading(month)} 记录
        </h2>
        {loading && (
          <LoaderCircle
            className="size-3.5 animate-spin text-muted-foreground motion-reduce:animate-none"
            aria-label="正在加载记录"
          />
        )}
      </div>

      {error && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-destructive-subtle px-3 py-2 text-xs text-destructive-foreground">
          <p role="alert" className="min-w-0 flex-1">{error}</p>
          <Button type="button" variant="soft-primary" size="compact" onClick={onRetry}>
            重试
          </Button>
        </div>
      )}

      {!loading && !error && sortedDesc.length === 0 ? (
        <p className="py-4 text-center text-xs text-muted-foreground">
          本月暂无打卡记录，点击上方日历日期可随时补卡或记录。
        </p>
      ) : (
        <ul className="divide-y divide-border" aria-label="当月打卡记录列表">
          {sortedDesc.map((day) => {
            const record = day.record!;
            const target = getDayTarget(day, habit.rule.target_value);
            const unitSuffix = habit.unit ? ` ${habit.unit}` : "";

            return (
              <li key={day.date} className="py-2.5 first:pt-0 last:pb-0">
                <button
                  type="button"
                  onClick={() => onSelectDay(day)}
                  className="group flex w-full cursor-pointer items-start justify-between gap-3 rounded-xl px-1.5 py-1 text-left transition-colors hover:bg-background/35 outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                  aria-label={`编辑 ${formatShortDateWithWeekday(day.date, businessDate)} 记录`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <time dateTime={day.date} className="text-sm font-medium text-foreground">
                        {formatShortDateWithWeekday(day.date, businessDate)}
                      </time>
                      {day.availability === "archived" && (
                        <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-strong">
                          归档期
                        </span>
                      )}
                      {day.availability === "active" && !day.planned && (
                        <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-strong">
                          非计划日
                        </span>
                      )}
                    </div>

                    {record.note && (
                      <p className="break-words text-xs leading-5 text-muted-foreground">
                        {record.note}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2 pt-0.5">
                    {habit.type === "numeric" ? (
                      <span className="text-xs tabular-nums">
                        <span
                          className={cn(
                            "font-semibold",
                            record.completed ? "habit-ink-text" : "text-foreground",
                          )}
                        >
                          {formatHabitNumber(record.value ?? 0)}
                        </span>
                        {target !== null && (
                          <span className="text-muted-foreground">
                            {" / "}
                            {formatHabitNumber(target)}
                            {unitSuffix}
                          </span>
                        )}
                      </span>
                    ) : (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
                          record.completed
                            ? "habit-icon-badge"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        {record.completed && <Check className="size-3" strokeWidth={2.5} aria-hidden="true" />}
                        {record.completed ? "已完成" : "未完成"}
                      </span>
                    )}
                    <Pencil
                      className="size-3.5 text-muted-foreground opacity-60 transition-opacity group-hover:opacity-100"
                      aria-hidden="true"
                    />
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
