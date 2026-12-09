/* Requires the disposable FastAPI menstrual fixture. Args: Playwright, Chrome, origin, optional screenshot directory. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const homeUrl = '/penumbra/app/menstrual';
const colors = { 320: '#417e79', 390: '#f4845f' };
const date = '2026-11-18';

async function exercise(browser, origin, width, directory) {
  const context = await browser.newContext({
    viewport: { width, height: 844 },
    deviceScaleFactor: 2,
    timezoneId: 'Asia/Shanghai',
    reducedMotion: 'reduce',
    colorScheme: 'light',
  });
  const cookie = { name: 'aion_session', value: 'synthetic-session', url: origin, httpOnly: true };
  await context.addCookies([cookie]);
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  await page.clock.setFixedTime(new Date(date + 'T12:00:00+08:00'));
  const base = origin + '/api/menstrual';

  await context.route('**/api/appearance', route => route.fulfill({
    json: {
      themeMode: 'system',
      themeColor: colors[width],
      aiColor: null,
      avatars: { user: null, assistant: null },
      wallpaper: { mode: 'ambient', shade: 'balanced', fit: 'cover', position: 'center', textTone: 'auto' },
      stickers: [],
    },
  }));

  const button = name => page.getByRole('button', { name, exact: true });
  const heading = name => page.getByRole('heading', { name, exact: true, level: 1 });
  const section = name => page.getByRole('region', { name, exact: true });

  async function jsonRequest(method, suffix, data, status = 200) {
    const response = await page.request.fetch(base + suffix, { method, data });
    assert.equal(response.status(), status, method + ' ' + suffix);
    return status === 204 ? undefined : response.json();
  }
  async function create(start_date, actual_end_date) {
    return jsonRequest('POST', '/periods', { start_date, actual_end_date }, 201);
  }
  async function switchAppearance(mode) {
    await page.emulateMedia({ colorScheme: mode });
    await page.waitForFunction(m => document.documentElement.classList.contains('dark') === (m === 'dark'), mode);
  }
  async function screenshot(name) {
    if (!directory) return;
    await page.mouse.move(width - 2, 8);
    await page.getByRole('tooltip').waitFor({ state: 'hidden' });
    await page.screenshot({ path: path.join(directory, `${width}-${name}.png`), animations: 'disabled' });
  }
  async function assertNoHorizontalOverflow() {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow, false, `no horizontal overflow at ${width}px`);
  }

  try {
    const seed = await jsonRequest('GET', '/periods');
    for (const record of seed) await jsonRequest('DELETE', '/periods/' + record.id, undefined, 204);

    await page.goto(origin + homeUrl);
    await heading('经期日历').waitFor();
    await page.evaluate(() => document.fonts.ready);

    // 0 periods -> statistics -> cycle detail empty state
    await button('经期统计').click();
    await heading('经期统计').waitFor();
    await button('查看明细').click();
    await heading('周期变化').waitFor();
    await page.getByText('暂无完整周期记录', { exact: true }).waitFor();
    assert.equal(await page.locator('[data-cycle-bar="true"]').count(), 0);
    await assertNoHorizontalOverflow();

    // Return to statistics
    await button('返回经期统计').click();
    await heading('经期统计').waitFor();

    // 1 period -> still empty state
    await create('2025-11-07', '2025-11-12');
    await button('查看明细').click();
    await heading('周期变化').waitFor();
    await page.getByText(/目前有 1 条经期记录/).waitFor();
    assert.equal(await page.locator('[data-cycle-bar="true"]').count(), 0);

    // Add multi-year records including cross-year & long gap & latest open period
    await button('返回经期统计').click();
    await heading('经期统计').waitFor();
    await create('2025-12-08', '2025-12-13');
    await create('2026-01-12');
    await create('2026-07-01');
    await create('2026-07-31');
    await create('2026-11-04', '2026-11-07');

    // Verify duplicate estimated hint is gone on statistics
    assert.equal(await section('经期持续时间').getByText(/本次统计包含/).count(), 0);
    await screenshot('statistics-updated-light');

    // Enter cycle detail -> auto-refreshes periods
    await button('查看明细').click();
    await heading('周期变化').waitFor();
    const rows = page.locator('[data-cycle-key]');
    await rows.first().waitFor();
    assert.equal(await rows.count(), 5);
    assert.deepEqual(
      await rows.evaluateAll(nodes => nodes.map(n => [n.getAttribute('data-cycle-key'), n.getAttribute('data-cycle-days')])),
      [
        ['2026-07-31_2026-11-04', '96'],
        ['2026-07-01_2026-07-31', '30'],
        ['2026-01-12_2026-07-01', '170'],
        ['2025-12-08_2026-01-12', '35'],
        ['2025-11-07_2025-12-08', '31'],
      ],
    );
    await assertNoHorizontalOverflow();
    await screenshot('cycles-all-light');

    // Check 1.2x median scale bar widths (median=35, cap=42): 96 and 170 both cap at full width, 35 > 31 > 30
    const barWidthsAll = await page.locator('[data-cycle-bar="true"]').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().width));
    assert(Math.abs(barWidthsAll[2] - barWidthsAll[0]) < 1.5, 'cycles above 1.2x median cap at the same full width');
    assert(barWidthsAll[0] > barWidthsAll[3] && barWidthsAll[3] > barWidthsAll[4] && barWidthsAll[4] > barWidthsAll[1]);
    // Both 2025 periods are 6 days long and must render equal-width period bars inside 35d and 31d cycles
    const periodWidthsAll = await page.locator('[data-period-bar="true"]').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().width));
    assert.equal(periodWidthsAll.length, 2);
    assert(Math.abs(periodWidthsAll[0] - periodWidthsAll[1]) < 1.5, 'equal period durations share identical daily pixel width');

    // Filter to 2025 -> cross-year cycle 12/8 -> 2026/1/12 belongs to 2025, scale remains consistent
    await button('2025 年').click();
    assert.equal(await rows.count(), 2);
    const barWidths2025 = await page.locator('[data-cycle-bar="true"]').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().width));
    assert(Math.abs(barWidths2025[0] - barWidthsAll[3]) < 1.5, 'shared scale preserved across year filter');
    await screenshot('cycles-2025-light');

    // Switch back to all and check dark theme
    await button('全部').click();
    assert.equal(await rows.count(), 5);
    await switchAppearance('dark');
    await assertNoHorizontalOverflow();
    await screenshot('cycles-all-dark');
    await switchAppearance('light');

    // Back to statistics -> back to calendar
    await button('返回经期统计').click();
    await heading('经期统计').waitFor();
    await button('返回经期日历').click();
    await heading('经期日历').waitFor();

    // Auth 401 check when opening cycle detail
    await button('经期统计').click();
    await heading('经期统计').waitFor();
    await context.clearCookies({ name: 'aion_session' });
    await button('查看明细').click();
    await page.getByText(/登录状态不可用/).waitFor();
    assert.equal(await page.locator('[data-cycle-key]').count(), 0);
    console.log(`Cycle detail ${width}px smoke passed.`);
  } finally {
    await context.close();
  }
}

async function main() {
  const origin = new URL(process.argv[4]);
  assert.equal(origin.hostname, '127.0.0.1');
  const marker = await fetch(origin.origin + '/test/menstrual-fixture', { headers: { Cookie: 'aion_session=synthetic-session' } });
  assert.deepEqual(await marker.json(), { disposable: true });
  const directory = process.argv[5];
  if (directory) await fs.mkdir(directory, { recursive: true });
  const { chromium } = require(process.argv[2] || 'playwright');
  const browser = await chromium.launch({ executablePath: process.argv[3], headless: true });
  try {
    for (const width of [320, 390]) await exercise(browser, origin.origin, width, directory);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
