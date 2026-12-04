"use strict";
const DEMO_PROMPTS = {
  "examples": [
    {
      "label": "ANC Headphones",
      "prompt": "I need headphones under ¥1,200 for music, commuting, and noise cancellation."
    },
    {
      "label": "Gaming Smartphone",
      "prompt": "I need a smartphone under ¥3,000 for gaming."
    },
    {
      "label": "Honest No-Match",
      "prompt": "I need headphones under ¥800 for music, commuting, and noise cancellation."
    }
  ],
  "actions": [
    {
      "label": "Cheaper",
      "phrase": "a cheaper"
    },
    {
      "label": "More Expensive",
      "phrase": "a more expensive"
    },
    {
      "label": "Another Option",
      "phrase": "another"
    }
  ]
};
// UI state is separate from FastGPT memory and the four-field public contract.
let demoFollowup = null;
let demoExampleButtons = [];
let studyReply = null;

function clearStudyReply() {
  if (!studyReply) return;
  studyReply.button.disabled = true;
  studyReply.button.remove();
  studyReply = null;
}

function canOfferStudyReply(guard, message) {
  const context = demoClarificationContext(guard, message);
  return context?.category === "Laptop" && context.missingFields.length === 2;
}

function refreshStudyReply() {
  if (!studyReply) return;
  const { button, guard, message, version, chatId } = studyReply;
  if (version !== requestVersion || chatId !== fastGptChatId || !canOfferStudyReply(guard, message)) {
    clearStudyReply();
    return;
  }
  button.hidden = isGenerating;
  button.disabled = isGenerating || !datasetReady || !localTestReady || inputElement.value.length > 0;
}

// Both call sites follow completed clarification validation or the existing local fallback.
function offerStudyReply(guard, message, version) {
  if (!canOfferStudyReply(guard, message)) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "recovery-button";
  button.textContent = "¥6,000 · Study & Office";
  button.addEventListener("click", () => {
    refreshStudyReply();
    if (studyReply?.button !== button || button.disabled) return;
    clearStudyReply();
    inputElement.value = "My maximum budget is RMB 6000, mainly for study and office work.";
    autoResizeInput();
    sendMessage();
  });
  studyReply = { button, guard, message, version, chatId: fastGptChatId };
  refreshStudyReply();
  messagesElement.appendChild(button);
  scrollToNewest();
}


function demoInvalidateFollowup() {
  clearStudyReply();
  if (!demoFollowup) return;
  demoFollowup.buttons.forEach(button => { button.disabled = true; });
  if (demoFollowup.select) demoFollowup.select.disabled = true;
  demoFollowup.root.remove();
  demoFollowup = null;
}

function demoContextMatches(entry) {
  const requirement = sessionContext.requirementsByCategory[entry.category];
  const anchor = sessionContext.lastRecommendationsByCategory[entry.category];
  const product = catalogueByName[entry.product];
  return requirement && anchor && product && product.category === entry.category
    && requirement.budget === entry.budget && requirement.usage === entry.usage
    && anchor.product === entry.product && anchor.price === entry.price
    && product.price_rmb === entry.price && entry.price <= entry.budget
    && Number.isFinite(entry.budget) && entry.budget > 0
    && usageIsCompatible(product, entry.usage);
}

function demoRefreshControls() {
  const unavailable = isGenerating || !datasetReady || !localTestReady;
  demoExampleButtons.forEach(button => { button.disabled = unavailable; });
  refreshStudyReply();
  const state = demoFollowup;
  if (!state) return;
  // Even retained DOM references cannot act on an earlier turn or chat.
  const valid = state.version === requestVersion && state.chatId === fastGptChatId
    && state.entries.every(demoContextMatches);
  if (!valid) { demoInvalidateFollowup(); return; }
  const blocked = unavailable || inputElement.value.length > 0;
  if (state.select) state.select.disabled = blocked;
  state.buttons.forEach(button => { button.disabled = blocked || !state.category; });
}

