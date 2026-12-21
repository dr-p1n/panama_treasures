-- Compradores: quién compró cada pieza vendida, para el reporte y para pasar al cliente que repite a la lista VIP.
-- Aditiva: una tabla nueva y una columna nueva y opcional en item_sales (la venta de cada pieza que ya registra la 0018). No toca el precio cobrado
-- ni la campaña. Datos personales (nombre, WhatsApp): solo el admin los ve; nunca se escriben en un log ni en un evento.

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

-- El comprador de una venta; NULL = "falta comprador" (se puede completar después). Sin FK, como el resto de item_sales.
ALTER TABLE item_sales ADD COLUMN buyer_id INTEGER;
CREATE INDEX IF NOT EXISTS idx_item_sales_buyer ON item_sales(buyer_id) WHERE buyer_id IS NOT NULL;
