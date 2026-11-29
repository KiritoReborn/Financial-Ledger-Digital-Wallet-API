# Financial Ledger design

The [SRS](../SRS.pdf) describes the component architecture and database ER
model. This document adds the class and interaction views from Appendix B
(SE-2). The [OpenAPI contract](api/openapi.yaml) defines the HTTP interface
and the [traceability matrix](traceability.csv) connects it to verification.

## Runtime structure

```mermaid
flowchart TD
    Web["React wallet UI"] --> API["FastAPI routes"]
    Contract["OpenAPI and Prism"] -. "mock API for development" .-> Web
    API --> Services["Ledger services"]
    API --> Provider["SQLite transaction provider"]
    Services -->|"use request connection"| Provider
    Provider --> DB["SQLite ledger"]
```

FastAPI handles validation, user and admin credentials, and the shared error
envelope. The provider owns connection and transaction lifetime. Startup
applies the numbered migrations and initializes admin and system wallets.
Prism runs separately as a development mock.

## UML class view

```mermaid
classDiagram
    direction TB
    class Transactions {
        <<interface>>
        +transaction(write)
    }
    class SqliteDatabase {
        +initialize()
        +transaction(write)
        +check()
    }
    class PostTransaction {
        <<interface>>
        +__call__(connection, request)
    }
    class LedgerPoster {
        +__call__(connection, request)
    }
    class Clock {
        <<interface>>
        +now()
    }
    class IdProvider {
        <<interface>>
        +new_id()
    }
    class RunIdempotent {
        <<interface>>
        +__call__(connection, request, operation)
    }
    class SqliteRunIdempotent {
        +__call__(connection, request, operation)
    }
    Transactions <|.. SqliteDatabase
    PostTransaction <|.. LedgerPoster
    RunIdempotent <|.. SqliteRunIdempotent
    LedgerPoster --> Clock
    LedgerPoster --> IdProvider
    SqliteRunIdempotent ..> PostTransaction : wraps a posting operation
```

The last dependency is indirect. The API passes an operation callback to the
idempotency service. The callback invokes the poster on the same connection.
See [contracts](../backend/app/contracts/__init__.py) and
[posting transaction ownership](adr/0001-posting-transaction-ownership.md).

## Deposit

```mermaid
sequenceDiagram
    actor H as Wallet holder
    participant A as Deposit route
    participant D as SQLite provider
    participant I as Idempotency
    participant P as LedgerPoster
    H->>A: POST deposit with key
    A->>D: Begin write transaction
    A->>A: Resolve bearer and validate key
    A->>I: Check operation scope and key
    alt New key and valid deposit
        I->>P: Debit system wallet, credit owned wallet
        P->>D: Write transaction, entries and balances
        I->>D: Store replay result
        A->>D: Commit
        A-->>H: 201 and replay flag false
    else Matching stored request
        I-->>A: Stored status and body
        A->>D: End transaction
        A-->>H: Stored response and replay flag true
    else Request or posting rejected
        A->>D: Roll back
        A-->>H: API error
    end
```

Transfer creation and same-key retry are shown in SRS Figure B-4.
[Deposit and transfer behavior](deposit-transfer.md) describes input and retry.

## Wallet history

```mermaid
sequenceDiagram
    actor H as Wallet holder
    participant A as History route
    participant D as SQLite snapshot
    participant S as History service
    H->>A: GET wallet history with limit and optional cursor
    A->>D: Open read-only snapshot after bearer parsing
    A->>D: Resolve bearer
    alt Authenticated request with valid pagination
        A->>S: Read history for the authenticated user
        S->>D: Check wallet ownership and select newest entries
        alt Owned wallet
            S-->>A: Page and exclusive next cursor
            A-->>H: 200
        else Missing or foreign wallet
            A-->>H: 404 or 403
        end
    else Unauthorized or invalid request
        A-->>H: 401 or 422
    end
```

History uses the SQLite entry ID as its exclusive cursor. Transfer details
use the same read boundary and allow either participant. [C06 verification](../brain/projects/2026-11-26-c06-history.md).

## Reversal

```mermaid
flowchart TD
    Request["Admin submits reversal with an idempotency key"] --> Auth{"Valid admin bearer and key?"}
    Auth -->|"No"| Denied["401"]
    Auth -->|"Yes"| Begin["Validate key and begin write"]
    Begin --> Identity{"Stored identity is admin?"}
    Identity -->|"No"| Denied
    Identity -->|"Yes"| Replay{"Stored result for this key?"}
    Replay -->|"Matching request"| Stored["Return stored result with replay flag"]
    Replay -->|"Conflict"| Abort["Roll back and return API error"]
    Replay -->|"New key"| Eligible{"Eligible original and sufficient funds?"}
    Eligible -->|"No"| Abort
    Eligible -->|"Yes"| Commit["Append mirrored posting, save replay row and commit"]
    Commit --> Created["201"]
```

The original transaction and entries stay in the ledger. The new reversal
points to the original ID. [Admin and reversal implementation](../backend/app/api/admin.py).

## Reconciliation

```mermaid
sequenceDiagram
    actor U as Administrator
    participant A as Admin route
    participant D as Read-only snapshot
    participant R as Reconciliation
    U->>A: GET admin reconcile with bearer and key
    A->>D: Open snapshot after credential check
    A->>D: Verify stored admin identity
    A->>R: Inspect the ledger on this snapshot
    R->>D: Read balances and entries for all four checks
    R-->>A: Check outcomes and any mismatches
    A-->>U: 200 report including ok
```

The four checks cover currency totals, double-entry structure, cached
balances and entry-to-wallet currency alignment. [Reconciliation implementation](../backend/app/services/reconciliation.py).

## Feature-owner integration

| Area | Review owner | Integration evidence |
| --- | --- | --- |
| Registration and wallet creation sequence | Harshith | Add the sequence from `fix/registration-wallet-providers` after it is published and reviewed. [Wallet dashboard PR #58](https://github.com/KiritoReborn/Financial-Ledger-Digital-Wallet-API/pull/58). |
| Deposit, transfer and retry | Pranav | Review the deposit sequence and existing SRS transfer sequence against the live API. [Transfer PR #39](https://github.com/KiritoReborn/Financial-Ledger-Digital-Wallet-API/pull/39). |
| Reversal and reconciliation | Jaswant | Review the integration diagrams above and supply any owner corrections. [Admin guide](admin-security.md). |
