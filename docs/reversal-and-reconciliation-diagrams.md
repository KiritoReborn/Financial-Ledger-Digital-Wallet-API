# Reversal and Reconciliation Design Diagrams (`SE-2`)

Design-level sequence and flow diagrams deferred from **SRS Appendix B** (page 12)
for the administrative reversal (`POST /transactions/{id}/reverse`) and
read-only ledger reconciliation (`GET /admin/reconcile`) workflows
(`FR-4.1`–`FR-4.5`, `FR-5.1`–`FR-5.4`, `NFR-SEC-1`, `NFR-SEC-2`, `NFR-SEC-7`,
`NFR-REL-1`, `BR-5`–`BR-8`, `CA-3`).

---

## 1. Idempotent Transaction Reversal (`POST /transactions/{id}/reverse`)

### Sequence Diagram (`FR-2.4`–`FR-2.10`, `FR-3.1`, `FR-3.2`, `FR-4.2`–`FR-4.5`, `NFR-REL-1`)

```mermaid
sequenceDiagram
    actor Admin as Administrator
    participant API as REST API (admin.py)
    participant Idem as Idempotency (run_idempotent)
    participant Rev as Reversal (reverse_transaction)
    participant Post as Posting (LedgerPoster)
    participant DB as SQLite WAL Database

    Admin->>API: POST /transactions/{id}/reverse (Bearer <admin-token>, X-Admin-Key, Idempotency-Key)
    API->>API: is_admin() constant-time SHA-256 + hmac.compare_digest (token & key)
    alt Missing or invalid admin token / X-Admin-Key
        API-->>Admin: 401 UNAUTHENTICATED (WWW-Authenticate Bearer; DB not opened)
    end

    API->>API: parse_idempotency_key(Idempotency-Key)
    alt Missing/blank or malformed Idempotency-Key
        API-->>Admin: 400 IDEMPOTENCY_KEY_MISSING or 422 VALIDATION_ERROR
    end

    API->>DB: BEGIN IMMEDIATE (acquire WAL write lock, busy_timeout 5000 ms)
    alt Busy timeout elapsed
        DB-->>API: SQLITE_BUSY
        API-->>Admin: 503 DATABASE_BUSY (no application retry)
    end

    API->>DB: Verify authenticated_user_id(conn, auth) == ADMIN_ID
    alt Bearer token not bound to ADMIN_ID row
        API->>DB: ROLLBACK
        API-->>Admin: 401 UNAUTHENTICATED
    end

    API->>Idem: run_idempotent(ADMIN_ID, REVERSAL, key, txn_id, body)
    Idem->>DB: SELECT stored key row for (ADMIN_ID, REVERSAL, key)
    alt Stored key exists
        Idem->>Idem: Compare SHA-256 request_fingerprint
        alt Same fingerprint
            Idem-->>API: OperationResult(201, stored_body, replayed=true)
            API->>DB: COMMIT
            API-->>Admin: 201 REVERSAL JSON + Idempotent-Replayed true
        else Different fingerprint (different {id} or body)
            Idem-->>API: ApiError 422 IDEMPOTENCY_CONFLICT
            API->>DB: ROLLBACK
            API-->>Admin: 422 IDEMPOTENCY_CONFLICT
        end
    else New key
        Idem->>Rev: reverse_transaction(conn, txn_id, post_transaction)
        Rev->>DB: SELECT original txn and 2 ledger_entries; check reverses_txn_id
        alt Unknown txn / non-reversible REVERSAL / already reversed
            Rev-->>API: 404 NOT_FOUND / 422 NOT_REVERSIBLE / 409 ALREADY_REVERSED
            API->>DB: ROLLBACK (no idempotency key stored)
            API-->>Admin: 404 / 422 / 409 error envelope
        end

        Rev->>DB: Check non-system debit wallet balance_minor >= amount_minor
        alt Balance would fall below 0
            Rev-->>API: 422 INSUFFICIENT_FUNDS
            API->>DB: ROLLBACK (no idempotency key stored; retryable later)
            API-->>Admin: 422 INSUFFICIENT_FUNDS
        end

        Rev->>Post: post_transaction(REVERSAL, mirrored wallets, reverses_txn_id=txn_id)
        Post->>DB: Conditional debit update + credit update
        Post->>DB: INSERT transactions (REVERSAL) + 2 mirrored ledger_entries
        Post-->>Rev: PostedTransaction
        Rev-->>Idem: OperationResult(201, transaction_body, reversal_txn_id)
        Idem->>DB: INSERT idempotency_keys in same transaction
        Idem-->>API: OperationResult(201, transaction_body, replayed=false)
        API->>DB: COMMIT
        API-->>Admin: 201 REVERSAL JSON + Idempotent-Replayed false
    end
```

### Decision & Rollback Flowchart

