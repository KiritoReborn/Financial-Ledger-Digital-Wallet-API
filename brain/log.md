---
title: "Second brain run log"
author: "P. Jaya Raghunandhan Reddy (C)"
date: "2026-11-19"
category: "projects"
tags: ["log", "progress"]
requirements: ["SB-1", "SB-5", "AI-3"]
source: "User-directed incremental C01 work"
---

# Second brain run log (AI-assisted)

| Date | Owner | Actual work | Evidence |
| --- | --- | --- | --- |
| 2026-11-19 | C | Verified synced main and all remote branches; started one health increment using existing project work. | [[2026-11-19-c01-health]] |
| 2026-11-19 | C | Removed obsolete setup branch locally and on GitHub, preserved a local archive tag, and verified remote deletion. Health publication remains blocked by network/integration permissions. | [[2026-11-19-c01-health]] |
| 2026-11-19 | A | Recorded the published Migration 001 schema and its supporting research in the vault. | [[projects/h02-database-migration]], [[resources/sqlite-schema-constraints]] |
| 2026-11-20 | A | Committed the H02 runner and tests, integrated current main, and verified 78 tests plus Ruff. A fresh SQLite file recorded migrations 1 and 2 once each across two CLI runs. | [[projects/h02-database-migration]] |
| 2026-11-20 | A | Completed the H01 repository setup, corrected the clean-clone commands, and documented review and ownership rules. | [Contributor guide](../AGENTS.md), [setup](../README.md) |
| 2026-11-20 | A | Moved migration setup into startup. Tested a second boot against the same file and checked that the user row survived. | [[projects/h03-sqlite-provider]] |
| 2026-11-23 | A | Integrated reconciliation with the startup factory. Verified a real C04 deposit and rollback, plus 113 passing tests. | [[projects/h03-sqlite-provider]] |
| 2026-11-23 | A | Updated the routine PR workflow to allow author review and merge after both required checks pass. | [Contributor guide](../AGENTS.md) |
| 2026-11-19 | C | Added configured frontend-origin policy and 28 CORS cases on raghu/api-cors; opened PR #10 over health PR #9. All 44 local tests and both GitHub CI workflows passed. Human review pending. | [[2026-11-19-c01-cors]] |
| 2026-11-19 | C | Added shared API error handling, generated request IDs, safe structured request logs and the C01 body limit. All 80 local tests passed; publication and CI recorded in the linked note. | [[2026-11-19-c01-request-safety]] |
| 2026-11-19 | C | Added C03 provisional provider/service protocols and deterministic fakes under issue #12. All 95 local tests passed; transaction ownership and replay/failure cases covered. | [[2026-11-19-c03-contracts]] |
| 2026-11-19 | C | Added the C02 OpenAPI proposal and static Prism fixtures under issue #14; 125 local tests passed, two full-validator cases await CI. | [[2026-11-19-c02-api-contract]] |
| 2026-11-24 | C | Recorded merged C01–C04 evidence, linked the C05 recovery PR, and scored Member C progress from the revised 36-point work plan. | [Traceability matrix](../docs/traceability.csv), [Member C progress](../docs/member-c-progress.md) |
| 2026-11-20 | C | Tested posting against the merged migrations. All 241 Python tests passed. A separate 50-writer run produced 33 transfers and 17 insufficient-funds rejections. | [[projects/2026-11-20-c04-posting]] |
| 2026-11-22 | C | Reconciled C01–C03 branch history, corrected validation and mock setup, and reviewed the new provider and reconciliation PRs. | [[projects/2026-11-22-github-review]] |
| 2026-11-24 | C | Synchronized PR #11 with the merged SQLite provider. Startup migrations, health, and reconciliation work alongside the existing CORS and request safeguards. The combined branch passed 235 tests and Ruff. | [[projects/h03-sqlite-provider]] |
| 2026-11-24 | C | Prepared C05 for review with rollback and process-recovery tests against the migrated SQLite database. All 291 tests and Ruff passed. | [[projects/2026-11-24-c05-recovery]] |
| 2026-11-25 | D | Hardened D01 immutability trigger tests against real Migration 001/002 on WAL file-backed SQLite, adding wallet balance mutability and DB-3 currency mismatch coverage. | [[sqlite-immutability-triggers]] |
| 2026-11-25 | B | Added the B01 run_idempotent core: Idempotency-Key validation, SHA-256 request fingerprint, replay and conflict on the caller's BEGIN IMMEDIATE transaction, recorded in ADR 0002. 35 new tests on real migrated SQLite; all 345 tests and Ruff passed. | [[projects/2026-11-25-b01-idempotency]], [[resources/idempotency-keys-and-request-fingerprints]] |
| 2026-11-25 | B | Added B01b concurrency and rollback tests: same-key requests from 2 and 10 threads and from 2 processes post once, different keys lose no update, and a failed holder leaves no key. 7 new tests, run five times; all 352 tests and Ruff passed. | [[projects/2026-11-25-b01b-idempotency-concurrency]] |
| 2026-11-25 | B | Added the B02 deposit endpoint POST /wallets/{id}/deposit with authentication, ownership, strict integer amounts and idempotent replay. 35 new HTTP tests on migrated SQLite. | [[projects/2026-11-25-b02-deposit]] |
| 2026-11-25 | B | Added the B03 transfer endpoint POST /transfers with sender ownership, same-currency and funds checks through C04 posting, strict request validation and idempotent replay. 56 new HTTP tests on migrated SQLite; all 448 tests and Ruff passed. | [[projects/2026-11-25-b03-transfers]] |
| 2026-11-26 | B | Added the B04 exactly-once suite over HTTP: 50 competing transfers commit 33 and reject 17 leaving 1,000, same-key races post once, replays survive restart, failures after posting roll back the key, and errors follow a fixed order. 30 new tests, run five times; found no defects. | [[projects/2026-11-26-b04-exactly-once-suite]] |
| 2026-11-28 | C | Rechecked C07 against rewritten main using a disposable live API. Of 50 competing requests, 33 posted and 17 reported insufficient funds. Final balances, ledger row counts and SQLite integrity passed. | [[projects/2026-11-26-c07-http-stress]] |
| 2026-11-26 | B | Added the B08 OpenAPI drift check for the deposit and transfer routes against docs/api/openapi.yaml. It found the deposit and transfer routes missing the Idempotency-Key header and deposit bearer auth, fixed as DEF-001. 23 new tests; Ruff passed. | [[projects/2026-11-26-b08-openapi-drift]] |
| 2026-11-27 | B | Added the B09 API client scripts/api_client.py and docs/deposit-transfer.md. The client reads secrets only from the environment, keeps them out of URLs, bodies, errors, repr and output, refuses plain HTTP off localhost, and gives every deposit and transfer a UUID key to retry with. 30 new tests and a live uvicorn run; Ruff passed. | [[projects/2026-11-27-b09-api-client]] |
| 2026-11-27 | B | Added the B06 simulate-transfer skill: two fresh users, deposits, a keyed transfer, a replay that moves nothing, two concurrent transfers, reconcile and final balances through scripts/api_client.py. 14 new tests; a live uvicorn evaluation run passed all eight steps with no secret in any output. | [[projects/2026-11-27-b06-simulate-transfer]] |
| 2026-11-27 | B | Added the B05 deposit and transfer screens: minor-unit conversion by currency exponent, a new Idempotency-Key per operation, Send again with same key, a Replayed badge, and a locked submit after an uncertain outcome. 36 new frontend tests; checked in the browser against the real API. | [[projects/2026-11-27-b05-deposit-transfer-ui]] |
| 2026-11-28 | C | Integrated C08 into the shared React shell. History uses the exclusive C06 cursor. The concurrency demo sends two independently keyed transfers and resends only uncertain outcomes. | [[projects/2026-11-28-c08-ledger-pages]] |
| 2026-11-27 | B | Added the B07 brain-query skill: BM25 search over the vault that answers only with sentences from notes, each cited as a wikilink, plus cited ADR and SRS drafts. 14 new tests; a seven-question evaluation run is recorded in skills/brain/brain-query/evaluation.md. | [[projects/2026-11-27-b07-brain-query]] |
| 2026-11-28 | B | Added B10: three research notes (BEGIN IMMEDIATE and same-key races, client retries and uncertain outcomes, BM25 for cited answers), the Member B stage review and the FR-2 walkthrough for the Stage 4 review. Checked every file and line reference and ran the walkthrough commands. | [[projects/2026-11-28-b10-member-b-review]], [[projects/2026-11-28-b10-fr-2-walkthrough]] |
| 2026-11-28 | B | Closed out Member B: marked all B01 to B10 traceability rows merged, moved the B01 links to the current repository, updated the stale wallet note in B02, and linked the PRs informed by the idempotency research note. Ruff, the docs validator, the drift check and all B tests passed on main. | [[projects/2026-11-25-b02-deposit]], [[resources/idempotency-keys-and-request-fingerprints]] |
| 2026-11-29 | B | Extended the B08 OpenAPI drift check from two operations to all 11: undocumented or missing routes, auth declarations, and success response fields by name, type and nullability through nested objects and arrays. Deposit and transfer now publish response schemas; known drift elsewhere is held in a shrink-only pending list. 33 drift tests; Ruff passed. | [[projects/2026-11-26-b08-openapi-drift]] |
| 2026-11-29 | B | Redesigned the B05 deposit and transfer screens: wallet cards, quick amounts, a live summary with balance after, recipient helpers, receipts with copy buttons and error explanations, and tab activity. 24 new frontend tests; checked in the browser on desktop and mobile. | [[projects/2026-11-27-b05-deposit-transfer-ui]] |
| 2026-11-29 | B | Reworked the B05 screens into a Details, Review, Receipt flow using patterns from public bank pages and free UI galleries, without copying any branding: safety strip, masked IDs, recipient avatars, progress ring, drawn check, toast, printable receipt. No new dependencies; 68 frontend tests; checked in the browser. | [[projects/2026-11-27-b05-deposit-transfer-ui]] |
| 2026-11-25 | D | Implemented D02 reversal service and idempotent POST /transactions/{id}/reverse wired to B01 run_idempotent, C04 LedgerPoster, H03 SqliteDatabase, and H04 ADMIN_ID. Added 16 unit, e2e, concurrency race/replay, and auth tests; verified full suite and Ruff. | [[projects/2026-11-25-d02-reversal]] |
| 2026-11-25 | D | Added D04 admin security and SQLite tamper-detection suite (20 tests), D06 local-check failure-path test coverage, and D08 CI skill/brain validator wired into ci.yml with negative tests. | [[projects/2026-11-25-d04-d08-security-ci]] |
| 2026-11-25 | D | Added D07 brain-refine skill and validation tests, D09 admin security guide and CHANGELOG.md, and D10 financial integrity review note with brain/index.md links. | [[projects/2026-11-25-d10-reconciliation-review]] |
| 2026-11-28 | D | Implemented D05 AdminPage (/admin) with in-memory credentials, reconciliation checks/mismatches, and confirmed idempotent reversals plus Node unit tests and Vite build verification. | [[projects/2026-11-28-d05-admin-ui]] |

