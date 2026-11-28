"""Build the classroom frontend from the verified Quick Demo sources and assets."""
import argparse
import json
from pathlib import Path
import sys

try:
    from . import build_v21_quick_prompt_demo as demo
except ImportError:
    import build_v21_quick_prompt_demo as demo

OUTPUT_SUBDIR = Path("generated/v21_presentation_quick_demo")
RUNTIME = demo.TEMPLATES / "v21_presentation_demo.js"
LOCAL_ERRORS = demo.TEMPLATES / "v21_presentation_errors.js"
BASE = "16f23801e114cef8787ac22a52010802e2fdb5e6"
replace = demo.sync.replace_once


def presentation_prompts():
    config = json.loads(demo.CONFIG.read_text(encoding="utf-8"))
    previous = config["starters"] + config["examples"]
    by_label = {entry["label"]: entry for entry in previous}
    primary = ["Gaming Setup ×2", "Study Laptop", "Clarification"]
    config["starters"] = [by_label[label] for label in primary] + [
        {"label": "Unsupported Category", "prompt": "I need a printer under RMB 1000 for home use."}]
    config["examples"] = [entry for entry in previous if entry["label"] not in primary]
    return config


def render_frontend(name, config):
    html = demo.render_frontend((demo.SOURCE / name).read_text(encoding="utf-8"), config)
    html = replace(html, '<div class="quick-prompts" aria-label="Starter questions">',
                   '<div class="presentation-scenarios">\n'
                   '        <span id="demo-scenarios" class="scenario-label">Quick Demo Scenarios</span>\n'
                   '        <div class="quick-prompts" role="group" aria-labelledby="demo-scenarios">')
    html = replace(html, '      </div>\n\n      <div class="composer-row">',
                   '        </div>\n      </div>\n\n      <div class="composer-row">')
    html = replace(html, '<style data-quick-prompt-demo>', '<style data-quick-prompt-demo>\n'
                   '    .presentation-scenarios { display: flex; align-items: center; gap: 8px; }\n'
                   '    .scenario-label { color: var(--text-muted); font-size: .75rem; white-space: nowrap; }\n'
                   '    @media (max-width: 760px) {\n'
                   '      .presentation-scenarios { display: block; }\n'
                   '      .scenario-label { display: block; margin-bottom: 2px; }\n    }')
    html = replace(html, "Clarification is a fresh-conversation example. Use Restart first if you have already supplied Laptop requirements. Examples keep the current conversation.",
                   "For a fresh Laptop clarification, press Restart, then choose Clarification in Quick Demo Scenarios. These examples use the current conversation.")
    html = replace(html, "    let demoExampleButtons = [];", "    let demoExampleButtons = [];\n" + RUNTIME.read_text(encoding="utf-8"))
    html = replace(html, "      if (!demoFollowup) return;", "      clearStudyReply();\n      if (!demoFollowup) return;")
    html = replace(html, "      const state = demoFollowup;", "      refreshStudyReply();\n      const state = demoFollowup;")
    html = replace(html, '        demoShowFollowup(response, guard, currentRequest);',
                   '        demoShowFollowup(response, guard, currentRequest);\n'
                   '        if (response.clarification_needed) offerStudyReply(guard, text, currentRequest);')
    html = replace(html, '        if (fallback) demoHideClarificationRecovery();',
                   '        if (fallback) {\n          demoHideClarificationRecovery();\n'
                   '          offerStudyReply(guard, text, currentRequest);\n        }')
    if name == "local/index.html":
        html = replace(html, "    function safeErrorResponse(error) {", LOCAL_ERRORS.read_text(encoding="utf-8")
                       + "\n    function safeErrorResponse(error) {\n"
                       "      if (LOCAL_TEST) {\n        const message = localErrorMessage(error);\n"
                       "        if (message) return { paragraphs: [message] };\n      }")
        html = replace(html, "        error.status = response.status;", "        error.status = response.status;\n"
                       '        if (LOCAL_TEST && !response.redirected && localHttpFailures.has(body?.error)) {\n'
                       '          error.localCode = body.error;\n        }')
    return html.encode("utf-8")


def render_outputs():
    outputs = demo.render_outputs()
    baseline_dir = demo.ROOT / demo.OUTPUT_SUBDIR
    if demo.parent.check_outputs(outputs, baseline_dir):
        raise ValueError("Stale Quick Demo baseline")
    config = presentation_prompts()
    for name in ("local/index.html", "aiep/site/index.html"):
        outputs[name] = render_frontend(name, config)
        if demo.aiep.scan_credentials(outputs[name].decode("utf-8")):
            raise ValueError("Public presentation asset credential check failed")
    local = json.loads(outputs["local/manifest.json"])
    local["outputs"]["index.html"] = demo.parent.digest(outputs["local/index.html"])
    outputs["local/manifest.json"] = demo.sync.json_text(local).encode("utf-8")
    manifest = json.loads(outputs["manifest.json"])
    manifest.update(base_commit=BASE, source_package=demo.OUTPUT_SUBDIR.as_posix())
    for path in (baseline_dir / "manifest.json", Path(__file__), RUNTIME, LOCAL_ERRORS):
        manifest["sources_sha256"][path.relative_to(demo.ROOT).as_posix()] = demo.parent.digest(path.read_bytes())
    manifest["outputs"] = {name: demo.parent.digest(raw) for name, raw in outputs.items() if name != "manifest.json"}
    outputs["manifest.json"] = demo.sync.json_text(manifest).encode("utf-8")
    return outputs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    directory = demo.ROOT / OUTPUT_SUBDIR
    try:
        outputs = render_outputs()
        if args.check:
            if demo.parent.check_outputs(outputs, directory):
                raise ValueError("Stale presentation assets")
        else:
            demo.parent.write_outputs(outputs, directory)
    except (OSError, ValueError, KeyError) as error:
        print(f"Presentation build failed: {error}", file=sys.stderr)
        return 1
    print("Presentation assets verified" if args.check else "Presentation assets generated")
    return 0


if __name__ == "__main__":
    sys.exit(main())