```mermaid
flowchart TD
    Start["POST /transactions/{id}/reverse"] --> Auth{"Constant-time is_admin()?"}
    Auth -- "No" --> Err401["401 UNAUTHENTICATED (no DB touch)"]
    Auth -- "Yes" --> Key{"Valid Idempotency-Key?"}
    Key -- "Missing/blank" --> Err400["400 IDEMPOTENCY_KEY_MISSING"]
    Key -- "Bad format" --> Err422K["422 VALIDATION_ERROR"]
    Key -- "Valid" --> Lock["BEGIN IMMEDIATE (5000 ms timeout)"]
    Lock -- "SQLITE_BUSY" --> Err503["503 DATABASE_BUSY"]
    Lock -- "Acquired" --> AdminRow{"Token matches ADMIN_ID?"}
    AdminRow -- "No" --> Rb401["ROLLBACK -> 401 UNAUTHENTICATED"]
    AdminRow -- "Yes" --> IdemLookup{"Key stored for REVERSAL?"}
    IdemLookup -- "Yes, same hash" --> Replay["COMMIT -> 201 Idempotent-Replayed: true"]
    IdemLookup -- "Yes, different hash" --> Rb422C["ROLLBACK -> 422 IDEMPOTENCY_CONFLICT"]
    IdemLookup -- "No" --> Eligible{"Exists, DEPOSIT/TRANSFER, unreversed, funds OK?"}
    Eligible -- "Missing" --> Rb404["ROLLBACK -> 404 NOT_FOUND"]
    Eligible -- "Type REVERSAL" --> Rb422R["ROLLBACK -> 422 NOT_REVERSIBLE"]
    Eligible -- "Already reversed" --> Rb409["ROLLBACK -> 409 ALREADY_REVERSED"]
    Eligible -- "Low balance" --> Rb422F["ROLLBACK -> 422 INSUFFICIENT_FUNDS (no key stored)"]
    Eligible -- "Eligible" --> Post["LedgerPoster mirrored debit/credit + INSERT idempotency_keys"]
    Post --> Commit["COMMIT -> 201 Idempotent-Replayed: false"]
```

---

## 2. Read-Only Single-Snapshot Ledger Reconciliation (`GET /admin/reconcile`)

### Sequence Diagram (`FR-5.1`–`FR-5.4`, `NFR-PREC-1`, `BR-5`, `BR-8`)

```mermaid
sequenceDiagram
    actor Admin as Administrator
    participant API as REST API (admin.py)
    participant Rec as Reconciliation (reconcile)
    participant DB as SQLite WAL Database (mode=ro)

    Admin->>API: GET /admin/reconcile (Bearer <admin-token>, X-Admin-Key)
    API->>API: is_admin() constant-time SHA-256 + hmac.compare_digest (token & key)
    alt Missing or invalid admin token / X-Admin-Key
        API-->>Admin: 401 UNAUTHENTICATED (WWW-Authenticate Bearer; DB not opened)
    end

    API->>DB: Open read-only connection (mode=ro, PRAGMA query_only=ON)
    API->>DB: BEGIN DEFERRED (pins single WAL read snapshot)
    API->>DB: Verify authenticated_user_id(conn, auth) == ADMIN_ID
    alt Bearer token not bound to ADMIN_ID row
        API->>DB: ROLLBACK
        API-->>Admin: 401 UNAUTHENTICATED
    end

    API->>Rec: reconcile(conn)
    Rec->>DB: Check (a) ledger_entries grouped by currency (Python int sums)
    Rec->>DB: Check (b) transactions joined to entries (2 entries: 1 DEBIT, 1 CREDIT, 1 currency, equal amount)
    Rec->>DB: Check (c) wallets.balance_minor vs. Python int SUM(CREDIT) - SUM(DEBIT)
    Rec->>DB: Check (d) ledger_entries.currency vs. wallets.currency
    Rec-->>API: ReconciliationReport(ok, checks, mismatches)

    API->>DB: ROLLBACK (read-only snapshot ends with zero writes)
    API-->>Admin: 200 { ok, checks, mismatches } (ok=false still returns HTTP 200)
```

### Single-Snapshot WAL Isolation (`FR-5.4`)

```mermaid
flowchart LR
    Open["Open SQLite URI ?mode=ro"] --> QueryOnly["PRAGMA query_only = ON"]
    QueryOnly --> Snap["BEGIN DEFERRED (pins WAL read mark)"]
    Snap --> CheckA["(a) currencies_balanced (Python int totals)"]
    CheckA --> CheckB["(b) transactions_valid (2 mirrored entries/txn)"]
    CheckB --> CheckC["(c) wallet_balances_match (cached vs. entries)"]
    CheckC --> CheckD["(d) entry_currencies_match (entry vs. wallet)"]
    CheckD --> EndSnap["ROLLBACK (zero mutations)"]
    EndSnap --> Reply["HTTP 200 {ok, checks, mismatches}"]

    Writers["Concurrent WAL Writers (DEPOSIT / TRANSFER / REVERSAL)"] -. "Isolated above snapshot read mark" .- Snap
```
