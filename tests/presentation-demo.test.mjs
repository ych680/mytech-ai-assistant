import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Script, createContext } from "node:vm";
import { frontend as appFor, targets } from "./helpers/frontend.mjs";
import { startServer } from "../server.mjs";

const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const { products } = await readJson("../catalogue/mytech_products_v2_1_test.json");
const graph = await readJson("../build/workflow.json");
const past = await readJson("./fixtures/honest_nomatch_2026_11_28.json");
const p05 = await readJson("./fixtures/p05_live_clarifications_2026_11_12.json");
const findButton = (app, label) => [...app.prompts, ...app.all()].find(e => e.tagName === "button" && e.textContent === label);
const envelope = output => ({ choices: [{ message: { content: JSON.stringify(output) }, finish_reason: "stop" }] });
const response = output => ({ ok: true, status: 200, json: async () => envelope(output) });
const reqText = call => call.payload.message ?? call.payload.messages[0].content;
const label = "¥6,000 · Study & Office";
const followup = "My maximum budget is RMB 6000, mainly for study and office work.";
const validationText = "The response could not be validated. No recommendation was shown.";
const printer = "I need a printer under RMB 1000 for home use.";
const starters = [
  ["Gaming Setup ×2", "I need a laptop under ¥6,000 for gaming and a mouse under ¥300 for gaming.", ["LAP-005", "MOU-002"]],
  ["Study Laptop", "I need a laptop under ¥7,000 for study and office work.", ["LAP-001"]],
  ["Clarification", "I need a laptop.", []],
  ["Unsupported Category", printer, []]
];
const examples = [
  ["ANC Headphones", "I need headphones under ¥1,200 for music, commuting, and noise cancellation.", ["AUD-005"]],
  ["Gaming Smartphone", "I need a smartphone under ¥3,000 for gaming.", ["PHO-005"]],
  ["Honest No-Match", past.message, []]
];
function recommendation(ids) {
  return { answer: "Catalogue recommendation.", recommendations: ids.map(id => {
    const p = products.find(record => record.id === id);
    return { category: p.category, recommended_product: p.product, price: p.price_rmb, source: p.source,
      reason: "Matches your budget and usage." };
  }), next_step: "Would you like another option?", clarification_needed: false };
}

