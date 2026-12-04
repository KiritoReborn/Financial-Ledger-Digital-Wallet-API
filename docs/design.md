# Financial Ledger & Digital Wallet API design

This design implements the [software requirements specification](../SRS.pdf) for a single-host wallet with simulated INR, USD and JPY funds. The ledger records deposits, same-currency transfers and reversals as pairs of equal debit and credit entries. Wallet balances are stored as signed 64-bit integers in minor units and updated with each posting.

## System architecture

```mermaid
flowchart LR
    Browser["Wallet holder or administrator"]
    Skill["Python simulate-transfer skill"]
    UI["React SPA / shared API client"]
    subgraph API["FastAPI application"]
        HTTP["Middleware and route handlers"]
        Reads["Wallet history and reconciliation"]
        Idem["Idempotency service"]
        Posting["Transfer and reversal services / LedgerPoster"]
        DB["SQLite connection and transaction provider"]
    end
    Store[("SQLite file / WAL mode")]

    Browser --> UI
    UI -->|JSON over /api| HTTP
    Skill -->|JSON over HTTP| HTTP
    HTTP -->|Read-only operations| Reads
    HTTP -->|Financial writes| Idem
    Idem -->|New request| Posting
    HTTP -->|Opens transactions| DB
    Reads -->|Reads on supplied connection| Store
    Idem -->|Reads and saves replay result| Store
    Posting -->|Writes entries and balances| Store
    DB -->|Manages connection and transaction| Store
```

- **Presentation.** React provides registration, wallet, deposit, transfer, history, concurrency demo and admin screens. The shared API client sends requests through `/api`. Vite rewrites that prefix to the FastAPI server during development. The built app uses a reverse proxy and SPA fallback. [Frontend setup](../frontend/README.md)
- **HTTP boundary.** FastAPI validates the request, enforces authentication and ownership, and opens the database transaction. Middleware assigns request IDs, sanitizes errors and logs, limits POST bodies to 16 KiB, and allows one configured CORS origin. [Application factory](../backend/app/main.py) · [Request middleware](../backend/app/http.py)
- **Services and persistence.** Posting and idempotency use the connection supplied by the route. Database startup applies numbered migrations, bootstraps the admin account and ensures one system wallet per currency. WAL allows concurrent readers, with one writer at a time. The write provider uses a five-second SQLite busy timeout and returns `503 DATABASE_BUSY` through the HTTP layer if the lock cannot be acquired. [Database provider](../backend/app/database.py) · [Busy-timeout decision](adr/0006-sqlite-busy-timeout.md)
- **Authentication.** Registration returns a bearer token once and stores its digest. Wallet routes check the caller's ownership. Transfer details are visible to either participant. Reversal and reconciliation require both the admin bearer token and `X-Admin-Key`. Demonstration credentials are supplied at startup through environment variables. [Authentication decision](adr/0003-registration-token-storage.md) · [Admin operations](admin-security.md)

## UML class diagram

The application factory assembles the concrete providers. The `Transactions`, `PostTransaction` and `RunIdempotent` protocols define the boundaries used by the handlers and test doubles. The HTTP handler owns the transaction lifetime. Both write services receive the same connection. [Service contracts](../backend/app/contracts/__init__.py) · [Transaction ownership decision](adr/0001-posting-transaction-ownership.md)

```mermaid
classDiagram
    direction LR
    class Transactions {
        <<interface>>
        transaction(write)
    }
    class PostTransaction {
        <<interface>>
        __call__(connection, request)
    }
    class RunIdempotent {
        <<interface>>
        __call__(connection, request, operation)
    }
    class Clock {
        <<interface>>
        now()
    }
    class IdProvider {
        <<interface>>
        new_id()
    }
    class SqliteDatabase {
        initialize()
        transaction(write)
        check()
    }
    class LedgerPoster
    class SqliteRunIdempotent

    Transactions <|.. SqliteDatabase
    PostTransaction <|.. LedgerPoster
    RunIdempotent <|.. SqliteRunIdempotent
    LedgerPoster ..> Clock
    LedgerPoster ..> IdProvider
    SqliteRunIdempotent ..> Clock
```

## UML sequence diagram for a transfer and retry

A client that loses the response can repeat the transfer with the same key and request body. The idempotency service scopes the lookup by user, operation and key, then compares the request fingerprint. An accepted posting and its replay record commit together. A failed posting rolls back both. [Transfer route](../backend/app/api/transfers.py) · [Idempotency decision](adr/0002-idempotency-fingerprint-and-replay.md)

