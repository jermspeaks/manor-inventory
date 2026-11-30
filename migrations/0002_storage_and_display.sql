-- 1. Second floor redrawn from the owner's sketch (2026-11-29). Existing rows keep their ids, so items stay put.
UPDATE rooms SET slug = 'second-bathroom',    name = 'Bathroom',             sort = 3 WHERE slug = 'second-restroom';
UPDATE rooms SET slug = 'second-main-closet', name = 'Main Bedroom Closet',  sort = 4 WHERE slug = 'second-closet';
UPDATE rooms SET sort = 1 WHERE slug = 'second-main-bedroom';
UPDATE rooms SET sort = 2 WHERE slug = 'second-guest-bedroom';
UPDATE rooms SET sort = 7 WHERE slug = 'second-hallway';

INSERT INTO rooms (floor, slug, name, sort) VALUES
  ('second', 'second-guest-closet', 'Guest Bedroom Closet', 5),
  ('second', 'second-hall-closet',  'Hallway Closet',       6),
  ('second', 'second-stairs',       'Stairs to First Floor', 8),
  -- Outdoor areas, drawn as a strip below the first floor (ground level).
  ('first',  'first-front-yard',    'Front Yard',           11),
  ('first',  'first-house-stairs',  'Stairs to House',      12),
  ('first',  'first-garage',        'Garage',               13),
  ('first',  'first-back-porch',    'Back Porch',           14),
  ('first',  'first-backyard',      'Backyard',             15);

-- 2. An item now has a storage place (where it lives) and an optional display place (where it is shown),
--    plus whether it is out right now. The existing room and spot become the storage place.
ALTER TABLE items RENAME COLUMN room_id TO storage_room_id;
ALTER TABLE items RENAME COLUMN spot TO storage_spot;
ALTER TABLE items ADD COLUMN display_room_id INTEGER REFERENCES rooms(id);
ALTER TABLE items ADD COLUMN display_spot TEXT;
-- 1 = out on display. Only valid with a display_room_id (enforced in the app).
ALTER TABLE items ADD COLUMN is_displayed INTEGER NOT NULL DEFAULT 0 CHECK (is_displayed IN (0, 1));

CREATE INDEX items_display_room ON items (display_room_id, updated_at DESC);
CREATE INDEX items_displayed    ON items (is_displayed, updated_at DESC);
