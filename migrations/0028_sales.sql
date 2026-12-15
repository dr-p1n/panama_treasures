-- Ventas: quién compró cada pieza y cuánto se cobró de verdad, y el gasto en anuncios (para ingresos, costo por venta y ROAS).
-- Aditiva: no cambia ninguna tabla existente. Dinero en dólares enteros, igual que items.price_usd. Fechas en unix ms.
-- Datos personales (nombre, WhatsApp): solo el admin los ve; nunca se escriben en un log ni en un evento.

-- Una persona que compró. No es lo mismo que vip_clients: al llegar a N compras (loyalty_settings.vip_after_purchases, 2 por defecto)
-- el servidor crea su fila VIP y la guarda aquí en vip_client_id (sin FK, como customers.vip_client_id).
CREATE TABLE IF NOT EXISTS buyers (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  name           TEXT NOT NULL,
  whatsapp       TEXT NOT NULL DEFAULT '',     -- solo dígitos con código de país (igual que vip_clients); '' = no se anotó
  vip_client_id  INTEGER,
  created_by     TEXT NOT NULL,
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_buyers_whatsapp ON buyers(whatsapp) WHERE whatsapp != '';

-- Una venta: una fila por pieza vendida. buyer_id NULL = "falta comprador" (se puede completar después).
-- Si la pieza deja de estar Vendida, el servidor borra esta fila.
CREATE TABLE IF NOT EXISTS sales (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id     TEXT NOT NULL UNIQUE,            -- items.id (reloj, joyería o gema)
  buyer_id    INTEGER,
  amount_usd  INTEGER NOT NULL CHECK (amount_usd >= 0),   -- lo cobrado de verdad
  sold_at     INTEGER NOT NULL,                -- unix ms
  created_by  TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sales_sold ON sales(sold_at);
CREATE INDEX IF NOT EXISTS idx_sales_buyer ON sales(buyer_id);

-- Gasto en anuncios que el dueño anota a mano: una fila por semana (lunes, fecha de Panamá) y plataforma.
CREATE TABLE IF NOT EXISTS ad_spend (
  week_start  TEXT NOT NULL,                   -- 'YYYY-MM-DD', siempre un lunes
  platform    TEXT NOT NULL,                   -- "Meta", "Google", "TikTok"… el dueño las escribe
  amount_usd  INTEGER NOT NULL CHECK (amount_usd >= 0),
  updated_by  TEXT NOT NULL,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (week_start, platform)
);
