"""Build the portable FastGPT workflow and RAG document from current sources."""
import argparse
from collections import Counter
import json
from pathlib import Path
import re
import tempfile

from build_knowledge import render_knowledge
from validate_products import ID_PREFIXES, TEST_DATASET, TEST_REVIEW_STATUSES, load_dataset, validate_dataset
from workflow_checks import check_workflow_inputs, scan_credentials, sensitive_paths

ROOT = Path(__file__).resolve().parents[1]


def source(name):
    return (ROOT / name).read_text(encoding="utf-8")


def js_value(value):
    return (json.dumps(value, ensure_ascii=True, separators=(",", ":"), allow_nan=False)
            .replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026"))


def validator_code(products):
    fragments = [source(f"policy/{name}.js").rstrip("\n") for name in ("usage", "negative-school", "completion")]
    code = source("policy/validate.js")
    bindings = {"PRODUCT_CATALOG": ("catalogue", {p["product"]: {**p, "price": p["price_rmb"]} for p in products}),
                "USAGE_COMPATIBILITY": ("compatibility", load_dataset(ROOT / "policy/compatibility.json"))}
    for name, (variable, value) in bindings.items():
        declaration = f"const {name} = {variable};"
        if code.count(declaration) != 1:
            raise ValueError(f"Missing policy binding {name}")
        code = code.replace(declaration, f"const {name} = {js_value(value)};")
    return "\n\n".join([*fragments, code])


def validate_public(graph):
    errors = check_workflow_inputs(graph)
    private_fields = {"teamid", "tmbid", "userid", "ownerid", "appid", "datasetid", "collectionid",
                      "datasetids", "collectionids"}

    def check_bindings(value):
        if isinstance(value, dict):
            if "_id" in value or (value.get("key") == "datasets" and value.get("value") != []):
                raise ValueError("Private identifier or deployment-specific dataset binding")
            if str(value.get("key", "")).replace("_", "").lower() in private_fields and value.get("value"):
                raise ValueError("Private deployment field")
            for key, item in value.items():
                if key.replace("_", "").replace("-", "").lower() in private_fields and item:
                    raise ValueError("Private deployment metadata")
                check_bindings(item)
        elif isinstance(value, list):
            for item in value:
                check_bindings(item)
        elif isinstance(value, str) and scan_credentials(value):
            raise ValueError("Sensitive workflow content")

    check_bindings(graph)
    if sensitive_paths(graph):
        raise ValueError("Sensitive workflow content")
    if errors:
        raise ValueError("\n".join(errors))


def render():
    dataset = load_dataset(TEST_DATASET)
    errors = validate_dataset(dataset)
    if errors:
        raise ValueError("\n".join(errors))
    products = dataset["products"]
    if (dataset["version"] != "2.1-TEST" or dataset["supported_categories"] != list(ID_PREFIXES)
            or Counter(p["category"] for p in products) != dict.fromkeys(ID_PREFIXES, 6)):
        raise ValueError("Expected the current nine-category, 54-product catalogue")
    names = set()
    for p in products:
        name = p["product"].casefold()
        if (name in names or name in {"__proto__", "constructor", "prototype", "tostring", "hasownproperty"}
                or not re.fullmatch(ID_PREFIXES[p["category"]] + r"-(?=[0-9]*[1-9])[0-9]{3,9}", p["id"])
                or p["price_rmb"] > 2**53 - 1 or p.get("review_status") not in TEST_REVIEW_STATUSES
                or any(not isinstance(p.get(key), str) or not p[key].strip() or p[key] != p[key].strip()
                       for key in ("product", "source", "price_evidence", "evidence_url"))):
            raise ValueError(f"Invalid identity or evidence for {p['id']}")
        names.add(name)
    graph = load_dataset(ROOT / "workflow/template.json")
    common = source("workflow/normalize.js").rstrip("\n") + "\n\n"
    validator = validator_code(products)
    state = common + source("workflow/state.js")
    codes = {"@input": common + source("workflow/input.js"), "@validator": validator,
             "@state": "\n\n".join([state.replace("function main(", "function normalizeSchoolState("),
                                    validator.replace("function main(", "function validateSchoolResponse("),
                                    source("policy/no-match.js")])}
    codes.update({"@" + name: source("workflow/" + name + ".txt") for name in ("extract", "clarify", "recommend")})
    for node in graph["nodes"]:
        for field in node["inputs"]:
            if isinstance(field.get("value"), str) and field["value"].startswith("@"):
                field["value"] = codes.pop(field["value"])
    if codes:
        raise ValueError("Workflow is missing a required source binding")
    validate_public(graph)
    return {"workflow.json": json.dumps(graph, ensure_ascii=False, indent=2) + "\n",
            "knowledge.md": render_knowledge(dataset)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="fail if either generated file is missing or stale")
    args = parser.parse_args()
    directory = ROOT / "build"
    if directory.is_symlink():
        raise ValueError("Expected a local build directory")
    for name, content in render().items():
        path = directory / name
        data = content.encode("utf-8")
        if args.check:
            if not path.is_file() or path.is_symlink() or path.read_bytes() != data:
                raise SystemExit(f"Missing or stale: build/{name}")
        else:
            directory.mkdir(exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=directory, delete=False) as temp:
                temp.write(data)
            Path(temp.name).replace(path)
    print("Verified build/workflow.json and build/knowledge.md" if args.check else "Built build/workflow.json and build/knowledge.md")


if __name__ == "__main__":
    main()
