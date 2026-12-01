-- E-mail for the VIP list: the invitation link and catalog announcements. Additive: no table is rebuilt, so the previous admin keeps working
-- if this is applied first.
--
-- E-mail has its OWN consent, separate from the WhatsApp one in 0015 (Ley 81 de 2019: express consent, ARCO). The staff member records that the
-- client agreed (date + version of the fixed wording in code); nobody without that record, or who opted out, is ever e-mailed.
-- `email_token` is the opt-out token carried by the link in every e-mail. It can only switch e-mail OFF for that one client, so it is stored as is
-- (the announcements need it again later); the link keeps it after the # so it never reaches a server log.
-- All of this is personal data: admin only, deleted with the client on request, never written to an event or a log.
ALTER TABLE vip_clients ADD COLUMN email TEXT NOT NULL DEFAULT '';
ALTER TABLE vip_clients ADD COLUMN email_consent_on TEXT;                          -- 'YYYY-MM-DD' (Panama date); NULL = no e-mail consent
ALTER TABLE vip_clients ADD COLUMN email_consent_version TEXT NOT NULL DEFAULT ''; -- which wording the client agreed to
ALTER TABLE vip_clients ADD COLUMN email_optout_at INTEGER;                        -- unix ms; set by the client from the link in an e-mail
ALTER TABLE vip_clients ADD COLUMN email_token TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_vip_clients_email_token ON vip_clients(email_token) WHERE email_token != '';

-- What was sent, to whom (an id, never the address), by whom and when. `batch` ties the sends of one announcement together so a long list can be
-- sent in several presses without e-mailing anyone twice.
CREATE TABLE IF NOT EXISTS vip_email_log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id INTEGER NOT NULL,                       -- not a FK: the row holds no personal data and outlives the client
  kind      TEXT NOT NULL CHECK (kind IN ('invite', 'announcement')),
  batch     TEXT NOT NULL DEFAULT '',
  status    TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
  actor     TEXT NOT NULL,
  at        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vip_email_log_batch ON vip_email_log(batch, client_id);
