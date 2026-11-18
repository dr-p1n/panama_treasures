// Quilate demo: a graphic evaluation that also teaches. The real engine (src/lib/arqueo/quilate.ts) and the
// draft rubric run in the browser; the reading updates as the visitor answers, so they see what moves it.
import { evaluateQuilate, HALLMARKS } from '@arqueo/quilate';
import { el, choices, field, group, list, ribbon, svg, polar, arcPath } from './ui.js';

const RUBRIC = window.__DEMO__.quilate;
const T = RUBRIC.texts;
// This is Daniel's desk, not an appointment form: people share what they have and he answers; anything in person happens at the shop.
for (const k of Object.keys(T)) T[k] = T[k].replace(/en la cita/g, 'en el local');
const app = document.getElementById('app');

const HALLMARK_OPTIONS = {
  oro: [['417', '417 · 10 k'], ['585', '585 · 14 k'], ['750', '750 · 18 k'], ['916', '916 · 22 k'], ['999', '999 · 24 k']],
  plata: [['925', '925']],
  platino: [['950', '950']],
};
const NO_HALLMARK = [['sin_sello', 'Sin sello'], ['no_se', 'No sé']];
const LEVELS = ['por_identificar', 'probable', 'documentada'];
const LEVEL_WHY = {
  documentada: 'Hay un sello legible o un certificado de laboratorio que respalda la lectura.',
  probable: 'Todo apunta a este material, pero nada escrito o grabado en la pieza lo confirma.',
  por_identificar: 'Con lo que se sabe todavía no se puede decir de qué está hecha. Daniel la revisa en persona.',
};
const KARATS = (f) => Math.round((Number(f) * 24) / 1000);

const state = { material: null };
const form = {};
const report = el('div', { class: 'report', 'aria-live': 'polite' });
const dynamic = el('div', { style: 'display:grid;gap:16px' });

// ── material tiles ──
// Each tile shows what the material IS: the element symbol and atomic number for the metals, the mineral's formula for the stones.
const CHEM = {
  oro: ['Au', 'Z 79'],
  plata: ['Ag', 'Z 47'],
  platino: ['Pt', 'Z 78'],
  diamante: ['C', 'carbono'],
  esmeralda: ['Be₃Al₂Si₆O₁₈', 'berilo + Cr'],
  rubi: ['Al₂O₃', 'corindón + Cr'],
  zafiro: ['Al₂O₃', 'corindón + Fe, Ti'],
  otra_gema: ['···', 'otra composición'],
  no_se: ['?', 'por determinar'],
};
const chem = (key) => el('span', { class: `chem${key === 'no_se' ? ' chem-unknown' : ''}`, 'aria-hidden': 'true' },
  el('span', { class: `chem-sym${(CHEM[key] || ['·'])[0].length > 6 ? ' long' : ''}` }, (CHEM[key] || ['·'])[0]), el('span', { class: 'chem-note' }, (CHEM[key] || ['', ''])[1]));
const tiles = el('div', { class: 'tiles', role: 'radiogroup', 'aria-label': 'Material' },
  RUBRIC.materials.map((m) => el('label', { class: 'tile' },
    el('input', { type: 'radio', name: 'material', value: m.key, onchange: () => pick(m.key) }),
    el('span', { class: 'tile-face' }, chem(m.key), el('b', {}, m.name), el('small', {}, m.kind === 'metal' ? 'Metal' : m.key === 'no_se' ? 'Sin definir' : 'Piedra')))));

