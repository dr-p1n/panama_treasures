-- Jewelry and gems: the second catalog (the first is watches). Same `items` table (kind 'jewelry' or 'gem', ids `pj-NNN` / `pg-NNN`),
-- same item_events history and item_photos, but its own specs table: a ring has a material, a weight and stones, not a movement and a case.
-- Nothing here touches a watch: every watch query already filters kind = 'watch' or joins watch_specs, and the public site and the
-- publish job read watches only. Additive: the previous admin version keeps working if this is applied first.
--
-- The approval queue for new jewelry (a jewelry twin of catalog_drafts) is a later step; until then only an owner adds a piece.
CREATE TABLE IF NOT EXISTS jewelry_specs (
  item_id         TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  category        TEXT NOT NULL CHECK (category IN ('ring', 'necklace', 'bracelet', 'earrings', 'pendant', 'chain', 'gem', 'other')),
  title_es        TEXT NOT NULL,
  title_en        TEXT NOT NULL DEFAULT '',        -- empty = the site falls back to the Spanish title
  reference       TEXT NOT NULL DEFAULT '',
  material        TEXT NOT NULL DEFAULT '',        -- free text as the shop writes it: "Oro 18k", "Platino"
  weight_g        REAL NOT NULL DEFAULT 0,         -- 0 = unknown
  stones          TEXT NOT NULL DEFAULT '',        -- free text: "Diamante 0.50 ct"; empty = no stone
  has_certificate INTEGER NOT NULL DEFAULT 0 CHECK (has_certificate IN (0, 1)),
  has_box         INTEGER NOT NULL DEFAULT 0 CHECK (has_box IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_jewelry_category ON jewelry_specs(category);
