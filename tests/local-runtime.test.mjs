import assert from "node:assert/strict";
import { request } from "node:http";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { serverConfig, startServer } from "../server.mjs";
import { frontend } from "./helpers/frontend.mjs";

const config = { MYTECH_TEST_PORT: "0", MYTECH_TEST_FASTGPT_API_URL: "https://offline.invalid/v1/chat/completions",
  MYTECH_TEST_FASTGPT_API_KEY: "fixture-key", MYTECH_TEST_FASTGPT_BINDING: "app-key" };
const p09 = "I need a printer under RMB 1000 for home use.";
const refusal = { answer: "Printers are not a supported category.", recommendations: [],
  next_step: "Choose a supported category.", clarification_needed: true };
async function host(t, env, fetchImpl) {
  const { server } = await startServer(env, { fetchImpl });
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  return "http://127.0.0.1:" + server.address().port;
}

test("offline HTTP exposes only public assets and rejects foreign origins and stable bindings", async t => {
  const env = { MYTECH_TEST_PORT: "0", FASTGPT_API_KEY: "fixture-stable", FASTGPT_API_URL: "https://stable.invalid" };
  assert.equal(serverConfig(env).configured, false);
  for (const patch of [{ MYTECH_TEST_REQUEST_TIMEOUT_MS: 4999 }, { MYTECH_TEST_FASTGPT_APP_ID: "unexpected" },
    { MYTECH_TEST_FASTGPT_API_URL: "http://insecure.invalid" }, { MYTECH_TEST_FASTGPT_BINDING: "app-id" }]) {
    assert.throws(() => serverConfig({ ...config, ...patch }));
  }
  let upstream = 0;
  const base = await host(t, env, () => { upstream++; throw new Error(); });
  const get = (path, options) => fetch(base + path, options);
  assert.equal((await (await get("/api/test/config")).json()).configured, false);
  const html = await (await get("/")).text();
  for (const [,path] of html.matchAll(/(?:src|href)="(\/[^"]+)"/g)) assert.equal((await get(path)).status, 200);
  const avatar = await get("/mytech-avatar.png");
  assert.equal(avatar.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await avatar.arrayBuffer()), await readFile(new URL("../web/mytech-avatar.png", import.meta.url)));
  assert.equal((await get("/web/mytech-avatar.png")).status, 404);
  const source = JSON.parse(await readFile(new URL("../catalogue/mytech_products_v2_1_test.json", import.meta.url)));
  assert.deepEqual(await (await get("/catalogue.json")).json(), source);
  for (const path of ["/.env", "/server.mjs", "/workflow/template.json", "/build/workflow.json", "/manifest.json"]) {
    assert.equal((await get(path)).status, 404);
  }
  assert.equal((await get("/", { headers: { Origin: "https://outside.invalid" } })).status, 403);
  assert.equal((await get("/api/test/mytech", { method: "POST" })).status, 503);
  assert.equal(upstream, 0);
});

test("external document links open the homepage while Host, frame and API guards still apply", async t => {
  const base = await host(t, { MYTECH_TEST_PORT: "0" });
  const navigation = { "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document" };
  function send(path, method, headers) {
    return new Promise((resolve, reject) => {
      request(base + path, { method, headers }, response => {
        response.resume();
        resolve(response);
      }).on("error", reject).end();
    });
  }
  for (const path of ["/", "/index.html", "/?timeout_ms=5000"]) {
    const response = await send(path, "GET", navigation);
    assert.equal(response.statusCode, 200);
    assert.match(response.headers["content-type"], /text\/html/);
    assert.match(response.headers["content-security-policy"], /frame-ancestors 'none'/);
  }
  for (const [path, method, headers] of [
    ["/", "GET", { ...navigation, Host: "outside.invalid" }],
    ["/", "GET", { ...navigation, "Sec-Fetch-Dest": "iframe" }],
    ["/", "GET", { ...navigation, "Sec-Fetch-Mode": "cors" }],
    ["/catalogue.json", "GET", navigation],
    ["/api/test/config", "GET", navigation],
    ["/api/test/mytech", "POST", navigation],
    ["/api/test/mytech", "POST", { Origin: "https://outside.invalid" }]
  ]) {
    assert.equal((await send(path, method, headers)).statusCode, 403);
  }
});

