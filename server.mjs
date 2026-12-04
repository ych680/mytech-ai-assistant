// Loopback-only FastGPT host. Credentials come from explicitly supplied TEST bindings.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { performance } from "node:perf_hooks";
import { createPolicy } from "./recommendation.mjs";
import responsePolicy from "./policy/response.cjs";
import cataloguePolicy from "./policy/catalogue.cjs";

const ROOT = fileURLToPath(new URL("./", import.meta.url));
const publicFiles = {
  "/index.html": "web/index.html",
  "/app.js": "web/app.js",
  "/demo.js": "web/demo.js",
  "/mytech-avatar.png": "web/mytech-avatar.png",
  "/styles.css": "web/styles.css",
  "/catalogue.json": "catalogue/mytech_products_v2_1_test.json",
  "/policy/catalogue.cjs": "policy/catalogue.cjs",
  "/policy/usage.js": "policy/usage.js",
  "/policy/completion.js": "policy/completion.js",
  "/policy/local.js": "policy/local.js",
  "/policy/compatibility.json": "policy/compatibility.json",
  "/policy/response.cjs": "policy/response.cjs"
};
const contentTypes = { png: "image/png", html: "text/html", js: "text/javascript", cjs: "text/javascript", css: "text/css", json: "application/json" };
const MAX_BODY = 65536, MAX_UPSTREAM = 2 * 1024 * 1024;
const plain = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const fail = (code, status = 400) => Object.assign(new Error(code), { code, status });
function integer(value, fallback, min, max) {
  const number = value === undefined || value === "" ? fallback : Number(value);
  if (!Number.isInteger(number) || number < min || number > max) throw fail("INVALID_TEST_CONFIGURATION");
  return number;
}

export function serverConfig(env = {}) {
  const config = {
    port: integer(env.MYTECH_TEST_PORT, 8788, 0, 65535),
    requestTimeoutMs: integer(env.MYTECH_TEST_REQUEST_TIMEOUT_MS, 120000, 5000, 300000),
    maxTokens: integer(env.MYTECH_TEST_MAX_TOKENS, 4096, 256, 8192),
    apiUrl: env.MYTECH_TEST_FASTGPT_API_URL || "",
    apiKey: env.MYTECH_TEST_FASTGPT_API_KEY || "",
    appId: env.MYTECH_TEST_FASTGPT_APP_ID || "",
    binding: env.MYTECH_TEST_FASTGPT_BINDING || "",
    timings: env.MYTECH_TEST_TIMINGS === "1"
  };
  const anyBinding = config.apiUrl || config.apiKey || config.appId || config.binding;
  config.configured = Boolean(anyBinding);
  if (anyBinding) {
    if (!config.apiUrl || !config.apiKey || !["app-key", "app-id"].includes(config.binding)
      || (config.binding === "app-id" && !config.appId) || (config.binding === "app-key" && config.appId)) {
      throw fail("INCOMPLETE_TEST_BINDING");
    }
    let url;
    try { url = new URL(config.apiUrl); } catch { throw fail("INVALID_TEST_API_URL"); }
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash
      || /[\r\n]/.test(config.apiKey)) throw fail("INVALID_TEST_API_CONFIGURATION");
  }
  return Object.freeze(config);
}

