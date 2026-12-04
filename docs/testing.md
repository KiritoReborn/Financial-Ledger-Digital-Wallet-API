# Stage 3 testing report

Financial Ledger & Digital Wallet API · 4 December 2026

## Testing plan

The target is the FastAPI application and its SQLite ledger, with supplementary checks for the React frontend and the Project 2 skill. Use Python 3.11 and Node 24. The run below used Windows, Python 3.11.14 and Node 24.22.1. Amounts in this report are integer minor units.

| Layer | Method | Pass criteria |
| --- | --- | --- |
| Unit | Check request fingerprints, money validation, formatting and service contracts in isolation. | Exact amounts and repeatable fingerprints. Invalid inputs are rejected. |
| Integration | Apply real migrations to temporary SQLite files. Exercise services, HTTP endpoints, transaction boundaries and read snapshots. | Writes complete atomically. Failures roll back the balances, entries and replay record together. |
| System | Register and fund wallets, race two same-key transfers, reverse the result and reconcile through FastAPI. Run the separate 50-transfer reference workload through Uvicorn. | A same-key race returns one posting and one replay. The reversal restores both balances. The stress run has 33 successes and 17 insufficient-funds responses. |
| Negative and security | Exercise invalid amounts and IDs, missing or conflicting keys, ownership checks, admin credentials, and error and log sanitization. | The expected status and error code are returned. Rejected money requests leave ledger state unchanged. Credentials stay out of errors and logs. |
| Skill and contract | Evaluate the skill documentation and executable, then run it against a local Uvicorn server. Compare FastAPI with the checked-in OpenAPI contract. | All eight skill steps pass, the balances match, the report contains no credentials, and checked contract fields match for all 11 operations. |

### Isolated SQLite setup

Install the editable package with its development dependencies from the repository root. The [root API fixture](../conftest.py) sets `DATABASE_PATH` to a per-test pytest temporary file and supplies test-only admin credentials. The [backend reconciliation fixtures](../backend/tests/conftest.py) apply the real migrations to a separate temporary ledger in WAL mode. Dedicated suites use the same `tmp_path` pattern. For live checks, start a loopback server with a fresh disposable SQLite file and temporary credentials as described in [local-check](../skills/local-check/SKILL.md). Share those credentials with the skill through its process environment.

```bash
python -m pip install -e ".[dev]"
python -m pytest -q backend/tests tests
python -m pytest -q tests/test_simulate_transfer_skill.py backend/tests/test_simulate_transfer.py
python -m ruff check .
python scripts/check_openapi_drift.py
python scripts/validate_repo_docs.py
npm --prefix frontend ci
npm --prefix frontend test
npm --prefix frontend run build
```

The root [CI workflow](../.github/workflows/ci.yml) runs the lightweight tests, document validation, secret scanning and frontend checks. The [API workflow](../.github/workflows/raghu-api.yml) installs the backend dependencies and runs both Python test directories, the backend package build and the Prism mock checks. For a complete local run, install `.[dev]` so API-dependent tests are collected.

## Test cases

