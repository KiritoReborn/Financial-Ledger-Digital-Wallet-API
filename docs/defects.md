# Defect log

This log records defects discovered during testing and the regression checks that keep them fixed (TQ-8).

| ID | Found | Defect and impact | Fix and status | Regression evidence |
| --- | --- | --- | --- | --- |
| DEF-001 | 26 Nov 2026 · B08 OpenAPI drift check | The generated contract omitted the mandatory `Idempotency-Key` on deposits and transfers and bearer authentication on deposits. Generated clients could miss headers that the live API requires. | **Fixed in B08.** Publish the required headers and bearer scheme from the FastAPI routes. | [Deposit and transfer contract regression](../backend/tests/test_openapi_drift.py), `test_deposit_and_transfer_document_key_header_auth_and_response`. |
| DEF-002 | 29 Nov 2026 · B08 drift check, D09 follow-up | The generated contract omitted combined bearer and admin-key security on reconciliation and reversal, omitted the required reversal key, gave reconciliation the wrong operation ID and left mismatch items untyped. | **Fixed in D09.** Declare the required authentication and idempotency header, use `reconcile` as the operation ID, and publish the typed mismatch schema. | [Admin contract regression](../backend/tests/test_openapi_drift.py), `test_admin_routes_document_dual_auth_and_reversal_idempotency_header`. |

Both regressions passed in the [Stage 3 execution](testing.md#execution-results). The [B04 concurrency suite](../backend/tests/test_exactly_once_http.py) recorded no additional defects in deposit, transfer or idempotency behavior.
