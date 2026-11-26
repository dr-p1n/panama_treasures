# Consulta digital: la Hoja de Google (Apps Script)

La Hoja es una **copia** de las consultas de «Comparte tu pieza». La fuente de verdad es D1 (`consulta_shares`); si la Hoja falla, la consulta no se pierde (la columna `sheet` de esa fila queda en `failed`).

Quién lo hace: Julio o quien sea dueño de la Hoja. No lleva secretos en el código: el token va en las propiedades del script y en un secreto de Cloudflare, nunca en el chat ni en el repositorio.

## 1. Crear la Hoja y pegar el script

1. En Google Sheets, cree una hoja nueva y llámela «Consultas Panama Treasures». Solo comparta con Daniel y Dario (contiene nombres y contactos).
2. Menú **Extensiones → Apps Script**. Borre lo que haya y pegue esto:

```javascript
// Recibe una fila de «Comparte tu pieza» y la añade a la hoja «Consultas».
// El token viaja en el cuerpo (Apps Script no lee cabeceras) y se compara con la propiedad TOKEN.
const SHEET_NAME = 'Consultas';
const HEADERS = ['Fecha (Panamá)', 'Producto', 'Material', 'Certeza', 'Nombre', 'Contacto'];

function doPost(e) {
  let data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch (err) {
    return reply({ ok: false, error: 'invalid' });
  }
  const expected = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!expected || !data || data.token !== expected) return reply({ ok: false, error: 'forbidden' });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(HEADERS);
      sheet.setFrozenRows(1);
    }
    // El sitio ya antepone ' a lo que empieza con = + - @ ; aquí se guarda todo como texto y se quita ese ' .
    const clean = (v) => String(v == null ? '' : v).replace(/^'(?=[=+\-@\t\r])/, '');
    const row = [data.date, data.product, data.material, data.certainty, data.name, data.contact].map(clean);
    const r = sheet.getLastRow() + 1;
    sheet.getRange(r, 1, 1, row.length).setNumberFormat('@').setValues([row]);
  } finally {
    lock.releaseLock();
  }
  return reply({ ok: true });
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
```

3. Guarde (icono de disquete).

## 2. El token

En su terminal (no pegue el resultado en el chat):

```bash
openssl rand -hex 24
```

Copie el resultado. En Apps Script: **Configuración del proyecto (engranaje) → Propiedades de la secuencia de comandos → Añadir** una propiedad llamada `TOKEN` con ese valor. Guarde.

## 3. Publicarlo como aplicación web

1. **Implementar → Nueva implementación → tipo «Aplicación web»**.
2. «Ejecutar como»: **Yo**. «Quién tiene acceso»: **Cualquier persona** (el token es lo que protege; sin el token el script responde `forbidden` y no escribe nada).
3. Implementar, autorizar los permisos de Hojas de cálculo y copiar la **URL de la aplicación web** (termina en `/exec`).

Si cambia el código después, use **Implementar → Administrar implementaciones → editar → Nueva versión**; la URL no cambia.

## 4. Los secretos en Cloudflare

Proyecto Pages de producción `panamatreasures-ecommerce` (cuenta de Dario) → Configuración → Variables y secretos → Producción → añadir como **secretos**:

| Nombre | Valor |
|---|---|
| `CONSULTA_SHEET_WEBHOOK` | la URL `/exec` del paso 3 |
| `CONSULTA_SHEET_TOKEN` | el mismo token del paso 2 |

(Los demás secretos de este formulario, para el correo: `RESEND_API_KEY`, `CONSULTA_MAIL_FROM`, `CONSULTA_NOTIFY_QUILATE`, `CONSULTA_NOTIFY_BURIL`.) Los secretos se leen en el siguiente despliegue: después de añadirlos hay que volver a desplegar el sitio.

## 5. Probar sin tocar la web

Con el token en una variable de su terminal (no en el historial compartido):

```bash
read -s TOKEN; curl -sL -X POST -H 'content-type: application/json' \
  -d "{\"token\":\"$TOKEN\",\"date\":\"2026-11-25 20:00\",\"product\":\"Quilate\",\"material\":\"Oro\",\"certainty\":\"Probable\",\"name\":\"Ejemplo prueba\",\"contact\":\"50760000000\"}" \
  'PEGUE_AQUI_LA_URL_EXEC'
```

Debe responder `{"ok":true}` y aparecer una fila «Ejemplo prueba» en la hoja «Consultas». Bórrela después. Con un token equivocado debe responder `{"ok":false,"error":"forbidden"}` y no escribir nada.

## Cómo saber si falla

Cada consulta guarda el estado de cada copia: `consulta_shares.sheet` = `sent`, `skipped` (aún sin URL) o `failed`. Una pantalla del admin para verlo no existe todavía; hasta entonces Claude lo lee con una consulta de solo lectura.
