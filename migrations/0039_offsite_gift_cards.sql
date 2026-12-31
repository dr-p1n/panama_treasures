-- Lingotes cobrados fuera del sitio (Admin → Lealtad → Lingotes; solo un Propietario los crea).
-- Aditiva: no cambia ninguna tabla existente. El lingote es una fila normal de gift_cards (source = 'purchase', sin payment_id);
-- aquí queda cómo se cobró. Fechas en unix ms. Sin datos de tarjeta: PT nunca los guarda.
-- Los puntos de estos lingotes NO entran a points_ledger: quedan aquí hasta la fase 2. Al activarlos hay que saltar los lingotes anulados.

CREATE TABLE IF NOT EXISTS gift_card_offsite (
  gift_card_id   INTEGER PRIMARY KEY REFERENCES gift_cards(id),
  request_id     TEXT NOT NULL UNIQUE,                 -- uno por formulario: un doble toque o un reintento no crea un segundo lingote
  method         TEXT NOT NULL CHECK (method IN ('yappy','cash','transfer','other')),
  reference      TEXT NOT NULL DEFAULT '',             -- número de transacción o de recibo
  points_pending INTEGER CHECK (points_pending >= 0),  -- NULL = no se había definido el valor del punto: calcular al activar
  multiplier     INTEGER NOT NULL DEFAULT 1,           -- el x1 / x2 vigente al crearlo
  created_by     TEXT NOT NULL,
  created_at     INTEGER NOT NULL
);
