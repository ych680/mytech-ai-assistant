# INT6137 presentation demo

The local presentation candidate derives from `16f23801e114cef8787ac22a52010802e2fdb5e6` on `feat/v21-presentation-quick-demo`. On November 28, 2026, the presenter confirmed both baseline acceptance gates. The deterministic Laptop clarification retained the same conversation for the RMB 6,000 study/office follow-up and returned Lenovo Xiaoxin 14 (2025, Ryzen 7 H255, 16GB/512GB) at RMB 5,799. After Restart, the printer request returned the supported-category explanation with zero cards. These observations apply to the restored checkpoint. The initial 10/12 evaluation and cumulative 12/12 PASS evidence remain recorded in the [checkpoint report](v21-final-regression-checkpoint.md).

## Live classroom acceptance on November 28, 2026

The presenter reported six successful post-repair outcomes through this Local frontend. Honest No-Match showed the canonical RMB 800 response with zero cards and no validation error. ANC Headphones showed Sony WH-CH720N at RMB 1,009. Gaming Setup ×2 showed MECHREVO Jiaolong 16K at RMB 4,999 and Logitech G304 at RMB 229. Study Laptop showed HUAWEI MateBook 14 at RMB 6,599. Clarification followed by **¥6,000 · Study & Office** showed Lenovo Xiaoxin 14 at RMB 5,799. Unsupported Category rejected the printer, listed the nine supported categories and showed zero cards.

Gaming Smartphone holds its earlier Phase B live pass at RMB 2,599 within RMB 3,000. The seven scenarios have cumulative live coverage. Phase B also recorded a clarification validation failure before its successful retest. The reported screenshots establish the visible outcomes. A school execution trace and a published-revision fingerprint were unavailable for the freeze. [Final checkpoint](v21-presentation-final-checkpoint.md)

## Start the presentation frontend

Stop the existing demo launcher with **Ctrl+C** in its terminal. The launcher holds the HTML in memory for the lifetime of the process. If it was started in another terminal, identify its listener with `lsof -nP -iTCP:8788 -sTCP:LISTEN` and check the command with `ps -p PID -o command=`. Once verified as this demo, use `kill -TERM PID`, substituting the current numeric PID. Start the launcher from the repository root:

```sh
.venv/bin/python -B tools/build_v21_presentation_demo.py --check
node --env-file=.env.v21.test start-mytech-demo.mjs
```

