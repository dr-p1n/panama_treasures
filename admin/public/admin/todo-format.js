// Clientes > "Por responder": turns /admin/api/clients/todo into the blocks the screen draws, and the "Agregar cliente" form's field errors.
// No DOM, so node --test can import it. All texts are Spanish DRAFTS until Julio approves them. A block exists only when the API sent it
// (the API sends each one only to the roles that may open that list), so a role never sees a list it cannot open.

const plural = (n, one, many) => (n === 1 ? one : many);
const KIND = { view: 'Ver una pieza', sell: 'Vender una pieza' };
const dayTime = (ms) => new Intl.DateTimeFormat('es', { timeZone: 'America/Panama', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));
const stamp = (ms) => new Intl.DateTimeFormat('es', { timeZone: 'America/Panama', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));

/** The lists a person may download, from the tabs they have: [{ key, label, href, file }]. Each CSV route enforces the same roles. */
export function downloadLists(tabs) {
  const has = (t) => tabs.includes(t);
  return [
    has('vip') ? { key: 'vip', label: 'Hunters', href: '/admin/api/vip/clients.csv', file: 'clientes-hunters.csv' } : null,
    has('campaigns') ? { key: 'registrations', label: 'Registros de campañas', href: '/admin/api/campaigns/registrations.csv', file: 'registros-de-campanas.csv' } : null,
    has('leads') ? { key: 'appointments', label: 'Citas', href: '/admin/api/leads/appointments.csv', file: 'citas.csv' } : null,
    has('consultas') ? { key: 'consultas', label: 'Consultas «Comparte tu pieza»', href: '/admin/api/consultas/export', file: 'consultas.csv' } : null,
  ].filter(Boolean);
}

/**
 * [{ key, title, count, empty, items: [{ title, detail }], button: { label, tab } | null }]. `waiting` blocks first (what needs an answer),
 * then what is coming up. A button is drawn only when the person has the screen it leads to.
 */
export function todoBlocks(t, tabs) {
  const has = (tab) => tabs.includes(tab);
  const blocks = [];
  if (t.appointments) {
    const a = t.appointments;
    blocks.push({
      key: 'appointments', title: 'Citas por confirmar', count: a.waiting, empty: 'No hay citas por confirmar.',
      items: a.items.map((x) => ({ title: `${KIND[x.kind] || x.kind} · ${x.name}`, detail: dayTime(x.slotStart) })),
      button: has('leads') ? { label: a.waiting > a.items.length ? `Ver las ${a.waiting} citas` : 'Abrir citas', tab: 'leads' } : null,
    });
  }
  if (t.consultas) {
    const c = t.consultas;
    blocks.push({
      key: 'consultas', title: plural(c.waiting, 'Consulta «Comparte tu pieza» sin responder', 'Consultas «Comparte tu pieza» sin responder'), count: c.waiting, empty: 'No hay consultas sin responder.',
      items: c.items.map((x) => ({ title: x.name, detail: stamp(x.createdAt) })),
      button: has('consultas') ? { label: c.waiting > c.items.length ? `Ver las ${c.waiting} consultas` : 'Abrir consultas', tab: 'consultas' } : null,
    });
  }
  if (t.registrations) {
    const r = t.registrations;
    blocks.push({
      key: 'registrations', title: plural(r.waiting, 'Registro de campaña sin atender', 'Registros de campaña sin atender'), count: r.waiting, empty: 'No hay registros sin atender.',
      items: r.items.map((x) => ({ title: `${x.name} · ${x.campaign}`, detail: stamp(x.createdAt) })),
      button: has('campaigns') ? { label: 'Abrir campañas', tab: 'campaigns' } : null, // each campaign's registrations are inside its own screen
    });
  }
  if (t.vip?.requests) {
    const q = t.vip.requests;
    blocks.push({
      key: 'signups', title: plural(q.waiting, 'Solicitud de Hunter por aprobar', 'Solicitudes de Hunters por aprobar'), count: q.waiting, empty: 'No hay solicitudes de Hunters por aprobar.',
      items: q.items.map((x) => ({ title: x.name, detail: stamp(x.createdAt) })),
      button: has('vip') ? { label: q.waiting > q.items.length ? `Ver las ${q.waiting} solicitudes` : 'Abrir Hunters', tab: 'vip' } : null,
    });
  }
  if (t.appointments) {
    const a = t.appointments;
    blocks.push({
      key: 'upcoming', title: 'Próximas citas', count: a.upcomingCount, empty: 'No hay citas confirmadas por venir.',
      items: a.upcoming.map((x) => ({ title: `${KIND[x.kind] || x.kind} · ${x.name}`, detail: dayTime(x.slotStart) })),
      button: has('leads') && a.upcomingCount ? { label: 'Abrir citas', tab: 'leads' } : null,
    });
  }
  if (t.vip) {
    blocks.push({
      key: 'vip', title: 'Hunters', count: t.vip.clients, empty: 'Todavía no hay Hunters.', items: [],
      button: has('vip') ? { label: 'Abrir Hunters', tab: 'vip' } : null,
    });
  }
  return blocks;
}