This log records development and verification sessions.

- 2026-11-28 · C06. Reapplied owner-only wallet history and transfer details to rewritten main. The focused suite passed 47 tests and the full Python suite passed 645. [[projects/2026-11-26-c06-history]]

### 2026-11-23 · FR-1.2 bearer tokens

Registration can issue a random token and store its SHA-256 digest in the column from [[projects/h02-database-migration]]. The lookup test uses two users and checks that presenting a stored digest fails. The admin route shares the header parser and keeps its separate key check.

The registration endpoint and admin bootstrap passed the HTTP and restart tests. Concurrent registrations produced a single user, and rotating the admin token preserved the admin ID. See [[projects/fr-1-user-registration]].

2026-11-24 · Integrated registration with the shared HTTP handlers on main. Ruff and all 305 tests passed with the combined API and posting suites.

2026-11-24 · FR-1.3. Added wallet creation locally using the bearer lookup from [[projects/fr-1-user-registration]] and the write transaction from [[projects/h03-sqlite-provider]]. Two concurrent requests for the same owner and currency produced one 201 and one 422. All 308 tests passed.

2026-11-25 · Completed [[projects/fr-1-wallets]]. Verified owner-only reads, foreign and unknown IDs, system-wallet recovery across restarts, and deposit compatibility.