for (const kind of targets) {
  test(kind + " exposes four primary buttons and three distinct examples with genuine submissions", async () => {
    for (const [name, message, ids] of [...starters, ...examples]) {
      const app = await appFor(kind);
      assert.deepEqual(app.prompts.map(b => b.textContent), starters.map(s => s[0]));
      const more = app.all().find(e => e.tagName === "details");
      assert.ok(!more.open);
      more.open = true;
      const actions = more.children.find(e => e.className === "demo-actions");
      assert.deepEqual(actions.children.map(b => b.textContent), examples.map(s => s[0]));
      const output = name === "Clarification" ? p05[0].response : name === "Honest No-Match" ? past.corrected_offline.raw
        : name === "Unsupported Category" ? { ...recommendation([]), answer: "Printer is an unsupported category." } : recommendation(ids);
      app.setReply(output);
      await app.click(findButton(app, name));
      assert.equal(app.calls.length, 1, name);
      assert.equal(reqText(app.calls[0]), message);
      assert.equal(app.cards(), ids.length);
      assert.equal(app.state().modelHistory.length, 2);
      if (name === "Unsupported Category") {
        assert.ok(app.text().includes(output.answer));
        assert.equal(findButton(app, label), undefined);
      }
    }
  });

  for (const [name, clarification, initialHistory] of [
    ["accepted", p05[0].response, 2], ["local fallback", p05[2].response, 0]
  ]) {
    test(kind + " " + name + " offers exactly one same-chat study reply", async () => {
      const app = await appFor(kind);
      app.setReply(clarification);
      await app.click(findButton(app, "Clarification"));
      const btn = findButton(app, label);
      assert.ok(btn && !btn.hidden && !btn.disabled);
      assert.equal(app.state().modelHistory.length, initialHistory);
      app.input("my draft");
      await app.click(btn);
      assert.equal(app.calls.length, 1);
      app.input("");
      let release;
      app.respondWith(() => new Promise(resolve => { release = resolve; }));
      await app.click(btn);
      await app.click(btn);
      assert.equal(findButton(app, label), undefined);
      assert.equal(app.calls.length, 2);
      assert.equal(app.calls[1].payload.chatId, app.calls[0].payload.chatId);
      assert.equal(reqText(app.calls[1]), followup);
      release(response(recommendation(["LAP-001"])));
      await app.flush();
      assert.equal(app.cards(), 1);
      assert.equal(app.state().modelHistory.length, initialHistory + 2);
      const r = app.state().sessionContext.requirementsByCategory.Laptop;
      assert.equal(r.budget, 6000);
      assert.equal(r.usage, "study and office work");
      assert.equal(app.state().sessionContext.lastRecommendationsByCategory.Laptop.price, 5799);
    });
  }

  for (const [reason, message] of [
    ["known budget", "I need a laptop under RMB 6000."], ["known usage", "I need a laptop for study."],
    ["different category", "I need a tablet."], ["multiple targets", "I need a laptop and a mouse for gaming."],
    ["unsupported", printer], ["help", "What products do you support?"]
  ]) {
    test(kind + " excludes suggested reply for " + reason, async () => {
      const app = await appFor(kind);
      await app.submit(message, p05[2].response);
      assert.equal(findButton(app, label), undefined);
    });
  }

  test(kind + " rejects an incomplete clarification contract even when Laptop needs both fields", async () => {
    const app = await appFor(kind);
    const { clarification_needed, ...malformed } = p05[0].response;
    await app.submit("I need a laptop.", malformed);
    assert.equal(findButton(app, label), undefined);
    assert.equal(app.state().modelHistory.length, 0);
    assert.equal(app.cards(), 0);
    assert.ok(findButton(app, "Edit and try again"));
  });

  for (const event of ["restart", "category change", "resolved requirements", "pending turn"]) {
    test(kind + " discards stale reply after " + event, async () => {
      const app = await appFor(kind);
      await app.submit("I need a laptop.", p05[0].response);
      const stale = findButton(app, label);
      assert.ok(stale);
      let pending, release;
      if (event === "restart") app.restart();
      else if (event === "pending turn") {
        app.respondWith(() => new Promise(resolve => { release = resolve; }));
        pending = app.submit("I need a laptop.");
        await app.flush();
      } else app.guard(event === "category change" ? "I need a mouse for gaming." : followup);
      const count = app.calls.length;
      await app.click(stale);
      assert.equal(app.calls.length, count);
      assert.equal(findButton(app, label), undefined);
      if (pending) {
        app.restart();
        release(response(p05[2].response));
        await pending;
        assert.equal(findButton(app, label), undefined);
      }
    });
  }
}

