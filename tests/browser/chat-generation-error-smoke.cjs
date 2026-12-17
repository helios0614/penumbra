/* Real ChatView with synthetic HTTP and WebSocket traffic only. */
const { chromium } = require(process.argv[2] || "playwright");
const assert = require("node:assert/strict");
const origin = process.env.CHAT_GENERATION_ERROR_ORIGIN || "http://127.0.0.1:45372";
const conversationId = "c";
const assistantId = "failed-assistant";
const failure = {
  id: "failed-generation",
  text: "[请求出错: provider_execution_failed]\n异常类型：ConnectError\n异常阶段：读取生成响应",
  diagnostic: { request_id: "req-synthetic-transport" },
};

function message(id, role, content, createdAt) {
  return { id, conv_id: conversationId, role, content, created_at: createdAt, thinking: null,
    drift: null, is_carryover: 0, attachments: [], mcp_tool_calls: [], cache_region: "slide" };
}

async function run(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const anchor = message("user", "user", "合成问题", 1);
    const assistant = { ...message(assistantId, "assistant", "", 2), generation_error: failure };
    const history = [anchor];
    const sockets = new Map();
    const notify = (type, data) => sockets.forEach(socket => socket.send(JSON.stringify({ type, data })));
    const invalidation = { id: assistantId, conv_id: conversationId };
    const requests = [];

    const open = async () => {
      const page = await context.newPage();
      page.setDefaultTimeout(7000);
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", { value: {
          writeText: async text => { window.__copiedError = text; },
        } });
      });
      await page.routeWebSocket(url => url.pathname === "/ws", socket => sockets.set(page, socket));
      await page.route("**/api/**", route => {
        const { pathname } = new URL(route.request().url());
        const method = route.request().method();
        const json = body => route.fulfill({ json: body });
        if (pathname === "/api/conversations") return json([{
          id: conversationId, title: "合成会话", model: "legacy", created_at: 1, updated_at: 2, message_count: history.length,
        }]);
        if (pathname === "/api/main/configuration") return json({
          connections: [{ id: "connection-a", name: "合成连接", base_url: "https://synthetic.invalid/v1",
            enabled: true, default_model: "literal-a", transport: "direct", gateway_id: null, credential_configured: true }],
          allowed_protocols: ["openai_chat_completions"], profiles: [], models: [], selection: null,
          connection_selection: { connection_id: "connection-a", protocol: "openai_chat_completions", model: "literal-a" },
          diagnostic: null,
        });
        if (pathname === "/api/chat/readiness") return json({ ready: true, model_key: "literal-a", reason_code: "ready", setup_action_required: false });
        if (pathname.endsWith("/executions/active")) return json({ execution: null });
        if (pathname.endsWith("/executions/results")) return json({ results: [], next_cursor: null });
        if (pathname === `/api/conversations/${conversationId}/messages/window`) {
          return json({ conversation_id: conversationId, anchor_id: null, messages: history,
            older_cursor: null, newer_cursor: null, has_older: false, has_newer: false, reaches_latest: true });
        }
        if (pathname === `/api/messages/${assistantId}/public`) return json(assistant);
        if (method === "DELETE" && pathname === `/api/messages/${assistantId}/generation-error/${failure.id}`) {
          requests.push(pathname);
          assistant.generation_error = null;
          notify("msg_generation_error_changed", invalidation);
          return json({ ok: true });
        }
        return route.fulfill({ status: 404, json: {} });
      });
      await page.goto(`${origin}/tests/browser/chat-pr3.html`);
      await page.locator('[data-message-id="user"]').waitFor();
      await new Promise((resolve, reject) => {
        if (sockets.has(page)) return resolve();
        const onOpen = setInterval(() => {
          if (sockets.has(page)) { clearInterval(onOpen); clearTimeout(timeout); resolve(); }
        }, 20);
        const timeout = setTimeout(() => { clearInterval(onOpen); reject(new Error("Chat websocket did not connect")); }, 7000);
      });
      const row = page.locator(`[data-message-id="${assistantId}"]`);
      return { page, row, card: row.getByRole("region", { name: "生成错误" }) };
    };

    const first = await open();
    const second = await open();
    history.push(assistant);
    notify("msg_created", { ...invalidation, role: "assistant", content: failure.text });

    for (const { card, row } of [first, second]) {
      await card.getByText("ConnectError", { exact: false }).waitFor();
      assert.equal(await row.locator("[data-message-body]").textContent(), "");
      assert.equal(await row.locator("[data-message-empty]").count(), 0);
      assert.equal(await card.getByRole("button", { name: "重新生成回复" }).isVisible(), true);
      assert.equal(await card.getByRole("button", { name: "错误详情" }).getAttribute("aria-expanded"), "false");
      assert.equal(await card.getByText("req-synthetic-transport").isVisible(), false);
    }
    await first.page.reload();
    await first.card.getByText("异常阶段：读取生成响应", { exact: false }).waitFor();
    await first.card.getByRole("button", { name: "复制错误信息" }).click();
    await first.page.waitForFunction(() => window.__copiedError?.includes("req-synthetic-transport"));
    assert.equal((await first.page.evaluate(() => window.__copiedError)).startsWith(failure.text), true);

    await first.card.getByRole("button", { name: "错误详情" }).click();
    assert.equal(await first.card.getByRole("button", { name: "错误详情" }).getAttribute("aria-expanded"), "true");
    assert.equal(await first.card.getByText("req-synthetic-transport").first().isVisible(), true);
    assert.equal(await second.card.getByRole("button", { name: "错误详情" }).getAttribute("aria-expanded"), "false");
    assert.equal(await first.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await first.card.getByRole("button", { name: "错误详情" }).click();
    assert.equal(await first.card.getByRole("button", { name: "错误详情" }).getAttribute("aria-expanded"), "false");

    await first.card.getByRole("button", { name: "移除错误" }).click();
    await second.card.waitFor({ state: "hidden" });
    assert.deepEqual(requests, [`/api/messages/${assistantId}/generation-error/${failure.id}`]);
    await first.page.reload();
    await first.row.waitFor();
    for (const { row, card } of [first, second]) {
      await card.waitFor({ state: "hidden" });
      assert.equal(await row.locator('[data-avatar-kind="assistant"]').isVisible(), true);
      assert.equal(await row.locator("[data-message-empty]").count(), 0);
      await row.getByRole("button", { name: "重新生成回复" }).waitFor();
    }
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.argv[3], headless: true });
  try { await run(browser); }
  finally { await browser.close(); }
  console.log("Passed: error-only Chat WS delivery, HTTP refresh, copy, cross-window dismissal, and retained actions");
})().catch(error => { console.error(error); process.exitCode = 1; });
