import { readFile } from "node:fs/promises";
import { Script } from "node:vm";

// Run the browser's Local rules with a bounded execution time and server-owned anchors.
export async function createPolicy(catalogue, compatibility) {
  const products = Object.fromEntries(catalogue.products.map(p => [p.product, p]));
  const files = ["usage.js", "local.js", "completion.js", "response.cjs"];
  const sources = await Promise.all(files.map(file =>
    readFile(new URL("./policy/" + file, import.meta.url), "utf8")));
  const script = new Script([...sources, `
    guard.completionControl = completionControlMessage(message);
    validateLocalResponse(output, guard, products, compatibility, true);
  `].join("\n"));
  return function validateTurn(output, guard, previous, message) {
    const previousRecommendationsByCategory = Object.fromEntries(previous.map(rec =>
      [rec.category, { product: rec.recommended_product, price: rec.price }]));
    const scope = { output, products, compatibility, message, guard: { ...guard, previousRecommendationsByCategory } };
    return script.runInNewContext(scope, { timeout: 1000, contextCodeGeneration: { strings: false, wasm: false } });
  };
}
