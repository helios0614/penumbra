/**
 * 时钟组件 - 桌面小组件
 */

import { format } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { useEffect, useState } from 'react';

export interface ClockWidgetProps {
  now?: Date;
}

export function msUntilNextMinute(date: Date): number {
  return 60_000 - (date.getSeconds() * 1000 + date.getMilliseconds());
}

export function ClockWidget({ now }: ClockWidgetProps = {}) {
  const [time, setTime] = useState(() => now ?? new Date());

  useEffect(() => {
    if (now) return;

    let timerId: number;
    const scheduleNext = () => {
      const current = new Date();
      setTime(current);
      timerId = window.setTimeout(scheduleNext, msUntilNextMinute(current));
    };

    timerId = window.setTimeout(scheduleNext, msUntilNextMinute(new Date()));

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        window.clearTimeout(timerId);
        scheduleNext();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [now]);

  const currentTime = now ?? time;
  const hours = format(currentTime, 'HH');
  const minutes = format(currentTime, 'mm');
  const dateLabel = format(currentTime, 'MM月dd日', { locale: zhCN });
  const weekdayLabel = format(currentTime, 'EEE', { locale: zhCN });
  const dateTimeAttr = format(currentTime, "yyyy-MM-dd'T'HH:mm");

  return (
    <div className="flex h-full items-center justify-center px-1">
      <time
        dateTime={dateTimeAttr}
        className="flex flex-col items-center justify-center gap-3 text-center"
      >
        <div
          data-slot="clock-time"
          className="font-decorative text-[38px] leading-none font-normal not-italic normal-nums text-foreground sm:text-[44px]"
        >
          <span>{hours}</span>
          <span
            data-slot="clock-colon"
            className="mx-1 inline-block -translate-y-[0.06em] text-primary-ink"
          >
            :
          </span>
          <span>{minutes}</span>
        </div>
        <div
          data-slot="clock-date"
          className="flex items-center justify-center gap-1.5 text-xs leading-4 font-normal text-muted-strong"
        >
          <span>{dateLabel}</span>
          <span className="text-muted-foreground" aria-hidden="true">
            ·
          </span>
          <span>{weekdayLabel}</span>
        </div>
      </time>
    </div>
  );
}

// 懒加载需要 default 导出
export default ClockWidget;
