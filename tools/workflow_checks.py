"""Validate references and public export hygiene before writing deployable assets."""
import re

SENSITIVE_FIELDS = {"apikey", "accesstoken", "refreshtoken", "apitoken", "authorization", "proxyauthorization",
                    "password", "secret", "secretkey", "clientsecret", "privatekey", "token", "credential", "credentials"}


def scan_credentials(text):
    """Return rule names/line numbers only; never return matched values.

    Only public candidate sources are scanned. Environment files are never read.
    This is a bounded accidental-embedding check, not a proof of all secret types.
    """
    rules = {
        "provider-token": r"\b(?:openapi-|sk-|tp-live-|ghp_|github_pat_)[A-Za-z0-9_-]{16,}",
        "private-key": r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----",
        "literal-credential": r'''(?i)(?:api[_-]?key|access[_-]?token|secret|password|authorization)["']?\s*[=:]\s*["'][^"'\r\n]{8,}["']''',
        "url-credential": r"https?://[^\s/\"'<>]+:[^\s/\"'<>]+@",
        "aws-access-key": r"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b",
        "jwt": r"\beyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+",
    }
    return [(name, text.count("\n", 0, match.start()) + 1)
            for name, pattern in rules.items() for match in re.finditer(pattern, text)]


def sensitive_paths(value, path=""):
    """Only paths are returned; never include matched values in diagnostics."""
    hits = []
    normalize = lambda key: str(key).replace("_", "").replace("-", "").lower()
    populated = lambda item: item not in (None, "", [], {})
    if isinstance(value, dict):
        for key, item in value.items():
            if normalize(key) in SENSITIVE_FIELDS and populated(item):
                hits.append(path + "/" + key)
            hits.extend(sensitive_paths(item, path + "/" + key))
        if normalize(value.get("key", "")) in SENSITIVE_FIELDS and populated(value.get("value")):
            hits.append(path + "/value")
    elif isinstance(value, list):
        for index, item in enumerate(value):
            hits.extend(sensitive_paths(item, path + "/" + str(index)))
    return hits


def check_workflow_inputs(workflow):
    """Check exported required inputs/references, without claiming runtime import compatibility.

    Portable model/dataset selections and the runtime start input are intentional
    exceptions. They still need account configuration or FastGPT runtime data.
    Native condition/update references and prompt interpolation are checked too.
    """
    errors = []
    nodes = {node["nodeId"]: node for node in workflow["nodes"]}
    if len(nodes) != len(workflow["nodes"]):
        errors.append("workflow: duplicate node IDs")
    variables = {item["key"]: item for item in workflow["chatConfig"]["variables"]}
    if len(variables) != len(workflow["chatConfig"]["variables"]):
        errors.append("workflow: duplicate global variable keys")

    def reference_type(value, path):
        source, identifier = value
        if source == "VARIABLE_NODE_ID":
            output = variables.get(identifier)
        else:
            output = next((item for item in nodes.get(source, {}).get("outputs", [])
                           if item["id"] == identifier), None)
            # Working Current binds optional file inputs to this FastGPT runtime
            # output even though the exported start node lists only userChatInput.
            if output is None and nodes.get(source, {}).get("flowNodeType") == "workflowStart" and identifier == "userFiles":
                return "arrayString"
        if output is None:
            errors.append(f"{path}: unresolved reference {source}.{identifier}")
            return None
        return output.get("valueType")

    def nested_references(value, path, required_reference=False):
        if isinstance(value, list):
            pair = len(value) == 2 and all(isinstance(item, str) for item in value)
            if pair and (required_reference or value[0] in nodes or value[0] == "VARIABLE_NODE_ID"):
                reference_type(value, path)
            else:
                for index, item in enumerate(value):
                    nested_references(item, f"{path}[{index}]", required_reference)
        elif isinstance(value, dict):
            for key, item in value.items():
                nested_references(item, f"{path}.{key}", key == "variable" or (key == "value" and value.get("renderType") == "reference"))
        elif isinstance(value, str):
            for source, identifier in re.findall(r"\{\{\$([^.$]+)\.([^$]+)\$\}\}", value):
                reference_type([source, identifier], path)

    for node in workflow["nodes"]:
        inputs = node.get("inputs", [])
        if len({item["key"] for item in inputs}) != len(inputs):
            errors.append(f"{node['nodeId']}: duplicate input keys")
        outputs = node.get("outputs", [])
        if len({item["id"] for item in outputs}) != len(outputs):
            errors.append(f"{node['nodeId']}: duplicate output IDs")
        for field in inputs:
            key, value = field["key"], field.get("value")
            path = f"{node['nodeId']}.{key}"
            runtime_input = node["flowNodeType"] == "workflowStart" and key == "userChatInput"
            render_types = field.get("renderTypeList", [])
            manual_binding = ((key == "datasets" and (field.get("selectedType") == "selectDataset" or "selectDataset" in render_types))
                              or (key in ("model", "modelId") and (
                                  field.get("selectedType") in ("selectLLMModel", "settingLLMModel")
                                  or any(kind in render_types for kind in ("selectLLMModel", "settingLLMModel")))))
            missing = value is None or value == "" or value == []
            if field.get("required") and missing and not (runtime_input or manual_binding):
                errors.append(f"{path}: required input is unbound")
            native_reference = field.get("selectedType") == "reference" or (
                "selectedType" not in field and "reference" in render_types and isinstance(value, list) and key != "datasets")
            if native_reference and not missing:
                references = [value] if (isinstance(value, list) and len(value) == 2
                                         and all(isinstance(part, str) for part in value)) else value
                if not isinstance(references, list) or not references:
                    errors.append(f"{path}: invalid reference value")
                    continue
                for reference in references:
                    if not (isinstance(reference, list) and len(reference) == 2
                            and all(isinstance(part, str) for part in reference)):
                        errors.append(f"{path}: invalid reference pair")
                        continue
                    actual_type = reference_type(reference, path)
                    expected_type = field.get("valueType")
                    allowed = {expected_type, "any"}
                    if isinstance(expected_type, str) and expected_type.startswith("array"):
                        allowed.add(expected_type[5:].lower())
                    if actual_type and expected_type != "any" and actual_type not in allowed:
                        errors.append(f"{path}: reference type {actual_type} does not match {expected_type}")
            if key != "code":
                nested_references(value, path)
    for edge in workflow["edges"]:
        if edge["source"] not in nodes or edge["target"] not in nodes:
            errors.append("workflow: unresolved edge endpoint")
        if not edge["sourceHandle"].startswith(edge["source"] + "-source-") or edge["targetHandle"] != edge["target"] + "-target-left":
            errors.append("workflow: edge handle does not match endpoint")
    return errors
