// Lealtad: the five screens of the 3.0 loyalty program, a wallet with gold bars (lingotes) and in-store discounts (Resumen, Compras, Clientes y puntos, Lingotes, Ajustes).
// The server decides everything that moves money or points (roles, balance, expiry, double use); these screens guide the person and show what the
// server answered. Texts are Spanish DRAFTS until Julio approves them. Customer data (name, e-mail) is drawn with textContent only.
import { api, columnsToggle, el, fold, openFolds, reopen, reveal, toast } from './dom.js';
import { box } from './charts.js';
import { formatWhen } from './format.js';
import { CLIENT_COPY, COPY_GROUPS, COPY_MAX, cleanCopy } from './client-copy-format.js';
import { askConfirm } from './confirm-dialog.js';
import { CARD_SOURCE_LABEL, CARD_STATE_LABEL, DISCOUNT_STATE_LABEL, OFFSITE_METHOD_LABEL, PAYMENT_ISSUE_LABEL, PAYMENT_KIND_LABEL, PROVIDER_LABEL, PURCHASE_STATUS_LABEL, REASON_LABEL, WISH_CONTRIB_LABEL, WISH_KIND_LABEL, WISH_OCCASION_LABEL, isGiftAmount, loyaltyFieldErrors, normDiscountCode, parseUsdToCents, usd } from './loyalty-format.js';

const BASE = '/admin/api/loyalty';
const when = (ms) => formatWhen(ms);
const day = (ms) => new Date(ms).toLocaleDateString('es-PA', { timeZone: 'America/Panama', day: 'numeric', month: 'short', year: 'numeric' }); // expiry: a date, not a time
/** replaceChildren that skips absent children (replaceChildren(null) would write the word "null"). */
const put = (node, ...kids) => node.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));
const errLine = (text) => el('p', { class: 'field-error', role: 'alert' }, text);
const pts = (n) => `${Number(n).toLocaleString('en-US')} puntos`;
const signed = (n) => `${n > 0 ? '+' : '−'}${Math.abs(n).toLocaleString('en-US')}`;

/** A refused field (400 with `fields`) gets its own line under the input; anything else is a toast. */
function showError(e, slots, inputs = {}) {
  for (const p of Object.values(slots)) p.textContent = '';
  for (const i of Object.values(inputs)) i?.removeAttribute('aria-invalid');
  if (e.data?.fields) {
    const msgs = loyaltyFieldErrors(e.data.fields);
    for (const [k, m] of Object.entries(msgs)) { if (slots[k]) { slots[k].textContent = m; reveal(slots[k]); } inputs[k]?.setAttribute('aria-invalid', 'true'); reveal(inputs[k]); }
    Object.keys(msgs).map((k) => inputs[k]).find(Boolean)?.focus();
    if (!Object.keys(msgs).some((k) => slots[k])) toast(e.message, { tone: 'error' });
  } else toast(e.message, { tone: 'error' });
}

/** Search a customer by e-mail, name or WhatsApp. `onPick(customer)` runs when one is chosen. */
function customerPicker({ onPick, label = 'Cliente' }) {
  const input = el('input', { type: 'search', placeholder: 'Correo, nombre o WhatsApp', autocomplete: 'off', maxlength: '80', 'aria-label': label });
  const hits = el('ul', { class: 'lo-hits', 'aria-label': 'Clientes encontrados' });
  const msg = el('p', { class: 'hint' }, 'Escriba al menos 2 letras. El cliente ya debe tener su cuenta en Mi Bóveda.');
  let timer = 0; let seq = 0;
  input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') ev.preventDefault(); }); // inside a form, Enter would send it half filled
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) { hits.replaceChildren(); msg.textContent = 'Escriba al menos 2 letras. El cliente ya debe tener su cuenta en Mi Bóveda.'; return; }
    timer = setTimeout(async () => {
      const mine = ++seq;
      try {
        const out = await api(`${BASE}/customers?q=${encodeURIComponent(q)}`);
        if (mine !== seq) return;
        msg.textContent = out.customers.length ? '' : 'No encontramos a nadie con eso. ¿Ya creó su cuenta en Mi Bóveda?';
        hits.replaceChildren(...out.customers.map((c) => el('li', {}, el('button', { type: 'button', class: 'lo-hit', onclick: () => { hits.replaceChildren(); msg.textContent = ''; input.value = ''; onPick(c); } },
          el('strong', {}, c.name || '(sin nombre)'), el('span', { class: 'muted small' }, ` ${c.email} · ${pts(c.balance)}`)))));
      } catch (e) { msg.textContent = e.message; }
    }, 250);
  });
  return { node: el('div', { class: 'field' }, el('span', {}, label), input, msg, hits), input };
}

// Online payments a person has to look at. Read only: there are no refund buttons (no refund policy yet).
function paymentsReviewCard() {
  const card = el('section', { class: 'card bd-wide' }, el('h2', {}, 'Pagos en línea por revisar'), el('p', { class: 'muted' }, 'Cargando…'));
  api(`${BASE}/payments-review`).then(({ payments }) => put(card, el('h2', {}, 'Pagos en línea por revisar'),
    payments.length ? el('p', { class: 'muted small' }, 'Confirme cada uno en Yappy Comercial antes de hacer algo. Esta lista es solo para ver.') : el('p', {}, 'No hay pagos por revisar.'),
    payments.length ? el('ul', { class: 'sum-list' }, ...payments.map((p) => el('li', {},
      el('span', {}, [PAYMENT_ISSUE_LABEL[p.issue] || p.issue, p.amountCents == null ? 'monto desconocido' : usd(p.amountCents), PAYMENT_KIND_LABEL[p.kind]].filter(Boolean).join(' · ')),
      el('span', { class: 'muted small' }, [p.name, p.email, p.whatsapp ? `+${p.whatsapp}` : '', `${PROVIDER_LABEL[p.provider] || p.provider}${p.ref ? ` ${p.ref}` : ''}`, when(p.at)].filter(Boolean).join(' · '))))) : null))
    .catch((e) => put(card, el('h2', {}, 'Pagos en línea por revisar'), el('p', { class: 'notice error' }, e.message)));
  return card;
}

// ───────────────────────────── Resumen ─────────────────────────────
export function renderLoyaltySummary(body, me, show) {
  const grid = el('div', { class: 'bd' }, el('p', { class: 'muted' }, 'Cargando…'));
  body.replaceChildren(grid);
  async function toggleMultiplier(next) {
    try { await api(`${BASE}/settings`, { method: 'PUT', body: { multiplier: next } }); toast(next === 2 ? 'Multiplicador x2 activado.' : 'Multiplicador x2 desactivado.'); load(); } catch (e) { toast(e.message, { tone: 'error' }); }
  }
  async function load() {
    try {
      const d = await api(`${BASE}/summary`);
      const owner = me.role === 'owner';
      const rows = (...list) => el('ul', { class: 'bd-rows' }, ...list.map(([label, value]) => el('li', {}, el('span', {}, label), el('span', { class: 'muted' }, String(value)))));
      const more = (tab, title) => el('button', { type: 'button', class: 'bd-link', 'aria-label': `Ver todo: ${title}`, onclick: () => show(tab) }, 'Ver todo →');
      const act = (label, onclick) => el('button', { type: 'button', class: 'btn', onclick }, label);
      const noValue = d.settings.pointValueCents === null
        ? el('div', { class: 'notice error bd-wide' }, 'Falta definir cuánto vale un punto. Hasta entonces no se pueden aprobar compras. ',
          owner ? el('button', { type: 'button', class: 'btn sm', onclick: () => show('loyalty-settings') }, 'Definirlo ahora') : 'Pídaselo a un propietario.')
        : null;
      put(grid, noValue,
        owner ? paymentsReviewCard() : null,
        // what waits for someone first
        box('Compras por aprobar', d.pendingPurchases ? el('span', { class: 'badge count' }, String(d.pendingPurchases)) : null,
          el('p', {}, d.pendingPurchases ? `${d.pendingPurchases} compra(s) en tienda esperan a un propietario.` : 'No hay compras esperando.'),
          act(d.pendingPurchases && owner ? 'Revisar compras' : 'Registrar una compra', () => { purchaseAsked = !(d.pendingPurchases && owner); show('loyalty-purchases'); })),
        box('Lingotes', more('loyalty-cards', 'Lingotes'),
          rows(['Vigentes', d.cards.active], ['Saldo por usar', usd(d.cards.outstandingCents)], ['Vendidos', usd(d.cards.soldCents)], ['Usados', `${usd(d.cards.usedCents)} de ${usd(d.cards.issuedCents)}`]),
          act('Validar o usar un lingote', () => show('loyalty-cards'))),
        box('Descuentos en tienda', more('loyalty-cards', 'Descuentos en tienda'),
          rows(['Canjeados por clientes', d.discounts.redeemed], ['Usados', `${d.discounts.used} · ${usd(d.discounts.usedCents)}`], ['Por usar', `${d.discounts.ready} · ${usd(d.discounts.readyCents)}`]),
          act('Validar o usar un descuento', () => show('loyalty-cards'))),
        box('Puntos', more('loyalty-points', 'Puntos'),
          rows(['En circulación', d.points.circulating.toLocaleString('en-US')], ['Clientes con cuenta', d.customers], ['Emitidos, 30 días', d.points.issued30.toLocaleString('en-US')], ['Canjeados, 30 días', d.points.redeemed30.toLocaleString('en-US')])),
        box('Multiplicador de campaña', null,
          el('p', {}, d.settings.multiplier === 2 ? 'x2 ACTIVO: las compras que se aprueben ahora suman el doble de puntos.' : 'Desactivado: cada compra suma puntos normales.'),
          owner ? act(d.settings.multiplier === 2 ? 'Desactivar x2' : 'Activar x2', () => toggleMultiplier(d.settings.multiplier === 2 ? 1 : 2))
            : el('p', { class: 'muted small' }, 'Solo un propietario lo activa.')),
        box('Últimos usos de lingotes', null,
          d.recentUses.length ? el('ul', { class: 'bd-rows' }, ...d.recentUses.map((u) => el('li', {}, el('span', {}, `${u.code} · ${usd(u.amountCents)}`), el('span', { class: 'muted small' }, `${u.appliedBy} · ${when(u.at)}`))))
            : el('p', { class: 'muted' }, 'Todavía no se ha usado ninguno.')));
    } catch (e) { grid.replaceChildren(el('p', { class: 'notice error bd-wide' }, e.message)); }
  }
  load();
}

