-- Admin users and roles. Cloudflare Access proves WHO is calling (a verified email); this table says
-- WHAT that email may do. An email that Access admits but that is neither here nor in the OWNER_EMAILS
-- secret is refused with 403, so adding someone in Access alone gives them nothing.
--   owner  = Propietario: everything, including users
--   editor = Editor: inventory, copy and photos; no leads, no users
--   sales  = Ventas: marks pieces Sold / Reserved, edits prices, works the leads; no copy, no users
-- Owners listed in OWNER_EMAILS count as owners whatever this table says (and cannot be lowered here).
CREATE TABLE IF NOT EXISTS admin_users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  role TEXT NOT NULL CHECK (role IN ('owner','editor','sales')),
  active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT
);
