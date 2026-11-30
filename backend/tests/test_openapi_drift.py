"""B08 OpenAPI drift check for every API operation against docs/api/openapi.yaml (EI-SW-2).

The first tests are the CI gate. The rest prove the checker catches each kind
of real divergence on any route, including success response fields and
authentication, ignores the approved non-semantic differences, and keeps its
pending list honest. The last tests check real deposit and transfer responses.
"""

import copy
import importlib.util
from pathlib import Path
from uuid import uuid4

import pytest

yaml = pytest.importorskip("yaml", reason="Install backend[dev] for contract checks.")
TestClient = pytest.importorskip("fastapi.testclient").TestClient
create_app = pytest.importorskip("app.main").create_app

ROOT = Path(__file__).resolve().parents[2]
_spec = importlib.util.spec_from_file_location(
    "check_openapi_drift", ROOT / "scripts" / "check_openapi_drift.py"
)
drift_check = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(drift_check)
Drift = drift_check.Drift

CONTRACT = drift_check.load_contract()
GENERATED = create_app().openapi()
BASELINE = set(drift_check.find_drift(GENERATED, CONTRACT))


def drift_after(change, document="contract"):
    """Apply change to a copy of the contract (or app) and return only the drift it adds."""
    contract, app = copy.deepcopy(CONTRACT), copy.deepcopy(GENERATED)
    change(contract if document == "contract" else app)
    return [item for item in drift_check.find_drift(app, contract) if item not in BASELINE]


def schema(contract, name):
    return contract["components"]["schemas"][name]


# CI gate


def test_app_matches_the_documented_contract():
    new, fixed = drift_check.check(GENERATED, CONTRACT)
    assert not new, "Undocumented API divergence:\n" + "\n".join(map(str, new))
    assert not fixed, (
        "Fixed drift is still in PENDING_CONTRACT_FIXES; remove it:\n"
        + "\n".join(map(str, fixed))
    )


def test_command_line_check_passes(capsys):
    assert drift_check.main() == 0
    assert "OpenAPI drift check passed for all 11 operations." in capsys.readouterr().out


def test_every_operation_is_checked():
    operations = drift_check.operations_of(GENERATED) | drift_check.operations_of(CONTRACT)
    assert len(operations) == 11
    assert ("get", "/transfers/{id}") in operations
    assert ("post", "/transactions/{id}/reverse") in operations


def test_deposit_and_transfer_document_key_header_auth_and_response():
    for path, component in (("/wallets/{id}/deposit", "DepositTransaction"),
                            ("/transfers", "CreatedTransfer")):
        operation = GENERATED["paths"][path]["post"]
        headers = [item for item in operation["parameters"] if item["in"] == "header"]
        assert [(item["name"], item["required"]) for item in headers] == [("Idempotency-Key", True)]
        assert operation["security"] == [{"bearerAuth": []}]
        body = operation["responses"]["201"]["content"]["application/json"]["schema"]
        assert body == {"$ref": f"#/components/schemas/{component}"}


def test_admin_routes_document_dual_auth_and_reversal_idempotency_header():
    schemes = GENERATED["components"]["securitySchemes"]
    assert schemes["bearerAuth"] == {"type": "http", "scheme": "bearer"}
    assert schemes["adminKey"] == {"type": "apiKey", "in": "header", "name": "X-Admin-Key"}

    reconcile_op = GENERATED["paths"]["/admin/reconcile"]["get"]
    assert reconcile_op["operationId"] == "reconcile"
    assert reconcile_op["security"] == [{"bearerAuth": [], "adminKey": []}]

    reverse_op = GENERATED["paths"]["/transactions/{id}/reverse"]["post"]
    assert reverse_op["security"] == [{"bearerAuth": [], "adminKey": []}]
    headers = [item for item in reverse_op["parameters"] if item["in"] == "header"]
    assert [(item["name"], item["required"]) for item in headers] == [("Idempotency-Key", True)]


# Routes: undocumented or missing


