# Panama Treasures — Tracking, Reportes e Insights

> Recibido de Julio 2026-09-14. Guardado tal cual para referencia; ver notas de estado al final.

## Contexto

Panama Treasures ya tiene: admin protegido con Cloudflare Access, pipeline spreadsheet-to-site con capa de correcciones, y salvaguardas para que ningún ítem se pierda silenciosamente. Falta: UI de agregar/editar, subida de fotos, y tracking de consultas — este brief cubre tracking de consultas

* tabla de reportes + tabla de insights, en ese orden, porque cada uno depende del anterior.

Este build es también el caso de estudio que se usará para demostrarle a otro prospecto (Tarpon Marine / RBV Marine) que un Hub propio da más inteligencia de negocio que Interfuerza, su sistema actual, que solo da reportes de compra/venta — no KPIs, no insights.

## Orden de construcción (no negociable, cada capa depende de la anterior)

### 1. Tracking de consultas (fundación)

* Cada consulta que llega por WhatsApp queda ligada al ítem específico que la originó (no solo "alguien preguntó algo").
* Registrar como mínimo: `item_id`, timestamp de la consulta, canal (WhatsApp link tageado), y si la consulta terminó en venta o no (actualizable después, no tiene que saberse al momento de la consulta).
* Esto es log transaccional — usar una tabla D1 nueva (`enquiries`), no el Google Sheet de inventario. El Sheet sigue siendo la fuente de verdad de ítems; D1 es la fuente de verdad de actividad.
* Sin esta capa, ninguna de las dos tablas de abajo tiene de dónde sacar datos reales — no avanzar a la tabla de reportes hasta que esto esté capturando datos reales, aunque sea con volumen bajo.

### 2. Tabla de reportes (paridad con Interfuerza)

* Ventas, compras, inventario actual — mismo nivel que ya ofrece Interfuerza a Tarpon Marine hoy. No es la parte diferenciadora, es la base sobre la que se para el insights.
* Se alimenta del Sheet de inventario + los eventos de venta en `enquiries`.

### 3. Tabla de insights (la venta real)

Mapeado directo a los KPIs que el cliente (Tarpon Marine) ya pidió a mano, para poder decir "esto es literalmente lo que pediste, ya funcionando":

* Tiempo consulta → venta (equivalente a order fulfillment cycle time)
* % de consultas que se convierten en venta (conversion rate)
* Clientes recurrentes / retention
* Valor de cliente en el tiempo (customer lifetime value, aproximado con los datos disponibles — no inventar precisión que el dataset no tiene)
* Consultas sin respuesta o perdidas (fricción no resuelta)

Cada insight debe indicar de qué tabla/evento sale, para que sea explicable en una demo sin tener que abrir el código.

## Control de acceso — gate por compra

* Las tres piezas nuevas (tracking, reportes, insights) viven bajo la misma ruta protegida por Cloudflare Access que ya usa el admin actual.
* Panama Treasures NO recibe acceso automáticamente al terminar el build. El control es la política de Access: solo se agrega su email a la policy de Access para esta ruta si compran el paquete.
* Si no compran: el sistema sigue existiendo y sigue sirviendo como caso de estudio (con datos de prueba o los datos reales que ya se están capturando), pero ellos no tienen credenciales para verlo ni usarlo.
* No construir un login separado para esto — reutilizar el mecanismo de Access ya existente, solo con una policy nueva o un grupo nuevo (`panama-treasures-insights`) que se activa manualmente cuando se confirme el pago.

## Qué NO incluye este build

* No incluye checkout ni procesamiento de pagos — ni Panama Treasures ni Tarpon Marine procesan pagos por internet hoy, así que esta pieza no prueba esa parte del scope de Tarpon (ACH checkout). Ser explícito sobre esto al presentar el caso de estudio — el Hub que se demuestra aquí es inventario + reportes + insights, no checkout.

## Estado al recibir este brief (2026-09-14)

Antes de empezar a construir, se auditó el repo `panama_treasures` (todas las branches, incluyendo `main`) buscando `wrangler.toml`, bindings D1, y un directorio `admin/`:

* **No existe ninguno.** El admin hoy es solo `scripts/admin-server.mjs`, local-only (LAN, nunca internet) — ver `docs/hosted-admin-plan.md`, que es un plan, no algo implementado.
* El deploy a Cloudflare Pages (`npm run deploy`) además está bloqueado en este momento por un mismatch de cuenta: wrangler está logueado como `julioernestolv@gmail.com`, pero el project ID en `package.json` pertenece a otra cuenta — posiblemente `panamatreasurestech@gmail.com`. Esto también bloquea verificar por API si el admin + Access existen ya en el dashboard de Cloudflare fuera de este repo.
* Conclusión práctica: se procede asumiendo que Cloudflare Access, la ruta admin protegida, y D1 se van a construir desde cero como parte de este trabajo — no reusar algo que no se puede confirmar que existe. Si en efecto ya existe en el dashboard, hay que reconciliar accesos/credenciales antes del paso de Access-gating (paso 3 de este build).
