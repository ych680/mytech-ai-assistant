# MyTech

MyTech recommends electronic products from a classroom reference catalogue of 54 products in nine categories. A shopper supplies a device, maximum RMB budget and intended use. The assistant can handle two independent budgets, ask for missing information, compare with an earlier recommendation, or explain when the catalogue has no eligible product. Prices are fixed reference values. The 27 newer entries carry provisional review disclosures.

![MyTech conversation and quick prompts](docs/screenshots/mytech-chatbot-ui.png)

## Run locally

Use Node.js 24. From the repository root, run the following command and open http://127.0.0.1:8788/ in a browser. Page startup and catalogue loading work offline, before any build.

```sh
npm start
```

No package installation is required. For chat, configure the TEST settings in a private `.env` in the repository root using [.env.example](.env.example) as a reference. Keep existing private files intact. Supply the full HTTPS chat-completions URL and a TEST key. For `app-key`, leave the application ID empty. For `app-id`, supply its matching ID.

`npm start` selects the first file containing any `MYTECH_TEST_` settings, checking `.env` before `.env.v21.test`. An unrelated legacy `.env` therefore does not mask the TEST file. The files are never merged. Existing process variables take precedence. An incomplete binding fails startup. With no binding, the interface and catalogue load offline. To select the legacy file explicitly, the original command `node --env-file=.env.v21.test server.mjs` still works. Direct `node server.mjs` reads the process environment only. These commands work on macOS and Windows with Node.js 24.

## How a turn works

1. The browser keeps the draft, requirements and accepted display history. It sends the message, chat ID and validation context to the loopback server.
2. Node sends the current user message and chat ID to FastGPT. FastGPT owns workflow history and normally retrieves knowledge for a recommendation. A fully specified request with a proven catalogue no-match can take a deterministic reply branch.
3. Node checks the response against the catalogue and its own session anchors. The browser validates again before displaying cards. Rejected turns preserve accepted anchors. Restart rotates the chat ID and isolates late replies.

![Two catalogue recommendations with independent budgets, using an offline provider](docs/screenshots/mytech-multi-product-demo.png)

## Develop and verify

Use Python 3.12 for the project tools. Node and Python use their standard libraries. Run from a Git checkout; the isolated verifier includes pending public source additions and excludes deleted and ignored files.

```sh
python3 -B tools/build.py
python3 -B tools/build.py --check
python3 -B tests/verify_core.py
```

On Windows use `py -3.12` in place of `python3`, or use `uv run --locked python` with the supplied lockfile. The build creates disposable `build/workflow.json` and `build/knowledge.md`. To run the suites in this checkout after building:

```sh
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests -p "test_*.py"
```

| Edit | Location |
| --- | --- |
| Interface, draft recovery and demo interactions | `web/` |
| HTTP transport, sessions and Local validation | `server.mjs`, `recommendation.mjs`, `policy/` |
| Product facts and sources | `catalogue/mytech_products_v2_1_test.json` |
| Graph, prompts, state handling and direct build | `workflow/`, `tools/build.py` |
| Independent coursework | `aiep-candidate/`, `evaluations/`, `tools/tool3_*.py` |

The screenshots use an offline provider. Catalogue validation establishes product facts and eligibility; it cannot establish the provenance of every sentence or the configuration of a live deployment. See the [workflow guide](workflow/README.md), [evaluation and contribution record](docs/agent-evaluation.md), [AIEP handoff](aiep-candidate/README.md) and [changelog](CHANGELOG.md).
