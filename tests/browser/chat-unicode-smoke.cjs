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
  const { page, context, state, errors } = await fixture(browser, 1280, async page => {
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
    await input.focus();
    await page.keyboard.insertText(vedicSample);
    assert.equal(await input.inputValue(), vedicSample);
    await input.fill('');
    await copyText(original);
    await input.press('ControlOrMeta+v');
    await page.waitForFunction(text => document.querySelector('.chat-composer-input').value === text, original);
    await page.evaluate(() => document.fonts.ready);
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
    assert.deepEqual([userFont, markdownFont, editorFont], Array(3).fill(composerFont));
    assert(!appFont.includes('Chat Combining Marks'));
    console.log(theme, 'input, clipboard, UTF-8 SSE, saved history, refresh and edit passed');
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
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
