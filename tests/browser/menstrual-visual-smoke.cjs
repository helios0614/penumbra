/* Serve the built Penumbra SPA locally before running this fixture.
 * Args: Playwright module, Chromium executable, local origin, optional screenshot directory, optional "before".
 */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const start = '2026-11-06';
const end = '2026-11-12';
const between = Array.from({ length: 7 }, (_, index) => `2026-11-${String(index + 6).padStart(2, '0')}`);
const template = { id: '00000000-0000-4000-8000-000000000001', start_date: start, record_source: 'manual',
  created_at: '2026-11-06T00:00:00Z', updated_at: '2026-11-12T00:00:00Z' };
const stats = { mean_days: null, median_days: null, min_days: null, max_days: null };
const artwork = `
  .desktop-wallpaper.desktop-wallpaper {
    background: radial-gradient(ellipse at 107% 50%, #bd887a 0 21%, transparent 21.3%),
      radial-gradient(ellipse at -25% 83%, #67867a 0 40%, transparent 40.4%),
      repeating-linear-gradient(132deg, transparent 0 26px, #819592 27px 28px, transparent 29px 58px),
      linear-gradient(152deg, #b8c9c2, #eee9e1 38%, #a1b5ae);
  }
  .dark .desktop-wallpaper.desktop-wallpaper {
    background: radial-gradient(ellipse at 111% 55%, #644745 0 26%, transparent 26.3%),
      radial-gradient(ellipse at -25% 83%, #34554c 0 40%, transparent 40.4%),
      repeating-linear-gradient(132deg, transparent 0 26px, #4b6160 27px 28px, transparent 29px 58px),
      linear-gradient(152deg, #203333, #384a49 42%, #172824);
  }`;

function period(actual_end_date, estimated_end_date) {
  return { ...template, actual_end_date, actual_end_date_source: actual_end_date ? 'user' : null, estimated_end_date };
}
function overview(records, dynamic) {
  return { as_of: end, cycle_statistics: { ...stats, period_count: records.length, complete_cycle_count: 0,
    latest_start_date: records.at(-1)?.start_date ?? null, recent_cycle_lengths: [], recent_statistics: stats, sample_count: 0 },
    duration_statistics: { ...stats, actual_sample_count: Number(Boolean(records[0]?.actual_end_date)), estimated_sample_count: 0 },
    next_start_prediction: {
      anchor_date: records.at(-1)?.start_date ?? null, center_date: records.length && !dynamic ? '2026-12-04' : null,
      source: 'reference', algorithm: 'median', cycle_days: 28, window: 6, sample_count: 0, limited_data: true,
      range_start_date: null, range_end_date: null, range_kind: null, status: records.length ? 'upcoming' : 'insufficient_data',
      days_until_center: null, data_note: records.length ? 'reference_only' : 'no_period_records',
    },
    period_end_prediction: dynamic };
}
const memory = {
  items: ['窗边的植物换了一个位置，下午的光照进来，叶子显得更亮。',
    '散步时发现附近有一条更安静的小路，回来正好赶上一场小雨。',
    '下次读完一本书，可以记下最想再读一遍的那一段。'].map((content, index) => ({
    id: 'fixture-memory-' + index, content, type: 'regular', created_at: 1_794_427_200 - index * 86_400,
    keywords: [], importance: 5, unresolved: false, activation_count: 0, source_conv: null,
  })),
  total: 3, total_all: 3, page: 1, page_size: 30, has_more: false,
};

async function openFixture(browser, origin, { width = 390, themeMode = 'light', rows = [period(end, null)], dynamic = null, days = [] } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, timezoneId: 'Asia/Shanghai', reducedMotion: 'reduce' });
  await context.addCookies([{ name: 'aion_session', value: 'synthetic-session', url: origin, httpOnly: true }]);
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-11-12T12:00:00+08:00'));
  await context.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    const fixtures = {
      '/api/session': { authenticated: true },
      '/api/appearance': { themeMode, themeColor: '#417e79', aiColor: null, avatars: { user: null, assistant: null },
        wallpaper: { mode: 'ambient', shade: 'balanced', fit: 'cover', position: 'center', textTone: 'auto' }, stickers: [] },
      '/api/memories': memory, '/api/menstrual/periods': rows, '/api/menstrual/overview': overview(rows, dynamic),
    };
    const value = fixtures[url.pathname] ?? (url.pathname.endsWith('/days') ? days.filter(day => url.pathname.includes(day.period_id)) : {});
    return route.fulfill({ json: value });
  });
  await context.routeWebSocket('**/ws', () => {});
  async function open(app) {
    await page.goto(origin + '/penumbra/app/' + app);
    await page.addStyleTag({ content: artwork });
    await page.getByRole('heading', { name: app === 'memory' ? '记忆库' : '经期日历', exact: true }).waitFor();
    await page.waitForFunction(desired => document.documentElement.classList.contains('dark') === (desired === 'dark'), themeMode);
    await page.evaluate(() => document.fonts.ready);
    if (app === 'memory') await page.getByText(/窗边的植物/).waitFor();
    else await page.getByText('正在读取经期记录', { exact: true }).waitFor({ state: 'hidden' });
  }
  return { context, page, open };
}

