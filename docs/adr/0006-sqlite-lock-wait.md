---
status: implemented
date: 2026-11-29
---

# ADR-006. Let SQLite wait for the write lock

The [SRS](../../SRS.pdf) assigns a single five-second SQLite busy timeout
to each connection (EI-SW-3, FR-3.4, OI-3). Concurrent deposits, transfers
and reversals must acquire the write lock before reading the idempotency key
or checking balances. A retry loop in the API would extend lock waiting
across multiple attempts and make overload harder to observe.

The [shared provider](../../backend/app/database.py) opens a WAL database
connection with `timeout=5.0` and starts writes with `BEGIN IMMEDIATE`.
SQLite's busy handler manages the lock wait. On `SQLITE_BUSY`, the request
leaves the transaction context, which rolls back any active transaction.
The [HTTP boundary](../../backend/app/api/errors.py) returns
`503 DATABASE_BUSY`. A client may explicitly resend the same operation with
the same idempotency key. The timeout governs lock waiting, and HTTP latency
also includes time spent elsewhere in the request.

The [distilled SQLite note](../../brain/resources/sqlite-begin-immediate-and-same-key-races.md)
explains the lock and replay ordering. The [HTTP lock test](../../backend/tests/test_exactly_once_http.py)
uses a shorter timeout to verify the 503 response and unchanged database.
The [reference stress runner](../../scripts/check_transfer_stress.py) sends
50 independently keyed transfers once each. It reports a busy response
as an unexpected result for that workload. Under heavier load the SRS
allows a busy response.