for (const [mode, status, code, text] of [
  ["validation", 502, "MODEL_OUTPUT_VALIDATION_FAILED", validationText],
  ["upstream", 502, "TEST_UPSTREAM_ERROR", "The AI service request failed."],
  ["server timeout", 504, "TEST_REQUEST_TIMEOUT", "The local server timed out"],
  ["browser timeout", 0, null, "The browser timed out"],
  ["network", 0, null, "Cannot reach the AI service."],
  ["unknown code", 502, "<b>private-diagnostic</b>", "The local service could not complete"],
  ["redirected", 502, "MODEL_OUTPUT_VALIDATION_FAILED", "The local service could not complete"],
  ["wrong status", 503, "MODEL_OUTPUT_VALIDATION_FAILED", "The local service could not complete"]
]) {
  test("local error UX: " + mode, async () => {
    const app = await appFor("local");
    await app.submit(starters[1][1], recommendation(["LAP-001"]));
    const before = app.state();
    const msg = "Can you recommend a cheaper laptop?";
    let release;
    app.respondWith(async () => {
      if (mode === "network") throw new Error("private-diagnostic");
      if (mode === "browser timeout") return new Promise(resolve => { release = resolve; });
      return { ok: false, status, redirected: mode === "redirected", json: async () => ({ error: code, message: "<img>private-diagnostic", stack: "private-diagnostic" }) };
    });
    const pending = app.submit(msg);
    if (mode === "browser timeout") {
      await app.flush(); app.expire();
      release(response(recommendation([])));
    }
    await pending;
    assert.ok(app.text().includes(text), app.text());
    assert.doesNotMatch(app.text(), /private-diagnostic/);
    assert.equal(findButton(app, label), undefined);
    assert.equal(app.cards(), 1);
    assert.deepEqual(app.state().modelHistory, before.modelHistory);
    assert.deepEqual(app.state().sessionContext.lastRecommendationsByCategory, before.sessionContext.lastRecommendationsByCategory);
    await app.click(findButton(app, "Edit and try again"));
    assert.equal(app.elements.get("messageInput").value, msg);
    assert.equal(app.calls.length, 2);
  });
}
test("AIEP ignores Local status codes and arbitrary proxy diagnostics", async () => {
  const app = await appFor("aiep");
  app.respondWith(async () => ({ ok: false, status: 502, json: async () => ({ error: "MODEL_OUTPUT_VALIDATION_FAILED", detail: "private-diagnostic" }) }));
  await app.submit(past.message);
  assert.match(app.text(), /AI service is busy/);
  assert.doesNotMatch(app.text(), /private-diagnostic|response could not be validated/);
  assert.equal(app.state().modelHistory.length, 0);
});

function validateFixture(raw, request = past.active_request) {
  const node = graph.nodes.find(n => n.nodeId === "fakNM8mmlYmewx67");
  const script = new Script(node.inputs.find(f => f.key === "code").value + "\nmain(input)");
  const input = { raw_json: JSON.stringify(raw), active_requests: [request], previous_recommendations: [],
    follow_up_intent: "none", retrieved_evidence: past.retrieved_ids.map(id => products.find(p => p.id === id)) };
  return JSON.parse(JSON.stringify(script.runInContext(createContext({input}, { codeGeneration: {strings:false, wasm:false} }), { timeout: 1000 })));
}