function pick(key) {
  state.material = RUBRIC.materials.find((m) => m.key === key);
  for (const k of Object.keys(form)) delete form[k];
  const m = state.material;
  const live = () => evaluate();
  if (m.kind === 'metal') {
    form.fineness = choices('fineness', [...(HALLMARK_OPTIONS[m.key] || []), ...NO_HALLMARK], 'no_se', live);
    form.condition = choices('condition', [['entera', 'Entera'], ['danada', 'Dañada'], ['fragmentos', 'Fragmentos']], 'entera', live);
    form.grams = el('input', { type: 'text', inputmode: 'decimal', placeholder: 'Ej. 12.5', oninput: live });
    dynamic.replaceChildren(
      group('Sello (ley)', form.fineness.node, 'Busca este sello en tu pieza: suele estar en el cierre o en el interior del anillo.'),
      field('Peso en gramos (opcional)', form.grams, 'Con el peso y el sello, Quilate calcula cuánto metal puro hay.'),
      group('Estado', form.condition.node));
  } else if (m.kind === 'gem') {
    form.sizeBand = choices('size', [['menos_05', 'Menos de 0.5 ct'], ['05_1', '0.5 a 1 ct'], ['1_2', '1 a 2 ct'], ['mas_2', 'Más de 2 ct'], ['no_se', 'No sé']], 'no_se', live);
    form.certificate = choices('cert', [['ninguno', 'No tiene'], ['laboratorio', 'Sí tiene']], 'ninguno', live);
    form.treatment = choices('treat', [['si', 'Sí'], ['no', 'No'], ['no_se', 'No sé']], 'no_se', live);
    form.origin = choices('origin', [['si', 'Sí'], ['no', 'No']], 'no', live);
    form.mounting = choices('mount', [['montada', 'Montada'], ['suelta', 'Suelta']], 'suelta', live);
    dynamic.replaceChildren(
      group('Tamaño', form.sizeBand.node), group('Certificado de laboratorio', form.certificate.node, 'Un certificado es lo que más pesa para que una lectura sea «documentada».'),
      group('¿Tiene algún tratamiento declarado?', form.treatment.node, 'Responde lo que sepas. «No sé» es una respuesta válida.'),
      group('¿Se conoce su origen?', form.origin.node), group('¿Está montada o suelta?', form.mounting.node));
  } else {
    dynamic.replaceChildren(el('p', { class: 'hint' }, 'Sin saber el material, Quilate no puede dar más que «por identificar». Daniel te dice qué es con la pieza en la mano.'));
  }
  evaluate();
}

function currentInput() {
  const m = state.material;
  const input = { material: m.key };
  if (m.kind === 'metal') {
    input.fineness = form.fineness.get();
    input.condition = form.condition.get();
    const g = form.grams.value.trim();
    input.grams = g === '' ? null : Number(g.replace(',', '.'));
  } else if (m.kind === 'gem') {
    Object.assign(input, { sizeBand: form.sizeBand.get(), certificate: form.certificate.get(), treatment: form.treatment.get(), origin: form.origin.get(), mounting: form.mounting.get() });
  }
  return input;
}

// ── graphics ──
const LEVEL_FILL = ['#4a4a4a', '#8a6a35', '#d4b483'];

/** Half-circle gauge with three zones and a needle on the current level. */
function arcGauge(level) {
  const idx = LEVELS.indexOf(level);
  const zones = LEVELS.map((l, i) => svg('path', {
    d: arcPath(100, 104, 78, 178 - i * 60, 122 - i * 60), fill: 'none', 'stroke-width': i === idx ? 20 : 14,
    stroke: LEVEL_FILL[i], 'stroke-linecap': 'butt', opacity: i === idx ? 1 : 0.55 }));
  const [nx, ny] = polar(100, 104, 62, 150 - idx * 60);
  return svg('svg', { class: 'gfx', viewBox: '0 0 200 124', role: 'img', 'aria-label': `Certeza: ${T[`certainty_${level}`]}` },
    ...zones,
    svg('line', { x1: 100, y1: 104, x2: nx.toFixed(2), y2: ny.toFixed(2), stroke: '#f8f6f1', 'stroke-width': 3, 'stroke-linecap': 'round' }),
    svg('circle', { cx: 100, cy: 104, r: 7, fill: '#f8f6f1' }),
    svg('text', { x: 22, y: 122, 'font-size': 9, 'text-anchor': 'middle' }, '1'),
    svg('text', { x: 178, y: 122, 'font-size': 9, 'text-anchor': 'middle' }, '3'));
}

/** Ring showing a share of 100. */
function donut(pct, label) {
  const r = 36;
  const c = 2 * Math.PI * r;
  return svg('svg', { class: 'gfx', viewBox: '0 0 100 100', role: 'img', 'aria-label': `${label} ${pct}%` },
    svg('circle', { cx: 50, cy: 50, r, fill: 'none', stroke: '#2a2a2a', 'stroke-width': 12 }),
    svg('circle', { cx: 50, cy: 50, r, fill: 'none', stroke: '#d4b483', 'stroke-width': 12, 'stroke-dasharray': `${((pct / 100) * c).toFixed(2)} ${c.toFixed(2)}`, transform: 'rotate(-90 50 50)' }),
    svg('text', { x: 50, y: 56, 'font-size': 17, 'text-anchor': 'middle', class: 't-text' }, `${pct}%`));
}

