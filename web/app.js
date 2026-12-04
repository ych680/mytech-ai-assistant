"use strict";
let localTestReady = false;
let localDeadlineMs = null;
let catalogueByName = {};

function testNow() { return typeof performance !== "undefined" ? performance.now() : Date.now(); }
function emitTestTiming(phase, startedAt, status) {
  const detail = { phase, durationMs: Math.max(0, Math.round(testNow() - startedAt)), status };
  if (typeof window.dispatchEvent === "function" && typeof CustomEvent !== "undefined") {
    window.dispatchEvent(new CustomEvent("mytech:test-timing", { detail }));
  }
}
async function configureLocalTest() {
  const response = await fetch("/api/test/config", { cache: "no-store" });
  const config = await response.json();
  if (!response.ok || config.catalogueVersion !== TEST_CATALOGUE_CONTRACT.version || config.productCount !== TEST_CATALOGUE_CONTRACT.count
    || !Number.isInteger(config.requestTimeoutMs) || config.requestTimeoutMs < 5000 || config.requestTimeoutMs > 300000) {
    throw new Error("INVALID_TEST_SERVER_CONFIG");
  }
  localTestReady = config.configured === true;
  localDeadlineMs = config.requestTimeoutMs + 5000;
}


const CONFIG = Object.freeze({
  maximumHistoryMessages: 16,
  minimumThinkingTimeMs: 1000
});

const CATEGORY_MATCHERS = Object.freeze([
  { category: "Headphones", pattern: "\\b(?:headphones?|headsets?|earbuds?|earphones?)\\b" },
  { category: "Smartphone", pattern: "\\b(?:smartphones?|smart phones?|phones?|mobiles?)\\b" },
  { category: "Laptop", pattern: "\\b(?:laptops?|notebooks?|ultrabooks?)\\b" },
  { category: "Desktop", pattern: "\\b(?:desktops?|desktop computers?|gaming pcs?|personal computers?|pcs?|towers?)\\b" },
  { category: "Tablet", pattern: "\\b(?:tablets?|ipads?)\\b" },
  { category: "Monitor", pattern: "\\b(?:monitors?)\\b" },
  { category: "Smartwatch", pattern: "\\b(?:smartwatch(?:es)?|smart watches?)\\b" },
  { category: "Mouse", pattern: "\\b(?:mouse|mice)\\b" },
  { category: "Keyboard", pattern: "\\b(?:keyboards?)\\b" }
]);

const USAGE_MATCHERS = Object.freeze([
  { usage: "Gaming", pattern: "\\b(?:gaming|games?|competitive gaming|play games?)\\b" },
  { usage: "Study", pattern: "\\b(?:study|studying|school|student|classes|coursework|note[- ]?taking|reading)\\b" },
  { usage: "Office", pattern: "\\b(?:office|work|working|documents?|spreadsheets?|meetings?|business)\\b" },
  { usage: "Creative", pattern: "\\b(?:creative|design|drawing|illustration|video editing|photo editing|content creation)\\b" },
  { usage: "Photography", pattern: "\\b(?:photography|taking photos?|camera quality|photos?|social media)\\b" },
  { usage: "Media", pattern: "\\b(?:media|movies?|videos?|streaming|entertainment)\\b" },
  { usage: "Music", pattern: "\\b(?:music|listening|audio|songs?|podcasts?)\\b" },
  { usage: "Calls", pattern: "\\b(?:calls?|calling|video calls?|voice chat)\\b" },
  { usage: "Travel", pattern: "\\b(?:travel|travelling|traveling|commute|commuting|portable|on the go)\\b" },
  { usage: "Fitness", pattern: "\\b(?:fitness|exercise|workout|health tracking|daily health)\\b" },
  { usage: "Development", pattern: "\\b(?:development|programming|coding|software development)\\b" },
  { usage: "Productivity", pattern: "\\b(?:productivity|multitasking|heavy multitasking)\\b" },
  { usage: "Typing", pattern: "\\b(?:typing|long typing sessions?)\\b" },
  { usage: "Noise cancellation", pattern: "\\b(?:noise cancellation|noise cancelling|noise-cancelling|anc)\\b" },
  { usage: "Daily", pattern: "\\b(?:daily|everyday|general|basic|normal use|casual use|home use)\\b" }
]);