def test_route_the_contract_does_not_document_is_drift():
    def change(app):
        app["paths"]["/debug"] = {"get": {"operationId": "debug", "responses": {"200": {}}}}

    assert drift_after(change, "app") == [
        Drift("get", "/debug", "missing", "operation is not in the contract")
    ]


def test_documented_route_the_app_does_not_serve_is_drift():
    def change(app):
        del app["paths"]["/wallets/{id}/transactions"]

    assert drift_after(change, "app") == [
        Drift("get", "/wallets/{id}/transactions", "missing", "operation is not in the app")
    ]


# Operation details on any route


def test_renamed_operation_id_is_drift():
    def change(contract):
        contract["paths"]["/wallets"]["get"]["operationId"] = "allWallets"

    assert drift_after(change) == [
        Drift("get", "/wallets", "operationId", "app 'listWallets', contract 'allWallets'")
    ]


def test_status_the_contract_does_not_list_is_drift():
    def change(contract):
        del contract["paths"]["/transfers"]["post"]["responses"]["404"]

    assert drift_after(change) == [
        Drift("post", "/transfers", "responses", "undocumented status ['404']")
    ]


def test_different_success_status_is_drift():
    def change(contract):
        responses = contract["paths"]["/users"]["post"]["responses"]
        responses["200"] = responses.pop("201")

    assert Drift("post", "/users", "success", "app 201, contract 200") in drift_after(change)


@pytest.mark.parametrize(
    ("method", "path"),
    [("post", "/wallets/{id}/deposit"), ("get", "/wallets"), ("get", "/transfers/{id}")],
)
def test_missing_authentication_declaration_is_drift(method, path):
    def change(app):
        app["paths"][path][method]["security"] = []

    assert drift_after(change, "app") == [
        Drift(method, path, "security", "app [], contract ['bearerAuth']")
    ]


def test_missing_and_optional_parameters_are_drift():
    def add_query(contract):
        contract["paths"]["/transfers"]["post"]["parameters"].append(
            {"name": "dry_run", "in": "query", "required": False, "schema": {"type": "boolean"}}
        )

    def optional_key(contract):
        contract["components"]["parameters"]["IdempotencyKey"]["required"] = False

    assert drift_after(add_query) == [
        Drift("post", "/transfers", "parameters", "missing query 'dry_run'")
    ]
    assert set(drift_after(optional_key)) == {
        Drift(
            "post", path, "parameters",
            "header 'idempotency-key' required app True, contract False",
        )
        for path in ("/transfers", "/wallets/{id}/deposit", "/transactions/{id}/reverse")
    }


# Request bodies


@pytest.mark.parametrize(
    ("change", "expected"),
    [
        (
            lambda body: body["properties"].pop("description"),
            "field 'description' only in the app",
        ),
        (
            lambda body: body["properties"].update(memo={"type": "string"}),
            "field 'memo' only in the contract",
        ),
        (
            lambda body: body["required"].remove("currency"),
            (
                "required app ['amount_minor', 'currency', 'from_wallet_id', 'to_wallet_id'], "
                "contract ['amount_minor', 'from_wallet_id', 'to_wallet_id']"
            ),
        ),
        (
            lambda body: body.update(additionalProperties=True),
            "unknown-field policy differs",
        ),
        (
            lambda body: body["properties"]["description"].update(maxLength=100),
            (
                "field 'description' app {'type': 'string', 'maxLength': 200}, "
                "contract {'type': 'string', 'maxLength': 100}"
            ),
        ),
    ],
)
def test_request_body_changes_are_drift(change, expected):
    assert drift_after(lambda contract: change(schema(contract, "TransferRequest"))) == [
        Drift("post", "/transfers", "requestBody", expected)
    ]


def test_wallet_id_without_the_v4_rule_is_drift():
    def change(contract):
        del schema(contract, "ResourceId")["pattern"]

    details = {item.detail for item in drift_after(change) if item.path == "/transfers"}
    assert details == {
        (
            f"field '{field}' app {{'type': 'string', 'format': 'uuid4'}}, "
            "contract {'type': 'string', 'format': 'uuid'}"
        )
        for field in ("from_wallet_id", "to_wallet_id")
    }