async function readLimited(stream, limit) {
  const chunks = []; let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > limit) throw fail("RESPONSE_OR_REQUEST_TOO_LARGE", 413);
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function createLocalServer(config = serverConfig(), options = {}) {
  const assets = new Map(await Promise.all(Object.entries(publicFiles).map(async ([route, file]) =>
    [route, await readFile(resolve(ROOT, file))])));
  const catalogue = JSON.parse(assets.get("/catalogue.json"));
  cataloguePolicy.validateProductDataset(catalogue);
  const validateTurn = await createPolicy(catalogue, JSON.parse(assets.get("/policy/compatibility.json")));
  const fetchImpl = options.fetchImpl || fetch;
  const sessions = new Map();
  const sessionLimit = 200, ttl = 60 * 60 * 1000;
  const clock = options.now || Date.now;
  const reportTiming = detail => {
    // Fixed schema: never pass prompts, output, IDs, URLs or upstream errors.
    if (options.onTiming) { try { options.onTiming(Object.freeze(detail)); } catch {} }
  };
  function session(chatId) {
    for (const [key, value] of sessions) if (!value.busy && clock() - value.updated > ttl) sessions.delete(key);
    if (!sessions.has(chatId)) {
      if (sessions.size >= sessionLimit) throw fail("TEST_SESSION_CAPACITY", 503);
      sessions.set(chatId, { recommendations: [], updated: clock(), busy: false });
    }
    return sessions.get(chatId);
  }
  function requestContext(body) {
    if (!plain(body) || typeof body.message !== "string" || !body.message.trim() || body.message.length > 8000 || typeof body.chatId !== "string"
      || !/^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/.test(body.chatId)) throw fail("INVALID_TEST_REQUEST");
    const guard = body.validationContext;
    if (!plain(guard) || !Array.isArray(guard.activeCategories) || !Array.isArray(guard.targetCategories)
      || !plain(guard.budgetsByCategory) || !plain(guard.usagesByCategory)
      || ![null, "cheaper", "more_expensive", "another"].includes(guard.comparison)
      || ["cancelled", "ambiguousComparison", "ambiguousBetter"].some(key => typeof guard[key] !== "boolean")
      || guard.activeCategories.length > catalogue.supported_categories.length
      || guard.activeCategories.some(category => !catalogue.supported_categories.includes(category))
      || new Set(guard.activeCategories).size !== guard.activeCategories.length
      || guard.targetCategories.some(category => !guard.activeCategories.includes(category))) throw fail("INVALID_TEST_CONTEXT");
    if (guard.usageClarificationNeeded !== undefined && typeof guard.usageClarificationNeeded !== "boolean") throw fail("INVALID_TEST_CONTEXT");
    return guard;
  }
  const server = createServer(async (req, res) => {
    const started = performance.now();
    let upstreamMs = 0, validationMs = 0, status = "rejected", heldSession, timer, controller;
    const abort = () => controller?.abort();
    const disconnect = () => { if (!res.writableEnded) abort(); };
    req.on("aborted", abort); res.on("close", disconnect);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'");
    function json(code, value) {
      if (res.destroyed) return;
      res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(value));
    }
    try {
      if (!/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(req.headers.host || "")) throw fail("LOCAL_ORIGIN_REQUIRED", 403);
      const path = req.url;
      const route = path === "/" || /^\/\?(?:timeout_ms=\d+)?$/.test(path) ? "/index.html" : path;
      // External document links may open the homepage in a top-level browser tab.
      const homepageNavigation = req.method === "GET" && route === "/index.html"
        && req.headers["sec-fetch-mode"] === "navigate" && req.headers["sec-fetch-dest"] === "document";
      if (!homepageNavigation && ((req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)
        || req.headers["sec-fetch-site"] === "cross-site")) throw fail("LOCAL_ORIGIN_REQUIRED", 403);
      if (req.method === "GET" && assets.has(route)) {
        const type = contentTypes[route.split(".").pop()];
        res.writeHead(200, { "Content-Type": type === "image/png" ? type : type + "; charset=utf-8" });
        res.end(assets.get(route));
        return;
      }
      if (req.method === "GET" && path === "/api/test/config") {
        json(200, { catalogueVersion: catalogue.version, productCount: catalogue.products.length,
          requestTimeoutMs: config.requestTimeoutMs, configured: config.configured }); return;
      }
      if (req.method !== "POST" || path !== "/api/test/mytech") throw fail("NOT_FOUND", 404);
      if (!config.configured) throw fail("TEST_CONNECTION_NOT_CONFIGURED", 503);
      if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"] || "")) throw fail("JSON_REQUIRED", 415);
      let body;
      try { body = JSON.parse(await readLimited(req, MAX_BODY)); } catch (error) { throw error.code ? error : fail("INVALID_JSON"); }
      const guard = requestContext(body);
      heldSession = session(body.chatId);
      if (heldSession.busy) { heldSession = null; throw fail("CHAT_BUSY", 409); }
      heldSession.busy = true;
      controller = new AbortController();
      let timedOut = false;
      timer = setTimeout(() => { timedOut = true; controller.abort(); }, config.requestTimeoutMs);
      const upstreamStarted = performance.now();
      let apiResponse;
      try {
        const response = await fetchImpl(config.apiUrl, {
          method: "POST", redirect: "error", signal: controller.signal,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
          body: JSON.stringify({ chatId: body.chatId, stream: false, detail: false, max_tokens: config.maxTokens,
            ...(config.binding === "app-id" ? { appId: config.appId } : {}),
            messages: [{ role: "user", content: body.message }] })
        });
        if (!response.ok) throw fail("TEST_UPSTREAM_ERROR", 502);
        apiResponse = JSON.parse(await readLimited(response.body, MAX_UPSTREAM));
        if (apiResponse?.choices?.[0]?.finish_reason === "length") throw fail("TRUNCATED_MODEL_OUTPUT", 502);
      } catch (error) {
        throw timedOut ? fail("TEST_REQUEST_TIMEOUT", 504) : controller.signal.aborted ? fail("TEST_REQUEST_CANCELLED", 499)
          : fail(error.code === "TRUNCATED_MODEL_OUTPUT" ? error.code : "TEST_UPSTREAM_ERROR", 502);
      } finally { upstreamMs = performance.now() - upstreamStarted; }
      const validationStarted = performance.now();
      let output;
      try {
        const raw = responsePolicy.parseFastGptResponse(apiResponse);
        const checked = validateTurn(raw, guard, heldSession.recommendations, body.message);
        if (!checked.valid) throw fail("MODEL_OUTPUT_VALIDATION_FAILED", 502);
        output = checked.output;
      } catch { throw fail("MODEL_OUTPUT_VALIDATION_FAILED", 502); }
      finally { validationMs = performance.now() - validationStarted; }
      if (controller.signal.aborted || res.destroyed) throw fail("TEST_REQUEST_CANCELLED", 499);
      const replacements = output.recommendations;
      if (replacements.length) {
        heldSession.recommendations = [
          ...heldSession.recommendations.filter(old => !replacements.some(rec => rec.category === old.category)),
          ...replacements
        ];
      }
      heldSession.updated = clock();
      status = "validated";
      res.setHeader("Server-Timing", `upstream;dur=${upstreamMs.toFixed(1)}, validation;dur=${validationMs.toFixed(1)}, total;dur=${(performance.now() - started).toFixed(1)}`);
      json(200, { choices: [{ message: { role: "assistant", content: JSON.stringify(output) }, finish_reason: "stop" }] });
    } catch (error) {
      status = error.code === "TEST_REQUEST_TIMEOUT" ? "timeout" : controller?.signal.aborted ? "cancelled" : "rejected";
      json(error.status || 500, { error: error.status ? error.code : "TEST_SERVER_ERROR" });
    } finally {
      clearTimeout(timer);
      if (heldSession) heldSession.busy = false;
      req.off("aborted", abort); res.off("close", disconnect);
      if (req.method === "POST" && req.url === "/api/test/mytech") reportTiming({ status,
        upstreamMs: Math.round(upstreamMs), validationMs: Math.round(validationMs), totalMs: Math.round(performance.now() - started) });
    }
  });
  server.requestTimeout = config.requestTimeoutMs + 10000;
  server.headersTimeout = 10000;
  return server;
}