2026-11-26 · Ran brain-ingest on SRS §2.1 and captured the caller-owned SQLite transaction boundary in [[resources/transaction-ownership]]. The inbox entry is ready for filing with brain-refine.

2026-11-28 · C09. Checked Member C's work against rewritten main `1ec69e1` and the revised distribution. Updated the [status table](../docs/member-c-progress.md) and [traceability matrix](../docs/traceability.csv) using the merged posting, recovery and HTTP integration evidence.

2026-11-27 · H07. Added the React routes and shared Prism client. In Chrome, signing in opened the fixture wallet list, reloading kept the tab session, the wallet link opened history, and signing out cleared the token. The client tests and production build passed. [Frontend setup](../frontend/README.md)

2026-11-27 · H08 (EI-UI-1/2/7/8). Registration shows the token once. In Chrome against a temporary SQLite database, an invalid token was rejected, the issued token opened an empty dashboard, and a new INR wallet still showed 0.00 after reload. Its deposit link carried the wallet ID. Three frontend tests and the production build passed, including an int64 balance formatting check.

2026-11-28 · H09. Wallet creation rejects a client-supplied balance, system flag, or wallet ID with 422. The regression checks that the wallet list stays empty after all three requests and a subsequent valid request creates a zero-balance wallet. Registration, user-token and wallet tests passed (20 cases).

