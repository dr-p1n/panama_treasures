-- Medición de campañas: qué se vendió, a qué precio y de qué campaña vino, cuánto se gastó, y de dónde salieron los clics a WhatsApp.
-- Hasta ahora el sistema solo sabía CUÁNDO una pieza pasaba a Vendida (items.sold_at), no el precio cobrado ni la campaña de origen.
-- Aditiva: no cambia ninguna tabla existente salvo una columna nueva y opcional en `enquiries`.
--
-- Dinero: ventas en dólares enteros (como items.price_usd); gasto en CENTAVOS enteros (un anuncio cuesta $12.50), nunca decimales.
-- Fechas: unix ms (como el resto), salvo la fecha del gasto, que es el día de Panamá ('YYYY-MM-DD').
-- Nada de esto lo lee el sitio público: solo el admin, y solo el rol que ve el dinero (ver roles.js).

-- Una venta: una fila cada vez que una pieza pasa a Vendida. Si la pieza deja de estar vendida, la fila NO se borra: se anula
-- (`voided_at`) y queda como historial. Si se vende otra vez, nace una fila nueva. El id nunca se reusa (AUTOINCREMENT).
-- Sin FK a items ni a campaigns, igual que campaign_events: el historial sobrevive a lo que se borre o archive.
CREATE TABLE IF NOT EXISTS item_sales (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id               TEXT NOT NULL,                    -- items.id (reloj, joya o gema)
  sold_at               INTEGER NOT NULL,                 -- unix ms: el momento en que se marcó Vendida
  suggested_campaign_id TEXT,                             -- lo que el sistema propuso (campaña que lista la pieza y estaba en curso); NULL = ninguna
  campaign_id           TEXT,                             -- la campaña a la que cuenta la venta; NULL = no vino por una campaña (al inicio = la propuesta)
  channel               TEXT CHECK (channel IS NULL OR channel IN ('meta', 'google', 'influencer', 'print', 'other')), -- por dónde llegó el cliente, si se sabe
  list_price_usd        INTEGER NOT NULL CHECK (list_price_usd >= 0),  -- el precio esperado al vender: el de campaña, o el de catálogo si la campaña no tenía
  price_usd             INTEGER NOT NULL CHECK (price_usd >= 0),       -- el precio realmente cobrado (al inicio = list_price_usd; Dario lo corrige)
  origin                TEXT NOT NULL DEFAULT 'live' CHECK (origin IN ('live', 'backfill')),  -- 'backfill' = ventas anteriores a este registro: su precio es el de catálogo, no el cobrado
  confirmed_at          INTEGER,                          -- cuando alguien revisó precio y campaña; NULL = pendiente de confirmar
  confirmed_by          TEXT,
  voided_at             INTEGER,                          -- la pieza dejó de estar vendida
  voided_by             TEXT,
  created_by            TEXT NOT NULL,
  created_at            INTEGER NOT NULL,
  updated_at            INTEGER NOT NULL
);

-- A lo sumo una venta abierta por pieza (las anuladas no cuentan).
CREATE UNIQUE INDEX IF NOT EXISTS uq_item_sales_open ON item_sales(item_id) WHERE voided_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_item_sales_campaign ON item_sales(campaign_id, sold_at);
CREATE INDEX IF NOT EXISTS idx_item_sales_sold ON item_sales(sold_at);

-- Gasto por campaña, una línea por gasto. Alta, edición y borrado quedan en campaign_events (spend_added / spend_edited / spend_deleted).
-- Se borra de verdad (la línea vieja queda en el evento) y el id no se reusa.
CREATE TABLE IF NOT EXISTS campaign_spend (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign_id   TEXT NOT NULL,                            -- no es FK: el gasto sobrevive a la campaña
  spent_on      TEXT NOT NULL CHECK (spent_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),  -- día de Panamá
  channel       TEXT NOT NULL CHECK (channel IN ('meta', 'google', 'influencer', 'print', 'other')),
  amount_cents  INTEGER NOT NULL CHECK (amount_cents > 0),
  note          TEXT NOT NULL DEFAULT '',
  created_by    TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  updated_by    TEXT NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_campaign_spend ON campaign_spend(campaign_id, spent_on);

-- Clics a WhatsApp desde la página de una campaña: la campaña de origen. NULL en todo lo demás y en los clics anteriores
-- (abajo se rellenan los de la ventana de una sola campaña). /api/go/whatsapp prueba con la columna y, si falla, guarda sin ella:
-- registrar el clic nunca puede impedir que el cliente llegue a WhatsApp.
ALTER TABLE enquiries ADD COLUMN campaign_id TEXT;
CREATE INDEX IF NOT EXISTS idx_enquiries_campaign ON enquiries(campaign_id, created_at);

-- Relleno de los clics del canal 'campaign' que ya existen: se asignan solo si exactamente UNA campaña ya publicada tenía esa ventana
-- (si dos coinciden, o ninguna, se dejan sin campaña antes que adivinar).
UPDATE enquiries SET campaign_id = (
  SELECT c.id FROM campaigns c
  WHERE c.status != 'draft' AND c.starts_at IS NOT NULL AND c.ends_at IS NOT NULL AND enquiries.created_at >= c.starts_at AND enquiries.created_at < c.ends_at
)
WHERE channel = 'campaign' AND campaign_id IS NULL
  AND (SELECT COUNT(*) FROM campaigns c WHERE c.status != 'draft' AND c.starts_at IS NOT NULL AND c.ends_at IS NOT NULL AND enquiries.created_at >= c.starts_at AND enquiries.created_at < c.ends_at) = 1;

-- Relleno de las ventas que ya existen (piezas Vendidas con fecha). Las que cayeron dentro de la ventana de una campaña publicada que
-- listaba la pieza se atribuyen a ella (la más reciente si se solapan) con el precio de campaña, y quedan PENDIENTES de confirmar
-- para que Dario ponga lo cobrado de verdad. Las demás quedan fuera de campaña y sin nada que confirmar. Todas con origin = 'backfill':
-- su precio es el de catálogo o el de campaña, nunca el cobrado.
INSERT INTO item_sales (item_id, sold_at, suggested_campaign_id, campaign_id, list_price_usd, price_usd, origin, confirmed_at, confirmed_by, created_by, created_at, updated_at)
SELECT m.item_id, m.sold_at, m.cid, m.cid,
       COALESCE((SELECT ci.price_usd FROM campaign_items ci WHERE ci.campaign_id = m.cid AND ci.item_id = m.item_id), m.cat_price),
       COALESCE((SELECT ci.price_usd FROM campaign_items ci WHERE ci.campaign_id = m.cid AND ci.item_id = m.item_id), m.cat_price),
       'backfill',
       CASE WHEN m.cid IS NULL THEN m.sold_at ELSE NULL END,
       CASE WHEN m.cid IS NULL THEN 'migración 0018' ELSE NULL END,
       'migración 0018', m.sold_at, m.sold_at
FROM (
  SELECT i.id AS item_id, i.sold_at AS sold_at, i.price_usd AS cat_price,
    (SELECT c.id FROM campaigns c JOIN campaign_items ci ON ci.campaign_id = c.id AND ci.item_id = i.id
      WHERE c.status != 'draft' AND c.starts_at IS NOT NULL AND c.ends_at IS NOT NULL AND i.sold_at >= c.starts_at AND i.sold_at < c.ends_at
      ORDER BY c.starts_at DESC, c.id DESC LIMIT 1) AS cid
  FROM items i WHERE i.status = 'Sold' AND i.sold_at IS NOT NULL
) m;
