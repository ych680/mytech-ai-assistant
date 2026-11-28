# Phase D • Deterministic catalogue no-match

**Offline candidate, 28 November 2026.** The verified school export now has a local import candidate. The historical RMB 800 request completed through the Local HTTP and presentation validators with zero new cards. This records the candidate before school-side acceptance.

## Subsequent live acceptance on November 28, 2026

The presenter reported that the Local Presentation Edition showed the canonical Headphones no-match at RMB 800, zero new cards and no validation error. At RMB 1,200 the frontend showed Sony WH-CH720N at RMB 1,009. The other four successful post-repair observations covered Gaming Setup ×2, Study Laptop, the two-turn Laptop clarification and printer rejection. Gaming Smartphone retains its Phase B result. The school execution path, retrieval/model calls, latency and exact published revision are unverified. The graph traces and HTTP statuses below belong to the historical failure or offline replay as labeled. [Complete manual results and final regression](v21-presentation-final-checkpoint.md)

## Baseline and evidence

The active branch was `feat/v21-presentation-quick-demo`, HEAD `16f23801e114cef8787ac22a52010802e2fdb5e6`. Its history includes the P05/P09 repair at `3f4afc2` and the subsequent clarification and frontend validation checkpoint. Phase B comprised seven modified tracked files and sixteen untracked files, including the eight presentation outputs. All 23 retained their initial digests.

| Artifact | SHA-256 |
|---|---|
| Attached school export and existing private backup | `c66fbe5d6fb9132853f813b1a2319bb0a9261738c0082e3e2c11fdc5c8b5e18e` |
| Private Phase D candidate | `c6ac97c2cf0bc489b197900dad7dc9cee876e308217f5cc58dff8aa910caef5f` |

The source contains 20 nodes, 18 edges and 54 unique products. Its extraction and both chat nodes select DeepSeek V4.1 Flash. Both chat nodes have unset response format and JSON schema. Dataset Search exports an empty `datasets` array. A matching backup fingerprint identifies the file only. The deployed revision and its actual TEST knowledge-base selection require school-side verification.

The historical model returned an answer, an empty recommendations array and a next step. It omitted the mandatory boolean `clarification_needed`. Replaying that exact three-field object as model output produced `validation_ok=false`, `completion_status=not_evaluated` and “Invalid exact response contract or catalogue facts.” Local rejected the public failure response with HTTP 502 and `MODEL_OUTPUT_VALIDATION_FAILED`. This was a validation failure. The three-field fixture still fails on the ordinary model branch. [Preserved historical fixture](../tests/fixtures/honest_nomatch_2026_11_28.json)

The builder compared every embedded catalogue record with the master projection. Each of nine categories has six records. The six Headphones reference prices in ID order are AUD-001 Sony WH-CH520 (350), AUD-002 Apple AirPods Pro 3 (1,899), AUD-003 Sony WH-1000XM6 (4,799), AUD-004 Razer BlackShark V2 X (3.5mm wired) (279), AUD-005 Sony WH-CH720N (1,009) and AUD-006 Bose QuietComfort Ultra Headphones II (3,599), all in RMB. Running the usage policy on each catalogue independently gave Sony WH-CH720N as the cheapest full match for music, commuting and noise cancellation. These are TEST reference prices. [Master dataset](../catalogue/mytech_products_v2_1_test.json)

## Decision and routing

The generated state node first runs its original normalizer. A fresh purchase must have supported scope, explicit ordinary intent, a false clarification flag, empty missing fields, and no pending clarification or comparison. Current purchase evidence, raw extraction and normalized targets must agree on every category and positive hard cap. The shortcut recognizes bounded purchase clauses with an explicit RMB amount and usage after “for”. It checks the complete literal usage against extraction, allowing case differences. Approximate budgets, dropped clauses, comparison requests and extractor paraphrases outside this narrow check fall through. This extra check matters because the original normalizer can repair or default some inconsistent extraction fields.

For a qualifying turn, `completionCanonicalNoMatch` proposes the four fields in memory. Before the router can emit them, the original school validator runs as a generated function. It calls `checkUsageRepairResponseContract` and `checkRecommendationCompletion`, including `parseCatalogueUsage` and `checkCatalogueUsage` against the verified full catalogue. Only `validation_ok === true` together with `verified_catalogue_no_match` releases its normalized JSON. One eligible product for any target sends the whole turn through its ordinary pipeline. Retrieval evidence and rejected model prose are never inputs to the proof.

| Point in the graph | Original route | Candidate route |
|---|---|---|
| Supported scope | State → scope router → request-state writer → clarification/retrieval router | Same four nodes |
| Clarification or cancellation | First IF → clarification chat | Same first IF |
| Independently proven all-target no-match | ELSE → retrieval prep → Dataset Search → recommendation chat → validator → validation router | ELSE IF 1 → verified JSON reply |
| Eligible, partial or unproven recommendation | ELSE → retrieval, model and validation pipeline | Same ELSE, validation, success writer and failure reply |
| Unsupported, help, unrelated | Existing scope-router exits | Same exits |

