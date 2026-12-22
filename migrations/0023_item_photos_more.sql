-- Up to four photos per watch: front (the cover, item_photos, migration 0010), back (item_photos_back, 0019), and now a SIDE view
-- ("Lateral") and a DETAIL ("Detalle"). Only the front is needed for a piece to be on the site; the other three are optional and show,
-- in that order, after the cover in the gallery of the piece's page.
-- Same shape as item_photos_back on purpose. Bucket keys: watches/<slug>/side-<hash>.<ext> and watches/<slug>/detail-<hash>.<ext>;
-- the publish job (scripts/fetch-watch-photos-from-d1.mjs) copies them to public/images/watches/catalog/<slug>.side.<ext> / <slug>.detail.<ext>.
-- Additive: two new tables and six optional columns, so the previous admin version keeps working if this is applied first.
CREATE TABLE IF NOT EXISTS item_photos_side (
  item_id      TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  key          TEXT NOT NULL,
  ext          TEXT NOT NULL CHECK (ext IN ('jpg', 'png')),
  bytes        INTEGER NOT NULL,
  uploaded_at  INTEGER NOT NULL,
  uploaded_by  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS item_photos_detail (
  item_id      TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  key          TEXT NOT NULL,
  ext          TEXT NOT NULL CHECK (ext IN ('jpg', 'png')),
  bytes        INTEGER NOT NULL,
  uploaded_at  INTEGER NOT NULL,
  uploaded_by  TEXT NOT NULL
);

-- The same optional photos while a piece waits for approval (copied into the tables above when an owner approves it).
ALTER TABLE catalog_drafts ADD COLUMN photo_side_key    TEXT;
ALTER TABLE catalog_drafts ADD COLUMN photo_side_ext    TEXT CHECK (photo_side_ext IN ('jpg', 'png'));
ALTER TABLE catalog_drafts ADD COLUMN photo_side_bytes  INTEGER;
ALTER TABLE catalog_drafts ADD COLUMN photo_detail_key   TEXT;
ALTER TABLE catalog_drafts ADD COLUMN photo_detail_ext   TEXT CHECK (photo_detail_ext IN ('jpg', 'png'));
ALTER TABLE catalog_drafts ADD COLUMN photo_detail_bytes INTEGER;
