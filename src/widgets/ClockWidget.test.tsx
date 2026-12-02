import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { ClockWidget, msUntilNextMinute } from '@/widgets/ClockWidget';

describe('ClockWidget', () => {
  it('renders an editorial two-tier serif clock with merged date and weekday', () => {
    const sampleTime = new Date(2026, 11, 2, 17, 15, 30);
    const html = renderToStaticMarkup(<ClockWidget now={sampleTime} />);

    const timeEl = html.match(/<time[^>]*>/)?.[0];
    const clockTime = html.match(/<div[^>]*data-slot="clock-time"[^>]*>/)?.[0];
    const clockColon = html.match(/<span[^>]*data-slot="clock-colon"[^>]*>/)?.[0];
    const clockDate = html.match(/<div[^>]*data-slot="clock-date"[^>]*>/)?.[0];

    expect(timeEl).toContain('dateTime="2026-12-02T17:15"');
    expect(timeEl).toContain('gap-3');
    expect(html).not.toContain('<svg');

    // Decorative serif digits follow design-spec §2.2: Regular 400, normal figures, no extra tracking
    expect(clockTime).toContain('font-decorative');
    expect(clockTime).toContain('font-normal');
    expect(clockTime).toContain('not-italic');
    expect(clockTime).toContain('normal-nums');
    expect(clockTime).not.toContain('tabular-nums');
    expect(clockTime).not.toContain('font-semibold');
    expect(clockTime).not.toContain('tracking-');

    // Colon uses primary-ink for contrast-safe theme accent
    expect(clockColon).toContain('text-primary-ink');
    expect(html).toContain('>17<');
    expect(html).toContain('>15<');

    // Chinese date + weekday stay on one line in functional typography without year clutter
    expect(clockDate).toContain('text-muted-strong');
    expect(clockDate).not.toContain('font-decorative');
    expect(html).toContain('12月02日');
    expect(html).toContain('周三');
    expect(html).not.toContain('2026/12/02');
  });

  it('computes milliseconds until the next minute boundary', () => {
    expect(msUntilNextMinute(new Date(2026, 11, 2, 17, 15, 0, 0))).toBe(60_000);
    expect(msUntilNextMinute(new Date(2026, 11, 2, 17, 15, 15, 250))).toBe(44_750);
    expect(msUntilNextMinute(new Date(2026, 11, 2, 17, 15, 59, 999))).toBe(1);
  });
});