test("original and single-field corrected November 28 replies traverse validator, local HTTP, and UI", async t => {
  const { original, corrected_offline: corrected } = past;
  assert.deepEqual(corrected.raw, { ...original.raw, clarification_needed: false });
  let upstream;
  const { server } = await startServer({ MYTECH_TEST_PORT: "0", MYTECH_TEST_FASTGPT_BINDING: "app-key",
    MYTECH_TEST_FASTGPT_API_URL: "https://offline.invalid", MYTECH_TEST_FASTGPT_API_KEY: "offline-fixture" }, {
    fetchImpl: async () => new Response(JSON.stringify(envelope(upstream)))
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  for (const fixture of [original, corrected]) {
    const v = validateFixture(fixture.raw);
    if (fixture === original) {
      for (const [k, value] of Object.entries(original.school_validation)) assert.deepEqual(v[k], value, k);
    } else {
      assert.equal(v.validation_ok, true);
      assert.equal(v.completion_status, corrected.completion_status);
      assert.equal(v.answer, corrected.answer);
    }
    const normalized = JSON.parse(v.normalized_json);
    const failureNode = graph.nodes.find(n => n.nodeId === "zh9L8VeY9vKm3WnU");
    upstream = v.validation_ok ? normalized : JSON.parse(failureNode.inputs.find(f => f.key === "text").value);
    assert.deepEqual(upstream, normalized);
    assert.deepEqual(v.recommendations_to_store, []);
    assert.deepEqual(Object.keys(upstream).sort(), ["answer", "clarification_needed", "next_step", "recommendations"]);
    const app = await appFor("local");
    let status, body;
    app.respondWith(async call => {
      const res = await fetch("http://127.0.0.1:" + server.address().port + call.url, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(call.payload)
      });
      status = res.status; body = await res.json();
      return { ok: res.ok, status, json: async () => body };
    });
    await app.submit(past.message);
    assert.equal(status, fixture.http_status);
    if (fixture === original) assert.deepEqual(body, original.body);
    assert.ok(app.text().includes(fixture === original ? validationText : corrected.answer));
    assert.doesNotMatch(app.text(), /Try increasing your budget/);
    assert.equal(app.cards(), 0);
    assert.equal(app.state().modelHistory.length, fixture === original ? 0 : 2);
  }
});

test("full-catalogue eligibility and the contradictory next-step limitation remain reproducible", () => {
  assert.equal(products.length, past.catalogue.count);
  // Only the two affordable Headphones need a usage decision; both lack any ANC tag.
  const affordable = products.filter(p => p.category === "Headphones" && p.price_rmb <= past.active_request.budget);
  assert.deepEqual(affordable.map(p => p.id).sort(), ["AUD-001", "AUD-004"]);
  assert.deepEqual(affordable.filter(p => p.main_usage.some(tag => /noise cancellation/i.test(tag))).map(p => p.id), past.catalogue.eligible_ids);
  assert.equal(validateFixture(past.corrected_offline.raw, {...past.active_request, budget: 1200}).validation_ok, false);
  const ctrl = past.contradictory_next_step_control;
  const v = validateFixture({...past.corrected_offline.raw, next_step: ctrl.next_step});
  assert.equal(v.completion_status, ctrl.completion_status);
  assert.equal(JSON.parse(v.normalized_json).next_step, ctrl.canonical_next_step);
});

const usageCases = await readJson("./fixtures/v21_usage_repair.json");
for (const kind of targets) {
  test(kind + " respects independent caps, full usage phrases and follow-up corrections", async () => {
    for (const c of usageCases.cases) {
      const app = await appFor(kind), guard = app.guard(c.message);
      for (const req of c.requests) {
        assert.equal(guard.budgetsByCategory[req.category], req.budget, c.id);
        assert.equal(guard.usagesByCategory[req.category].toLowerCase(), req.main_usage.toLowerCase(), c.id);
      }
      assert.equal(app.validate({ ...recommendation(c.products), answer: c.answer }, guard).valid, c.valid, c.id);
    }
    for (const c of usageCases.context_corrections) {
      const app = await appFor(kind);
      await app.submit(c.initial_message, recommendation(c.initial_products));
      const guard = app.guard(c.message);
      assert.equal(guard.usagesByCategory.Headphones, c.usage, c.id);
      assert.equal(guard.budgetsByCategory.Headphones, c.budget, c.id);
      assert.equal(guard.usageClarificationNeeded, c.usage_clarification, c.id);
      assert.equal(app.validate(recommendation(c.products), guard).valid, c.valid, c.id);
    }
    for (const usage of usageCases.rejected_usages) {
      const app = await appFor(kind);
      assert.equal(app.guard("I need a laptop under RMB 6000 for " + usage).usageClarificationNeeded, true, usage);
    }
  });
  test(kind + " scopes the multi-card comparison button to the selected category and protects a draft", async () => {
    const app = await appFor(kind);
    await app.submit(starters[0][1], recommendation(starters[0][2]));
    const selector = app.all().find(e => e.tagName === "select"), action = findButton(app, "Cheaper");
    assert.equal(action.disabled, true);
    selector.value = "Mouse";
    selector.dispatch("change");
    app.input("draft");
    await app.click(action);
    assert.equal(app.calls.length, 1);
    app.input("");
    app.setReply(recommendation(["MOU-004"]));
    await app.click(action);
    assert.equal(reqText(app.calls[1]), "Can you recommend a cheaper mouse?");
    assert.equal(app.calls[0].payload.chatId, app.calls[1].payload.chatId);
    assert.equal(app.cards(), 3);
  });
}
