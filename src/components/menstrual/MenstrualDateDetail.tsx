import { useRef, useState } from "react";
import { format } from "date-fns";
import { zhCN } from "date-fns/locale";
import { Check, Droplet, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { DailyRecord, NextStartPrediction, Period } from "@/domain/menstrual/menstrual-client";
import { calendarDate, shortDate, type MenstrualDay } from "./menstrual-calendar";
import { flowLabels, symptomLabels } from "./menstrual-daily-options";

export type EditMenstrualDay = (period: Period, daily: DailyRecord | undefined, trigger: HTMLButtonElement) => void;
export type DeleteMenstrualPeriod = (period: Period, trigger: HTMLButtonElement | null) => void;

export function hasDailySummary(daily: DailyRecord | undefined): boolean {
  if (!daily) return false;
  return Boolean(daily.flow) || daily.symptom_status === "none"
    || (daily.symptom_status === "recorded" && Boolean(daily.symptoms?.length));
}

function periodPhaseLabel(isStart: boolean, isEnd: boolean): string {
  if (isStart && isEnd) return "经期开始及结束";
  if (isStart) return "经期开始";
  if (isEnd) return "经期结束";
  return "经期中";
}

export function DailyRecordAction({ period, daily, busy, overlapLabel, onEdit }: {
  readonly period: Period;
  readonly daily: DailyRecord | undefined;
  readonly busy: boolean;
  readonly overlapLabel?: string;
  readonly onEdit: EditMenstrualDay;
}) {
  const label = daily ? "编辑当天记录" : "添加当天记录";
  return <Button variant={overlapLabel ? "soft-primary" : "default"} size="compact"
    className={overlapLabel ? "min-h-8 px-2.5" : "min-h-9 px-3.5"}
    aria-label={overlapLabel ? `${label}，${overlapLabel}开始` : undefined} aria-haspopup="dialog"
    disabled={busy} onClick={event => onEdit(period, daily, event.currentTarget)}>
    {overlapLabel ? daily ? "编辑记录" : "添加记录" : label}
  </Button>;
}

function DailySummary({ daily }: { readonly daily: DailyRecord }) {
  if (!hasDailySummary(daily)) return null;
  const symptoms = daily.symptom_status === "recorded"
    ? Array.from(new Set(daily.symptoms?.map(code =>
      Object.prototype.hasOwnProperty.call(symptomLabels, code) ? symptomLabels[code] : "其他不适") ?? []))
    : [];
  return <div className="flex flex-wrap items-center gap-1.5" data-daily-summary="true">
    {daily.flow && <span data-daily-chip="flow"
      className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary-ink">
      <Droplet className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="sr-only">流量 </span>
      {flowLabels[daily.flow]}
    </span>}
    {daily.symptom_status === "none" && <span data-daily-chip="none"
      className="inline-flex items-center gap-1 rounded-full border border-border-strong/45 bg-background/45 px-2.5 py-1 text-xs font-medium text-muted-strong">
      <Check className="size-3.5 shrink-0" aria-hidden="true" />
      没有不适
    </span>}
    {symptoms.map(label => <span key={label} data-daily-chip="symptom"
      className="inline-flex items-center rounded-full border border-border-strong/45 bg-background/45 px-2.5 py-1 text-xs font-medium text-muted-strong">
      {label}
    </span>)}
  </div>;
}

function OverlapPeriodMenu({ period, startLabel, busy, deleting, onAdjust, onDelete }: {
  readonly period: Period;
  readonly startLabel: string;
  readonly busy: boolean;
  readonly deleting: boolean;
  readonly onAdjust: (period: Period) => void;
  readonly onDelete: DeleteMenstrualPeriod;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const label = `更多经期操作，${startLabel}开始`;

  function run(action: () => void) {
    setOpen(false);
    action();
  }

  return <Popover open={open} onOpenChange={setOpen}>
    <Tooltip>
      <TooltipTrigger render={<PopoverTrigger render={<Button ref={triggerRef} type="button" variant="ghost" size="compact"
        className="size-9 rounded-xl px-0 text-muted-strong hover:text-foreground" aria-label={label} disabled={busy} />} />}>
        <MoreHorizontal aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
    <PopoverContent align="end" side="top" className="w-40 gap-1 p-1.5" aria-label={label}
      finalFocus={deleting ? false : triggerRef}>
      <Button type="button" variant="ghost" size="compact" className="justify-start"
        aria-label={`调整范围，${startLabel}开始`} onClick={() => run(() => onAdjust(period))}>
        调整经期范围
      </Button>
      <Button type="button" variant="ghost" size="compact" className="justify-start text-destructive"
        aria-label={`删除经期，${startLabel}开始`} onClick={() => run(() => onDelete(period, triggerRef.current))}>
        删除经期
      </Button>
    </PopoverContent>
  </Popover>;
}

export function MenstrualDateDetail({ date, today, day, next, busy, deleting, canEditDaily, onEditDaily, onAdjust, onDelete }: {
  readonly date: string;
  readonly today: string;
  readonly day: MenstrualDay;
  readonly next: NextStartPrediction | null;
  readonly busy: boolean;
  readonly deleting: boolean;
  readonly canEditDaily: (periodId: string) => boolean;
  readonly onEditDaily: EditMenstrualDay;
  readonly onAdjust: (period: Period) => void;
  readonly onDelete: DeleteMenstrualPeriod;
}) {
  const elapsed = next?.status === "past_center" || next?.status === "past_range";
  const single = day.records.length === 1 ? day.records[0] : undefined;
  const overlap = day.records.length > 1;
  const estimates = day.endEstimates.filter(estimate => !day.records.some(record => record.period.id === estimate.period.id));
  const singleEstimate = single ? day.endEstimates.find(item => item.period.id === single.period.id) : undefined;

  return <section className="mt-3 space-y-2.5 border-t border-border pt-3" aria-labelledby="menstrual-date-heading"
    aria-live="polite" data-toast-obstacle={day.records.length > 0 || undefined}>
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
      <h3 id="menstrual-date-heading" className="min-w-0 text-base font-semibold leading-6 text-foreground">
        <time dateTime={date}>{shortDate(date, today)} · {format(calendarDate(date), "EEEE", { locale: zhCN })}</time>
      </h3>
      {single && <span data-day-number="true"
        className="shrink-0 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-xs font-medium tabular-nums text-primary-ink">
        第 {single.dayNumber} 天
      </span>}
    </div>

    {single && <div className="space-y-2.5">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <p className="text-sm font-medium text-muted-strong">{periodPhaseLabel(single.isStart, single.isEnd)}</p>
        {!single.period.actual_end_date && <p className="text-xs text-muted-foreground">
          结束日未确认{singleEstimate && ` · ${singleEstimate.kind === "dynamic" ? "预计结束" : "已保存预计结束"} ${shortDate(singleEstimate.date, date)}`}
        </p>}
      </div>
      {single.daily && <DailySummary daily={single.daily} />}
    </div>}

    {overlap && <ul className="divide-y divide-border" aria-label="经期归属">
      {day.records.map(({ period, dayNumber, daily, isStart, isEnd }) => {
        const startLabel = shortDate(period.start_date, date);
        const estimate = day.endEstimates.find(item => item.period.id === period.id);
        return <li key={period.id} data-overlap-period={period.id} className="space-y-2 py-2.5 first:pt-0.5 last:pb-0.5">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <p className="text-sm font-semibold text-foreground"><time dateTime={period.start_date}>{startLabel}</time>开始</p>
              <span className="text-xs font-medium text-muted-strong">{periodPhaseLabel(isStart, isEnd)}</span>
            </div>
            <span className="shrink-0 rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-xs font-medium tabular-nums text-primary-ink">
              第 {dayNumber} 天
            </span>
          </div>
          {!period.actual_end_date && <p className="text-xs text-muted-foreground">
            结束日未确认{estimate && ` · ${estimate.kind === "dynamic" ? "预计结束" : "已保存预计结束"} ${shortDate(estimate.date, date)}`}
          </p>}
          {daily && <DailySummary daily={daily} />}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            {canEditDaily(period.id)
              ? <DailyRecordAction period={period} daily={daily} busy={busy} overlapLabel={startLabel} onEdit={onEditDaily} />
              : <span />}
            <OverlapPeriodMenu period={period} startLabel={startLabel} busy={busy} deleting={deleting}
              onAdjust={onAdjust} onDelete={onDelete} />
          </div>
        </li>;
      })}
    </ul>}

    {day.nextStart && <p className="text-sm text-primary-ink">
      {elapsed ? "此前" : ""}{day.nextStart === "center" ? "预计开始日" : "在预计开始参考范围内"}
    </p>}
    {estimates.map(estimate => <p key={estimate.period.id} className="text-sm text-primary-ink">
      {shortDate(estimate.period.start_date, date)}开始的经期 · {estimate.kind === "dynamic" ? "预计结束" : "已保存预计结束"} {shortDate(estimate.date, date)}
    </p>)}
  </section>;
}
