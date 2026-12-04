"""Stage 3 system test for FR-1 through FR-5 on a fresh SQLite database."""

import os
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest

TestClient = pytest.importorskip("fastapi.testclient", reason="Install .[dev] for API tests.").TestClient
create_app = pytest.importorskip("app.main", reason="Install the backend package.").create_app


def register_wallet(client, name):
    response = client.post("/users", json={"name": name, "email": f"{name}@example.test"})
    assert response.status_code == 201
    auth = {"Authorization": "Bearer " + response.json()["token"]}
    response = client.post("/wallets", headers=auth, json={"currency": "INR"})
    assert response.status_code == 201
    assert response.json()["balance_minor"] == 0
    return auth, response.json()["id"]


@pytest.mark.usefixtures("api_environment")
def test_wallet_lifecycle_from_deposit_to_reconciliation():
    admin = {
        "Authorization": "Bearer " + os.environ["ADMIN_TOKEN"],
        "X-Admin-Key": os.environ["ADMIN_KEY"],
    }
    with TestClient(create_app()) as client:
        sender_auth, sender = register_wallet(client, "sender")
        receiver_auth, receiver = register_wallet(client, "receiver")
        assert client.get(f"/wallets/{sender}", headers=receiver_auth).status_code == 403

        deposit = client.post(
            f"/wallets/{sender}/deposit",
            json={"amount_minor": 1_000},
            headers={**sender_auth, "Idempotency-Key": "opening-deposit"},
        )
        assert deposit.status_code == 201
        transfer = {
            "from_wallet_id": sender,
            "to_wallet_id": receiver,
            "amount_minor": 250,
            "currency": "INR",
        }
        start = Barrier(2, timeout=5)

        def send():
            start.wait()
            return client.post(
                "/transfers", json=transfer, headers={**sender_auth, "Idempotency-Key": "send-once"}
            )

        with ThreadPoolExecutor(max_workers=2) as pool:
            first_job, second_job = pool.submit(send), pool.submit(send)
            first, second = first_job.result(), second_job.result()
        assert (first.status_code, second.status_code) == (201, 201)
        assert first.json() == second.json()
        assert {first.headers["Idempotent-Replayed"], second.headers["Idempotent-Replayed"]} == {
            "false", "true",
        }
        transfer_id = first.json()["id"]
        assert client.get(f"/wallets/{sender}", headers=sender_auth).json()["balance_minor"] == 750
        balance = client.get(f"/wallets/{receiver}", headers=receiver_auth).json()["balance_minor"]
        assert balance == 250

        reversal_path = f"/transactions/{transfer_id}/reverse"
        reversal = client.post(reversal_path, json={}, headers={**admin, "Idempotency-Key": "undo"})
        assert reversal.status_code == 201
        assert reversal.json()["reverses_txn_id"] == transfer_id

        history = client.get(f"/wallets/{sender}/transactions", headers=sender_auth)
        assert history.status_code == 200
        entries = [
            (entry["type"], entry["direction"], entry["amount_minor"])
            for entry in history.json()["entries"]
        ]
        assert entries == [
            ("REVERSAL", "CREDIT", 250),
            ("TRANSFER", "DEBIT", 250),
            ("DEPOSIT", "CREDIT", 1_000),
        ]
        assert client.get(f"/wallets/{sender}", headers=sender_auth).json()["balance_minor"] == 1_000
        balance = client.get(f"/wallets/{receiver}", headers=receiver_auth).json()["balance_minor"]
        assert balance == 0

        reconciliation = client.get("/admin/reconcile", headers=admin)
        assert reconciliation.status_code == 200
        report = reconciliation.json()
        assert report["ok"] is True and report["mismatches"] == []
        assert len(report["checks"]) == 4 and all(report["checks"].values())