| Case | Level and requirement | Scenario | Expected result | Automated evidence |
| --- | --- | --- | --- | --- |
| TC-01 | Unit · FR-2.5–FR-2.6 | Reorder JSON fields, then change an input to the fingerprint. | Field order preserves the fingerprint. A changed scope, target or body changes it. | [Idempotency tests](../backend/tests/test_idempotency.py) |
| TC-02 | Integration · DB-1–DB-6, FR-3.1–FR-3.2 | Apply migrations twice and inject a posting failure after the first ledger entry. | Migrations are recorded once. Failed posting leaves no transaction, entry or balance change. | [Migrations](../tests/test_migrations.py), [posting](../tests/test_posting.py) |
| TC-03 | System · FR-1–FR-5 | Register two users, deposit 1,000, race two requests for the same 250-unit transfer, reverse it and reconcile. | One new transfer and one replay. Balances move to 750 and 250, then return to 1,000 and zero. History retains the original debit and the compensating credit. All four reconciliation checks pass. | [Wallet lifecycle](../tests/test_wallet_system.py) |
| TC-04 | Negative · FR-1.4, FR-2.2, FR-2.4, FR-2.8, FR-3.2, NFR-SEC-4 | Use invalid or fractional money, mix currencies, omit the key, reuse a key with a different body or overspend. | Structured 400 or 422 errors where applicable and no extra posting. | [Deposits](../backend/tests/test_deposit.py), [transfers](../backend/tests/test_transfers.py), [HTTP replay](../backend/tests/test_exactly_once_http.py) |
| TC-05 | Security · FR-1.5, FR-4.4, FR-5.1, NFR-SEC-1/2/6/7 | Read a foreign wallet, call admin routes with missing or invalid credentials and cause an internal error. | 403 for foreign wallet access, 401 for invalid admin credentials and sanitized error bodies and logs. | [Wallet authorization](../backend/tests/test_wallet_creation.py), [admin security](../tests/test_admin_security.py), [request safety](../backend/tests/test_request_safety.py) |
| TC-06 | Integration · FR-4.1–FR-4.5, FR-5.2–FR-5.4 | Attempt to alter recorded entries, reverse a transaction twice and reconcile seeded inconsistency. | SQLite rejects updates and deletions. A second reversal with a fresh key is rejected. Reconciliation reports the mismatch without writing. | [Immutability](../tests/test_immutability_triggers.py), [reversal](../backend/tests/test_reversal.py), [reconciliation](../backend/tests/test_reconciliation.py) |
| TC-07 | System · FR-3.3–FR-3.4, NFR-PERF-1 | Submit 50 concurrent transfers of 3,000 against one sender funded with 100,000. | 33 HTTP 201, 17 HTTP 422 `INSUFFICIENT_FUNDS`, no HTTP 500. Ending balances of 1,000 and 99,000. | [FastAPI concurrency suite](../backend/tests/test_exactly_once_http.py), [live HTTP runner](../scripts/check_transfer_stress.py) |
| TC-08 | Contract · EI-SW-2 | Compare the generated API schema with the versioned OpenAPI file and rerun both documented defect regressions. | All 11 operations pass the drift checker. Key headers, security declarations and typed reconciliation responses are present. | [OpenAPI drift tests](../backend/tests/test_openapi_drift.py), [defects](defects.md) |
| TC-09 | Skill · SK-4, SK-6, TQ-7 | Run the real simulation, then exercise missing or wrong credentials, an unreachable server and a replay with an incorrect balance in automated tests. | The live run passes all eight steps. Failures stop at the correct step and omit credentials. | [Skill tests](../tests/test_simulate_transfer_skill.py), [execution tests](../backend/tests/test_simulate_transfer.py) |

## Execution results

| Check | Result |
| --- | --- |
| Python suite, `python -m pytest -q backend/tests tests` | 664 passed, 0 failed. |
| Frontend tests and build | 68 tests passed. Vite built the production bundle. |
| Ruff and repository document validator | Both passed. |
| OpenAPI drift check | All 11 operations passed. |
| Uvicorn readiness | `GET /health` returned HTTP 200 and `{"status":"ok"}`. |
| Live reference workload, `python scripts/check_transfer_stress.py --port <port>` | 33 succeeded, 17 returned `INSUFFICIENT_FUNDS`. Final balances were 1,000 and 99,000. The batch took 1.35 s on this machine. |

Frontend verification used automated tests and a production build. The live HTTP runs targeted the API directly.

## Project 2 skill evaluation

The [simulate-transfer skill](../skills/simulate-transfer/SKILL.md) ran against local Uvicorn, using a disposable SQLite database. The six documentation checks and eight execution checks passed in the [focused suites](../skills/simulate-transfer/SKILL.md#stage-3-test-results).

| Live step | Observed result |
| --- | --- |
| Health | HTTP 200. |
| Setup | Registered two users and created an INR wallet for each. |
| Opening deposits | 10,000 and 5,000. |
| Initial transfer | Moved 1,500 with a new key. |
| Same-key replay | Returned the original transfer without a second debit. |
| Concurrent transfers | Both completed, moving 2,000 and 700 in opposite directions. |
| Reconciliation | Returned `ok: true`. |
| Final balances | 7,200 and 7,800, matching the expected total of 15,000. |

The live skill exited with status 0. The automated suites also check the JSON report, repeat runs, and sanitized failure output. See the [traceability matrix](traceability.md) and [Stage 3 review](../brain/projects/stage-three-testing-review.md) for the coverage and remaining limits.
