-- The invite-only VIP menu: private pieces, offers and a fast lane to booking, for clients the shop invites.
--
-- Deliberately SEPARATE from `items` and `campaigns`: the publish job exports those into the public site (watches.json, catalog.json,
-- llms.txt, the sitemap), so a private piece kept there could leak. Nothing in this file is ever exported or prerendered; the VIP page
-- fetches it at request time with an invite code.
--
-- An invite is a code the shop hands to one client (as a link: /vip#t=CODE; the part after # never reaches a server log). Only a SHA-256
-- hash of the code is stored, so a database copy cannot be used to open the menu; the code is shown once, when it is created.
-- `label` is the shop's own note ("Sr. Pérez"): personal data, visible only in the admin, never in an event or a log.
CREATE TABLE IF NOT EXISTS vip_invites (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  code_hash    TEXT NOT NULL UNIQUE,
  label        TEXT NOT NULL,
  created_by   TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER,                       -- unix ms; NULL = does not expire
  revoked_at   INTEGER,
  revoked_by   TEXT,
  last_seen_at INTEGER,
  uses         INTEGER NOT NULL DEFAULT 0     -- times the menu was opened with this code
);

CREATE TABLE IF NOT EXISTS vip_entries (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL CHECK (kind IN ('piece', 'offer')),
  title_es   TEXT NOT NULL DEFAULT '',
  title_en   TEXT NOT NULL DEFAULT '',
  body_es    TEXT NOT NULL DEFAULT '',
  body_en    TEXT NOT NULL DEFAULT '',
  price_usd  INTEGER,                         -- NULL = no price shown ("ask")
  image      TEXT NOT NULL DEFAULT '',        -- https://media.panamatreasures.com/... or empty
  active     INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  sort       INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vip_events (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  entity    TEXT NOT NULL CHECK (entity IN ('invite', 'entry')),
  entity_id INTEGER NOT NULL,
  field     TEXT NOT NULL,                    -- created | revoked | entry_saved | entry_deleted ...; never a label or a code
  old_value TEXT,
  new_value TEXT,
  actor     TEXT NOT NULL,
  at        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vip_events_entity ON vip_events(entity, entity_id, at);

-- An appointment requested from the VIP page remembers which invite it came through, so the shop sees who it is and can answer first.
ALTER TABLE appointments ADD COLUMN invite_id INTEGER;
