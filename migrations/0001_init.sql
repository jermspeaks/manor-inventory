CREATE TABLE rooms (
  id    INTEGER PRIMARY KEY AUTOINCREMENT,
  floor TEXT NOT NULL CHECK (floor IN ('basement','first','second')),
  slug  TEXT NOT NULL UNIQUE,
  name  TEXT NOT NULL,
  sort  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE categories (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  kind TEXT NOT NULL DEFAULT 'general' CHECK (kind IN ('general','holiday'))
);

CREATE TABLE items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT,
  room_id     INTEGER NOT NULL REFERENCES rooms(id),
  spot        TEXT,
  photo_key   TEXT,
  updated_by  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE item_categories (
  item_id     INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  PRIMARY KEY (item_id, category_id)
);

-- D1 bills rows scanned: lists must be able to use an index for ORDER BY ... LIMIT.
CREATE INDEX items_room_updated  ON items (room_id, updated_at DESC);
CREATE INDEX items_updated       ON items (updated_at DESC);
CREATE INDEX item_categories_cat ON item_categories (category_id, item_id);

INSERT INTO rooms (floor, slug, name, sort) VALUES
  ('basement', 'basement',                 'Basement',               1),
  ('first',    'first-foyer',              'Foyer',                  1),
  ('first',    'first-living-room',        'Living Room',            2),
  ('first',    'first-tea-room',           'Tea Room',               3),
  ('first',    'first-dining-room',        'Dining Room',            4),
  ('first',    'first-kitchen',            'Kitchen',                5),
  ('first',    'first-hallway',            'Hallway',                6),
  ('first',    'first-bedroom',            'Bedroom',                7),
  ('first',    'first-restroom',           'Restroom',               8),
  ('first',    'first-stairs-to-second',   'Stairs to Second Floor', 9),
  ('first',    'first-stairs-to-basement', 'Stairs to Basement',     10),
  ('second',   'second-main-bedroom',      'Main Bedroom',           1),
  ('second',   'second-guest-bedroom',     'Guest Bedroom',          2),
  ('second',   'second-closet',            'Closet',                 3),
  ('second',   'second-hallway',           'Hallway',                4),
  ('second',   'second-restroom',          'Restroom',               5);
