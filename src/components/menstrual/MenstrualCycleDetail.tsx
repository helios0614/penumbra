import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PageScrollArea } from "@/components/ui/page-scroll-area";
import { FilterChip } from "@/components/ui/selection-control";
import { cn } from "@/lib/utils";
import type { Period } from "@/domain/menstrual/menstrual-client";
import { Loading, ReadError } from "./MenstrualReadFeedback";
import {
  buildCompleteCycles,
  cycleBarWidthPercent,
  cycleScaleMaxDays,
  cycleYears,
  filterCyclesByYear,
  formatCycleDateRange,
  groupCyclesByYear,
  type CycleYearFilter,
} from "./menstrual-cycle-history";
import type { MenstrualRead } from "./useMenstrualReads";

const number = new Intl.NumberFormat("zh-CN");

export function MenstrualCycleDetail({
  periods,
  onRetry,
}: {
  readonly periods: MenstrualRead<readonly Period[]> | undefined;
  readonly onRetry: () => void;
}) {
  return <PageScrollArea label="周期变化页面内容" topLabel="回到周期变化顶部" className="mt-3 sm:mt-4">
    <div className="mist-glass-strong mist-paper divide-y divide-border rounded-[24px] px-4 sm:px-5">
      {!periods && <div className="py-4"><Loading>正在读取周期变化</Loading></div>}
      {periods?.error && <div className="py-4">
        <ReadError title="周期变化读取失败" message={periods.error} retry={onRetry} label="重试周期变化" />
      </div>}
      {periods?.data && <CycleDetailContent periods={periods.data} />}
    </div>
  </PageScrollArea>;
}

function CycleDetailContent({ periods }: { readonly periods: readonly Period[] }) {
  const [selectedYear, setSelectedYear] = useState<CycleYearFilter>("all");
  const allCycles = buildCompleteCycles(periods);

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
  const scaleMax = cycleScaleMaxDays(allCycles);
  const visibleCycles = filterCyclesByYear(allCycles, selectedYear);
  const groups = groupCyclesByYear(visibleCycles);

  return <>
    <div className="py-2.5" role="group" aria-label="按年份筛选周期">
      <div className="flex flex-wrap gap-1.5">
        <FilterChip
          selected={selectedYear === "all"}
          onClick={() => setSelectedYear("all")}
          className="[&_[data-slot=selection-surface]]:px-3"
        >
          全部
        </FilterChip>
        {years.map(year => (
          <FilterChip
            key={year}
            selected={selectedYear === year}
            onClick={() => setSelectedYear(year)}
            className="[&_[data-slot=selection-surface]]:px-3"
          >
            {year} 年
          </FilterChip>
        ))}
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
              const rangeLabel = formatCycleDateRange(cycle.startDate, cycle.nextStartDate);
              return (
                <li
                  key={cycle.key}
                  data-cycle-key={cycle.key}
                  data-cycle-days={cycle.cycleDays}
                  className="col-span-2 grid grid-cols-subgrid items-center gap-y-1.5 py-3"
                >
                  <p className="col-span-2 text-xs font-medium text-muted-strong sm:text-[13px]">
                    {rangeLabel}
                  </p>
                  <div className="h-3 min-w-0 overflow-hidden rounded-full bg-primary/12" aria-hidden="true">
                    <div
                      data-cycle-bar="true"
                      className="h-full min-w-1 rounded-full bg-primary/85 transition-[width] duration-200 motion-reduce:transition-none"
                      // Proportional width against the full dataset's max cycle days.
                      style={{ width: `${widthPercent}%` }}
                    />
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
