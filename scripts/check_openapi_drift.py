"""B08 OpenAPI drift check: every API operation against docs/api/openapi.yaml (EI-SW-2).

Compares every operation in the contract and every operation FastAPI
generates from create_app(), and reports real divergence:

- an operation the app serves that the contract does not document, or the
  other way round
- a different operationId or success status
- a status code the app declares but the contract does not
- different security schemes, such as a missing bearer token or X-Admin-Key
- missing or extra path, query or header parameters, or a different required flag
- a request body whose fields, required fields, unknown-field policy, types,
  enums or limits differ
- a success response body whose fields, types or nullability differ,
  including fields of nested objects and array items

Approved, non-semantic differences are ignored on purpose:

- titles, summaries, descriptions, examples and tags
- FastAPI's generated 422 schema; the contract's shared error responses
- statuses the contract lists but FastAPI cannot see because middleware or
  shared handlers return them (for example 401, 413, 500 and 503)
- response headers; on response fields, formats (such as `uuid`), enums,
  required lists and length or range limits, because response models often
  declare plain types and defaults while the runtime tests check the values
- `anyOf: [X, null]` versus OpenAPI 3.0 `nullable: true`, `1.0` versus `1`
- Pydantic's `uuid4` format versus the contract's `uuid` plus the v4 pattern
- integer formats such as `int64`, and `additionalProperties` on responses

PENDING_CONTRACT_FIXES lists drift that is already known and scheduled to be
fixed. The check fails on any other drift, and also when a listed item no
longer occurs, so the list only shrinks: delete an entry in the same change
that fixes it.

Usage: python scripts/check_openapi_drift.py
"""

import sys
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC_PATH = ROOT / "docs" / "api" / "openapi.yaml"
METHODS = ("get", "post", "put", "patch", "delete")
SCHEMA_KEYS = ("type", "enum", "minimum", "maximum", "minLength", "maxLength", "pattern")
UUID4_PATTERN = (
    "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$"
)


@dataclass(frozen=True, order=True)
class Drift:
    method: str
    path: str
    kind: str
    detail: str

    def __str__(self) -> str:
        return f"{self.method.upper()} {self.path}: {self.kind}: {self.detail}"


# Known drift with a fix already scheduled. Remove each entry in the change that fixes it.
PENDING_CONTRACT_FIXES = frozenset({
    Drift("get", "/health", "operationId", "app 'health_health_get', contract 'health'"),
    Drift("get", "/admin/reconcile", "operationId",
          "app 'reconcile_ledger_admin_reconcile_get', contract 'reconcile'"),
    Drift("get", "/admin/reconcile", "security", "app [], contract ['adminKey', 'bearerAuth']"),
    Drift("post", "/transactions/{id}/reverse", "security",
          "app [], contract ['adminKey', 'bearerAuth']"),
    Drift("post", "/transactions/{id}/reverse", "parameters", "missing header 'idempotency-key'"),
    *(
        Drift("get", "/admin/reconcile", "response",
              f"200: field 'mismatches[].{name}' only in the contract")
        for name in ("actual", "check", "currency", "expected", "txn_id", "wallet_id")
    ),
})


def load_contract(path: Path = SPEC_PATH) -> dict:
    import yaml

    return yaml.safe_load(path.read_text(encoding="utf-8"))


def generated_contract() -> dict:
    sys.path.insert(0, str(ROOT / "backend"))
    from app.main import create_app

    return create_app().openapi()


def operations_of(document: dict) -> set[tuple[str, str]]:
    return {
        (method, path)
        for path, operations in document.get("paths", {}).items()
        for method in METHODS
        if method in operations
    }


def _resolve(document: dict, node):
    while isinstance(node, dict) and "$ref" in node:
        target = document
        for part in node["$ref"].removeprefix("#/").split("/"):
            target = target[part]
        node = target
    return node


def _without_null(document: dict, schema) -> tuple[dict, bool]:
    """Unwrap `anyOf: [X, null]` or `nullable: true`; return the schema and whether null is allowed."""
    schema = _resolve(document, schema) or {}
    nullable = bool(schema.get("nullable"))
    options = schema.get("anyOf")
    if options:
        non_null = [option for option in options if option.get("type") != "null"]
        if len(non_null) == 1:
            nullable = nullable or len(non_null) < len(options)
            rest = {key: value for key, value in schema.items() if key != "anyOf"}
            schema = {**rest, **_resolve(document, non_null[0])}
            nullable = nullable or bool(schema.get("nullable"))
    return schema, nullable