Open or reload the [local demo](http://127.0.0.1:8788/). Look for **Quick Demo Scenarios** and **Unsupported Category**. For a byte check in another terminal, run:

```sh
curl -fsS --noproxy '*' http://127.0.0.1:8788/ | shasum -a 256
```

Expected Local HTML SHA-256 is `bba5454742d43e9782e0f9eebf5453b22c725c1e76944e9553d68c71fa1dc455`. The AIEP candidate HTML digest is `071b14f21fb31364cfe2cf007280482d2b37e4a5306ddf50605923744d98d682`.

## Manual classroom acceptance

Open DevTools Network and keep the log across turns. The buttons submit immediately through the regular chat pipeline. Each live click can use the configured TEST binding.

| Demo | Action | Observe |
|---|---|---|
| A. Gaming Setup ×2 | Start a fresh conversation and click **Gaming Setup ×2**. | A single POST requests a gaming Laptop up to RMB 6,000 and Mouse up to RMB 300. Check the separate category budgets and cards. |
| B. Laptop clarification | Press **Restart**, click **Clarification**, then click **¥6,000 · Study & Office** when the clarification appears. | A single follow-up POST sends `My maximum budget is RMB 6000, mainly for study and office work.` The chat ID stays the same across both turns. Check for a validated Laptop within RMB 6,000. The previously accepted Lenovo is a historical observation. |
| C. Unsupported category | Press **Restart**, then click **Unsupported Category**. | The request is `I need a printer under RMB 1000 for home use.` Expect a scope explanation and zero product cards. |
| Optional Honest No-Match diagnostic | Press **Restart**, expand **More Examples** and click **Honest No-Match**. | A valid result explains the lack of qualifying Headphones at RMB 800. A local 502 with `MODEL_OUTPUT_VALIDATION_FAILED` displays the fixed validation message and **Edit and try again**. Record these as distinct outcomes. |

**More Examples** retains ANC Headphones at RMB 1,200, Gaming Smartphone at RMB 3,000, and Honest No-Match at RMB 800. Expanding it sends nothing. To record a failure, capture the turn, HTTP status and sanitized response error code. Omit headers, credentials and chat IDs.

## Clarification and error handling

The primary buttons and More Examples use the original starter and example handlers. The suggested reply appears only after a validated model clarification or the existing deterministic fallback. It reuses `demoClarificationContext()` to verify a single Laptop target and two missing fields. The saved request version, chat ID, category, budget, usage and comparison state are checked again before a click. Generation hides the control, an existing draft disables it, and a new turn or restart removes it. The button consumes itself before calling `sendMessage()`. Products and answers still come through the existing validated response path.

| Local condition | Visible message |
|---|---|
| 502 with `MODEL_OUTPUT_VALIDATION_FAILED` | The response could not be validated. No recommendation was shown. |
| 502 with `TEST_UPSTREAM_ERROR` | The AI service request failed. Please try again. |
| 504 with `TEST_REQUEST_TIMEOUT` | The local server timed out waiting for the AI service. Please try again. |
| Browser deadline | The browser timed out waiting for a response. Please try again. |
| Network connection failure | Cannot reach the AI service. Check your internet connection. |
| Other 5xx or unrecognized status/code pair | The local service could not complete this request. Please try again. |

Only a non-redirected response on the loopback TEST transport can supply a recognized code. Display text comes from fixed strings. The AIEP proxy retains its existing status-based handling. A rejected turn keeps validated history and recommendation anchors, and recovery restores the draft for editing.

## November 28 Honest No-Match evidence

The raw three-field school response omitted the mandatory boolean `clarification_needed`. School validation returned `validation_ok: false` and `completion_status: not_evaluated`. Its four-field failure reply contained no category-specific no-match explanation, so Local completion validation rejected it with HTTP 502. Adding only `"clarification_needed": false` to an **offline fixture** produced `verified_catalogue_no_match`, canonical text, HTTP 200 and zero cards. The full 54-record TEST catalogue contains zero eligible matches. Its only two affordable Headphones lack documented ANC; the cheapest full match is RMB 1,009.

The contradictory-next-step control remains reproducible. With a valid no-match answer and explicit false flag, a raw next step asking for the already supplied budget passes completion and is replaced with the canonical question. Phase B changes the Local explanation shown after rejection. The school model can still omit the flag. Structured output and field normalization are deferred. [Paired regression fixture](../tests/fixtures/honest_nomatch_2026_11_28.json)

## Changed files and functions

Paths below are relative to the repository root.

| Paths | Changes |
|---|---|
| `tools/build_v21_presentation_demo.py` | `presentation_prompts` reorders the original definitions and adds Printer. `render_frontend` adds the label, hint, reply lifecycle calls, and Local-only HTTP handling. `render_outputs` verifies the parent and records source and output hashes. `main` supports generation and read-only checking. |
| `tools/templates/v21_presentation_demo.js` | `offerStudyReply`, `canOfferStudyReply`, `refreshStudyReply`, and `clearStudyReply` implement the reply lifecycle. The generated frontend connects them to `sendMessage`, `demoRefreshControls`, and `demoInvalidateFollowup`. |
| `tools/templates/v21_presentation_errors.js` | `localHttpFailures` and `localErrorMessage` classify recognized responses. Generated Local `callModel` retains an allowlisted code and `safeErrorResponse` selects a fixed message. |
| `start-mytech-demo.mjs` | The directory used by `startMyTechDemo` and its asset-rebuild instruction now select the presentation package. |
| `generated/v21_presentation_quick_demo/` | Eight outputs. The changed bytes relative to the checkpoint package are in `local/index.html`, `aiep/site/index.html`, `local/manifest.json`, and `manifest.json`. Exact copies are `workflow-completion-repair.json`, `local/mytech-fastgpt-workflow-v2_1-TEST.json`, `local/catalogue.json`, and `local/MyTech_Product_Knowledge_v2_1_TEST.md`. |
| `tests/presentation-demo.test.mjs`, `tests/fixtures/honest_nomatch_2026_11_28.json` | Buttons, exact payloads, both clarification paths, invalidation, error classification, recovery, injection resistance, catalogue eligibility and the historical failure/correction through a loopback server with an injected provider. |
| `tests/presentation-replays.test.mjs`, `tests/test_v21_presentation_demo.py` | Run the hash-pinned usage and completion suites against presentation bytes in a temporary package layout. Check generated output determinism, source and output manifests, validator preservation and hosted transport. |
| `tests/demo-launcher.test.mjs`, `tests/clarification-ui-polish.test.mjs`, `tests/p05-clarification-contractions.test.mjs`, `tests/p05-live-retest.test.mjs`, `tests/structural-clarification.test.mjs` | Point the existing launcher and clarification checks at the presentation package. The launcher's expected primary labels and payloads follow the approved order. |
| `README.md`, `docs/v21-presentation-demo.md` | Launcher selection, classroom scripts, evidence and acceptance instructions. |

## Offline verification

The presentation package is separate because historical school verification pins the original Quick Demo regression sources. The original package, its tests and all 67 frozen fingerprints remain available at their prior paths. The two new HTML hashes reflect presentation changes. The two new manifests record the derived package and updated hashes.

Run the full suites with the repository Python environment available to the Node fixtures:

```sh
env PATH="$PWD/.venv/bin:$PATH" PYTHONDONTWRITEBYTECODE=1 node --test tests/*.test.mjs
.venv/bin/python -B -m unittest discover -s tests -p 'test_*.py' -v
.venv/bin/python -B tools/build_v21_presentation_demo.py --check
git diff --check
```

The Node suite includes both independent presentation replays. The Python suite compares all eight outputs across two generations, checks repeat-write mtimes, and verifies the manifest digests. The ten historical consistency commands are listed in the [checkpoint UI-polish report](v21-clarification-ui-polish.md).

| Check | Phase B result |
|---|---|
| Node | 1,129 passed, 2 existing private-candidate skips, 0 failed |
| Python | 356 passed, 0 failed |
| Pinned usage and completion replays with presentation assets | 34/34 and 64/64 |
| Historical consistency and presentation freshness | 10/10 plus the presentation builder check |
| Preservation and deterministic generation | 67/67 frozen hashes matched; 8/8 presentation outputs reproducible |
| Offline Chrome layout | 1200 × 800 and 390 × 844. Composer and buttons fit their containers; the narrow layout scrolls the button row horizontally. Zero upstream requests. |