// ───────────────────────────── Compras en tienda ─────────────────────────────
let purchaseAsked = false; // the Resumen button «Registrar una compra» was pressed: show the form already open
export function renderLoyaltyPurchases(body, me) {
  const owner = me.role === 'owner';
  let chosen = null;
  const chosenLine = el('p', { class: 'hint' }, 'Todavía no eligió a un cliente.');
  const amount = el('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', maxlength: '12', placeholder: '1250.00', 'aria-describedby': 'lp-amount-err' });
  const note = el('input', { type: 'text', maxlength: '120', autocomplete: 'off', placeholder: 'Ej.: Rolex Datejust (sin datos de pago)' });
  const errs = { customerId: errLine(''), amountUsd: errLine('') };
  errs.amountUsd.id = 'lp-amount-err';
  const picker = customerPicker({ onPick: (c) => { chosen = c; chosenLine.textContent = `Cliente: ${c.name || c.email} · ${c.email}`; } });
  const submit = el('button', { type: 'submit', class: 'btn primary' }, 'Registrar compra');
  const pending = el('div', {}); const recent = el('div', {});

  const form = el('form', { class: 'panel', novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    submit.disabled = true;
    try {
      await api(`${BASE}/purchases`, { method: 'POST', body: { customerId: chosen?.id, amountUsd: amount.value, note: note.value } });
      toast(owner ? 'Compra registrada. Falta aprobarla para sumar los puntos.' : 'Compra registrada. Un propietario la aprueba y entonces se suman los puntos.');
      amount.value = ''; note.value = ''; chosen = null; chosenLine.textContent = 'Todavía no eligió a un cliente.';
      Object.values(errs).forEach((p) => { p.textContent = ''; });
      load();
    } catch (e) { showError(e, errs, { customerId: picker.input, amountUsd: amount }); } finally { submit.disabled = false; }
  } },
  picker.node, chosenLine, errs.customerId,
  el('label', { class: 'field' }, el('span', {}, 'Monto de la compra (USD)'), amount, errs.amountUsd),
  el('label', { class: 'field' }, el('span', {}, 'Qué compró (opcional)'), note),
  el('div', { class: 'row' }, submit));

  const entry = fold('purchase', '+ Registrar una compra', 'add', el('section', { class: 'card' },
    el('p', { class: 'muted small' }, 'El cliente suma puntos cuando un propietario aprueba la compra. No escriba datos de pago.'), form));
  entry.open = purchaseAsked;
  purchaseAsked = false;

  body.replaceChildren(
    entry,
    el('section', { class: 'card' }, el('h2', {}, 'Por aprobar'), pending),
    el('section', { class: 'card' }, el('h2', {}, 'Decididas recientemente'), recent));

  function row(p) {
    const head = el('div', { class: 'reg-head' }, el('strong', {}, `${usd(p.amountCents)} · ${p.customerName || p.customerEmail}`), el('span', { class: `badge ${p.status === 'pending' ? 'warn' : p.status === 'rejected' ? 'off' : ''}` }, PURCHASE_STATUS_LABEL[p.status]));
    const meta = el('p', { class: 'muted small' }, [p.customerEmail, p.note, `cargada por ${p.submittedBy}, ${when(p.submittedAt)}`, p.decidedBy ? `${PURCHASE_STATUS_LABEL[p.status].toLowerCase()} por ${p.decidedBy}, ${when(p.decidedAt)}` : '', p.points ? `+${p.points} puntos` : '', p.rejectReason ? `motivo: ${p.rejectReason}` : ''].filter(Boolean).join(' · '));
    if (p.status !== 'pending' || !owner) return el('div', { class: 'para' }, head, meta);
    const reason = el('input', { type: 'text', maxlength: '200', placeholder: 'Motivo del rechazo', 'aria-label': 'Motivo del rechazo', hidden: true });
    const approve = el('button', { type: 'button', class: 'btn primary', onclick: async () => {
      approve.disabled = true;
      try { const out = await api(`${BASE}/purchases/approve`, { method: 'POST', body: { id: p.id } }); toast(out.points ? `Aprobada: +${out.points} puntos para ${p.customerName || p.customerEmail}.` : 'Aprobada. Esta compra no alcanza para sumar un punto.'); load(); }
      catch (e) { toast(e.message, { tone: 'error' }); approve.disabled = false; }
    } }, 'Aprobar');
    const reject = el('button', { type: 'button', class: 'btn danger', onclick: async () => {
      if (reason.hidden) { reason.hidden = false; reason.focus(); reject.textContent = 'Confirmar rechazo'; return; }
      try { await api(`${BASE}/purchases/reject`, { method: 'POST', body: { id: p.id, reason: reason.value } }); toast('Compra rechazada.'); load(); } catch (e) { toast(e.message, { tone: 'error' }); }
    } }, 'Rechazar');
    return el('div', { class: 'para' }, head, meta, reason, el('div', { class: 'row' }, approve, reject));
  }

  async function load() {
    try {
      const [a, b, c] = await Promise.all([api(`${BASE}/purchases?status=pending`), api(`${BASE}/purchases?status=approved`), api(`${BASE}/purchases?status=rejected`)]);
      pending.replaceChildren(...(a.purchases.length ? a.purchases.map(row) : [el('p', { class: 'muted' }, 'No hay compras esperando aprobación.')]));
      const done = [...b.purchases, ...c.purchases].sort((x, y) => y.decidedAt - x.decidedAt).slice(0, 15);
      recent.replaceChildren(...(done.length ? done.map(row) : [el('p', { class: 'muted' }, 'Todavía no hay compras decididas.')]));
    } catch (e) { pending.replaceChildren(el('p', { class: 'notice error' }, e.message)); }
  }
  load();
}

// ───────────────────────────── Clientes y puntos ─────────────────────────────
export function renderLoyaltyPoints(body, me) {
  const owner = me.role === 'owner';
  const detail = el('div', {});
  const picker = customerPicker({ onPick: (c) => open(c.id) });
  body.replaceChildren(
    el('section', { class: 'card' }, el('h2', {}, 'Buscar un cliente'), el('p', { class: 'muted small' }, 'Su saldo, sus movimientos y sus lingotes.'), picker.node), detail);

  async function open(id) {
    detail.replaceChildren(el('p', { class: 'muted' }, 'Cargando…'));
    try {
      const d = await api(`${BASE}/customers/${id}`);
      const c = d.customer;
      const delta = el('input', { type: 'text', inputmode: 'numeric', maxlength: '8', autocomplete: 'off', placeholder: '50 o -50', 'aria-describedby': 'lpt-delta-err' });
      const note = el('input', { type: 'text', maxlength: '200', autocomplete: 'off', placeholder: 'Ej.: cortesía por demora en la entrega', 'aria-describedby': 'lpt-note-err' });
      const errs = { delta: errLine(''), note: errLine(''), customerId: errLine('') };
      errs.delta.id = 'lpt-delta-err'; errs.note.id = 'lpt-note-err';
      const save = el('button', { type: 'submit', class: 'btn primary' }, 'Registrar ajuste');
      const adjust = owner ? el('section', { class: 'card' }, el('h2', {}, 'Ajustar puntos'),
        el('p', { class: 'muted small' }, 'Un ajuste es un movimiento nuevo en el libro, con su motivo y su nombre. Nunca se edita un saldo.'),
        el('form', { class: 'panel', novalidate: true, onsubmit: async (ev) => {
          ev.preventDefault(); save.disabled = true;
          try { await api(`${BASE}/adjust`, { method: 'POST', body: { customerId: c.id, delta: Number(delta.value.trim().replace('−', '-')), note: note.value } }); toast('Ajuste registrado.'); open(c.id); }
          catch (e) { showError(e, errs, { delta, note }); } finally { save.disabled = false; }
        } },
        el('label', { class: 'field' }, el('span', {}, 'Puntos (positivo suma, negativo resta)'), delta, errs.delta),
        el('label', { class: 'field' }, el('span', {}, 'Motivo (obligatorio)'), note, errs.note), el('div', { class: 'row' }, save))) : null;
      put(detail,
        el('section', { class: 'card' }, el('h2', {}, c.name || c.email), el('p', { class: 'muted small' }, [c.email, c.whatsapp ? `+${c.whatsapp}` : ''].filter(Boolean).join(' · ')),
          el('div', { class: 'stats' }, el('div', { class: 'stat' }, el('strong', {}, c.balance.toLocaleString('en-US')), el('span', {}, 'puntos de saldo')), el('div', { class: 'stat' }, el('strong', {}, c.earnedTotal.toLocaleString('en-US')), el('span', {}, 'ganados en total')))),
        adjust,
        el('section', { class: 'card' }, el('h2', {}, 'Movimientos'),
          ...(d.ledger.length ? d.ledger.map((l) => el('div', { class: 'para' }, el('div', { class: 'reg-head' }, el('strong', {}, `${signed(l.delta)} · ${REASON_LABEL[l.reason] || l.reason}${l.multiplier > 1 ? ` · x${l.multiplier}` : ''}`), el('span', { class: 'muted small' }, when(l.createdAt))),
            el('p', { class: 'muted small' }, [l.note, l.createdBy === 'system' ? 'automático' : l.createdBy].filter(Boolean).join(' · ')))) : [el('p', { class: 'muted' }, 'Sin movimientos.')])),
        el('section', { class: 'card' }, el('h2', {}, 'Lingotes'),
          ...(d.cards.length ? d.cards.map((k) => el('div', { class: 'para' }, el('div', { class: 'reg-head' }, el('strong', {}, `${k.code} · ${usd(k.balanceCents)} de ${usd(k.amountCents)}`), el('span', { class: `badge ${k.state === 'active' ? 'ok' : 'off'}` }, CARD_STATE_LABEL[k.state])),
            el('p', { class: 'muted small' }, [CARD_SOURCE_LABEL[k.source], k.ownerEmail && k.ownerEmail !== c.email ? `en la billetera de ${k.ownerEmail}` : '', k.expiresAt ? `vence ${day(k.expiresAt)}` : 'sin vencimiento'].filter(Boolean).join(' · ')))) : [el('p', { class: 'muted' }, 'Sin lingotes.')])),
        discountsSection(d.discounts));
    } catch (e) { detail.replaceChildren(el('p', { class: 'notice error' }, e.message)); }
  }
}

