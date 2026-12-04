# FastGPT workflow and deployment

The public graph represents the reviewed, sanitized Phase D candidate. It has 21 nodes and 19 edges. The extraction, clarification and recommendation nodes select `deepseek/deepseek-v4.1-flash`. The dataset selector is empty so each deployment binds its own knowledge base.

## Sources and routing

Edit graph bindings and edges in `template.json`, the three model prompts in `extract.txt`, `clarify.txt` and `recommend.txt`, and input/state normalization in the JavaScript files here. The builder assembles the code nodes from these files, the 54-product master and shared policy fragments. The recommendation path checks identity, category, exact price and source, intended usage, budget and same-category comparison anchors.

An unambiguous new purchase can bypass retrieval when every requested category has a verified catalogue no-match. Mixed requests with an eligible item take the ordinary retrieval route. A missing eligible product fails completion. A partial reply must explicitly explain each proven omission. Empty replies preserve comparison anchors. The frozen school recognizer accepts “No cheaper gaming laptop …” in a validated comparison context; Local preserves its narrower wording rule.

## Prepare an authorized deployment

1. Run `python3 -B tools/build.py` and `python3 -B tools/build.py --check` from the root. Import `build/knowledge.md` into the intended TEST knowledge base. Keep each labelled product record together when configuring chunking.
2. Import `build/workflow.json` into a separate draft. Select that knowledge base in Dataset Search. Check model availability, the three model selections and imported node references in the target account.
3. In the draft, check a positive result with source evidence, a multi-product turn with independent budgets, clarification and same-chat follow-up, and the RMB 800 headphones no-match. Check retrieval traces as well as the rendered answer.
4. Publish and bind a client only with authorization for the intended application. Keep credentials and deployment identifiers in private configuration.

Offline checks cover graph references, safe public fields, reproducibility and behavior with fixtures. The public export does not identify the current published university revision. The three workflow overview PNGs are retained historical coursework figures; use the generated graph for current wiring.
