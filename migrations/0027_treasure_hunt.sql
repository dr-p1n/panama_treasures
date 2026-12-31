-- Panama Treasures 3.0, Sprint 1: Búsqueda del Tesoro (6 onzas escondidas).
-- Aditiva: no cambia ninguna tabla existente, así que el admin anterior sigue funcionando si esto se aplica primero.
-- Fechas en unix ms, dinero en centavos enteros. Nada de esto se exporta, se prerenderiza ni sale en un log.

CREATE TABLE IF NOT EXISTS ounces (
  id          INTEGER PRIMARY KEY CHECK (id BETWEEN 1 AND 6),   -- número de la onza (1 a 6); abierta a todo cliente con sesión, no exige compra
  code_hash   TEXT NOT NULL UNIQUE,                    -- el código del QR se muestra UNA vez al generarlo (para imprimir); aquí solo el hash
  created_by  TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  rotated_at  INTEGER                                  -- regenerar invalida el QR anterior
);
CREATE TABLE IF NOT EXISTS ounce_finds (
  ounce_id     INTEGER NOT NULL REFERENCES ounces(id),
  customer_id  INTEGER NOT NULL REFERENCES customers(id),
  found_at     INTEGER NOT NULL,
  ledger_id    INTEGER NOT NULL,
  PRIMARY KEY (ounce_id, customer_id)                  -- una vez por cliente, lo garantiza la base
);