/** The in-store discounts of one customer (newest first), each with its state. */
function discountsSection(list) {
  return el('section', { class: 'card' }, el('h2', {}, 'Descuentos en tienda'),
    ...(list.length ? list.map((x) => el('div', { class: 'para' }, el('div', { class: 'reg-head' }, el('strong', {}, `${x.code} · ${usd(x.amountCents)}`), el('span', { class: `badge ${x.state === 'ready' ? 'ok' : 'off'}` }, DISCOUNT_STATE_LABEL[x.state])),
      el('p', { class: 'muted small' }, [x.title, pts(x.pointsSpent), x.state === 'used' ? `usado por ${x.usedBy} · ${when(x.usedAt)}` : x.expiresAt ? `vence ${day(x.expiresAt)}` : 'sin vencimiento'].filter(Boolean).join(' · ')))) : [el('p', { class: 'muted' }, 'Sin descuentos.')]));
}

// ───────────────────────────── Lingotes ─────────────────────────────
/** What to tell the owner after creating one (the card itself is drawn under it). */
function createdNote(d) {
  if (!d.created) return 'Ese lingote ya estaba creado: no se hizo otro.';
  if (d.email === 'sent') return 'Lingote creado. Le enviamos el correo a quien lo recibe.';
  if (d.email === 'failed') return 'Lingote creado, pero el correo no salió. Avísele usted a quien lo recibe.';
  if (d.email === 'skipped') return 'Lingote creado. El correo todavía no está configurado: avísele usted a quien lo recibe.';
  return 'Lingote creado. No se envió correo: avísele usted a quien lo recibe.';
}

/** Owner: a lingote charged outside the site (Yappy, cash, transfer). Shut until asked. `onDone(answer)` draws the card the server answered. */
function offsiteSection(onDone) {
  const NOBODY = 'Todavía no eligió al comprador.';
  const newId = () => globalThis.crypto.randomUUID(); // one per form: a double tap or a retry cannot create a second lingote
  let requestId = newId(); let chosen = null; let limits = null;

  const input = (attrs) => el('input', { type: 'text', autocomplete: 'off', ...attrs });
  const amount = input({ inputmode: 'numeric', maxlength: '9', placeholder: '250' });
  const name = input({ maxlength: '60' });
  const email = input({ type: 'email', maxlength: '254', autocapitalize: 'none', spellcheck: 'false' });
  const wa = input({ type: 'tel', inputmode: 'tel', maxlength: '24', placeholder: '+507 6000-0000' });
  const message = input({ maxlength: '200' });
  const method = el('select', {}, el('option', { value: '' }, 'Elija…'), ...Object.entries(OFFSITE_METHOD_LABEL).map(([value, text]) => el('option', { value }, text)));
  const reference = input({ maxlength: '60' });
  const mail = el('input', { type: 'checkbox' });
  const errs = Object.fromEntries(['customerId', 'amountUsd', 'recipientName', 'recipientEmail', 'recipientWhatsapp', 'method', 'reference'].map((k) => [k, errLine('')]));
  const inputs = { amountUsd: amount, recipientName: name, recipientEmail: email, recipientWhatsapp: wa, method, reference };

  const chosenLine = el('p', { class: 'hint' }, NOBODY);
  const same = el('button', { type: 'button', class: 'btn sm', hidden: true, onclick: () => { name.value = chosen.name; email.value = chosen.email; wa.value = chosen.whatsapp ? `+${chosen.whatsapp}` : ''; } }, 'Es para el mismo comprador');
  const picker = customerPicker({ label: 'Comprador', onPick: (c) => { chosen = c; same.hidden = false; errs.customerId.textContent = ''; chosenLine.textContent = `Comprador: ${c.name || c.email} · ${c.email}`; } });
  const quick = el('div', { class: 'row' });
  const range = el('p', { class: 'hint' });
  const rangeText = (l) => `En dólares enteros, entre ${usd(l.minCents)} y ${usd(l.maxCents)}.`;
  const submit = el('button', { type: 'submit', class: 'btn primary' }, 'Revisar y crear');

  function reset() {
    for (const i of [amount, name, email, wa, message, method, reference]) i.value = '';
    for (const i of Object.values(inputs)) i.removeAttribute('aria-invalid');
    for (const p of Object.values(errs)) p.textContent = '';
    mail.checked = false; chosen = null; same.hidden = true; chosenLine.textContent = NOBODY; requestId = newId();
  }

  async function create() {
    const cents = parseUsdToCents(amount.value);
    const missing = {};
    if (!chosen) missing.customerId = 1;
    if (!cents) missing.amountUsd = 1;
    if (!name.value.trim()) missing.recipientName = 1;
    if (!email.value.trim()) missing.recipientEmail = 1;
    if (!method.value) missing.method = 1;
    if (method.value && method.value !== 'cash' && !reference.value.trim()) missing.reference = 1;
    const refused = cents && limits && !isGiftAmount(cents, limits);
    for (const p of Object.values(errs)) p.textContent = '';
    for (const i of Object.values(inputs)) i.removeAttribute('aria-invalid');
    if (refused) missing.amountUsd = 1;
    if (Object.keys(missing).length) { // only with something to mark: an empty list would raise an empty notice
      showError({ data: { fields: missing } }, errs, inputs);
      if (refused) errs.amountUsd.textContent = rangeText(limits);
      if (missing.customerId) picker.input.focus();
      return;
    }
    const ok = await askConfirm({
      title: 'Crear lingote',
      message: [`Lingote de ${usd(cents)}.`, `Comprador: ${chosen.name || chosen.email} (${chosen.email}).`, `Lo recibe: ${name.value.trim()} (${email.value.trim().toLowerCase()}).`,
        `Pagó por: ${OFFSITE_METHOD_LABEL[method.value]}${reference.value.trim() ? ` · ${reference.value.trim()}` : ''}.`, mail.checked ? 'Se le envía un correo a quien lo recibe.' : 'No se envía correo.',
        'Confírmelo solo si ya recibió el dinero: es saldo real. Si hay un error, el lingote solo se puede anular.'],
      confirmLabel: 'Sí, crear lingote',
    });
    if (!ok) return;
    try {
      const d = await api(`${BASE}/cards/offsite`, { method: 'POST', body: { requestId, customerId: chosen.id, amountUsd: amount.value, recipientName: name.value, recipientEmail: email.value, recipientWhatsapp: wa.value, message: message.value, method: method.value, reference: reference.value, sendEmail: mail.checked } });
      reset(); node.open = false; onDone(d);
    } catch (e) {
      if (e.code === 'gift_request_used') { const code = e.data.code; reset(); node.open = false; toast(e.message, { tone: 'error' }); onDone({ code }); return; }
      showError(e, errs, inputs);
      if (e.code === 'gift_amount') { errs.amountUsd.textContent = rangeText(e.data); toast(e.message, { tone: 'error' }); }
    }
  }

  const field = (label, control, ...after) => el('label', { class: 'field' }, el('span', {}, label), control, ...after);
  const node = fold('offsite', 'Crear un lingote ya cobrado', 'add',
    el('p', { class: 'muted small' }, 'Para cuando ya le pagaron por Yappy, en efectivo o por transferencia. No anote datos de tarjeta.'),
    el('form', { class: 'panel', novalidate: true, onsubmit: async (ev) => { ev.preventDefault(); if (submit.disabled) return; submit.disabled = true; try { await create(); } finally { submit.disabled = false; } } },
      picker.node, chosenLine, errs.customerId,
      field('Monto (USD)', amount, errs.amountUsd), quick, range,
      el('div', { class: 'row' }, same),
      field('Nombre de quien lo recibe', name, errs.recipientName),
      field('Correo de quien lo recibe', email, errs.recipientEmail, el('span', { class: 'hint' }, 'Con este correo verá el lingote en su Bóveda.')),
      field('WhatsApp de quien lo recibe (opcional)', wa, errs.recipientWhatsapp),
      field('Mensaje (opcional)', message),
      field('Cómo pagó', method, errs.method),
      field('Referencia (número de transacción o recibo)', reference, errs.reference),
      el('label', { class: 'check' }, mail, el('span', {}, 'Enviar correo a quien lo recibe')),
      el('div', { class: 'row' }, submit)));

  node.addEventListener('toggle', async () => {
    if (!node.open || limits) return;
    try {
      limits = (await api(`${BASE}/settings`)).settings.gift;
      quick.replaceChildren(...limits.quickCents.map((c) => el('button', { type: 'button', class: 'btn sm', onclick: () => { amount.value = String(c / 100); errs.amountUsd.textContent = ''; } }, usd(c))));
      range.textContent = rangeText(limits);
    } catch (e) { range.textContent = e.message; } // the server checks the amount anyway
  });
  return el('section', { class: 'card' }, node);
}