const messagesElement = document.getElementById("messages");
const inputElement = document.getElementById("messageInput");
const sendButton = document.getElementById("sendButton");
const restartButton = document.getElementById("restartButton");
const statusElement = document.getElementById("sessionStatus");
const statusText = document.getElementById("statusText");
const promptButtons = Array.from(document.querySelectorAll(".prompt-button"));

let usagePolicy;
let datasetReady = false;
let modelConnectionReady = false; // True only after a validated response.
let isGenerating = false;
let requestVersion = 0;
let activeAbortController = null;
let modelHistory = [];
let fastGptChatId = "";
let activeRecovery = null;

const sessionContext = {
  activeCategories: [],
  requirementsByCategory: {},
  lastRecommendationsByCategory: {},
  targetCategories: [],
  pendingComparison: null
};

function formatPrice(value) {
  return `¥${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value)}`;
}

function delay(milliseconds) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

function createFastGptChatId() {
  const randomId = typeof window.crypto?.randomUUID === "function"
    ? window.crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
  return `mytech-${randomId}`;
}

function rotateFastGptChatId() {
  fastGptChatId = createFastGptChatId();
}

function scrollToNewest() {
  requestAnimationFrame(() => {
    messagesElement.scrollTop = messagesElement.scrollHeight;
  });
}

function setControlsDisabled(value) {
  inputElement.disabled = value;
  sendButton.disabled = value;
  promptButtons.forEach((button) => {
    button.disabled = value;
  });
  demoRefreshControls();
}

function setStatus(mode, text) {
  statusElement.classList.toggle("is-generating", mode === "generating");
  statusElement.classList.toggle("is-unavailable", mode === "unavailable");
  statusText.textContent = text;
}

function restoreConnectionStatus() {
  if (!datasetReady) setStatus("unavailable", "Reference Data Unavailable");
  else if (!localTestReady) setStatus("unavailable", "Configure the separate TEST server connection");
  else if (modelConnectionReady) setStatus("ready", "Online / FastGPT Ready");
  else setStatus("ready", "AIEP / Ready to Connect");
}

function createAssistantMessage() {
  const row = document.createElement("article");
  row.className = "message assistant";

  const avatar = document.createElement("div");
  avatar.className = "assistant-avatar";
  avatar.textContent = "MT";
  avatar.setAttribute("aria-hidden", "true");

  const stack = document.createElement("div");
  stack.className = "message-stack";

  const label = document.createElement("div");
  label.className = "assistant-label";
  label.textContent = IDENTITY.name;

  const bubble = document.createElement("div");
  bubble.className = "bubble";

  stack.append(label, bubble);
  row.append(avatar, stack);
  messagesElement.appendChild(row);
  return { row, bubble };
}

function addUserMessage(text) {
  const row = document.createElement("article");
  row.className = "message user";

  const stack = document.createElement("div");
  stack.className = "message-stack";

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = text;

  stack.appendChild(bubble);
  row.appendChild(stack);
  messagesElement.appendChild(row);
  scrollToNewest();
}

function addTextResponse(response) {
  const { bubble } = createAssistantMessage();
  const paragraphs = Array.isArray(response.paragraphs) ? response.paragraphs : [];

  paragraphs.forEach((text) => {
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    bubble.appendChild(paragraph);
  });

  scrollToNewest();
  return bubble;
}

function refreshRecoveryAvailability() {
  if (!activeRecovery) return;
  activeRecovery.button.disabled = isGenerating || !datasetReady || !localTestReady
    || inputElement.value.length > 0 || activeRecovery.requestVersion !== requestVersion;
}

function invalidateRecovery() {
  if (activeRecovery) activeRecovery.button.disabled = true;
  activeRecovery = null;
}

function createRecoveryAction(bubble, text, version) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "recovery-button";
  button.textContent = "Edit and try again";
  const recovery = { button, text, requestVersion: version };
  activeRecovery = recovery;
  button.addEventListener("click", () => {
    if (activeRecovery !== recovery || recovery.requestVersion !== requestVersion
      || isGenerating || !datasetReady || !localTestReady || inputElement.value.length > 0) return;
    inputElement.value = recovery.text;
    autoResizeInput();
    inputElement.focus({ preventScroll: true });
    refreshRecoveryAvailability();
  });
  bubble.appendChild(button);
  refreshRecoveryAvailability();
}