const cell = (page, date) => page.locator(`td[data-day="${date}"]`);
const button = (page, date) => cell(page, date).getByRole('button');
const panel = page => page.getByRole('region', { name: '月历与日期详情' });
const material = locator => locator.evaluate(node => {
  const css = getComputedStyle(node);
  return { background: css.backgroundColor, blur: css.backdropFilter, radius: css.borderRadius };
});
const pseudo = (locator, selector) => locator.evaluate((node, side) => {
  const css = getComputedStyle(node, side);
  return { background: css.backgroundColor, border: css.borderTopStyle, content: css.content, left: css.insetInlineStart, right: css.insetInlineEnd };
}, selector);
async function capture(page, directory, name) {
  if (directory) await page.screenshot({ path: path.join(directory, name + '.png'), animations: 'disabled' });
}

async function checkConfirmed(browser, origin, directory, before) {
  const { context, page, open } = await openFixture(browser, origin);
  try {
    await open('memory');
    const control = await material(page.getByRole('region', { name: '记忆阅读区' }));
    const header = await page.locator('[data-slot="page-header"]').boundingBox();
    await capture(page, directory, 'memory-light-390');

    await open('menstrual');
    await page.getByText(before ? '经期第 7 天' : '第 7 天', { exact: true }).waitFor();
    const calendar = await material(panel(page));
    const marked = (await page.locator('td.menstrual-actual:not([data-outside])').evaluateAll(nodes => nodes.map(node => node.dataset.day)));
    assert.deepEqual(marked, between);
    assert.notEqual(await cell(page, start).evaluate(node => node.parentElement.rowIndex),
      await cell(page, end).evaluate(node => node.parentElement.rowIndex));
    assert.equal(await page.locator('td[data-day="2026-11-05"].menstrual-actual, td[data-day="2026-11-13"].menstrual-actual').count(), 0);
    if (before) {
      console.log(JSON.stringify({ calendar, control, marked, actualButton: await material(button(page, start)),
        adjacentButton: await material(button(page, '2026-11-05')),
        selectionAttribute: await button(page, start).getAttribute('data-selected-single'),
        matchesOldSelector: await button(page, start).evaluate(node => node.matches('.menstrual-actual > button[data-selected-single="false"]')),
        actualBand: await pseudo(cell(page, start), '::before') }));
      await capture(page, directory, 'menstrual-confirmed-before-light-390');
      return;
    }

    assert.deepEqual(calendar, control);
    assert.equal(calendar.blur, 'blur(22px) saturate(1.3)');
    const newHeader = await page.locator('[data-slot="page-header"]').boundingBox();
    assert.deepEqual(newHeader, header);
    await page.getByText('记下每次经期，慢慢了解自己的节奏。', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: '返回桌面', exact: true }).count(), 1);
    const adjust = await page.getByRole('button', { name: '调整经期范围', exact: true }).boundingBox();
    const daily = await page.getByRole('button', { name: '记录当天状态', exact: true }).boundingBox();
    assert(adjust && daily && Math.abs(adjust.y - daily.y) < 1);
    assert.equal(await page.getByRole('button', { name: '补录完整经期', exact: true }).count(), 0);
    await capture(page, directory, 'menstrual-confirmed-after-light-390');
    const fill = await pseudo(cell(page, start), '::before');
    assert.equal(fill.left, '2px');
    assert.equal(fill.right, '0px');
    assert.equal((await pseudo(cell(page, '2026-11-08'), '::before')).right, '0px');
    assert.equal((await pseudo(cell(page, '2026-11-09'), '::before')).left, '0px');
    assert.equal((await pseudo(cell(page, end), '::before')).right, '2px');
    assert.notEqual(fill.background, 'rgba(0, 0, 0, 0)');
    assert.equal(await button(page, start).evaluate(node => getComputedStyle(node).color),
      await panel(page).evaluate(node => getComputedStyle(node).color));
    for (const selected of [start, '2026-11-09', end]) {
      await button(page, selected).click();
      assert.equal(await cell(page, selected).getAttribute('aria-selected'), 'true');
      assert.equal(await button(page, selected).evaluate(node => getComputedStyle(node).borderTopStyle), 'solid');
      assert.equal(await button(page, end).evaluate(node => getComputedStyle(node).textDecorationLine), 'underline');
      assert.equal(await cell(page, end).getAttribute('data-today'), 'true');
      for (const date of between) assert.equal((await pseudo(cell(page, date), '::before')).background, fill.background);
    }
    await page.getByRole('button', { name: '下个月', exact: true }).click();
    await page.getByRole('button', { name: '上个月', exact: true }).click();
    assert.equal(await page.locator('td.menstrual-actual:not([data-outside])').count(), 7);
    await page.getByRole('button', { name: '调整经期范围', exact: true }).click();
    assert.equal(await page.getByRole('grid').count(), 1);
    assert(await page.locator('td.menstrual-actual.menstrual-draft-middle').count() > 0);
    assert.equal((await pseudo(cell(page, '2026-11-09'), '::before')).background, fill.background);
    assert.notEqual((await pseudo(cell(page, '2026-11-09'), '::after')).background, 'rgba(0, 0, 0, 0)');
    await button(page, start).click();
    await button(page, '2026-11-11').click();
    await capture(page, directory, 'menstrual-draft-after-light-390');
    await page.getByRole('button', { name: '取消调整', exact: true }).click();
    assert.equal(await page.locator('td.menstrual-draft-middle').count(), 0);
    console.log(JSON.stringify({ calendar, control, marked, actualBand: fill }));
  } finally { await context.close(); }
}

