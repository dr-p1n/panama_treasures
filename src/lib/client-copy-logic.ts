// The texts of the customer screens that the shop edits in Admin → Lealtad → Textos (loyalty_settings, key `copy_<id>`).
// TypeScript twin of admin/public/admin/client-copy-format.js (parity test in scripts/test-loyalty.mjs). Pure, no I/O.
// Rule: a text the shop has not edited (or has cleared) is the DRAFT below, i.e. exactly what the customers see today.

export type CopyId =
  | 'whatsapp_number' | 'pay_unavailable_gift' | 'pay_unavailable_wish' | 'wa_gift_text' | 'wa_self_text' | 'wa_contribute_text' | 'wish_share_text' | 'wa_notice_text' | 'pay_note' | 'pay_note_self' | 'self_done_title' | 'self_done_body'
  | 'gift_message_ph' | 'wish_title_ph' | 'wish_message_ph' | 'contribution_message_ph' | 'wish_intro' | 'gift_done_title' | 'gift_done_body'
  | 'wish_reached' | 'wish_thanks' | 'wish_no_contributions' | 'goal_mail_subject' | 'goal_mail_body';
export interface CopyDef { id: CopyId; group: 'pay' | 'tone'; kind?: 'phone'; label: string; hint: string; def: string; vars: string[]; required: string[] }
export type ClientCopy = Record<CopyId, string>;

export const COPY_MAX = 300;
export const COPY_PREFIX = 'copy_';

