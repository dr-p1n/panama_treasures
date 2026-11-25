-- The approval queue for new jewelry and gems: a jewelry twin of catalog_drafts (migration 0011), kept apart from the watch queue.
--
-- Anything that wants to ENTER the second catalog (a manual "Nueva joya" from an editor, a CSV or Excel import from anyone who may add
-- pieces) lands here first as `pending`. Only an owner moves a row into `items` + `jewelry_specs` (status 'approved'); until then the
-- publish job, the public site and every export see nothing, because they read `items` only. A rejected or withdrawn row stays as history.
-- Same D1 as `items` on purpose: a second database could not approve a row atomically.
--
-- Needs migration 0013 (the approval creates jewelry_specs rows). Additive: no existing table changes, so the previous admin version
-- keeps working if this is applied first.
CREATE TABLE IF NOT EXISTS jewelry_drafts (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  source          TEXT NOT NULL CHECK (source IN ('manual', 'import')),
  batch           TEXT NOT NULL DEFAULT '',      -- 'imp-<unix ms>' for one import, '' for a manual piece
  batch_label     TEXT NOT NULL DEFAULT '',      -- the file name the shop uploaded (display only)
  -- exactly what "Nueva joya" takes, already validated and cleaned
  slug            TEXT NOT NULL,
  category        TEXT NOT NULL CHECK (category IN ('ring', 'necklace', 'bracelet', 'earrings', 'pendant', 'chain', 'gem', 'other')),
  title_es        TEXT NOT NULL,
  title_en        TEXT NOT NULL DEFAULT '',
  reference       TEXT NOT NULL DEFAULT '',
  material        TEXT NOT NULL DEFAULT '',
  weight_g        REAL NOT NULL DEFAULT 0,
  stones          TEXT NOT NULL DEFAULT '',
  has_certificate INTEGER NOT NULL DEFAULT 0 CHECK (has_certificate IN (0, 1)),
  has_box         INTEGER NOT NULL DEFAULT 0 CHECK (has_box IN (0, 1)),
  price_usd       INTEGER NOT NULL CHECK (price_usd >= 0),
  item_status     TEXT NOT NULL DEFAULT 'Available' CHECK (item_status IN ('Available', 'Reserved', 'Sold')),
  -- optional photo, uploaded while the row is pending to jewelry/<slug>/<hash>.<ext>; copied into item_photos on approval
  photo_key       TEXT,
  photo_ext       TEXT CHECK (photo_ext IN ('jpg', 'png')),
  photo_bytes     INTEGER,
  submitted_by    TEXT NOT NULL,
  submitted_at    INTEGER NOT NULL,              -- unix ms
  decided_by      TEXT,
  decided_at      INTEGER,
  reject_reason   TEXT NOT NULL DEFAULT '',
  item_id         TEXT                           -- the pj-NNN / pg-NNN this row became, once approved
);

-- One pending row per slug: the same piece cannot wait in the queue twice. Decided rows are history and may repeat.
CREATE UNIQUE INDEX IF NOT EXISTS idx_jewelry_drafts_pending_slug ON jewelry_drafts(slug) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_jewelry_drafts_status ON jewelry_drafts(status, submitted_at);
