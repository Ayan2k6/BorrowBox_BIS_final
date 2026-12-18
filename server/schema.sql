PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
  bio TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ru TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS locations (
  id INTEGER PRIMARY KEY,
  name_en TEXT NOT NULL,
  name_ru TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  location_id INTEGER NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  translations_json TEXT NOT NULL DEFAULT '{}',
  condition TEXT NOT NULL CHECK (condition IN ('like_new', 'good', 'used')),
  max_days INTEGER NOT NULL CHECK (max_days BETWEEN 1 AND 30),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  art TEXT NOT NULL DEFAULT 'box',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS item_photos (
  id INTEGER PRIMARY KEY,
  item_id INTEGER NOT NULL UNIQUE REFERENCES items(id) ON DELETE CASCADE,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/webp')),
  bytes BLOB NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, item_id)
);

CREATE INDEX IF NOT EXISTS items_owner ON items(owner_id);
CREATE INDEX IF NOT EXISTS items_catalog ON items(active, category_id, location_id);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);

-- Additive, idempotent migration: existing accounts, listings and sessions survive.
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  borrower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL CHECK (end_date >= start_date),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'borrowed', 'returned')),
  message TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS booking_events (
  id INTEGER PRIMARY KEY,
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  actor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  old_status TEXT,
  new_status TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY,
  recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  message_key TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY,
  booking_id INTEGER NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE RESTRICT,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS bookings_availability ON bookings(item_id, status, start_date, end_date);
CREATE INDEX IF NOT EXISTS bookings_borrower ON bookings(borrower_id);
CREATE INDEX IF NOT EXISTS notifications_recipient ON notifications(recipient_id, is_read);
CREATE INDEX IF NOT EXISTS booking_events_booking ON booking_events(booking_id, id);

CREATE TABLE IF NOT EXISTS wishlist (
  id INTEGER PRIMARY KEY,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  title_key TEXT NOT NULL,
  description TEXT NOT NULL,
  format TEXT NOT NULL CHECK (format IN ('loan', 'on_site')),
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'planned', 'available')),
  location_id INTEGER REFERENCES locations(id) ON DELETE RESTRICT,
  room TEXT NOT NULL DEFAULT '',
  UNIQUE (title_key, format),
  CHECK ((format = 'loan' AND location_id IS NULL) OR (format = 'on_site' AND location_id IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS wishlist_votes (
  wish_id INTEGER NOT NULL REFERENCES wishlist(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (wish_id, user_id)
);

CREATE TABLE IF NOT EXISTS listing_publication (
  item_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('campus', 'student')),
  revision INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  reason TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS listing_publication_status ON listing_publication(status, item_id);

-- Campus stock uses numbered physical copies and tracks time slots independently of legacy loans.
CREATE TABLE IF NOT EXISTS campus_stock (
  item_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 500),
  format TEXT NOT NULL DEFAULT 'loan' CHECK (format IN ('loan', 'on_site')),
  room TEXT NOT NULL DEFAULT '',
  condition TEXT NOT NULL CHECK (condition IN ('new', 'like_new', 'good', 'used'))
);

CREATE TABLE IF NOT EXISTS campus_allocations (
  booking_id INTEGER PRIMARY KEY REFERENCES bookings(id) ON DELETE RESTRICT,
  unit_number INTEGER NOT NULL CHECK (unit_number BETWEEN 1 AND 500)
);

CREATE TABLE IF NOT EXISTS campus_visits (
  booking_id INTEGER PRIMARY KEY REFERENCES bookings(id) ON DELETE RESTRICT,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL CHECK (end_time > start_time)
);

-- Consumable supplies retain their own format without changing existing stock constraints.
CREATE TABLE IF NOT EXISTS campus_giveaways (
  item_id INTEGER PRIMARY KEY REFERENCES campus_stock(item_id) ON DELETE CASCADE
);

-- Larger consumable batches are additive: never rebuild the existing stock/allocation tables.
CREATE TABLE IF NOT EXISTS campus_giveaway_quantities (
  item_id INTEGER PRIMARY KEY REFERENCES campus_giveaways(item_id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 501 AND 10000)
);

CREATE TABLE IF NOT EXISTS campus_extra_allocations (
  booking_id INTEGER PRIMARY KEY REFERENCES bookings(id) ON DELETE RESTRICT,
  unit_number INTEGER NOT NULL CHECK (unit_number BETWEEN 501 AND 10000)
);

CREATE VIEW IF NOT EXISTS campus_all_allocations AS
  SELECT booking_id, unit_number FROM campus_allocations
  UNION ALL
  SELECT booking_id, unit_number FROM campus_extra_allocations;

