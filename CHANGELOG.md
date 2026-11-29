# Changelog

All notable changes to the **Financial Ledger & Digital Wallet API** are documented
in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html)
(`VC-5`).

## [Unreleased]

### Notes

- **Open Item `OI-1` (pending TA confirmation):** Awaiting TA confirmation that
  database-enforced append-only SQLite triggers (`FR-4.1`) plus explicit
  reversals (`FR-4.2`–`FR-4.5`) and single-snapshot reconciliation (`FR-5`)
  satisfy `FR-4` without adding a cryptographic hash chain. Until confirmed,
  documentation retains `CA-3` database-enforced append-only wording (see
  `brain/projects/2026-11-29-d09-admin-contract-diagrams-oi1.md`).

## [1.0.0] - 2026-11-29

### Added

- **Database schema, immutability & providers (`H02`, `H03`, `D01`):**
  - Six-table SQLite schema (`users`, `wallets`, `transactions`, `ledger_entries`,
    `idempotency_keys`, `schema_migrations`) in `db/migrations/001_initial_schema.sql`
    with `DB-3` currency-consistency insert trigger and unique system-wallet partial index.
  - Append-only `BEFORE UPDATE` and `BEFORE DELETE` triggers on `transactions`
    and `ledger_entries` in `db/migrations/002_immutability_triggers.sql` (`FR-4.1`),
    verified against real migrations on WAL file-backed SQLite.
  - Idempotent migration runner (`db/migrate.py`) and shared `SqliteDatabase`
    provider (`backend/app/database.py`) plus `Clock` and `IdProvider` test providers
    (`SE-6`), enforcing `WAL`, `foreign_keys=ON`, `synchronous=FULL`,
    `busy_timeout=5000`, and caller-owned `BEGIN IMMEDIATE` writes.
- **API shell, OpenAPI contract & double-entry posting (`C01`–`C08`, `B08`, `D09`):**
  - FastAPI application factory (`backend/app/main.py`), `GET /health`, strict
    CORS policy, 16 KiB POST body limit, `X-Request-ID` correlation, and
    sanitized error envelopes (`NFR-SEC-7`).
  - OpenAPI 3.0.3 specification (`docs/api/openapi.yaml`), Prism mock smoke script
    (`scripts/check_api_mock.py`), full 11-operation FastAPI OpenAPI drift gate
    (`scripts/check_openapi_drift.py`), and generated schema alignment for
    admin dual-auth (`bearerAuth` + `adminKey`), `operation_id="reconcile"`,
    typed `ReconciliationMismatch`, and `Idempotency-Key` on reversals (`DEF-001`, `DEF-002`).
  - Double-entry `LedgerPoster` (`backend/app/posting.py`), crash-recovery and
    concurrency verification (`scripts/check_transfer_stress.py`, `NFR-PERF-1`),
    `GET /transfers/{id}`, and keyset-paginated `GET /wallets/{id}/transactions`.
- **Registration, wallets, idempotency, deposits, transfers & CLI (`H04`–`H05`, `B01`–`B04`, `B09`):**
  - `POST /users` registration with one-time random bearer tokens (SHA-256 hash
    storage) and `ADMIN_ID` startup bootstrap (`FR-1.1`, `FR-1.2`, `FR-1.9`).
  - `POST /wallets`, `GET /wallets`, `GET /wallets/{id}`, and system-wallet
    initialization across `INR`, `USD`, and `JPY` (`FR-1.3`–`FR-1.8`).
  - `SqliteRunIdempotent` (`backend/app/services/idempotency.py`) with canonical
    request fingerprinting (`FR-2.4`–`FR-2.10`), `POST /wallets/{id}/deposit`,
    `POST /transfers`, and shared CLI/Python client (`scripts/api_client.py`).
- **Administrative reconciliation, reversals, React UI, skills, diagrams & CI (`D02`–`D10`, `B05`–`B07`, `H07`–`H09`):**
  - `GET /admin/reconcile` single-snapshot read-only reconciliation
    (`backend/app/services/reconciliation.py`) with exact Python-integer
    cumulative totals (`FR-5.1`–`FR-5.4`).
  - `POST /transactions/{id}/reverse` mirrored reversal service and endpoint
    (`backend/app/services/reversal.py`, `backend/app/api/admin.py`, `FR-4.2`–`FR-4.5`).
  - React + Vite demonstration frontend (`frontend/`) with registration, sign-in,
    exact-integer wallet formatting (`INR`, `USD`, `JPY`), deposit, transfer,
    history, concurrent transfer demo, and in-memory admin reconciliation/reversal UI.
  - Five Agent Skills (`brain-ingest`, `brain-query`, `brain-refine`,
    `simulate-transfer`, `local-check`), Obsidian Second Brain vault (`brain/`),
    CI documentation/secret validator (`scripts/validate_repo_docs.py`,
    `.github/workflows/ci.yml`), admin security guide (`docs/admin-security.md`),
    and `SE-2` reversal & reconciliation diagrams
    (`docs/reversal-and-reconciliation-diagrams.md`).

### Changed

- Consolidated Python packaging into root `pyproject.toml` so `pip install -e ".[dev]"`
  and `python -m build` bundle both `app` and `db` migrations cleanly.
- Expanded `README.md` with 10-minute setup instructions (`DI-1`), registration
  and wallet validation usage, and `SAF-1` / `CA-3` safety notices.

### Security

- Enforced constant-time (`hmac.compare_digest` over SHA-256 digests) checks
  for both admin bearer token and `X-Admin-Key`, fail-closed startup when
  `ADMIN_TOKEN` or `ADMIN_KEY` is unset, `NFR-SEC-7` error sanitization, and
  Gitleaks + validator secret checks in CI.

---

## Release Tag Preparation Checklist (`VC-5`)

1. All 11 operations, ADR records, `docs/traceability.csv`, `SE-2` diagrams,
   and `CA-3` / `SAF-1` disclosures are prepared for `1.0.0`.
2. Verified `python scripts/check_openapi_drift.py`,
   `python scripts/validate_repo_docs.py`, `pytest -q backend/tests tests`,
   `ruff check .`, and `ruff check backend` pass cleanly.
3. Prepared `[1.0.0] - 2026-11-29` above and local annotated tag `v1.0.0`.
   After merging the release PR into `main`, fast-forward/re-tag `v1.0.0` on the
   merged `main` commit before pushing tags (`git tag -fa v1.0.0 -m "Release v1.0.0"`
   followed by `git push origin v1.0.0`).
