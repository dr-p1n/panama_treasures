-- The approval queue for new catalog pieces: the "staging database" in front of `items`.
--
-- Anything that wants to ENTER the catalog (a manual "Nueva pieza" from an editor, a CSV or Excel import from anyone)
-- lands here first as `pending`. Only an owner moves a row into `items` (status 'approved'); until then the publish job,
-- the public site and every export see nothing, because they read `items` only. A rejected or withdrawn row stays as history.
-- Same D1 as `items` on purpose: a second database could not approve a row atomically, and the code-level staging
-- environment (branch `staging`, its own D1) is a different thing and stays as it is.
--
-- Additive: no existing table changes, so the previous admin version keeps working if this is applied first.
CREATE TABLE IF NOT EXISTS catalog_drafts (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  source        TEXT NOT NULL CHECK (source IN ('manual', 'import')),
  batch         TEXT NOT NULL DEFAULT '',      -- 'imp-<unix ms>' for one import, '' for a manual piece
  batch_label   TEXT NOT NULL DEFAULT '',      -- the file name the shop uploaded (display only)
  -- exactly what "Nueva pieza" takes, already validated and cleaned
  slug          TEXT NOT NULL,
  brand         TEXT NOT NULL,
  model         TEXT NOT NULL,
  reference     TEXT NOT NULL DEFAULT '',
  movement      TEXT NOT NULL CHECK (movement IN ('Automatic', 'Quartz', 'Mechanic')),
  case_size_mm  REAL NOT NULL DEFAULT 0,
  has_box       INTEGER NOT NULL DEFAULT 0 CHECK (has_box IN (0, 1)),
  has_papers    INTEGER NOT NULL DEFAULT 0 CHECK (has_papers IN (0, 1)),
  price_usd     INTEGER NOT NULL CHECK (price_usd >= 0),
  item_status   TEXT NOT NULL DEFAULT 'Available' CHECK (item_status IN ('Available', 'Reserved', 'Sold')),
  -- optional photo, uploaded while the row is pending to watches/<slug>/<hash>.<ext>; copied into item_photos on approval
  photo_key     TEXT,
  photo_ext     TEXT CHECK (photo_ext IN ('jpg', 'png')),
  photo_bytes   INTEGER,
  submitted_by  TEXT NOT NULL,
  submitted_at  INTEGER NOT NULL,              -- unix ms
  decided_by    TEXT,
  decided_at    INTEGER,
  reject_reason TEXT NOT NULL DEFAULT '',
  item_id       TEXT                           -- the pt-NNN this row became, once approved
);

-- One pending row per slug: the same piece cannot wait in the queue twice. Decided rows are history and may repeat.
CREATE UNIQUE INDEX IF NOT EXISTS idx_catalog_drafts_pending_slug ON catalog_drafts(slug) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_catalog_drafts_status ON catalog_drafts(status, submitted_at);