export function renderLoyaltyCards(body, me, initialCode = '') {
  const owner = me.role === 'owner';
  const code = el('input', { type: 'text', maxlength: '20', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'PT-XXXX-XXXX o DS-XXXX', 'aria-label': 'Código del lingote o del descuento' });
  const codeErr = errLine(''); const result = el('div', {}); const recent = el('div', {});
  const find = el('button', { type: 'submit', class: 'btn primary' }, 'Buscar');
  body.replaceChildren(
    el('section', { class: 'card' }, el('h2', {}, 'Validar un lingote o un descuento'),
      el('p', { class: 'muted small' }, 'Escanee el QR con el lector (escribe el código solo) o escriba el código que le muestra el cliente: PT-… es un lingote y DS-… es un descuento en tienda.'),
      el('form', { class: 'panel', novalidate: true, onsubmit: (ev) => { ev.preventDefault(); lookup(code.value); } },
        el('label', { class: 'field' }, el('span', {}, 'Código'), code, codeErr), el('div', { class: 'row' }, find))),
    ...(owner ? [offsiteSection(async (d) => {
      codeErr.textContent = ''; code.value = '';
      if (!d.card) await lookup(d.code); // the form was already used: show the card it made
      else { show(d); result.prepend(el('p', { class: 'notice', role: 'status' }, createdNote(d))); }
      result.scrollIntoView?.({ block: 'start' }); loadRecent();
    })] : []),
    result, recent);
  code.focus();

  async function lookup(raw) {
    codeErr.textContent = ''; result.replaceChildren();
    try {
      if (/^\s*ds/i.test(raw)) showDiscount(await api(`${BASE}/discounts?code=${encodeURIComponent(raw)}`));
      else show(await api(`${BASE}/cards?code=${encodeURIComponent(raw)}`));
    }
    catch (e) { if (e.data?.fields?.code) codeErr.textContent = loyaltyFieldErrors(e.data.fields).code; else codeErr.textContent = e.message; }
  }

  function show(d) {
    const k = d.card;
    const amount = el('input', { type: 'text', inputmode: 'decimal', maxlength: '12', autocomplete: 'off', placeholder: '0.00', 'aria-label': 'Monto a usar (USD)', 'aria-describedby': 'lc-amount-err' });
    const note = el('input', { type: 'text', maxlength: '200', autocomplete: 'off', placeholder: 'Ej.: Reloj Seiko, factura 123 (opcional)', 'aria-label': 'Nota (opcional)' });
    const err = errLine(''); err.id = 'lc-amount-err';
    const use = async (all) => {
      if (!all && !parseUsdToCents(amount.value)) { err.textContent = loyaltyFieldErrors({ amountUsd: 1 }).amountUsd; amount.focus(); return; }
      const label = all ? `todo el saldo (${usd(k.balanceCents)})` : usd(parseUsdToCents(amount.value));
      if (!globalThis.confirm(`¿Registrar el uso de ${label} del lingote ${k.code}? Queda a su nombre y no se puede deshacer.`)) return;
      try { const out = await api(`${BASE}/cards/use`, { method: 'POST', body: { code: k.code, all, amountUsd: all ? undefined : amount.value, note: note.value } }); toast(`Uso registrado. Saldo restante: ${usd(out.card.balanceCents)}.`); show(out); loadRecent(); }
      catch (e) { err.textContent = e.message; if (e.data?.balanceCents !== undefined) lookup(k.code); }
    };
    const usable = k.state === 'active';
    result.replaceChildren(el('section', { class: 'card' },
      el('div', { class: 'reg-head' }, el('h2', {}, `${k.code}`), el('span', { class: `badge ${usable ? 'ok' : 'off'}` }, CARD_STATE_LABEL[k.state])),
      el('div', { class: 'stats' }, el('div', { class: 'stat' }, el('strong', {}, usd(k.balanceCents)), el('span', {}, 'saldo disponible')), el('div', { class: 'stat' }, el('strong', {}, usd(k.amountCents)), el('span', {}, 'valor original'))),
      el('p', { class: 'muted small' }, [CARD_SOURCE_LABEL[k.source], k.recipientName ? `para ${k.recipientName}` : '', k.buyerName ? `de ${k.buyerName}` : '', k.claimed ? `en la billetera de ${k.ownerEmail || k.ownerName}` : 'aún sin reclamar', k.expiresAt ? `vence ${day(k.expiresAt)}` : 'sin vencimiento'].filter(Boolean).join(' · ')),
      k.message ? el('p', { class: 'small' }, `«${k.message}»`) : null,
      d.offsite?.notifyUrl ? el('div', { class: 'row' }, el('a', { class: 'btn primary', href: d.offsite.notifyUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Avisar por WhatsApp')) : null,
      d.offsite ? el('p', { class: 'muted small' }, [`Cobrado fuera del sitio: ${OFFSITE_METHOD_LABEL[d.offsite.method]}`, d.offsite.reference, `creado por ${d.offsite.createdBy}`, when(d.offsite.createdAt),
        d.offsite.pointsPending === null ? 'puntos sin calcular (falta el valor del punto)' : d.offsite.pointsPending === 1 ? '1 punto guardado para la fase 2' : `${pts(d.offsite.pointsPending)} guardados para la fase 2`].filter(Boolean).join(' · ')) : null,
      usable ? el('div', { class: 'panel' }, ...(d.partialUse === false ? [el('p', { class: 'muted small' }, 'El uso parcial está apagado: este lingote se usa completo, por todo su saldo.'), err] : [el('label', { class: 'field' }, el('span', {}, 'Monto a usar (USD)'), amount, err)]), el('label', { class: 'field' }, el('span', {}, 'Nota (opcional)'), note),
        el('div', { class: 'row' }, ...(d.partialUse === false ? [] : [el('button', { type: 'button', class: 'btn primary', onclick: () => use(false) }, 'Usar este monto')]), el('button', { type: 'button', class: d.partialUse === false ? 'btn primary' : 'btn', onclick: () => use(true) }, 'Usar todo el saldo')))
        : el('p', { class: 'notice error' }, k.state === 'expired' ? 'Este lingote ya venció.' : k.state === 'used' ? 'Este lingote ya se usó por completo.' : 'Este lingote está anulado.'),
      owner && k.state !== 'void' ? el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn danger', onclick: async () => {
        const reason = globalThis.prompt('Motivo de la anulación (obligatorio):', '');
        if (!reason) return;
        try { show(await api(`${BASE}/cards/void`, { method: 'POST', body: { code: k.code, reason } })); toast('Lingote anulado.'); } catch (e) { toast(e.message, { tone: 'error' }); }
      } }, 'Anular lingote')) : null),
    el('section', { class: 'card' }, el('h2', {}, 'Usos de este lingote'),
      ...(d.uses.length ? d.uses.map((u) => el('div', { class: 'para' }, el('div', { class: 'reg-head' }, el('strong', {}, usd(u.amountCents)), el('span', { class: 'muted small' }, when(u.at))), el('p', { class: 'muted small' }, [`aplicado por ${u.appliedBy}`, u.note].filter(Boolean).join(' · ')))) : [el('p', { class: 'muted' }, 'Todavía no se ha usado.')])));
  }

  function showDiscount(d) {
    const x = d.discount;
    const apply = async () => {
      if (!globalThis.confirm(`¿Aplicar el descuento ${x.code} de ${usd(x.amountCents)}? Se descuenta en esta venta, queda a su nombre y no se puede deshacer.`)) return;
      try { const out = await api(`${BASE}/discounts/use`, { method: 'POST', body: { code: x.code } }); toast(`Descuento aplicado: ${usd(out.discount.amountCents)}.`); showDiscount(out); loadRecent(); }
      catch (e) { toast(e.message, { tone: 'error' }); lookup(x.code); }
    };
    result.replaceChildren(el('section', { class: 'card' },
      el('div', { class: 'reg-head' }, el('h2', {}, x.code), el('span', { class: `badge ${x.state === 'ready' ? 'ok' : 'off'}` }, DISCOUNT_STATE_LABEL[x.state])),
      el('div', { class: 'stats' }, el('div', { class: 'stat' }, el('strong', {}, usd(x.amountCents)), el('span', {}, 'de descuento')), el('div', { class: 'stat' }, el('strong', {}, pts(x.pointsSpent)), el('span', {}, 'puntos canjeados'))),
      el('p', { class: 'muted small' }, [x.title, x.customerName ? `de ${x.customerName}` : x.customerEmail, `canjeado ${when(x.createdAt)}`, x.expiresAt ? `vence ${day(x.expiresAt)}` : 'sin vencimiento'].filter(Boolean).join(' · ')),
      x.state === 'ready' ? el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: apply }, 'Aplicar este descuento'))
        : el('p', { class: 'notice error' }, x.state === 'used' ? `Este descuento ya se usó (${x.usedBy}, ${when(x.usedAt)}).` : 'Este descuento ya venció.')));
  }

  async function loadRecent() {
    try {
      const [d, dd] = await Promise.all([api(`${BASE}/cards`), api(`${BASE}/discounts`)]);
      recent.replaceChildren(el('section', { class: 'card' }, el('h2', {}, 'Lingotes recientes'),
        ...(d.cards.length ? d.cards.map((k) => el('div', { class: 'para' }, el('div', { class: 'reg-head' }, el('button', { type: 'button', class: 'btn sm', onclick: () => { code.value = k.code; lookup(k.code); window.scrollTo?.(0, 0); } }, k.code), el('span', { class: `badge ${k.state === 'active' ? 'ok' : 'off'}` }, CARD_STATE_LABEL[k.state])),
          el('p', { class: 'muted small' }, [`${usd(k.balanceCents)} de ${usd(k.amountCents)}`, k.recipientName ? `para ${k.recipientName}` : CARD_SOURCE_LABEL[k.source], when(k.createdAt)].join(' · ')))) : [el('p', { class: 'muted' }, 'Todavía no hay lingotes.')]),
        d.recentUses.length ? el('h3', {}, 'Últimos usos') : null,
        ...d.recentUses.map((u) => el('p', { class: 'muted small' }, `${u.code} · ${usd(u.amountCents)} · ${u.appliedBy} · ${when(u.at)}`))),
        el('section', { class: 'card' }, el('h2', {}, 'Descuentos recientes'),
          ...(dd.discounts.length ? dd.discounts.slice(0, 20).map((x) => el('div', { class: 'para' }, el('div', { class: 'reg-head' }, el('button', { type: 'button', class: 'btn sm', onclick: () => { code.value = x.code; lookup(x.code); window.scrollTo?.(0, 0); } }, x.code), el('span', { class: `badge ${x.state === 'ready' ? 'ok' : 'off'}` }, DISCOUNT_STATE_LABEL[x.state])),
            el('p', { class: 'muted small' }, [usd(x.amountCents), x.customerName, when(x.createdAt)].filter(Boolean).join(' · ')))) : [el('p', { class: 'muted' }, 'Todavía no hay descuentos canjeados.')])));
    } catch (e) { recent.replaceChildren(el('p', { class: 'notice error' }, e.message)); }
  }
  loadRecent();
  if (initialCode) { code.value = initialCode; lookup(initialCode); }   // arrived from a scanned QR
}