def _normalize_schema(document: dict, schema) -> dict:
    """Reduce a request field's schema to what changes the requests it accepts."""
    schema, _ = _without_null(document, schema)
    normalized = {}
    for key in SCHEMA_KEYS:
        if key in schema:
            value = schema[key]
            if isinstance(value, float) and value.is_integer():
                value = int(value)
            normalized[key] = value
    # Pydantic's UUID4 checks the version at runtime; the contract spells it as a pattern.
    if schema.get("format") == "uuid4" or (
        schema.get("format") == "uuid" and normalized.get("pattern") == UUID4_PATTERN
    ):
        normalized.pop("pattern", None)
        normalized["format"] = "uuid4"
    elif schema.get("format") == "uuid":
        normalized["format"] = "uuid"
    return normalized


def _response_shape(document: dict, schema, depth: int = 0):
    """Reduce a response schema to field names, types and nullability, recursively."""
    schema, nullable = _without_null(document, schema)
    kind = schema.get("type") or ("object" if "properties" in schema else None)
    shape: dict = {"type": kind, "nullable": nullable}
    if depth > 8:
        return shape
    if kind == "object":
        shape["properties"] = {
            name: _response_shape(document, field, depth + 1)
            for name, field in schema.get("properties", {}).items()
        }
    elif kind == "array":
        shape["items"] = _response_shape(document, schema.get("items", {}), depth + 1)
    return shape


def _shape_differences(app: dict, contract: dict, where: str = "") -> list[str]:
    """Describe each difference; `where` is the field path such as `entries[].wallet_id`."""
    label = where or "body"
    differences = [
        f"{label} {key} app {app.get(key)!r}, contract {contract.get(key)!r}"
        for key in ("type", "nullable")
        if app.get(key) != contract.get(key)
    ]
    if app.get("type") == contract.get("type") == "object":
        mine, theirs = app["properties"], contract["properties"]
        prefix = f"{where}." if where else ""
        for name in sorted(set(mine) ^ set(theirs)):
            side = "app" if name in mine else "contract"
            differences.append(f"field '{prefix}{name}' only in the {side}")
        for name in sorted(set(mine) & set(theirs)):
            differences += _shape_differences(mine[name], theirs[name], f"{prefix}{name}")
    if app.get("type") == contract.get("type") == "array":
        differences += _shape_differences(app["items"], contract["items"], f"{where}[]")
    return differences


def _parameters(document: dict, operation: dict) -> dict[tuple[str, str], bool]:
    found = {}
    for parameter in operation.get("parameters", []):
        parameter = _resolve(document, parameter)
        name = parameter["name"].lower() if parameter["in"] == "header" else parameter["name"]
        found[(parameter["in"], name)] = bool(parameter.get("required", False))
    return found


def _json_schema(document: dict, holder) -> dict | None:
    holder = _resolve(document, holder)
    if not holder:
        return None
    # FastAPI writes an empty schema when a route declares no response model.
    return holder.get("content", {}).get("application/json", {}).get("schema") or None


def _body_schema(document: dict, operation: dict) -> dict | None:
    schema = _json_schema(document, operation.get("requestBody"))
    return None if schema is None else _without_null(document, schema)[0]


def _compare_bodies(method, path, app, app_doc, contract, contract_doc) -> list[Drift]:
    drift = []
    if (app is None) != (contract is None):
        side = "app" if app is not None else "contract"
        return [Drift(method, path, "requestBody", f"only the {side} has a JSON body")]
    if app is None:
        return []
    app_fields, contract_fields = app.get("properties", {}), contract.get("properties", {})
    for name in sorted(set(app_fields) ^ set(contract_fields)):
        side = "app" if name in app_fields else "contract"
        drift.append(Drift(method, path, "requestBody", f"field '{name}' only in the {side}"))
    if set(app.get("required", [])) != set(contract.get("required", [])):
        drift.append(Drift(
            method, path, "requestBody",
            f"required app {sorted(app.get('required', []))}, "
            f"contract {sorted(contract.get('required', []))}",
        ))
    if app.get("additionalProperties") is not contract.get("additionalProperties"):
        drift.append(Drift(method, path, "requestBody", "unknown-field policy differs"))
    for name in sorted(set(app_fields) & set(contract_fields)):
        mine = _normalize_schema(app_doc, app_fields[name])
        theirs = _normalize_schema(contract_doc, contract_fields[name])
        if mine != theirs:
            drift.append(Drift(
                method, path, "requestBody", f"field '{name}' app {mine}, contract {theirs}"
            ))
    return drift


