# Entregas y pagos: qué incluye cada una

Pago 1 fue el anticipo (downpayment). **Pago 2 es la primera entrega.** Pago 3 es la segunda.
Estado al 2026-11-16. "Hecho" significa construido y probado en local; solo lo marcado "en producción" se verificó en vivo.

## Pago 2: primera entrega

| Entrega | Estado |
|---|---|
| **Panel de administración** | En producción en `admin.panamatreasures.com` tras Cloudflare Access (inicio de sesión de propietario verificado). Pulido móvil hecho (rama `feat/admin-ui-polish`, sin fusionar). Faltan roles y la pestaña Usuarios. |
| **CMS (Contenido) + exportación** | Contenido y Publicar construidos y probados en local. Nunca se ha corrido una publicación real de producción. |
| **Creación de catálogo** (mostrar y exportar a PDF / hoja comparativa) | Hecho y probado en local (rama `feat/v20-appointments-catalog`, sin fusionar): página pública `/catalog` con precios y fecha, página imprimible (guardar como PDF desde el navegador), archivo Excel (CSV) y enlace a la hoja comparativa `/compare`; `noindex`. No está en producción ni se ha verificado en staging. |
| **Reservar cita + cotización** | Hecho y probado en local (misma rama): página pública `/appointments` (cuarto VIP, máx. 2 citas confirmadas por horario, la tienda confirma por WhatsApp), pestaña Citas del panel (confirmar, rechazar, cancelar, cotización registrada por la tienda) y migración 0008. Falta aplicar 0008, verificar en staging y el horario real de la tienda. No hay página de cotización para el cliente. |
| **Panel de YouTube** | No construido. |
| **Landing de campaña (Día de las Madres)** | Hecho y probado en local: datos, API, exportación, pestaña Campañas, formulario de registro (ajustes y lista de registros), subida de imagen y la página pública `/campaigns/<slug>`. Falta aplicar la migración 0007, publicar y la prueba en staging; faltan los datos de Dario. El mismo constructor sirve para Black Friday. |

Fechas: Black Friday viernes 2026-11-27; Día de las Madres en Panamá el 2026-12-08.

## Decisiones de Julio (2026-11-16)

**Citas y cotizaciones**
- La cita es en el **cuarto VIP**, con opciones de fecha y hora, **máximo 2 citas a la vez**.
- Dos tipos: ver una pieza en persona, o ir a vender su pieza.
- El flujo es: el cliente solicita, la tienda confirma por WhatsApp. **La tienda tiene la última confirmación.**

**Catálogo y exportación**
- El catálogo es público y de autoservicio, **con precios**.
- El cliente elige antes de exportar: **página imprimible** o **archivo descargable**. El archivo lleva la fecha.
- Si un servicio de pago hiciera falta, se usa la tarjeta de Dario en Cloudflare (lo registra él o Julio; el asistente no ingresa datos de tarjeta).

## Pago 3: segunda entrega

- Inventario + catálogo nuevo de joyas
- Inventario + catálogo nuevo de relojes
- Fotos de catálogo

Ninguno está construido (solo las demos simuladas de Quilate y Buril).