2026-11-28 · H09. Checked the wallet list, detail and creation endpoints with a wrong auth scheme, a stored token digest and an empty bearer credential. All returned 401 without echoing credentials, and the owner's wallet list stayed intact. Added the registration and wallet error cases to the root README. On the updated main base, all 606 Python tests and Ruff passed.

2026-11-28 · Linked the merged schema work and the route from registration to deposit in [[projects/wallet-ui-handover|From registration to a funded wallet]].

2026-11-28 · Added [[projects/wallet-validation-handover|Wallet validation at the HTTP boundary]] with the H09 command and the checks for rejected writes.

2026-11-28 · Captured [[resources/bearer-token-digests|Why the stored digest cannot sign in]] from backend/app/auth.py, issue_user_token and authenticated_user_id; backend/tests/test_wallet_creation.py.

2026-11-28 · Captured [[resources/registration-token-lifetime|Where the registration token lives]] from SRS.pdf, EI-UI-1; frontend/src/Register.jsx and frontend/src/main.jsx.

2026-11-28 · Captured [[resources/exact-wallet-balance-display|Keeping the last digit of a wallet balance]] from SRS.pdf, EI-UI-8; frontend/src/api.js; frontend/tests/balances.test.js.

2026-11-28 · [[projects/member-a-stage-one-review|Stage 1 review for Member A]] links five research notes and two decision records. Rechecked the schema, migration, auth and wallet suites (83 tests) and the frontend suite (55 tests).

2026-11-29 · [[projects/local-wallet-sign-in|Local sign-in]] (EI-UI-1). The wallet request returned 500 through Vite while the API health endpoint on port 8000 was healthy. Pointed the default proxy at the API and documented the explicit Prism target. In Chrome, registration issued a token, an invalid token was rejected, and the issued token opened the wallet dashboard. Reload and sign-out worked.

2026-11-29 · SE-6 and DI-1. [[projects/fr-1-user-registration]] records the registration and wallet provider regression and sequence diagram. Updated the corresponding traceability rows and recorded the isolated install timing in [[projects/member-a-stage-one-review]].