```mermaid
sequenceDiagram
    actor Client
    participant API as Transfer handler
    participant Replay as Idempotency service
    participant Transfer as Transfer service
    participant Post as LedgerPoster
    participant DB as SQLite

    Client->>API: POST /transfers with bearer token and key
    API->>DB: BEGIN IMMEDIATE and look up bearer digest
    API->>Replay: Check key and normalized request
    Replay->>DB: Look up key and fingerprint
    alt New key and valid transfer
        Replay->>Transfer: Run new transfer
        Transfer->>DB: Check sender ownership and wallet existence
        Transfer->>Post: Post the transfer
        Post->>DB: Insert transfer and both entries, update both balances
        Replay->>DB: Save response and transaction ID
        Replay-->>API: New result
        API->>DB: Commit
        API-->>Client: 201 with Idempotent-Replayed false
    else Same key and matching request
        Replay-->>API: Stored status and body
        API->>DB: Close transaction
        API-->>Client: 201 with Idempotent-Replayed true
    else Same key and different request
        Replay-->>API: IDEMPOTENCY_CONFLICT
        API->>DB: Roll back
        API-->>Client: 422
    end
    Note over API,DB: Any failed posting rolls back before an error response.
```

## Ledger operations

| Operation | Design |
| --- | --- |
| Registration and wallet creation | Create a user with a unique normalized email. A user can own at most one wallet in each supported currency. |
| Simulated deposit | Debit the currency's system wallet and credit the caller's wallet. A system wallet may have a negative balance. |
| Transfer | Verify sender ownership, require matching currencies and enough funds, and post one debit plus one credit. |
| Wallet history | Check wallet ownership and read entries newest first within one snapshot. The cursor is an exclusive ledger-entry ID. |
| Reversal | Append a compensating transaction with swapped debit and credit entries and a link to the original. Each deposit or transfer can be reversed once, if the debited wallet can cover the reversal. |
| Reconciliation | Read one consistent snapshot and compare total debits and credits per currency, transaction entry pairs, cached wallet balances, and entry currencies against wallet currencies. |

See the [OpenAPI contract](api/openapi.yaml), [deposit and history diagrams](wallet-design.md), and [reversal and reconciliation diagrams](reversal-and-reconciliation-diagrams.md) for the API shapes and additional workflows.

## SQLite entity–relationship diagram

```mermaid
erDiagram
    USERS |o..o{ WALLETS : owns
    USERS ||--o{ IDEMPOTENCY_KEYS : scopes
    WALLETS ||..o{ LEDGER_ENTRIES : records
    TRANSACTIONS ||..o{ LEDGER_ENTRIES : contains
    TRANSACTIONS ||..o{ IDEMPOTENCY_KEYS : backs
    TRANSACTIONS |o..o| TRANSACTIONS : reverses

    USERS {
        text id PK
        text name
        text email UK
        text token_hash UK
        text created_at
    }
    WALLETS {
        text id PK
        text user_id FK "Nullable for system wallets"
        text currency
        integer balance_minor
        integer is_system
        text created_at
    }
    TRANSACTIONS {
        text id PK
        text type
        text reverses_txn_id FK, UK "Nullable for deposits and transfers"
        text description
        text created_at
    }
    LEDGER_ENTRIES {
        integer id PK "Monotonic entry identifier"
        text txn_id FK
        text wallet_id FK
        text direction
        integer amount_minor
        text currency
        text created_at
    }
    IDEMPOTENCY_KEYS {
        text user_id PK, FK
        text scope PK
        text key PK
        text request_hash
        integer response_status
        text response_body
        text txn_id FK
        text created_at
    }
    SCHEMA_MIGRATIONS {
        integer version PK
        text applied_at
    }
```

The ER diagram shows SQLite relationship cardinalities. The posting service writes exactly two entries per transaction, and reconciliation checks that invariant. SQLite enforces the composite idempotency key, the unique reversal reference, the user-and-currency wallet constraint and one system wallet per currency. Migration 002 blocks updates and deletes on transactions and entries. Those triggers protect normal SQL operations. Direct access to the database file is outside that guarantee. [Initial schema](../db/migrations/001_initial_schema.sql) · [Immutability migration](../db/migrations/002_immutability_triggers.sql) · [Append-only decision](adr/0005-append-only-ledger-without-hash-chain.md)

## Requirements and verification

The [traceability matrix](traceability.md) maps FR-1 through FR-5 to the implementation's tests. The [Stage 3 testing report](testing.md) records the isolated SQLite system test, stress workload and skill evaluation.
