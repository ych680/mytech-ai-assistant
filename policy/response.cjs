function parseFastGptResponse(apiResponse) {
  const content = apiResponse?.choices?.[0]?.message?.content;
  const outputText = typeof content === "string" ? content.trim() : "";
  if (!outputText) throw new Error("EMPTY_MODEL_OUTPUT");
  // Accept only a complete json fence; never extract JSON from surrounding prose.
  const fenced = /^```json\r?\n([\s\S]*?)\r?\n```$/.exec(outputText);
  try {
    return JSON.parse(fenced ? fenced[1] : outputText);
  } catch {
    throw new Error("MODEL_OUTPUT_NOT_JSON");
  }
}

// Render-only cleanup. Exact identity, category, price and source are untouched.
// Keep the original validated output/history so citation provenance is retained.
function stripCitationMarkers(text) {
  if (typeof text !== "string") return text;
  return text.replace(/\[citation:\s*\d+(?:\s*[,，]\s*\d+)*\]/gi, "")
    .replace(/【\d+†[^】\r\n]+】/g, "")
    .replace(/\uE200cite\uE202[^\uE201\r\n]*\uE201/g, "")
    .replace(/[ \t]+(?=[.,;:!?])/g, "").trim();
}

function displayOutput(output) {
  if (!output || typeof output !== "object" || Array.isArray(output)) return output;
  const answer = stripCitationMarkers(output.answer);
  const next_step = stripCitationMarkers(output.next_step);
  let changed = answer !== output.answer || next_step !== output.next_step;
  const recommendations = output.recommendations.map(item => {
    const reason = stripCitationMarkers(item.reason);
    if (reason === item.reason) return item;
    changed = true;
    return { ...item, reason };
  });
  return changed ? { ...output, answer, next_step, recommendations } : output;
}

if (typeof module !== "undefined") module.exports = { parseFastGptResponse };
