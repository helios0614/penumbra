import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageScrollArea } from "@/components/ui/page-scroll-area";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { FilterChip } from "@/components/ui/selection-control";
import { cn } from "@/lib/utils";
import type { MenstrualSettings, Period } from "@/domain/menstrual/menstrual-client";
import { Loading, ReadError } from "./MenstrualReadFeedback";
import {
  buildCompleteCycles,
  cycleBarWidthPercent,
  cycleScaleMaxDays,
  cycleYears,
  filterCyclesByYear,
  formatCycleDateRange,
  groupCyclesByYear,
  partitionCycleYears,
  periodBarWidthPercent,
  type CycleYearFilter,
} from "./menstrual-cycle-history";
import type { MenstrualRead } from "./useMenstrualReads";

const number = new Intl.NumberFormat("zh-CN");

export function MenstrualCycleDetail({
  periods,
  settings,
  onRetry,
}: {
  readonly periods: MenstrualRead<readonly Period[]> | undefined;
  readonly settings?: MenstrualRead<MenstrualSettings> | undefined;
  readonly onRetry: () => void;
}) {
  const includeEstimatedEnd = Boolean(settings?.data?.include_predicted_end_dates_in_statistics);
  return <PageScrollArea label="周期变化页面内容" topLabel="回到周期变化顶部" className="mt-3 sm:mt-4">
    <div className="mist-glass-strong mist-paper divide-y divide-border rounded-[24px] px-4 sm:px-5">
      {!periods && <div className="py-4"><Loading>正在加载周期变化</Loading></div>}
      {periods?.error && <div className="py-4">
        <ReadError title="周期变化加载失败" message={periods.error} retry={onRetry} label="重试周期变化" />
      </div>}
      {periods?.data && <CycleDetailContent periods={periods.data} includeEstimatedEnd={includeEstimatedEnd} />}
    </div>
  </PageScrollArea>;
}