function addStructuredResponse(response) {
  const { bubble } = createAssistantMessage();

  const answer = document.createElement("p");
  answer.className = "recommendation-intro";
  answer.textContent = response.answer;
  bubble.appendChild(answer);

  if (response.recommendations.length) {
    const productList = document.createElement("div");
    productList.className = "product-list";

    response.recommendations.forEach((recommendation) => {
      const product = catalogueByName[recommendation.recommended_product];
      const card = document.createElement("section");
      card.className = "product-card";

      const topline = document.createElement("div");
      topline.className = "product-topline";

      const name = document.createElement("div");
      name.className = "product-name";
      name.textContent = product.product;

      const price = document.createElement("div");
      price.className = "product-price";
      price.textContent = formatPrice(product.price_rmb);
      topline.append(name, price);

      const meta = document.createElement("div");
      meta.className = "product-meta";
      meta.textContent = `${product.category} · ${product.tier} · Reference price`;

      const specs = document.createElement("p");
      specs.className = "product-specs";
      specs.textContent = product.key_features.join(" · ");

      const reason = document.createElement("p");
      reason.className = "product-reason";
      reason.textContent = recommendation.reason;

      const source = document.createElement("p");
      source.className = "product-source";
      source.textContent = `Source: ${product.source}`;

      card.append(topline, meta, specs, reason, source);
      productList.appendChild(card);
    });

    bubble.appendChild(productList);
  }

  if (response.next_step && response.next_step !== response.answer) {
    const nextStep = document.createElement("p");
    nextStep.className = "next-step";
    nextStep.textContent = response.next_step;
    bubble.appendChild(nextStep);
  }

  scrollToNewest();
}

function addThinkingMessage() {
  const { row, bubble } = createAssistantMessage();
  bubble.classList.add("thinking-bubble");

  const text = document.createElement("span");
  text.textContent = "Thinking...";

  const dots = document.createElement("span");
  dots.className = "thinking-dots";
  dots.setAttribute("aria-hidden", "true");
  dots.append(document.createElement("span"), document.createElement("span"), document.createElement("span"));

  bubble.append(text, dots);
  scrollToNewest();
  return row;
}

function setGenerating(value) {
  isGenerating = value;
  refreshRecoveryAvailability();
  setControlsDisabled(value || !datasetReady || !localTestReady);
  messagesElement.setAttribute("aria-busy", String(value));
  if (value) {
    setStatus("generating", "Generating...");
  } else {
    restoreConnectionStatus();
  }
}

function autoResizeInput() {
  inputElement.style.height = "auto";
  const nextHeight = Math.min(inputElement.scrollHeight, 132);
  inputElement.style.height = `${nextHeight}px`;
  inputElement.style.overflowY = inputElement.scrollHeight > 132 ? "auto" : "hidden";
}

function collectMatches(text, definitions) {
  const matches = [];
  definitions.forEach((definition) => {
    const regex = new RegExp(definition.pattern, "gi");
    for (const match of text.matchAll(regex)) {
      matches.push({
        value: definition.category || definition.usage,
        index: match.index,
        end: match.index + match[0].length
      });
    }
  });
  return matches.sort((first, second) => first.index - second.index);
}

function uniqueCategoryMatches(matches) {
  const seen = new Set();
  return matches.filter((match) => {
    if (seen.has(match.value)) return false;
    seen.add(match.value);
    return true;
  });
}

