# Current database

The database contains seven tables. Six describe accounts, the catalog and saved items; sessions handles sign-in. IDs are SQLite integer primary keys, except the session token hash and the composite favorites key.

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

The final model will add bookings, booking_events, notifications and reviews. See INSAR_HANDOFF.md. Add those tables to the final presentation diagram after implementing them.
