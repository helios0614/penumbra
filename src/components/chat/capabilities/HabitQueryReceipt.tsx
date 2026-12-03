import {
  formatHabitQuantity,
  formatHabitReceiptNumber,
  type HabitReceipt,
  type HabitReceiptDayEntry,
  type HabitReceiptItem,
} from "@/domain/message/habit-capability";
import { HabitIcon } from "@/components/habits/habits-icons";
import { habitColorStyle } from "@/components/habits/habits-colors";
import { cn } from "@/lib/utils";
import { SearchText } from "../search-highlight";

type QueryReceipt = Extract<HabitReceipt, { kind: "query_list" | "query_cumulative" | "query_day" | "query_range" }>;

export function queryHeaderMeta(receipt: QueryReceipt) {
  switch (receipt.kind) {
    case "query_list":
      return { title: "习惯列表", statusText: receipt.items.length ? `共 ${receipt.items.length} 项` : "暂无习惯" };
    case "query_cumulative":
      return { title: receipt.habitName, statusText: "累计统计", icon: receipt.icon, color: receipt.color };
    case "query_day":
      return { title: receipt.habitName, statusText: "单日记录", icon: receipt.icon, color: receipt.color };
    case "query_range":
      return {
        title: receipt.habitName,
        statusText: receipt.days.length ? `${receipt.days.length} 条记录` : "暂无记录",
        icon: receipt.icon,
        color: receipt.color,
      };
  }
}

function dayStateLabel(day: HabitReceiptDayEntry) {
  if (!day.hasRecord) return "未记录";
  if (day.completed === true) return day.value !== undefined ? "已达标" : "已完成";
  if (day.completed === false) return day.value !== undefined ? "未达标" : "未完成";
  return "未记录";
}

function dayAmountText(day: HabitReceiptDayEntry) {
  if (day.value === undefined) return undefined;
  return day.targetValue === undefined
    ? formatHabitQuantity(day.value, day.unit)
    : `${formatHabitReceiptNumber(day.value)}/${formatHabitQuantity(day.targetValue, day.unit)}`;
}

export function HabitItemRow({ item }: { readonly item: HabitReceiptItem }) {
  const scopeStyle = item.color ? habitColorStyle(item.color) : undefined;
  const rule = [item.frequency, item.targetText].filter(Boolean).join(" · ");
  const typeLabel = item.type === "numeric" ? "数值型" : item.type === "completion" ? "完成型" : undefined;

  return (
    <div
      className="habit-scope habit-receipt-subrow flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-[var(--radius-sm)] px-2.5 py-2 text-xs leading-5"
      style={scopeStyle}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        {item.icon && <HabitIcon icon={item.icon} className="size-3.5 shrink-0 habit-ink-text" />}
        <span className="font-medium text-foreground break-words [overflow-wrap:anywhere]">
          <SearchText text={item.name} />
        </span>
        {typeLabel && (
          <span className="shrink-0 rounded-full bg-foreground/[0.06] px-1.5 py-0.5 text-[10px] leading-none text-muted-foreground">
            {typeLabel}
          </span>
        )}
        {item.archived && (
          <span className="shrink-0 rounded-full bg-foreground/[0.06] px-1.5 py-0.5 text-[10px] leading-none text-muted-foreground">
            已归档
          </span>
        )}
      </div>
      {(rule || item.pendingText) && (
        <div className="min-w-0 text-right text-[11px] text-muted-foreground tabular-nums">
          {rule && <SearchText text={rule} />}
          {item.pendingText && <span className="block text-[10px] text-muted-foreground"><SearchText text={item.pendingText} /></span>}
        </div>
      )}
    </div>
  );
}

