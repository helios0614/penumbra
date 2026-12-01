/* Run only against an isolated FastAPI with a disposable menstrual SQLite fixture. */
const assert = require('node:assert/strict');

async function exercise(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 320, height: 740 }, timezoneId: 'Asia/Shanghai' });
  await context.addCookies([{ name: 'aion_session', value: 'synthetic-session', url: origin, httpOnly: true }]);
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  await page.clock.setFixedTime(new Date('2026-01-04T12:00:00+08:00'));

  const api = origin + '/api/menstrual';
  const writes = [];
  let overviewReads = 0, holdOverview = false, releaseOverview, markHeld, nextFailure;
  const overviewHeld = new Promise(resolve => { markHeld = resolve; });
  await context.route('**/api/menstrual/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'GET') {
      if (path.endsWith('/overview')) {
        overviewReads++;
        if (holdOverview) {
          holdOverview = false;
          const oldResponse = await route.fetch();
          await new Promise(resolve => { releaseOverview = resolve; markHeld(); });
          return route.fulfill({ response: oldResponse }).catch(() => undefined);
        }
      }
      return route.continue();
    }
    writes.push({ method: request.method(), path, body: request.postDataJSON() });
    if (nextFailure) {
      const failure = nextFailure;
      nextFailure = undefined;
      return failure === 'network'
        ? route.abort('failed')
        : route.fulfill({ status: failure.status, json: { detail: { code: failure.code } } });
    }
    return route.continue();
  });

  const button = name => page.getByRole('button', { name, exact: true });
  const heading = page.getByRole('heading', { name: '经期日历', exact: true });
  const edit = page.getByRole('region', { name: '调整经期范围', exact: true });
  const draft = page.getByRole('group', { name: '范围草稿' });
  const startSummary = draft.getByRole('button', { name: /^开始日期/ });
  const endSummary = draft.getByRole('button', { name: /^结束日期/ });
  const more = button('更多经期操作');
  const menu = page.getByRole('dialog', { name: '更多经期操作', exact: true });
  async function chooseMore(name) {
    await more.click();
    await menu.getByRole('button', { name, exact: true }).click();
    await menu.waitFor({ state: 'hidden' });
  }
  async function openBackfill() {
    const backfill = button('补录完整经期');
    if (!await backfill.isVisible()) await button('更多日期操作').click();
    await backfill.click();
  }
  const dayButton = date => page.locator(`td[data-day="${date}"]`).getByRole('button');
  const previous = () => button('上个月').click();
  const next = () => button('下个月').click();
  const find = async date => (await (await page.request.get(api + '/periods')).json()).find(p => p.start_date === date);
  const write = (method, suffix, body) => assert.deepEqual(writes.at(-1), { method, path: '/api/menstrual' + suffix, body });
  const signalWrite = async (method, text) => {
    const response = page.waitForResponse(r => r.url().startsWith(api + '/periods') && r.request().method() === method);
    await button(text).click();
    const result = await response;
    if (result.ok() && (text === '保存范围' || text === '确认删除')) await button(text).waitFor({ state: 'hidden' });
    return result;
  };
  const ready = () => page.getByText('正在读取经期记录', { exact: true }).waitFor({ state: 'hidden' });

  try {
    await page.goto(origin + '/penumbra/app/menstrual');
    await heading.waitFor();
    await button('月经来了').waitFor();
    assert.equal(await page.locator('td[data-day="2026-01-04"]').getAttribute('aria-selected'), 'true');
    const old = await find('2025-12-29');

    holdOverview = true;
    const firstRefresh = page.waitForRequest(r => r.url().startsWith(api + '/overview'));
    assert.equal((await signalWrite('POST', '月经来了')).status(), 201);
    await firstRefresh;
    await overviewHeld;
    write('POST', '/periods', { start_date: '2026-01-04' });
    const current = await find('2026-01-04');
    assert.equal(current.actual_end_date, null);
    assert(current.estimated_end_date);
    await ready();

    await dayButton('2026-01-04').focus();
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() => document.activeElement?.closest('td')?.dataset.day === '2026-01-03');
    await page.keyboard.press('Enter');
    const canceledRefresh = page.waitForEvent('requestfailed', r => r.url().startsWith(api + '/overview'));
    assert.equal((await signalWrite('POST', '月经来了')).status(), 201);
    await canceledRefresh;
    releaseOverview?.();
    write('POST', '/periods', { start_date: '2026-01-03' });
    const historical = await find('2026-01-03');
    assert.equal(historical.actual_end_date, null);
    assert.equal((await find('2025-12-29')).actual_end_date, null);
    await page.getByText('正在读取预测', { exact: true }).waitFor({ state: 'hidden' });
    assert(overviewReads >= 3);

    await dayButton('2026-01-05').click();
    const beforeChoice = writes.length;
    await button('月经结束了').click();
    await page.getByText('请选择要结束的经期', { exact: true }).waitFor();
    await button('2025年12月29日开始的经期').waitFor();
    await button('2026年1月3日开始的经期').waitFor();
    assert.equal(writes.length, beforeChoice);
    assert.equal((await signalWrite('PATCH', '2026年1月4日开始的经期')).status(), 200);
    write('PATCH', '/periods/' + current.id, { actual_end_date: '2026-01-05' });
    assert.equal((await find('2026-01-04')).estimated_end_date, current.estimated_end_date);
    assert.equal((await find('2025-12-29')).actual_end_date, null);

    await dayButton('2026-01-03').click();
    await button('调整经期范围').click();
    await dayButton('2026-01-01').click();
    assert.match(await draft.innerText(), /未记录/);
    await signalWrite('PATCH', '保存范围');
    write('PATCH', '/periods/' + historical.id, { start_date: '2026-01-01' });

    await dayButton('2026-01-05').click();
    await button('调整经期范围').click();
    const beforeDraft = writes.length;
    assert.equal(await startSummary.getAttribute('aria-pressed'), 'true');
    await dayButton('2026-01-06').click();
    assert.equal(await endSummary.getAttribute('aria-pressed'), 'true');
    await page.getByText('结束日期不能早于开始日期。', { exact: true }).waitFor();
    assert(await button('保存范围').isDisabled());
    await startSummary.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement?.closest('td')?.dataset.day === '2026-01-06');
    assert.equal(await startSummary.getAttribute('aria-pressed'), 'true');
    await dayButton('2026-01-03').click();
    assert.equal(await endSummary.locator('time').getAttribute('datetime'), '2026-01-05');
    assert.equal(await endSummary.getAttribute('aria-pressed'), 'false');
    assert.equal(writes.length, beforeDraft);
    assert.equal((await signalWrite('PATCH', '保存范围')).status(), 200);
    write('PATCH', '/periods/' + current.id, { start_date: '2026-01-03' });
    assert.equal(writes.length, beforeDraft + 1);
    assert.equal((await find('2026-01-03')).actual_end_date, '2026-01-05');

    await button('调整经期范围').click();
    const beforeClear = writes.length;
    await more.focus();
    await page.keyboard.press('Enter');
    await menu.waitFor();
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '更多经期操作');
    await chooseMore('清除结束日期');
    assert.match(await draft.innerText(), /未记录/);
    assert.equal(writes.length, beforeClear);
    assert.equal((await find('2026-01-03')).actual_end_date, '2026-01-05');
    await chooseMore('撤销清除结束日期');
    assert.equal(await endSummary.locator('time').getAttribute('datetime'), '2026-01-05');
    await chooseMore('清除结束日期');
    assert.equal((await signalWrite('PATCH', '保存范围')).status(), 200);
    write('PATCH', '/periods/' + current.id, { actual_end_date: null });
    assert.equal((await find('2026-01-03')).actual_end_date, null);

    await dayButton('2026-01-02').click();
    await page.getByText('症状 头痛', { exact: true }).waitFor();
    await button('调整经期范围').click();
    await previous();
    await dayButton('2025-12-31').click();
    await next();
    await dayButton('2026-01-01').click();
    assert.match(await draft.innerText(), /2025年12月31日/);
    assert.equal((await signalWrite('PATCH', '保存范围')).status(), 409);
    write('PATCH', '/periods/' + old.id, { start_date: '2025-12-31', actual_end_date: '2026-01-01' });
    await page.getByText(/调整后的范围会排除已有每日记录/).waitFor();
    await edit.waitFor();
    const retained = await (await page.request.get(api + '/periods/' + old.id + '/days')).json();
    assert.equal(retained[0].date, '2026-01-02');
    await endSummary.click();
    assert.equal(await endSummary.getAttribute('aria-pressed'), 'true');
    await dayButton('2026-01-02').click();
    assert.equal(await startSummary.locator('time').getAttribute('datetime'), '2025-12-31');
    assert.equal(await endSummary.getAttribute('aria-pressed'), 'false');
    assert.equal((await signalWrite('PATCH', '保存范围')).status(), 200);
    write('PATCH', '/periods/' + old.id, { start_date: '2025-12-31', actual_end_date: '2026-01-02' });

    await openBackfill();
    await previous();
    await dayButton('2025-12-30').click();
    await next();
    await dayButton('2026-01-01').click();
    assert.equal(await page.locator('td.menstrual-draft-end[data-day="2026-01-01"]').count(), 1);
    assert.equal((await signalWrite('POST', '保存范围')).status(), 201);
    write('POST', '/periods', { start_date: '2025-12-30', actual_end_date: '2026-01-01' });

    await dayButton('2026-01-06').click();
    await openBackfill();
    await page.waitForFunction(() => document.activeElement?.closest('td')?.dataset.day === '2026-01-06');
    await page.keyboard.press('Enter');
    await page.getByText('请在月历上选择结束日期。', { exact: true }).waitFor();
    assert.match(await draft.innerText(), /未记录/);
    await page.keyboard.press('Enter');
    assert.equal((await signalWrite('POST', '保存范围')).status(), 201);
    write('POST', '/periods', { start_date: '2026-01-06', actual_end_date: '2026-01-06' });

    await dayButton('2026-01-07').click();
    await openBackfill();
    await dayButton('2026-01-06').click();
    await dayButton('2026-01-07').click();
    assert.equal((await signalWrite('POST', '保存范围')).status(), 409);
    await page.getByText('这个开始日期已有经期记录。', { exact: true }).waitFor();
    const beforeCancel = writes.length;
    await previous();
    await page.getByRole('heading', { name: '2025 年 12 月', exact: true }).waitFor();
    await button('取消调整').click();
    await page.getByRole('heading', { name: '2026 年 1 月', exact: true }).waitFor();
    assert.equal(writes.length, beforeCancel);
    assert.equal(await page.locator('td[data-day="2026-01-07"]').getAttribute('aria-selected'), 'true');

    await dayButton('2026-01-01').click();
    await button('调整范围，2025年12月31日开始').click();
    await chooseMore('删除经期');
    const dialog = page.getByRole('alertdialog');
    await dialog.getByText('2025年12月31日开始的经期及其每日记录都将被删除。', { exact: true }).waitFor();
    await dialog.getByRole('button', { name: '取消', exact: true }).click();
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '更多经期操作');
    assert.equal(writes.length, beforeCancel);
    await chooseMore('删除经期');
    assert.equal((await signalWrite('DELETE', '确认删除')).status(), 204);
    write('DELETE', '/periods/' + old.id, null);
    assert.equal((await page.request.get(api + '/periods/' + old.id + '/days')).status(), 404);
    assert.equal(await page.locator('td[data-day="2026-01-01"]').getAttribute('aria-selected'), 'true');
    await button('调整范围，2025年12月30日开始').waitFor();
    await button('调整范围，1月1日开始').waitFor();
    await dayButton('2026-01-02').click();
    assert.equal(await page.getByText('症状 头痛', { exact: true }).count(), 0);

    await dayButton('2026-01-06').click();
    await button('调整经期范围').click();
    const removed = await find('2026-01-06');
    assert.equal((await page.request.delete(api + '/periods/' + removed.id)).status(), 204);
    await chooseMore('清除结束日期');
    assert.equal((await signalWrite('PATCH', '保存范围')).status(), 404);
    await page.getByText(/这次经期已不存在/).waitFor();

    await dayButton('2026-01-08').click();
    nextFailure = 'network';
    await button('月经来了').click();
    await page.getByText(/未收到操作结果/).waitFor();
    assert.equal(await find('2026-01-08'), undefined);
    nextFailure = { status: 422, code: 'invalid_date_range' };
    assert.equal((await signalWrite('POST', '月经来了')).status(), 422);
    await page.getByText('日期范围无效，请重新选择。', { exact: true }).waitFor();

    const grid = await page.getByRole('grid').boundingBox();
    assert(grid && grid.x >= 0 && grid.x + grid.width <= 320);
    await page.goto(origin + '/penumbra/editorial');
    await button('打开经期日历').click();
    await heading.waitFor();
    assert.equal(new URL(page.url()).pathname, '/penumbra/editorial/app/menstrual');
    await dayButton('2026-01-08').click();
    nextFailure = { status: 401, code: 'fixture' };
    assert.equal((await signalWrite('POST', '月经来了')).status(), 401);
    await page.getByText(/登录状态不可用/).waitFor();
    assert.equal(await page.getByRole('grid').count(), 0);
    assert.equal(await page.getByText('下次经期预计').count(), 0);
    console.log('PR4-B isolated FastAPI writes, range conflicts, cancellation, cache refresh, auth, and 320px keyboard/navigation passed.');
  } finally {
    releaseOverview?.();
    await context.close();
  }
}

async function main() {
  const { chromium } = require(process.argv[2] || 'playwright');
  const origin = new URL(process.argv[4]);
  assert.equal(origin.hostname, '127.0.0.1', 'The destructive smoke test requires a disposable local fixture');
  const response = await fetch(origin.origin + '/test/menstrual-fixture', { headers: {Cookie: 'aion_session=synthetic-session'} });
  assert.deepEqual(await response.json(), { disposable: true }, 'A fresh disposable SQLite fixture is required');
  const browser = await chromium.launch({ executablePath: process.argv[3], headless: true });
  try { await exercise(browser, origin.origin); }
  finally { await browser.close(); }
}

if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
