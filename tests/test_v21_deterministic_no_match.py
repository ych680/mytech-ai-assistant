import json
import unittest

from tools import build_v21_deterministic_no_match as repair


class NoMatchGraphTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = json.loads((repair.base.ROOT / repair.base.REFERENCE).read_bytes())
        cls.graph = repair.patch_graph(cls.source)

    def test_exact_graph_edits(self):
        self.assertEqual(repair.base.semantic_diff(self.source, self.graph), [
            {"op": "add", "path": "/edges/18"},
            {"op": "replace", "path": "/nodes/3/inputs/2/value"},
            {"op": "add", "path": "/nodes/3/outputs/11"},
            {"op": "add", "path": "/nodes/3/outputs/12"},
            {"op": "add", "path": "/nodes/8/inputs/0/value/1"},
            {"op": "add", "path": "/nodes/20"},
        ])
        self.assertEqual(self.graph, repair.patch_graph(self.source))
        self.assertEqual(repair.base.sync.check_workflow_inputs(self.graph), [])

    def test_native_router_has_one_target_per_branch_and_no_merge(self):
        graph = self.graph
        nodes = {n["nodeId"]: n for n in graph["nodes"]}
        for node_id, node in nodes.items():
            if node["flowNodeType"] != "ifElseNode":
                continue
            conditions = repair.base.field(graph, node_id, "ifElseList")["value"]
            handles = ["IF", *[f"ELSE IF {i}" for i in range(1, len(conditions))], "ELSE"]
            self.assertCountEqual([e["sourceHandle"] for e in graph["edges"] if e["source"] == node_id],
                                  [node_id + "-source-" + h for h in handles])
        visited = set()

        def walk(node_id):
            self.assertNotIn(node_id, visited)
            visited.add(node_id)
            for edge in graph["edges"]:
                if edge["source"] == node_id:
                    self.assertEqual(edge["targetHandle"], edge["target"] + "-target-left")
                    walk(edge["target"])

        walk("448745")
        self.assertEqual(visited, nodes.keys() - {"userGuide"})
        self.assertEqual(repair.base.field(graph, repair.REPLY, "text")["value"],
                         [repair.STATE, "phaseDJson"])

    def test_generated_code_reuses_original_implementations(self):
        code = repair.base.field(self.graph, repair.STATE, "code")["value"]
        for node_id, name in [(repair.STATE, "normalizeSchoolState"),
                              (repair.base.sync.VALIDATOR_ID, "validateSchoolResponse")]:
            original = repair.base.field(self.source, node_id, "code")["value"]
            self.assertIn(original.replace("function main(", "function " + name + "("), code)

    def test_private_build_rejects_unverified_bytes_and_catalogue_drift(self):
        with self.assertRaisesRegex(ValueError, "fingerprint"):
            repair.render(b"{}")
        graph = json.loads(json.dumps(self.source))
        code = repair.base.field(graph, repair.base.sync.VALIDATOR_ID, "code")
        code["value"] = code["value"].replace('"id":"AUD-001"', '"id":"AUD-002"')
        with self.assertRaisesRegex(ValueError, "catalogue"):
            repair.patch_graph(graph)