def _success(operation: dict) -> str | None:
    codes = sorted(code for code in operation.get("responses", {}) if code.startswith("2"))
    return codes[0] if codes else None


def _compare_success_body(method, path, app, app_doc, contract, contract_doc) -> list[Drift]:
    code = _success(contract)
    if code is None or _success(app) != code:
        return []  # Already reported as a success-status difference.
    mine = _json_schema(app_doc, app["responses"][code])
    theirs = _json_schema(contract_doc, contract["responses"][code])
    if (mine is None) != (theirs is None):
        side = "app" if mine is not None else "contract"
        return [Drift(method, path, "response", f"{code}: only the {side} documents a JSON body")]
    if mine is None:
        return []
    return [
        Drift(method, path, "response", f"{code}: {difference}")
        for difference in _shape_differences(
            _response_shape(app_doc, mine), _response_shape(contract_doc, theirs)
        )
    ]


def _compare_operation(method, path, app, app_doc, contract, contract_doc) -> list[Drift]:
    drift = []
    if app.get("operationId") != contract.get("operationId"):
        drift.append(Drift(
            method, path, "operationId",
            f"app '{app.get('operationId')}', contract '{contract.get('operationId')}'",
        ))
    if _success(app) != _success(contract):
        drift.append(Drift(
            method, path, "success", f"app {_success(app)}, contract {_success(contract)}"
        ))
    extra = sorted(set(app.get("responses", {})) - set(contract.get("responses", {})))
    if extra:
        drift.append(Drift(method, path, "responses", f"undocumented status {extra}"))
    app_security = sorted({name for item in app.get("security", []) for name in item})
    contract_security = sorted({name for item in contract.get("security", []) for name in item})
    if app_security != contract_security:
        drift.append(Drift(
            method, path, "security", f"app {app_security}, contract {contract_security}"
        ))
    mine, theirs = _parameters(app_doc, app), _parameters(contract_doc, contract)
    for location, name in sorted(set(theirs) - set(mine)):
        drift.append(Drift(method, path, "parameters", f"missing {location} '{name}'"))
    for location, name in sorted(set(mine) - set(theirs)):
        drift.append(Drift(method, path, "parameters", f"extra {location} '{name}'"))
    for key in sorted(set(mine) & set(theirs)):
        if mine[key] != theirs[key]:
            drift.append(Drift(
                method, path, "parameters",
                f"{key[0]} '{key[1]}' required app {mine[key]}, contract {theirs[key]}",
            ))
    drift += _compare_bodies(
        method, path, _body_schema(app_doc, app), app_doc,
        _body_schema(contract_doc, contract), contract_doc,
    )
    return drift + _compare_success_body(method, path, app, app_doc, contract, contract_doc)


def find_drift(app_doc: dict, contract_doc: dict, operations=None) -> list[Drift]:
    """Return the divergence between app and contract, for every operation by default."""
    if operations is None:
        operations = operations_of(app_doc) | operations_of(contract_doc)
    drift: list[Drift] = []
    for method, path in sorted(operations):
        app = app_doc.get("paths", {}).get(path, {}).get(method)
        contract = contract_doc.get("paths", {}).get(path, {}).get(method)
        if app is None or contract is None:
            side = "app" if app is None else "contract"
            drift.append(Drift(method, path, "missing", f"operation is not in the {side}"))
            continue
        drift += _compare_operation(method, path, app, app_doc, contract, contract_doc)
    return sorted(drift)


def check(app_doc: dict, contract_doc: dict) -> tuple[list[Drift], list[Drift]]:
    """Return (drift not yet known, known entries that no longer occur)."""
    drift = find_drift(app_doc, contract_doc)
    new = [item for item in drift if item not in PENDING_CONTRACT_FIXES]
    fixed = sorted(item for item in PENDING_CONTRACT_FIXES if item not in drift)
    return new, fixed


def main() -> int:
    app_doc, contract_doc = generated_contract(), load_contract()
    new, fixed = check(app_doc, contract_doc)
    for item in sorted(PENDING_CONTRACT_FIXES - set(fixed)):
        print(f"pending  {item}")
    for item in new:
        print(f"DRIFT    {item}")
    for item in fixed:
        print(f"FIXED    {item}: remove it from PENDING_CONTRACT_FIXES")
    if new or fixed:
        return 1
    count = len(operations_of(app_doc) | operations_of(contract_doc))
    print(f"OpenAPI drift check passed for all {count} operations.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
