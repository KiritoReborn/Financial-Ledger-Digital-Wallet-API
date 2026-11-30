# 0005 · Database-enforced append-only ledger for v1.0.0 without a hash chain

Status: accepted (`v1.0.0` scope decision; resolves Open Item `OI-1`).
Requirements: `FR-4.1`–`FR-4.5`, `CA-3`, `OI-1`, `DB-1`, `DB-6`.
Date: 2026-11-30.

## Context

SRS Open Item `OI-1` (Appendix C, page 14) notes that the project statement uses
the phrase *"tamper-evident"* while SRS §1.4 places a cryptographic hash chain
**out of scope**, and states that until external confirmation says otherwise,
the system is described as **database-enforced append-only (`CA-3`)**.

Adding a hash chain after milestone M0 would alter the frozen six-table schema
(`DB-1`), add a `003_*` migration beyond the tested `001`/`002` pair asserted by
`tests/test_migrations.py`, `backend/tests/test_api_health.py`, and the CI
wheel smoke test in `.github/workflows/raghu-api.yml`, and modify the frozen
`LedgerPoster` boundary. Moreover, under constraint `C-1` (one local SQLite
file), an attacker with raw filesystem write access could recompute a local hash
chain just as they could drop triggers unless an external key or witness exists.

## Decision

Retain the **database-enforced append-only ledger (`CA-3`)** for `v1.0.0`
without adding a cryptographic hash chain:

1. Keep `db/migrations/002_immutability_triggers.sql` (`BEFORE UPDATE` and
   `BEFORE DELETE` `RAISE(ABORT, ...)` triggers on `transactions` and
   `ledger_entries`, `FR-4.1`) plus mirrored `REVERSAL` transactions
   (`FR-4.2`–`FR-4.5`) and single-snapshot read-only reconciliation
   (`GET /admin/reconcile`, `FR-5.1`–`FR-5.4`).
2. Explicitly document the threat-model boundary (`CA-3`) in `README.md` and
   `docs/admin-security.md`: SQLite prevents updates and deletes over normal
   SQL connections, while direct filesystem edits remain outside SQL trigger
   enforcement.

## Consequences

- Closes `OI-1` for `v1.0.0` while preserving the frozen `001`/`002` schema,
  `LedgerPoster`, and all CI migration/wheel invariants.
- Keeps documentation strictly accurate (never overclaiming cryptographic
  tamper-evidence).
- Any future requirement for cryptographic tamper-evidence or external hash
  anchoring would be introduced cleanly as a `v2.0.0` schema evolution
  (`003_*` migration + verification check).

## Evidence

- [SQLite immutability triggers](../../brain/resources/sqlite-immutability-triggers.md)
- [Read-only reconciliation snapshots](../../brain/resources/sqlite-read-only-transaction-snapshots.md)
- [D09 contract, diagrams & OI-1 record](../../brain/projects/2026-11-29-d09-admin-contract-diagrams-oi1.md)
- `tests/test_immutability_triggers.py`, `tests/test_admin_security.py`