/** Everything that needs an answer, added up (the "waiting" blocks), for the all-clear line. */
export const waitingTotal = (t) => (t.appointments?.waiting || 0) + (t.consultas?.waiting || 0) + (t.registrations?.waiting || 0) + (t.vip?.requests?.waiting || 0);

/** The label of the contact-consent box (Ley 81 de 2019). What gets stored is in src/lib/vip.js. */
export const CONSENT_LABEL = 'La persona aceptó que Panama Treasures la contacte.';

/** Spanish text for the fields the server refused when adding a client, to show next to each field. */
export function clientFieldErrors(fields = {}) {
  const TEXT = {
    name: 'Escriba el nombre (2 letras o más).',
    whatsapp: 'Escriba un WhatsApp válido, con código de país (de 8 a 15 números).',
    consent: 'Marque la casilla: sin ella no se puede agregar.',
    interests: 'Elija al menos un interés válido.',
    notes: 'Las notas son demasiado largas.',
  };
  const out = {};
  for (const [k, code] of Object.entries(fields)) out[k] = code === 'required' && k === 'whatsapp' ? 'Falta el WhatsApp.' : TEXT[k] || 'Revise este campo.';
  return out;
}

/**
 * The same blocks laid out as columns for a wide screen (Verite's Clientes page is the model): each column has a title, a count and its own
 * actions; a column a role has nothing for is not drawn. `actions` are keys the screen turns into buttons: 'add' (Agregar cliente) and
 * 'download' (the lists the person may download). Stacked on a phone. Texts are DRAFTS until Julio approves them.
 */
export function todoColumns(t, tabs) {
  const blocks = todoBlocks(t, tabs);
  const by = Object.fromEntries(blocks.map((b) => [b.key, b]));
  const cols = [];
  const waiting = ['appointments', 'consultas', 'registrations', 'signups'].map((k) => by[k]).filter(Boolean);
  if (waiting.length) cols.push({ key: 'waiting', title: 'Por responder', hint: 'Respóndales por WhatsApp o correo y márquelo en su pantalla.', count: waitingTotal(t), blocks: waiting, actions: [] });
  if (by.upcoming) cols.push({ key: 'upcoming', title: 'Próximas citas', hint: 'Citas confirmadas que todavía no llegan.', count: by.upcoming.count, blocks: [by.upcoming], actions: [] });
  const lists = downloadLists(tabs);
  const side = [by.vip].filter(Boolean);
  if (side.length || lists.length) {
    cols.push({
      key: 'lists', title: 'Listas', hint: 'Su lista de clientes y los archivos para Excel.', count: null, // a count here would only repeat the VIP block
      blocks: side, actions: [...(tabs.includes('vip') ? ['add'] : []), ...(lists.length ? ['download'] : [])],
    });
  }
  return cols;
}
