-- Edit audit trail: one row per changed field. Powers "audit + undo" in the admin
-- and, later, the "sold since" delta on dated catalogs.
CREATE TABLE IF NOT EXISTS item_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id    TEXT NOT NULL,                     -- not a FK: events outlive deleted items
  field      TEXT NOT NULL,                     -- 'price_usd', 'status', 'created', ...
  old_value  TEXT,
  new_value  TEXT,
  actor      TEXT NOT NULL,                     -- Access email, or 'seed' / 'script'
  at         INTEGER NOT NULL                   -- unix ms
);

CREATE INDEX IF NOT EXISTS idx_item_events_item ON item_events(item_id, at);
CREATE INDEX IF NOT EXISTS idx_item_events_at ON item_events(at);

-- Small key/value state: last_change_at (set by every write), last_published_at
-- (set by the publish job). The admin shows "unpublished changes" when the first
-- is newer than the second.
CREATE TABLE IF NOT EXISTS meta (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
);
