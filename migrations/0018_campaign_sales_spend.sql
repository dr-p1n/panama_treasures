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

-- ── Coleccionables: el tercer catálogo (relojes, joyas y gemas, coleccionables) ──────────────────────────────────────────────────────
-- Mismas tablas `items`, `item_events` e `item_photos`; ids `pc-NNN`; sus propias tablas de datos y su propia cola de aprobación,
-- calcadas de jewelry_specs (0013) y jewelry_drafts (0014). Una moneda se describe por su material y su peso; una carta, por su estado.
--
-- `items.kind` no cambia: su CHECK solo admite 'watch', 'jewelry' y 'gem', y SQLite no deja cambiarlo sin reconstruir `items`, cuyo
-- DROP borraría en cascada watch_specs, jewelry_specs y item_photos. Una pieza coleccionable usa kind = 'jewelry' (el valor que ya
-- admite) y se distingue por tener fila en collectible_specs y no en jewelry_specs: todas las consultas de joyería hacen JOIN con
-- jewelry_specs, así que no la ven, y las de coleccionables hacen JOIN con collectible_specs. El sitio público no las lee (el job de
-- publicación y la exportación de joyería también hacen JOIN con jewelry_specs).
CREATE TABLE IF NOT EXISTS collectible_specs (
  item_id         TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  category        TEXT NOT NULL CHECK (category IN ('coin', 'card', 'figure', 'art')),
  title_es        TEXT NOT NULL,
  title_en        TEXT NOT NULL DEFAULT '',        -- vacío = el sitio usa el título en español
  reference       TEXT NOT NULL DEFAULT '',        -- número de catálogo, serie, certificado del grader...
  material        TEXT NOT NULL DEFAULT '',        -- texto libre como lo escribe la tienda: "Plata .900", "Cartón"
  weight_g        REAL NOT NULL DEFAULT 0,         -- 0 = desconocido
  year_text       TEXT NOT NULL DEFAULT '',        -- texto libre: "1921", "circa 1950", "1998 a 2001"
  condition       TEXT NOT NULL DEFAULT 'good' CHECK (condition IN ('new', 'excellent', 'good', 'fair')),
  has_certificate INTEGER NOT NULL DEFAULT 0 CHECK (has_certificate IN (0, 1)),
  has_box         INTEGER NOT NULL DEFAULT 0 CHECK (has_box IN (0, 1))
);
CREATE INDEX IF NOT EXISTS idx_collectible_category ON collectible_specs(category);

CREATE TABLE IF NOT EXISTS collectible_drafts (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  source          TEXT NOT NULL CHECK (source IN ('manual', 'import')),
  batch           TEXT NOT NULL DEFAULT '',
  batch_label     TEXT NOT NULL DEFAULT '',
  slug            TEXT NOT NULL,
  category        TEXT NOT NULL CHECK (category IN ('coin', 'card', 'figure', 'art')),
  title_es        TEXT NOT NULL,
  title_en        TEXT NOT NULL DEFAULT '',
  reference       TEXT NOT NULL DEFAULT '',
  material        TEXT NOT NULL DEFAULT '',
  weight_g        REAL NOT NULL DEFAULT 0,
  year_text       TEXT NOT NULL DEFAULT '',
  condition       TEXT NOT NULL DEFAULT 'good' CHECK (condition IN ('new', 'excellent', 'good', 'fair')),
  has_certificate INTEGER NOT NULL DEFAULT 0 CHECK (has_certificate IN (0, 1)),
  has_box         INTEGER NOT NULL DEFAULT 0 CHECK (has_box IN (0, 1)),
  price_usd       INTEGER NOT NULL CHECK (price_usd >= 0),
  item_status     TEXT NOT NULL DEFAULT 'Available' CHECK (item_status IN ('Available', 'Reserved', 'Sold')),
  photo_key       TEXT,                            -- collectibles/<slug>/<hash>.<ext>; se copia a item_photos al aprobar
  photo_ext       TEXT CHECK (photo_ext IN ('jpg', 'png')),
  photo_bytes     INTEGER,
  submitted_by    TEXT NOT NULL,
  submitted_at    INTEGER NOT NULL,
  decided_by      TEXT,
  decided_at      INTEGER,
  reject_reason   TEXT NOT NULL DEFAULT '',
  item_id         TEXT                             -- el pc-NNN en que se convirtió, una vez aprobada
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_collectible_drafts_pending_slug ON collectible_drafts(slug) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_collectible_drafts_status ON collectible_drafts(status, submitted_at);
