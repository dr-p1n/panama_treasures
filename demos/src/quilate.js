// Quilate demo: the real engine (src/lib/arqueo/quilate.ts) and the draft rubric, in the browser.
import { evaluateQuilate } from '@arqueo/quilate';
import { el, choices, field, group, list, ribbon } from './ui.js';

const RUBRIC = window.__DEMO__.quilate;
const HALLMARKS = {
  oro: [['417', '417 · 10 k'], ['585', '585 · 14 k'], ['750', '750 · 18 k'], ['916', '916 · 22 k'], ['999', '999 · 24 k']],
  plata: [['925', '925']],
  platino: [['950', '950']],
};
const NO_HALLMARK = [['sin_sello', 'Sin sello'], ['no_se', 'No sé']];
const LEVEL = { documentada: 'solid', probable: '', por_identificar: 'dim' };

const app = document.getElementById('app');
const select = el('select', { id: 'material', required: true },
  el('option', { value: '', disabled: true, selected: true }, 'Elige una opción'),
  el('optgroup', { label: 'Metales' }, RUBRIC.materials.filter((m) => m.kind === 'metal').map((m) => el('option', { value: m.key }, m.name))),
  el('optgroup', { label: 'Piedras' }, RUBRIC.materials.filter((m) => m.kind === 'gem').map((m) => el('option', { value: m.key }, m.name))));
const dynamic = el('div', { class: 'grid-1', style: 'display:grid;gap:16px' });
const out = el('div', { 'aria-live': 'polite' });
const error = el('p', { class: 'error', role: 'alert' });
const state = {};

function build() {
  const m = RUBRIC.materials.find((x) => x.key === select.value);
  for (const k of Object.keys(state)) delete state[k];
  if (!m) return dynamic.replaceChildren();
  if (m.kind === 'metal') {
    state.fineness = choices('fineness', [...(HALLMARKS[m.key] || []), ...NO_HALLMARK], 'no_se');
    state.condition = choices('condition', [['entera', 'Entera'], ['danada', 'Dañada'], ['fragmentos', 'Fragmentos']], 'entera');
    state.grams = el('input', { type: 'text', inputmode: 'decimal', placeholder: 'Ej. 12.5' });
    dynamic.replaceChildren(
      group('Sello (ley)', state.fineness.node, 'Busca este sello en tu pieza: suele estar en el cierre o en el interior del anillo.'),
      field('Peso en gramos (opcional)', state.grams),
      group('Estado', state.condition.node));
  } else {
    state.sizeBand = choices('size', [['menos_05', 'Menos de 0.5 ct'], ['05_1', '0.5 a 1 ct'], ['1_2', '1 a 2 ct'], ['mas_2', 'Más de 2 ct'], ['no_se', 'No sé']], 'no_se');
    state.certificate = choices('cert', [['ninguno', 'No tiene'], ['laboratorio', 'Sí tiene']], 'ninguno');
    state.treatment = choices('treat', [['si', 'Sí'], ['no', 'No'], ['no_se', 'No sé']], 'no_se');
    state.origin = choices('origin', [['si', 'Sí'], ['no', 'No']], 'no');
    state.mounting = choices('mount', [['montada', 'Montada'], ['suelta', 'Suelta']], 'suelta');
    dynamic.replaceChildren(
      group('Tamaño', state.sizeBand.node), group('Certificado de laboratorio', state.certificate.node),
      group('¿Tiene algún tratamiento declarado?', state.treatment.node, 'Responde lo que sepas. «No sé» es una respuesta válida.'),
      group('¿Se conoce su origen?', state.origin.node), group('¿Está montada o suelta?', state.mounting.node));
  }
  out.replaceChildren();
}
select.addEventListener('change', build);

function submit(ev) {
  ev.preventDefault();
  error.textContent = '';
  const m = RUBRIC.materials.find((x) => x.key === select.value);
  if (!m) { error.textContent = 'Elige de qué crees que está hecha.'; return; }
  const input = { material: m.key };
  if (m.kind === 'metal') {
    input.fineness = state.fineness.get();
    input.condition = state.condition.get();
    const g = state.grams.value.trim();
    input.grams = g === '' ? null : Number(g.replace(',', '.'));
  } else {
    Object.assign(input, { sizeBand: state.sizeBand.get(), certificate: state.certificate.get(), treatment: state.treatment.get(), origin: state.origin.get(), mounting: state.mounting.get() });
  }
  try {
    out.replaceChildren(render(evaluateQuilate(input, RUBRIC)));
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    error.textContent = err.field ? err.message : 'No se pudo calcular esa lectura. Revisa los datos.';
  }
}

function render(r) {
  return el('article', { class: 'result', 'aria-label': 'Tu lectura' },
    el('p', { class: 'eyebrow' }, 'Tu lectura · preliminar'),
    el('h2', {}, r.material.name),
    el('p', { class: `pill ${LEVEL[r.certainty.level]}` }, `Certeza: ${r.certainty.label}`),
    el('p', {}, r.reading),
    list('Qué define su valor', r.valueBullets),
    list(`Qué hará ${r.reviewer.name} en la cita`, r.checks),
    list('Qué traer', r.bring),
    el('p', { class: 'quote' }, r.reviewer.line),
    el('p', { class: 'small' }, r.limits),
    el('p', { class: 'small' }, 'En la versión real, la conversación sigue por WhatsApp con un código de esta lectura. Aquí no se guarda nada.'));
}

app.replaceChildren(
  ribbon('Vista previa · borrador de textos pendiente de aprobación de Daniel y Dario · no se guarda nada'),
  el('main', { class: 'wrap' },
    el('header', { style: 'display:grid;gap:12px' },
      el('p', { class: 'eyebrow' }, 'Panama Treasures · Herramienta'),
      el('h1', {}, 'Quilate: de qué está hecha tu pieza'),
      el('p', { class: 'lede' }, 'Quilate lee el material de tu pieza: qué metal o qué piedra es probablemente, qué tan segura es esa lectura y qué revisará Daniel con la pieza en la mano. Es una lectura preliminar, hecha sin ver la pieza.')),
    el('form', { class: 'card', onsubmit: submit, novalidate: true },
      field('¿De qué crees que está hecha?', select),
      dynamic, error,
      el('button', { type: 'submit', class: 'btn primary' }, 'Ver mi lectura')),
    out));