function parseAmount(rawAmount, suffix) {
  const digits = rawAmount.replace(/,/g, "");
  const amount = Number(digits + (suffix ? "e3" : ""));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

function collectBudgetMatches(text) {
  const regex = /(?:under|below|up to|less than|maximum|max|budget(?:\s+is|\s+of|\s+around)?|spend(?:\s+up to)?|around|about)\s*(?:¥|rmb|cny)?\s*([\d,]+(?:\.\d+)?)\s*(k)?\b|(?:¥|rmb|cny)\s*([\d,]+(?:\.\d+)?)\s*(k)?\b|([\d,]+(?:\.\d+)?)\s*(k)?\s*(?:rmb|cny|yuan)\b/gi;
  const matches = [];
  for (const match of text.matchAll(regex)) {
    const rawAmount = match[1] || match[3] || match[5];
    const suffix = match[2] || match[4] || match[6];
    const amount = parseAmount(rawAmount, suffix);
    if (amount) {
      matches.push({ amount, index: match.index, end: match.index + match[0].length });
    }
  }
  return matches;
}

function clearSessionContext() {
  sessionContext.activeCategories = [];
  sessionContext.requirementsByCategory = {};
  sessionContext.lastRecommendationsByCategory = {};
  sessionContext.targetCategories = [];
  sessionContext.pendingComparison = null;
}

function requirementFor(category) {
  if (!sessionContext.requirementsByCategory[category]) {
    sessionContext.requirementsByCategory[category] = {
      category,
      budget: null,
      usage: null
    };
  }
  return sessionContext.requirementsByCategory[category];
}

// Repair candidate only: retain complete usage wording, including unknown
// qualifiers. The shared policy decides whether that wording is supported.
let testUsageOwnershipAmbiguous = false;

function testUsageClause(text, start, end, category, budgetMatches) {
  const withoutBudgets = (left, right) => {
    let value = "", cursor = left;
    for (const budget of budgetMatches.filter(item => item.index >= left && item.end <= right)) {
      const prefix = text.slice(cursor, budget.index);
      const budgetLabel = /^my (?:maximum )?$/i.test(prefix)
        && /^budget\s+is\b/i.test(text.slice(budget.index, budget.end));
      value += (budgetLabel ? "" : prefix) + " ";
      cursor = budget.end;
    }
    return value + text.slice(cursor, right);
  };
  const clean = value => value.trim()
    .replace(/^(?:please\s+)?(?:(?:(?:can|could|would)\s+you\s+)?(?:recommend|suggest|show|give)(?:\s+me)?|(?:i\s+)?(?:need|want|would like|am looking for))(?:\s+|$)/i, "")
    .replace(/^(?:a|an|the)(?:\s+|$)/i, "")
    .replace(/^[\s,:;]+|[\s,.;!?]+$/g, "")
    .replace(/^(?:(?:main\s+)?usage\s*[:=]?\s*|(?:mainly\s+)?for\s+)/i, "").trim();
  const noun = text.slice(category.index, category.end);
  const embedded = collectMatches(noun, USAGE_MATCHERS).map(match => noun.slice(match.index, match.end)).join(" ");
  const before = [clean(withoutBudgets(start, category.index)), embedded].filter(Boolean).join(" ");
  const after = clean(withoutBudgets(category.end, end));
  return [before, after].filter(Boolean).join(" and ");
}

function assignDetailsToCategories(text, categoryMatches, budgetMatches) {
  testUsageOwnershipAmbiguous = false;
  const starts = [0];
  const connectors = [];
  for (let index = 1; index < categoryMatches.length; index += 1) {
    const previous = categoryMatches[index - 1], current = categoryMatches[index];
    const between = text.slice(previous.end, current.index);
    const boundaries = [...between.matchAll(/[,;]|\b(?:and|also|plus|or)\b/gi)];
    const boundary = boundaries.pop();
    if (!boundary) {
      starts.push(current.index);
      connectors.push("");
      testUsageOwnershipAmbiguous = true;
    } else {
      starts.push(previous.end + boundary.index + boundary[0].length);
      connectors.push(boundary[0].toLowerCase());
    }
  }
  const usages = categoryMatches.map((category, index) => {
    const end = index + 1 < starts.length
      ? starts[index + 1] - connectors[index].length : text.length;
    return testUsageClause(text, starts[index], end, category, budgetMatches);
  });
  const last = categoryMatches.length - 1;
  // The bounded coordinated form 'Laptop under X and Mouse under Y for Z'
  // shares Z only when no device has an explicit independent usage.
  const shared = last > 0 && usages[last] && usages.slice(0, last).every(value => !value)
    && connectors.every(value => ["and", "also", "plus", ","].includes(value))
    && /\bfor\b/i.test(text.slice(categoryMatches[last].end));
  if (connectors.includes("or")) testUsageOwnershipAmbiguous = true;
  categoryMatches.forEach((category, index) => {
    const requirement = requirementFor(category.value);
    const end = categoryMatches[index + 1]?.index ?? text.length;
    const budget = budgetMatches.find(item => item.index >= category.end && item.index < end);
    if (budget) requirement.budget = budget.amount;
    const usage = shared ? usages[last] : usages[index];
    if (usage) requirement.usage = usage;
  });
  if (categoryMatches.length === 1 && budgetMatches.length === 1) {
    requirementFor(categoryMatches[0].value).budget = budgetMatches[0].amount;
  }
}

function testUsageOwnershipIssue(text, mentioned, intent, reset, cancelled, usageMatches, budgetMatches) {
  if (reset || cancelled || intent || !sessionContext.activeCategories.length) {
    testUsageOwnershipAmbiguous = false;
    return false;
  }
  if (!mentioned.length) {
    testUsageOwnershipAmbiguous = false;
    // Recognize bounded instruction syntax, not new usage vocabulary. Keep
    // the whole replacement, including unsupported qualifiers and negation.
    const correction = /^(?:please\s+)?(?:use\s+(?:it|this|that|them|these|those)\s+for|i\s+(?:will|want\s+to|need\s+to|would\s+like\s+to)\s+use\s+(?:it|this|that|them|these|those)\s+for|(?:change|set|update)\s+(?:(?:the|my|its|their)\s+)?(?:main\s+)?usage\s+to)\b(?:\s+([\s\S]*))?$/i.exec(text.trim().replace(/[.!?]+$/, ""));
    const pending = sessionContext.activeCategories.filter(category => !requirementFor(category).usage);
    if (correction || usageMatches.length || (pending.length && !budgetMatches.length)) {
      const targets = !correction && pending.length === 1 ? pending : sessionContext.targetCategories;
      if (targets.length !== 1) testUsageOwnershipAmbiguous = true;
      else {
        const raw = correction
          ? (correction[1] || "").trim().replace(/\s+instead$/i, "").trim()
          : testUsageClause(text, 0, text.length, { index: 0, end: 0 }, budgetMatches);
        requirementFor(targets[0]).usage = raw;
      }
    }
  }
  const targets = sessionContext.targetCategories.length ? sessionContext.targetCategories : sessionContext.activeCategories;
  return testUsageOwnershipAmbiguous || targets.some(category =>
    !parseCatalogueUsage(requirementFor(category).usage, catalogueByName, usagePolicy, category).valid);
}

function updateSessionContext(text) {
  const categoryMatches = uniqueCategoryMatches(collectMatches(text, CATEGORY_MATCHERS));
  const usageMatches = collectMatches(text, USAGE_MATCHERS);
  const budgetMatches = collectBudgetMatches(text);
  const mentioned = categoryMatches.map((match) => match.value);
  const explicitReset = /^(?:(?:please\s+)?(?:start over|start again|restart|new conversation|new recommendation)\b|I'm not sure which device|I am not sure which device)/i.test(text.trim());
  const controlText = text.trim().toLowerCase().replace(/[.!?]+$/, "").replace(/\s+/g, " ");
  const cancellation = /^(?:never ?mind(?:[,;]?\s+(?:please )?cancel (?:that|the|this) comparison)?|(?:please )?cancel (?:(?:(?:that|the|this) )?(?:comparison|follow[- ]?up)|that|it)|(?:please )?stop (?:that|the|this) comparison)(?: please)?$/.test(controlText);
  // Bound the common control phrases, as in Phase1B.1: unrelated tasks and
  // negated clauses must not rewrite a pending comparison just by keyword.
  const categoryPattern = CATEGORY_MATCHERS.map((item) => item.pattern.replace(/^\\b|\\b$/g, "")).join("|");
  const comparisonPattern = new RegExp(
    "^(?:(?:please )?(?:(?:can|could|would) you (?:please )?)?(?:recommend|suggest|show|give)(?: me)? "
    + "|do you have |is there |are there |(?:can|could|may) i (?:get|have) )?"
    + "(?:a |an |any |anything |something )?"
    + "(cheaper|more affordable|less expensive|lower[- ]priced|more expensive|higher[- ]priced|alternative|another|different|other)"
    + "(?: (?:one|ones|option|options|product|products|(?:" + categoryPattern + ")"
    + "(?: (?:or|and) (?:" + categoryPattern + "))*(?: options?)?))?(?: please)?$"
  );
  const phrase = controlText.replace(/^(?:now|next)[,\s]+/, "").replace(/,\s*please$/, " please").match(comparisonPattern)?.[1];
  const comparison = cancellation || !phrase ? null
    : /^(?:cheaper|more affordable|less expensive|lower[- ]priced)$/.test(phrase) ? "cheaper"
    : /^(?:more expensive|higher[- ]priced)$/.test(phrase) ? "more_expensive" : "another";
  const hasDetails = budgetMatches.length > 0 || usageMatches.length > 0;
  const categoryOnly = mentioned.length === 1 && !hasDetails
    && new RegExp("^\\s*(?:the\\s+)?(?:" + CATEGORY_MATCHERS.find((item) => item.category === mentioned[0]).pattern.replace(/^\\b|\\b$/g, "") + ")(?: please)?[.!?]?\\s*$", "i").test(text);
  if (explicitReset) {
    clearSessionContext();
    modelHistory = [];
    rotateFastGptChatId();
  }
  if (cancellation) sessionContext.pendingComparison = null;
  // A complete new request supersedes a pending action; a category-only reply resumes it.
  if (mentioned.length && hasDetails && !comparison) sessionContext.pendingComparison = null;
  let intent = comparison || (categoryOnly ? sessionContext.pendingComparison : null);
  if (cancellation || explicitReset) intent = null;
  if (intent && mentioned.length === 0 && sessionContext.activeCategories.length > 1) {
    sessionContext.pendingComparison = intent;
    sessionContext.targetCategories = [];
  } else if (intent) {
    const targets = mentioned.length ? mentioned : [...sessionContext.activeCategories];
    sessionContext.targetCategories = targets;
    sessionContext.pendingComparison = targets.length === 1 ? null : intent;
  } else if (mentioned.length) {
    sessionContext.targetCategories = mentioned;
  }
  // Comparisons retain saved constraints. New details update their own category only.
  if (!cancellation) {
    sessionContext.activeCategories = [...new Set([...sessionContext.activeCategories, ...mentioned])];
    if (!intent || hasDetails) assignDetailsToCategories(text, categoryMatches, budgetMatches);
    if (!mentioned.length && !intent && !explicitReset && budgetMatches.length === 1) {
      const pending = sessionContext.activeCategories.filter(category => !requirementFor(category).budget);
      const targets = pending.length === 1 ? pending : sessionContext.targetCategories;
      if (targets.length === 1) requirementFor(targets[0]).budget = budgetMatches[0].amount;
    }
  }
  const usageIssue = testUsageOwnershipIssue(text, mentioned, intent, explicitReset, cancellation, usageMatches, budgetMatches);
  const budgetsByCategory = {};
  const usagesByCategory = {};
  sessionContext.activeCategories.forEach((category) => {
    const requirement = requirementFor(category);
    if (requirement.budget) budgetsByCategory[category] = requirement.budget;
    if (requirement.usage) usagesByCategory[category] = requirement.usage;
  });
  return {
    completionControl: completionControlMessage(text),
    demoUsageOwnershipAmbiguous: testUsageOwnershipAmbiguous,
    usageClarificationNeeded: usageIssue,
    startsNewFlow: explicitReset,
    activeCategories: [...sessionContext.activeCategories],
    targetCategories: [...sessionContext.targetCategories],
    ambiguousComparison: Boolean(intent && sessionContext.targetCategories.length !== 1),
    cancelled: cancellation,
    budgetsByCategory,
    usagesByCategory,
    previousRecommendationsByCategory: { ...sessionContext.lastRecommendationsByCategory },
    ambiguousBetter: /\bbetter\b/i.test(text) && !/\b(?:better\s+(?:screen|display|battery|camera|performance|value|comfort|sound|microphone|portability)|better\s+for)\b/i.test(text),
    comparison: intent
  };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function usageIsCompatible(product, requestedUsage) {
  return checkCatalogueUsage(product, requestedUsage, catalogueByName, usagePolicy).valid;
}

function validateStructuredOutput(output, guard) {
  if (Array.isArray(output?.recommendations) && output.recommendations.some(rec =>
    !guard.activeCategories.includes(rec?.category) || (guard.comparison && !guard.targetCategories.includes(rec?.category)))) {
    return { valid: false };
  }
  return validateLocalResponse(output, guard, catalogueByName, usagePolicy);
}

async function callModel(payload, signal) {
  if (!localTestReady) throw new Error("KEY_REQUIRED");
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/.test(payload.chatId)) throw new Error("INVALID_CHAT_ID");
  const response = await fetch("/api/test/mytech", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error("MODEL_HTTP_ERROR");
    error.status = response.status;
    if (!response.redirected && localHttpFailures.has(body?.error)) {
      error.localCode = body.error;
    }
    throw error; // Never surface upstream body/error messages or credentials.
  }
  if (body?.choices?.[0]?.finish_reason === "length") throw new Error("MODEL_OUTPUT_NOT_JSON");
  return body;
}

async function requestValidatedModel(message, guard, signal) {
  const { activeCategories, targetCategories, budgetsByCategory, usagesByCategory,
    cancelled, ambiguousComparison, ambiguousBetter, usageClarificationNeeded, comparison } = guard;
  const rawResult = await callModel({
    message, chatId: fastGptChatId,
    validationContext: { activeCategories, targetCategories, budgetsByCategory, usagesByCategory,
      cancelled, ambiguousComparison, ambiguousBetter, usageClarificationNeeded, comparison }
  }, signal);

  const output = parseFastGptResponse(rawResult);
  if ((guard.usageClarificationNeeded || demoHasMissingInformation(guard))
    && !demoMissingFieldClarification(output, guard)) {
    const error = new Error(guard.usageClarificationNeeded ? "USAGE_CLARIFICATION_REQUIRED" : "MODEL_OUTPUT_VALIDATION_FAILED");
    error.demoSafeClarification = demoSafeClarification(output, guard, message);
    throw error;
  }
  const checked = validateStructuredOutput(output, guard);
  if (!checked.valid) throw new Error("MODEL_OUTPUT_VALIDATION_FAILED");
  return checked.output;
}

function updateContextAfterResponse(response) {
  response.recommendations.forEach((recommendation) => {
    sessionContext.lastRecommendationsByCategory[recommendation.category] = {
      product: recommendation.recommended_product,
      price: recommendation.price
    };
  });
}

// Only the loopback TEST transport defines these status/code pairs.
const localHttpFailures = new Map([
  ["MODEL_OUTPUT_VALIDATION_FAILED", { status: 502, message: "The response could not be validated. No recommendation was shown." }],
  ["TEST_UPSTREAM_ERROR", { status: 502, message: "The AI service request failed. Please try again." }],
  ["TEST_REQUEST_TIMEOUT", { status: 504, message: "The local server timed out waiting for the AI service. Please try again." }]
]);

function localErrorMessage(error) {
  const failure = localHttpFailures.get(error.localCode);
  if (failure && failure.status === error.status) return failure.message;
  if (error.status >= 500) return "The local service could not complete this request. Please try again.";
  if (error.message === "MODEL_TIMEOUT") return "The browser timed out waiting for a response. Please try again.";
  return null;
}

function safeErrorResponse(error) {
  const localMessage = localErrorMessage(error);
  if (localMessage) return { paragraphs: [localMessage] };
  const status = error.status;
  let message;
  if (status === 401) message = "Please reload the page and sign in again.";
  else if (status === 402) message = "This month's budget is used up. Ask your teacher.";
  else if (status === 403) message = "This chatbot is paused right now.";
  else if (status === 429) message = "Too many messages at once. Wait a few seconds and try again.";
  else if (error.message === "KEY_REQUIRED") message = "Enter your own FastGPT application key to continue.";
  else if (error.message === "USAGE_CLARIFICATION_REQUIRED") message = "Please clarify which intended usage belongs to each product; no recommendation was accepted.";
  else if (["MODEL_OUTPUT_VALIDATION_FAILED", "MODEL_OUTPUT_NOT_JSON", "EMPTY_MODEL_OUTPUT"].includes(error.message)) {
    return { paragraphs: ["I couldn't safely validate the model response, so I did not show any product recommendation.", "Please try the request again or restate the category, maximum budget, and main usage."] };
  } else message = "Cannot reach the AI service. Check your internet connection.";
  return { paragraphs: [message] };
}

async function sendMessage() {
  const text = inputElement.value.trim().slice(0, 8000);
  if (!text || isGenerating || !datasetReady || !localTestReady) return;

  invalidateRecovery();
  demoInvalidateFollowup();
  addUserMessage(text);
  inputElement.value = "";
  autoResizeInput();

  const guard = updateSessionContext(text);
  const currentRequest = ++requestVersion;
  activeAbortController = new AbortController();
  const turnController = activeAbortController;
  let timedOut = false;
  const startedAt = testNow();
  let timingStatus = "rejected";
  const timeout = window.setTimeout(() => { timedOut = true; turnController.abort(); }, localDeadlineMs);
  setGenerating(true);
  const thinkingMessage = addThinkingMessage();
  const thinkingDelay = delay(CONFIG.minimumThinkingTimeMs);

  try {
    const response = await requestValidatedModel(text, guard, turnController.signal);
    if (timedOut) throw new Error("MODEL_TIMEOUT");
    await thinkingDelay;
    if (currentRequest !== requestVersion) return;

    thinkingMessage.remove();
    addStructuredResponse(displayOutput(response));
    updateContextAfterResponse(response);
    demoResponseOutcome = { kind: "accepted_model", modelAccepted: true };
    demoShowFollowup(response, guard, currentRequest);
    if (response.clarification_needed) offerStudyReply(guard, text, currentRequest);
    timingStatus = "validated";
    modelConnectionReady = true;
    modelHistory.push(
      { role: "user", content: text },
      { role: "assistant", content: JSON.stringify(response) }
    );
    if (modelHistory.length > CONFIG.maximumHistoryMessages) {
      modelHistory = modelHistory.slice(-CONFIG.maximumHistoryMessages);
    }
  } catch (error) {
    await thinkingDelay;
    if (currentRequest !== requestVersion) return;
    if (timedOut) error = new Error("MODEL_TIMEOUT");
    thinkingMessage.remove();
    const fallback = !timedOut && error.demoSafeClarification;
    const bubble = fallback
      ? demoRenderClarification(fallback)
      : addTextResponse(safeErrorResponse(error));
    demoResponseOutcome = fallback
      ? { kind: "deterministic_clarification", modelAccepted: false, category: fallback.category,
        missingFields: [...fallback.missingFields], output: fallback.output }
      : { kind: "rejected", modelAccepted: false };
    if (fallback) timingStatus = "clarification_fallback";
    if (fallback) offerStudyReply(guard, text, currentRequest);
    else createRecoveryAction(bubble, text, currentRequest);
  } finally {
    window.clearTimeout(timeout);
    emitTestTiming("turn", startedAt, timedOut ? "timeout" : currentRequest !== requestVersion ? "cancelled" : timingStatus);
    if (currentRequest === requestVersion) {
      activeAbortController = null;
      setGenerating(false);
      inputElement.focus({ preventScroll: true });
    }
  }
}

function resetConversation() {
  invalidateRecovery();
  demoResponseOutcome = null;
  demoInvalidateFollowup();
  testUsageOwnershipAmbiguous = false;
  requestVersion += 1;
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }

  modelHistory = [];
  rotateFastGptChatId();
  clearSessionContext();
  setGenerating(false);
  messagesElement.replaceChildren();
  inputElement.value = "";
  autoResizeInput();

  addTextResponse({
    paragraphs: [
      "Hi! I'm MyTech. I can help you choose laptops, desktops, smartphones, tablets, headphones, monitors, smartwatches, mice, and keyboards. Tell me what you need, your budget in RMB, and your main usage."
    ]
  });

  demoResetExamples();
  if (datasetReady) inputElement.focus({ preventScroll: true });
}

async function loadApplicationData() {
  const [dataset, compatibility] = await Promise.all(["/catalogue.json", "/policy/compatibility.json"].map(async path => {
    const response = await fetch(path, { cache: "no-store" });
    if (!response.ok) throw new Error("REFERENCE_DATA_UNAVAILABLE");
    return response.json();
  }));
  validateProductDataset(dataset);
  usagePolicy = compatibility;
  catalogueByName = Object.fromEntries(dataset.products.map(product => [product.product, product]));
  datasetReady = true;
}

async function initialize() {
  setControlsDisabled(true);
  resetConversation();
  setStatus("ready", "Loading reference data...");
  try {
    await loadApplicationData();
    await configureLocalTest();
    setControlsDisabled(!localTestReady);
    restoreConnectionStatus();
  } catch {
    datasetReady = false;
    setControlsDisabled(true);
    restoreConnectionStatus();
    addTextResponse({ paragraphs: ["MyTech could not load its approved reference data and has disabled recommendations."] });
  }
}
