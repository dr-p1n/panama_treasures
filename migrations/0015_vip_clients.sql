-- VIP clients and the reserved-pieces window. Additive: no existing table is rebuilt, so the previous admin keeps working if this is applied first.
-- (Numbered 0015 on purpose: 0013 and 0014 belong to the local jewelry branch, which has not been applied anywhere.)
--
-- Same rule as 0009: NOTHING here is ever exported, prerendered or shown on the public site. A VIP piece is a row in `vip_entries`, never in
-- `items`, so the publish job, watches.json, the catalog PDF and CSV, /compare, llms.txt, the sitemap and the campaign pages cannot see it. It
-- reaches the public catalog only if the team later enters it through "Nueva pieza" / "Por aprobar" like any other piece.
--
-- `vip_clients` is personal data: admin only (owner and editor), deletable on request (/arco-rights), never written to an event or a log.
CREATE TABLE IF NOT EXISTS vip_clients (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  whatsapp    TEXT NOT NULL DEFAULT '',             -- digits only, with country code (the staff member opens wa.me from their own phone)
  interests   TEXT NOT NULL DEFAULT '',             -- comma list from: watch, jewelry, gem
  notes       TEXT NOT NULL DEFAULT '',
  consent_note TEXT NOT NULL DEFAULT '',            -- how and when the client agreed to be contacted
  consent_on  TEXT,                                 -- 'YYYY-MM-DD' (Panama date)
  created_by  TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_by  TEXT NOT NULL,
  updated_at  INTEGER NOT NULL
);

-- What the client has bought (the shop's own record). Description and date only: no price is stored here.
CREATE TABLE IF NOT EXISTS vip_purchases (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id   INTEGER NOT NULL REFERENCES vip_clients(id) ON DELETE CASCADE,
  description TEXT NOT NULL,                        -- "Rolex Submariner 124060"
  bought_on   TEXT,                                 -- 'YYYY-MM-DD' or NULL when unknown
  notes       TEXT NOT NULL DEFAULT '',
  created_by  TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vip_purchases_client ON vip_purchases(client_id, bought_on);

-- An invite may belong to a client (NULL keeps the free-text label of 0009 working for old invites).
ALTER TABLE vip_invites ADD COLUMN client_id INTEGER;

-- A reserved piece: the structured watch details plus the day the reservation ends. After that day the piece drops out of the menu by itself.
ALTER TABLE vip_entries ADD COLUMN item_kind TEXT NOT NULL DEFAULT 'watch';   -- watch | jewelry | gem
ALTER TABLE vip_entries ADD COLUMN brand TEXT NOT NULL DEFAULT '';
ALTER TABLE vip_entries ADD COLUMN model TEXT NOT NULL DEFAULT '';
ALTER TABLE vip_entries ADD COLUMN reference TEXT NOT NULL DEFAULT '';
ALTER TABLE vip_entries ADD COLUMN movement TEXT NOT NULL DEFAULT '';        -- Automatic | Quartz | Mechanic | ''
ALTER TABLE vip_entries ADD COLUMN case_size_mm REAL NOT NULL DEFAULT 0;
ALTER TABLE vip_entries ADD COLUMN has_box INTEGER NOT NULL DEFAULT 0;
ALTER TABLE vip_entries ADD COLUMN has_papers INTEGER NOT NULL DEFAULT 0;
ALTER TABLE vip_entries ADD COLUMN reserved_until INTEGER;                   -- unix ms (end of that Panama day); NULL = no end date

-- Client events live apart because vip_events has a CHECK on `entity` that SQLite cannot widen without rebuilding the table.
-- Ids and field names only, never a name, a phone number, a note or a purchase.
CREATE TABLE IF NOT EXISTS vip_client_events (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id INTEGER NOT NULL,
  field     TEXT NOT NULL,                          -- created | updated | purchase_added | purchase_deleted | deleted
  actor     TEXT NOT NULL,
  at        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vip_client_events ON vip_client_events(client_id, at);