export const CLIENT_COPY: CopyDef[] = [
  { id: 'whatsapp_number', group: 'pay', kind: 'phone', label: 'WhatsApp de la tienda', hint: 'Solo números con el código de país, por ejemplo 50767313004. Es el número al que escriben los clientes cuando el pago en línea no está abierto.', def: '50767313004', vars: [], required: [] },
  { id: 'pay_unavailable_gift', group: 'pay', label: 'Aviso al regalar un lingote cuando el pago no está abierto', hint: 'Sale en «Regale un lingote» junto al botón de WhatsApp.', def: 'El pago en línea todavía no está abierto. Para comprar un lingote hoy, escríbanos por WhatsApp y lo preparamos con usted.', vars: [], required: [] },
  { id: 'pay_unavailable_wish', group: 'pay', label: 'Aviso al aportar a una lista cuando el pago no está abierto', hint: 'Sale en la página pública de la lista junto al botón de WhatsApp.', def: 'El pago en línea todavía no está abierto. Para aportar hoy, escríbanos por WhatsApp y lo coordinamos con usted.', vars: [], required: [] },
  { id: 'wa_gift_text', group: 'pay', label: 'Mensaje de WhatsApp al regalar un lingote', hint: 'Llega ya escrito a la tienda. Puede usar {monto}, {nombre} y {correo} (nombre y correo de quien recibe el regalo); si no pone el nombre o el correo, se agregan solos al final.', def: 'Hola, quiero regalar un lingote de {monto} a {nombre} ({correo}).', vars: ['monto', 'nombre', 'correo'], required: [] },
  { id: 'wa_self_text', group: 'pay', label: 'Mensaje de WhatsApp al comprar un lingote para uno mismo', hint: 'Llega ya escrito a la tienda. Puede usar {monto} y {nombre} (quien compra).', def: 'Hola, soy {nombre} y quiero comprar un lingote de {monto} para mí.', vars: ['monto', 'nombre'], required: [] },
  { id: 'wa_contribute_text', group: 'pay', label: 'Mensaje de WhatsApp al aportar a una lista', hint: 'Llega ya escrito a la tienda. Puede usar {monto}, {lista} (nombre de la lista) y {dueno} (quien la creó).', def: 'Hola, quiero aportar {monto} a la lista «{lista}» de {dueno}.', vars: ['monto', 'lista', 'dueno'], required: [] },
  { id: 'wish_share_text', group: 'pay', label: 'Mensaje al compartir una lista por WhatsApp', hint: 'Debe incluir {enlace}: ahí va el enlace de la lista.', def: 'Mire mi lista de deseos en Panama Treasures: {enlace}', vars: ['enlace'], required: ['enlace'] },
  { id: 'wa_notice_text', group: 'pay', label: 'Mensaje de WhatsApp para avisar a quien recibe un lingote', hint: 'Lo envía la tienda desde el panel, con «Avisar por WhatsApp», después de crear un lingote ya cobrado. Debe incluir {enlace}: ahí va el enlace a su Bóveda. También puede usar {nombre}, {monto} y {correo} (el correo con el que entra).', def: 'Hola {nombre}: tiene un lingote de {monto} de Panama Treasures. Para verlo, entre a su Bóveda con el correo {correo}: {enlace}', vars: ['nombre', 'monto', 'correo', 'enlace'], required: ['enlace'] },
  { id: 'pay_note', group: 'pay', label: 'Nota bajo los métodos de pago', hint: 'Sale en el paso de pago de «Regale un lingote». Puede usar {correo} (el correo de quien compra).', def: 'Pagos en USD. El regalo se envía cuando confirmamos su pago. Le avisaremos en {correo}.', vars: ['correo'], required: [] },
  { id: 'pay_note_self', group: 'pay', label: 'Nota bajo los métodos de pago al comprar para uno mismo', hint: 'Sale en el paso de pago cuando el lingote es para quien compra. Puede usar {correo} (su correo).', def: 'Pagos en USD. El lingote entra a su Bóveda cuando confirmamos su pago. Le avisaremos en {correo}.', vars: ['correo'], required: [] },

  { id: 'gift_message_ph', group: 'tone', label: 'Ejemplo del mensaje de un regalo', hint: 'Texto gris de ejemplo dentro del campo «Mensaje» al regalar un lingote.', def: '¡Feliz Navidad! Elija algo que le encante.', vars: [], required: [] },
  { id: 'wish_title_ph', group: 'tone', label: 'Ejemplo del nombre de una lista', hint: 'Texto gris de ejemplo dentro del campo «Nombre de la lista».', def: 'Mi cumpleaños', vars: [], required: [] },
  { id: 'wish_message_ph', group: 'tone', label: 'Ejemplo del mensaje de una lista', hint: 'Texto gris de ejemplo dentro del campo «Mensaje» al crear una lista.', def: 'Gracias por acompañarme en este día.', vars: [], required: [] },
  { id: 'contribution_message_ph', group: 'tone', label: 'Ejemplo del mensaje de un aporte', hint: 'Texto gris de ejemplo dentro del campo «Mensaje» al aportar.', def: '¡Feliz cumpleaños!', vars: [], required: [] },
  { id: 'wish_intro', group: 'tone', label: 'Frase de «Mis listas de deseos»', hint: 'Sale arriba de la pantalla de listas del cliente.', def: 'Pida su regalo entre varios: comparta el enlace y cada aporte llega a su Bóveda como un lingote.', vars: [], required: [] },
  { id: 'gift_done_title', group: 'tone', label: 'Título al terminar de regalar un lingote', hint: 'Sale en la confirmación, junto al código del regalo.', def: '¡Listo! Su regalo va en camino', vars: [], required: [] },
  { id: 'gift_done_body', group: 'tone', label: 'Párrafo al terminar de regalar un lingote', hint: 'Puede usar {nombre} (quien recibe el regalo).', def: '{nombre} lo recibe por correo y lo guarda en su Bóveda de Panama Treasures. Usted suma puntos por la compra.', vars: ['nombre'], required: [] },
  { id: 'self_done_title', group: 'tone', label: 'Título al terminar de comprar un lingote propio', hint: 'Sale en la confirmación, junto al código del lingote.', def: '¡Listo! Su lingote va a su Bóveda', vars: [], required: [] },
  { id: 'self_done_body', group: 'tone', label: 'Párrafo al terminar de comprar un lingote propio', hint: 'Sale en la confirmación de una compra para uno mismo.', def: 'Lo encuentra en su Bóveda de Panama Treasures y lo usa en tienda con su código. Usted suma puntos por la compra.', vars: [], required: [] },
  { id: 'wish_reached', group: 'tone', label: 'Aviso de meta alcanzada', hint: 'Sale en la lista pública cuando llega a su meta.', def: '¡Meta alcanzada!', vars: [], required: [] },
  { id: 'wish_thanks', group: 'tone', label: 'Agradecimiento por un aporte', hint: 'Sale en la lista pública después de aportar.', def: '¡Gracias por su aporte!', vars: [], required: [] },
  { id: 'wish_no_contributions', group: 'tone', label: 'Lista sin aportes todavía', hint: 'Sale en la lista pública mientras nadie ha aportado.', def: 'Todavía no hay aportes. Sea la primera persona.', vars: [], required: [] },
  { id: 'goal_mail_subject', group: 'tone', label: 'Correo de meta alcanzada: asunto', hint: 'Asunto del correo que recibe quien creó la lista cuando llega a su meta. Debe incluir {lista}; también puede usar {nombre} (primer nombre del dueño) y {monto} (la meta).', def: '¡Su lista «{lista}» llegó a la meta!', vars: ['nombre', 'lista', 'monto'], required: ['lista'] },
  { id: 'goal_mail_body', group: 'tone', label: 'Correo de meta alcanzada: mensaje', hint: 'Cuerpo del correo (la firma «Panama Treasures · Ciudad de Panamá» se agrega sola al final). Debe incluir {enlace}: ahí va el enlace a su Bóveda. También puede usar {nombre}, {lista} y {monto}. Sale cuando usted anota en el panel el aporte que completa la meta y marca enviar correo; con el pago en línea abierto, saldrá solo.', def: '{nombre}: su lista «{lista}» llegó a su meta de {monto}. Los aportes ya están en su Bóveda como lingotes. Para verlos, entre con su correo: {enlace}', vars: ['nombre', 'lista', 'monto', 'enlace'], required: ['enlace'] },
];

