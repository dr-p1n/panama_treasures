-- Personal sign-up links for Hunters. The sign-up page only accepts a request that carries one of these links AND the WhatsApp number it was
-- made for, once. Only the hash of the code is stored. Additive: the previous admin keeps working.
--
-- Personal data (Ley 81): the name and number are erased from the row as soon as the link is used or revoked.
CREATE TABLE IF NOT EXISTS vip_signup_links (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code_hash   TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL DEFAULT '',
  whatsapp    TEXT NOT NULL DEFAULT '',   -- digits only, with country code
  created_by  TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER,                    -- unix ms; NULL = does not expire
  used_at     INTEGER,
  revoked_at  INTEGER,
  tries       INTEGER NOT NULL DEFAULT 0  -- wrong numbers typed; the link dies at 5
);