function demoShowFollowup(response, guard, version) {
  demoInvalidateFollowup();
  if (!response.recommendations.length || response.clarification_needed
    || guard.completionControl || guard.cancelled || guard.ambiguousComparison
    || guard.ambiguousBetter || guard.usageClarificationNeeded || version !== requestVersion) return;
  const entries = response.recommendations.map(item => Object.freeze({
    category: item.category, product: item.recommended_product, price: item.price,
    budget: guard.budgetsByCategory[item.category], usage: guard.usagesByCategory[item.category]
  }));
  if (!entries.every(demoContextMatches)) return;
  const root = document.createElement("section");
  root.className = "demo-followup";
  root.setAttribute("aria-label", "Recommendation follow-up");
  const state = { root, entries: Object.freeze(entries), version, chatId: fastGptChatId,
    category: entries.length === 1 ? entries[0].category : "", select: null, buttons: [] };
  demoFollowup = state;
  const context = document.createElement("p");
  context.setAttribute("aria-live", "polite");
  const describe = () => {
    const entry = entries.find(item => item.category === state.category);
    context.textContent = entry
      ? `${entry.category} · ${entry.product} · Maximum ${formatPrice(entry.budget)}`
      : "Choose a recommended category to compare. Your saved maximum budget and usage stay the same.";
  };
  if (entries.length > 1) {
    const label = document.createElement("label");
    label.className = "demo-category";
    label.textContent = "Category to compare";
    const select = document.createElement("select");
    select.setAttribute("aria-label", "Category to compare");
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Choose a category…";
    select.appendChild(placeholder);
    entries.forEach(entry => {
      const option = document.createElement("option");
      option.value = entry.category;
      option.textContent = entry.category;
      select.appendChild(option);
    });
    select.value = "";
    select.addEventListener("change", () => {
      if (demoFollowup !== state || select.disabled) return;
      state.category = entries.some(entry => entry.category === select.value) ? select.value : "";
      describe();
      demoRefreshControls();
    });
    state.select = select;
    label.appendChild(select);
    root.appendChild(label);
  }
  describe();
  root.appendChild(context);
  const actions = document.createElement("div");
  actions.className = "demo-actions";
  DEMO_PROMPTS.actions.forEach(action => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "recovery-button";
    button.textContent = action.label;
    button.addEventListener("click", () => {
      demoRefreshControls();
      if (demoFollowup !== state || button.disabled || !state.category) return;
      inputElement.value = `Can you recommend ${action.phrase} ${state.category.toLowerCase()}?`;
      autoResizeInput();
      sendMessage();
    });
    state.buttons.push(button);
    actions.appendChild(button);
  });
  root.appendChild(actions);
  messagesElement.appendChild(root);
  demoRefreshControls();
  scrollToNewest();
}

function demoResetExamples() {
  // Restart destroys the old details/buttons; retained references are inert.
  demoExampleButtons.forEach(button => { button.disabled = true; });
  demoExampleButtons = [];
  const details = document.createElement("details");
  details.className = "demo-examples";
  const summary = document.createElement("summary");
  summary.textContent = "More Examples";
  const note = document.createElement("p");
  note.textContent = "For a fresh Laptop clarification, press Restart, then choose Clarification in Quick Demo Scenarios. These examples use the current conversation.";
  const actions = document.createElement("div");
  actions.className = "demo-actions";
  DEMO_PROMPTS.examples.forEach(example => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "recovery-button";
    button.textContent = example.label;
    button.title = example.prompt;
    button.addEventListener("click", () => {
      if (!demoExampleButtons.includes(button) || button.disabled || isGenerating
        || !datasetReady || !localTestReady || inputElement.value.length > 0) return;
      inputElement.value = example.prompt;
      autoResizeInput();
      sendMessage();
    });
    demoExampleButtons.push(button);
    actions.appendChild(button);
  });
  details.append(summary, note, actions);
  messagesElement.appendChild(details);
  demoRefreshControls();
}

function clarificationBlocked(guard) {
  return guard.completionControl || guard.cancelled || guard.comparison || guard.ambiguousComparison || guard.ambiguousBetter;
}

function demoHasMissingInformation(guard) {
  if (clarificationBlocked(guard)) return false;
  const targets = guard.targetCategories.length ? guard.targetCategories : guard.activeCategories;
  return targets.some(category => guard.budgetsByCategory[category] === undefined
    || !guard.usagesByCategory[category]);
}

