import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageScrollArea } from "@/components/ui/page-scroll-area";
import type { MenstrualOverview, NextStartPrediction } from "@/domain/menstrual/menstrual-client";
import { Loading, ReadError } from "./MenstrualReadFeedback";
import { nextStartCountdown, nextStartNote, shortDate } from "./menstrual-calendar";
import type { MenstrualRead } from "./useMenstrualReads";

export function PredictionSummary({ titleId, next, today }: {
  readonly titleId: string;
  readonly next: NextStartPrediction;
  readonly today: string;
}) {
  const note = nextStartNote(next);
  const countdown = nextStartCountdown(next);
  const elapsed = next.status === "past_center" || next.status === "past_range";
  const start = next.range_start_date, end = next.range_end_date;
  const badge = countdown ?? (next.center_date && elapsed ? note : null);
  const inlineNote = badge === note ? null : note;

  return <div className="space-y-1">
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <h2 id={titleId} className="text-xs font-medium text-muted-strong">下次经期预计</h2>
        {next.center_date && <p className="text-base font-semibold leading-6 tabular-nums text-foreground">
          <time dateTime={next.center_date}>{shortDate(next.center_date, today)}</time>
        </p>}
      </div>
      {badge && <span
        data-forecast-badge={countdown ? "countdown" : "status"}
        className={countdown
          ? "shrink-0 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-xs font-medium tabular-nums text-primary-ink"
          : "shrink-0 rounded-full border border-border-strong/45 bg-background/45 px-2.5 py-0.5 text-xs font-medium text-muted-strong"}
      >
        {badge}
      </span>}
    </div>
    {(start && end || inlineNote) && <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs leading-5 text-muted-foreground">
      {start && end && <span className="tabular-nums">开始范围参考 {shortDate(start, today)} – {shortDate(end, start)}</span>}
      {start && end && inlineNote && <span aria-hidden="true">·</span>}
      {inlineNote && <span className={next.center_date ? "text-muted-strong" : undefined}>{inlineNote}</span>}
    </p>}
  </div>;
}

const number = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });

function DayValue({ value }: { readonly value: number | null }) {
  return value === null ? <>—</> : <>{number.format(value)} <span className="text-xs font-normal text-muted-strong">天</span></>;
}

function DayMetrics({ values, className }: {
  readonly values: ReadonlyArray<readonly [label: string, days: number | null]>;
  readonly className: string;
}) {
  return <dl className={className}>
    {values.map(([label, days]) => <div key={label}>
      <dt className="text-xs text-muted-strong">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums"><DayValue value={days} /></dd>
    </div>)}
  </dl>;
}

function EmptySample() {
  return <p className="text-sm text-muted-strong">暂无足够数据</p>;
}

function SampleCount({ label, count, unit }: { readonly label: string; readonly count: number; readonly unit: string }) {
  return <div className="flex items-baseline gap-1">
    <dt>{label}</dt>
    <dd><span className="font-semibold tabular-nums text-foreground">{number.format(count)}</span> {unit}</dd>
  </div>;
}

export function MenstrualStatistics({ overview, onRetry, onOpenCycleDetail }: {
  readonly overview: MenstrualRead<MenstrualOverview> | undefined;
  readonly onRetry: () => void;
  readonly onOpenCycleDetail: () => void;
}) {
  return <PageScrollArea label="经期统计页面内容" topLabel="回到经期统计顶部" className="mt-3 sm:mt-4">
    <div className="mist-glass-strong mist-paper divide-y divide-border rounded-[24px] px-4 sm:px-5">
      {!overview && <div className="py-4"><Loading>正在读取经期统计</Loading></div>}
      {overview?.error && <div className="py-4"><ReadError title="经期统计读取失败" message={overview.error}
        retry={onRetry} label="重试经期统计" /></div>}
      {overview?.data && <StatisticsContent overview={overview.data} onOpenCycleDetail={onOpenCycleDetail} />}
    </div>
  </PageScrollArea>;
}

function StatisticsContent({ overview, onOpenCycleDetail }: {
  readonly overview: MenstrualOverview;
  readonly onOpenCycleDetail: () => void;
}) {
  const cycle = overview.cycle_statistics;
  const duration = overview.duration_statistics;
  return <>
    <section className="space-y-3 py-4" aria-labelledby="menstrual-cycle-statistics">
      <h2 id="menstrual-cycle-statistics" className="text-sm font-semibold">周期统计</h2>
      {cycle.complete_cycle_count > 0 ? <DayMetrics className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4"
        values={[["平均周期", cycle.mean_days], ["周期中位数", cycle.median_days],
          ["最短周期", cycle.min_days], ["最长周期", cycle.max_days]]} /> : <EmptySample />}
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-strong">
        <SampleCount label="经期记录" count={cycle.period_count} unit="次" />
        <SampleCount label="完整周期样本" count={cycle.complete_cycle_count} unit="次" />
      </dl>
    </section>

    <section className="space-y-3 py-4" aria-labelledby="menstrual-duration-statistics">
      <h2 id="menstrual-duration-statistics" className="text-sm font-semibold">经期持续时间</h2>
      {duration.actual_sample_count + duration.estimated_sample_count > 0 ? <DayMetrics className="grid grid-cols-2 gap-3"
        values={[["持续时间中位数", duration.median_days], ["平均持续时间", duration.mean_days]]} /> : <EmptySample />}
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-strong">
        <SampleCount label="实际结束样本" count={duration.actual_sample_count} unit="条" />
        <SampleCount label="预计结束样本" count={duration.estimated_sample_count} unit="条" />
      </dl>
    </section>

    <section className="space-y-3 py-4" aria-labelledby="menstrual-recent-cycles">
      <div className="flex items-center justify-between gap-2">
        <h2 id="menstrual-recent-cycles" className="text-sm font-semibold">最近的周期</h2>
        <Button
          type="button"
          variant="ghost"
          size="compact"
          onClick={onOpenCycleDetail}
          className="-mr-2 min-h-9 gap-0.5 px-2 text-xs font-medium text-primary-ink hover:bg-primary/10 hover:text-primary-ink active:bg-primary/15 dark:hover:bg-primary/15"
        >
          查看明细
          <ChevronRight className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
      {cycle.recent_cycle_lengths.length > 0 ? <ol className="flex flex-wrap gap-2" aria-label="最近周期天数">
        {cycle.recent_cycle_lengths.map((days, index) => <li key={index}
          className="rounded-lg bg-primary/10 px-2.5 py-1 text-sm tabular-nums text-primary-ink">{number.format(days)} 天</li>)}
      </ol> : <EmptySample />}
    </section>
  </>;
}
