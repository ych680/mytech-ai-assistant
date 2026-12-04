# MyTech engineering

## Edit the current sources

- Start Local with `node server.mjs`. Edit `web/` for the interface, `server.mjs` for HTTP and sessions, and `recommendation.mjs` for the server policy boundary.
- Edit product facts in `catalogue/mytech_products_v2_1_test.json`. Keep recommendation rules in `policy/`. Local and the frozen school candidate intentionally recognize different no-match wording.
- Edit graph wiring in `workflow/template.json`, model instructions in `workflow/*.txt`, and state normalization in `workflow/*.js`. Generate the public workflow and RAG document with `tools/build.py`.
- Prefer a direct function and an existing module. Share rules across consumers while validating at each trust boundary. Keep historical packages outside the core dependency graph.

## Verify and document changes

Run the following from the repository root with Python 3 and Node 24.

```sh
python3 -B tools/build.py
python3 -B tools/build.py --check
python3 -B tests/verify_core.py
```

Use offline fixtures. Cover behavior through its normal browser, HTTP or workflow entry. Include a targeted browser check for interaction or layout changes. Keep current commands, source paths and contracts in README.md accurate. Add regression cases for distinct behavior.

## Data and authorization

Keep credentials server-side, in explicitly selected private configuration. Use synthetic values for tests and the public placeholder file for examples. Keep tokens, raw private exports and account-specific bindings out of logs, Git and generated public assets.

Live service calls or changes, publishing, Git commits and remote operations require explicit authorization. Keep independent AIEP, Tool 3 and academic deliverables until their removal is separately authorized.
