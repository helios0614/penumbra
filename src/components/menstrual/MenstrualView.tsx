import { useState } from "react";
import { endOfMonth, format, startOfMonth } from "date-fns";
import { zhCN } from "date-fns/locale";
import { LoaderCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader, PageHeaderAction } from "@/components/ui/page-header";
import { PageScrollArea } from "@/components/ui/page-scroll-area";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { DailyRecord, NextStartPrediction } from "@/domain/menstrual/menstrual-client";
import { MenstrualCalendar } from "./MenstrualCalendar";
import { calendarDate, dateKey, mayHaveDailyRecord, nextStartNote, periodsForDays, projectMenstrualDay, type MenstrualDay } from "./menstrual-calendar";
import { useMenstrualReads } from "./useMenstrualReads";

const flowLabels = { spotting: "点滴", light: "少量", medium: "中等", heavy: "大量" };
const symptomLabels: Readonly<Record<string, string>> = {
  cramps: "腹痛 / 痛经",
  lower_back_pain: "腰酸",
  diarrhea: "腹泻",
  breast_tenderness: "乳房胀痛",
  low_appetite: "食欲不振",
  headache: "头痛",
  fatigue: "疲劳",
  mood_changes: "情绪变化",
  other: "其他",
};

function shortDate(date: string, reference: string): string {
  return format(calendarDate(date), date.slice(0, 4) === reference.slice(0, 4) ? "M月d日" : "yyyy年M月d日");
}

function Loading({ children }: { readonly children: string }) {
  return <p className="flex items-center gap-2 text-sm text-muted-strong" role="status">
    <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />{children}
  </p>;
}

function ReadError({ title, message, retry, label }: {
  readonly title: string; readonly message: string; readonly retry: () => void; readonly label: string;
}) {
  return <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
    <p role="alert" className="min-w-0 text-muted-strong">{title}。{message}</p>
    <Button variant="soft-primary" size="compact" onClick={retry}>{label}</Button>
  </div>;
}