# Success response bodies


def test_response_field_changing_type_is_drift_on_every_route_using_it():
    def change(contract):
        schema(contract, "Transfer")["properties"]["amount_minor"] = {"type": "string"}

    assert set(drift_after(change)) == {
        Drift("post", "/transfers", "response",
              "201: amount_minor type app 'integer', contract 'string'"),
        Drift("get", "/transfers/{id}", "response",
              "200: amount_minor type app 'integer', contract 'string'"),
    }


def test_response_field_missing_or_extra_is_drift():
    def change(contract):
        wallet = schema(contract, "Wallet")["properties"]
        wallet.pop("balance_minor")
        wallet["nickname"] = {"type": "string"}

    found = {(item.method, item.path, item.detail) for item in drift_after(change)}
    for method, path, code, prefix in (
        ("post", "/wallets", "201", ""),
        ("get", "/wallets/{id}", "200", ""),
        ("get", "/wallets", "200", "wallets[]."),
    ):
        assert (method, path, f"{code}: field '{prefix}balance_minor' only in the app") in found
        assert (method, path, f"{code}: field '{prefix}nickname' only in the contract") in found


def test_nested_array_item_field_changing_type_is_drift():
    def change(contract):
        schema(contract, "Entry")["properties"]["amount_minor"] = {"type": "string"}
        schema(contract, "HistoryEntry")["properties"]["amount_minor"] = {"type": "string"}

    paths = {item.path for item in drift_after(change)}
    assert {"/wallets/{id}/deposit", "/transactions/{id}/reverse",
            "/wallets/{id}/transactions"} <= paths
    assert Drift(
        "post", "/wallets/{id}/deposit", "response",
        "201: entries[].amount_minor type app 'integer', contract 'string'",
    ) in drift_after(change)


def test_response_field_nullability_change_is_drift():
    def change(contract):
        schema(contract, "Transfer")["properties"]["description"].pop("nullable")

    assert Drift(
        "post", "/transfers", "response",
        "201: description nullable app True, contract False",
    ) in drift_after(change)


def test_route_without_a_response_schema_is_drift():
    def change(app):
        app["paths"]["/transfers"]["post"]["responses"]["201"]["content"] = {
            "application/json": {"schema": {}}
        }

    assert drift_after(change, "app") == [
        Drift("post", "/transfers", "response", "201: only the contract documents a JSON body")
    ]


def test_new_drift_fails_the_command(monkeypatch, capsys):
    contract = copy.deepcopy(CONTRACT)
    contract["paths"]["/transfers"]["post"]["operationId"] = "sendMoney"
    monkeypatch.setattr(drift_check, "load_contract", lambda: contract)

    assert drift_check.main() == 1
    assert "DRIFT    POST /transfers: operationId" in capsys.readouterr().out


# Approved, non-semantic differences are ignored


def test_wording_examples_and_tags_are_not_drift():
    def change(contract):
        operation = contract["paths"]["/transfers"]["post"]
        operation["summary"] = "Different words"
        operation["description"] = "Different words"
        operation["tags"] = ["other"]
        operation["requestBody"]["content"]["application/json"]["example"] = {}
        schema(contract, "TransferRequest")["properties"]["description"]["description"] = "Memo"

    assert drift_after(change) == []


def test_statuses_only_the_contract_lists_are_not_drift():
    def change(contract):
        contract["paths"]["/transfers"]["post"]["responses"]["429"] = {"description": "Slow down"}

    assert drift_after(change) == []


def test_response_formats_enums_required_and_limits_are_not_drift():
    def change(contract):
        transfer = schema(contract, "Transfer")
        transfer["properties"]["created_at"].pop("format")
        transfer["properties"]["type"]["enum"] = ["TRANSFER", "OTHER"]
        transfer["required"] = ["id"]
        schema(contract, "Amount")["maximum"] = 5

    assert [item for item in drift_after(change) if item.kind == "response"] == []