async function checkVariants(browser, origin, directory) {
  const dynamic = { period_id: template.id, predicted_end_date: end, estimated_end_date: null, actual_end_date: null,
    duration_days: 7, source: 'history', actual_sample_count: 1, estimated_sample_count: 0, status: 'predicted', days_until_end: 0 };
  const cases = [
    { name: 'estimated', rows: [period(null, end)] },
    { name: 'dynamic', rows: [period(null, null)], dynamic },
    { name: 'unrelated', rows: [period(null, null)], dynamic: { ...dynamic, period_id: 'different' } },
    { name: 'unknown', rows: [period(null, null)] },
    { name: 'empty', rows: [] },
    { name: 'dark', rows: [period(end, null)], themeMode: 'dark' },
  ];
  for (const config of cases) {
    const { context, page, open } = await openFixture(browser, origin, { ...config, width: 320 });
    try {
      await open('menstrual');
      const grid = await page.getByRole('grid').boundingBox();
      assert(grid && grid.x >= 0 && grid.x + grid.width <= 320);
      assert.equal(await page.locator('thead th').count(), 7);
      const actual = await page.locator('td.menstrual-actual:not([data-outside])').count();
      const estimated = await page.locator('td.menstrual-estimated:not([data-outside])').count();
      assert.equal(actual, config.name === 'empty' ? 0 : config.name === 'dark' ? 7 : 1);
      assert.equal(estimated, config.name === 'estimated' || config.name === 'dynamic' ? 6 : 0);
      if (estimated) {
        assert.equal((await pseudo(button(page, '2026-11-09'), '::before')).border, 'dashed');
        await capture(page, directory, `menstrual-${config.name}-after-light-320`);
      }
      if (config.name === 'unknown') {
        await button(page, start).click();
        await page.getByText('结束日未确认', { exact: true }).waitFor();
      }
      if (config.name === 'empty') await capture(page, directory, 'menstrual-empty-after-light-320');
      if (config.name === 'dark') {
        const calendar = await material(panel(page));
        assert.equal(await button(page, start).evaluate(node => getComputedStyle(node).color),
          await panel(page).evaluate(node => getComputedStyle(node).color));
        await capture(page, directory, 'menstrual-confirmed-after-dark-320');
        await open('memory');
        assert.deepEqual(calendar, await material(page.getByRole('region', { name: '记忆阅读区' })));
      }
    } finally { await context.close(); }
  }
}

