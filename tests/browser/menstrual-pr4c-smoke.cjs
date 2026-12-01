/* Run against the disposable menstrual FastAPI fixture. Optional final argument is a screenshot directory. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const selected = '2025-12-24';
const dayStart = '2025-12-22';
const overlapStart = '2025-12-23';

async function exercise(browser, origin, width, directory) {
  const context = await browser.newContext({
    viewport: { width, height: 844 }, deviceScaleFactor: 2, timezoneId: 'Asia/Shanghai', reducedMotion: 'reduce',
  });
  await context.addCookies([{ name: 'aion_session', value: 'synthetic-session', url: origin, httpOnly: true }]);
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  await page.clock.setFixedTime(new Date('2025-12-24T12:00:00+08:00'));
  const api = origin + '/api/menstrual';
  const writes = [];
  let nextFailure, deferredRead, failRead = width === 320, overviewReads = 0;
  await context.route('**/api/appearance', route => route.fulfill({ json: {
    themeMode: 'light', themeColor: '#417e79', aiColor: null, avatars: { user: null, assistant: null },
    wallpaper: { mode: 'ambient', shade: 'balanced', fit: 'cover', position: 'center', textTone: 'auto' }, stickers: [],
  } }));
  await context.route('**/api/menstrual/**', async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() === 'GET') {
      if (pathname.endsWith('/overview')) overviewReads++;
      if (failRead && pathname.endsWith('/days')) {
        failRead = false;
        return route.fulfill({ status: 503, json: { detail: { code: 'main_migration_only' } } });
      }
      if (deferredRead?.pathname === pathname) {
        const { wait } = deferredRead;
        deferredRead = undefined;
        await wait;
      }
      return route.continue();
    }
    writes.push({ method: request.method(), pathname, body: request.postDataJSON() });
    if (nextFailure) {
      const failure = nextFailure;
      nextFailure = undefined;
      if (failure === 'committed-without-response') {
        const response = await route.fetch();
        assert.equal(response.status(), 200);
        return route.abort('failed');
      }
      return route.fulfill({ status: failure, json: { detail: { code: 'fixture', private: 'secret fixture payload' } } });
    }
    return route.continue();
  });

  const dialog = page.locator('[data-slot="sheet-content"]');
  const button = (name, owner = page) => owner.getByRole('button', { name, exact: true });
  const entry = name => button(name);
  const choice = name => button(name, dialog);
  const cell = date => page.locator(`td[data-day="${date}"]`);
  const openDate = date => cell(date).getByRole('button').click();
  const save = () => choice('保存').click();
  const marker = () => cell(selected).evaluate(node => node.classList.contains('menstrual-daily'));
  const selectedOptions = () => dialog.locator('button[aria-pressed="true"]').allTextContents();
  const press = async (name, pressed) => assert.equal(await choice(name).getAttribute('aria-pressed'), String(pressed));
  const shown = text => page.getByText(text, { exact: true }).waitFor();
  const focus = name => page.waitForFunction(label => {
    const button = document.activeElement;
    return button?.textContent?.trim() === label || button?.getAttribute('aria-label') === label;
  }, name);
  const closed = () => dialog.waitFor({ state: 'hidden' });
  const dayUrl = (id, date = selected) => '/periods/' + id + '/days/' + date;
  const rows = async id => (await page.request.get(api + '/periods/' + id + '/days')).json();
  const withStatus = async (method, click, status) => {
    const pending = page.waitForResponse(response => response.url().startsWith(api + '/periods/') && response.request().method() === method);
    await click();
    assert.equal((await pending).status(), status);
  };
  function checkWrite(method, id, body, date = selected) {
    assert.deepEqual(writes.at(-1), { method, pathname: '/api/menstrual' + dayUrl(id, date), body });
  }
  async function photograph(stage) {
    if (directory) await page.screenshot({ path: path.join(directory, `${width}-${stage}.png`), animations: 'disabled' });
  }
  async function openPage() {
    await page.goto(origin + '/penumbra/app/menstrual');
    await page.addStyleTag({ content: `
      .desktop-wallpaper.desktop-wallpaper {
        background: radial-gradient(ellipse at 107% 50%, #bd887a 0 21%, transparent 21.3%),
          radial-gradient(ellipse at -25% 83%, #67867a 0 40%, transparent 40.4%),
          repeating-linear-gradient(132deg, transparent 0 26px, #819592 27px 28px, transparent 29px 58px),
          linear-gradient(152deg, #b8c9c2, #eee9e1 38%, #a1b5ae);
      }` });
    await page.getByRole('heading', { name: '经期日历', exact: true }).waitFor();
    await page.evaluate(() => document.fonts.ready);
  }

  try {
    const periods = await (await page.request.get(api + '/periods')).json();
    const primary = periods.find(period => period.start_date === dayStart);
    assert(primary?.id);
    await openPage();
    if (width === 320) {
      await page.getByText(/部分每日记录读取失败/).waitFor();
      assert.equal(await entry('记录当天状态').count(), 0);
      await button('更多日期操作').waitFor();
      assert.equal(await button('补录完整经期').count(), 0);
      await button('重试每日明细').click();
    }
    await entry('记录当天状态').waitFor();
    assert.equal(await marker(), false);
    const dailyButton = await entry('记录当天状态').boundingBox();
    const rangeButton = await button('调整经期范围').boundingBox();
    assert(dailyButton && rangeButton && Math.abs(dailyButton.y - rangeButton.y) < 1);
    assert.equal(await button('补录完整经期').count(), 0);
    await photograph('detail-empty');

    await entry('记录当天状态').focus();
    await page.keyboard.press('Enter');
    await dialog.waitFor();
    await page.waitForFunction(() => document.activeElement?.getAttribute('data-slot') === 'sheet-title');
    assert.deepEqual(await selectedOptions(), []);
    assert.equal(await choice('未记录').count(), 0);
    await photograph('sheet-empty');
    await choice('保存').focus();
    await page.keyboard.press('Tab');
    await page.waitForFunction(() => document.querySelector('[data-slot="sheet-content"]')?.contains(document.activeElement));
    await save();
    await closed();
    await focus('记录当天状态');
    assert.equal(writes.length, 0);

    if (width === 390) {
      await entry('记录当天状态').click();
      await choice('中等').click();
      await page.mouse.click(10, 10);
      await closed();
      await focus('记录当天状态');
      assert.equal(writes.length, 0);
    }
    await entry('记录当天状态').click();
    await choice('大量').click();
    await press('大量', true);
    await choice('大量').click();
    await press('大量', false);
    await choice('头痛').click();
    await page.keyboard.press('Escape');
    await closed();
    await focus('记录当天状态');
    assert.equal(writes.length, 0);

    await entry('记录当天状态').click();
    assert.deepEqual(await selectedOptions(), []);
    await choice('少量').click();
    await choice('腹痛 / 痛经').click();
    await choice('腰酸').click();
    assert.deepEqual(await selectedOptions(), ['少量', '腹痛 / 痛经', '腰酸']);
    await photograph('sheet-symptoms');
    if (width === 320) {
      nextFailure = 503;
      await withStatus('PUT', save, 503);
      await dialog.getByRole('alert').getByText(/服务正在维护/).waitFor();
      assert.deepEqual(await selectedOptions(), ['少量', '腹痛 / 痛经', '腰酸']);
      assert.equal(await dialog.getByText(/secret fixture payload/).count(), 0);
    }
    const beforeSave = writes.length;
    const beforeOverview = overviewReads;
    await withStatus('PUT', save, 200);
    await closed();
    await focus('编辑当天记录');
    assert.equal(writes.length, beforeSave + 1);
    checkWrite('PUT', primary.id, { flow: 'light', symptom_status: 'recorded', symptoms: ['cramps', 'lower_back_pain'] });
    await shown('流量 少量');
    await shown('症状 腹痛 / 痛经、腰酸');
    assert(await marker());
    assert.equal(overviewReads, beforeOverview);
    await page.getByText('已保存当天记录', { exact: true }).first().waitFor();
    await photograph('after-save');
    const closeToast = button('关闭提示：已保存当天记录');
    if (await closeToast.isVisible()) await closeToast.click();
    await photograph('detail-recorded');

    await entry('编辑当天记录').click();
    assert.deepEqual(await selectedOptions(), ['少量', '腹痛 / 痛经', '腰酸']);
    await choice('今天没有不适').click();
    await press('腰酸', false);
    await choice('头痛').click();
    await press('今天没有不适', false);
    await choice('头痛').click();
    assert.deepEqual(await selectedOptions(), ['少量']);
    await choice('少量').click();
    await choice('今天没有不适').click();
    assert.deepEqual(await selectedOptions(), ['今天没有不适']);
    await photograph('sheet-none');
    await withStatus('PUT', save, 200);
    checkWrite('PUT', primary.id, { flow: null, symptom_status: 'none', symptoms: null });
    await shown('没有不适');
    assert(await marker());

    await entry('编辑当天记录').click();
    await press('今天没有不适', true);
    await choice('今天没有不适').click();
    await withStatus('DELETE', save, 204);
    await closed();
    await entry('记录当天状态').waitFor();
    assert.equal(await marker(), false);
    assert(await cell(selected).evaluate(node => node.classList.contains('menstrual-actual')));
    checkWrite('DELETE', primary.id, null);
    assert.equal((await rows(primary.id)).some(row => row.date === selected), false);

    if (width === 320) {
      await entry('记录当天状态').click();
      await choice('中等').click();
      let resume;
      deferredRead = { pathname: '/api/menstrual/periods/' + primary.id + '/days', wait: new Promise(resolve => { resume = resolve; }) };
      nextFailure = 'committed-without-response';
      await save();
      try {
        await dialog.getByRole('alert').getByText(/未收到操作结果/).waitFor();
        await choice('中等').click();
        const count = writes.length;
        await save();
        await dialog.getByRole('alert').getByText(/正在核对当天记录/).waitFor();
        assert.equal(writes.length, count);
        const reread = page.waitForResponse(response => new URL(response.url()).pathname === ('/api/menstrual/periods/' + primary.id + '/days')
          && response.request().method() === 'GET');
        resume();
        await reread;
        await shown('流量 中等');
        await withStatus('DELETE', save, 204);
        await closed();
        checkWrite('DELETE', primary.id, null);
      } finally {
        resume();
      }
    }

    const create = await page.request.post(api + '/periods', { data: { start_date: overlapStart, actual_end_date: '2025-12-25' } });
    assert.equal(create.status(), 201);
    const overlap = await create.json();
    await openPage();
    const mainRowEntry = entry('记录当天状态，12月22日开始');
    const otherRowEntry = entry('记录当天状态，12月23日开始');
    await otherRowEntry.waitFor();
    await photograph('detail-overlap');
    await otherRowEntry.click();
    await dialog.getByText(/12月23日开始的经期/).waitFor();
    await choice('点滴').click();
    await withStatus('PUT', save, 200);
    await closed();
    checkWrite('PUT', overlap.id, { flow: 'spotting', symptom_status: 'unrecorded', symptoms: null });
    await mainRowEntry.waitFor();
    await entry('编辑当天记录，12月23日开始').waitFor();
    assert.equal((await rows(primary.id)).some(row => row.date === selected), false);
    assert.equal((await rows(overlap.id)).find(row => row.date === selected).flow, 'spotting');
    await button('调整范围，12月22日开始').click();
    assert.equal(await page.locator('button[aria-haspopup="dialog"]').filter({ hasText: '记录当天' }).count(), 0);
    await button('取消调整').click();
    await mainRowEntry.waitFor();
    assert.equal((await page.request.delete(api + '/periods/' + overlap.id)).status(), 204);

    if (width === 320) {
      await openPage();
      await entry('记录当天状态').click();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 22, bottom: 24 } });
      await page.setViewportSize({ width, height: 380 });
      const region = dialog.getByRole('region', { name: '每日记录选项' });
      assert(await region.evaluate(node => node.scrollHeight > node.clientHeight));
      await choice('今天没有不适').focus();
      assert(await region.evaluate(node => node.scrollTop > 0));
      const footer = dialog.locator('[data-slot="sheet-footer"]');
      assert.equal(await footer.evaluate(node => getComputedStyle(node).paddingBottom), '40px');
      const box = await choice('保存').boundingBox();
      assert(box && box.y + box.height < 380 - 24);
      await choice('关闭每日记录').click();
      await closed();
      await focus('记录当天状态');
      await page.setViewportSize({ width, height: 844 });
      await openDate('2025-12-30');
      assert.equal(await entry('记录当天状态').count(), 0);
      assert.equal(await entry('编辑当天记录').count(), 0);
      await openDate('2025-12-25');
      await entry('记录当天状态').click();
      await choice('中等').click();
      assert.equal((await page.request.patch(api + '/periods/' + primary.id, { data: { actual_end_date: selected } })).status(), 200);
      await withStatus('PUT', save, 409);
      await dialog.getByRole('alert').getByText(/已不在该次经期的范围内/).waitFor();
      assert.deepEqual(await selectedOptions(), ['中等']);
      checkWrite('PUT', primary.id, { flow: 'medium', symptom_status: 'unrecorded', symptoms: null }, '2025-12-25');
      await choice('取消').click();
      await closed();

      await openDate('2025-12-29');
      await entry('记录当天状态').click();
      await choice('中等').click();
      await context.clearCookies({ name: 'aion_session' });
      await withStatus('PUT', save, 401);
      await closed();
      await page.getByText(/登录状态不可用/).waitFor();
      assert.equal(await page.getByRole('grid').count(), 0);
      assert.equal(await page.getByText('下次经期预计').count(), 0);
      await context.addCookies([{ name: 'aion_session', value: 'synthetic-session', url: origin, httpOnly: true }]);
      assert.equal((await page.request.patch(api + '/periods/' + primary.id, { data: { actual_end_date: '2025-12-25' } })).status(), 200);
    }
    console.log(`PR4-C ${width}px daily editor, API writes, chip states, overlap identity, focus, and screenshots passed.`);
  } finally {
    await context.close();
  }
}

async function main() {
  const origin = new URL(process.argv[4]);
  assert.equal(origin.hostname, '127.0.0.1');
  const fixture = await fetch(origin.origin + '/test/menstrual-fixture', { headers: { Cookie: 'aion_session=synthetic-session' } });
  assert.deepEqual(await fixture.json(), { disposable: true });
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