2026-11-29 · The wallet dashboard now shows the wallet ID under its balance. Selecting the field highlights the ID for copying into the transfer form. The fresh Ubuntu installation results are recorded in [[projects/member-a-stage-one-review]].

2026-11-29 · Wallet history now includes the transaction ID and the description saved when a transfer was created. Checked paging, ownership and the optional description against the API contract. Updated navigation, wallet cards and history styling for narrow and wide screens.

2026-11-29 · Redesigned the wallet dashboard with a responsive card grid (`Wallets.jsx`) and added a `RecentActivity` feed (`RecentActivity.jsx`) showing the latest 5 transactions across user wallets. Updated the Admin page layout (`AdminPage.jsx`) and wallet history selector pills (`ledger-pages.css`, `style.css`).

2026-11-29 · D09 (EI-SW-2, SE-2, OI-1, VC-5). Updated `backend/app/api/admin.py` and `backend/app/main.py` so the generated OpenAPI schema declares combined `bearerAuth` + `adminKey` security on both admin routes, `Idempotency-Key` on `POST /transactions/{id}/reverse`, `operation_id="reconcile"`, and typed `ReconciliationMismatch` items, clearing all 10 admin entries from `scripts/check_openapi_drift.py`. Added `SE-2` sequence and flowchart diagrams in `docs/reversal-and-reconciliation-diagrams.md`, documented `DEF-002` in `docs/defect-log.md`, recorded pending TA confirmation for `OI-1` in [[projects/2026-11-29-d09-admin-contract-diagrams-oi1]], and prepared `CHANGELOG.md` for `v1.0.0`.

2026-11-30 · Member D closeout (DI-1, SE-5, SE-6, SK-3). Rebased onto `origin/main` (`3757a92`), added React frontend install/dev/build instructions to `README.md`, wired `app.state.clock` and `app.state.ids` into `POST /transactions/{id}/reverse` with a provider regression test, appended Member D requirement rows to `docs/traceability.csv`, and refined 7 unfiled `brain/inbox/` and root research notes into `brain/resources/` with updated ADR and vault links (verified by `validate_repo_docs.py`).

2026-11-30 · Recorded `ADR-005` (`docs/adr/0005-append-only-ledger-without-hash-chain.md`) closing `OI-1` for `v1.0.0` under the SRS §1.4 / `CA-3` database-enforced append-only scope decision, and updated `docs/admin-security.md`, `CHANGELOG.md`, `docs/traceability.csv`, and [[projects/2026-11-29-d09-admin-contract-diagrams-oi1]].

2026-11-30 · System wallets use the application ID provider on first start and when a currency is missing. The registration regression checks the seeded IDs alongside the user and wallet IDs. Added the frontend test and production build job and linked the Member A configuration and security evidence in the traceability matrix. [[projects/fr-1-wallets]]

2026-12-04 · Added [[projects/stage-two-design-review]] to the stage review index. Reviewed the design diagrams, transaction decisions and Second Brain workflows against main at `694fd4c`.

2026-12-04 · Local closeout review. Matched deposit, transfer, retry and lock-timeout requirements to tests. Documented the shared connection in [wallet design](../docs/wallet-design.md) and the single writer wait in [ADR 0006](../docs/adr/0006-sqlite-busy-timeout.md). The health route now declares the operation ID used by the API contract.

2026-12-04 · Moved the query and refine workflows under `skills/brain/`. ADR 0006 now links to [[resources/sqlite-begin-immediate-and-same-key-races]] for the lock-timeout decision.

2026-12-04 · [[projects/stage-three-testing-review|Stage 3 testing review]]. Added the isolated FR-1 to FR-5 wallet lifecycle test and linked the [test plan and results](../docs/testing.md), [traceability matrix](../docs/traceability.md) and [defect regressions](../docs/defects.md). Verified the live reference workload and all eight simulate-transfer steps on a disposable SQLite ledger.

2026-12-04 · Added the [system design document](../docs/design.md) to the Stage 3 submission. It brings the component architecture, UML class and transfer sequence diagrams, and SQLite ER diagram into one document and links to the existing deposit, history, reversal and reconciliation designs.
