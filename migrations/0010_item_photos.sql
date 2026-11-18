-- One catalog photo per watch, uploaded from the admin. The file itself lives in the media bucket (R2 `pt-photos`,
-- served at media.panamatreasures.com) under watches/<slug>/<hash>.<ext>; this row says which object is the piece's photo.
-- The publish job (scripts/fetch-watch-photos-from-d1.mjs) copies it to public/images/watches/catalog/<slug>.<ext>,
-- which is where the importer looks for a real photo. A piece with no real photo stays off the public site.
-- Additive: no existing table changes, so the previous admin version keeps working if this is applied first.
CREATE TABLE IF NOT EXISTS item_photos (
  item_id      TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  key          TEXT NOT NULL,                      -- 'watches/<slug>/<hash>.<ext>' in the bucket
  ext          TEXT NOT NULL CHECK (ext IN ('jpg', 'png')),
  bytes        INTEGER NOT NULL,
  uploaded_at  INTEGER NOT NULL,                   -- unix ms
  uploaded_by  TEXT NOT NULL
);
