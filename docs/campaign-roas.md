# Log de campañas, ventas y ROAS (admin)

Construido en la rama `local/campanas-log-roas`. Migración: `migrations/0018_campaign_sales_spend.sql`.

## Qué hace
- **Campañas > Resultados** (solo propietario): todas las campañas (borrador, lista, archivada, terminada) con fechas, estado, ventas, ingreso, gasto, ROAS, registros del formulario y clics a WhatsApp. Al abrir una: ROAS por canal, líneas de gasto (alta/edición/borrado), ventas atribuidas (confirmar/corregir), «otras ventas del periodo» (solo referencia) e historial del dinero.
- **Venta automática**: al marcar una pieza `Sold` (relojes y joyas/gemas) se crea una fila en `item_sales`. Si una campaña **publicada (`ready`) con inicio y cierre** la lista en `campaign_items` y `sold_at` cae en `[starts_at, ends_at)`, se atribuye sola con el precio de campaña (o el de catálogo si es NULL). Si dos campañas se solapan gana la que empezó última. Tras marcar «Vendido» sale un aviso: precio realmente cobrado, casilla «vino por la campaña» (desmarcar = no cuenta) y canal opcional.
- **Si la pieza deja de estar vendida**: la venta se **anula** (`voided_at`), no se borra; si se vende otra vez nace una fila nueva.
- **ROAS** = ingreso atribuido ÷ gasto total. Sin gasto: `null` → «sin gasto registrado». Por canal: el ingreso se asigna al canal que se indique al confirmar la venta; las ventas sin canal salen en su propia fila y no tienen ROAS.
- **Clics**: `enquiries.campaign_id` (nuevo). `/api/go/whatsapp?channel=campaign&campaign=cmp-001`; si la columna no existe o la BD falla, guarda sin ella y redirige igual.

## Dinero (centavos y dólares)
Ventas en dólares enteros (como `items.price_usd`); gasto en **centavos** (`amount_cents`). Fechas en unix ms salvo `spent_on` (día de Panamá `YYYY-MM-DD`).

## Quién ve qué (roles.js)
- `campaign-results`, `campaign-spend` → solo **owner**. El editor (que arma las páginas) no ve gasto, ingreso ni ROAS; su vista de la campaña oculta las líneas `spend_*` y `sale_*` del historial.
- `sales/<id>` → todos los roles que pueden marcar Vendido; un rol que no es owner solo puede tocar una venta **sin confirmar** (después `sale_locked`).

## Auditoría
Todo en `campaign_events` (como `0006`): `spend_added|edited|deleted`, `sale_recorded|price|campaign|channel|confirmed|voided`. Ids que no se reusan (`AUTOINCREMENT`). Una campaña con gasto o ventas no se puede eliminar (se archiva).

## Relleno al migrar
Las piezas ya `Sold` con fecha pasan a `item_sales` con `origin='backfill'`. Las que cayeron en la ventana de una campaña publicada que las listaba se atribuyen (pendientes de confirmar, porque el precio es el de campaña, no el cobrado). Los clics `channel='campaign'` antiguos reciben campaña solo si **una sola** ventana publicada coincide.

## Pruebas
`npm run test:admin-worker` (incluye `campaign-sales`, `campaign-results-api`, `migration-0018`, `campaign-log-format`) y `npm run test:whatsapp-route`.
