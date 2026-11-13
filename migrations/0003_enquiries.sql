-- Moved here from db/schema.sql so every table is created by one migration path.
-- /api/go/whatsapp inserts into this table; until the DB binding and this
-- migration exist the insert silently no-ops.
CREATE TABLE IF NOT EXISTS enquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id TEXT,                -- items.id, e.g. "pt-001"; NULL for non-item CTAs (footer, sell-to-us)
  item_slug TEXT,              -- items.slug, for human-readable debugging
  channel TEXT NOT NULL,       -- 'card' | 'product-detail' | 'float' | 'footer' | 'home' | 'sell-to-us'
  created_at INTEGER NOT NULL, -- unix ms, set by the route handler
  sold INTEGER,                -- NULL = unknown (default), 0 = no, 1 = yes; updated later out of band
  sold_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_enquiries_item ON enquiries(item_id);
CREATE INDEX IF NOT EXISTS idx_enquiries_created ON enquiries(created_at);
