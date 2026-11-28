# MyTech v2.1 · INT6137 Presentation Edition

**November 28, 2026.** All seven Quick Demo scenarios have user-confirmed live evidence. Six were observed through the Local frontend after Phase D. Gaming Smartphone was accepted in Phase B. The feature branch is `feat/v21-presentation-quick-demo`, based on `16f23801e114cef8787ac22a52010802e2fdb5e6`. Phase F adds the acceptance record and freezes the approved Phase B and D implementations.

## What the presenter observed

| Quick Demo scenario | Live acceptance | Visible result and independent budget |
|---|---|---|
| Gaming Setup ×2 | Post-Phase D | MECHREVO Jiaolong 16K, RMB 4,999 within RMB 6,000. Logitech G304, RMB 229 within RMB 300. |
| Study Laptop | Post-Phase D | HUAWEI MateBook 14, RMB 6,599 within RMB 7,000. |
| Clarification | Post-Phase D | Local clarification, then **¥6,000 · Study & Office** in the same conversation. Lenovo Xiaoxin 14, RMB 5,799 within RMB 6,000. |
| Unsupported Category | Post-Phase D | Printer rejected, nine supported categories listed, zero product cards. |
| ANC Headphones | Post-Phase D | Sony WH-CH720N, RMB 1,009 within RMB 1,200. |
| Gaming Smartphone | Phase B | Gaming Smartphone, RMB 2,599 within RMB 3,000. |
| Honest No-Match | Post-Phase D | Canonical catalogue no-match for Headphones at RMB 800, zero cards and no validation error. |

The presenter reported screenshots for the six post-repair observations. The screenshots establish what the frontend displayed. School traces, timing comparisons and a fingerprint for the published revision were unavailable. All product prices above are TEST catalogue reference prices.

The original twelve-scenario evaluation covered purchasing and clarification (P01–P05), comparison and no-match (P06–P08), and scope, restart and recovery (P09–P12). Initially ten passed. P05 clarification and P09 printer rejection later passed their targeted retests, bringing cumulative coverage to 12/12. Phase B also recorded an intermittent clarification validation failure before its successful retest. The seven Quick Demo observations are a separate series. [Original evaluation and retest history](v21-final-regression-checkpoint.md)

## Architecture and no-match behavior

The browser sends one request per shortcut through the loopback Node TEST server to the configured school FastGPT application. The workflow extracts and normalizes current requests, routes scope and clarification, and normally uses knowledge-base retrieval and a recommendation model. School validation checks the exact four-field response and catalogue facts. The Local server and browser apply their completion and rendering checks. Valid recommendations become cards. Failed validation keeps the prior recommendation anchors and exposes edit recovery. [Presentation guide](v21-presentation-demo.md)

The historical RMB 800 response omitted the mandatory boolean `clarification_needed`. School validation rejected the three-field JSON, and Local returned HTTP 502 with `MODEL_OUTPUT_VALIDATION_FAILED`. Adding the missing flag to the historical fixture in an offline control produced a valid no-match. Both records remain available. [Paired fixture](../tests/fixtures/honest_nomatch_2026_11_28.json)

The private Phase D candidate checks fresh, explicit hard caps and supported usage for every target against all 54 catalogue records. Its original validator must approve the generated empty response for every target before it can reach the dedicated reply. Eligible, mixed, comparison and ambiguous turns follow their existing routes. Offline graph replay proved the route for RMB 800. At the first eligible price, RMB 1,009, the candidate selected retrieval. The post-repair screen confirms the visible outcome only. [Design, route mappings and provenance](v21-deterministic-no-match-repair.md)

## Final offline regression

| Check rerun for Phase F | Observed |
|---|---|
| Full Node suite with the private Phase D candidate | 1,141 passed, two existing historical private-candidate opt-in skips, zero failures |
| Full Python suite | 360 passed, zero failures |
| Pinned usage and completion replays | 34/34 and 64/64 on Quick Demo, repeated on the presentation assets |
| Established consistency commands | 10/10 passed |
| Historical preservation | 67/67 frozen SHA-256 values matched |
| Presentation package | 8/8 outputs reproduced and passed freshness checks |
| Phase D export | Byte-identical repeat builds from the attached export and matching local backup. Parsed graph had 21 nodes, 19 edges and zero unresolved reference errors. |
| Public review | Reviewed path inventory, credential and sensitive-field scans, and Git whitespace checks. The six credential-pattern matches were documented synthetic test bindings. |

