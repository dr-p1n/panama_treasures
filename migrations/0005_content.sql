-- Site copy that lives in src/data/*.ts and is mirrored into JSON-LD (FAQs, About commitments, what the
-- counter buys, the buying steps, articles). D1 becomes the source of truth for the TEXT of these records;
-- the structure (which fields exist, their types) stays in the TypeScript. The publish job regenerates the
-- exported literals from these rows (scripts/export-content-from-d1.mjs) and commits them.
--
-- One row per record. `data` is the record as JSON: strings, or arrays of strings for article bodies.
-- Keys are assigned once at seed time and never reused. `position` is the order in the exported array.
CREATE TABLE IF NOT EXISTS content_records (
  file         TEXT NOT NULL,                 -- 'faqs', 'about', 'precious-metals', 'articles'
  export_name  TEXT NOT NULL,                 -- 'FAQS', 'COMMITMENTS', 'WHAT_WE_BUY', ...
  key          TEXT NOT NULL,                 -- stable id: the record's own id/slug, else 'faq-01'
  position     INTEGER NOT NULL,
  data         TEXT NOT NULL CHECK (json_valid(data)),
  updated_at   INTEGER NOT NULL,              -- unix ms
  updated_by   TEXT NOT NULL,                 -- Access email, or 'seed'
  PRIMARY KEY (file, export_name, key)
);

CREATE INDEX IF NOT EXISTS idx_content_order ON content_records(file, export_name, position);

-- Edit audit trail for copy: one row per changed field, like item_events does for inventory.
CREATE TABLE IF NOT EXISTS content_events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  file         TEXT NOT NULL,
  export_name  TEXT NOT NULL,
  key          TEXT NOT NULL,                 -- not a FK: events outlive deleted records
  field        TEXT NOT NULL,
  old_value    TEXT,                          -- JSON text of the old value
  new_value    TEXT,
  actor        TEXT NOT NULL,
  at           INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_content_events_rec ON content_events(file, export_name, key, at);
