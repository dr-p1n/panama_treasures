# Entregas y pagos: qué incluye cada una

Pago 1 fue el anticipo (downpayment). **Pago 2 es la primera entrega.** Pago 3 es la segunda.
Estado al 2026-11-23. Tres niveles, para no mezclar:
- **Verificado en vivo**: se comprobó contra producción (páginas públicas con curl, el inicio de sesión desde fuera, una publicación real, pruebas hechas en el panel de producción).
- **Desplegado**: el código está en producción (Worker `pt-admin` versión `07af68c5`, sitio público desde `main` `82b462a`), pero no se ha recorrido a mano en vivo.
- **No construido / pendiente.**

## Pago 2: primera entrega

| Entrega | Estado |
|---|---|
| **Panel de administración** | **Verificado en vivo:** `admin.panamatreasures.com` redirige al inicio de sesión de Cloudflare Access, con código por correo (sin otro método) y la página de acceso de marca ("Panel del equipo", sello, mensaje en español). Limitador de velocidad (WAF) activo en los formularios públicos, probado el 2026-11-23. **Desplegado:** tres roles (propietario, editor, ventas) con pestañas por rol; Resumen, Inventario, Por aprobar, Contenido, Campañas, Próximamente, Fotos, Citas y VIP. **Pendiente:** pantalla Usuarios (hoy las personas se agregan en la tabla `admin_users`). |
| **CMS (Contenido) + exportación** | **Verificado en vivo:** Publicar funciona de punta a punta desde el 2026-11-20 (primera publicación de producción, corrida de GitHub Actions `44797260813`: 70 relojes, 26 textos del sitio, 0 campañas; el panel pasó a "El sitio está al día"). |
| **Creación de catálogo** (mostrar y exportar a PDF / hoja comparativa) | **Verificado en vivo:** `/catalog` público con precios, fecha ("al 20 de noviembre de 2026 · 70 piezas") y los botones "Catálogo en PDF" (diálogo de impresión, "Guardar como PDF": portada, índice de marcas, dos piezas por página con foto y precio) y "Archivo descargable (Excel)"; enlace a la hoja comparativa `/compare` (200). **Pendiente:** un `.pdf` descargable real (hoy sale del diálogo de impresión). Fotos nuevas: llegan con la sesión de fotos. |
| **Alta de piezas con aprobación** (cola "Por aprobar") | **Verificado en vivo (2026-11-20, con piezas de prueba):** importar un archivo CSV o Excel, o crear una pieza a mano; el propietario aprueba o rechaza; una pieza aprobada entra al inventario; **Eliminar** una pieza nueva de prueba. Los identificadores no se reutilizan. **Pendiente:** editar una pieza pendiente sin rechazarla, aviso por correo o WhatsApp al propietario, cambios masivos de precio o estado por archivo, fotos dentro de la importación. En una prueba, el motivo de rechazo quedó vacío en producción; no se pudo reproducir en local, se revisará con el próximo rechazo real. |
| **Reservar cita + cotización** | **Verificado en vivo:** página pública `/appointments` (200) y migración 0008 aplicada en producción. **Desplegado, sin prueba de reserva real:** pestaña Citas del panel (confirmar, rechazar, cancelar, cotización registrada por la tienda). **Pendiente:** confirmar el horario real de la tienda; no hay página de cotización para el cliente. |
| **Panel de YouTube** | **No construido.** Existe el calendario "Próximamente" (videos, catálogos) con un campo de enlace opcional; falta el campo "dónde se publica" y cualquier conexión con YouTube. |
| **Landing de campaña (Día de las Madres, Black Friday)** | **Desplegado:** el constructor (datos, API, exportación, pestaña Campañas, formulario de registro, subida de imagen) y la página `/campaigns/<slug>`. **Verificado en vivo:** hoy no hay ninguna campaña publicada y `/campaigns/<slug>` responde 404, como debe. **Pendiente:** el contenido real (datos de Dario) y publicarlo. Una campaña solo llega a producción si su slug está en `.github/release-allowed-campaigns.txt` en un PR aprobado por Julio (control de la corrida de publicación, ver `docs/runbook-release-to-main.md`). |
| **Seguridad y operación** | **Verificado en vivo:** limitador de velocidad en `POST /api/campaigns/register`, `/api/appointments` y `/api/vip/menu` (5 por 10 s por IP); el firewall de Cloudflare bloquea la prueba de ataque. Procedimiento de lanzamiento a producción: `docs/runbook-release-to-main.md` (con retroceso). |

Fechas: Black Friday viernes 2026-11-27; Día de las Madres en Panamá el 2026-12-08.

## Base de datos en producción (lectura del 2026-11-23, solo consulta)

- Migraciones 0001 a 0012 aplicadas (ya no hay nada pendiente).
- 70 piezas; el contador de identificadores (`item_seq_floor`) está en 73, así que los identificadores no se reutilizan.
- 0 citas, 0 campañas, 0 invitaciones VIP: nadie ha usado todavía esas funciones en producción.
- Cola "Por aprobar": 3 borradores en total, todos de importación (1 aprobado, 1 rechazado, 1 retirado); **0 pendientes**. Las piezas nuevas del folleto de noviembre aún no se han importado.
- 4 usuarios activos en el panel.
- La base de datos de staging (aparte, para pruebas) también está en la migración 0012.

Otras piezas ya en producción que no estaban en la lista original: página en español "Compro oro en Ciudad de Panamá" (`/compro-oro-panama`, con su versión en inglés enlazada), `/sold` responde 404 real, botones de WhatsApp en tinta oscura (contraste), paleta champagne en el sitio público.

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

Ninguno está construido (solo las demos simuladas de Quilate y Buril). Para relojes ya existe la base: inventario en la base de datos, cola de aprobación y catálogo público; falta el catálogo nuevo con las fotos finales. El catálogo de relojes de noviembre 2026 (folleto de Canva) se cargará por la cola "Por aprobar".