# The pending list only shrinks


def test_pending_fixes_never_cover_deposit_or_transfer():
    covered = {item.path for item in drift_check.PENDING_CONTRACT_FIXES}
    assert covered.isdisjoint({"/wallets/{id}/deposit", "/transfers"})


def test_a_fixed_pending_entry_fails_until_removed(monkeypatch):
    stale = Drift("get", "/health", "security", "already fixed")
    monkeypatch.setattr(drift_check, "PENDING_CONTRACT_FIXES",
                        drift_check.PENDING_CONTRACT_FIXES | {stale})

    _, fixed = drift_check.check(GENERATED, CONTRACT)

    assert fixed == [stale]
    assert drift_check.main() == 1


def test_every_pending_entry_still_occurs():
    assert drift_check.PENDING_CONTRACT_FIXES <= BASELINE


# Runtime: real responses match the documented schemas


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "drift.sqlite3"))
    monkeypatch.setenv("ADMIN_TOKEN", "drift-admin-token")
    monkeypatch.setenv("ADMIN_KEY", "drift-admin-key")
    with TestClient(create_app()) as client:
        yield client


def validate(instance, schema_name):
    validator_class = pytest.importorskip("openapi_schema_validator").OAS30Validator
    full = {**CONTRACT["components"]["schemas"][schema_name], "components": CONTRACT["components"]}
    validator_class(full).validate(instance)


def test_deposit_and_transfer_responses_match_the_contract_schemas(client):
    users = []
    for name in ("alice", "bob"):
        token = client.post("/users", json={"name": name, "email": f"{name}@example.test"})
        auth = {"Authorization": f"Bearer {token.json()['token']}"}
        wallet = client.post("/wallets", json={"currency": "INR"}, headers=auth).json()["id"]
        users.append((auth, wallet))
    (alice, alice_inr), (_, bob_inr) = users

    deposit = client.post(
        f"/wallets/{alice_inr}/deposit",
        json={"amount_minor": 500},
        headers={**alice, "Idempotency-Key": str(uuid4())},
    )
    transfer = client.post(
        "/transfers",
        json={"from_wallet_id": alice_inr, "to_wallet_id": bob_inr, "amount_minor": 200,
              "currency": "INR", "description": "Lunch"},
        headers={**alice, "Idempotency-Key": str(uuid4())},
    )

    assert (deposit.status_code, transfer.status_code) == (201, 201)
    validate(deposit.json(), "Transaction")
    validate(transfer.json(), "Transfer")


def test_documented_required_header_still_gives_400_when_missing(client):
    response = client.post(
        f"/wallets/{uuid4()}/deposit",
        json={"amount_minor": 1},
        headers={"Authorization": "Bearer unknown"},
    )
    assert response.status_code == 401
    token = client.post("/users", json={"name": "carol", "email": "carol@example.test"})
    response = client.post(
        f"/wallets/{uuid4()}/deposit",
        json={"amount_minor": 1},
        headers={"Authorization": f"Bearer {token.json()['token']}"},
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "IDEMPOTENCY_KEY_MISSING"


def test_admin_routes_runtime_contract_and_missing_key_400(client):
    admin_headers = {
        "Authorization": "Bearer drift-admin-token",
        "X-Admin-Key": "drift-admin-key",
    }
    reconcile_response = client.get("/admin/reconcile", headers=admin_headers)
    assert reconcile_response.status_code == 200
    validate(reconcile_response.json(), "Reconciliation")

    unauth_response = client.post(
        f"/transactions/{uuid4()}/reverse",
        headers={"Authorization": "Bearer unknown"},
    )
    assert unauth_response.status_code == 401

    missing_key_response = client.post(
        f"/transactions/{uuid4()}/reverse",
        headers=admin_headers,
    )
    assert missing_key_response.status_code == 400
    assert missing_key_response.json()["error"]["code"] == "IDEMPOTENCY_KEY_MISSING"
