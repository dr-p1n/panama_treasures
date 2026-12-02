# VIP por e-mail (migración 0017)

Qué hace: la invitación VIP puede salir también por e-mail (al crearla, porque el enlace se muestra una sola vez) y el equipo puede enviar un aviso de catálogo a los clientes VIP con e-mail y consentimiento. Nada se envía sin un registro de consentimiento de e-mail, y cada e-mail trae su enlace para darse de baja.

## Reglas
- Consentimiento propio, separado del de WhatsApp: casilla en la ficha del cliente, con fecha (hora de Panamá) y versión del texto (`EMAIL_CONSENT_VERSION` en `admin/src/lib/vip-email.js`). Quien se da de baja queda sin e-mail hasta que el equipo registre un consentimiento nuevo.
- Baja: `https://panamatreasures.com/vip/baja#t=<token>` (el token va tras `#`, no llega a ningún log) y `POST /api/vip/unsubscribe?t=<token>` (un clic desde el correo, RFC 8058). Solo marca `email_optout_at`; la historia guarda el id del cliente y la palabra `email_optout`, nunca el correo.
- Aviso: se ve la lista (nombre y correo enmascarado) antes de enviar; se envía en tandas de 25 y nadie lo recibe dos veces (`batch`). Un envío fallido queda pendiente y se puede reintentar.
- Borrar un cliente (ARCO) borra su correo y su token con la fila. `vip_email_log` solo guarda ids, tipo, estado, quién y cuándo.

## Activación (nada de esto lo hace el código)
1. Dominio `panamatreasures.com` verificado en Resend (SPF y DKIM): es el mismo paso de "Comparte tu pieza".
2. Dos secretos en el Worker `pt-admin` (cuenta de Dario): `RESEND_API_KEY` y `VIP_MAIL_FROM` (por ejemplo `Panama Treasures <vip@panamatreasures.com>`). Los pone Julio o Dario con `wrangler secret put`, sin pegarlos en el chat. Sin ellos la invitación dice "skipped" y el aviso no se envía.
3. Migración 0017 primero en staging, luego en producción, antes del despliegue del admin (`docs/runbook-release-to-main.md`).
4. Texto legal: `/privacy-policy` debe mencionar el e-mail y a Resend como encargado antes del primer envío real (revisión de Julio).

## Pruebas
`node --test admin/test/vip-email.test.mjs` y `npm run test:vip-email`.
