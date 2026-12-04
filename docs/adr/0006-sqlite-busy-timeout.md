# One lock wait per write request

Status: implemented (FR-3.4, OI-3).

The SQLite connection waits up to 5000 ms for the writer lock acquired by
`BEGIN IMMEDIATE`. If that wait expires, the API returns 503 DATABASE_BUSY.
Starting another transaction automatically would multiply the wait under load.
The caller can retry the operation with the original idempotency key.
A request that fails to acquire the lock has made no ledger changes.

The HTTP stress harness submits each competing transfer once. The held-lock
case in `backend/tests/test_exactly_once_http.py` checks the error response
and database state. See the [stress run notes](../../brain/projects/2026-11-26-c07-http-stress.md).

The [SQLite locking and retry note](../../brain/resources/sqlite-begin-immediate-and-same-key-races.md) explains why a timed-out writer can safely retry with the same key.