function missingRequestFields(guard, category) {
  const fields = [];
  const budget = guard.budgetsByCategory[category], usage = guard.usagesByCategory[category];
  if (budget === undefined) fields.push("budget");
  else if (!Number.isFinite(budget) || budget <= 0) return null;
  if (!usage) fields.push("main_usage");
  else if (!parseCatalogueUsage(usage, catalogueByName, usagePolicy, category).valid) return null;
  return fields;
}

function demoMissingFieldClarification(output, guard) {
  // This bounded exception accepts complete clarification clauses, never
  // keyword fragments. Original response/display validators still run next.
  if (!isPlainObject(output) || output.clarification_needed !== true
    || !Array.isArray(output.recommendations) || output.recommendations.length
    || typeof output.answer !== "string" || typeof output.next_step !== "string"
    || guard.demoUsageOwnershipAmbiguous || clarificationBlocked(guard)) return false;
  const targets = guard.targetCategories.length ? guard.targetCategories : guard.activeCategories;
  // Category-free questions and pronouns are unambiguous only for one target.
  // Multi-target clarification prose remains outside this narrow exception.
  if (targets.length !== 1 || !IDENTITY.supportedCategories.includes(targets[0])) return false;
  const category = targets[0], noun = category.toLowerCase();
  const fieldsNeeded = missingRequestFields(guard, category);
  if (!fieldsNeeded?.length) return false;
  const missing = new Set(fieldsNeeded);

  const device = "(?:the |your )?" + noun;
  // A category may precede budget only when it names the sole target.
  const budgetTerm = new RegExp("^(?:(?:your|the) )?(?:(?:maximum )?budget(?: for " + device + ")?|" + noun + " budget)(?: in (?:rmb|cny|yuan))?$");
  const usageTerm = new RegExp("^(?:(?:your|the) )?(?:(?:main|intended) )?(?:usage|use|purpose)(?: for " + device + ")?$");
  const parseTerms = value => {
    const terms = value.split(/,? and /);
    if (terms.length > 2) return null;
    const fields = terms.map(term => budgetTerm.test(term) ? "budget" : usageTerm.test(term) ? "main_usage" : null);
    return fields.every(Boolean) && new Set(fields).size === fields.length ? fields : null;
  };
  const usageQuestion = new RegExp("^what (?:will|do) you (?:mainly )?use (?:" + device + "|it) for$");
  const budgetQuestion = new RegExp("^how much (?:can|would) you (?:spend|like to spend)(?: on " + device + ")?$");
  const parseQuestion = clause => {
    // Accept contracted "what is" only as an opening to a parsed question.
    const simple = /^(?:what(?: (?:is|are)|['\u2019]s)|(?:could|can) you (?:tell me|provide|specify|share)) (.+)$/.exec(clause);
    if (simple) return parseTerms(simple[1]);
    if (usageQuestion.test(clause)) return ["main_usage"];
    if (budgetQuestion.test(clause)) return ["budget"];
    return null;
  };
  const neutral = new Set(["sure", "okay", "thanks", "got it"]);
  const offer = new RegExp("^i can help you choose (?:a |an |the |your )?" + noun + "$");
  // Only this complete, category-matched purpose clause may follow a
  // missing-field directive. No trailing promises, claims or instructions.
  const purpose = new RegExp("^(.+) so i can recommend " + (noun === "headphones" ? "" : "a ") + noun + "$");
  const asked = new Set();
  let count = 0;
  for (const field of [output.answer, output.next_step]) {
    const text = field.trim().toLowerCase().replace(/\s+/g, " ");
    if (!text) continue;
    const sentences = text.match(/[^.!?]+(?:[.!?]|$)/g);
    if (!sentences || sentences.join("") !== text) return false;
    for (const sentence of sentences) {
      if (++count > 8) return false;
      const ending = /[.!?]$/.exec(sentence)?.[0] || "";
      const clause = sentence.replace(/[.!?]$/, "").trim();
      if ((neutral.has(clause) || offer.test(clause)) && ending !== "?") continue;
      const directive = /^(?:please )?(?:tell me|provide|specify|share|state) (.+)$/.exec(clause);
      let fields;
      if (directive) fields = parseTerms(purpose.exec(directive[1])?.[1] || directive[1]);
      else {
        if (ending !== "?") return false;
        // A bounded pair of actual questions, e.g. budget + intended use.
        const questions = clause.split(/,? and (?=what |how )/);
        if (questions.length > 2) return false;
        const parsed = questions.map(parseQuestion);
        fields = parsed.every(Boolean) ? parsed.flat() : null;
      }
      if (!fields || fields.some(name => !missing.has(name))) return false;
      fields.forEach(name => asked.add(name));
    }
  }
  return [...missing].every(name => asked.has(name));
}

// This outcome contains only local provenance, never rejected model prose.
let demoResponseOutcome = null;

function demoClarificationContext(guard, message) {
  if (clarificationBlocked(guard) || guard.startsNewFlow || guard.demoUsageOwnershipAmbiguous !== false
    || guard.activeCategories.length !== 1 || guard.targetCategories.length !== 1) return null;
  const category = guard.activeCategories[0];
  if (!IDENTITY.supportedCategories.includes(category) || guard.targetCategories[0] !== category
    || sessionContext.activeCategories.length !== 1 || sessionContext.activeCategories[0] !== category
    || sessionContext.targetCategories.length !== 1 || sessionContext.targetCategories[0] !== category
    || JSON.stringify(sessionContext.lastRecommendationsByCategory) !== JSON.stringify(guard.previousRecommendationsByCategory)
    || sessionContext.pendingComparison || collectBudgetMatches(message).length > 1) return null;
  const requirement = sessionContext.requirementsByCategory[category];
  if (!requirement || requirement.category !== category
    || !isPlainObject(guard.budgetsByCategory) || !isPlainObject(guard.usagesByCategory)
    || Object.keys(guard.budgetsByCategory).some(key => key !== category)
    || Object.keys(guard.usagesByCategory).some(key => key !== category)) return null;
  const budget = guard.budgetsByCategory[category], usage = guard.usagesByCategory[category];
  if ((requirement.budget === null ? budget !== undefined : requirement.budget !== budget)
    || (requirement.usage === null ? usage !== undefined : requirement.usage !== usage)) return null;
  // A local fallback requires an exact saved requirement and a whole-RMB cap.
  if (budget !== undefined && !Number.isSafeInteger(budget)) return null;
  if (usage === undefined ? requirement.usage !== null : typeof usage !== "string" || !usage.trim()) return null;
  const missingFields = missingRequestFields(guard, category);
  return missingFields?.length ? { category, missingFields } : null;
}

function demoSafeClarification(output, guard, message) {
  // A rejected model response can trigger a local question, never become
  // validated history. Its prose does not determine the category or fields.
  if (!validateStructuredOutput(output, guard).valid || !output.clarification_needed
    || output.answer.length + output.next_step.length > 4000
    || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(output.answer + output.next_step)) return null;
  const context = demoClarificationContext(guard, message);
  if (!context) return null;
  const fields = context.missingFields;
  const noun = context.category.toLowerCase();
  const question = fields.length === 2
    ? `What's your maximum budget (RMB), and what will you mainly use the ${noun} for?`
    : fields[0] === "budget" ? `What's your maximum budget (RMB) for the ${noun}?`
    : `What will you mainly use the ${noun} for?`;
  const safe = { answer: question, recommendations: [], next_step: "", clarification_needed: true };
  return { ...context, output: safe };
}

function demoRenderClarification(fallback) {
  const { bubble } = createAssistantMessage();
  const label = document.createElement("div");
  label.className = "assistant-label";
  label.textContent = "Local clarification";
  const question = document.createElement("p");
  question.textContent = fallback.output.answer;
  bubble.append(label, question);
  scrollToNewest();
  return bubble;
}

inputElement.addEventListener("input", () => {
  autoResizeInput();
  refreshRecoveryAvailability();
  demoRefreshControls();
});
inputElement.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    sendMessage();
  }
});

sendButton.addEventListener("click", sendMessage);
restartButton.addEventListener("click", resetConversation);
promptButtons.forEach((button) => {
  button.addEventListener("click", () => {
    if (isGenerating || !datasetReady || !localTestReady) return;
    inputElement.value = button.dataset.prompt;
    autoResizeInput();
    sendMessage();
  });
});

const frontendReady = initialize();
