// "Anotar cita": a dialog where the team writes down an appointment agreed at the shop, by phone or by WhatsApp. The day is picked
// on a calendar, then one of the free hours. Name, WhatsApp and how the person agreed to leave their details (Ley 81 de 2019) are
// required. The server checks it all again. All texts are Spanish DRAFTS until Julio approves them.
import { api, el, fold, reveal, toast } from './dom.js';
import { WEEKDAYS, WEEKDAYS_LONG, monthGrid, monthLabel, panamaDay, panamaMonth, shiftMonth } from './calendar-format.js';
import { CONSENT_WAYS, STAFF_HORIZON_DAYS, slotsWithRoom } from './appointment-slots.js';
import { dayHeading, timeLabel } from './upcoming-format.js';

const FIELD_TEXT = {
  slot: 'Elija el día y la hora.',
  name: 'Escriba el nombre.',
  whatsapp: 'Escriba el número con código de país, por ejemplo +507 6000-0000.',
  email: 'Revise el correo.',
  consent: 'Elija cómo aceptó.',
};

/** Opens the dialog. `appointments` are the rows of Citas (to show which hours are taken); `onAdded(appointment)` runs after saving. */
export function openAddAppointment({ appointments = [], onAdded } = {}) {
  const opener = document.activeElement;
  const now = Date.now();
  const thisMonth = panamaMonth(now);
  const lastMonth = panamaMonth(now + STAFF_HORIZON_DAYS * 86_400_000);
  const monthIndex = (m) => m.year * 12 + m.month;
  let shown = thisMonth;
  let day = null; // panamaDay of the chosen day
  let slot = null; // unix ms of the chosen hour
  const room = (key) => slotsWithRoom(key, { now, appointments });

  // ── The calendar and the hours ──
  const label = el('h3', { class: 'cal-month', 'aria-live': 'polite' });
  const prev = el('button', { type: 'button', class: 'btn cal-nav', 'aria-label': 'Mes anterior' }, '‹');
  const next = el('button', { type: 'button', class: 'btn cal-nav', 'aria-label': 'Mes siguiente' }, '›');
  const grid = el('div', { class: 'cal-host' });
  const hours = el('div', { class: 'pick-hours', 'aria-live': 'polite' });

  function drawMonth() {
    label.textContent = monthLabel(shown);
    prev.disabled = monthIndex(shown) <= monthIndex(thisMonth);
    next.disabled = monthIndex(shown) >= monthIndex(lastMonth);
    const rows = monthGrid(shown, { appointments, now }).map((week) => el('tr', {}, ...week.map((cell) => {
      if (!cell.inMonth) return el('td', { class: 'cal-c off', 'aria-hidden': 'true' });
      const open = room(cell.key).some((s) => s.free > 0);
      const text = `${dayHeading(cell.key, now)}${open ? '' : ' · sin horas'}`;
      return el('td', { class: `cal-c${cell.today ? ' today' : ''}${cell.key === day ? ' sel' : ''}` },
        el('button', { type: 'button', class: 'cal-day', disabled: !open, 'data-day': cell.key, 'aria-label': text, 'aria-pressed': String(cell.key === day), onclick: () => pickDay(cell.key) },
          el('span', { class: 'cal-n' }, String(cell.day))));
    })));
    grid.replaceChildren(el('table', { class: 'cal pick' }, el('caption', { class: 'sr-only' }, `Elegir día: ${monthLabel(shown)}`),
      el('thead', {}, el('tr', {}, ...WEEKDAYS.map((d, i) => el('th', { scope: 'col', abbr: WEEKDAYS_LONG[i] }, d)))), el('tbody', {}, ...rows)));
  }

  function drawHours() {
    if (day == null) return hours.replaceChildren(el('p', { class: 'muted small' }, 'Toque un día para ver las horas libres.'));
    hours.replaceChildren(el('p', { class: 'small' }, el('strong', {}, dayHeading(day, now))),
      el('div', { class: 'pick-grid', role: 'group', 'aria-label': 'Hora' }, ...room(day).map((s) => el('button', {
        type: 'button', class: 'chip', disabled: s.free === 0, 'data-slot': s.start, 'aria-pressed': String(s.start === slot), onclick: () => pickSlot(s.start),
      }, timeLabel(s.start), s.free === 2 ? null : el('span', { class: 'chip-c' }, s.free ? '· 1 libre' : '· llena')))));
  }

  function pickDay(key) {
    day = key; slot = null; errs.slot.textContent = '';
    drawMonth(); drawHours();
    grid.querySelector(`[data-day="${key}"]`)?.focus();
  }
  function pickSlot(start) {
    slot = start; errs.slot.textContent = '';
    drawHours();
    hours.querySelector(`[data-slot="${start}"]`)?.focus();
  }
  prev.addEventListener('click', () => { shown = shiftMonth(shown, -1); drawMonth(); });
  next.addEventListener('click', () => { shown = shiftMonth(shown, 1); drawMonth(); });

  // ── The person ──
  const name = el('input', { type: 'text', name: 'name', maxlength: '100', autocomplete: 'off' });
  const phone = el('input', { type: 'tel', name: 'whatsapp', maxlength: '30', placeholder: '+507 6000-0000', autocomplete: 'off' });
  const kind = el('select', { name: 'kind' }, el('option', { value: 'view' }, 'Ver una pieza'), el('option', { value: 'sell' }, 'Vender una pieza'));
  const piece = el('input', { type: 'text', name: 'piece', maxlength: '200', placeholder: 'Ej.: Rolex Datejust', autocomplete: 'off' });
  const consent = el('select', { name: 'consent' }, el('option', { value: '' }, 'Elija…'), ...Object.entries(CONSENT_WAYS).map(([value, text]) => el('option', { value }, text)));
  const email = el('input', { type: 'email', name: 'email', maxlength: '254', autocomplete: 'off' });
  const lang = el('select', { name: 'lang' }, el('option', { value: 'es' }, 'Español'), el('option', { value: 'en' }, 'Inglés'));
  const message = el('textarea', { name: 'message', rows: '3', maxlength: '1000' });

  const err = (key) => el('p', { class: 'field-error', id: `ap-${key}-err`, role: 'alert' });
  const errs = { slot: err('slot'), name: err('name'), whatsapp: err('whatsapp'), email: err('email'), consent: err('consent') };
  const inputs = { name, whatsapp: phone, email, consent };
  for (const [key, input] of Object.entries(inputs)) input.setAttribute('aria-describedby', errs[key].id);
  const field = (text, input, key, hint) => el('div', { class: 'ac-field' }, el('label', {}, el('span', { class: 'lang' }, text), input), hint ? el('p', { class: 'hint' }, hint) : null, key ? errs[key] : null);

  const save = el('button', { type: 'submit', class: 'btn primary' }, 'Guardar cita');
  const cancel = el('button', { type: 'button', class: 'btn' }, 'Cancelar');

  function showErrors(fields) {
    for (const key of Object.keys(fields)) {
      if (!errs[key]) continue;
      errs[key].textContent = FIELD_TEXT[key];
      inputs[key]?.setAttribute('aria-invalid', 'true');
    }
    const firstKey = Object.keys(errs).find((k) => fields[k]);
    const target = firstKey === 'slot' ? grid.querySelector('.cal-day:not([disabled])') : inputs[firstKey];
    reveal(target);
    target?.focus();
  }

  const form = el('form', { class: 'ac-form', novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    for (const [key, p] of Object.entries(errs)) { p.textContent = ''; inputs[key]?.removeAttribute('aria-invalid'); }
    if (slot == null) return showErrors({ slot: 'required' });
    save.disabled = true;
    try {
      const out = await api('/admin/api/leads/appointments', { method: 'POST', body: {
        slot, name: name.value, whatsapp: phone.value, kind: kind.value, piece: piece.value, consent: consent.value,
        email: email.value, lang: lang.value, message: message.value,
      } });
      dlg.close();
      toast('Cita anotada como confirmada.');
      onAdded?.(out.appointment);
    } catch (e) {
      if (e.data?.fields) showErrors(e.data.fields);
      else toast(e.message, { tone: 'error' });
    } finally {
      save.disabled = false;
    }
  } },
  el('div', { class: 'ac-field' }, el('div', { class: 'cal-head' }, prev, label, next), grid, hours, errs.slot),
  field('Nombre', name, 'name'),
  field('WhatsApp', phone, 'whatsapp'),
  field('Viene a', kind),
  field('Pieza (opcional)', piece),
  field('Cómo aceptó que guardemos sus datos', consent, 'consent', 'La pide la Ley 81 de 2019.'),
  fold('ap-more', 'Más datos (opcional)', 'sect', el('div', { class: 'ac-form' }, field('Correo', email, 'email'), field('Idioma', lang), field('Nota', message))),
  el('div', { class: 'dlg-actions' }, cancel, save));

  const dlg = el('dialog', { class: 'dlg', 'aria-labelledby': 'ap-title' }, el('h2', { id: 'ap-title' }, 'Anotar cita'), form);
  dlg.addEventListener('close', () => { dlg.remove(); if (opener?.isConnected) opener.focus(); });
  cancel.addEventListener('click', () => dlg.close());
  drawMonth();
  drawHours();
  document.body.append(dlg);
  dlg.showModal();
}