/** 24 parts, `k` of them gold: the karat scale. */
function karatScale(k) {
  const rects = Array.from({ length: 24 }, (_, i) => svg('rect', { x: i * 10, y: 0, width: 8, height: 22, rx: 2, fill: i < k ? '#d4b483' : '#2a2a2a' }));
  return el('div', { class: 'karats' },
    svg('svg', { class: 'gfx', viewBox: '0 0 238 22', role: 'img', 'aria-label': `${k} de 24 partes` }, ...rects),
    el('p', { class: 'small' }, `${k} de 24 partes son oro puro: por eso se dice ${k} quilates.`));
}

/** Where to look for a hallmark: inside a ring, on a clasp. Schematic, not to scale. */
function hallmarkDiagram() {
  return svg('svg', { class: 'gfx', viewBox: '0 0 320 132', role: 'img', 'aria-label': 'Dónde buscar el sello: en el interior del anillo y en el cierre' },
    svg('circle', { cx: 78, cy: 58, r: 40, fill: 'none', stroke: '#d4b483', 'stroke-width': 12 }),
    svg('text', { x: 78, y: 63, 'font-size': 15, 'text-anchor': 'middle', class: 't-gold' }, '750'),
    svg('line', { x1: 78, y1: 74, x2: 78, y2: 104, stroke: '#a8a5a0', 'stroke-dasharray': '3 3' }),
    svg('text', { x: 78, y: 122, 'font-size': 12, 'text-anchor': 'middle' }, 'Interior del anillo'),
    svg('circle', { cx: 196, cy: 56, r: 11, fill: 'none', stroke: '#d4b483', 'stroke-width': 4 }),
    svg('rect', { x: 205, y: 42, width: 84, height: 28, rx: 14, fill: 'none', stroke: '#d4b483', 'stroke-width': 4 }),
    svg('text', { x: 247, y: 61, 'font-size': 14, 'text-anchor': 'middle', class: 't-gold' }, '750'),
    svg('line', { x1: 247, y1: 74, x2: 247, y2: 104, stroke: '#a8a5a0', 'stroke-dasharray': '3 3' }),
    svg('text', { x: 247, y: 122, 'font-size': 12, 'text-anchor': 'middle' }, 'Cierre'));
}

/** The four steps of a reading. */
function flow() {
  const steps = ['Material', 'Sello o certificado', 'Certeza', 'Revisión en persona'];
  const x = (i) => 70 + i * 167;
  return svg('svg', { class: 'gfx flow', viewBox: '0 0 640 100', role: 'img', 'aria-label': 'Cómo lee Quilate: material, sello o certificado, certeza, revisión en persona' },
    ...steps.slice(1).map((_, i) => svg('line', { x1: x(i) + 24, y1: 34, x2: x(i + 1) - 24, y2: 34, stroke: '#a8864a', 'stroke-width': 2 })),
    ...steps.flatMap((label, i) => [
      svg('circle', { cx: x(i), cy: 34, r: 22, fill: i === 3 ? '#d4b483' : '#111', stroke: '#d4b483', 'stroke-width': 2 }),
      svg('text', { x: x(i), y: 40, 'font-size': 18, 'text-anchor': 'middle', class: i === 3 ? '' : 't-gold', fill: i === 3 ? '#0a0a0a' : null }, String(i + 1)),
      svg('text', { x: x(i), y: 82, 'font-size': 17, 'text-anchor': 'middle', class: 't-text' }, label)]));
}

// ── the graphic report ──
function gauge(r) {
  const idx = LEVELS.indexOf(r.certainty.level);
  return el('section', { class: 'gcard' },
    el('h3', {}, 'Qué tan segura es la lectura'),
    el('div', { style: 'max-width:300px;margin:0 auto;width:100%' }, arcGauge(r.certainty.level)),
    el('div', { class: 'gauge', role: 'img', 'aria-label': `Certeza: ${r.certainty.label}` },
      LEVELS.map((l, i) => el('div', { class: `seg${i <= idx ? ' on' : ''}${i === idx ? ' now' : ''}` }, el('span', {}, T[`certainty_${l}`])))),
    el('p', { class: 'small' }, LEVEL_WHY[r.certainty.level]),
    r.certainty.downgraded ? el('p', { class: 'small' }, 'Sin un sello legible o un certificado, Quilate nunca marca una lectura como documentada.') : null);
}

