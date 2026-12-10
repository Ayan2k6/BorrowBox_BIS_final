# Current database

The database contains eleven tables: accounts, sessions, catalog tables, favorites and four lending tables. IDs are SQLite integer primary keys, except the session token hash and the composite favorites key.

```mermaid
erDiagram
    users ||--o{ items : owns
    users ||--o{ sessions : signs_in
    users ||--o{ favorites : saves
    categories ||--o{ items : groups
    locations ||--o{ items : pickup
    items ||--o| item_photos : has
    items ||--o{ favorites : appears_in
    users {
        INTEGER id PK
        TEXT name
        TEXT email UK
        TEXT password_hash
        TEXT role
        TEXT bio
        TEXT created_at
    }
    sessions {
        TEXT token_hash PK
        INTEGER user_id FK
        INTEGER expires_at
    }
    categories {
        INTEGER id PK
        TEXT slug UK
        TEXT name_en
        TEXT name_ru
    }
    locations {
        INTEGER id PK
        TEXT name_en
        TEXT name_ru
    }
    items {
        INTEGER id PK
        INTEGER owner_id FK
        INTEGER category_id FK
        INTEGER location_id FK
        TEXT title
        TEXT description
        TEXT condition
        INTEGER max_days
        INTEGER active
        TEXT art
        TEXT created_at
        TEXT updated_at
    }
    item_photos {
        INTEGER id PK
        INTEGER item_id FK,UK
        TEXT mime_type
        BLOB bytes
        TEXT created_at
    }
    favorites {
        INTEGER user_id PK,FK
        INTEGER item_id PK,FK
        TEXT created_at
    }
```

Each item has one owner, one category and one pickup location. An item may have one uploaded photograph. The unique item_id in item_photos enforces that limit. Favorites connects users and items with a composite primary key, so saving an item twice does not create a duplicate.

The server creates the database using server/schema.sql. Foreign keys are enabled. It uses parameterized queries for user input. Pausing an item changes active; it does not remove its record.

## Lending relationships

```mermaid
erDiagram
    users ||--o{ bookings : borrows
    items ||--o{ bookings : requested
    bookings ||--|{ booking_events : records
    users ||--o{ booking_events : acts
    bookings ||--o{ notifications : triggers
    users ||--o{ notifications : receives
    bookings ||--o| reviews : reviewed
    users ||--o{ reviews : writes
    bookings {
        INTEGER id PK
        INTEGER item_id FK
        INTEGER borrower_id FK
        TEXT start_date
        TEXT end_date
        TEXT status
        TEXT message
        TEXT created_at
        TEXT updated_at
    }
    booking_events {
        INTEGER id PK
        INTEGER booking_id FK
        INTEGER actor_id FK
        TEXT old_status
        TEXT new_status
        TEXT created_at
    }
    notifications {
        INTEGER id PK
        INTEGER recipient_id FK
        INTEGER booking_id FK
        TEXT message_key
        INTEGER is_read
        TEXT created_at
    }
    reviews {
        INTEGER id PK
        INTEGER booking_id FK,UK
        INTEGER author_id FK
        INTEGER rating
        TEXT comment
        TEXT created_at
    }
```

The owner comes from `items.owner_id`; a listing with booking history cannot change owner or be deleted. Archive it with `active=false`. Reviews are unique per booking and require the borrower and a confirmed return. Booking events include the initial request and every successful transition; failed operations add no event or notification.

Both calendar dates are included. Approved and borrowed bookings block overlapping periods. Creation and approval use `BEGIN IMMEDIATE`, with all checks and writes inside a synchronous transaction. No request awaits external work while holding that transaction.

The schema migration adds tables and indexes with `IF NOT EXISTS`, then sets `user_version=2`. It does not rebuild existing tables or replace data. The integration suite opens an old seven-table database, exercises the new workflow, reopens it and checks foreign-key integrity.
