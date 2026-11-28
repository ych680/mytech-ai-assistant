"""Prepare the fingerprint-pinned school workflow in ignored local storage."""
import argparse
from collections import Counter
from copy import deepcopy
import json
import os
from pathlib import Path
import subprocess

try:
    from . import build_v21_school_validator_candidate as base
except ImportError:
    import build_v21_school_validator_candidate as base

SOURCE_SHA = "c66fbe5d6fb9132853f813b1a2319bb0a9261738c0082e3e2c11fdc5c8b5e18e"
DEFAULT_SOURCE = base.OUTPUT_DIRECTORY / "mytech-v21-school-validator-nomatch-fix.private-export.json"
DIRECTORY = base.ROOT / "private/exports/v21_phase_d"
CANDIDATE = "MyTech v2.1 — TEST Knowledge.PhaseD.NoMatchCandidate.json"
STATE, ROUTER, REPLY = "tWP2LwPvzFadPPtk", "fzgLdGhMS3eMuqQt", "phaseDNoMatchReply"
TEMPLATE = base.ROOT / "tools/templates/v21_deterministic_no_match.js"


def renamed_entry(code, name):
    if code.count("function main(") != 1:
        raise ValueError("Unexpected FastGPT code entry point")
    return code.replace("function main(", f"function {name}(")


def patch_graph(original):
    graph = deepcopy(original)
    master = json.loads((base.ROOT / "catalogue/mytech_products_v2_1_test.json").read_bytes())
    embedded = base.catalogue(graph)
    counts = Counter(row["category"] for row in embedded.values())
    if (embedded != base.sync.catalogue_projection(master) or len(counts) != 9
            or set(counts.values()) != {6} or len({row["id"] for row in embedded.values()}) != 54):
        raise ValueError("Embedded catalogue differs from the complete master dataset")

    state = base.node(graph, STATE)
    code = base.field(graph, STATE, "code")
    validator = base.field(graph, base.sync.VALIDATOR_ID, "code")["value"]
    code["value"] = "\n\n".join([renamed_entry(code["value"], "normalizeSchoolState"),
                                 renamed_entry(validator, "validateSchoolResponse"), TEMPLATE.read_text()])
    for key, identifier, model in [("proven_no_match", "phaseDProven", "skip_retrieval"),
                                   ("no_match_json", "phaseDJson", "scope_status")]:
        port = deepcopy(next(p for p in state["outputs"] if p["key"] == model))
        port.update(key=key, id=identifier, label=key, description="")
        state["outputs"].append(port)

    conditions = base.field(graph, ROUTER, "ifElseList")["value"]
    branch = deepcopy(conditions[0])
    branch["list"][0]["variable"] = [STATE, "phaseDProven"]
    conditions.append(branch)
    reply = deepcopy(base.node(graph, "b0vXntQUXZL2Mk5m"))
    reply.update(nodeId=REPLY, name="Verified catalogue no-match", position={"x": 5355, "y": -800})
    graph["nodes"].append(reply)
    base.field(graph, REPLY, "text")["value"] = [STATE, "phaseDJson"]
    graph["edges"].append({"source": ROUTER, "target": REPLY, "sourceHandle": ROUTER + "-source-ELSE IF 1",
                           "targetHandle": REPLY + "-target-left"})
    if base.sync.check_workflow_inputs(graph):
        raise ValueError("Unresolved workflow reference")
    return graph


def render(raw):
    if base.digest(raw) != SOURCE_SHA:
        raise ValueError("School export fingerprint mismatch")
    graph = patch_graph(base.inspect_public_json(raw))
    data = (json.dumps(graph, indent=2, ensure_ascii=False, allow_nan=False) + "\n").encode()
    base.inspect_public_json(data)
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    base.reject_symlinks(args.source)
    path = DIRECTORY / CANDIDATE
    subprocess.run(["git", "check-ignore", "--quiet", path], cwd=base.ROOT, check=True)
    raw = args.source.read_bytes()
    candidate = render(raw)
    if candidate != render(raw):
        raise ValueError("Non-reproducible workflow")
    mask = os.umask(0o077)
    try:
        base.write_outputs({CANDIDATE: candidate}, DIRECTORY, check=args.check)
    finally:
        os.umask(mask)
    print("Candidate SHA-256", base.digest(candidate))


if __name__ == "__main__":
    main()