function evidence(input, r) {
  const rows = [];
  if (state.material.kind === 'metal') {
    rows.push(['Sello legible', Boolean(HALLMARKS[input.fineness])]);
    rows.push(['Peso indicado', Boolean(input.grams)]);
  } else if (state.material.kind === 'gem') {
    rows.push(['Certificado de laboratorio', input.certificate === 'laboratorio']);
    rows.push(['Tratamiento declarado', input.treatment !== 'no_se']);
    rows.push(['Origen conocido', input.origin === 'si']);
    rows.push(['Tamaño indicado', input.sizeBand !== 'no_se']);
  } else {
    rows.push(['Material identificado', false]);
  }
  return el('section', { class: 'gcard' },
    el('h3', {}, 'Qué respalda la lectura'),
    el('ul', { class: 'evid' }, rows.map(([label, ok]) => el('li', { class: ok ? 'ok' : 'no' }, el('i', { 'aria-hidden': 'true' }, ok ? '✓' : '–'), el('span', {}, label), el('small', {}, ok ? 'Lo tienes' : 'Falta')))));
}

function purity(input, r) {
  const h = HALLMARKS[input.fineness];
  if (!h || h.material !== state.material.key) return null;
  const pct = Math.round(h.purity * 1000) / 10;
  const metal = state.material.name.toLowerCase();
  const karats = state.material.key === 'oro' ? ` · ${KARATS(input.fineness)} quilates` : '';
  const parts = [
    el('h3', {}, 'De qué está hecho el metal'),
    el('div', { class: 'gfx-row' },
      donut(pct, `${metal} puro`),
      el('div', { style: 'display:grid;gap:8px;min-width:0' },
        el('div', { class: 'bar', role: 'img', 'aria-label': `${pct}% ${metal} puro` },
          el('div', { class: 'bar-fill', style: `width:${pct}%` }, el('span', {}, `${metal} puro`)),
          el('div', { class: 'bar-rest' }, el('span', {}, 'aleación'))),
        el('p', { class: 'small' }, `Sello ${input.fineness}: ${input.fineness} de cada 1000 partes son ${metal} puro${karats}. El resto es la aleación que le da dureza.`))),
    state.material.key === 'oro' ? karatScale(KARATS(input.fineness)) : null,
  ];
  if (r.pureMetalGrams !== null) {
    const total = input.grams;
    const share = Math.max(2, Math.min(100, (r.pureMetalGrams / total) * 100));
    parts.push(
      el('div', { class: 'bar' },
        el('div', { class: 'bar-fill', style: `width:${share}%` }, el('span', {}, `${r.pureMetalGrams} g`)),
        el('div', { class: 'bar-rest' }, el('span', {}, `${Math.round((total - r.pureMetalGrams) * 100) / 100} g`))),
      el('p', { class: 'small' }, `De ${total} g en total, ${r.pureMetalGrams} g son ${metal} puro. Es el contenido de metal, no un precio.`));
  }
  return el('section', { class: 'gcard' }, parts);
}

// ── free report: the reading, on paper or as a PDF, made on this device (nothing is sent or stored) ──
const ANSWER_LABEL = {
  condition: { entera: 'Entera', danada: 'Dañada', fragmentos: 'Fragmentos' },
  sizeBand: { menos_05: 'Menos de 0.5 ct', '05_1': '0.5 a 1 ct', '1_2': '1 a 2 ct', mas_2: 'Más de 2 ct', no_se: 'No sé' },
  certificate: { ninguno: 'No tiene', laboratorio: 'Sí tiene' },
  treatment: { si: 'Sí', no: 'No', no_se: 'No sé' },
  origin: { si: 'Sí', no: 'No' },
  mounting: { montada: 'Montada', suelta: 'Suelta' },
};
const label = (field, v) => ANSWER_LABEL[field]?.[v] ?? v;

