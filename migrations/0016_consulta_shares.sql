-- "Comparte tu pieza": the form on /consulta-digital. Only people who choose to share a piece end up here.
-- The Quilate and Buril engines themselves store nothing; this table is the one thing the site keeps, and only because
-- the person typed their name and contact and ticked the consent box.
--
-- D1 is the source of truth. The notice to the team, the confirmation to the client and the Google Sheet are
-- copies sent AFTER the row is saved; each has its own status, so a failed e-mail or Sheet never loses a consultation
-- and never blocks the client. 'skipped' = that channel is not configured yet (no key), 'failed' = it was tried and
-- the provider refused.
--
-- Deliberately not stored: the IP address, the browser, anything the person did not type. `contact` is a WhatsApp
-- number (digits only) or an e-mail address, as typed. The same contact sharing the same product again within 24 hours
-- is a quiet no-op (it never reveals who has shared). The admin may read these rows and delete one on request (ARCO).
CREATE TABLE IF NOT EXISTS consulta_shares (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  product         TEXT NOT NULL CHECK (product IN ('quilate', 'buril')),
  material        TEXT NOT NULL DEFAULT '',          -- a key from the engine's list (oro, reloj, ...)
  certainty       TEXT NOT NULL DEFAULT '' CHECK (certainty IN ('', 'documentada', 'probable', 'por_identificar')),
  name            TEXT NOT NULL,
  contact         TEXT NOT NULL,
  lang            TEXT NOT NULL DEFAULT 'es' CHECK (lang IN ('es', 'en')),
  consent_at      INTEGER NOT NULL,                  -- unix ms the box was ticked
  consent_version TEXT NOT NULL,                     -- which wording they accepted
  mail_team       TEXT NOT NULL DEFAULT 'pending' CHECK (mail_team IN ('pending', 'sent', 'skipped', 'failed')),
  mail_client     TEXT NOT NULL DEFAULT 'pending' CHECK (mail_client IN ('pending', 'sent', 'skipped', 'failed')),
  sheet           TEXT NOT NULL DEFAULT 'pending' CHECK (sheet IN ('pending', 'sent', 'skipped', 'failed')),
  status          TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'closed')),
  created_at      INTEGER NOT NULL,
  handled_by      TEXT,
  handled_at      INTEGER
);

CREATE INDEX IF NOT EXISTS idx_consulta_shares_recent ON consulta_shares(created_at);
CREATE INDEX IF NOT EXISTS idx_consulta_shares_contact ON consulta_shares(product, contact, created_at);
