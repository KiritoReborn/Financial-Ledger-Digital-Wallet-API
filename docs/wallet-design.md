# Wallet transaction boundaries

The SQLite adapter owns connection cleanup. Posting and idempotency receive
the same active connection from the HTTP handler.

```mermaid
classDiagram
    class SqliteDatabase {
        transaction(write)
    }
    class LedgerPoster
    class SqliteRunIdempotent
    class Clock
    class IdProvider
    LedgerPoster --> Clock
    LedgerPoster --> IdProvider
    SqliteRunIdempotent --> Clock
    DepositHandler ..> SqliteDatabase
    DepositHandler ..> SqliteRunIdempotent
    DepositHandler ..> LedgerPoster
```

## Deposit

```mermaid
sequenceDiagram
    participant User
    participant API
    participant DB as SQLite
    User->>API: Deposit with bearer token and idempotency key
    API->>DB: BEGIN IMMEDIATE, authenticate, verify ownership and check key
    alt New key
        API->>DB: Post clearing debit and wallet credit, record response
    else Matching replay
        DB-->>API: Stored result
    else Key reused with different input
        API->>DB: Roll back
        API-->>User: 422
    end
    opt New or replayed result
        API->>DB: Commit
        API-->>User: Transaction and replay header
    end
```

## Wallet history

```mermaid
sequenceDiagram
    participant User
    participant API
    participant DB as SQLite
    User->>API: Request wallet history with bearer token and optional cursor
    API->>DB: Open read transaction and authenticate
    API->>DB: Check wallet ownership
    alt Authorized
        API->>DB: Read ordered page within the same snapshot
        API-->>User: Entries and pagination cursor
    else Access denied
        API-->>User: Access error
    end
```

See also the [admin workflows](reversal-and-reconciliation-diagrams.md).