// ───────────────────────────── Ajustes (owner) ─────────────────────────────
/** The level rows the owner typed ({ name, min, benefits as text, one per line }) → the levels the server wants. Rows left completely empty are ignored. */
export function levelsFromRows(rows) {
  return rows.map((r) => ({
    name: String(r.name ?? '').trim(),
    min: String(r.min ?? '').trim() === '' ? NaN : Number(r.min),
    benefits: String(r.benefits ?? '').split('\n').map((b) => b.trim()).filter(Boolean),
  })).filter((l) => l.name || !Number.isNaN(l.min) || l.benefits.length);
}

/** The editor of the levels: one block per level (name, points it starts at, its benefits), add and remove. */
function levelsEditor(levels) {
  const list = el('div', {});
  const rows = [];
  const add = (l = { name: '', min: '', benefits: [] }) => {
    const name = el('input', { type: 'text', maxlength: '40', autocomplete: 'off', value: l.name, placeholder: 'Ej.: Oro', 'aria-label': 'Nombre del nivel' });
    const min = el('input', { type: 'number', min: '0', value: l.min === '' ? '' : String(l.min), placeholder: '0', 'aria-label': 'Puntos ganados desde los que empieza' });
    const ben = el('textarea', { rows: '3', maxlength: '1000', placeholder: 'Uno por línea. Ej.: Acceso anticipado a lanzamientos', 'aria-label': 'Beneficios de este nivel' }, l.benefits.join('\n'));
    const node = el('div', { class: 'para' },
      el('div', { class: 'row' }, el('label', { class: 'field' }, el('span', {}, 'Nombre del nivel'), name), el('label', { class: 'field' }, el('span', {}, 'Desde (puntos ganados)'), min)),
      el('label', { class: 'field' }, el('span', {}, 'Beneficios (uno por línea)'), ben),
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn sm danger', onclick: () => { rows.splice(rows.indexOf(entry), 1); node.remove(); } }, 'Quitar nivel')));
    const entry = { name, min, ben };
    rows.push(entry); list.append(node);
  };
  levels.forEach(add);
  const addBtn = el('button', { type: 'button', class: 'btn', onclick: () => add() }, 'Agregar un nivel');
  return { node: el('div', { class: 'field' }, list, el('div', { class: 'row' }, addBtn)), value: () => levelsFromRows(rows.map((r) => ({ name: r.name.value, min: r.min.value, benefits: r.ben.value }))) };
}

export function renderLoyaltySettings(body) {
  const box = el('div', {}, el('p', { class: 'muted' }, 'Cargando…'));
  body.replaceChildren(box);
  async function load() {
    try {
      const d = await api(`${BASE}/settings`);
      const s = d.settings;
      const pv = el('input', { type: 'text', inputmode: 'decimal', maxlength: '10', autocomplete: 'off', placeholder: 'Ej.: 1 (un punto vale $1)', value: s.pointValueCents ? String(s.pointValueCents / 100) : '' });
      const pct = el('input', { type: 'number', min: '1', max: '100', value: String(s.earnPercent) });
      const mult = el('select', {}, el('option', { value: '1', selected: s.multiplier === 1 }, 'x1 (normal)'), el('option', { value: '2', selected: s.multiplier === 2 }, 'x2 (campaña activa)'));
      const exp = el('input', { type: 'number', min: '1', max: '3650', placeholder: 'Vacío = no vencen', value: s.giftExpiryDays ? String(s.giftExpiryDays) : '' });
      const dexp = el('input', { type: 'number', min: '1', max: '3650', placeholder: 'Vacío = no vencen', value: s.discountExpiryDays ? String(s.discountExpiryDays) : '' });
      const vipn = el('input', { type: 'number', min: '1', max: '20', inputmode: 'numeric', placeholder: 'Ej.: 2', value: String(s.vipAfterPurchases ?? 2), 'aria-label': 'Compras para entrar a la lista de Hunters' });
      const part = el('input', { type: 'checkbox', checked: s.giftPartialUse !== false });
      const g = s.gift || { minCents: 2_500, maxCents: 200_000, quickCents: [10_000, 25_000, 50_000, 100_000] };
      const gmin = el('input', { type: 'number', min: '1', max: '50000', inputmode: 'numeric', placeholder: 'Ej.: 25', value: String(g.minCents / 100), 'aria-label': 'Monto mínimo de un lingote a medida (USD)' });
      const gmax = el('input', { type: 'number', min: '1', max: '50000', inputmode: 'numeric', placeholder: 'Ej.: 2000', value: String(g.maxCents / 100), 'aria-label': 'Monto máximo de un lingote a medida (USD)' });
      const gquick = el('input', { type: 'text', inputmode: 'numeric', maxlength: '60', autocomplete: 'off', placeholder: 'Ej.: 100, 250, 500, 1000', value: g.quickCents.map((c) => c / 100).join(', '), 'aria-label': 'Montos rápidos (USD), separados por comas' });
      const w = s.wish || { goalMinCents: 10_000, goalMaxCents: 1_000_000, maxOpen: 5, quickCapCents: 50_000 };
      const wmin = el('input', { type: 'number', min: '1', max: '50000', inputmode: 'numeric', placeholder: 'Ej.: 100', value: String(w.goalMinCents / 100), 'aria-label': 'Meta mínima de una lista de deseos (USD)' });
      const wmax = el('input', { type: 'number', min: '1', max: '50000', inputmode: 'numeric', placeholder: 'Ej.: 10000', value: String(w.goalMaxCents / 100), 'aria-label': 'Meta máxima de una lista de deseos (USD)' });
      const wopen = el('input', { type: 'number', min: '1', max: '50', inputmode: 'numeric', placeholder: 'Ej.: 5', value: String(w.maxOpen), 'aria-label': 'Listas abiertas a la vez por cliente' });
      const wcap = el('input', { type: 'number', min: '1', max: '50000', inputmode: 'numeric', placeholder: 'Ej.: 500', value: String(w.quickCapCents / 100), 'aria-label': 'Tope de los botones rápidos de un aporte (USD)' });
      const lv = levelsEditor(s.levels);
      const errs = Object.fromEntries(['pointValueUsd', 'earnPercent', 'multiplier', 'giftExpiryDays', 'discountExpiryDays', 'vipAfterPurchases', 'giftPartialUse', 'giftCustomMinUsd', 'giftCustomMaxUsd', 'giftQuickAmountsUsd', 'wishGoalMinUsd', 'wishGoalMaxUsd', 'wishMaxOpen', 'wishQuickCapUsd', 'levels'].map((k) => [k, errLine('')]));
      const save = el('button', { type: 'submit', class: 'btn primary' }, 'Guardar ajustes');
      const form = el('form', { class: 'panel', novalidate: true, onsubmit: async (ev) => {
        ev.preventDefault(); save.disabled = true;
        try {
          await api(`${BASE}/settings`, { method: 'PUT', body: { wishGoalMinUsd: wmin.value.trim(), wishGoalMaxUsd: wmax.value.trim(), wishMaxOpen: wopen.value.trim(), wishQuickCapUsd: wcap.value.trim(), pointValueUsd: pv.value.trim(), earnPercent: Number(pct.value), multiplier: Number(mult.value), giftExpiryDays: exp.value.trim(), discountExpiryDays: dexp.value.trim(), vipAfterPurchases: vipn.value.trim(), giftPartialUse: part.checked, giftCustomMinUsd: gmin.value.trim(), giftCustomMaxUsd: gmax.value.trim(), giftQuickAmountsUsd: gquick.value.split(',').map((x) => x.trim()).filter((x) => x !== ''), levels: lv.value() } });
          toast('Ajustes guardados.'); load();
        } catch (e) { showError(e, errs, { pointValueUsd: pv, earnPercent: pct, multiplier: mult, giftExpiryDays: exp, discountExpiryDays: dexp, vipAfterPurchases: vipn, giftPartialUse: part, giftCustomMinUsd: gmin, giftCustomMaxUsd: gmax, giftQuickAmountsUsd: gquick, wishGoalMinUsd: wmin, wishGoalMaxUsd: wmax, wishMaxOpen: wopen, wishQuickCapUsd: wcap }); } finally { save.disabled = false; }
      } },
      fold('points', 'Puntos', 'sect',
        el('label', { class: 'field' }, el('span', {}, 'Cuánto vale un punto (USD)'), pv, el('p', { class: 'hint' }, 'Con esto se calculan los puntos de cada compra. Sin este dato no se pueden aprobar compras.'), errs.pointValueUsd),
        el('label', { class: 'field' }, el('span', {}, 'Porcentaje de cada compra que vuelve en puntos'), pct, errs.earnPercent),
        el('label', { class: 'field' }, el('span', {}, 'Multiplicador de campaña'), mult, errs.multiplier)),
      fold('cards', 'Lingotes', 'sect',
        el('label', { class: 'field' }, el('span', {}, 'Días que dura un lingote nuevo'), exp, el('p', { class: 'hint' }, 'Solo afecta a los lingotes que se creen después de guardar.'), errs.giftExpiryDays),
        el('label', { class: 'check' }, part, el('span', {}, 'Permitir usar solo una parte del saldo de un lingote')), el('p', { class: 'hint' }, 'Encendido: en el mostrador se puede usar un monto o todo el saldo. Apagado: cada lingote se usa completo, por todo su saldo.'), errs.giftPartialUse,
        el('div', { class: 'row' },
          el('label', { class: 'field' }, el('span', {}, 'Lingote a medida: mínimo (USD)'), gmin, errs.giftCustomMinUsd),
          el('label', { class: 'field' }, el('span', {}, 'Lingote a medida: máximo (USD)'), gmax, errs.giftCustomMaxUsd)),
        el('label', { class: 'field' }, el('span', {}, 'Montos rápidos de un lingote (USD)'), gquick, el('p', { class: 'hint' }, 'De 1 a 6 montos en dólares enteros, separados por comas, dentro del mínimo y el máximo. Son los botones que ve el cliente al regalar un lingote y al aportar a una lista (en las listas solo salen los que no pasan del tope de abajo). Si vacía los tres campos, vuelven los montos de antes: $25 a $2,000 y $100, $250, $500, $1,000. Cambiarlos no afecta a los lingotes ya creados.'), errs.giftQuickAmountsUsd)),
      fold('wish', 'Listas de deseos', 'sect',
        el('div', { class: 'row' },
          el('label', { class: 'field' }, el('span', {}, 'Lista de deseos: meta mínima (USD)'), wmin, errs.wishGoalMinUsd),
          el('label', { class: 'field' }, el('span', {}, 'Lista de deseos: meta máxima (USD)'), wmax, errs.wishGoalMaxUsd)),
        el('div', { class: 'row' },
          el('label', { class: 'field' }, el('span', {}, 'Listas abiertas a la vez por cliente'), wopen, errs.wishMaxOpen),
          el('label', { class: 'field' }, el('span', {}, 'Tope de los botones rápidos de un aporte (USD)'), wcap, errs.wishQuickCapUsd)),
        el('p', { class: 'hint' }, 'Límites de las listas de deseos: el rango de la meta que el cliente puede escribir, cuántas listas puede tener abiertas a la vez y hasta qué monto salen los botones rápidos al aportar (son los montos rápidos de arriba que no pasan de este tope). Los cuatro campos van juntos; si los vacía todos, vuelven los de antes: meta de $100 a $10,000, 5 listas y tope de $500. Cambiarlos no afecta a las listas ya creadas ni a los aportes ya pagados.')),
      fold('extra', 'Descuentos y lista de Hunters', 'sect',
        el('label', { class: 'field' }, el('span', {}, 'Días que dura un descuento nuevo'), dexp, el('p', { class: 'hint' }, 'Solo afecta a los descuentos que se canjeen después de guardar. Vacío = no vencen.'), errs.discountExpiryDays),
        el('label', { class: 'field' }, el('span', {}, 'Compras para entrar a la lista de Hunters'), vipn, el('p', { class: 'hint' }, 'Quien compra esta cantidad de piezas pasa solo a la lista de Hunters (Clientes → Hunters), con la nota «permiso por confirmar». Empieza en 2.'), errs.vipAfterPurchases)),
      fold('levels', 'Niveles del club', 'sect',
        lv.node, el('p', { class: 'hint' }, 'Los niveles se miden con los puntos ganados en total. Si no hay ninguno, los clientes no ven nivel.'), errs.levels),
      el('div', { class: 'row' }, save));

      const open = openFolds(box);
      box.replaceChildren(el('section', { class: 'card' }, el('h2', {}, 'Reglas del programa'), form), discountsCard(d.rewards, load));
      reopen(box, s.pointValueCents ? open : [...open, 'points']); // without the value of a point nothing can be approved: show it
    } catch (e) { box.replaceChildren(el('p', { class: 'notice error' }, e.message)); }
  }
  load();
}

/** «Descuentos canjeables»: what a customer can get for their points. Each one is a name, its cost in points and the dollars it takes off in store. */
function discountsCard(rewards, reload) {
  const rowFor = (r) => {
    const title = el('input', { type: 'text', maxlength: '80', value: r.title, 'aria-label': 'Nombre' });
    const cost = el('input', { type: 'number', min: '1', value: String(r.pointsCost), 'aria-label': 'Puntos que cuesta' });
    const amt = el('input', { type: 'text', inputmode: 'decimal', maxlength: '10', value: String(r.amountCents / 100), 'aria-label': 'Descuento en tienda (USD)' });
    const active = el('input', { type: 'checkbox', checked: r.active, 'aria-label': 'Activo' });
    const err = errLine('');
    return fold(`reward-${r.id}`, `${r.title} · ${pts(r.pointsCost)} · ${usd(r.amountCents)}${r.active ? '' : ' · apagado'}`, 'sect', el('label', { class: 'field' }, el('span', {}, 'Nombre'), title), el('div', { class: 'row' }, el('label', { class: 'field' }, el('span', {}, 'Puntos'), cost), el('label', { class: 'field' }, el('span', {}, 'Descuento (USD)'), amt)),
      el('label', { class: 'check' }, active, el('span', {}, 'Activo (los clientes pueden canjearlo)')), err,
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn', onclick: async () => {
        try { await api(`${BASE}/rewards/${r.id}`, { method: 'PATCH', body: { title: title.value, pointsCost: Number(cost.value), amountUsd: amt.value, active: active.checked } }); toast('Descuento guardado.'); reload(); }
        catch (e) { err.textContent = e.data?.fields ? Object.values(loyaltyFieldErrors(e.data.fields)).join(' ') : e.message; }
      } }, 'Guardar')));
  };
  const nTitle = el('input', { type: 'text', maxlength: '80', placeholder: 'Ej.: $25 de descuento en tienda', 'aria-label': 'Nombre del nuevo descuento' });
  const nCost = el('input', { type: 'number', min: '1', placeholder: 'Puntos', 'aria-label': 'Puntos que cuesta' });
  const nAmt = el('input', { type: 'text', inputmode: 'decimal', maxlength: '10', placeholder: 'USD', 'aria-label': 'Descuento en tienda (USD)' });
  const nErr = errLine('');
  return el('section', { class: 'card' }, el('h2', {}, 'Descuentos canjeables'),
    el('p', { class: 'muted small' }, 'Cada canje descuenta puntos y le da al cliente un código DS-XXXX para usar en la tienda por los dólares que indique aquí.'),
    ...(rewards.length ? rewards.map(rowFor) : [el('p', { class: 'muted' }, 'Todavía no hay descuentos: los clientes ven «Muy pronto».')]),
    fold('new-reward', '+ Agregar un descuento', 'add', el('div', { class: 'panel' }, el('label', { class: 'field' }, el('span', {}, 'Nombre'), nTitle), el('div', { class: 'row' }, el('label', { class: 'field' }, el('span', {}, 'Puntos'), nCost), el('label', { class: 'field' }, el('span', {}, 'Descuento (USD)'), nAmt)), nErr,
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: async () => {
        try { await api(`${BASE}/rewards`, { method: 'POST', body: { title: nTitle.value, pointsCost: Number(nCost.value), amountUsd: nAmt.value } }); toast('Descuento agregado.'); reload(); }
        catch (e) { nErr.textContent = e.data?.fields ? Object.values(loyaltyFieldErrors(e.data.fields)).join(' ') : e.message; }
      } }, 'Agregar')))));
}

