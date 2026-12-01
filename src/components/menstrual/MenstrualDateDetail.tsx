import { format } from "date-fns";
import { zhCN } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import type { DailyRecord, NextStartPrediction, Period } from "@/domain/menstrual/menstrual-client";
import { calendarDate, shortDate, type MenstrualDay } from "./menstrual-calendar";

import { flowLabels, symptomLabels } from "./menstrual-daily-options";

export type EditMenstrualDay = (period: Period, daily: DailyRecord | undefined, trigger: HTMLButtonElement) => void;

export function DailyRecordAction({ period, daily, busy, overlapLabel, onEdit }: {
  readonly period: Period;
  readonly daily: DailyRecord | undefined;
  readonly busy: boolean;
  readonly overlapLabel?: string;
  readonly onEdit: EditMenstrualDay;
}) {
  const label = daily ? "编辑当天记录" : "记录当天状态";
  return <Button variant={overlapLabel ? "ghost" : "soft-primary"} size="compact"
    className={overlapLabel ? "px-2 text-primary-ink" : undefined}
    aria-label={overlapLabel ? `${label}，${overlapLabel}开始` : undefined} aria-haspopup="dialog"
    disabled={busy} onClick={event => onEdit(period, daily, event.currentTarget)}>
    {overlapLabel ? daily ? "编辑记录" : "记录当天" : label}
  </Button>;
}

function DailySummary({ daily }: { readonly daily: DailyRecord }) {
  const symptoms = daily.symptom_status === "recorded"
    ? daily.symptoms?.map(code => Object.prototype.hasOwnProperty.call(symptomLabels, code) ? symptomLabels[code] : "其他不适")
    : null;
  return <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-foreground">
    {daily.flow && <span>流量 {flowLabels[daily.flow]}</span>}
    {daily.symptom_status === "none" && <span>没有不适</span>}
    {symptoms?.length ? <span>症状 {Array.from(new Set(symptoms)).join("、")}</span> : null}
    {!daily.flow && daily.symptom_status === "unrecorded" && <span className="text-muted-strong">当日未填写流量或症状</span>}
  </div>;
}

export function MenstrualDateDetail({ date, today, day, next, empty, busy, canEditDaily, onEditDaily, onAdjust }: {
  readonly date: string;
  readonly today: string;
  readonly day: MenstrualDay;
  readonly next: NextStartPrediction | null;
  readonly empty: boolean;
  readonly busy: boolean;
  readonly canEditDaily: (periodId: string) => boolean;
  readonly onEditDaily: EditMenstrualDay;
  readonly onAdjust: (period: Period) => void;
}) {
  const elapsed = next?.status === "past_center" || next?.status === "past_range";
  const overlap = day.records.length > 1;
  const estimates = day.endEstimates.filter(estimate => !day.records.some(record => record.period.id === estimate.period.id));
  return <section className="mt-3 space-y-2 border-t border-border pt-3" aria-labelledby="menstrual-date-heading" aria-live="polite" data-toast-obstacle={day.records.length > 0 || undefined}>
    <h3 id="menstrual-date-heading" className="text-base font-semibold">
      <time dateTime={date}>{shortDate(date, today)} · {format(calendarDate(date), "EEEE", { locale: zhCN })}</time>
    </h3>
    {day.records.length > 0 && <ul className={overlap ? "divide-y divide-border" : undefined} aria-label="经期归属">
      {day.records.map(({ period, dayNumber, daily, isStart, isEnd }) => {
        const startLabel = shortDate(period.start_date, date);
        const phase = isStart && isEnd ? "经期开始及结束" : isStart ? "经期开始" : isEnd ? "经期结束" : "";
        const estimate = day.endEstimates.find(item => item.period.id === period.id);
        return <li key={period.id} className={overlap ? "flex items-center justify-between gap-x-2 py-1.5" : undefined}>
          <div className="min-w-0 space-y-0.5">
            {overlap && <p className="text-sm font-semibold"><time dateTime={period.start_date}>{startLabel}</time>开始</p>}
            <p className="text-sm font-medium">{phase && <><span>{phase}</span><span aria-hidden="true"> · </span></>}<span>第 {dayNumber} 天</span></p>
            {!period.actual_end_date && <p className="text-xs text-muted-strong">
              结束日未确认{estimate && ` · ${estimate.kind === "dynamic" ? "预计结束" : "已存结束估算"} ${shortDate(estimate.date, date)}`}
            </p>}
            {daily && <DailySummary daily={daily} />}
          </div>
          {overlap && <div className="flex shrink-0 flex-col items-end">
            {canEditDaily(period.id) && <DailyRecordAction period={period} daily={daily} busy={busy} overlapLabel={startLabel} onEdit={onEditDaily} />}
            <Button variant="ghost" size="compact" className="px-2 text-muted-strong" disabled={busy}
              aria-label={`调整范围，${startLabel}开始`} onClick={() => onAdjust(period)}>调整范围</Button>
          </div>}
        </li>;
      })}
    </ul>}
    {day.nextStart && <p className="text-sm text-primary-ink">
      {elapsed ? "此前" : ""}{day.nextStart === "center" ? "预计开始日" : "在预计开始参考范围内"}
    </p>}
    {estimates.map(estimate => <p key={estimate.period.id} className="text-sm text-primary-ink">
      {shortDate(estimate.period.start_date, date)}开始的经期 · {estimate.kind === "dynamic" ? "预计结束" : "已存结束估算"} {shortDate(estimate.date, date)}
    </p>)}
    {empty && !day.records.length && <p className="text-sm text-muted-strong">当天暂无经期记录。</p>}
  </section>;
}