/** The answers the person gave, as [question, answer] pairs, for the printed report. */
function answers(input) {
  const rows = [['Material', state.material.name]];
  if (state.material.kind === 'metal') {
    const f = input.fineness;
    rows.push(['Sello (ley)', f === 'sin_sello' ? 'Sin sello' : f === 'no_se' ? 'No sé' : f]);
    rows.push(['Peso', input.grams ? `${input.grams} g` : 'No indicado']);
    rows.push(['Estado', label('condition', input.condition)]);
  } else if (state.material.kind === 'gem') {
    rows.push(['Tamaño', label('sizeBand', input.sizeBand)], ['Certificado de laboratorio', label('certificate', input.certificate)],
      ['Tratamiento declarado', label('treatment', input.treatment)], ['Origen conocido', label('origin', input.origin)], ['Montada o suelta', label('mounting', input.mounting)]);
  }
  return rows;
}

const printHead = (input) => el('div', { class: 'print-only print-head' },
  el('p', { class: 'eyebrow' }, 'Panama Treasures · Quilate'),
  el('h1', {}, 'Tu reporte de lectura'),
  el('p', { class: 'small' }, `Preliminar · ${new Date().toLocaleDateString('es-PA', { day: 'numeric', month: 'long', year: 'numeric' })}`),
  el('dl', { class: 'answers' }, answers(input).flatMap(([q, a]) => [el('dt', {}, q), el('dd', {}, a)])));

const printFoot = () => el('p', { class: 'print-only small print-foot' },
  'Lectura preliminar hecha con lo que la persona respondió, sin ver la pieza. No es un avalúo ni una oferta de compra. Los precios solo se dan en el local. Daniel la confirma con la pieza en la mano. panamatreasures.com');

const SHARE_URL = 'https://panamatreasures.com/api/go/whatsapp'; // the site's own redirect: it holds the shop number and logs only the click
const shareMessage = (input, r) => ['Hola Daniel, te comparto una pieza desde Quilate.',
  ...answers(input).map(([q, a]) => `${q}: ${a}`), `Lectura preliminar: ${T[`certainty_${r.certainty.level}`] ?? ''}`.trim()].join('\n');

const download = (input, r) => el('div', { class: 'gcard download no-print' },
  el('h3', {}, 'Comparte tu mercancía'),
  el('p', { class: 'small' }, 'Mándale a Daniel lo que tienes y te responderemos. Tu reporte es gratis: descárgalo o envíalo por WhatsApp. Lo armamos en tu dispositivo y no se guarda nada.'),
  el('div', { class: 'actions' },
    el('a', { class: 'btn primary', href: `${SHARE_URL}?channel=sell-to-us&msg=${encodeURIComponent(shareMessage(input, r))}`, target: '_blank', rel: 'noopener noreferrer' }, 'Compartir con Daniel'),
    el('button', { type: 'button', class: 'btn', onclick: () => window.print() }, 'Descargar reporte gratis (PDF)')),
  el('p', { class: 'hint' }, 'Los precios solo se dan en el local. Para el PDF se abre la ventana de impresión: elige «Guardar como PDF».'));

function evaluate() {
  if (!state.material) { report.replaceChildren(placeholder()); return; }
  const input = currentInput();
  let r;
  try {
    r = evaluateQuilate(input, RUBRIC);
  } catch (err) {
    report.replaceChildren(el('p', { class: 'error', role: 'alert' }, err.field ? `${err.message}.` : 'Revisa los datos: no se pudo calcular esa lectura.'));
    return;
  }
  report.replaceChildren(
    printHead(input),
    el('div', { class: 'report-head' },
      el('p', { class: 'eyebrow' }, 'Lectura preliminar'),
      el('h2', {}, r.material.name),
      el('p', { class: 'small no-print' }, 'Se actualiza mientras respondes.')),
    download(input, r),
    gauge(r), purity(input, r), evidence(input, r),
    el('section', { class: 'gcard' }, el('h3', {}, 'En palabras'), el('p', {}, r.reading), list('Qué define su valor', r.valueBullets)),
    el('section', { class: 'gcard' }, list(`Qué mirará ${r.reviewer.name} en tu pieza`, r.checks), list('Si pasas por el local, trae', r.bring), el('p', { class: 'quote' }, r.reviewer.line)),
    el('p', { class: 'small' }, r.limits, ' Los precios solo se dan en el local.'),
    el('p', { class: 'small no-print' }, 'Aquí no se guarda nada: si compartes por WhatsApp, el mensaje lo envías tú.'),
    printFoot());
}