// ── Textos: what the customers read on the lingote-gift and wishlist screens (and the shop's WhatsApp). An empty field = the draft customers see today. ──
/** Why a text cannot be saved, in plain words; '' when it can. */
function copyProblem(def, raw) {
  const v = raw.trim();
  if (!v) return '';
  if (cleanCopy(def.id, v) !== null) return '';
  if (def.kind === 'phone') return 'Escriba solo números, con el código de país (de 8 a 15 dígitos).';
  if (v.length > COPY_MAX) return `Máximo ${COPY_MAX} letras.`;
  const missing = def.required.find((r) => !v.includes(`{${r}}`));
  if (missing) return `Debe incluir {${missing}}.`;
  return def.vars.length ? `Solo puede llevar entre llaves: ${def.vars.map((x) => `{${x}}`).join(', ')}.` : 'Este texto no lleva llaves {}.';
}

export function renderLoyaltyTexts(body) {
  const box = el('div', {}, el('p', { class: 'muted' }, 'Cargando…'));
  body.replaceChildren(box);
  async function load() {
    try {
      const d = await api(`${BASE}/settings`);
      const saved = d.settings.copy || {};
      const rows = CLIENT_COPY.map((def) => {
        const input = def.kind === 'phone'
          ? el('input', { type: 'text', inputmode: 'numeric', maxlength: '20', autocomplete: 'off', placeholder: def.def, value: saved[def.id] ?? '', 'aria-label': def.label })
          : el('textarea', { rows: '2', maxlength: String(COPY_MAX * 2), placeholder: def.def, 'aria-label': def.label }, saved[def.id] ?? '');
        const slot = errLine('');
        const vars = def.vars.length ? el('p', { class: 'hint' }, `Puede llevar: ${def.vars.map((x) => `{${x}}`).join(', ')}.`) : null;
        const node = el('label', { class: 'field' }, el('span', {}, def.label), input, el('p', { class: 'hint' }, def.hint), vars, el('p', { class: 'hint' }, `Si lo deja vacío se usa: ${def.def}`), slot);
        return { def, input, slot, node, initial: saved[def.id] ?? '' };
      });
      const save = el('button', { type: 'submit', class: 'btn primary' }, 'Guardar textos');
      const form = el('form', { class: 'panel', novalidate: true, onsubmit: async (ev) => {
        ev.preventDefault();
        for (const r of rows) { r.slot.textContent = ''; r.input.removeAttribute('aria-invalid'); }
        const changed = rows.filter((r) => r.input.value.trim() !== r.initial);
        const bad = changed.map((r) => ({ r, why: copyProblem(r.def, r.input.value) })).filter((x) => x.why);
        for (const { r, why } of bad) { r.slot.textContent = why; r.input.setAttribute('aria-invalid', 'true'); reveal(r.input); }
        if (bad.length) { bad[0].r.input.focus(); return; }
        if (!changed.length) { toast('No hay cambios que guardar.'); return; }
        save.disabled = true;
        try {
          await api(`${BASE}/settings`, { method: 'PUT', body: { copy: Object.fromEntries(changed.map((r) => [r.def.id, r.input.value.trim()])) } });
          toast('Textos guardados.'); load();
        } catch (e) {
          for (const r of rows) { if (e.data?.fields?.[`copy_${r.def.id}`]) { r.slot.textContent = 'Revise este texto.'; r.input.setAttribute('aria-invalid', 'true'); reveal(r.input); } }
          toast(e.message, { tone: 'error' });
        } finally { save.disabled = false; }
      } },
      ...COPY_GROUPS.map((g) => fold(`copy-${g.id}`, g.label, 'sect', el('p', { class: 'hint' }, g.about), ...rows.filter((r) => r.def.group === g.id).map((r) => r.node))),
      el('div', { class: 'row' }, save));
      const open = openFolds(box);
      box.replaceChildren(el('section', { class: 'card' }, el('h2', {}, 'Textos de los clientes'),
        el('p', { class: 'hint' }, 'Aquí se cambian los textos que ven los clientes al regalar un lingote y en las listas de deseos. Deje un campo vacío para usar el texto de siempre. Los cambios se ven en la tienda al recargar la página. Las palabras entre llaves, como {nombre}, se reemplazan solas.'), form));
      reopen(box, open);
    } catch (e) { box.replaceChildren(el('p', { class: 'notice error' }, e.message)); }
  }
  load();
}