function CycleDetailContent({
  periods,
  includeEstimatedEnd,
}: {
  readonly periods: readonly Period[];
  readonly includeEstimatedEnd: boolean;
}) {
  const [selectedYear, setSelectedYear] = useState<CycleYearFilter>("all");
  const [moreOpen, setMoreOpen] = useState(false);
  const allCycles = buildCompleteCycles(periods, { includeEstimatedEnd });

  if (allCycles.length === 0) {
    return <section className="space-y-1.5 py-6" aria-label="周期变化空状态">
      <p className="text-sm font-medium text-foreground">暂无完整周期记录</p>
      <p className="text-xs leading-5 text-muted-strong">
        {periods.length === 1
          ? "目前有 1 条经期记录，记录下一次经期开始日期后即可形成完整周期。"
          : "记录至少两次经期开始日期后，这里会展示每次周期的间隔天数。"}
      </p>
    </section>;
  }

  const years = cycleYears(allCycles);
  const { visibleYears, overflowYears } = partitionCycleYears(years);
  const isOverflowSelected = selectedYear !== "all" && overflowYears.includes(selectedYear);
  const scaleMax = cycleScaleMaxDays(allCycles);
  const visibleCycles = filterCyclesByYear(allCycles, selectedYear);
  const groups = groupCyclesByYear(visibleCycles);

  return <>
    <div className="py-2.5" role="group" aria-label="按年份筛选周期">
      <div className="flex flex-wrap gap-1.5">
        <FilterChip
          selected={selectedYear === "all"}
          onClick={() => {
            setSelectedYear("all");
            setMoreOpen(false);
          }}
          className="[&_[data-slot=selection-surface]]:px-3"
        >
          全部
        </FilterChip>
        {visibleYears.map(year => (
          <FilterChip
            key={year}
            selected={selectedYear === year}
            onClick={() => {
              setSelectedYear(year);
              setMoreOpen(false);
            }}
            className="[&_[data-slot=selection-surface]]:px-3"
          >
            {year} 年
          </FilterChip>
        ))}
        {overflowYears.length > 0 && (
          <Popover open={moreOpen} onOpenChange={setMoreOpen}>
            <PopoverTrigger
              aria-haspopup="menu"
              aria-label={isOverflowSelected ? `更多年份，当前已选 ${selectedYear} 年` : "更多年份"}
              render={
                <FilterChip
                  selected={isOverflowSelected}
                  className="[&_[data-slot=selection-surface]]:px-3"
                />
              }
            >
              <span className="tabular-nums">{isOverflowSelected ? `${selectedYear} 年` : "更多"}</span>
              <ChevronDown
                className={cn(
                  "size-3.5 transition-transform duration-200 motion-reduce:transition-none",
                  moreOpen && "rotate-180",
                )}
                aria-hidden="true"
              />
            </PopoverTrigger>
            <PopoverContent
              align="end"
              className="scrollbar-none max-h-60 w-36 max-w-[calc(100vw-2rem)] gap-0.5 overflow-y-auto rounded-xl p-1"
              role="menu"
              aria-label="更多年份"
              onKeyDown={event => {
                if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
                const items = Array.from(
                  event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]:not(:disabled)'),
                );
                if (!items.length) return;
                event.preventDefault();
                const index = items.indexOf(document.activeElement as HTMLButtonElement);
                const next = event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? items.length - 1
                    : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
                items[next].focus();
              }}
            >
              {overflowYears.map(year => {
                const active = selectedYear === year;
                return (
                  <Button
                    key={year}
                    type="button"
                    variant="ghost"
                    role="menuitemradio"
                    aria-checked={active}
                    className={cn(
                      "min-h-11 w-full justify-between rounded-lg px-2.5 py-2 text-xs font-medium tabular-nums",
                      active
                        ? "bg-primary/12 text-primary-ink hover:bg-primary/18 hover:text-primary-ink"
                        : "text-muted-strong hover:text-foreground",
                    )}
                    onClick={() => {
                      setSelectedYear(year);
                      setMoreOpen(false);
                    }}
                  >
                    <span>{year} 年</span>
                    {active && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                  </Button>
                );
              })}
            </PopoverContent>
          </Popover>
        )}
      </div>
    </div>

    {visibleCycles.length === 0 ? <section className="space-y-2.5 py-6" aria-label="年份筛选结果为空">
      <p className="text-sm text-muted-strong">{selectedYear} 年暂无完整周期记录。</p>
      <Button type="button" variant="soft-primary" size="compact" onClick={() => setSelectedYear("all")}>
        查看全部记录
      </Button>
    </section> : <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-1" data-cycle-list="true">
      {groups.map((group, groupIndex) => (
        <section
          key={group.year}
          aria-labelledby={`menstrual-cycle-year-${group.year}`}
          className={cn(
            "col-span-2 grid grid-cols-subgrid",
            groupIndex > 0 && "border-t border-border pt-2",
          )}
        >
          <div className="col-span-2 flex items-baseline justify-between gap-2 pb-1 pt-2.5">
            <h2
              id={`menstrual-cycle-year-${group.year}`}
              className="text-xs font-semibold tracking-wide text-muted-strong tabular-nums"
            >
              {group.year} 年
            </h2>
            <span className="text-xs text-muted-foreground tabular-nums">
              {number.format(group.cycles.length)} 次周期
            </span>
          </div>
          <ol
            className="col-span-2 grid grid-cols-subgrid divide-y divide-border/60"
            aria-label={`${group.year} 年周期变化列表`}
          >
            {group.cycles.map(cycle => {
              const widthPercent = cycleBarWidthPercent(cycle.cycleDays, scaleMax);
              const periodWidthPercent = periodBarWidthPercent(cycle.periodDays, cycle.cycleDays, scaleMax);
              const rangeLabel = formatCycleDateRange(cycle.startDate, cycle.nextStartDate);
              return (
                <li
                  key={cycle.key}
                  data-cycle-key={cycle.key}
                  data-cycle-days={cycle.cycleDays}
                  data-period-days={cycle.periodDays ?? undefined}
                  className="col-span-2 grid grid-cols-subgrid items-center gap-y-1.5 py-3"
                >
                  <p className="col-span-2 text-xs font-medium text-muted-strong sm:text-[13px]">
                    {rangeLabel}
                  </p>
                  <div className="min-w-0">
                    <div
                      data-cycle-bar="true"
                      className="h-5 min-w-2 overflow-hidden rounded-full bg-primary/14 transition-[width] duration-200 motion-reduce:transition-none dark:bg-primary/18"
                      // Shared 1.2x full-dataset median daily scale (capped at 100%) so long outliers do not compress typical cycles.
                      style={{ width: `${widthPercent}%` }}
                    >
                      {cycle.periodDays !== null && (
                        <div
                          data-period-bar="true"
                          data-period-source={cycle.periodDaysSource ?? undefined}
                          className="flex h-full min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-none tabular-nums text-primary-foreground transition-[width] duration-200 motion-reduce:transition-none"
                          // Same 1.2x median daily scale as the outer cycle bar.
                          style={{ width: `${periodWidthPercent}%` }}
                        >
                          <span className="sr-only">经期 </span>
                          {number.format(cycle.periodDays)}
                          <span className="sr-only"> 天</span>
                        </div>
                      )}
                    </div>
                  </div>
                  <p className="min-w-14 text-right text-sm font-semibold tabular-nums text-foreground">
                    {number.format(cycle.cycleDays)}{" "}
                    <span className="text-xs font-normal text-muted-strong">天</span>
                  </p>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>}
  </>;
}
