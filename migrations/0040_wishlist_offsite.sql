-- Aportes a una lista de deseos pagados fuera del sitio (Admin → Lealtad → Listas; solo un Propietario los anota).
-- wishlist_contributions solo admitía 'yappy' y 'paguelofacil' (los pagos en línea): se rehace la tabla para admitir 'offsite'.
-- Las filas se copian tal cual; ninguna otra tabla la referencia. Cómo se cobró queda en gift_card_offsite (0039), junto al lingote.

CREATE TABLE wishlist_contributions_new (
  id                      INTEGER PRIMARY KEY AUTOINCREMENT,
  wishlist_id             INTEGER NOT NULL REFERENCES wishlists(id),
  contributor_customer_id INTEGER NOT NULL REFERENCES customers(id),
  amount_cents            INTEGER NOT NULL CHECK (amount_cents > 0),
  provider                TEXT NOT NULL CHECK (provider IN ('yappy','paguelofacil','offsite')),
  status                  TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','failed','expired')),
  provider_ref            TEXT,
  message                 TEXT NOT NULL DEFAULT '',
  gift_card_id            INTEGER REFERENCES gift_cards(id),
  created_at              INTEGER NOT NULL,
  confirmed_at            INTEGER
);
INSERT INTO wishlist_contributions_new SELECT id, wishlist_id, contributor_customer_id, amount_cents, provider, status, provider_ref, message, gift_card_id, created_at, confirmed_at FROM wishlist_contributions;
DROP TABLE wishlist_contributions;
ALTER TABLE wishlist_contributions_new RENAME TO wishlist_contributions;
CREATE INDEX IF NOT EXISTS idx_wishlist_contrib ON wishlist_contributions(wishlist_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_wishlist_contrib_ref ON wishlist_contributions(provider, provider_ref) WHERE provider_ref IS NOT NULL;
