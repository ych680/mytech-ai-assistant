import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";
import { frontend } from "./helpers/frontend.mjs";
import { startServer } from "../server.mjs";

const root = new URL("../", import.meta.url);
const read = path => JSON.parse(readFileSync(new URL(path, root), "utf8"));
const graph = read("build/workflow.json");
const past = read("tests/fixtures/honest_nomatch_2026_11_28.json");
const fixture = read("tests/fixtures/v21_deterministic_no_match.json");
const { products } = read("catalogue/mytech_products_v2_1_test.json");
const stateId = "tWP2LwPvzFadPPtk", validatorId = "fakNM8mmlYmewx67", router = "fzgLdGhMS3eMuqQt";
const leaf = "phaseDNoMatchReply", retrieval = "sxwN5Fd17Tc8leTf";
const node = id => graph.nodes.find(n => n.nodeId === id);
const field = (id, key) => node(id).inputs.find(f => f.key === key).value;
function compile(id) {
  const script = new Script(field(id, "code") + "\nmain(input)");
  return input => JSON.parse(JSON.stringify(script.runInNewContext({ input }, { timeout: 1000 })));
}
const normalize = compile(stateId), validate = compile(validatorId);
const audio = past.active_request;
const laptop = { category: "Laptop", budget: 100, main_usage: "gaming" };
const mouse = { category: "Mouse", budget: 10, main_usage: "gaming" };
function purchase(requests) {
  return "I need " + requests.map(r => r.category + " under RMB " + r.budget + " for " + r.main_usage).join(" and a ") + ".";
}
function turn(message = past.message, requests = [audio], overrides = {}) {
  const state = normalize({ user_question: message, product_requests_json: JSON.stringify(requests),
    scope_status: "supported", follow_up_intent: "none", clarification_needed_text: "false",
    missing_fields_json: "[]", stored_product_requests: [], stored_follow_up_intent: "",
    stored_missing_fields: [], ...overrides });
  function resolve([source, port]) {
    assert.equal(source, stateId);
    return state[node(source).outputs.find(o => o.id === port).key];
  }
  function route(id) {
    const index = field(id, "ifElseList").findIndex(b => b.list.every(c => String(resolve(c.variable)) === c.value));
    const handle = index < 0 ? "ELSE" : index === 0 ? "IF" : "ELSE IF " + index;
    return graph.edges.find(e => e.source === id && e.sourceHandle === id + "-source-" + handle).target;
  }
  let next = route("yrfKbYdd3I61H9JN");
  if (node(next).flowNodeType === "variableUpdate") {
    assert.equal(graph.edges.find(e => e.source === next).target, router);
    next = route(router);
  }
  assert.equal(state.proven_no_match, next === leaf);
  if (next !== leaf) assert.equal(state.no_match_json, "");
  return { next, output: next === leaf ? JSON.parse(resolve(field(leaf, "text"))) : null };
}
function checkModel(output, requests, evidence = [], previous = [], intent = "none") {
  return validate({ raw_json: JSON.stringify(output), active_requests: requests, retrieved_evidence: evidence,
    follow_up_intent: intent, previous_recommendations: previous });
}
for (const [formatted, budget, proven] of fixture.thresholds) {
  test("Headphones boundary " + formatted, () => {
    const request = { ...audio, budget };
    const result = turn(past.message.replace("¥800", formatted), [request]);
    assert.equal(result.next, proven ? leaf : retrieval);
    if (proven) {
      const checked = checkModel(result.output, [request]);
      assert.equal(checked.completion_status, "verified_catalogue_no_match");
      assert.equal(checked.validation_ok, true);
      assert.deepEqual(JSON.parse(checked.normalized_json), result.output);
    }
  });
}
test("both catalogues agree on all six Headphones prices and the cheapest full usage match", () => {
  const code = field(validatorId, "code");
  const embedded = JSON.parse(code.match(/const PRODUCT_CATALOG = (\{[^\n]+\});/)[1]);
  const compatibility = JSON.parse(code.match(/const USAGE_COMPATIBILITY = (\{[^\n]+\});/)[1]);
  const compatible = new Script(code + "\ncheckCatalogueUsage(product, usage, catalogue, compatibility).valid");
  for (const entries of [products, Object.values(embedded)]) {
    const headphones = entries.filter(p => p.category === "Headphones");
    assert.deepEqual(headphones.map(p => [p.id, p.price_rmb]), fixture.headphones);
    const eligible = headphones.filter(product => compatible.runInNewContext({
      product, usage: fixture.usage, catalogue: entries, compatibility
    })).sort((a,b) => a.price_rmb - b.price_rmb);
    assert.equal(eligible[0].product, "Sony WH-CH720N");
    assert.equal(eligible[0].price_rmb, 1009);
  }
});
test("independent hard caps, aliases and all nine supported categories", () => {
  for (const category of new Set(products.map(p => p.category))) {
    const request = { category, budget: 1, main_usage: products.find(p => p.category === category).main_usage[0] };
    assert.equal(turn(purchase([request]), [request]).next, leaf, category);
  }
  const alias = { ...audio, main_usage: "songs and commuting and ANC" };
  for (const requests of [[alias], [laptop, mouse]]) {
    const result = turn(purchase(requests), requests);
    assert.equal(result.next, leaf);
    for (const request of requests) assert.ok(result.output.answer.includes("No " + request.category + " product"));
    assert.deepEqual(result.output.recommendations, []);
    assert.equal(checkModel(result.output, requests).validation_ok, true);
  }
});
test("eligible and mixed turns reach retrieval even when eligible evidence is absent", () => {
  const eligible = { ...audio, budget: 1200 };
  for (const requests of [[eligible], [laptop, eligible]]) {
    assert.equal(turn(purchase(requests), requests).next, retrieval);
    for (const evidence of [[], [products[0]]]) {
      const result = checkModel(past.corrected_offline.raw, requests, evidence);
      assert.equal(result.validation_ok, false);
      assert.match(result.completion_status, /^retrieval_evidence_(empty|unverified)$/);
    }
  }
});
test("incomplete, ambiguous and contradictory state cannot select the reply", () => {
  for (const key of ["category", "budget", "main_usage"]) {
    const request = { ...audio }; delete request[key];
    assert.notEqual(turn(past.message, [request]).next, leaf);
  }
  for (const change of [{ category: "Printer" }, { budget: 700 }, { budget: 0 }, { budget: -1 },
    { budget: "800 or 900" }, { budget: "USD 800" }, { main_usage: "music" }]) {
    assert.notEqual(turn(past.message, [{ ...audio, ...change }]).next, leaf);
  }
  for (const budget of ["USD 800", "RMB 800 or 900", "¥800 or USD 90", "¥-800", "¥8,00", "¥800–1000"]) {
    assert.notEqual(turn(past.message.replace("¥800", budget)).next, leaf);
  }
  for (const usage of ["music or gaming", "music and quantum sensing", "music and"]) {
    const request = { ...audio, main_usage: usage };
    assert.notEqual(turn(purchase([request]), [request]).next, leaf);
  }
  for (const message of ["What can you do?", "Tell me a joke.", "A cheaper one.", "Cancel that comparison.",
    past.message.replace("under", "around"), past.message.replace("headphones", "headphones and a printer")]) {
    assert.notEqual(turn(message).next, leaf);
  }
  assert.notEqual(turn(purchase([audio, audio]), [audio, audio]).next, leaf);
  for (const overrides of [{ scope_status: "unknown" }, { scope_status: "help" }, { scope_status: "unrelated" },
    { scope_status: "unsupported" }, { follow_up_intent: "unknown" }, { follow_up_intent: "alternative" },
    { clarification_needed_text: "true" }, { clarification_needed_text: null }, { missing_fields_json: "{}" },
    { missing_fields_json: "invalid" }, { missing_fields_json: '["budget"]' }, { stored_missing_fields: ["follow_up_target"] },
    { stored_follow_up_intent: "cheaper" }, { product_requests_json: "invalid" }]) {
    assert.notEqual(turn(past.message, [audio], overrides).next, leaf);
  }
  const pending = { stored_product_requests: [laptop, mouse], stored_follow_up_intent: "cheaper",
    stored_missing_fields: ["follow_up_target"] };
  for (const message of ["A cheaper one.", "Laptop", "Cancel that comparison."]) {
    assert.notEqual(turn(message, [], pending).next, leaf);
  }
});
function recommendation(id) {
  const p = products.find(p => p.id === id);
  return { category: p.category, recommended_product: p.product, price: p.price_rmb,
    source: p.source, reason: "Fits the requested usage." };
}
test("model contract, facts, comparison anchors and deferral controls remain active", () => {
  const good = past.corrected_offline.raw, item = recommendation("AUD-005");
  const anchors = [recommendation("LAP-005"), recommendation("MOU-002")];
  for (const output of [past.original.raw, { ...good, unknown: 1 }, { ...good, clarification_needed: true },
    { ...good, clarification_needed: null }, { ...good, clarification_needed: "false" },
    { ...good, next_step: "Provide Headphones recommendations next." }, { ...good, answer: "All requirements received." },
    ...[item, recommendation("AUD-001")]
      .map(rec => ({ ...good, recommendations: [rec] }))]) {
    const checked = checkModel(output, [audio], [], anchors);
    assert.equal(checked.validation_ok, false);
    assert.deepEqual(checked.recommendations_to_store, anchors);
  }
  const affordable = [{ ...audio, budget: 1200 }];
  const matches = { ...good, answer: "Reference recommendation.", recommendations: [item] };
  assert.equal(checkModel(matches, affordable).validation_ok, true);
  for (const change of [{ recommended_product: "Invented" }, { price: 1008 }, { source: "Invented" },
    { category: "Mouse" }]) {
    assert.equal(checkModel({ ...matches, recommendations: [{ ...item, ...change }] }, affordable).validation_ok, false);
  }
  const malformed = checkModel(past.original.raw, [audio]);
  assert.equal(malformed.completion_status, "not_evaluated");
  assert.equal(malformed.validation_error, past.original.school_validation.validation_error);
  assert.equal(validate({ raw_json: "{bad", active_requests: [audio] }).validation_ok, false);
  const output = turn().output;
  assert.deepEqual(checkModel(output, [audio], [], anchors).recommendations_to_store, anchors);
  for (const previous of [[], anchors, [item, item], [{ ...item, price: 1 }]]) {
    const rejected = checkModel(output, [audio], [], previous, "cheaper");
    assert.equal(rejected.validation_ok, false);
    assert.match(rejected.validation_error, /historical recommendation/);
  }
});
test("a preserved same-category anchor remains usable on the ordinary comparison route", () => {
  const previous = [recommendation("AUD-005"), recommendation("MOU-002")];
  const checked = checkModel(turn().output, [audio], [], previous);
  assert.equal(checked.validation_ok, true);
  assert.equal(turn("A cheaper Headphones option please.", [audio], {
    follow_up_intent: "cheaper", stored_product_requests: [audio, mouse]
  }).next, retrieval);
  const comparison = checkModel({ ...past.corrected_offline.raw, answer: "No cheaper Headphones match." },
    [audio], [], checked.recommendations_to_store, "cheaper");
  assert.equal(comparison.validation_ok, true);
  assert.equal(comparison.completion_status, "verified_catalogue_no_match");
  assert.ok(comparison.answer.includes(previous[0].recommended_product));
  assert.deepEqual(comparison.recommendations_to_store, previous);
});
test("actual reply through Local HTTP and presentation client preserves historical anchors", async t => {
  const app = await frontend();
  const initial = { ...past.corrected_offline.raw, answer: "Gaming recommendations.",
    recommendations: [recommendation("LAP-005"), recommendation("MOU-002")] };
  await app.submit("I need a laptop under ¥6,000 for gaming and a mouse under ¥300 for gaming.", initial);
  const anchors = app.state().sessionContext.lastRecommendationsByCategory;
  assert.deepEqual(Object.keys(anchors).sort(), ["Laptop", "Mouse"]);
  const canonical = turn().output;
  const { server } = await startServer({ MYTECH_TEST_PORT: "0", MYTECH_TEST_FASTGPT_BINDING: "app-key",
    MYTECH_TEST_FASTGPT_API_URL: "https://offline.invalid", MYTECH_TEST_FASTGPT_API_KEY: "unused" },
    { fetchImpl: async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(canonical) } }] })) });
  t.after(() => new Promise(resolve => server.close(resolve)));
  let status;
  app.respondWith(async call => {
    const res = await fetch("http://127.0.0.1:" + server.address().port + call.url, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(call.payload)
    });
    status = res.status;
    return res;
  });
  await app.submit(past.message);
  assert.equal(status, 200);
  assert.ok(app.text().includes(past.corrected_offline.answer));
  assert.deepEqual(app.state().sessionContext.lastRecommendationsByCategory, anchors);
  assert.equal(app.cards(), 2); // Both belong to the first turn.
  assert.equal(app.evaluate("demoFollowup"), null);
  app.restart();
  assert.equal(app.cards(), 0);
  assert.deepEqual(app.state().modelHistory, []);
  assert.deepEqual(app.state().sessionContext.lastRecommendationsByCategory, {});
});

