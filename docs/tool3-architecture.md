# Tool 3 — Native LLM Tool Orchestrator

Tool 3 is an independent Python agent prototype merged through [PR #9](https://github.com/ych680/mytech-ai-assistant/pull/9). It demonstrates native LLM tool calling over two existing, deterministic local operations. The consumer-facing MyTech chatbot continues to use its browser, Node.js backend, and FastGPT RAG workflow; it does not invoke Tool 3.

## Native Tool-Calling Loop

```text
User request → Python orchestrator ↔ TokenProxy LLM
                      ↓               native tool_calls
             Validate entire batch
                      ↓
             Allowlisted executor
                      ↓
        Dataset validation / Knowledge checking
                      ↓
     role:tool results → LLM → Final explanation
```

1. [`tool3_tokenproxy.py`](../tools/tool3_tokenproxy.py) sends the request and two function schemas using the TokenProxy chat-completions API. The configured model is `tokenproxy/vision`, with native `tool_calls` and `tool_choice`.
2. The model may request `validate_products` or `check_knowledge`. Arguments use only `selected_dataset` and, for knowledge checks, `selected_knowledge`; trusted local `ResourceBindings` select the actual files and validation policy.
3. [`tool3_executor.py`](../tools/tool3_executor.py) validates the entire batch before resource access. Fixed dispatch invokes the [dataset validator](../tools/validate_products.py) or [knowledge checker](../tools/build_knowledge.py), never a model-supplied command.
4. Every knowledge check first requires valid dataset content. An invalid dataset produces failed validation or a skipped knowledge check without reading the knowledge file. Dataset loading/validation is shared within a batch and repeated for a later batch.
5. The orchestrator preserves the assistant's calls and returns each structured result in a `role:tool` message associated with its `tool_call_id`. The model can request another bounded round or provide a final explanation.

The result separates `assistant_response` from authoritative `tool_results`, with `status`, `code`, `execution_status`, `api_requests`, and `tool_rounds`. Per-call statuses are `success`, `failed`, or `skipped`. Earlier executed results remain available after later provider or limit failures.

## Execution and Security Boundaries

| Boundary | Implemented behavior |
|---|---|
| Tool dispatch | Only `validate_products` and `check_knowledge`; no arbitrary Python, shell commands, subprocess dispatch, or file-writing actions. |
| Arguments | Exact envelopes and keys, unique bounded call IDs, bounded JSON argument strings, and rejection of duplicate JSON keys and unauthorized resource identifiers. |
| Loop limits | At most three completion attempts, two tool-execution rounds, and eight total calls. Further selection is disabled with `tool_choice: none`; unexpected additional calls are rejected. |
| Resource/result limits | Regular bound files checked against a 2 MiB limit; bounded diagnostics, provider responses, and serialized conversation/tool messages. |
| HTTP | TLS verification, redirects disabled, proxy discovery disabled, no automatic retries, and a 60-second network-operation timeout. This is not a hard overall wall-clock deadline. |
| Credentials | Opt-in CLI uses hidden runtime `getpass` input; no credential-file/environment loading or key arguments. Secure-entry failure aborts the CLI. |
| Provider errors | Sanitized failure codes omit raw provider error bodies and credential-bearing exception details. |

The executor is an allowlist over trusted local resources, not a sandbox against a hostile local caller or filesystem. Tool diagnostics are sent back to the external model during live orchestration. The API endpoint and model are fixed in the adapter.

The executor exposes only Tool 2's **read-only checking** capability. Tool 2 can separately create a new Markdown file through its explicit CLI, but the agent cannot invoke generation. Controlled Knowledge Generation / Phase 3 is not implemented.

## Reproduce the offline experiment

Use Python 3.12 and run `python3 -B -m evaluations.run_tool3`. The fixed resources are `evaluations/fixtures/catalogue.json` and `evaluations/fixtures/knowledge.md`. To check a different trusted dataset and knowledge document, pass their paths through `ResourceBindings` and choose the matching validation policy.

The [evaluation record](agent-evaluation.md) separates scripted results, manual smoke evidence and human-review limits. The [README](../README.md) gives the complete offline test commands. The provider CLI requires a separate explicit live invocation and hidden credential entry.

## Prototype Limitations

- A model may answer without tools; the result reports `no_tools_executed` and `execution_status: not_run`. A completed explanation does not guarantee all requested operations were performed.
- Generated explanations can contradict tool evidence. Use structured tool results to determine what actually executed; no independent semantic fact-checker is implemented.
- The loop is bounded within one invocation, with no persistent cross-invocation conversation, general autonomous planning, or automatic repair/retry of rejected calls.
- Knowledge consistency compares local JSON and Markdown. It does not inspect the deployed FastGPT knowledge base or compare the workflow's static validation catalogue.
- There is no public production deployment or measured real-model tool-selection/task-completion accuracy. The agent preserves the classroom catalogue's 27 reference products across nine categories.
