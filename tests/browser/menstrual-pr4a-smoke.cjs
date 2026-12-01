/* Against a local FastAPI serving the production build with the static contract's synthetic session. */
const assert = require('node:assert/strict');

const closed = '00000000-0000-4000-8000-000000000001';
const open = '00000000-0000-4000-8000-000000000002';
const latest = '00000000-0000-4000-8000-000000000003';
const winter = '00000000-0000-4000-8000-000000000004';

function period(id, start_date, actual_end_date, estimated_end_date = null) {
  return { id, start_date, actual_end_date, estimated_end_date, record_source: 'manual',
    actual_end_date_source: actual_end_date ? 'user' : null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
}

function day(period_id, date, flow, symptom_status, symptoms = null) {
  return { period_id, date, flow, symptom_status, symptoms,
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
}

const periods = [
  period(winter, '2025-12-30', '2026-01-02'),
  period(open, '2026-01-30', null, '2026-02-04'),
  period(closed, '2026-02-27', '2026-03-03'),
  period(latest, '2026-03-01', null, '2026-03-04'),
];
const daily = {
  [closed]: [day(closed, '2026-03-02', 'medium', 'recorded', ['headache'])],
  [open]: [day(open, '2026-03-02', null, 'none')],
  [latest]: [day(latest, '2026-03-03', 'light', 'unrecorded')],
  [winter]: [day(winter, '2026-01-02', null, 'recorded', ['fatigue'])],
};
const dayStatistics = { mean_days: null, median_days: null, min_days: null, max_days: null };
const overview = {
  as_of: '2026-03-02',
  cycle_statistics: { ...dayStatistics, period_count: 4, complete_cycle_count: 3, sample_count: 3,
    latest_start_date: '2026-03-01', recent_cycle_lengths: [31, 28, 2], recent_statistics: dayStatistics },
  duration_statistics: { ...dayStatistics, actual_sample_count: 2, estimated_sample_count: 0 },
  next_start_prediction: { anchor_date: '2026-03-01', center_date: '2026-03-29', source: 'history', algorithm: 'median',
    cycle_days: 28, window: 6, sample_count: 3, limited_data: true, range_start_date: '2026-03-03', range_end_date: '2026-04-01',
    range_kind: 'empirical_min_max', status: 'upcoming', days_until_center: 27, data_note: 'limited_cycles' },
  period_end_prediction: { period_id: latest, predicted_end_date: '2026-03-06', estimated_end_date: '2026-03-04', actual_end_date: null,
    duration_days: 6, source: 'history', actual_sample_count: 2, estimated_sample_count: 0, status: 'predicted', days_until_end: 4 },
};

async function exercise(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 320, height: 740 }, timezoneId: 'Asia/Shanghai' });
  await context.addCookies([{ name: 'aion_session', value: 'synthetic-session', url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.clock.setFixedTime(new Date('2026-03-02T12:00:00+08:00'));

  const calls = new Map();
  const canceled = [];
  let releaseWinter;
  let failPeriods = true, failOpen = true, expire = false, waitForWinter = true;
  page.on('requestfailed', request => canceled.push(new URL(request.url()).pathname));
  await context.route('**/api/menstrual/**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice('/api/menstrual'.length);
    assert.equal(route.request().method(), 'GET');
    assert.match((await route.request().allHeaders()).cookie, /aion_session=synthetic-session/);
    calls.set(path, (calls.get(path) || 0) + 1);
    if (path === '/periods') {
      assert.equal(url.search, '');
      if (failPeriods) {
        failPeriods = false;
        return route.fulfill({ status: 503, json: { detail: { code: 'main_migration_only' } } });
      }
      return route.fulfill({ json: periods });
    }
    if (path === '/overview') {
      assert.equal(url.search, '?as_of=2026-03-02');
      return route.fulfill({ json: overview });
    }
    const id = path.split('/')[2];
    assert(id in daily);
    if (id === open && failOpen) {
      failOpen = false;
      return route.fulfill({ status: 500, json: { detail: { code: 'menstrual_internal_error' } } });
    }
    if (id === winter && expire) {
      return route.fulfill({ status: 401, json: { error: '未登录' } });
    }
    if (id === winter && waitForWinter) {
      waitForWinter = false;
      await new Promise(resolve => { releaseWinter = resolve; });
      return route.fulfill({ json: daily[id] }).catch(() => undefined);
    }
    return route.fulfill({ json: daily[id] });
  });

  const heading = page.getByRole('heading', { name: '经期日历', exact: true });
  const detail = page.locator('section[aria-labelledby="menstrual-date-heading"]');
  const dayCell = date => page.locator(`td[data-day="${date}"]`);
  const dayButton = date => dayCell(date).getByRole('button');
  const goPrevious = () => page.getByRole('button', { name: '上个月', exact: true }).click();
  const goNext = () => page.getByRole('button', { name: '下个月', exact: true }).click();
  const winterPath = `/api/menstrual/periods/${winter}/days`;

  try {
    await page.goto(`${origin}/penumbra/`);
    await page.getByRole('button', { name: '打开经期日历', exact: true }).click();
    await heading.waitFor();
    assert.equal(new URL(page.url()).pathname, '/penumbra/app/menstrual');
    await page.getByText('初步预测', { exact: true }).waitFor();
    await page.getByRole('button', { name: '重试经期记录' }).click();
    await page.getByRole('button', { name: '重试每日明细' }).waitFor();
    await detail.getByText('症状 头痛', { exact: true }).waitFor();
    assert.equal(await detail.getByText('当天暂无经期记录。').count(), 0);
    assert.equal(await detail.getByText('没有不适', { exact: true }).count(), 0);
    await page.getByRole('button', { name: '重试每日明细' }).click();
    await detail.getByText('没有不适', { exact: true }).waitFor();
    assert.equal(await detail.getByText(/^第 \d+ 天$/).count(), 2);
    assert.equal(await detail.getByRole('listitem').count(), 2);
    await detail.getByRole('button', { name: '调整范围，1月30日开始', exact: true }).waitFor();
    await detail.getByRole('button', { name: '调整范围，2月27日开始', exact: true }).waitFor();
    assert.equal(await dayCell('2026-03-02').getAttribute('aria-selected'), 'true');
    assert.match(await dayCell('2026-03-02').getAttribute('class'), /menstrual-actual.*menstrual-daily/);

    await dayButton('2026-03-02').focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.activeElement?.closest('td')?.dataset.day === '2026-03-03');
    await page.keyboard.press('Enter');
    await detail.getByText('经期结束', { exact: true }).waitFor();
    assert(await dayButton('2026-03-03').evaluate(node => node === document.activeElement));
    await detail.getByText('流量 少量', { exact: true }).waitFor();
    assert.equal(await detail.getByText('没有不适', { exact: true }).count(), 0);

    await dayButton('2026-03-05').click();
    await detail.getByText(/预计结束 3月6日/).waitFor();
    assert.equal(await detail.getByText(/^第 \d+ 天$/).count(), 0);
    assert.match(await dayCell('2026-03-05').getAttribute('class'), /menstrual-forecast/);
    assert.doesNotMatch(await dayCell('2026-03-05').getAttribute('class'), /menstrual-actual/);
    await dayButton('2026-03-29').click();
    await detail.getByText('预计开始日', { exact: true }).waitFor();

    const grid = page.getByRole('grid');
    const bounds = await grid.boundingBox();
    assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 320);
    const columns = await grid.locator('thead th').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().x));
    assert.equal(columns.length, 7);
    assert.equal(new Set(columns).size, 7);
    const actual = dayCell('2026-03-02');
    const background = await actual.evaluate(node => getComputedStyle(node, '::before').backgroundColor);
    await page.evaluate(() => {
      document.documentElement.classList.add('dark');
      document.documentElement.style.setProperty('--color-theme', '#009977');
    });
    assert.notEqual(await actual.evaluate(node => getComputedStyle(node, '::before').backgroundColor), background);
    assert.equal(await dayButton('2026-03-05').evaluate(node => getComputedStyle(node, '::before').borderTopStyle), 'dashed');

    await goPrevious();
    await dayButton('2026-02-02').click();
    await detail.getByText(/已存结束估算 2月4日/).waitFor();
    const winterRequested = page.waitForRequest(request => new URL(request.url()).pathname === winterPath);
    await goPrevious();
    await winterRequested;
    await page.getByRole('heading', { name: '2026 年 1 月' }).waitFor();
    await page.getByText('正在读取每日明细', { exact: true }).waitFor();
    await goNext();
    await page.waitForFunction(() => !document.body.textContent.includes('正在读取每日明细'));
    releaseWinter();
    await goNext();
    await detail.getByText(/已存结束估算/).waitFor();
    await goPrevious();
    await goPrevious();
    await dayButton('2026-01-02').click();
    await detail.getByText('症状 疲劳', { exact: true }).waitFor();
    assert(canceled.includes(winterPath));
    assert.equal(calls.get(`/periods/${winter}/days`), 2);
    assert.equal(calls.get(`/periods/${closed}/days`), 1);
    assert.equal(calls.get(`/periods/${open}/days`), 2);
    assert.equal(calls.get('/overview'), 1);
    await goPrevious();
    await page.getByRole('heading', { name: '2025 年 12 月' }).waitFor();

    await page.getByRole('button', { name: '返回桌面', exact: true }).click();
    await page.getByRole('button', { name: '打开经期日历', exact: true }).waitFor();
    await page.goto(`${origin}/penumbra/editorial`);
    await page.getByRole('button', { name: '打开经期日历', exact: true }).click();
    await heading.waitFor();
    assert.equal(new URL(page.url()).pathname, '/penumbra/editorial/app/menstrual');

    for (const path of ['/penumbra/app/menstrual', '/penumbra/editorial/app/menstrual']) {
      assert.equal((await page.goto(origin + path)).status(), 200);
      await heading.waitFor();
      assert.equal((await page.reload()).status(), 200);
      await detail.getByText('症状 头痛', { exact: true }).waitFor();
    }

    waitForWinter = true;
    releaseWinter = undefined;
    const pendingOnExit = page.waitForRequest(request => new URL(request.url()).pathname === winterPath);
    await goPrevious();
    await goPrevious();
    await pendingOnExit;
    const canceledOnExit = page.waitForEvent('requestfailed', request => new URL(request.url()).pathname === winterPath);
    await page.getByRole('button', { name: '返回桌面', exact: true }).click();
    await canceledOnExit;
    releaseWinter?.();
    await page.getByRole('button', { name: '打开经期日历', exact: true }).click();
    await detail.getByText('症状 头痛', { exact: true }).waitFor();

    expire = true;
    await goPrevious();
    await goPrevious();
    await page.getByText(/登录状态不可用/).waitFor();
    assert.equal(await page.getByRole('grid').count(), 0);
    assert.equal(await page.getByText('症状 头痛', { exact: true }).count(), 0);
    assert.equal(await page.getByText('没有不适', { exact: true }).count(), 0);
    console.log('Menstrual calendar: desktop entries, authenticated deep-link reloads, narrow layout, keyboard selection, theme, read errors, cancellation, reuse and 401 clearing passed.');
  } finally {
    releaseWinter?.();
    await context.close();
  }
}

async function main() {
  const playwright = require(process.argv[2] || 'playwright');
  const browser = await playwright.chromium.launch({ executablePath: process.argv[3], headless: true });
  try {
    await exercise(browser, process.argv[4]);
  } finally {
    await browser.close();
  }
}

if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { exercise };