const placeholder = () => el('div', { class: 'gcard empty' },
  el('p', { class: 'eyebrow' }, 'Tu lectura'),
  el('p', {}, 'Elige de qué crees que está hecha tu pieza. La lectura aparece aquí y cambia con cada respuesta.'),
  el('div', { class: 'gauge ghost' }, LEVELS.map((l) => el('div', { class: 'seg' }, el('span', {}, T[`certainty_${l}`])))));

// ── the teaching part ──
function learn() {
  const rows = Object.entries(HALLMARKS).map(([f, h]) => {
    const pct = Math.round(h.purity * 1000) / 10;
    const metal = RUBRIC.materials.find((m) => m.key === h.material)?.name ?? h.material;
    return el('tr', {},
      el('td', {}, f), el('td', {}, metal), el('td', {}, h.material === 'oro' ? `${KARATS(f)} k` : '—'),
      el('td', { class: 'bar-cell' }, el('div', { class: 'mini' }, el('div', { style: `width:${pct}%` })), el('span', {}, `${pct} %`)));
  });
  return el('section', { class: 'learn' },
    el('p', { class: 'eyebrow' }, 'Aprende'),
    el('h2', {}, 'Cómo se lee una pieza de joyería'),
    el('div', { class: 'gcard' }, el('h3', {}, 'Los cuatro pasos de una lectura'), flow()),
    el('div', { class: 'learn-grid' },
      el('article', { class: 'gcard' },
        el('h3', {}, '1. El sello dice la ley'),
        el('p', { class: 'small' }, 'Un sello es un número grabado, normalmente en el cierre o en el interior del anillo. Indica cuántas partes de cada 1000 son metal puro.'),
        hallmarkDiagram(),
        el('div', { style: 'overflow-x:auto' }, el('table', { class: 'tbl' }, el('thead', {}, el('tr', {}, ['Sello', 'Metal', 'Quilates', 'Metal puro'].map((h) => el('th', {}, h)))), el('tbody', {}, rows)))),
      el('article', { class: 'gcard' },
        el('h3', {}, '2. La certeza se gana con papeles'),
        el('p', { class: 'small' }, 'La lectura tiene tres niveles. Para llegar al más alto necesita algo escrito o grabado en la pieza.'),
        el('ul', { class: 'evid' }, LEVELS.slice().reverse().map((l) => el('li', {}, el('i', { 'aria-hidden': 'true' }, l === 'documentada' ? '3' : l === 'probable' ? '2' : '1'), el('span', {}, T[`certainty_${l}`]), el('small', {}, LEVEL_WHY[l]))))),
      el('article', { class: 'gcard' },
        el('h3', {}, '3. Piedras: tratamiento y laboratorio'),
        el('p', { class: 'small' }, 'Los tratamientos, como el aceite en las esmeraldas o el calor en los zafiros, son comunes y aceptados. Lo que importa es que se digan.'),
        el('p', { class: 'small' }, 'Distinguir un diamante natural de uno de laboratorio puede requerir un laboratorio. Si hace falta, Daniel te lo dirá.')),
      el('article', { class: 'gcard' },
        el('h3', {}, '4. Es una lectura, no un precio'),
        el('p', { class: 'small' }, 'Quilate dice de qué está hecha tu pieza. Buril dice por qué vale más que eso. Ninguna de las dos da precios ni es un avalúo: los precios solo se dan en el local.'))));
}

app.replaceChildren(
  ribbon('Vista previa · borrador de textos pendiente de aprobación de Daniel y Dario · no se guarda nada'),
  el('main', { class: 'wrap wide' },
    el('header', { style: 'display:grid;gap:12px' },
      el('p', { class: 'eyebrow' }, 'Panama Treasures · Quilate'),
      el('h1', {}, 'El escritorio de Daniel'),
      el('p', { class: 'lede' }, '¿No tienes tiempo de pasarte por el local? Compártenos tu mercancía y te responderemos. Cuéntale a Daniel qué tienes: él la mira desde su escritorio y te dice qué ve.'),
      el('p', { class: 'small' }, 'Los precios solo se dan en el local.')),
    el('div', { class: 'split' },
      el('div', { class: 'card' }, el('div', { class: 'field', role: 'group' }, el('p', { class: 'label' }, '¿De qué crees que está hecha tu pieza?'), tiles), dynamic),
      report),
    learn()));
evaluate();
