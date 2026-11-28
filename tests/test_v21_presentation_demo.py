import hashlib
import json
import re
import tempfile
import unittest
from pathlib import Path

from tools import build_v21_presentation_demo as presentation


class PresentationPackageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.outputs = presentation.render_outputs()
        cls.baseline = presentation.demo.render_outputs()

    def test_only_frontends_and_their_manifests_differ(self):
        self.assertEqual(set(self.outputs), set(self.baseline))
        self.assertEqual(len(self.outputs), 8)
        self.assertEqual({k for k in self.outputs if self.outputs[k] != self.baseline[k]},
                         {"local/index.html", "aiep/site/index.html", "local/manifest.json", "manifest.json"})
        for name in ("local/index.html", "aiep/site/index.html"):
            old, new = self.baseline[name].decode(), self.outputs[name].decode()
            for function in ("demoSafeClarification", "demoClarificationContext", "demoMissingFieldClarification",
                             "validateStructuredOutput", "checkClientRecommendationCompletion", "checkRecommendationCompletion",
                             "updateContextAfterResponse", "createRecoveryAction", "requestValidatedModel"):
                pattern = rf"^( *)(?:async )?function {function}\([\s\S]*?^\1\}}"
                self.assertEqual(re.search(pattern, old, re.M)[0], re.search(pattern, new, re.M)[0], function)
            self.assertEqual(new.count('id="demo-scenarios"'), 1)
            self.assertIn('aria-labelledby="demo-scenarios"', new)
            self.assertIn('Quick Demo Scenarios</span>', new)
            self.assertEqual(new.count('class="prompt-button"'), 4)

    def test_hosted_transport_and_error_handling_are_byte_identical(self):
        name = "aiep/site/index.html"
        old, new = self.baseline[name].decode(), self.outputs[name].decode()
        for function in ("callModel", "safeErrorResponse"):
            pattern = rf"^    (?:async )?function {function}\([\s\S]*?^    \}}"
            self.assertEqual(re.search(pattern, old, re.M)[0], re.search(pattern, new, re.M)[0])
        for token in ("localErrorMessage(", "TEST_UPSTREAM_ERROR", "/api/test/", "Bearer "):
            self.assertNotIn(token, new)

    def test_freshness_determinism_and_manifest_hashes(self):
        directory = presentation.demo.ROOT / presentation.OUTPUT_SUBDIR
        self.assertEqual(presentation.demo.parent.check_outputs(self.outputs, directory), [])
        with tempfile.TemporaryDirectory() as temp:
            dest = Path(temp).resolve() / "generated"
            presentation.demo.parent.write_outputs(self.outputs, dest)
            times = {name: (dest / name).stat().st_mtime_ns for name in self.outputs}
            repeated = presentation.render_outputs()
            self.assertEqual(repeated, self.outputs)
            presentation.demo.parent.write_outputs(repeated, dest)
            self.assertEqual(times, {name: (dest / name).stat().st_mtime_ns for name in self.outputs})
        manifest = json.loads(self.outputs["manifest.json"])
        self.assertEqual(set(manifest["outputs"]), set(self.outputs) - {"manifest.json"})
        for key, digest in manifest["outputs"].items():
            self.assertEqual(hashlib.sha256(self.outputs[key]).hexdigest(), digest)
        for key, digest in manifest["sources_sha256"].items():
            self.assertEqual(hashlib.sha256((presentation.demo.ROOT / key).read_bytes()).hexdigest(), digest)
        local = json.loads(self.outputs["local/manifest.json"])
        for key, digest in local["outputs"].items():
            self.assertEqual(hashlib.sha256(self.outputs["local/" + key]).hexdigest(), digest)
