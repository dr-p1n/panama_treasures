-- Panama Treasures 3.0, Sprint 1: auditoría del admin de 3.0.
-- Aditiva: no cambia ninguna tabla existente, así que el admin anterior sigue funcionando si esto se aplica primero.
-- Fechas en unix ms, dinero en centavos enteros. Nada de esto se exporta, se prerenderiza ni sale en un log.

CREATE TABLE IF NOT EXISTS loyalty_events (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  entity    TEXT NOT NULL,       -- purchase | gift_card | ounce | setting | theme | award | customer
  entity_id TEXT NOT NULL,
  field     TEXT NOT NULL,       -- approved | rejected | used | voided | code_rotated | multiplier_on | theme_changed | arco_anonymized ...
  actor     TEXT NOT NULL,
  at        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_loyalty_events ON loyalty_events(entity, entity_id, at);