async function checkAcrossYear(browser, origin) {
  const rows = [{ ...period("2027-01-02", null), start_date: "2026-12-30" }];
  const { context, page, open } = await openFixture(browser, origin, { rows });
  try {
    await open('menstrual');
    const next = page.getByRole('button', { name: '下个月', exact: true });
    const marks = () => page.locator('td.menstrual-actual:not([data-outside])').evaluateAll(nodes => nodes.map(node => node.dataset.day));
    await next.click();
    assert.deepEqual(await marks(), ['2026-12-30', '2026-12-31']);
    await next.click();
    assert.deepEqual(await marks(), ['2027-01-01', '2027-01-02']);
  } finally { await context.close(); }
}

async function checkActionLayout(browser, origin, directory) {
  const rows = [period(end, null), { ...period(end, null), id: 'overlap-same-day', start_date: end }];
  const { context, page, open } = await openFixture(browser, origin, { width: 320, rows });
  const action = name => page.getByRole('button', { name, exact: true });
  try {
    await open('menstrual');
    const detail = page.getByRole('region', { name: '11月12日 · 星期四', exact: true });
    const items = detail.getByRole('listitem');
    assert.equal(await items.count(), 2);
    await detail.getByText('经期开始及结束', { exact: true }).waitFor();
    await capture(page, directory, 'menstrual-actions-overlap-320');

    const summaries = page.getByRole('group', { name: '范围草稿' });
    for (const [label, date] of [['11月6日开始', start], ['11月12日开始', end]]) {
      await action('调整范围，' + label).click();
      assert.equal(await summaries.getByRole('button', { name: /^开始日期/ }).locator('time').getAttribute('datetime'), date);
      assert.equal(await action('调整范围，' + label).count(), 0);
      await action('取消调整').click();
    }
    await action('调整范围，11月6日开始').click();
    const controls = page.getByRole('region', { name: '调整经期范围', exact: true });
    assert.equal(await controls.getByRole('button').count(), 5);
    const save = await action('保存范围').boundingBox();
    const cancel = await action('取消调整').boundingBox();
    const more = await action('更多经期操作').boundingBox();
    assert(save && cancel && more && save.y === cancel.y && Math.abs(save.y - more.y) < 5 && more.x + more.width <= 320);
    await capture(page, directory, 'menstrual-actions-edit-320');
    await action('更多经期操作').click();
    const menu = page.getByRole('dialog', { name: '更多经期操作' });
    await menu.getByRole('button', { name: '清除结束日期' }).waitFor();
    await menu.getByRole('button', { name: '删除经期' }).waitFor();
    await capture(page, directory, 'menstrual-actions-more-320');
  } finally { await context.close(); }
}

async function checkNaturalScroll(browser, origin) {
  const rows = Array.from({ length: 11 }, (_, index) => ({ ...period(end, null), id: 'overlap-' + index,
    start_date: `2026-11-${String(index + 1).padStart(2, '0')}` }));
  const { context, page, open } = await openFixture(browser, origin, { width: 320, rows });
  try {
    await open('menstrual');
    await page.getByText('第 12 天', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: /^调整范围，/ }).count(), 11);
    const pageScroll = page.locator('[data-page-scroll-region]');
    assert(await pageScroll.evaluate(node => node.scrollHeight > node.clientHeight));
    const last = page.getByRole('button', { name: /^调整范围，/ }).last();
    await last.scrollIntoViewIfNeeded();
    assert(await pageScroll.evaluate(node => node.scrollTop > 0));
    assert.equal(await panel(page).evaluate(node => getComputedStyle(node).overflowY), 'visible');
  } finally { await context.close(); }
}

async function main() {
  const origin = new URL(process.argv[4]);
  assert.equal(origin.hostname, '127.0.0.1');
  const output = process.argv[5] || undefined;
  const before = process.argv[6] === 'before';
  if (output) await fs.mkdir(output, { recursive: true });
  const { chromium } = require(process.argv[2] || 'playwright');
  const browser = await chromium.launch({ executablePath: process.argv[3], headless: true });
  try {
    await checkConfirmed(browser, origin.origin, output, before);
    if (!before) {
      await checkVariants(browser, origin.origin, output);
      await checkAcrossYear(browser, origin.origin);
      await checkNaturalScroll(browser, origin.origin);
      await checkActionLayout(browser, origin.origin, output);
      console.log("Menstrual calendar materials, day ranges, natural scrolling, and 320px/390px action layout passed.");
    }
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
