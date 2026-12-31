-- Panama Treasures 3.0: lista de deseos (regalo en grupo). Julio la subió del Sprint 2 al 3.0 (2026-12-07).
-- Aditiva: no cambia ninguna tabla existente. NO aplicada a ningún D1 (solo con el OK de Julio, primero a staging).
-- Fechas en unix ms, dinero en centavos enteros.
-- Cada aporte confirmado se convierte en un lingote en la Bóveda de quien creó la lista (gift_cards, payment_id NULL) y suma gemas a quien aporta
-- (points_ledger, reason 'gift_purchase', ref 'wishlist:<id>'). Nada de esto toca el libro ni los lingotes ya existentes.

CREATE TABLE IF NOT EXISTS wishlists (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_customer_id INTEGER NOT NULL REFERENCES customers(id),
  slug              TEXT NOT NULL UNIQUE,              -- el enlace público: 10 caracteres al azar, no adivinable; nunca lleva datos de la persona
  title             TEXT NOT NULL,
  occasion          TEXT NOT NULL CHECK (occasion IN ('cumpleanos','aniversario','boda','navidad','evento','otra')),
  kind              TEXT NOT NULL CHECK (kind IN ('piece','wallet','open')),   -- una pieza del catálogo, un aporte a su Bóveda con meta, o regalos de Panama Treasures sin cifra (meta 0)
  piece_id          TEXT NOT NULL DEFAULT '',          -- kind = 'piece': el id de la pieza en el catálogo
  piece_title       TEXT NOT NULL DEFAULT '',          -- copia al crear la lista (marca y modelo), para no depender del catálogo después
  piece_image       TEXT NOT NULL DEFAULT '',
  goal_cents        INTEGER NOT NULL CHECK (goal_cents >= 0),   -- 0 = sin meta (kind = 'open'); nunca "llega a la meta"
  message           TEXT NOT NULL DEFAULT '',
  status            TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  goal_notified_at  INTEGER,                           -- cuándo se avisó que llegó a la meta (una sola vez)
  created_at        INTEGER NOT NULL,
  closed_at         INTEGER
);
CREATE INDEX IF NOT EXISTS idx_wishlists_owner ON wishlists(owner_customer_id, status);

CREATE TABLE IF NOT EXISTS wishlist_contributions (
  id                      INTEGER PRIMARY KEY AUTOINCREMENT,
  wishlist_id             INTEGER NOT NULL REFERENCES wishlists(id),
  contributor_customer_id INTEGER NOT NULL REFERENCES customers(id),
  amount_cents            INTEGER NOT NULL CHECK (amount_cents > 0),
  provider                TEXT NOT NULL CHECK (provider IN ('yappy','paguelofacil')),
  status                  TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','failed','expired')),
  provider_ref            TEXT,                        -- id de la orden/transacción del proveedor
  message                 TEXT NOT NULL DEFAULT '',
  gift_card_id            INTEGER REFERENCES gift_cards(id),       -- el lingote que nació de este aporte
  created_at              INTEGER NOT NULL,
  confirmed_at            INTEGER
);
CREATE INDEX IF NOT EXISTS idx_wishlist_contrib ON wishlist_contributions(wishlist_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_wishlist_contrib_ref ON wishlist_contributions(provider, provider_ref) WHERE provider_ref IS NOT NULL;
