-- Appointments at the VIP room, and the quote the shop records for a piece someone wants to sell.
--
-- A visitor REQUESTS a slot on the public site; the shop CONFIRMS it (by WhatsApp) and has the last word. A slot is one
-- hour on the shop's hours grid (Panama time, UTC-5, no DST) and holds at most 2 CONFIRMED appointments; requests do not
-- count toward that limit, and the confirmation itself re-checks it in the same statement (see admin/src/lib/admin-db.js).
--
-- kind = 'view' (see a piece in person; `piece` is the product slug, or empty) or 'sell' (bring a piece to sell; `piece` is
-- what the person typed). A quote (price offered, valid-until, a note) is recorded by the shop on a 'sell' appointment;
-- there is no client-facing quote page.
--
-- An appointment is personal data: name, WhatsApp and, if given, e-mail and a message. Not stored: the IP, the browser,
-- anything the person did not type. The public site inserts through its `DB` binding; the admin reads, confirms, declines,
-- records the quote and deletes on request (an ARCO cancellation). Events never carry a name, number or e-mail.
CREATE TABLE IF NOT EXISTS appointments (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  kind            TEXT NOT NULL CHECK (kind IN ('view', 'sell')),
  piece           TEXT NOT NULL DEFAULT '',
  slot_start      INTEGER NOT NULL,                    -- unix ms, on the hourly grid
  name            TEXT NOT NULL,
  whatsapp        TEXT NOT NULL,                       -- digits only
  email           TEXT NOT NULL DEFAULT '',
  message         TEXT NOT NULL DEFAULT '',
  lang            TEXT NOT NULL DEFAULT 'es' CHECK (lang IN ('es', 'en')),
  consent_at      INTEGER NOT NULL,
  consent_version TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'confirmed', 'declined', 'cancelled', 'done')),
  created_at      INTEGER NOT NULL,
  handled_by      TEXT,
  handled_at      INTEGER,
  quote_usd       INTEGER,                             -- what the shop offered (sell appointments)
  quote_valid_until INTEGER,                           -- unix ms, optional
  quote_note      TEXT NOT NULL DEFAULT '',
  quoted_by       TEXT,
  quoted_at       INTEGER
);

CREATE INDEX IF NOT EXISTS idx_appointments_slot ON appointments(slot_start, status);
CREATE INDEX IF NOT EXISTS idx_appointments_person ON appointments(whatsapp, status);
CREATE INDEX IF NOT EXISTS idx_appointments_recent ON appointments(created_at);

CREATE TABLE IF NOT EXISTS appointment_events (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  appointment_id INTEGER NOT NULL,                     -- not a FK: the history outlives a deleted appointment
  field          TEXT NOT NULL,                        -- status | quote | slot | appointment_deleted
  old_value      TEXT,                                 -- never a name, number or e-mail
  new_value      TEXT,
  actor          TEXT NOT NULL,
  at             INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_appointment_events_appt ON appointment_events(appointment_id, at);
