-- Registration form on a campaign landing page, and where the registrations go.
--
-- A campaign can show a small form ("regístrese para acceso anticipado"): name and WhatsApp are always asked,
-- e-mail and a free message only when the shop turns them on. The words around the form are the shop's, in both
-- languages. The consent line (Ley 81 de 2019) is NOT stored here: it is fixed in the code and reuses the wording
-- of the privacy pages, so nobody edits legal text by accident; each registration records which version of it
-- the person accepted (`consent_version`) and when.
--
-- Registrations are personal data. Deliberately not stored: the IP address, the browser, anything the person
-- did not type. One person registers once per campaign (the same WhatsApp number a second time is a no-op).
-- The public site writes this table through its `DB` binding; the admin reads it, marks a row handled, and
-- deletes it on request (an ARCO cancellation).
ALTER TABLE campaigns ADD COLUMN form_enabled     INTEGER NOT NULL DEFAULT 0 CHECK (form_enabled IN (0, 1));
ALTER TABLE campaigns ADD COLUMN form_heading_es  TEXT NOT NULL DEFAULT '';
ALTER TABLE campaigns ADD COLUMN form_heading_en  TEXT NOT NULL DEFAULT '';
ALTER TABLE campaigns ADD COLUMN form_button_es   TEXT NOT NULL DEFAULT '';
ALTER TABLE campaigns ADD COLUMN form_button_en   TEXT NOT NULL DEFAULT '';
ALTER TABLE campaigns ADD COLUMN form_thanks_es   TEXT NOT NULL DEFAULT '';   -- shown after a successful registration
ALTER TABLE campaigns ADD COLUMN form_thanks_en   TEXT NOT NULL DEFAULT '';
ALTER TABLE campaigns ADD COLUMN form_ask_email   INTEGER NOT NULL DEFAULT 0 CHECK (form_ask_email IN (0, 1));
ALTER TABLE campaigns ADD COLUMN form_ask_message INTEGER NOT NULL DEFAULT 0 CHECK (form_ask_message IN (0, 1));

CREATE TABLE IF NOT EXISTS campaign_registrations (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign_id     TEXT NOT NULL,                       -- not a FK: a registration outlives edits to the campaign
  name            TEXT NOT NULL,
  whatsapp        TEXT NOT NULL,                       -- digits only (country code included when typed)
  email           TEXT NOT NULL DEFAULT '',
  message         TEXT NOT NULL DEFAULT '',
  lang            TEXT NOT NULL DEFAULT 'es' CHECK (lang IN ('es', 'en')),
  consent_at      INTEGER NOT NULL,                    -- unix ms the box was ticked
  consent_version TEXT NOT NULL,                       -- which wording they accepted
  status          TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'closed')),
  created_at      INTEGER NOT NULL,
  handled_by      TEXT,
  handled_at      INTEGER
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_registration_person ON campaign_registrations(campaign_id, whatsapp);
CREATE INDEX IF NOT EXISTS idx_registration_recent ON campaign_registrations(campaign_id, created_at);
