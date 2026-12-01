/* Serve the production build locally. Arguments: Playwright module, Chromium executable, origin, screenshot directory. */
const assert = require('node:assert/strict');
const path = require('node:path');

function period(id, start_date, actual_end_date = null) {
  return { id, start_date, actual_end_date, actual_end_date_source: actual_end_date ? 'user' : null,
    estimated_end_date: null, record_source: 'manual', created_at: '', updated_at: '' };
}

const closed = period('closed', '2026-11-17', '2026-11-24');
const open = period('open', '2026-11-26');
const completed = period('completed', '2026-11-07', '2026-11-17');
const stats = { mean_days: 8, median_days: 8, min_days: 8, max_days: 8 };
const endPrediction = {
  period_id: open.id, predicted_end_date: '2026-12-03', estimated_end_date: null, actual_end_date: null,
  duration_days: 8, source: 'history', status: 'predicted', actual_sample_count: 1, estimated_sample_count: 0, days_until_end: -5,
};

async function withCalendar(browser, origin, config, exercise) {
  const { width = 390, today = '2026-12-08', center = '2026-12-10', duration = 8, legacyOverview = false,
    rows = [closed, open], status = 'upcoming', afterWrite, dailyDates = days('2026-12', 1, 3) } = config;
  const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2,
    isMobile: true, hasTouch: true, timezoneId: 'Asia/Shanghai', reducedMotion: 'reduce' });
  try {
    await context.addCookies([{ name: 'aion_session', value: 'synthetic-session', url: origin, httpOnly: true }]);
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.clock.setFixedTime(new Date(`${today}T12:00:00+08:00`));
    let saved;
    await context.route('**/api/**', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const current = saved ? [...rows, saved] : rows;
      switch (url.pathname) {
        case '/api/session': return route.fulfill({ json: { authenticated: true } });
        case '/api/appearance': return route.fulfill({ json: { themeMode: 'light', themeColor: '#417e79', aiColor: null,
          avatars: { user: null, assistant: null }, wallpaper: { mode: 'ambient', shade: 'balanced', fit: 'cover', position: 'center', textTone: 'auto' }, stickers: [] } });
        case '/api/menstrual/periods':
          if (request.method() === 'POST') {
            assert(afterWrite);
            assert.deepEqual(request.postDataJSON(), { start_date: '2026-12-10' });
            saved = period('new', '2026-12-10');
            return route.fulfill({ status: 201, json: saved });
          }
          return route.fulfill({ json: current });
        case '/api/menstrual/overview': {
          assert.equal(url.searchParams.get('as_of'), today);
          const latest = current.at(-1);
          return route.fulfill({ json: {
            as_of: today, cycle_statistics: { ...stats, period_count: current.length, complete_cycle_count: 1,
              latest_start_date: latest.start_date, recent_cycle_lengths: [8], recent_statistics: stats, sample_count: 1 },
            duration_statistics: { ...stats, actual_sample_count: 1, estimated_sample_count: 0 },
            next_start_prediction: { anchor_date: latest.start_date, center_date: saved ? afterWrite : center,
              ...(!legacyOverview && { predicted_duration_days: saved ? 6 : duration }),
              source: 'history', algorithm: 'median', cycle_days: 9, window: 6, sample_count: 3, limited_data: false,
              range_start_date: saved ? null : '2026-12-06', range_end_date: saved ? null : '2026-12-16',
              range_kind: saved ? null : 'empirical_min_max', status, days_until_center: 2, data_note: null },
            period_end_prediction: latest.actual_end_date ? { ...endPrediction, period_id: latest.id, duration_days: null,
              status: 'actual_end_recorded', actual_end_date: latest.actual_end_date, predicted_end_date: null, source: null }
              : { ...endPrediction, period_id: latest.id, predicted_end_date: saved ? '2026-12-17' : endPrediction.predicted_end_date },
          } });
        }
        case '/api/menstrual/periods/open/days': return route.fulfill({ json: dailyDates.map(date => ({
          period_id: open.id, date, symptom_status: 'none', flow: null, symptoms: null, created_at: '', updated_at: '',
        })) });
        default: return route.fulfill({ json: url.pathname.endsWith('/days') ? [] : {} });
      }
    });
    await context.routeWebSocket('**/ws', () => {});
    await page.goto(`${origin}/penumbra/app/menstrual`);
    await page.getByRole('region', { name: '下次经期预计' }).getByText(/^开始范围参考 (?:2026年)?12月6日 – 12月16日$/).waitFor();
    await page.getByText('正在读取经期记录', { exact: true }).waitFor({ state: 'hidden' });
    await page.evaluate(() => document.fonts.ready);
    await exercise(page);
  } finally {
    await context.close();
  }
}

const cell = (page, date) => page.locator(`td[data-day="${date}"]:not([data-hidden])`);
const button = (page, date) => cell(page, date).getByRole('button');
const band = page => page.locator('td.menstrual-next-period').evaluateAll(nodes => nodes.map(node => node.dataset.day));
const days = (month, first, last) => Array.from({ length: last - first + 1 }, (_, i) => `${month}-${String(first + i).padStart(2, '0')}`);
const turnMonth = (page, name) => page.getByRole('button', { name, exact: true }).click();

