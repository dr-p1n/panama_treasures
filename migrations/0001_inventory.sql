-- Inventory core. D1 is the source of truth for what the shop stocks; the public
-- site is a prerendered snapshot exported from here (scripts/export-d1-to-csv.py
-- -> scripts/import-catalog-csv.py), so these tables hold exactly what that
-- importer needs today. Jewelry and gem spec tables arrive with their own
-- migrations.
--
-- Ids and slugs are assigned once and never reused: enquiries, compare links and
-- Search Console all key on them. The legacy importer assigned ids by CSV row
-- position; that is why the export passes Id and Slug explicitly.
CREATE TABLE IF NOT EXISTS items (
  id          TEXT PRIMARY KEY,                 -- 'pt-001' watches; later 'pj-…' jewelry, 'pg-…' gems
  kind        TEXT NOT NULL CHECK (kind IN ('watch', 'jewelry', 'gem')),
  slug        TEXT NOT NULL UNIQUE,
  status      TEXT NOT NULL DEFAULT 'Available' CHECK (status IN ('Available', 'Reserved', 'Sold')),
  price_usd   INTEGER NOT NULL CHECK (price_usd >= 0),
  sort_order  INTEGER NOT NULL,                 -- catalog order; the importer keeps it
  created_at  INTEGER NOT NULL,                 -- unix ms
  updated_at  INTEGER NOT NULL,
  sold_at     INTEGER
);

CREATE INDEX IF NOT EXISTS idx_items_kind_status ON items(kind, status, sort_order);

-- Exactly the CSV's eight columns (Marca, Referencia, Modelo, Size, Movement,
-- Caja, Papeles, Precio) minus price and status, which live on items.
CREATE TABLE IF NOT EXISTS watch_specs (
  item_id       TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  brand         TEXT NOT NULL,                  -- display form, e.g. 'TAG Heuer'
  model         TEXT NOT NULL,
  reference     TEXT NOT NULL DEFAULT '',
  movement      TEXT NOT NULL CHECK (movement IN ('Automatic', 'Quartz', 'Mechanic')),
  case_size_mm  REAL NOT NULL DEFAULT 0,        -- 0 = unknown
  has_box       INTEGER NOT NULL DEFAULT 0 CHECK (has_box IN (0, 1)),
  has_papers    INTEGER NOT NULL DEFAULT 0 CHECK (has_papers IN (0, 1))
);
