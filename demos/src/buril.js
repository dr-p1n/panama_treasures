// Buril demo: the real engine (src/lib/arqueo/buril.ts) and the draft rubric, in the browser.
import { evaluateBuril } from '@arqueo/buril';
import { el, choices, list, ribbon } from './ui.js';

const DATA = window.__DEMO__.buril; // { joyeria: { rubric, form }, reloj: { rubric, form } }
const CATS = [['joyeria', 'Joyería'], ['reloj', 'Reloj']];
const app = document.getElementById('app');

let category = 'joyeria';
const formHost = el('div', { class: 'card' });
const out = el('div', { 'aria-live': 'polite' });
const error = el('p', { class: 'error', role: 'alert' });
let scores = {};
let signals = new Set();

function drawForm() {
  const { form } = DATA[category];
  scores = {};
  signals = new Set();
  error.textContent = '';
  out.replaceChildren();
  formHost.replaceChildren(
    ...form.factors.map((f) => el('fieldset', { style: 'border:0;margin:0;padding:0;display:grid;gap:8px' },
      el('legend', { style: 'font-family:Nunito,sans-serif;font-size:1.1rem;padding:0 0 8px' }, f.name),
      el('div', { class: 'anchors' }, f.anchors.map((label, i) => el('label', { class: 'anchor' },
        el('input', { type: 'radio', name: `f-${category}-${f.key}`, value: String(i + 1), onchange: () => { scores[f.key] = i + 1; } }),
        el('span', {}, label)))))),
    form.signals.length ? el('fieldset', { style: 'border:0;margin:0;padding:0;display:grid;gap:8px' },
      el('legend', { style: 'font-family:Nunito,sans-serif;font-size:1.1rem;padding:0 0 8px' }, 'Señales (opcional)'),
      el('div', { class: 'checks' }, form.signals.map((s) => el('label', { class: 'checkrow' },
        el('input', { type: 'checkbox', onchange: (e) => (e.target.checked ? signals.add(s.key) : signals.delete(s.key)) }),
        el('span', {}, s.label))))) : null,
    error,
    el('button', { type: 'submit', class: 'btn primary' }, 'Ver mi lectura'));
}

function submit(ev) {
  ev.preventDefault();
  error.textContent = '';
  const { rubric, form } = DATA[category];
  const missing = form.factors.filter((f) => !scores[f.key]);
  if (missing.length) { error.textContent = `Falta responder: ${missing.map((f) => f.name.toLowerCase()).join(', ')}.`; return; }
  try {
    out.replaceChildren(render(evaluateBuril({ category, scores: { ...scores }, signals: [...signals] }, rubric), form));
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    error.textContent = err.field ? err.message : 'No se pudo calcular esa lectura. Revisa los datos.';
  }
}

function render(r, form) {
  const tiers = form.tiers;
  return el('article', { class: 'result', 'aria-label': 'Tu lectura' },
    el('p', { class: 'eyebrow' }, 'Tu lectura · preliminar'),
    el('h2', {}, r.tier.name),
    el('div', {},
      el('div', { class: 'meter', role: 'img', 'aria-label': `Escalón ${r.meter.active} de ${r.meter.steps}` }, tiers.map((t, i) => el('div', { class: i < r.meter.active ? 'on' : '' }))),
      el('div', { class: 'meter-labels' }, tiers.map((t, i) => el('span', { class: i === r.meter.active - 1 ? 'on' : '' }, t.name)))),
    el('p', {}, r.tier.description),
    el('p', {}, r.reading),
    list('Qué pesó más', r.drivers.lines),
    list('Qué traer', r.bring),
    el('p', { class: 'quote' }, r.reviewer.line),
    el('p', { class: 'small' }, r.limits),
    el('p', { class: 'small' }, 'En la versión real, la conversación sigue por WhatsApp con un código de esta lectura. Aquí no se guarda nada.'));
}

const tabs = el('div', { class: 'tabs', role: 'group', 'aria-label': 'Categoría' },
  CATS.map(([v, l]) => el('button', { type: 'button', class: 'tab', 'aria-pressed': String(v === category), onclick: (e) => {
    category = v;
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
    drawForm();
  } }, l)));

drawForm();
app.replaceChildren(
  ribbon('Vista previa · borrador de textos pendiente de aprobación de Daniel y Dario · no se guarda nada'),
  el('main', { class: 'wrap' },
    el('header', { style: 'display:grid;gap:12px' },
      el('p', { class: 'eyebrow' }, 'Panama Treasures · Herramienta'),
      el('h1', {}, 'Buril: por qué una pieza vale más que su material'),
      el('p', { class: 'lede' }, 'Buril lee la pieza en sí: cuánto oficio tiene, qué tan exclusiva es, cuánto se pregunta por ella hoy y qué historia lleva. Con eso la ubica en una escala de cuatro escalones. No da precios y no es un avalúo.')),
    tabs,
    el('form', { onsubmit: submit, novalidate: true, style: 'display:grid;gap:16px' }, formHost),
    out));