The new branch uses the ordered native IF / ELSE IF / ELSE handles already present in the school scope router and a reference-backed answer node copied from its success reply. It has one inbound edge, no join and no dependency on an output from a skipped node. The request-state writer still runs once for supported turns. On proof, the terminal reads only validated JSON and performs no recommendation-memory write. This preserves existing anchors, including anchors for other categories. Ordinary failures retain their existing recovery behavior and prior request-state write semantics.

### Minimal semantic diff

| Change | Exact mapping |
|---|---|
| Replace state code at `/nodes/3/inputs/2/value` | `tWP2LwPvzFadPPtk` bundles its original implementation as `normalizeSchoolState` and the original recommendation validator as `validateSchoolResponse`. Wrapper `main` adds the result of `provenNoMatch`. No new input references. |
| Append two state outputs at `/nodes/3/outputs/11` and `/12` | `proven_no_match` → `phaseDProven` (boolean), `no_match_json` → `phaseDJson` (string). |
| Append condition at `/nodes/8/inputs/0/value/1` | `fzgLdGhMS3eMuqQt` tests `[tWP2LwPvzFadPPtk, phaseDProven]` equal to native input `"true"`. Its IF still tests `school1bSkipRag`. |
| Append answer node at `/nodes/20` | `phaseDNoMatchReply.text` references `[tWP2LwPvzFadPPtk, phaseDJson]`. |
| Append edge at `/edges/18` | `fzgLdGhMS3eMuqQt-source-ELSE IF 1` → `phaseDNoMatchReply-target-left`. All 18 original edges retained. |

The resulting graph has 21 nodes and 19 edges. Original node IDs for trace review are scope `yrfKbYdd3I61H9JN`, request writer `hMbWAx9XxkNcfG6V`, retrieval prep `sxwN5Fd17Tc8leTf`, search `zWAw4oYVL1QMe8YX`, recommendation `pskHz4kajjJnBWwG`, validator `fakNM8mmlYmewx67`, validation router `p4ZeCJXrGirXAQCz`, anchor writer `oibK1q4js1HXjiO2` and success reply `b0vXntQUXZL2Mk5m`. The original validator still receives the recommendation chat's `answerText`, normalized targets, stored anchors, intent and retrieved evidence. The original success reply still reads the validator's `normalized_json`.

## Files and reproducibility

| Phase D file | Purpose |
|---|---|
| `tools/build_v21_deterministic_no_match.py` | `render` pins and inspects the source, `patch_graph` checks catalogue parity and constructs the native nodes and ports, `renamed_entry` embeds source functions verbatim apart from their entry names, and `main` repeat-builds and writes to ignored storage. |
| `tools/templates/v21_deterministic_no_match.js` | The new runtime logic, `provenNoMatch` and its `main` wrapper. |
| `tests/deterministic-no-match.test.mjs` | Candidate state, route, catalogue, original validator, anchors, loopback HTTP and presentation-client regressions. |
| `tests/fixtures/v21_deterministic_no_match.json` | Sanitized thresholds, currency formats, usage and six reference prices. |
| `tests/test_v21_deterministic_no_match.py` | Graph edit boundary, entry-point reuse, reference validity, reachability, deterministic patching and source/catalogue drift rejection. |
| `docs/v21-deterministic-no-match-repair.md` | This review and acceptance record. |

The separate builder reuses the fingerprint-matched backup. The presentation generator, generated package, launcher, clients, historical fixtures and model configuration required no edits. The private candidate is `private/exports/v21_phase_d/MyTech v2.1 — TEST Knowledge.PhaseD.NoMatchCandidate.json`. A unified patch for the six review files is beside it as `phase-d-review.patch`. Both exports stay outside public Git tracking.

From the repository root, the following commands verify the private candidate and rerun the full offline suites. The two historical school-candidate suites retain their own separate opt-ins.

```sh
.venv/bin/python -B tools/build_v21_deterministic_no_match.py --check
env PATH="$PWD/.venv/bin:$PATH" PYTHONDONTWRITEBYTECODE=1 \
  MYTECH_PHASE_D_CANDIDATE="private/exports/v21_phase_d/MyTech v2.1 — TEST Knowledge.PhaseD.NoMatchCandidate.json" \
  node --test tests/*.test.mjs
.venv/bin/python -B -m unittest discover -s tests -p 'test_*.py' -v
.venv/bin/python -B tools/build_v21_presentation_demo.py --check
```

## Offline results