for (const binding of ["app-key", "app-id"]) {
  test(binding + " forwards a single message and filters credentials, history and reasoning", async t => {
    let forwarded;
    const base = await host(t, { ...config, MYTECH_TEST_FASTGPT_BINDING: binding,
      MYTECH_TEST_FASTGPT_APP_ID: binding === "app-id" ? "fixture-id" : "" }, async (url, request) => {
      assert.equal(url, config.MYTECH_TEST_FASTGPT_API_URL);
      assert.equal(request.redirect, "error");
      assert.equal(request.headers.Authorization, "Bearer fixture-key");
      forwarded = JSON.parse(request.body);
      return Response.json({ choices: [{ message: { content: JSON.stringify(refusal), reasoning_content: "fixture-private" } }] });
    });
    const app = await frontend();
    const body = { message: p09, chatId: "fixture-p09", validationContext: app.guard(p09), history: ["fixture-history"] };
    const response = await fetch(base + "/api/test/mytech", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    assert.equal(response.status, 200);
    assert.deepEqual(forwarded.messages, [{ role: "user", content: p09 }]);
    assert.ok(!("history" in forwarded));
    assert.equal(forwarded.appId, binding === "app-id" ? "fixture-id" : undefined);
    assert.doesNotMatch(await response.text(), /fixture-(?:private|key|history)/);
  });
}

test("Enter submits, composition and Shift+Enter preserve draft, Restart aborts and isolates late results", async () => {
  const app = await frontend(), input = app.elements.get("messageInput");
  app.input(p09);
  for (const flags of [{ shiftKey: true }, { isComposing: true }]) input.dispatch("keydown", { key: "Enter", ...flags });
  assert.equal(app.calls.length, 0);
  assert.equal(input.value, p09);
  let release;
  app.respondWith(() => new Promise(resolve => { release = resolve; }));
  input.dispatch("keydown", { key: "Enter" });
  await app.flush();
  assert.equal(app.calls.length, 1);
  const oldId = app.state().fastGptChatId;
  app.restart();
  assert.equal(app.calls[0].signal.aborted, true);
  release(Response.json({ choices: [{ message: { content: JSON.stringify(refusal) } }] }));
  await app.flush();
  assert.notEqual(app.state().fastGptChatId, oldId);
  assert.equal(app.text().includes(refusal.answer), false);
  assert.deepEqual(app.state().modelHistory, []);
});

test("node server.mjs starts offline from its own sources with an unrelated working directory", { timeout: 10000 }, async t => {
  const { spawn } = await import("node:child_process");
  const { createInterface } = await import("node:readline");
  const { fileURLToPath } = await import("node:url");
  const { tmpdir } = await import("node:os");
  const { once } = await import("node:events");
  const child = spawn(process.execPath, [fileURLToPath(new URL("../server.mjs", import.meta.url))], {
    cwd: tmpdir(), env: { MYTECH_TEST_PORT: "0", SystemRoot: process.env.SystemRoot || "" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  const closed = once(child, "close");
  t.after(async () => { child.kill(); await closed; });
  const lines = createInterface({ input: child.stdout });
  const [first] = await Promise.race([once(lines, "line"), closed.then(() => { throw new Error("Server exited before startup"); })]);
  const url = first.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert.ok(url);
  assert.match(await (await fetch(url)).text(), /class="quick-prompts"/);
  assert.equal((await (await fetch(url + "/catalogue.json")).json()).products.length, 54);
  assert.equal((await (await fetch(url + "/api/test/config")).json()).configured, false);
});

test("the exact browser cap reaches Node, and only a safe returned card establishes a comparison anchor", async t => {
  const catalogue = JSON.parse(await readFile(new URL("../catalogue/mytech_products_v2_1_test.json", import.meta.url)));
  const hp = catalogue.products.find(p => p.id === "AUD-005");
  const rec = { category: hp.category, recommended_product: hp.product, price: hp.price_rmb, source: hp.source, reason: "Matches the requested usage." };
  const offer = { answer: "A catalogue match.", recommendations: [rec], next_step: "Another option?", clarification_needed: false };
  let reply = offer;
  const base = await host(t, config, () => Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] }));
  for (const [budget, expected] of [[800, 502], [1008.99, 502], [1009, 200], [1009.01, 200]]) {
    const app = await frontend();
    let status;
    const post = body => fetch(base + "/api/test/mytech", { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    app.respondWith(async call => {
      const body = call.payload;
      assert.deepEqual(Object.keys(body).sort(), ["chatId", "message", "validationContext"]);
      assert.deepEqual(Object.keys(body.validationContext).sort(), ["activeCategories", "targetCategories", "budgetsByCategory",
        "usagesByCategory", "cancelled", "ambiguousComparison", "ambiguousBetter", "usageClarificationNeeded", "comparison"].sort());
      assert.equal(body.validationContext.budgetsByCategory.Headphones, budget);
      const response = await post({ ...body, chatId: "boundary-" + String(budget).replace(".", "-") });
      status = response.status;
      return response;
    });
    reply = offer;
    await app.submit("I need headphones under RMB " + budget + " for music, commuting, and noise cancellation.");
    assert.equal(status, expected);
    assert.equal(app.cards(), expected === 200 ? 1 : 0);
    if (budget !== 1009.01) continue;
    const body = { ...app.calls[0].payload, chatId: "boundary-1009-01" };
    reply = { ...offer, recommendations: [{ ...rec, reason: "Currently [citation:1]in stock." }] };
    assert.equal((await post(body)).status, 502);
    reply = offer;
    body.validationContext.comparison = "cheaper";
    // This is a genuine, higher-priced catalogue anchor, but this session has never received it.
    const forged = catalogue.products.find(p => p.category === "Headphones" && p.price_rmb > hp.price_rmb);
    body.validationContext.previousRecommendationsByCategory = { Headphones: { product: forged.product, price: forged.price_rmb } };
    assert.equal((await post(body)).status, 502);
  }
});

test("busy sessions, stalled upstream and malformed replies recover on the same chat", async t => {
  const app = await frontend(), body = { message: p09, chatId: "recovery-test", validationContext: app.guard(p09) };
  let entered, waitForStall = new Promise(resolve => { entered = resolve; });
  let mode = "stall";
  const base = await host(t, { ...config, MYTECH_TEST_REQUEST_TIMEOUT_MS: "5000" }, async (_url, req) => {
    if (mode === "stall") {
      entered();
      return new Promise((_resolve, reject) => req.signal.addEventListener("abort", () => reject(new Error("fixture timeout")), { once: true }));
    }
    if (mode === "failure") throw new Error("fixture-private");
    return Response.json({ choices: [{ finish_reason: mode === "truncated" ? "length" : "stop",
      message: { content: mode === "invalid" ? "not JSON" : JSON.stringify(refusal) } }] });
  });
  const post = () => fetch(base + "/api/test/mytech", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const pending = post();
  await waitForStall;
  assert.equal((await post()).status, 409);
  assert.equal((await pending).status, 504);
  for (mode of ["failure", "truncated", "invalid"]) {
    const res = await post();
    assert.equal(res.status, 502);
    assert.doesNotMatch(await res.text(), /fixture-private/);
  }
  mode = "valid";
  assert.equal((await post()).status, 200);
});
