# Defect log

Defects found by testing, one row each, with the test that shows the problem
and the fix (TQ-8). Started by Member B during B04.

| ID | Found | Found by | Area | Defect | Regression test | Status |
|---|---|---|---|---|---|---|
| DEF-001 | 2026-11-26 | B08 drift check (`scripts/check_openapi_drift.py`) | `backend/app/api/deposit.py`, `backend/app/api/transfers.py` (B02/B03) | The generated OpenAPI omitted the required `Idempotency-Key` header on both routes and bearer auth on the deposit route. Runtime behaviour was correct; only the published schema was wrong. | `backend/tests/test_openapi_drift.py::test_deposit_and_transfer_match_the_documented_contract` | Fixed in B08 |
| DEF-002 | 2026-11-29 | B08 drift check (`scripts/check_openapi_drift.py`) | `backend/app/api/admin.py`, `backend/app/main.py` (D02/D03) | The generated OpenAPI omitted combined `bearerAuth` and `adminKey` security on `/admin/reconcile` and `/transactions/{id}/reverse`, omitted the required `Idempotency-Key` header on reversal, used the auto-generated `reconcile` `operationId`, and left `Reconciliation.mismatches[]` items untyped. Runtime behaviour was correct; only the published schema was incomplete. | `backend/tests/test_openapi_drift.py::test_admin_routes_document_dual_auth_and_reversal_idempotency_header` | Fixed in D09 |

The B04 exactly-once suite (`backend/tests/test_exactly_once_http.py`) found
no defects in deposit, transfer or idempotency behaviour.