export async function startServer(env = process.env, options = {}) {
  const config = serverConfig(env);
  const server = await createLocalServer(config, { ...options,
    onTiming: options.onTiming ?? (config.timings ? detail => console.log(JSON.stringify(detail)) : undefined) });
  await new Promise((ready, reject) => {
    server.once("error", reject);
    server.listen(config.port, "127.0.0.1", () => {
      server.off("error", reject);
      ready();
    });
  });
  return { server, configured: config.configured };
}

// Select one project configuration as a unit so bindings cannot span two files.
async function startupEnvironment() {
  for (const name of [".env", ".env.v21.test"]) {
    let file;
    try {
      file = await readFile(resolve(ROOT, name), "utf8");
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    const settings = Object.fromEntries(Object.entries(parseEnv(file))
      .filter(([key]) => key.startsWith("MYTECH_TEST_")));
    if (Object.keys(settings).length) return { ...settings, ...process.env };
  }
  return process.env;
}

function isDirectExecution() {
  if (!process.argv[1]) return false;
  try {
    // argv can retain a directory alias (e.g. macOS /var); ESM resolves it.
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    // Imports from stdin/eval can have a non-file argv[1].
    return false;
  }
}

if (isDirectExecution()) {
  try {
    const { server, configured } = await startServer(process.argv[2] === "--project-config"
      ? await startupEnvironment() : process.env);
    console.log(`MyTech Local: http://127.0.0.1:${server.address().port}`);
    console.log(`TEST API binding: ${configured ? "configured" : "not configured (offline)"}. Stop with Ctrl+C.`);
  } catch (error) {
    // Fixed messages only: never print configuration, paths or upstream errors.
    if (error.code === "EADDRINUSE") {
      console.error("MYTECH_DEMO_PORT_IN_USE: MYTECH_TEST_PORT is already occupied. Stop the other server or select a free TEST port.");
    } else if (["ENOENT", "ENOTDIR"].includes(error.code)) {
      console.error("MYTECH_DEMO_ASSETS_INVALID: required current source files are unavailable.");
    } else {
      console.error("MYTECH_DEMO_START_FAILED: check TEST environment settings and current sources.");
    }
    process.exitCode = 1;
  }
}