| Check | Observed |
|---|---|
| Full Node suite with actual private Phase D candidate | 1,141 passed, 2 existing historical opt-in skips, 0 failed. The 12 new cases also passed independently on the public portable fixture. |
| Full Python suite | 360 passed, 0 failed. |
| Pinned usage / completion replays | 34/34 and 64/64 on Quick Demo and again on the presentation package. |
| Existing consistency commands | 10/10 passed. [Command inventory](v21-clarification-ui-polish.md) |
| Preservation and build freshness | 67/67 historical fingerprints, 23/23 pre-existing Phase B worktree files and 8/8 presentation outputs. Repeat builds reproduced candidate bytes from both matching sources. |
| Graph | JSON parsed. Direct semantic comparison found exactly the six JSON locations above. Native references, handle mappings, unique routes and reachability passed offline. |
| Security and whitespace | Original and candidate passed the repository credential and sensitive-field checks. Phase D review files passed the credential scan and Git whitespace checks. Six pattern hits in pre-existing Phase B working files were synthetic test bindings. |

The historical request reached `phaseDNoMatchReply` and returned the following JSON through the offline Local path with HTTP 200. The same conversation retained both previously validated anchors. The UI added zero cards and exposed no new comparison controls.

```json
{
  "answer": "No Headphones product in the MyTech test catalogue matches music, commuting, and noise cancellation within RMB 800.",
  "recommendations": [],
  "next_step": "Would you like to change your requirements?",
  "clarification_needed": false
}
```

The candidate also proved no-match at RMB 1,008.99. At RMB 1,009, 1,009.01 and 1,200 it selected retrieval. Tests covered all nine categories, multi-target all-empty and mixed results, aliases, malformed and ambiguous state, absent retrieval evidence, invalid anchors, unsupported usage, fabricated products and deferred model text. The ordinary validator retains its historical behavior for an otherwise verified negative response whose next step unnecessarily asks for the budget. It canonicalizes that next step. [Preserved control](../tests/fixtures/honest_nomatch_2026_11_28.json)

The repository's graph simulator traversed the original and candidate exports using fixture extraction, retrieval and chat outputs. All seven candidate Quick Demo traces and the contextual follow-up reached their expected terminals. Existing tests exercised the exact button order and payloads, one submission per click, same-conversation P05 follow-up, P09 printer rejection, recovery and the Local message “The response could not be validated. No recommendation was shown.”

The prior presentation record includes six successful live scenarios. Clarification had an intermittent validation failure before its successful retest. Those observations precede Phase D. Fixture execution establishes neither the school runtime's import/code limits nor current production revision, model extraction, TEST binding or live acceptance.

## School review, acceptance and rollback

1. After separate authorization, export the current school workflow **before editing**. Store the backup privately, compute its SHA-256, and record the current published revision, actual TEST knowledge-base selection and model settings in the school's private records. Reconcile any intervening workflow changes before applying this candidate.
2. Keep the existing application available. Create an isolated TEST application where possible, import the candidate into its draft, and open Dataset Search. Manually select the same verified TEST knowledge base recorded in step 1. Confirm its 54-record version. The empty exported selection cannot supply this binding.
3. Check DeepSeek V4.1 Flash on extraction, clarification and recommendation, the existing chat format/schema settings, the state code outputs, the order of both conditions and the new terminal's JSON reference. Compare the remaining connections with the graph inventory above. Run the candidate draft in the native debugger before publication.
4. In school draft traces, run the cases below once each and record each outcome in order. For Local browser checks, use only a separately authorized isolated TEST binding. If the school requires publishing an isolated TEST revision for client access, complete the debugger checks first and obtain the separate publication authorization. Keep promotion and presentation deployment under their own approval.
5. On failure, keep the first failing attempt. Record the actual HTTP status if available, sanitized error code, node trace and relevant normalized state/validator output. Remove headers, keys, private IDs and chat identifiers. Leave the existing application selected while investigating.
6. To roll back a draft, discard the isolated candidate or restore the pre-import backup to that TEST draft. If an authorized publication has occurred, restore the previously accepted revision or import the backup, manually restore the saved TEST binding and model selections, run the positive/clarification checks and republish only with authorization. Restore any separately switched presentation binding to the prior verified TEST application.

| Ordered live check after authorization | Acceptance |
|---|---|
| Restart → More Examples → Honest No-Match | Canonical RMB 800 reply, zero cards, no validation error. Trace reaches the new terminal with no search or recommendation chat. |
| Restart → More Examples → ANC Headphones | Retrieval and recommendation execute. Eligible Headphones within RMB 1,200. |
| Restart → Clarification → ¥6,000 · Study & Office | Clarification, one same-conversation follow-up and an eligible Laptop within RMB 6,000. |
| Restart → Unsupported Category | Printer scope explanation, zero cards. |
| Restart → Gaming Setup ×2 | Separate eligible Laptop within RMB 6,000 and Mouse within RMB 300. |