async function assertCaps(page, date, left, right) {
  const painted = await button(page, date).evaluate(node => {
    const style = getComputedStyle(node, '::before');
    return { dashed: style.borderTopStyle === 'dashed', joinedLeft: style.borderLeftWidth === '0px', joinedRight: style.borderRightWidth === '0px',
      roundedLeft: parseFloat(style.borderTopLeftRadius) > 0, roundedRight: parseFloat(style.borderTopRightRadius) > 0 };
  });
  assert.deepEqual(painted, { dashed: true, joinedLeft: !left, joinedRight: !right, roundedLeft: left, roundedRight: right }, date);
}

async function main() {
  const [playwright, executablePath, origin, screenshots] = process.argv.slice(2);
  const { chromium } = require(playwright);
  const browser = await chromium.launch({ executablePath });
  try {
    for (const width of [320, 390]) {
      await withCalendar(browser, origin, { width, today: '2026-12-01', rows: [completed] }, async page => {
        assert.deepEqual(await band(page), days('2026-12', 10, 17));
        const grid = page.getByRole('grid');
        const bounds = await grid.boundingBox();
        assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width);
        assert.equal(await grid.locator('thead th').count(), 7);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.equal(await page.getByRole('list', { name: '日历图例' }).innerText(), '已记录经期\n预计\n有每日记录');
        await assertCaps(page, '2026-12-10', true, false);
        await assertCaps(page, '2026-12-11', false, false);
        await assertCaps(page, '2026-12-13', false, true);
        await assertCaps(page, '2026-12-14', true, false);
        await assertCaps(page, '2026-12-17', false, true);
        if (screenshots) await page.screenshot({ path: path.join(screenshots, `menstrual-forecast-${width}.png`), animations: 'disabled' });
        await button(page, '2026-12-10').click();
        assert.equal(await cell(page, '2026-12-10').getAttribute('aria-selected'), 'true');
        assert.equal(await page.locator('[data-day-number]').count(), 0);
        await page.getByText('预计开始日', { exact: true }).waitFor();
        await turnMonth(page, '上个月');
        assert.deepEqual(await band(page), []);
        assert.match(await cell(page, '2026-11-12').getAttribute('class'), /menstrual-actual/);
      });
    }

    for (const [center, duration, startMonth, endMonth, before, after] of [
      ['2026-12-30', 5, '2026-12', '2027-01', [30, 31], [1, 3]],
      ['2027-01-30', 4, '2027-01', '2027-02', [30, 31], [1, 2]],
    ]) {
      await withCalendar(browser, origin, { center, duration, today: `${startMonth}-20` }, async page => {
        assert.deepEqual(await band(page), days(startMonth, ...before));
        await assertCaps(page, `${startMonth}-31`, false, true);
        await turnMonth(page, '下个月');
        assert.deepEqual(await band(page), days(endMonth, ...after));
        await assertCaps(page, `${endMonth}-01`, true, false);
      });
    }

    for (const [duration, expected] of [[1, [10, 10]], [3, [10, 12]]]) {
      await withCalendar(browser, origin, { duration }, async page => {
        assert.deepEqual(await band(page), days('2026-12', ...expected));
        await assertCaps(page, '2026-12-10', true, duration === 1);
      });
    }

    for (const config of [{ center: null }, { duration: null }, { legacyOverview: true }, { today: '2026-12-18', status: 'past_range' }]) {
      await withCalendar(browser, origin, config, async page => assert.deepEqual(await band(page), []));
    }

    await withCalendar(browser, origin, { today: '2026-12-12', status: 'past_center', dailyDates: ['2026-12-11'] }, async page => {
      await cell(page, '2026-12-11').locator('button[aria-label*="有每日记录"]').waitFor();
      assert.deepEqual(await band(page), ['2026-12-10', ...days('2026-12', 12, 17)]);
      await assertCaps(page, '2026-12-10', true, true);
      await assertCaps(page, '2026-12-12', true, false);
    });

    await withCalendar(browser, origin, { today: '2026-12-10', rows: [completed], afterWrite: '2027-01-07', status: 'at_center' }, async page => {
      assert.deepEqual(await band(page), days('2026-12', 10, 17));
      await page.getByRole('button', { name: '月经来了', exact: true }).click();
      await page.getByRole('region', { name: '下次经期预计' }).getByText('2027年1月7日', { exact: true }).waitFor();
      await page.getByText('第 1 天', { exact: true }).waitFor();
      assert.match(await cell(page, '2026-12-10').getAttribute('class'), /menstrual-actual/);
      assert.equal(await button(page, '2026-12-10').evaluate(node => getComputedStyle(node, '::before').content), 'none');
      assert.deepEqual(await band(page), []);
      await assertCaps(page, '2026-12-12', false, false);
      await turnMonth(page, '下个月');
      assert.deepEqual(await band(page), days('2027-01', 7, 12));
    });
    console.log('Menstrual forecast passed at 320px and 390px with synthetic overview and period writes.');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
