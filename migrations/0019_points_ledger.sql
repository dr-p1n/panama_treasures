-- Panama Treasures 3.0, Sprint 1: libro de puntos, compras en tienda, ajustes y recompensas.
-- Aditiva: no cambia ninguna tabla existente, así que el admin anterior sigue funcionando si esto se aplica primero.
-- Fechas en unix ms, dinero en centavos enteros. Nada de esto se exporta, se prerenderiza ni sale en un log.

CREATE TABLE IF NOT EXISTS points_ledger (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id  INTEGER NOT NULL REFERENCES customers(id),
  delta        INTEGER NOT NULL CHECK (delta != 0),   -- + gana, - gasta
  reason       TEXT NOT NULL CHECK (reason IN ('purchase','ounce','game','gift_purchase','redeem','adjustment')),
  ref          TEXT NOT NULL DEFAULT '',              -- 'purchase:12' | 'ounce:3' | 'run:88' | 'payment:5' | 'redeem:7' ; '' solo en ajustes
  note         TEXT NOT NULL DEFAULT '',              -- obligatorio en 'adjustment' (lo exige el código y un CHECK)
  multiplier   INTEGER NOT NULL DEFAULT 1,            -- x2 de campaña aplicado a este movimiento (queda a la vista)
  created_by   TEXT NOT NULL,                         -- email del equipo, o 'system'
  created_at   INTEGER NOT NULL,
  CHECK (reason != 'adjustment' OR note != '')
);
CREATE INDEX IF NOT EXISTS idx_ledger_customer ON points_ledger(customer_id, created_at);
-- Un mismo hecho no suma dos veces (una onza por cliente, una compra aprobada una vez, un reintento de webhook, etc.)
CREATE UNIQUE INDEX IF NOT EXISTS idx_ledger_ref ON points_ledger(customer_id, ref) WHERE ref != '';
CREATE TRIGGER IF NOT EXISTS points_ledger_no_update BEFORE UPDATE ON points_ledger
  BEGIN SELECT RAISE(ABORT, 'points_ledger es de solo inserciones'); END;
CREATE TRIGGER IF NOT EXISTS points_ledger_no_delete BEFORE DELETE ON points_ledger
  BEGIN SELECT RAISE(ABORT, 'points_ledger es de solo inserciones'); END;

CREATE VIEW IF NOT EXISTS points_balance AS
  SELECT customer_id,
         SUM(delta)                                   AS balance,
         SUM(CASE WHEN delta > 0 THEN delta ELSE 0 END) AS earned_total   -- base para el "nivel"
  FROM points_ledger GROUP BY customer_id;

-- Compras en tienda: el equipo carga, un dueño aprueba (mismo patrón que catalog_drafts). Al aprobar se inserta el movimiento del libro.
CREATE TABLE IF NOT EXISTS store_purchases (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id   INTEGER NOT NULL REFERENCES customers(id),
  amount_cents  INTEGER NOT NULL CHECK (amount_cents > 0),
  note          TEXT NOT NULL DEFAULT '',             -- p. ej. "Rolex Datejust" (sin datos de pago)
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','withdrawn')),
  submitted_by  TEXT NOT NULL,
  submitted_at  INTEGER NOT NULL,
  decided_by    TEXT,
  decided_at    INTEGER,
  reject_reason TEXT NOT NULL DEFAULT '',
  ledger_id     INTEGER                               -- movimiento creado al aprobar
);
CREATE INDEX IF NOT EXISTS idx_store_purchases_status ON store_purchases(status, submitted_at);

-- Ajustes de campaña editables desde el admin (multiplicador, skin activo, y los valores que hoy son [TASA]/[TOPE DIARIO]/[VALOR DEL PUNTO]).
CREATE TABLE IF NOT EXISTS loyalty_settings (
  key         TEXT PRIMARY KEY,                       -- multiplier | point_value_cents | game_coin_rate | game_daily_cap | active_theme | ...
  value       TEXT NOT NULL,
  updated_by  TEXT NOT NULL,
  updated_at  INTEGER NOT NULL
);

-- Recompensas canjeables (cada una produce un certificado en la billetera).
CREATE TABLE IF NOT EXISTS rewards (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  title         TEXT NOT NULL,
  points_cost   INTEGER NOT NULL CHECK (points_cost > 0),
  amount_cents  INTEGER NOT NULL CHECK (amount_cents > 0),   -- valor del certificado que se genera
  active        INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  sort          INTEGER NOT NULL DEFAULT 0
);

