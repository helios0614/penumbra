/* Real chat and clipboard with synthetic HTTP/WS and byte-split SSE. See CHAT_PR65_ORIGIN for the Vite fixture server. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require(process.argv[2] || 'playwright');
const { fixture } = require('./chat-pr6-5-config-smoke.cjs');
const vedicSample = 'ꉂ ᳐˶ᵒ ᵕ ˂˶ ᳐ฅ';
const emojiSample = '🥺 ✨ ❤️ 👩‍💻';
const samples = [
  "=͟͟͞͞ ( ˙꒳​˙ )‪꜆",
  "|ω･)و̑̑༉",
  vedicSample,
  "(๑´ڡ`๑)",
  "٩(๑❛ᴗ❛๑)۶",
  "ଘ(੭ˊᵕˋ)੭♡",
  "(▰˘◡˘▰)♫",
  "(๑•̀ㅂ•́)و✧",
  "(づ｡◕‿‿◕｡)づ",
  emojiSample,
  "普通中文 English 123, punctuation. 中文标点！"
];

const output = process.env.CHAT_UNICODE_OUTPUT || path.join(os.tmpdir(), 'penumbra-chat-unicode');
const original = samples.join('\n\n');
const emojiStart = original.indexOf('\n\n' + emojiSample);
const edited = original + '\n\n编辑核对 123';
const isSupplement = resource => /\/penumbra-chat-[a-z-]+(?:-[\w-]{8})?\.woff2$/.test(new URL(resource).pathname);
const row = (id, role, content, createdAt) => ({
  id, conv_id: 'a', role, content, created_at: createdAt,
  thinking: null, drift: null, attachments: [], is_carryover: 0, mcp_tool_calls: [], cache_region: null,
});

async function checkVedicFont(page, context, messageId) {
  const session = await context.newCDPSession(page);
  try {
    await session.send('DOM.enable');
    await session.send('CSS.enable');
    const { root } = await session.send('DOM.getDocument');
    const { nodeIds } = await session.send('DOM.querySelectorAll', {
      nodeId: root.nodeId, selector: `[data-message-id="${messageId}"] .chat-markdown p`,
    });
    const fontsForSample = async index => (await session.send('CSS.getPlatformFontsForNode', {
      nodeId: nodeIds[index],
    })).fonts;
    const isVedicFont = font => ['GranthaSangamMN-Regular', 'TamilSangamMN'].includes(font.postScriptName);
    const vedicFonts = await fontsForSample(samples.indexOf(vedicSample));
    assert.equal(vedicFonts.find(isVedicFont)?.glyphCount, 4, JSON.stringify(vedicFonts));
    assert(!(await fontsForSample(samples.length - 1)).some(isVedicFont));
  } finally {
    await session.detach();
  }
}

async function run(browser, dark) {
  const fontRequests = new Set();
  const { page, context, state, errors } = await fixture(browser, 1280, async page => {
    page.on('request', request => {
      if (isSupplement(request.url())) fontRequests.add(request.url());
    });
    await page.route('**/api/conversations/*/executions/active', route => route.fulfill({ json: { execution: null } }));
    await page.route('**/api/conversations/*/executions/results**', route => route.fulfill({ json: { results: [], next_cursor: null } }));
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(dark => {
      document.addEventListener('DOMContentLoaded', () => document.documentElement.classList.toggle('dark', dark));
    }, dark);
  });
  const theme = dark ? 'dark' : 'light';
  try {
    const input = page.getByRole('textbox', { name: '消息正文', exact: true });
    const copyText = text => page.evaluate(text => navigator.clipboard.writeText(text), text);
    const font = locator => locator.evaluate(el => getComputedStyle(el).fontFamily);
    await input.fill(samples.slice(-2).join('\n'));
    await page.evaluate(() => document.fonts.ready);
    assert.equal(fontRequests.size, 0, 'ordinary Latin, Chinese and emoji must not request a supplement');
    await input.fill('');
    await input.focus();
    await page.keyboard.insertText(vedicSample);
    assert.equal(await input.inputValue(), vedicSample);
    await input.fill('');
    await copyText(original);
    await input.press('ControlOrMeta+v');
    await page.waitForFunction(text => document.querySelector('.chat-composer-input').value === text, original);
    await page.evaluate(() => document.fonts.ready);
    assert(fontRequests.size > 0, 'rare characters should request supplementary fonts');
    await input.evaluate(el => { el.scrollTop = 0; });
    const composerFont = await font(input);
    assert.equal(await font(page.locator('.chat-composer-measure').first()), composerFont);
    await page.locator('.chat-composer').screenshot({ path: `${output}/${theme}-composer.png` });

    await page.evaluate(() => {
      const fetch = window.fetch.bind(window);
      window.fetch = (input, init) => {
        if (init?.method !== 'POST' || !String(input).endsWith('/send')) return fetch(input, init);
        window.unicodeSend = JSON.parse(init.body);
        return Promise.resolve(new Response(new ReadableStream({
          start(controller) { window.unicodeStream = controller; },
        }), { headers: { 'content-type': 'text/event-stream' } }));
      };
    });
    await page.getByRole('button', { name: '发送消息', exact: true }).click();
    await page.waitForFunction(() => !!window.unicodeSend);
    const sent = await page.evaluate(() => window.unicodeSend);
    assert.equal(sent.content, original);
    const emit = events => page.evaluate(events => {
      const bytes = new TextEncoder().encode(events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(''));
      for (let i = 0; i < bytes.length; i += 2) window.unicodeStream.enqueue(bytes.slice(i, i + 2));
    }, events);
    const user = row('unicode-user', 'user', sent.content, 100);
    const assistant = row('unicode-reply', 'assistant', original, 101);
    const message = id => page.locator(`[data-message-id="${id}"]`);
    const paragraphs = parent => parent.locator('.chat-markdown p');
    const streamed = page.locator('[data-message-body]').filter({ has: page.locator('.chat-markdown p', { hasText: samples[1] }) });
    await emit([{ type: 'start', id: assistant.id },
      ...Array.from(original.slice(0, emojiStart)).map(content => ({ type: 'chunk', content })),
    ]);
    await streamed.waitFor();
    assert.deepEqual(await paragraphs(streamed).allTextContents(), samples.slice(0, samples.indexOf(emojiSample)));
    await paragraphs(streamed).nth(1).screenshot({ path: `${output}/${theme}-stream.png` });
    await emit(Array.from(original.slice(emojiStart)).map(content => ({ type: 'chunk', content })));
    assert.deepEqual(await paragraphs(streamed).allTextContents(), samples);

    const writes = [];
    await page.route('**/api/**', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname;
      const anchor = url.searchParams.get('anchor_id');
      if (path === '/api/conversations/a/messages/window' && anchor) {
        return route.fulfill({ json: { conversation_id: 'a', anchor_id: anchor, messages: state.messages.a, older_cursor: null, newer_cursor: null, has_older: false, has_newer: false, reaches_latest: true } });
      }
      if (path.startsWith('/api/conversations/a/send-results/')) {
        return route.fulfill({ json: { conv_id:'a', client_msg_id: sent.client_msg_id, user_message_id: user.id, assistant_message_id: assistant.id } });
      }
      if (path === '/api/messages/unicode-reply/public') return route.fulfill({ json: assistant });
      if (path === '/api/messages/unicode-reply' && request.method() === 'PUT') {
        const payload = request.postDataJSON();
        writes.push(payload);
        assistant.content = payload.content;
        return route.fulfill({ json: { ok: true } });
      }
      return route.fallback();
    });
    state.messages.a.push(user, assistant);
    await page.evaluate(() => window.unicodeStream.close());
    await message(user.id).waitFor();
    await page.reload();
    await message(assistant.id).waitFor();
    const assistantBubble = message(assistant.id);
    assert.deepEqual(await message(user.id).locator('[data-user-bubble]').allTextContents(), samples);
    assert.deepEqual(await paragraphs(assistantBubble).allTextContents(), samples);
    const userFont = await font(message(user.id).locator('[data-user-bubble]').first());
    const markdownFont = await font(paragraphs(assistantBubble).first());
    await paragraphs(assistantBubble).nth(1).screenshot({ path: `${output}/${theme}-history.png` });
    await paragraphs(assistantBubble).nth(samples.indexOf(vedicSample)).screenshot({ path: `${output}/${theme}-vedic.png` });
    if (process.platform === 'darwin') await checkVedicFont(page, context, assistant.id);
    await assistantBubble.getByRole('button', { name: '复制消息', exact: true }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), original);

    const open = () => assistantBubble.getByRole('button', { name: '编辑消息', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '编辑消息', exact: true });
    const editor = dialog.getByRole('textbox', { name: '编辑消息正文', exact: true });
    await open();
    assert.equal(await editor.inputValue(), original);
    const editorFont = await font(editor);
    await editor.screenshot({ path: `${output}/${theme}-editor.png` });
    await editor.press('ControlOrMeta+a');
    await copyText(edited);
    await editor.press('ControlOrMeta+v');
    assert.equal(await editor.inputValue(), edited);
    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.deepEqual(writes, [{ content: edited }]);
    await page.reload();
    await open();
    assert.equal(await editor.inputValue(), edited);
    assert.deepEqual(errors, []);
    const appFont = await font(page.locator('body'));
    assert.match(composerFont, /Chat Combining Marks/);
    assert.match(composerFont, /Penumbra Chat Phonetics/);
    assert.deepEqual([userFont, markdownFont, editorFont], Array(3).fill(composerFont));
    assert(!appFont.includes('Chat Combining Marks'));
    console.log(theme, 'input, clipboard, UTF-8 SSE, saved history, refresh and edit passed');
  } finally {
    await context.close();
  }
}

async function checkProductionCache(browser, origin) {
  const cssFiles = fs.readdirSync(path.resolve(__dirname, '../../dist/assets')).filter(name => name.endsWith('.css'));
  const styles = cssFiles.filter(name => name.startsWith('index-') ||
    fs.readFileSync(path.resolve(__dirname, '../../dist/assets', name), 'utf8').includes('Penumbra Chat Phonetics'));
  assert(styles.some(name => !name.startsWith('index-')), 'build must contain the on-demand chat typography');
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const session = await context.newCDPSession(page);
    await session.send('Network.enable');
    const requests = [];
    const cached = new Set();
    const responseStatuses = new Map();
    session.on('Network.requestWillBeSent', ({ requestId, request }) => {
      if (isSupplement(request.url)) requests.push(requestId);
    });
    session.on('Network.requestServedFromCache', ({ requestId }) => cached.add(requestId));
    session.on('Network.responseReceived', ({ requestId, response }) => {
      if (response.fromDiskCache) cached.add(requestId);
    });
    // Chromium exposes a cached 304 as a 200 response to page scripts.
    session.on('Network.responseReceivedExtraInfo', ({ requestId, statusCode }) => {
      responseStatuses.set(requestId, statusCode);
    });
    const fixtureUrl = new URL('/penumbra/fonts/cormorant-garamond/OFL.txt', origin);
    const startDocument = async visit => {
      fixtureUrl.search = visit;
      await page.goto(fixtureUrl.href);
      await page.setContent('<!doctype html><html lang="zh-CN"><body><div class="chat-markdown"></div></body></html>');
      for (const name of styles) await page.addStyleTag({ url: new URL('/penumbra/assets/' + name, origin).href });
    };
    const probe = page.locator('.chat-markdown');
    const load = async text => {
      const box = await probe.evaluate(async (node, text) => {
        // Exercise downloaded faces on a Mac with the two local fixes installed.
        const fallback = getComputedStyle(node).getPropertyValue('--chat-unicode-fallback');
        node.textContent = text;
        Object.assign(node.style, {
          fontFamily: `"Geist Variable", ${fallback}`,
          display: 'inline-block',
          whiteSpace: 'pre-wrap',
          fontSize: '14px',
          lineHeight: '22.4px',
        });
        node.getBoundingClientRect();
        await document.fonts.ready;
        const { width, height } = node.getBoundingClientRect();
        return { width, height, text: node.textContent };
      }, text);
      const resources = (await page.evaluate(() => performance.getEntriesByType('resource').map(entry => ({
        url: entry.name, transfer: entry.transferSize, body: entry.encodedBodySize,
      })))).filter(entry => isSupplement(entry.url));
      return { box, resources };
    };
    await startDocument('cold');
    const control = samples.slice(-2).join('\n');
    assert.deepEqual((await load(control)).resources, []);
    const cold = await load(original);
    assert.equal(cold.box.text, original);
    assert.equal(cold.resources.length, 9);
    for (const entry of cold.resources) {
      const url = new URL(entry.url);
      assert.equal(url.origin, fixtureUrl.origin);
      assert.match(url.pathname, /^\/penumbra\/assets\/penumbra-chat-[a-z-]+-[\w-]{8}\.woff2$/);
      assert(entry.transfer > entry.body && entry.body > 0, JSON.stringify(entry));
    }
    const coldRequestCount = requests.length;
    await startDocument('warm');
    const warm = await load(original);
    assert.deepEqual(warm.box, cold.box);
    assert.equal(warm.resources.length, cold.resources.length);
    const warmRequests = requests.slice(coldRequestCount);
    assert.equal(warmRequests.length, cold.resources.length);
    for (const id of warmRequests) {
      assert(cached.has(id) || responseStatuses.get(id) === 304, `font downloaded again: ${id}`);
    }
    await probe.screenshot({ path: `${output}/production-fonts.png` });
    console.log('production: 9 fingerprinted fonts loaded on demand and reused across documents with identical layout');
  } finally {
    await context.close();
  }
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    ...(process.argv[3] ? { executablePath: process.argv[3] } : {}),
  });
  try {
    console.log('Chromium', browser.version());
    for (const dark of [false, true]) await run(browser, dark);
    if (process.env.CHAT_UNICODE_PRODUCTION_ORIGIN) {
      await checkProductionCache(browser, process.env.CHAT_UNICODE_PRODUCTION_ORIGIN);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
