-- Panama Treasures 3.0: descuentos en tienda. Canjear puntos ya no crea un lingote: crea un descuento con código DS-XXXX que se usa en la caja.
-- Aditiva: no cambia ninguna tabla existente (rewards.amount_cents pasa a ser el monto del descuento en tienda, en centavos de dólar; los lingotes viejos con source = 'reward' siguen valiendo).
-- NO aplicada a ningún D1 (solo con el OK de Julio, primero a staging). Fechas en unix ms, dinero en centavos enteros.
-- El estado 'expired' se calcula al leer (ready con expires_at pasado); el libro de puntos conserva el gasto (reason 'redeem', ref 'redeem:<recompensa>:<nonce>').

CREATE TABLE IF NOT EXISTS store_discounts (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT NOT NULL UNIQUE,                       -- DS-XXXX (4 símbolos sin 0/O/1/I); en la caja solo lo valida el equipo, con sesión
  customer_id   INTEGER NOT NULL REFERENCES customers(id),
  reward_id     INTEGER REFERENCES rewards(id),             -- de dónde salió; el título y el monto se copian para no depender de la recompensa después
  title         TEXT NOT NULL,
  amount_cents  INTEGER NOT NULL CHECK (amount_cents > 0),  -- centavos de dólar del descuento
  points_spent  INTEGER NOT NULL CHECK (points_spent > 0),
  status        TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('ready','used','expired')),
  created_at    INTEGER NOT NULL,
  expires_at    INTEGER,                                    -- NULL = no vence (hasta que el negocio defina los días)
  used_by       TEXT,                                       -- quién lo aplicó en la caja
  used_at       INTEGER,
  CHECK ((status = 'used') = (used_at IS NOT NULL AND used_by IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_store_discounts_customer ON store_discounts(customer_id, status);
CREATE INDEX IF NOT EXISTS idx_store_discounts_status ON store_discounts(status, created_at);