test("Local and FastGPT agree on partial completion and preserve their reviewed comparison wording", async () => {
  const { createPolicy } = await import("../recommendation.mjs");
  const validateTurn = await createPolicy(read("catalogue/mytech_products_v2_1_test.json"), read("policy/compatibility.json"));
  const gaming = { category: "Laptop", budget: 6000, main_usage: "gaming" };
  const lap = recommendation("LAP-005");
  const raw = { ...past.corrected_offline.raw, recommendations: [lap] };
  const partial = { ...raw, answer: "The Laptop matches. No Headphones match all requirements within RMB 800." };
  const message = "I need a laptop under RMB 6000 for gaming and headphones under RMB 800 for music and commuting, noise cancellation.";
  const app = await frontend(), guard = app.guard(message);
  const input = (value, requests, previous = [], intent = "none") => ({
    raw_json: JSON.stringify(value), active_requests: requests, previous_recommendations: previous,
    follow_up_intent: intent, retrieved_evidence: []
  });
  for (const [value, expected] of [[partial, true], [{ ...raw, answer: "The Laptop matches." }, false]]) {
    const valueIn = input(value, [gaming, audio]);
    assert.equal(validate(valueIn).validation_ok, expected);
    assert.equal(validateTurn(value, guard, [], message).valid, expected);
    assert.equal(app.validate(value, guard).valid, expected);
  }
  const answer = "No cheaper gaming laptop is available in the current MyTech reference data within your ¥6,000 budget.";
  const comparison = { ...past.corrected_offline.raw, answer };
  const anchors = [lap, recommendation("MOU-004")];
  const valueIn = input(comparison, [gaming], anchors, "cheaper");
  assert.equal(validate(valueIn).validation_ok, true);
  const ui = await frontend();
  await ui.submit("I need a laptop under RMB 6000 for gaming.", { ...raw, answer: "The Laptop matches." });
  const anchored = ui.guard("Can you recommend a cheaper laptop?");
  assert.equal(validateTurn(comparison, anchored, anchors, "Can you recommend a cheaper laptop?").valid, false);
  assert.equal(ui.validate(comparison, anchored).valid, false);
});
