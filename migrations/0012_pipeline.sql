-- "Próximamente": the team's own list of what is coming up that no other table holds yet: videos to publish and catalogs
-- that are planned but not imported. Campaigns and pieces waiting in the approval queue are READ from their own tables;
-- nothing here is a source of truth for them.
--
-- Deliberately separate from `items`, `campaigns` and `catalog_drafts`: the publish job exports those, and nothing in this
-- file is ever exported, prerendered or shown on the public site. Notes are the team's own words, internal only.
--
-- Additive: no existing table changes, so the previous admin version keeps working if this is applied first.
CREATE TABLE IF NOT EXISTS pipeline_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL CHECK (kind IN ('video', 'catalog', 'other')),
  title      TEXT NOT NULL,
  notes      TEXT NOT NULL DEFAULT '',
  link       TEXT NOT NULL DEFAULT '',          -- https only; where the video or the file lives (YouTube, Drive...)
  due_on     TEXT,                              -- 'YYYY-MM-DD' in Panama time; NULL = no date yet
  status     TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'ready', 'published')),
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,                  -- unix ms
  updated_at INTEGER NOT NULL,
  updated_by TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pipeline_due ON pipeline_items(status, due_on);