export function HabitQueryReceiptBody({ receipt }: { readonly receipt: QueryReceipt }) {
  switch (receipt.kind) {
    case "query_list":
      return (
        <div className="mt-3 space-y-2">
          {receipt.businessDate && (
            <div className="flex items-baseline justify-between gap-3 text-[13px] leading-5">
              <span className="shrink-0 text-muted-foreground">日期</span>
              <span className="tabular-nums text-muted-strong"><SearchText text={receipt.businessDate} /></span>
            </div>
          )}
          {receipt.items.length > 0 ? (
            <div className="space-y-1.5">
              {receipt.items.map((item, index) => <HabitItemRow key={`${item.name}:${index}`} item={item} />)}
            </div>
          ) : (
            <p className="habit-receipt-subrow rounded-[var(--radius-sm)] px-3 py-2 text-center text-xs text-muted-foreground">暂无习惯</p>
          )}
          {receipt.more && <p className="text-[11px] leading-4 text-muted-foreground">还有其他结果，当前仅显示服务端返回的习惯。</p>}
        </div>
      );

    case "query_cumulative": {
      const { stats, habitMeta } = receipt;
      const definitionParts = [
        habitMeta?.type === "numeric" ? "数值型" : habitMeta?.type === "completion" ? "完成型" : undefined,
        habitMeta?.frequency,
        habitMeta?.targetText,
      ].filter((part): part is string => !!part);
      const dateParts = [
        habitMeta?.startDate ? `始于 ${habitMeta.startDate}` : undefined,
        receipt.asOf ? `截至 ${receipt.asOf}` : undefined,
      ].filter((part): part is string => !!part);

      const topStats: Array<{ label: string; value: string; unit: string }> = [];
      if (stats.completedDays !== undefined) topStats.push({ label: "累计完成", value: formatHabitReceiptNumber(stats.completedDays), unit: "天" });
      if (stats.currentStreak !== undefined) topStats.push({ label: "当前连续", value: formatHabitReceiptNumber(stats.currentStreak), unit: "天" });
      if (stats.longestStreak !== undefined) topStats.push({ label: "最长连续", value: formatHabitReceiptNumber(stats.longestStreak), unit: "天" });

      const plannedDaysText = stats.completedPlannedDays !== undefined && stats.plannedDays !== undefined
        ? `${formatHabitReceiptNumber(stats.completedPlannedDays)}/${formatHabitReceiptNumber(stats.plannedDays)} 天`
        : stats.completedPlannedDays !== undefined
          ? `${formatHabitReceiptNumber(stats.completedPlannedDays)} 天`
          : stats.plannedDays !== undefined
            ? `共 ${formatHabitReceiptNumber(stats.plannedDays)} 天`
            : undefined;
      const ratePercent = stats.completionRate !== undefined
        ? Math.min(100, Math.max(0, stats.completionRate))
        : undefined;
      const hasPlannedRow = plannedDaysText !== undefined || ratePercent !== undefined;

      return (
        <div className="mt-2.5 space-y-3">
          {(definitionParts.length > 0 || dateParts.length > 0) && (
            <div className="space-y-0.5 text-xs leading-5 text-muted-foreground">
              {definitionParts.length > 0 && <p><SearchText text={definitionParts.join(" · ")} /></p>}
              {dateParts.length > 0 && <p className="tabular-nums"><SearchText text={dateParts.join(" · ")} /></p>}
            </div>
          )}
          {topStats.length > 0 && (
            <dl
              className={cn(
                "grid gap-2",
                topStats.length === 3 ? "grid-cols-3" : topStats.length === 2 ? "grid-cols-2" : "grid-cols-1",
              )}
            >
              {topStats.map(item => (
                <div key={item.label} className="habit-receipt-subrow rounded-[var(--radius-control)] px-2 py-2.5 text-center">
                  <dt className="text-[11px] leading-4 text-muted-foreground">{item.label}</dt>
                  <dd className="mt-1 flex items-baseline justify-center gap-0.5 tabular-nums">
                    <span className="text-[17px] font-semibold leading-none habit-ink-text">
                      <SearchText text={item.value} />
                    </span>
                    <span className="text-[11px] font-normal text-muted-foreground">{item.unit}</span>
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {hasPlannedRow && (
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-3 text-[13px] leading-5">
                <span className="shrink-0 text-muted-foreground">计划完成</span>
                <span className="min-w-0 text-right tabular-nums">
                  {plannedDaysText && <span className="text-muted-strong"><SearchText text={plannedDaysText} /></span>}
                  {plannedDaysText && ratePercent !== undefined && <span className="mx-1.5 text-muted-foreground">·</span>}
                  {ratePercent !== undefined && (
                    <span className="font-semibold habit-ink-text">
                      <SearchText text={`${formatHabitReceiptNumber(stats.completionRate!)}%`} />
                    </span>
                  )}
                </span>
              </div>
              {ratePercent !== undefined && (
                <div
                  className="habit-receipt-track h-1.5 w-full overflow-hidden rounded-full"
                  role="progressbar"
                  aria-label={`${receipt.habitName}计划完成率`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={stats.completionRate}
                >
                  {/* Dynamic completion rate percentage derived from server stats.planned_completion_rate. */}
                  <div className="habit-receipt-fill h-full rounded-full" style={{ width: `${ratePercent}%` }} />
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    case "query_day": {
      const { day } = receipt;
      const state = dayStateLabel(day);
      const isNumeric = day.hasRecord && day.value !== undefined;
      const progress = isNumeric && day.targetValue && day.targetValue > 0
        ? Math.min(100, Math.max(0, Math.round((day.value! / day.targetValue) * 1000) / 10))
        : null;

      return (
        <div className="mt-3 space-y-2">
          <dl className="space-y-2 text-[13px] leading-5">
            {day.date && (
              <div className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">日期</dt>
                <dd className="tabular-nums text-muted-strong"><SearchText text={day.date} /></dd>
              </div>
            )}
            {isNumeric && (
              <div className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">当日累计</dt>
                <dd className="min-w-0 text-right tabular-nums">
                  <span className="text-base font-semibold leading-none habit-ink-text"><SearchText text={formatHabitReceiptNumber(day.value!)} /></span>
                  {day.targetValue !== undefined ? (
                    <span className="text-xs font-normal text-muted-foreground">{" / "}<SearchText text={formatHabitQuantity(day.targetValue, day.unit)} /></span>
                  ) : day.unit ? (
                    <span className="text-xs font-normal text-muted-foreground">{" "}<SearchText text={day.unit} /></span>
                  ) : null}
                </dd>
              </div>
            )}
            <div className="flex items-baseline justify-between gap-3">
              <dt className="shrink-0 text-muted-foreground">记录状态</dt>
              <dd className={cn("font-medium", day.completed === true ? "text-success-foreground" : "text-muted-strong")}>
                <SearchText text={day.scheduleNote ? `${state} · ${day.scheduleNote}` : state} />
              </dd>
            </div>
          </dl>
          {progress !== null && day.targetValue !== undefined && (
            <div
              className="habit-receipt-track mt-2.5 h-1.5 w-full overflow-hidden rounded-full"
              role="progressbar" aria-label={`${receipt.habitName}当日累计进度`}
              aria-valuemin={0} aria-valuemax={day.targetValue} aria-valuenow={day.value}
            >
              {/* Dynamic progress percentage derived from server receipt value / target_value. */}
              <div className="habit-receipt-fill h-full rounded-full" style={{ width: `${progress}%` }} />
            </div>
          )}
        </div>
      );
    }

    case "query_range":
      return (
        <div className="mt-3 space-y-2">
          {receipt.startDate && receipt.endDate && (
            <div className="flex items-baseline justify-between gap-3 text-[13px] leading-5">
              <span className="shrink-0 text-muted-foreground">查询区间</span>
              <span className="tabular-nums text-muted-strong"><SearchText text={`${receipt.startDate} 至 ${receipt.endDate}`} /></span>
            </div>
          )}
          {receipt.days.length > 0 ? (
            <div className="space-y-1.5">
              {receipt.days.map((entry, index) => {
                const amount = dayAmountText(entry);
                const state = dayStateLabel(entry);
                return (
                  <div
                    key={`${entry.date ?? index}:${index}`}
                    className="habit-receipt-subrow flex items-baseline justify-between gap-3 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs leading-5"
                  >
                    <span className="shrink-0 tabular-nums text-muted-strong"><SearchText text={entry.date ?? "未知日期"} /></span>
                    <div className="flex min-w-0 flex-wrap items-baseline justify-end gap-x-2 text-right tabular-nums">
                      {amount && <span className="font-medium text-foreground"><SearchText text={amount} /></span>}
                      <span className={cn("text-[11px]", entry.completed === true ? "text-success-foreground" : "text-muted-foreground")}>
                        <SearchText text={entry.scheduleNote ? `${state} · ${entry.scheduleNote}` : state} />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="habit-receipt-subrow rounded-[var(--radius-sm)] px-3 py-2 text-center text-xs text-muted-foreground">该区间暂无实际记录</p>
          )}
        </div>
      );
  }
}
