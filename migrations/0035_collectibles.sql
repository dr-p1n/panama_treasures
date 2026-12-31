-- ── Coleccionables: monedas, billetes y medallas ─────────────────────────────────────────────────────────────────────────────────────
-- Una fila de `items` = UNA pieza física (una moneda en su slab, con su certificado). Mismas tablas `items`, `item_events` e `item_photos`;
-- ids `pc-NNN`; datos propios en `collectible_specs`; cola de aprobación propia en `collectible_drafts`.
--
-- `items` NO se reconstruye: su CHECK de `kind` solo admite 'watch', 'jewelry' y 'gem', y SQLite no deja cambiarlo sin reconstruir la tabla,
-- cuyo DROP borraría en cascada watch_specs, jewelry_specs e item_photos. Un coleccionable usa kind = 'jewelry' (el valor que ya admite) y
-- se distingue por la columna nueva `items.line = 'collectible'`. Las consultas de joyería hacen JOIN con jewelry_specs, así que no lo ven;
-- las de coleccionables filtran por `line` y hacen JOIN con collectible_specs.
ALTER TABLE items ADD COLUMN line TEXT CHECK (line IS NULL OR line IN ('collectible'));
CREATE INDEX IF NOT EXISTS idx_items_line ON items(line, status, sort_order) WHERE line IS NOT NULL;

-- Datos de la pieza. Obligatorios al crear (lo valida el Worker): categoría, título, precio (en items), país de origen, año, metal y peso.
-- El resto es opcional. Billetes y medallas usan las mismas columnas; lo que les falte va en `details` hasta decidir sus campos propios.
-- collectible_specs no tiene tablas hijas: ampliarla más adelante (reconstruirla) es seguro.
CREATE TABLE IF NOT EXISTS collectible_specs (
  item_id         TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  category        TEXT NOT NULL CHECK (category IN ('coin', 'banknote', 'medal')),
  title_es        TEXT NOT NULL,
  title_en        TEXT NOT NULL DEFAULT '',        -- vacío = el sitio usará el título en español
  issuer_country  TEXT NOT NULL DEFAULT '',        -- país de origen, código ISO de 2 letras ('PA', 'US'); lo valida el Worker
  denomination    TEXT NOT NULL DEFAULT '',        -- '1 balboa', '50 centésimos'
  year_num        INTEGER CHECK (year_num IS NULL OR year_num BETWEEN -3000 AND 2200), -- para ordenar y filtrar; NULL = sin año exacto
  year_text       TEXT NOT NULL DEFAULT '',        -- como lo escribe la tienda: '1931', 'circa 1950'
  mint_mark       TEXT NOT NULL DEFAULT '',        -- marca de ceca
  catalog_ref     TEXT NOT NULL DEFAULT '',        -- número de catálogo (KM...)
  material        TEXT NOT NULL DEFAULT '',        -- 'Plata', 'Oro', 'Cobre'
  fineness        INTEGER CHECK (fineness IS NULL OR fineness BETWEEN 1 AND 1000),    -- pureza en milésimas: .900 = 900. Lista fija (la valida el Worker)
  weight_g        REAL NOT NULL DEFAULT 0,         -- 0 = desconocido
  diameter_mm     REAL NOT NULL DEFAULT 0,         -- 0 = desconocido
  grader          TEXT NOT NULL DEFAULT 'none' CHECK (grader IN ('none', 'PCGS', 'NGC', 'other')),
  grade           TEXT NOT NULL DEFAULT '',        -- 'MS 63', 'AU 58'. Lista fija (la valida el Worker, no un CHECK: así la lista puede cambiar sin migración)
  cert_number     TEXT NOT NULL DEFAULT '',
  internal_code   TEXT,                            -- código propio de la tienda (el del Excel); NULL = aún sin código. NO reemplaza a pc-NNN
  details         TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details))
);
CREATE INDEX IF NOT EXISTS idx_collectible_category ON collectible_specs(category);
-- Un mismo certificado no se registra dos veces (solo cuando hay grader y número).
CREATE UNIQUE INDEX IF NOT EXISTS idx_collectible_cert ON collectible_specs(grader, cert_number) WHERE grader <> 'none' AND cert_number <> '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_collectible_internal_code ON collectible_specs(internal_code) WHERE internal_code IS NOT NULL;

-- Cola de aprobación (altas de un editor o importadas), calcada de jewelry_drafts (0014). Los datos de la pieza van en `payload` (JSON con las
-- mismas claves que collectible_specs) en vez de repetir cada columna.
CREATE TABLE IF NOT EXISTS collectible_drafts (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  source          TEXT NOT NULL CHECK (source IN ('manual', 'import')),
  batch           TEXT NOT NULL DEFAULT '',
  batch_label     TEXT NOT NULL DEFAULT '',
  slug            TEXT NOT NULL,
  category        TEXT NOT NULL CHECK (category IN ('coin', 'banknote', 'medal')),
  title_es        TEXT NOT NULL,
  payload         TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(payload)),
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
