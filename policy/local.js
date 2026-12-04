function completionNegativeClaim(answer, category) {
  // Each category must be the subject/object of its own affirmative negative
  // statement. A mention elsewhere in a clause is not a no-match explanation.
  // These words identify an intended negative result, not proof of its facts.
  // The catalogue calculation supplies that proof; canonical output replaces
  // all model prose on an accepted partial/empty no-match turn.
  const modifier = "(?:(?:valid|suitable|eligible|approved|cheaper|more affordable|less expensive|lower[- ]priced|more expensive|higher[- ]priced|alternative|different|another|other)\\s+)*";
  const subject = "(?:no\\s+" + modifier + category + "\\b|(?:i\\s+)?(?:could(?:n['’]t| not)|can(?:not|['’]t))\\s+find\\s+(?:(?:a|an|any)\\s+)?" + modifier + category + "\\b)";
  return String(answer || "").split(/(?:[.!?;\n](?!\d)|,?\s+(?:and|but)\s+|,\s*)/i)
    .some(clause => new RegExp("^\\s*" + subject + "[\\s\\S]*$", "i").test(clause));
}

// Shared by the Local browser and Node. The school workflow has its own
// negative-claim grammar and output contract for FastGPT's workflow router.
function validateLocalOutput(output, guard, products, compatibility) {
  if (!checkUsageRepairResponseContract(output, products)) return { valid: false };
  const visibleText = [output.answer, output.next_step, ...output.recommendations.map(rec => rec.reason)].join(" ");
  if (/\b(?:live (?:price|pricing|availability)|currently in stock|available right now)\b/i.test(visibleText)) {
    return { valid: false };
  }

  // Completion checks all target categories, including omitted products and anchor identity.
  const completion = checkClientRecommendationCompletion(output, guard, products, compatibility);
  if (!completion.valid) return completion;
  for (const rec of output.recommendations) {
    const category = rec.category;
    const product = products[rec.recommended_product];
    if (rec.price > guard.budgetsByCategory[category]
      || !checkCatalogueUsage(product, guard.usagesByCategory[category], products, compatibility).valid) {
      return { valid: false };
    }
    if (guard.comparison) {
      const anchor = guard.previousRecommendationsByCategory[category];
      if (!anchor || (guard.comparison === "another" && rec.recommended_product === anchor.product)
        || (guard.comparison === "cheaper" && rec.price >= anchor.price)
        || (guard.comparison === "more_expensive" && rec.price <= anchor.price)) return { valid: false };
    }
  }
  return { valid: true, output: completion.output || output };
}

function validateLocalResponse(raw, guard, products, compatibility, displayCanonical = false) {
  const checked = validateLocalOutput(raw, guard, products, compatibility);
  if (!checked.valid) return checked;
  // The server emits the canonical result. The browser also checks the model's original display text.
  const display = displayOutput(displayCanonical ? checked.output : raw);
  if (display !== raw && !validateLocalOutput(display, guard, products, compatibility).valid) return { valid: false };
  return checked;
}
