/* Requires the disposable FastAPI menstrual fixture. Args: Playwright, Chrome, origin, optional screenshot directory. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const includeLabel = '允许预计结束日期参与统计';
const homeUrl = '/penumbra/app/menstrual';
const colors = { 320: '#417e79', 390: '#f4845f' };
const blankSettings = {
  reference_cycle_length_days: null, reference_period_duration_days: null,
  include_predicted_end_dates_in_statistics: false,
};
const date = '2026-11-18';

async function exercise(browser, origin, width, directory) {
  const context = await browser.newContext({
    viewport: { width, height: 844 }, deviceScaleFactor: 2, timezoneId: 'Asia/Shanghai', reducedMotion: 'reduce', colorScheme: 'light',
  });
  const cookie = { name: 'aion_session', value: 'synthetic-session', url: origin, httpOnly: true };
  await context.addCookies([cookie]);
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  await page.clock.setFixedTime(new Date(date + 'T12:00:00+08:00'));
  const base = origin + '/api/menstrual';
  const patches = [];
  let overviewReads = 0, settingsReads = 0, failSettingsRead = width === 320, failSave, holdSave;
  await context.route('**/api/appearance', route => route.fulfill({ json: {
    themeMode: 'system', themeColor: colors[width], aiColor: null, avatars: { user: null, assistant: null },
    wallpaper: { mode: 'ambient', shade: 'balanced', fit: 'cover', position: 'center', textTone: 'auto' }, stickers: [],
  } }));
  await context.route('**/api/menstrual/**', async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (pathname.endsWith('/overview')) overviewReads++;
    if (!pathname.endsWith('/settings')) return route.continue();
    if (request.method() === 'GET') {
      settingsReads++;
      if (failSettingsRead) {
        failSettingsRead = false;
        return route.fulfill({ status: 503, json: { detail: { code: 'main_migration_only' } } });
      }
    }
    if (request.method() === 'PATCH') {
      patches.push(request.postDataJSON());
      if (failSave) {
        failSave = false;
        return route.fulfill({ status: 503, json: { detail: { code: 'main_migration_only', private: 'synthetic private body' } } });
      }
      if (holdSave) {
        const wait = holdSave;
        holdSave = undefined;
        await wait;
      }
    }
    return route.continue();
  });

  const button = name => page.getByRole('button', { name, exact: true });
  const heading = name => page.getByRole('heading', { name, exact: true, level: 1 });
  const section = name => page.getByRole('region', { name, exact: true });
  const cycle = section('周期统计');
  const duration = section('经期持续时间');
  const recent = section('最近的周期');
  const forecast = section('下次经期预计');
  const form = section('经期设置表单');
  const cycleInput = form.getByRole('textbox', { name: '参考周期天数', exact: true });
  const durationInput = form.getByRole('textbox', { name: '参考经期持续天数', exact: true });
  const estimates = form.getByRole('switch', { name: includeLabel });
  const save = button('保存设置');
  const homeScroll = section('经期日历页面内容');
  const cell = day => page.locator(`td[data-day="${day}"]`);
  const shown = (element, text) => element.getByText(text, { exact: true }).waitFor();
  const toast = text => page.getByRole('button', { name: '关闭提示：' + text, exact: true });
  const counts = (location, label) => location.getByText(label, { exact: true }).locator('..').locator('dd');
  async function checkMetric(location, label, value) {
    const metric = counts(location, label);
    await metric.waitFor();
    assert.equal((await metric.innerText()).replace(/\s+/g, ' '), value);
  }
  async function jsonRequest(method, suffix, data, status = 200) {
    const response = await page.request.fetch(base + suffix, { method, data });
    assert.equal(response.status(), status, method + ' ' + suffix);
    return status === 204 ? undefined : response.json();
  }
  async function create(start_date, actual_end_date) {
    return jsonRequest('POST', '/periods', { start_date, actual_end_date }, 201);
  }
  async function stats() {
    await button('经期统计').click();
    await heading('经期统计').waitFor();
    await cycle.waitFor();
  }
  async function settings() {
    await button('经期设置').click();
    await heading('经期设置').waitFor();
    await form.waitFor();
  }
  async function patchResult(status, action = () => save.click()) {
    const response = page.waitForResponse(result => result.url() === base + '/settings' && result.request().method() === 'PATCH');
    await action();
    assert.equal((await response).status(), status);
  }
  async function screenshot(name) {
    if (!directory) return;
    await page.mouse.move(width - 2, 8);
    await page.getByRole('tooltip').waitFor({ state: 'hidden' });
    await page.screenshot({ path: path.join(directory, `${width}-${name}.png`), animations: 'disabled' });
  }
  async function switchAppearance(mode) {
    await page.emulateMedia({ colorScheme: mode });
    await page.waitForFunction(mode => document.documentElement.classList.contains('dark') === (mode === 'dark'), mode);
  }
  async function fit(locator) {
    const box = await locator.boundingBox();
    assert(box && box.x >= 0 && box.x + box.width <= width, 'panel fits the mobile viewport');
  }

  try {
    const seed = await jsonRequest('GET', '/periods');
    for (const record of seed) await jsonRequest('DELETE', '/periods/' + record.id, undefined, 204);
    await jsonRequest('PATCH', '/settings', blankSettings);
    await page.goto(origin + homeUrl);
    await page.addStyleTag({ content: `
      .desktop-wallpaper.desktop-wallpaper {
        background: radial-gradient(ellipse at 100% 95%, #bd887a 0 24%, transparent 24.3%),
          radial-gradient(ellipse at -15% 45%, #67867a 0 38%, transparent 38.3%),
          repeating-linear-gradient(132deg, transparent 0 26px, #819592 27px 28px, transparent 29px 58px),
          linear-gradient(152deg, #b8c9c2, #eee9e1 38%, #a1b5ae);
      }
      .dark .desktop-wallpaper.desktop-wallpaper {
        background: radial-gradient(ellipse at 100% 95%, #654b48 0 24%, transparent 24.3%),
          radial-gradient(ellipse at -15% 45%, #38594f 0 38%, transparent 38.3%),
          repeating-linear-gradient(132deg, transparent 0 26px, #526963 27px 28px, transparent 29px 58px),
          linear-gradient(152deg, #21322f, #3b4641 38%, #172824);
      }` });
    await heading('经期日历').waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(hex => document.documentElement.style.getPropertyValue('--color-theme').trim().toLowerCase() === hex, colors[width]);
    await shown(forecast, '记录经期后可查看预测');
    assert.equal(await forecast.getByText(/\d+月\d+日/).count(), 0);
    assert.equal(settingsReads, 0, 'settings remain lazy');

    await page.setViewportSize({ width, height: 560 });
    await button('上个月').click();
    await cell('2026-10-19').getByRole('button').click();
    const homeTop = await homeScroll.evaluate(node => { node.scrollTop = 120; return node.scrollTop; });
    assert(homeTop > 0);
    await stats();
    assert.equal(await page.getByRole('grid').count(), 0);
    await shown(cycle, '暂无足够数据');
    await shown(duration, '暂无足够数据');
    await shown(recent, '暂无足够数据');
    await checkMetric(cycle, '经期记录', '0 次');
    await checkMetric(cycle, '完整周期样本', '0 次');
    assert.equal(await page.getByText('0 天', { exact: true }).count(), 0);
    await fit(cycle);
    await screenshot('statistics-empty');

    await settings();
    if (width === 320) {
      await shown(form, '经期设置读取失败。服务正在维护，请稍后重试。');
      await button('重试经期设置').click();
    }
    assert.equal(await cycleInput.inputValue(), '');
    assert.equal(await durationInput.inputValue(), '');
    assert.equal(await estimates.getAttribute('aria-checked'), 'false');
    assert(await save.isDisabled());
    assert.deepEqual(patches, []);
    for (const invalid of ['0', '367', '2.5', '1e1']) {
      await cycleInput.fill(invalid);
      assert.equal(await cycleInput.getAttribute('aria-invalid'), 'true');
      assert(await save.isDisabled());
    }
    assert.deepEqual(patches, []);
    await cycleInput.fill('31');
    await durationInput.fill('6');
    await stats();
    await settings();
    assert.equal(await cycleInput.inputValue(), '31');
    assert.equal(await durationInput.inputValue(), '6');

    if (width === 320) {
      failSave = true;
      await patchResult(503);
      await shown(form, '服务正在维护，请稍后重试。');
      assert.equal(await form.getByText(/synthetic private body/).count(), 0);
      assert.equal(await cycleInput.inputValue(), '31');
      assert.equal(await durationInput.inputValue(), '6');
    }
    const before = patches.length;
    const overviewBefore = overviewReads;
    let resume;
    holdSave = new Promise(resolve => { resume = resolve; });
    await patchResult(200, async () => {
      await save.click();
      try {
        await page.waitForFunction(() => Array.from(document.querySelectorAll('button'))
          .some(button => button.textContent.trim() === '保存设置' && button.getAttribute('aria-busy') === 'true'));
        assert(await save.isDisabled());
        assert(await button('经期统计').isDisabled());
      } finally { resume(); }
    });
    await toast('已保存经期设置').waitFor();
    assert(await save.isDisabled());
    assert.equal(patches.length, before + 1);
    assert.deepEqual(patches.at(-1), { reference_cycle_length_days: 31, reference_period_duration_days: 6 });
    assert(overviewReads > overviewBefore);
    await toast('已保存经期设置').click();
    await button('返回经期日历').click();
    await heading('经期日历').waitFor();
    await shown(page.getByRole('grid'), '19');
    assert.equal(await cell('2026-10-19').getAttribute('aria-selected'), 'true');
    assert.equal(await homeScroll.evaluate(node => node.scrollTop), homeTop);
    await page.getByRole('heading', { name: '2026 年 10 月', exact: true }).waitFor();
    assert.equal(new URL(page.url()).pathname, homeUrl);

    await create('2026-07-01');
    await stats();
    await checkMetric(cycle, '经期记录', '1 次');
    await checkMetric(cycle, '完整周期样本', '0 次');
    await shown(cycle, '暂无足够数据');
    await shown(duration, '暂无足够数据');
    await button('返回经期日历').click();
    await shown(forecast, '8月1日');
    await settings();
    await cycleInput.fill('33');
    await patchResult(200);
    await toast('已保存经期设置').waitFor();
    assert.deepEqual(patches.at(-1), { reference_cycle_length_days: 33 });
    await toast('已保存经期设置').click();
    await button('返回经期日历').click();
    await shown(forecast, '8月3日');
    await create('2026-07-31');
    await stats();
    await checkMetric(cycle, '平均周期', '30 天');
    await checkMetric(cycle, '完整周期样本', '1 次');
    await checkMetric(duration, '预计结束样本', '0 条');
    await shown(duration, '暂无足够数据');
    await settings();
    await create('2026-11-04', '2026-11-07');
    await stats();
    await checkMetric(cycle, '平均周期', '63 天');
    await checkMetric(cycle, '周期中位数', '63 天');
    await checkMetric(cycle, '最短周期', '30 天');
    await checkMetric(cycle, '最长周期', '96 天');
    await checkMetric(duration, '实际结束样本', '1 条');
    await checkMetric(duration, '预计结束样本', '0 条');
    await checkMetric(duration, '持续时间中位数', '4 天');
    assert.deepEqual(await recent.getByRole('listitem').allTextContents(), ['30 天', '96 天']);

    const history = await jsonRequest('GET', '/periods');
    const offOverview = overviewReads;
    await settings();
    await estimates.click();
    await patchResult(200);
    await toast('已保存经期设置').waitFor();
    assert(await save.isDisabled());
    assert.deepEqual(patches.at(-1), { include_predicted_end_dates_in_statistics: true });
    assert(overviewReads > offOverview);
    assert.deepEqual(await jsonRequest('GET', '/periods'), history);
    await toast('已保存经期设置').click();
    await page.setViewportSize({ width, height: 844 });
    await fit(form);
    await screenshot('settings-light');
    await switchAppearance('dark');
    await screenshot('settings-dark');
    await stats();
    await checkMetric(duration, '实际结束样本', '1 条');
    await checkMetric(duration, '预计结束样本', '2 条');
    await checkMetric(duration, '持续时间中位数', '6 天');
    await checkMetric(duration, '平均持续时间', '5.33 天');
    assert.equal(await duration.getByText(/本次统计包含/).count(), 0);
    await fit(duration);
    await screenshot('statistics-dark');
    await switchAppearance('light');
    await screenshot('statistics-light');

    await settings();
    await cycleInput.fill('');
    await durationInput.fill('');
    await estimates.click();
    await patchResult(200);
    await toast('已保存经期设置').waitFor();
    assert.deepEqual(patches.at(-1), blankSettings);
    assert.equal(await cycleInput.inputValue(), '');
    assert.equal(await durationInput.inputValue(), '');
    assert.equal(await estimates.getAttribute('aria-checked'), 'false');
    await toast('已保存经期设置').click();
    await stats();
    await checkMetric(duration, '预计结束样本', '0 条');
    assert.equal(await duration.getByText(/本次统计包含/).count(), 0);
    await settings();
    await cycleInput.fill('366');
    await context.clearCookies({ name: 'aion_session' });
    await patchResult(401);
    await page.getByText(/登录状态不可用/).waitFor();
    assert.equal(await page.locator('#menstrual-reference-cycle').count(), 0);
    assert.equal(await page.locator('#menstrual-duration-statistics').count(), 0);
    assert.equal(await page.getByText('下次经期预计', { exact: true }).count(), 0);
    await context.addCookies([cookie]);
    await button('重新读取').click();
    assert.equal(await cycleInput.inputValue(), '', 'an expired session discards the unsaved draft');
    console.log(`PR4-D ${width}px real overview/settings, validation, draft, samples, theming, navigation and session passed.`);
  } finally { await context.close(); }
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
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
