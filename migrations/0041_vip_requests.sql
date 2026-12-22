-- Self sign-up to the VIP list. A request is NOT a client: it waits in this table until the team approves it in Panel > Clientes > VIP, so it is
-- never in the list, never e-mailed and never sees the private menu before that. Additive: the previous admin and site keep working.
--
-- Personal data (Ley 81): once the team decides, the name, WhatsApp, e-mail and interests are erased from the row (on approval they now live in
-- vip_clients, where a deletion request removes them). What stays is the date, the consent version and who decided.
CREATE TABLE IF NOT EXISTS vip_requests (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  name                  TEXT NOT NULL DEFAULT '',
  whatsapp              TEXT NOT NULL DEFAULT '',          -- digits only, with country code
  email                 TEXT NOT NULL DEFAULT '',
  interests             TEXT NOT NULL DEFAULT '',          -- comma list: watch, jewelry, gem, collectible
  lang                  TEXT NOT NULL DEFAULT 'es' CHECK (lang IN ('es', 'en')),
  consent_at            INTEGER NOT NULL,                  -- unix ms the box was ticked
  consent_version       TEXT NOT NULL,                     -- which wording they accepted
  email_consent_at      INTEGER,                           -- separate box; NULL = no e-mail consent
  email_consent_version TEXT NOT NULL DEFAULT '',
  status                TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  client_id             INTEGER,                           -- the vip_clients row an approval created (no FK)
  created_at            INTEGER NOT NULL,
  decided_by            TEXT,
  decided_at            INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_vip_requests_pending ON vip_requests(whatsapp) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_vip_requests_recent ON vip_requests(status, created_at);
