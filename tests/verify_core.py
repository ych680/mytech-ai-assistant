"""Exercise the editable product in a temporary directory containing public sources only."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]

def public_files():
    names = subprocess.check_output(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], cwd=ROOT
    ).split(b"\0")
    files = []
    for name in filter(None, names):
        path = Path(os.fsdecode(name))
        if (ROOT / path).is_symlink():
            raise ValueError("Public verification requires regular files")
        if not (ROOT / path).is_file():
            continue  # A tracked file deleted in this working tree.
        if (any(part in {"private", "secrets", ".git", ".venv", "build"} for part in path.parts)
                or (path.name.startswith(".env") and path != Path(".env.example"))
                or path.name.endswith((".private-export.json", ".pem", ".key"))):
            raise ValueError("Private or generated path in intended public set")
        files.append(path)
    return files


def verify(directory):
    files = public_files()
    def copy(name):
        target = directory / name
        target.parent.mkdir(exist_ok=True, parents=True)
        shutil.copyfile(ROOT / name, target)

    independent = {"aiep-candidate", "evaluations"}
    for name in files:
        if name.parts[0] not in independent:
            copy(name)
    env = {key: os.environ[key] for key in ("PATH", "SystemRoot", "TEMP", "TMP", "TMPDIR") if key in os.environ}
    if not shutil.which("node"):
        raise RuntimeError("Node is required")
    def run(args, *, rejection=None):
        result = subprocess.run(args, cwd=directory, env=env, timeout=120, text=True, capture_output=bool(rejection))
        if rejection:
            if result.returncode == 0 or rejection not in result.stderr:
                raise RuntimeError(f"Expected {rejection}: {result.stderr}")
            print("Rejected fixture:", rejection, flush=True)
        elif result.returncode:
            raise RuntimeError(f"Unexpected exit {result.returncode}: {args}")
    run(["node", "--test", "tests/local-runtime.test.mjs"])
    build = [sys.executable, "-B", "tools/build.py"]
    run([*build, "--check"], rejection="Missing or stale")
    run(build)
    artifacts = [directory / "build" / name for name in ("workflow.json", "knowledge.md")]
    first = [p.read_bytes() for p in artifacts]
    graph = json.loads(first[0])
    if (len(graph["nodes"]), len(graph["edges"])) != (21, 19):
        raise ValueError("Unexpected public workflow topology")
    run(build)
    if first != [p.read_bytes() for p in artifacts]:
        raise ValueError("Build is not deterministic")
    run([*build, "--check"])
    for name in files:
        if name.parts[0] in independent:
            copy(name)
    print(f"Checking complete public tree ({len(files)} files)", flush=True)
    suites = sorted(str(path.relative_to(directory)) for path in (directory / "tests").glob("*.test.mjs"))
    run(["node", "--test", *suites])
    run([sys.executable, "-B", "-m", "unittest", "discover", "-s", "tests", "-p", "test_*.py"])
    artifacts[1].write_bytes(b"stale")
    run([*build, "--check"], rejection="Missing or stale")
    template = directory / "workflow/template.json"
    original = json.loads(template.read_bytes())
    reasons = {"reference": "unresolved edge endpoint", "secret": "Sensitive workflow content",
               "private id": "Private identifier", "dataset": "dataset binding", "inline credential": "Sensitive workflow content",
               "owner": "Private deployment metadata"}
    for mutation, reason in reasons.items():
        value = json.loads(json.dumps(original))
        if mutation == "reference":
            value["edges"][0]["target"] = "missing-node"
        elif mutation == "secret":
            value["chatConfig"]["apiKey"] = "fixture-only"
        elif mutation == "owner":
            value["chatConfig"]["teamId"] = "fixture-id"
        elif mutation == "private id":
            value["chatConfig"]["_id"] = "fixture-id"
        elif mutation == "inline credential":
            value["chatConfig"]["description"] = "sk-" + "x" * 20
        else:
            field = next(f for n in value["nodes"] for f in n["inputs"] if f["key"] == "datasets")
            field["value"] = [{"datasetId": "fixture-id"}]
        template.write_text(json.dumps(value), encoding="utf-8")
        run(build, rejection=reason)
    print("Source-only verification passed: offline CLI, public assets, repeat build, workflow topology, "
          "runtime and policy tests, stale artifacts, broken references and sensitive fields.")


if __name__ == "__main__":
    with TemporaryDirectory(prefix="mytech-source-only-") as temp:
        verify(Path(temp))