// ───────────────────────────── Listas de deseos ─────────────────────────────
// What customers made in /cuenta/listas. A list is not edited here: the customer creates and closes it. The only thing written is a contribution that was
// charged outside the site (owner), which becomes a lingote in the list owner's Bóveda.

/** What to tell the owner after noting one. */
function contributionNote(d) {
  if (!d.created) return 'Ese aporte ya estaba anotado: no se hizo otro.';
  const reached = d.goalReachedNow ? ' La lista llegó a su meta.' : '';
  if (d.email === 'sent') return `Aporte anotado. Le enviamos el correo a quien creó la lista.${reached}`;
  if (d.email === 'failed') return `Aporte anotado, pero el correo no salió. Avísele usted a quien creó la lista.${reached}`;
  if (d.email === 'skipped') return `Aporte anotado. El correo todavía no está configurado: avísele usted a quien creó la lista.${reached}`;
  return `Aporte anotado. No se envió correo.${reached}`;
}

/** The form to note one contribution to `list`. `onDone(answer)` reloads the screen. */
function contributionForm(list, onDone) {
  const NOBODY = 'Todavía no eligió quién aporta. Tiene que tener cuenta en Mi Bóveda.';
  const requestId = globalThis.crypto.randomUUID(); // one per form: a double tap or a retry cannot note it twice
  let chosen = null; let limits = null;

  const input = (attrs) => el('input', { type: 'text', autocomplete: 'off', ...attrs });
  const amount = input({ inputmode: 'numeric', maxlength: '9', placeholder: '50' });
  const message = input({ maxlength: '140' });
  const method = el('select', {}, el('option', { value: '' }, 'Elija…'), ...Object.entries(OFFSITE_METHOD_LABEL).map(([value, text]) => el('option', { value }, text)));
  const reference = input({ maxlength: '60' });
  const mail = el('input', { type: 'checkbox' });
  const errs = Object.fromEntries(['customerId', 'amountUsd', 'method', 'reference'].map((k) => [k, errLine('')]));
  const inputs = { amountUsd: amount, method, reference };

  const chosenLine = el('p', { class: 'hint' }, NOBODY);
  const picker = customerPicker({ label: 'Quién aporta', onPick: (c) => { chosen = c; errs.customerId.textContent = ''; chosenLine.textContent = `Aporta: ${c.name || c.email} · ${c.email}`; } });
  const quick = el('div', { class: 'row' });
  const range = el('p', { class: 'hint' });
  const rangeText = (l) => `En dólares enteros, entre ${usd(l.minCents)} y ${usd(l.maxCents)}.`;
  const submit = el('button', { type: 'submit', class: 'btn primary' }, 'Revisar y anotar');

  async function create() {
    const cents = parseUsdToCents(amount.value);
    const missing = {};
    if (!chosen) missing.customerId = 1;
    if (!cents) missing.amountUsd = 1;
    if (!method.value) missing.method = 1;
    if (method.value && method.value !== 'cash' && !reference.value.trim()) missing.reference = 1;
    const refused = cents && limits && !isGiftAmount(cents, limits);
    if (refused) missing.amountUsd = 1;
    for (const p of Object.values(errs)) p.textContent = '';
    for (const i of Object.values(inputs)) i.removeAttribute('aria-invalid');
    if (Object.keys(missing).length) {
      showError({ data: { fields: missing } }, errs, inputs);
      if (refused) errs.amountUsd.textContent = rangeText(limits);
      if (missing.customerId) picker.input.focus();
      return;
    }
    const ok = await askConfirm({
      title: 'Anotar aporte',
      message: [`Aporte de ${usd(cents)} a «${list.title}».`, `Aporta: ${chosen.name || chosen.email} (${chosen.email}).`, `Llega como lingote a la Bóveda de ${list.ownerName || list.ownerEmail}.`,
        `Pagó por: ${OFFSITE_METHOD_LABEL[method.value]}${reference.value.trim() ? ` · ${reference.value.trim()}` : ''}.`, mail.checked ? 'Se le envía un correo a quien creó la lista.' : 'No se envía correo.',
        'Confírmelo solo si ya recibió el dinero: es saldo real. Si hay un error, el lingote solo se puede anular (en Lingotes) y el aporte deja de contar.'],
      confirmLabel: 'Sí, anotar aporte',
    });
    if (!ok) return;
    try {
      onDone(await api(`${BASE}/wishlists/${list.id}/offsite`, { method: 'POST', body: { requestId, customerId: chosen.id, amountUsd: amount.value, message: message.value, method: method.value, reference: reference.value, sendEmail: mail.checked } }));
    } catch (e) {
      if (e.code === 'gift_request_used' || e.code === 'wishlist_closed') { toast(e.message, { tone: 'error' }); onDone(null); return; }
      showError(e, errs, inputs);
      if (e.code === 'gift_amount') { errs.amountUsd.textContent = rangeText(e.data); toast(e.message, { tone: 'error' }); }
    }
  }

  const field = (label, control, ...after) => el('label', { class: 'field' }, el('span', {}, label), control, ...after);
  api(`${BASE}/settings`).then((d) => {
    limits = d.settings.gift;
    quick.replaceChildren(...limits.quickCents.map((c) => el('button', { type: 'button', class: 'btn sm', onclick: () => { amount.value = String(c / 100); errs.amountUsd.textContent = ''; } }, usd(c))));
    range.textContent = rangeText(limits);
  }).catch((e) => { range.textContent = e.message; }); // the server checks the amount anyway
  return el('form', { class: 'panel', novalidate: true, onsubmit: async (ev) => { ev.preventDefault(); if (submit.disabled) return; submit.disabled = true; try { await create(); } finally { submit.disabled = false; } } },
    el('p', { class: 'muted small' }, 'Para cuando ya le pagaron por Yappy, en efectivo o por transferencia. No anote datos de tarjeta.'),
    picker.node, chosenLine, errs.customerId,
    field('Monto (USD)', amount, errs.amountUsd), quick, range,
    field('Mensaje para la lista (opcional)', message, el('span', { class: 'hint' }, 'Se ve en el enlace público de la lista, junto a su nombre.')),
    field('Cómo pagó', method, errs.method),
    field('Referencia (número de transacción o recibo)', reference, errs.reference),
    el('label', { class: 'check' }, mail, el('span', {}, 'Enviar correo a quien creó la lista')),
    el('div', { class: 'row' }, submit));
}

