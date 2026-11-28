// The school verification record pins both suite files and their package allowlists.
// Run the exact suites in a temporary checkout layout with the presentation assets.
import test from "node:test";
import assert from "node:assert/strict";
import { copyFile, cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const execute = promisify(execFile);
for (const [suite, variable, expected] of [
  ["usage", "MYTECH_REPAIR_PACKAGE", 34], ["completion", "MYTECH_COMPLETION_PACKAGE", 64]
]) {
  test("presentation package passes the pinned " + suite + " replay", async t => {
    const temp = await mkdtemp(join(tmpdir(), "mytech-presentation-"));
    t.after(() => rm(temp, { recursive: true, force: true }));
    const file = "tests/" + suite + "-repair.test.mjs";
    const files = [file, "tests/helpers/v21-repair-frontend.mjs", "tests/fixtures/v21_usage_repair.json",
      "tools/templates/v21_usage_validation.js", "tools/templates/v21_usage_compatibility.json",
      "catalogue/mytech_products_v2_1_test.json", "mytech_v2_1_test_server.mjs",
      "mytech_v2_1_test_adapter.mjs", "mytech_v2_1_test_response.mjs", "mytech_response.mjs"];
    for (const relative of files) {
      await mkdir(dirname(join(temp, relative)), { recursive: true });
      await copyFile(join(root, relative), join(temp, relative));
    }
    await cp(join(root, "generated/v21_presentation_quick_demo"), join(temp, "generated/v21_quick_prompt_demo"), { recursive: true });
    const env = { ...process.env, [variable]: "v21_quick_prompt_demo" };
    delete env.NODE_TEST_CONTEXT; // Child is an independent test runner.
    const { stdout } = await execute(process.execPath, ["--test", "--test-reporter=tap", file], { cwd: temp, env });
    assert.match(stdout, new RegExp("^# pass " + expected + "$", "m"));
    assert.match(stdout, /^# fail 0$/m);
    assert.match(stdout, /^# skipped 0$/m);
    t.diagnostic(suite + " replay: " + expected + "/" + expected);
  });
}
