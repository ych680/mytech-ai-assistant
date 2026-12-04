// The two generated functions above are the original state normalizer and
// school validator. Only a fresh, explicit purchase can enter this branch.
function provenNoMatch(input, state) {
  if (input.scope_status !== "supported" || state.scope_status !== "supported"
    || input.follow_up_intent !== "none" || state.follow_up_intent !== "none"
    || !["false", false].includes(input.clarification_needed_text)
    || state.clarification_needed || state.skip_retrieval || state.comparison_cancelled
    || state.missing_fields.length || !Array.isArray(input.stored_missing_fields)
    || input.stored_missing_fields.length
    || !["", "none"].includes(input.stored_follow_up_intent)) return "";

  let extracted, missing;
  try {
    extracted = JSON.parse(input.product_requests_json);
    missing = JSON.parse(input.missing_fields_json);
  } catch { return ""; }
  const targets = state.target_requests;
  const money = normalizeRmbInput(input.user_question);
  const facts = currentPurchaseEvidence(input.user_question);
  if (!Array.isArray(missing) || missing.length || !Array.isArray(extracted)
    || money.currency_status !== "rmb_or_unspecified" || !facts?.length
    || facts.length !== targets.length || extracted.length !== targets.length) return "";

  // Require one literal hard cap and the full stated usage for each target.
  // This narrower grammar prevents a guessed usage, soft cap, edited budget
  // or dropped clause from becoming a successful result after normalization.
  const text = money.normalized_question.trim().replace(/[.!?]$/, "");
  const lead = /^(?:please\s+)?(?:i (?:need|want)|(?:recommend|suggest)(?: me)?)\s+/i.exec(text);
  if (!lead) return "";
  const clauses = text.slice(lead[0].length).split(/(?:,?\s+(?:and|plus)\s+|;\s*)(?=(?:(?:a|an|some)\s+)?\w+\s+(?:under|below|up to)\b)/i);
  if (clauses.length !== facts.length) return "";
  for (const [index, clause] of clauses.entries()) {
    const literal = /^(?:(?:a|an|some)\s+)?\w+\s+(?:under|below|up to)\s+RMB\s+(\d+(?:\.\d+)?)\s+for\s+(.+)$/i.exec(clause);
    const fact = facts[index], request = targets[index], raw = extracted[index];
    if (!literal || !raw || !request || request.category !== fact.category
      || request.budget !== fact.budget || Number(literal[1]) !== request.budget
      || normalizeRmbBudget(raw.budget) !== request.budget
      || typeof raw.main_usage !== "string" || typeof raw.category !== "string"
      || raw.category.trim().toLowerCase() !== request.category.toLowerCase()
      || raw.main_usage !== request.main_usage
      || literal[2].trim().toLowerCase() !== request.main_usage.trim().toLowerCase()
      || /(?:\b(?:and|with|for|or)|[,&+/])$/i.test(literal[2].trim())) return "";
  }

  // Propose a canonical empty response, then prove it using the complete
  // validator. The proposed text is never public unless every omission passes.
  const proposed = completionCanonicalNoMatch({ recommendations: [] },
    targets.map(request => ({ request })), "none");
  const checked = validateSchoolResponse({ raw_json: JSON.stringify(proposed),
    active_requests: targets, follow_up_intent: "none" });
  return checked.validation_ok === true && checked.completion_status === "verified_catalogue_no_match"
    ? checked.normalized_json : "";
}

function main(input) {
  const state = normalizeSchoolState(input);
  const no_match_json = provenNoMatch(input, state);
  return { ...state, proven_no_match: Boolean(no_match_json), no_match_json };
}