const BY_ID = new Map<string, CopyDef>(CLIENT_COPY.map((c) => [c.id, c]));
const usedVars = (s: string): string[] => [...s.matchAll(/\{([a-z]+)\}/g)].map((m) => m[1]);

/** What the shop typed for one text → the clean value, or null when it cannot be used (see the JS twin). */
export function cleanCopy(id: string, raw: unknown): string | null {
  const d = BY_ID.get(id);
  if (!d || typeof raw !== 'string') return null;
  if (d.kind === 'phone') {
    const digits = raw.replace(/[\s()+-]/g, '');
    return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
  }
  const t = raw.replace(/<[^>]*>/g, '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/ {2,}/g, ' ').trim();
  if (!t || t.length > COPY_MAX) return null;
  const used = usedVars(t);
  if (!used.every((v) => d.vars.includes(v))) return null;
  if (!d.required.every((v) => used.includes(v))) return null;
  if (/[{}]/.test(t.replace(/\{[a-z]+\}/g, ''))) return null;
  return t;
}

/** loyalty_settings rows → only the texts the shop edited (a value that fails cleanCopy is ignored: that text stays the draft). */
export function copyFrom(rows: Array<{ key: string; value: string }>): Partial<ClientCopy> {
  const out: Record<string, string> = {};
  for (const r of rows) {
    if (typeof r?.key !== 'string' || !r.key.startsWith(COPY_PREFIX)) continue;
    const id = r.key.slice(COPY_PREFIX.length);
    const v = cleanCopy(id, r.value);
    if (v !== null) out[id] = v;
  }
  return out as Partial<ClientCopy>;
}

/** Every text: the shop's when edited, otherwise the draft. Anything that fails cleanCopy is ignored (the API is public, but the page trusts only valid values). */
export function resolveCopy(overrides: Partial<Record<string, unknown>> | null | undefined): ClientCopy {
  const out = {} as Record<string, string>;
  for (const c of CLIENT_COPY) { const v = overrides?.[c.id]; out[c.id] = typeof v === 'string' && cleanCopy(c.id, v) !== null ? (cleanCopy(c.id, v) as string) : c.def; }
  return out as ClientCopy;
}
export const DEFAULT_COPY: ClientCopy = resolveCopy(null);

/** Puts the values in a text: "Hola {nombre}" + { nombre: 'Ana' } → "Hola Ana". A variable with no value stays empty. */
export const fillCopy = (text: string, vars: Record<string, string | number>): string => text.replace(/\{([a-z]+)\}/g, (_, k: string) => String(vars[k] ?? ''));

/**
 * The WhatsApp message that asks the shop for a gift lingote. It always says who receives it: a text the shop edited without {nombre} or {correo}
 * is kept as written and the missing data goes at the end.
 */
export function giftWaText(template: string, v: { monto: string; nombre: string; correo: string }): string {
  const text = fillCopy(template, v);
  const missing = [template.includes('{nombre}') ? '' : v.nombre, template.includes('{correo}') ? '' : v.correo].filter(Boolean);
  return missing.length ? `${text} Lo recibe: ${missing.join(', ')}.` : text;
}
