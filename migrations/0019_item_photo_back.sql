-- A second photo per watch: the BACK of the piece. The first photo (item_photos, migration 0010) stays the front and the card cover;
-- the back is optional and only ever shows as the second picture in the gallery of the piece's page.
-- Same shape as item_photos on purpose. The file lives in the media bucket under watches/<slug>/back-<hash>.<ext>; the publish job
-- (scripts/fetch-watch-photos-from-d1.mjs) copies it to public/images/watches/catalog/<slug>.back.<ext> and the importer adds it to `images`.
-- Additive: one new table and three optional columns, so the previous admin version keeps working if this is applied first.
CREATE TABLE IF NOT EXISTS item_photos_back (
  item_id      TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  key          TEXT NOT NULL,                      -- 'watches/<slug>/back-<hash>.<ext>' in the bucket
  ext          TEXT NOT NULL CHECK (ext IN ('jpg', 'png')),
  bytes        INTEGER NOT NULL,
  uploaded_at  INTEGER NOT NULL,                   -- unix ms
  uploaded_by  TEXT NOT NULL
);

-- The same optional back photo while a piece waits for approval (copied into item_photos_back when an owner approves it).
ALTER TABLE catalog_drafts ADD COLUMN photo_back_key   TEXT;
ALTER TABLE catalog_drafts ADD COLUMN photo_back_ext   TEXT CHECK (photo_back_ext IN ('jpg', 'png'));
ALTER TABLE catalog_drafts ADD COLUMN photo_back_bytes INTEGER;