export function renderLoyaltyWishlists(body) {
  const box = el('div', {}, el('p', { class: 'muted' }, 'Cargando…'));
  body.replaceChildren(box);
  const stat = (label, value, sub) => el('div', { class: 'stat' }, el('strong', {}, value), el('span', {}, label), sub ? el('span', { class: 'muted small' }, sub) : null);

  function listCard(l) {
    const goal = l.goalCents > 0 ? `meta ${usd(l.goalCents)}` : 'sin meta';
    const badges = [el('span', { class: `badge ${l.status === 'open' ? '' : 'off'}` }, l.status === 'open' ? 'Abierta' : 'Cerrada')];
    if (l.reached) badges.push(el('span', { class: 'badge' }, 'Llegó a la meta'));
    if (l.pendingCount) badges.push(el('span', { class: 'badge warn' }, `${l.pendingCount} pendiente(s)`));
    const detail = el('div', { hidden: true });
    let loaded = false;
    const toggle = el('button', { type: 'button', class: 'btn sm', 'aria-expanded': 'false', onclick: async () => {
      detail.hidden = !detail.hidden;
      toggle.setAttribute('aria-expanded', String(!detail.hidden));
      toggle.textContent = detail.hidden ? 'Ver aportes' : 'Ocultar aportes';
      if (detail.hidden || loaded) return;
      detail.replaceChildren(el('p', { class: 'muted' }, 'Cargando…'));
      try {
        const d = await api(`${BASE}/wishlists/${l.id}`);
        loaded = true;
        detail.replaceChildren(...(d.contributions.length
          ? d.contributions.map((k) => el('div', { class: 'para' },
            el('div', { class: 'reg-head' }, el('strong', {}, `${usd(k.amountCents)} · ${k.contributorName || k.contributorEmail}`), el('span', { class: `badge ${k.status === 'confirmed' ? '' : k.status === 'pending' ? 'warn' : 'off'}` }, k.provider === 'offsite' && k.status === 'failed' ? 'Anulado' : WISH_CONTRIB_LABEL[k.status] || k.status)),
            el('p', { class: 'muted small' }, [k.contributorEmail, k.provider === 'offsite' ? `Fuera del sitio: ${OFFSITE_METHOD_LABEL[k.method] || k.method}` : k.provider === 'yappy' ? 'Yappy' : 'PagueloFacil', k.reference, when(k.confirmedAt || k.createdAt), k.message ? `«${k.message}»` : ''].filter(Boolean).join(' · '))))
          : [el('p', { class: 'muted' }, 'Todavía no hay aportes.')]));
      } catch (e) { detail.replaceChildren(el('p', { class: 'notice error' }, e.message)); }
    } }, 'Ver aportes');
    const slot = el('div', { hidden: true });
    const add = el('button', { type: 'button', class: 'btn sm', 'aria-expanded': 'false', onclick: () => {
      slot.hidden = !slot.hidden;
      add.setAttribute('aria-expanded', String(!slot.hidden));
      add.textContent = slot.hidden ? 'Anotar un aporte' : 'Cancelar';
      slot.replaceChildren(...(slot.hidden ? [] : [contributionForm(l, (d) => { if (d) toast(contributionNote(d)); load(); })]));
    } }, 'Anotar un aporte');
    return el('section', { class: 'card' },
      el('div', { class: 'reg-head' }, el('h2', {}, l.title), ...badges),
      el('p', {}, `${usd(l.raisedCents)} reunidos · ${goal} · ${l.confirmedCount} aporte(s)`),
      el('p', { class: 'muted small' }, [`de ${l.ownerName || l.ownerEmail}`, l.ownerName ? l.ownerEmail : '', WISH_OCCASION_LABEL[l.occasion] || l.occasion, WISH_KIND_LABEL[l.kind] || l.kind, l.pieceTitle, `creada ${when(l.createdAt)}`, l.closedAt ? `cerrada ${when(l.closedAt)}` : ''].filter(Boolean).join(' · ')),
      el('div', { class: 'row' }, toggle, ...(l.status === 'open' ? [add] : [])), slot, detail);
  }

  async function load() {
    try {
      const d = await api(`${BASE}/wishlists`);
      if (!d.ready) { box.replaceChildren(el('p', { class: 'notice' }, 'Las listas de deseos todavía no están activadas en esta base de datos.')); return; }
      const t = d.totals;
      put(box,
        el('section', { class: 'card' }, el('h2', {}, 'Resumen'),
          el('div', { class: 'stats' }, stat('abiertas', String(t.open), `${t.closed} cerradas`), stat('reunido en aportes', usd(t.raisedCents), `${t.contributions} aporte(s) confirmados`), stat('llegaron a la meta', String(t.reached)))),
        d.lists.length ? d.lists.map(listCard) : el('p', { class: 'muted' }, 'Todavía nadie ha creado una lista.'),
        d.lists.length >= 100 ? el('p', { class: 'muted small' }, 'Se muestran las 100 más recientes.') : null);
    } catch (e) { box.replaceChildren(el('p', { class: 'notice error' }, e.message)); }
  }
  load();
}

// ── Reportes: the weekly table (Monday to Sunday, Panama time) and the customers who received points ──
const MONTH_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** '2026-12-07' → "7–13 dic" (or "30 nov–6 dic" across a month). */
function weekLabel(monday) {
  const a = new Date(`${monday}T00:00:00Z`); const b = new Date(a.getTime() + 6 * 86_400_000);
  const da = `${a.getUTCDate()} ${MONTH_ES[a.getUTCMonth()]}`; const db = `${b.getUTCDate()} ${MONTH_ES[b.getUTCMonth()]}`;
  return a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()}–${db}` : `${da}–${db}`;
}
const REPORT_PERIODS = [[4, '4 semanas'], [12, '12 semanas'], [26, '6 meses']];
const n0 = (n) => Number(n).toLocaleString('en-US');
const sinceText = (now, ms) => { const d = Math.floor((now - ms) / 86_400_000); return d <= 0 ? 'hoy' : d === 1 ? '1 día' : `${d} días`; };

export function renderLoyaltyReports(body) {
  const box = el('div', {}, el('p', { class: 'muted' }, 'Cargando…'));
  body.replaceChildren(box);
  let weeks = 12; let order = 'cold';
  const open = { weeks: false, people: false }; // which tables show all their columns

  const cell = (v, cls) => el('td', { class: cls || 'num' }, v);
  // [heading, what it reads, how it shows]: '' always, 'c-wide' not on a phone, 'c-x' only with all the columns
  const cols = [
    ['Puntos emitidos', (t) => n0(t.issued.total), ''], ['por compra', (t) => n0(t.issued.purchase), 'c-x'], ['por juego', (t) => n0(t.issued.game), 'c-x'], ['por regalo', (t) => n0(t.issued.gift), 'c-x'], ['otros', (t) => n0(t.issued.other), 'c-x'],
    ['Puntos canjeados', (t) => n0(t.redeemed), ''],
    ['Lingotes vendidos', (t) => (t.soldCount ? `${usd(t.soldCents)} (${t.soldCount})` : '—'), 'c-wide'], ['Lingotes usados', (t) => (t.usedCents ? usd(t.usedCents) : '—'), 'c-wide'],
    ['Aportes a listas', (t) => (t.contribCents == null ? 'n/d' : t.contribCents ? usd(t.contribCents) : '—'), 'c-wide'], ['Jugadores activos', (t) => (t.players == null ? 'n/d' : n0(t.players)), 'c-wide'],
  ];
  const weekRow = (t, label, strong) => el('tr', strong ? { class: 'rep-total' } : {},
    el('th', { scope: 'row' }, label), ...cols.map(([, read, cls]) => cell(read(t), `num ${cls}`)));

  function draw(d) {
    const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Periodo' }, ...REPORT_PERIODS.map(([n, label]) =>
      el('button', { type: 'button', class: 'chip', 'aria-pressed': String(n === d.period), onclick: () => { weeks = n; load(); } }, label)));
    const table = el('table', { class: 'rep-table' },
      el('caption', { class: 'muted small' }, 'Una fila por semana, de lunes a domingo (hora de Panamá). La más reciente arriba.'),
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Semana'), ...cols.map(([h, , cls]) => el('th', { scope: 'col', class: `num ${cls}` }, h)))),
      el('tbody', {}, weekRow(d.totals, `Total de ${d.period} semanas`, true), ...d.weeks.map((t, i) => weekRow(t, i === 0 ? `${weekLabel(t.weekStart)} (esta)` : weekLabel(t.weekStart)))));
    const orderChips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Orden de los clientes' }, ...[['cold', 'Más tiempo sin recibir'], ['recent', 'Recibieron hace poco']].map(([k, label]) =>
      el('button', { type: 'button', class: 'chip', 'aria-pressed': String(k === d.order), onclick: () => { order = k; load(); } }, label)));
    const custTable = d.customers.length
      ? el('table', { class: 'rep-table' },
        el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Cliente'), el('th', { scope: 'col', class: 'num c-wide' }, 'Primera vez'), el('th', { scope: 'col', class: 'num c-wide' }, 'Última vez'), el('th', { scope: 'col', class: 'num' }, 'Sin recibir hace'), el('th', { scope: 'col', class: 'num' }, 'Puntos recibidos'))),
        el('tbody', {}, ...d.customers.map((c) => el('tr', {},
          el('th', { scope: 'row' }, el('span', {}, c.name || c.email), c.name ? el('span', { class: 'muted small rep-sub' }, c.email) : null),
          cell(day(c.firstAt), 'num c-wide'), cell(day(c.lastAt), 'num c-wide'), cell(sinceText(d.now, c.lastAt)), cell(n0(c.receivedPoints))))))
      : el('p', { class: 'muted' }, 'Todavía ningún cliente ha recibido puntos.');
    const weekScroll = el('div', { class: 'rep-scroll', tabindex: '0', role: 'region', 'aria-label': 'Tabla semanal (se desliza de lado)' }, table);
    const peopleScroll = el('div', { class: 'rep-scroll', tabindex: '0', role: 'region', 'aria-label': 'Tabla de clientes (se desliza de lado)' }, custTable);
    put(box,
      el('section', { class: 'card' }, el('h2', {}, 'Semana por semana'), chips,
        weekScroll, columnsToggle(weekScroll, open.weeks, (on) => { open.weeks = on; }),
        el('p', { class: 'muted small' }, 'Los puntos emitidos son los que se dieron; no incluye los que el equipo quitó con ajustes. «Otros» son onzas y ajustes a favor. Jugadores activos = clientes distintos con al menos una partida válida (el total es de todo el periodo, no la suma de las semanas).'),
        el('p', { class: 'muted small' }, 'Lingotes vendidos y aportes a listas salen en «—» hasta que entren los pagos. «n/d»: esa parte todavía no está activada en esta base de datos.')),
      el('section', { class: 'card' }, el('h2', {}, 'Clientes: cuándo recibieron puntos'), orderChips,
        peopleScroll, d.customers.length ? el('div', { class: 'only-phone' }, columnsToggle(peopleScroll, open.people, (on) => { open.people = on; })) : null,
        d.customersTotal > d.customers.length ? el('p', { class: 'muted small' }, `Se muestran ${d.customers.length} de ${d.customersTotal} clientes.`) : null));
  }

  async function load() {
    try {
      const d = await api(`${BASE}/reports?weeks=${weeks}&order=${order}`);
      draw(d);
    } catch (e) { box.replaceChildren(el('p', { class: 'notice error' }, e.message)); }
  }
  load();
}