The full suites used fixture providers and local HTTP. Phase F made no live FastGPT requests. The checked-in graph and generated classroom assets are portable public fixtures. The private source, import candidate, environment files, private review patch and screenshots are outside this checkpoint.

| Private artifact | Verified SHA-256 |
|---|---|
| Original school workflow backup | `c66fbe5d6fb9132853f813b1a2319bb0a9261738c0082e3e2c11fdc5c8b5e18e` |
| Phase D candidate | `c6ac97c2cf0bc489b197900dad7dc9cee876e308217f5cc58dff8aa910caef5f` |

## Classroom startup and sequence

Use Node.js 24 and the existing private school TEST binding in `.env.v21.test`. Open a terminal in the checkout. On macOS Terminal, run

```sh
cd "$(git rev-parse --show-toplevel)"
node --env-file=.env.v21.test start-mytech-demo.mjs
```

On Windows PowerShell, run

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
node --env-file=.env.v21.test start-mytech-demo.mjs
```

Open the address printed by the launcher, normally http://127.0.0.1:8788/. Stop the launcher with **Ctrl+C**.

1. Start with **Gaming Setup ×2** and show the two independent budgets.
2. Press **Restart** → **Clarification** → **¥6,000 · Study & Office**. Keep both turns in the same conversation.
3. Press **Restart** → **Unsupported Category** to show printer scope rejection.
4. Press **Restart** → **More Examples** → **Honest No-Match**. Show the RMB 800 limit and zero cards.
5. Press **Restart** → **More Examples** → **ANC Headphones** for the positive RMB 1,200 case.
6. For the remaining examples, restart before **Study Laptop** and again before **More Examples** → **Gaming Smartphone**.

## School binding and rollback

The original export has an empty Dataset Search selection. On any separately authorized restoration, export the current revision privately, record its real TEST knowledge-base selection and model settings, and retain the previous accepted revision. Restore the verified TEST binding manually in an isolated draft. Verify the nine-category, 54-record corpus, model settings and connections, then test positive recommendations, clarification and no-match before an authorized publication. For rollback, restore the prior accepted revision or its backup, reselect its saved binding, recheck the draft and switch the presentation binding back if needed. Phase F made no school configuration changes. [School review and rollback procedure](v21-deterministic-no-match-repair.md#school-review-acceptance-and-rollback)

## Checkpoint file inventory

Paths are relative to the repository root.

```text
README.md
docs/v21-deterministic-no-match-repair.md
docs/v21-presentation-demo.md
docs/v21-presentation-final-checkpoint.md
generated/v21_presentation_quick_demo/aiep/site/index.html
generated/v21_presentation_quick_demo/local/MyTech_Product_Knowledge_v2_1_TEST.md
generated/v21_presentation_quick_demo/local/catalogue.json
generated/v21_presentation_quick_demo/local/index.html
generated/v21_presentation_quick_demo/local/manifest.json
generated/v21_presentation_quick_demo/local/mytech-fastgpt-workflow-v2_1-TEST.json
generated/v21_presentation_quick_demo/manifest.json
generated/v21_presentation_quick_demo/workflow-completion-repair.json
start-mytech-demo.mjs
tests/clarification-ui-polish.test.mjs
tests/demo-launcher.test.mjs
tests/deterministic-no-match.test.mjs
tests/fixtures/honest_nomatch_2026_11_28.json
tests/fixtures/v21_deterministic_no_match.json
tests/p05-clarification-contractions.test.mjs
tests/p05-live-retest.test.mjs
tests/presentation-demo.test.mjs
tests/presentation-replays.test.mjs
tests/structural-clarification.test.mjs
tests/test_v21_deterministic_no_match.py
tests/test_v21_presentation_demo.py
tools/build_v21_deterministic_no_match.py
tools/build_v21_presentation_demo.py
tools/templates/v21_deterministic_no_match.js
tools/templates/v21_presentation_demo.js
tools/templates/v21_presentation_errors.js
```