function PredictionSummary({ next, today }: { readonly next: NextStartPrediction; readonly today: string }) {
  const note = nextStartNote(next);
  const start = next.range_start_date, end = next.range_end_date;
  return <>
    {next.center_date && <p className="mt-0.5 text-2xl leading-8 font-semibold text-foreground">
      {shortDate(next.center_date, today)}
    </p>}
    {start && end && <p className="text-sm text-muted-strong">参考范围 {shortDate(start, today)} – {shortDate(end, start)}</p>}
    {note && <p className="text-xs leading-5 text-muted-strong">{note}</p>}
  </>;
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

function DateDetail({ date, day, next, empty }: {
  readonly date: string; readonly day: MenstrualDay; readonly next: NextStartPrediction | null; readonly empty: boolean;
}) {
  const elapsed = next?.status === "past_center" || next?.status === "past_range";
  return <section className="mt-3 space-y-2 border-t border-border pt-3" aria-labelledby="menstrual-date-heading" aria-live="polite">
    <h3 id="menstrual-date-heading" className="flex flex-wrap items-baseline gap-x-2 text-base font-semibold">
      <span>{format(calendarDate(date), "yyyy年M月d日")}</span>
      <span className="text-xs font-normal text-muted-strong">{format(calendarDate(date), "EEEE", { locale: zhCN })}</span>
    </h3>
    {day.records.map(({ period, dayNumber, daily, isStart, isEnd }) => <div key={period.id} className="space-y-0.5">
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium">
        {isStart && <span>经期开始</span>}
        {isEnd && <span>经期结束</span>}
        <span>经期第 {dayNumber} 天</span>
        {day.records.length > 1 && <span className="text-xs font-normal text-muted-strong">始于 {shortDate(period.start_date, date)}</span>}
        {!period.actual_end_date && <span className="text-xs font-normal text-muted-strong">结束日未确认</span>}
      </p>
      {daily && <DailySummary daily={daily} />}
    </div>)}
    {day.nextStart && <p className="text-sm text-primary-ink">
      {elapsed ? "此前" : ""}{day.nextStart === "center" ? "预计开始日" : "在预计开始参考范围内"}
    </p>}
    {day.endEstimates.map(estimate => <p key={estimate.period.id} className="text-sm text-primary-ink">
      {shortDate(estimate.period.start_date, date)}开始的经期 · {estimate.kind === "dynamic" ? "预计结束" : "已存结束估算"} {shortDate(estimate.date, date)}
    </p>)}
    {empty && !day.records.length && <p className="text-sm text-muted-strong">当天暂无经期记录。</p>}
  </section>;
}

export function MenstrualView({ onBack }: { readonly onBack: () => void }) {
  const [today] = useState(() => dateKey(new Date()));
  const [month, setMonth] = useState(() => startOfMonth(calendarDate(today)));
  const [selected, setSelected] = useState(today);
  const reads = useMenstrualReads(today, month, selected);
  const periods = reads.periods?.data ?? [];
  const overview = reads.overview?.data;
  const next = overview?.next_start_prediction ?? null;
  const dailyByDate = new Map<string, DailyRecord[]>();
  for (const { data } of reads.days.values()) {
    for (const row of data ?? []) {
      const rows = dailyByDate.get(row.date);
      if (rows) rows.push(row);
      else dailyByDate.set(row.date, [row]);
    }
  }
  const projected = new Map<string, MenstrualDay>();
  function describeDay(date: string) {
    const cached = projected.get(date);
    if (cached) return cached;
    const projection = projectMenstrualDay(date, periods, dailyByDate.get(date) ?? [], next, overview?.period_end_prediction ?? null);
    projected.set(date, projection);
    return projection;
  }
  const needed = periodsForDays(periods, dateKey(startOfMonth(month)), dateKey(endOfMonth(month)), selected);
  const failure = needed.map(({ id }) => reads.days.get(id)?.error).find(Boolean);
  const pending = needed.some(({ id }) => !reads.days.has(id));
  const selectedIsKnown = Boolean(reads.periods?.data) && needed.every(period =>
    !mayHaveDailyRecord(period, selected) || Boolean(reads.days.get(period.id)?.data));

  return <TooltipProvider>
    <main className="mx-auto flex h-full min-h-0 w-full max-w-xl flex-col overflow-hidden px-3 pt-3 pb-3 sm:px-0 sm:pt-6 sm:pb-5"
      aria-labelledby="menstrual-title">
      <PageHeader title="经期日历" titleId="menstrual-title" eyebrow={null} description={null} actions={
        <Tooltip>
          <TooltipTrigger render={<PageHeaderAction aria-label="返回桌面" onClick={onBack} />}><X aria-hidden="true" /></TooltipTrigger>
          <TooltipContent>返回桌面</TooltipContent>
        </Tooltip>
      } />
      <PageScrollArea label="经期日历页面内容" topLabel="回到经期日历顶部" className="mt-2 sm:mt-3" contentClassName="space-y-2 pb-2 sm:space-y-3">
        {reads.expired ? <section className="mist-glass rounded-2xl p-3">
          <ReadError title="登录状态不可用" message="请登录后重新读取。" retry={reads.retrySession} label="重新读取" />
        </section> : <>
          <section className="mist-glass space-y-0.5 rounded-2xl px-3 py-2.5 sm:px-4" aria-labelledby="menstrual-forecast-title">
            <h2 id="menstrual-forecast-title" className="text-sm font-medium text-muted-strong">下次经期预计</h2>
            {next && <PredictionSummary next={next} today={today} />}
            {!reads.overview && <Loading>正在读取预测</Loading>}
            {reads.overview?.error && <ReadError title="预测读取失败" message={reads.overview.error} retry={reads.retryOverview} label="重试预测" />}
          </section>
          <section className="mist-solid rounded-[24px] px-2 py-2.5 sm:px-4" aria-label="月历与日期详情">
            <MenstrualCalendar today={today} month={month} selected={selected} onMonthChange={setMonth} onSelect={setSelected} describeDay={describeDay} />
            <div className="px-1">
              <DateDetail date={selected} day={describeDay(selected)} next={next} empty={selectedIsKnown} />
              <div className="empty:hidden mt-2 space-y-1.5">
                {!reads.periods && <Loading>正在读取经期记录</Loading>}
                {reads.periods?.error && <ReadError title="经期读取失败" message={reads.periods.error} retry={reads.retryPeriods} label="重试经期记录" />}
                {failure && <ReadError title="部分每日记录读取失败" message={failure} retry={reads.retryDays} label="重试每日明细" />}
                {pending && <Loading>正在读取每日明细</Loading>}
              </div>
            </div>
          </section>
        </>}
      </PageScrollArea>
    </main>
  </TooltipProvider>;
}
