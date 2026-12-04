# Evaluation and contribution record

| Evidence | What it establishes |
| --- | --- |
| Current offline verification | The isolated checkout starts before building, serves its catalogue, rebuilds both assets deterministically, and exercises Local HTTP, browser logic and workflow nodes with fixtures. Coverage includes the RMB 800 / 1,008.99 / 1,009 / 1,009.01 boundary, multi-product budgets, partial completion, comparison anchors, honest no-match, P05/P09 clarification and refusal, malformed replies, draft recovery, Restart, cancellation, demo payloads and environment isolation. |
| Historical manual acceptance | In the twelve presentation scenarios, ten initially passed. Targeted retests of P05 and P09 brought cumulative coverage to twelve. The presenter separately reported all seven quick demos across two rounds, six after Phase D. Visible results included Sony WH-CH720N at RMB 1,009 under a 1,200 cap and zero eligible ANC headphones under 800. |
| Historical school deployment | On 24 October 2026 the maintainer reported a successful university AIEP connection to the Original TEST application. The experimental optimized application had a separately reported single T01 smoke test. Neither observation identifies today's published revision, model availability or dataset binding. |
| Grounding limits | Product fields can be checked against the master. Screenshots alone cannot establish retrieval provenance, the accuracy of arbitrary explanatory prose or end-to-end model reliability. |

The original October UAT [report](MyTech_v2_UAT_Bug_Fix_Summary_2026-10-12.md) and [submitted-format PDF](MyTech_v2_UAT_Bug_Fix_Summary_2026-10-12.pdf) retain their original terminology and historical paths. The repository's current product screenshots were captured with an offline provider.

## Independent Tool 3 evaluation

[Tool 3](tool3-architecture.md) demonstrates bounded native tool calling for two read-only operations, catalogue validation and knowledge consistency. The executor accepts named resources and validates the entire batch before file access. The operator supplies the resource bindings; model arguments cannot choose filesystem paths.

The 16 scripted scenarios cover valid tool use, omitted or unsupported calls, contradictions, malformed arguments, failure handling and execution limits. The evaluator uses a fixed 27-product coursework corpus in `evaluations/fixtures/`. It creates temporary invalid-data and inconsistent-knowledge variants. Changing the reference corpus would change the meaning of the recorded experiment. The executor can use a different trusted corpus through `ResourceBindings` with general validation.

```sh
python3 -B -m evaluations.run_tool3
```

The runner makes no external model calls. Its exit status checks the scenario expectations; a deliberately failing agent task can satisfy its expected outcome. AE-04 and AE-15 require human review of the explanation. A separate evidence-report CLI is available through `python3 -B -m evaluations.report_tool3 --help`. The maintainer previously reported one live Tool 3 run with three API requests and two tool rounds. That demonstration does not measure general tool-selection accuracy.

## Contributions

MyTech is postgraduate team coursework. The maintainer reports leading most of the product and workflow design, FastGPT and UI/server integration, troubleshooting, automated tests, CI and repository maintenance. Other team members participated in testing, reproducing workflows and associated project work. Tool 3 is an independent prototype. The consumer chatbot runs through its browser, Node and FastGPT path.
