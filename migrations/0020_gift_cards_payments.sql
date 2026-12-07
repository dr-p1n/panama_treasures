-- Panama Treasures 3.0, Sprint 1: pagos y certificados de regalo.
-- Aditiva: no cambia ninguna tabla existente, así que el admin anterior sigue funcionando si esto se aplica primero.
-- Fechas en unix ms, dinero en centavos enteros. Nada de esto se exporta, se prerenderiza ni sale en un log.
-- El certificado se crea SOLO cuando el servidor confirma el pago (webhook o verificación), nunca desde el navegador.

CREATE TABLE IF NOT EXISTS payments (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id   INTEGER NOT NULL REFERENCES customers(id),
  provider      TEXT NOT NULL CHECK (provider IN ('yappy','paguelofacil')),
  purpose       TEXT NOT NULL CHECK (purpose IN ('gift_card')),    -- Sprint 2 añade 'wishlist_contribution'
  amount_cents  INTEGER NOT NULL CHECK (amount_cents > 0),
  currency      TEXT NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','failed','expired')),
  provider_ref  TEXT,                                  -- id de la orden/transacción del proveedor (lo define su documentación)
  order_payload TEXT NOT NULL DEFAULT '',              -- monto, para quién, mensaje: lo que se necesita para crear el certificado al confirmar
  created_at    INTEGER NOT NULL,
  confirmed_at  INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_provider_ref ON payments(provider, provider_ref) WHERE provider_ref IS NOT NULL;

-- Cada aviso del proveedor, una vez (idempotencia del webhook). Sin números de tarjeta: PT nunca los ve.
CREATE TABLE IF NOT EXISTS payment_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_id  INTEGER,
  provider    TEXT NOT NULL,
  event_id    TEXT NOT NULL,                           -- id del evento/transacción del proveedor
  outcome     TEXT NOT NULL,                           -- confirmed | failed | ignored | invalid_signature
  at          INTEGER NOT NULL,
  UNIQUE (provider, event_id)
);

CREATE TABLE IF NOT EXISTS gift_cards (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  code                  TEXT NOT NULL UNIQUE,          -- PT-XXXX-XXXX (8 caracteres: con 4 se podía adivinar); es lo que el QR lleva y lo que el equipo escanea o escribe en tienda
  amount_cents          INTEGER NOT NULL CHECK (amount_cents > 0),
  source                TEXT NOT NULL CHECK (source IN ('purchase','reward')),
  payment_id            INTEGER REFERENCES payments(id),          -- si source = 'purchase'
  reward_id             INTEGER REFERENCES rewards(id),           -- si source = 'reward'
  buyer_customer_id     INTEGER NOT NULL REFERENCES customers(id),-- quien compró (o quien canjeó puntos)
  recipient_name        TEXT NOT NULL DEFAULT '',
  recipient_whatsapp    TEXT NOT NULL DEFAULT '',      -- opcional
  recipient_email       TEXT NOT NULL DEFAULT '',      -- obligatorio al comprar (lo exige el código): quien recibe reclama entrando con ESTE correo + PIN
  message               TEXT NOT NULL DEFAULT '',
  claim_token_hash      TEXT UNIQUE,                   -- enlace para reclamar en la billetera; solo el hash
  owner_customer_id     INTEGER REFERENCES customers(id),         -- quien lo tiene en su billetera (el comprador, o quien lo reclama)
  claimed_at            INTEGER,
  status                TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','void')),
  created_at            INTEGER NOT NULL,
  expires_at            INTEGER                        -- [FECHA]: pendiente de decisión
);
CREATE INDEX IF NOT EXISTS idx_gift_cards_owner ON gift_cards(owner_customer_id);

-- Usos de un certificado: solo inserciones; el saldo = amount_cents - SUM(amount_cents de usos).
CREATE TABLE IF NOT EXISTS gift_card_uses (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  gift_card_id  INTEGER NOT NULL REFERENCES gift_cards(id),
  amount_cents  INTEGER NOT NULL CHECK (amount_cents > 0),
  applied_by    TEXT NOT NULL,                         -- quién del equipo lo aplicó en tienda
  note          TEXT NOT NULL DEFAULT '',
  at            INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gift_card_uses ON gift_card_uses(gift_card_id);
CREATE TRIGGER IF NOT EXISTS gift_card_uses_no_update BEFORE UPDATE ON gift_card_uses
  BEGIN SELECT RAISE(ABORT, 'gift_card_uses es de solo inserciones'); END;
CREATE TRIGGER IF NOT EXISTS gift_card_uses_no_delete BEFORE DELETE ON gift_card_uses
  BEGIN SELECT RAISE(ABORT, 'gift_card_uses es de solo inserciones'); END;

