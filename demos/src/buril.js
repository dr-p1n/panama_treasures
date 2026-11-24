// Buril demo: a graphic evaluation that also teaches. The real engine (src/lib/arqueo/buril.ts) and the draft
// rubric run in the browser; the radar and the score track move as the visitor answers.
import { evaluateBuril } from '@arqueo/buril';
import { evaluateQuilate } from '@arqueo/quilate';
import { el, list, ribbon, svg, polar, shareMessage, reportCard, printHead, printFoot, chem, choices, group } from './ui.js';

const DATA = window.__DEMO__.buril; // { joyeria: { rubric, form }, reloj: { rubric, form } }
const QRUBRIC = window.__DEMO__.quilate; // the Quilate rubric: the lean gem tab reads stones with its engine
const OWNER = 'Dario'; // Buril is Dario's (he is the watchmaker); Quilate is Daniel's (the jeweler)
const CATS = [['joyeria', 'Joyería'], ['reloj', 'Reloj'], ['gema', 'Gema']];
const app = document.getElementById('app');

let category = 'joyeria';
let scores = {};
let signals = new Set();
const formHost = el('div', { class: 'card' });
const report = el('div', { class: 'report', 'aria-live': 'polite' });
const learnHost = el('div');

// This is Dario's workshop, not an appointment form: people share what they have and we answer; anything in person happens at the shop.
for (const cat of Object.values(DATA)) for (const k of Object.keys(cat.rubric.texts || {})) if (typeof cat.rubric.texts[k] === 'string') cat.rubric.texts[k] = cat.rubric.texts[k].replace(/en la cita/g, 'en el local');
for (const k of Object.keys(QRUBRIC.texts)) QRUBRIC.texts[k] = QRUBRIC.texts[k].replace(/en la cita/g, 'en el local').replace(/Daniel/g, OWNER);
for (const cat of Object.values(DATA)) cat.rubric.reviewerKey = 'dario'; // Buril's reviewer is Dario in every category
// Tier names without price language ("prima" read as a surcharge), and no sales line in the first tier's text. Approved by Julio on 2026-11-18;
// the draft rubric in the other worktree is untouched, so the real app needs the same change when Buril goes live.
const TIER_NAME = { 'Prima moderada': 'Con oficio', 'Prima alta': 'De oficio reconocido' };
const fixTier = (t) => { t.name = TIER_NAME[t.name] ?? t.name; t.description = t.description.replace(/ También compramos oro, y te explicamos cómo lo medimos\./, ''); };
for (const cat of Object.values(DATA)) { cat.rubric.tiers.forEach(fixTier); cat.form.tiers.forEach(fixTier); }

/** The person's answers as [question, answer] pairs: the category, each factor with the level they picked, and the signals they ticked. */
function answers() {
  const { form } = DATA[category];
  const rows = [['Categoría', CATS.find(([v]) => v === category)[1]],
    ...form.factors.map((f) => [f.name, `${scores[f.key]} de 5 · ${f.anchors[scores[f.key] - 1]}`])];
  const sig = form.signals.filter((s) => signals.has(s.key)).map((s) => s.label);
  if (sig.length) rows.push(['Señales', sig.join(', ')]);
  return rows;
}

const pctOf = (w) => Math.round(w * 100);

// ── graphics ──
/** Four-axis radar of the factor scores (1 to 5). Axes: up, right, down, left. */
function radar(form, rubric, result) {
  const cx = 170, cy = 140, R = 84;
  const axes = form.factors.map((f, i) => ({ f, deg: 90 - i * 90 }));
  const ring = (lvl) => axes.map((a) => polar(cx, cy, (R * lvl) / 5, a.deg).map((n) => n.toFixed(1)).join(',')).join(' ');
  const answered = axes.filter((a) => scores[a.f.key]);
  const pts = axes.map((a) => polar(cx, cy, (R * (scores[a.f.key] || 0)) / 5, a.deg).map((n) => n.toFixed(1)).join(',')).join(' ');
  const weight = (key) => pctOf(rubric.factors.find((f) => f.key === key).weight);
  const strongest = result?.drivers.strongest;
  const weakest = result?.drivers.weakest;
  const labelPos = [[cx, 18, 'middle'], [cx + R + 12, cy + 4, 'start'], [cx, cy + R + 28, 'middle'], [cx - R - 12, cy + 4, 'end']];
  return svg('svg', { class: 'gfx', viewBox: '0 0 340 290', role: 'img', 'aria-label': 'Radar de los cuatro factores' },
    ...[1, 2, 3, 4, 5].map((l) => svg('polygon', { points: ring(l), fill: 'none', stroke: l === 5 ? '#3a3a3a' : '#242424', 'stroke-width': 1 })),
    ...axes.map((a) => { const [x, y] = polar(cx, cy, R, a.deg); return svg('line', { x1: cx, y1: cy, x2: x.toFixed(1), y2: y.toFixed(1), stroke: '#2e2e2e' }); }),
    answered.length ? svg('polygon', { points: pts, fill: 'rgba(210,183,135,0.28)', stroke: '#d2b787', 'stroke-width': 2, 'stroke-linejoin': 'round' }) : null,
    ...axes.map((a) => { const s = scores[a.f.key]; if (!s) return null; const [x, y] = polar(cx, cy, (R * s) / 5, a.deg); return svg('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 4.5, fill: a.f.key === strongest ? '#f8f6f1' : '#d2b787', stroke: a.f.key === weakest ? '#e0826f' : 'none', 'stroke-width': 2 }); }),
    ...axes.map((a, i) => {
      const [x, y, anchor] = labelPos[i];
      return svg('text', { x, y, 'font-size': 12, 'text-anchor': anchor, class: 't-text' },
        svg('tspan', { x, dy: 0 }, a.f.name), svg('tspan', { x, dy: 13, 'font-size': 10, class: 't-gold' }, `pesa ${weight(a.f.key)} %`));
    }));
}

/** 0 to 1 track split into the four tiers, with a marker at the score (and the softened tier if it applies). */
function scoreTrack(rubric, result) {
  const tiers = [...rubric.tiers].sort((a, b) => a.sort - b.sort);
  const active = result?.meter.active;
  const zones = el('div', { class: 'zones', role: 'img', 'aria-label': result ? `Puntaje ${Math.round(result.score * 100)} de 100` : 'Escalones' },
    tiers.map((t, i) => el('div', { class: `zone${active === i + 1 ? ' on' : ''}`, style: `flex:${t.maxScore - t.minScore}` }, el('span', {}, t.name))));
  const track = el('div', { class: 'zone-track' });
  if (result) {
    track.append(el('div', { class: 'marker', style: `left:${(result.score * 100).toFixed(2)}%`, title: `Puntaje ${Math.round(result.score * 100)} de 100` }));
  }
  return el('div', { style: 'display:grid;gap:4px' }, zones, track,
    result ? el('p', { class: 'small' }, `Puntaje ${Math.round(result.score * 100)} de 100.${result.softened ? ` Estaba justo por encima del escalón «${result.rawTier.name}», así que se muestra el de abajo y puede subir con la pieza en mano.` : ''}`) : null);
}

function weightsBar(rubric, form) {
  return el('div', { class: 'weights', role: 'img', 'aria-label': 'Peso de cada factor' },
    form.factors.map((f) => { const w = rubric.factors.find((x) => x.key === f.key).weight; return el('div', { style: `flex:${w}` }, `${f.name} ${pctOf(w)} %`); }));
}

// ── form ──
function drawForm() {
  if (category === 'gema') return drawGemForm();
  const { form } = DATA[category];
  scores = {};
  signals = new Set();
  formHost.replaceChildren(
    ...form.factors.map((f) => el('fieldset', { style: 'border:0;margin:0;padding:0;display:grid;gap:8px' },
      el('legend', { style: 'font-family:Nunito,sans-serif;font-size:1.1rem;padding:0 0 8px' }, f.name),
      el('div', { class: 'anchors' }, f.anchors.map((label, i) => el('label', { class: 'anchor' },
        el('input', { type: 'radio', name: `f-${category}-${f.key}`, value: String(i + 1), onchange: () => { scores[f.key] = i + 1; evaluate(); } }),
        el('span', {}, label)))))),
    form.signals.length ? el('fieldset', { style: 'border:0;margin:0;padding:0;display:grid;gap:8px' },
      el('legend', { style: 'font-family:Nunito,sans-serif;font-size:1.1rem;padding:0 0 8px' }, 'Señales (opcional)'),
      el('div', { class: 'checks' }, form.signals.map((s) => el('label', { class: 'checkrow' },
        el('input', { type: 'checkbox', onchange: (e) => { if (e.target.checked) signals.add(s.key); else signals.delete(s.key); evaluate(); } }),
        el('span', {}, s.label))))) : null);
  evaluate();
  drawLearn();
}


// ── Gema (lean): identify a stone with Quilate's engine and rubric, in three questions ──
const GEM_SIZES = [['menos_05', 'Menos de 0.5 ct'], ['05_1', '0.5 a 1 ct'], ['1_2', '1 a 2 ct'], ['mas_2', 'Más de 2 ct'], ['no_se', 'No sé']];
const GEM_CERT = [['ninguno', 'No tiene'], ['laboratorio', 'Sí tiene']];
const GEM_TREAT = [['si', 'Sí'], ['no', 'No'], ['no_se', 'No sé']];
const GEM_LEVELS = ['por_identificar', 'probable', 'documentada'];
const GEM_LEVEL_WHY = {
  documentada: 'Hay un certificado de laboratorio que respalda la lectura.',
  probable: 'Todo apunta a esta piedra, pero ningún documento lo confirma.',
  por_identificar: 'Con lo que se sabe todavía no se puede decir qué piedra es. Se revisa en persona.',
};
const gemLabel = (opts, v) => (opts.find(([k]) => k === v) || [, v])[1];
const gem = { material: null, size: null, cert: null, treat: null };
const gemMaterials = () => QRUBRIC.materials.filter((m) => m.kind === 'gem' || m.key === 'no_se');

function gemInput() {
  return { material: gem.material.key, sizeBand: gem.size.get(), certificate: gem.cert.get(), treatment: gem.treat.get(), origin: 'no', mounting: 'suelta' };
}
function gemAnswers(input) {
  return [['Categoría', 'Gema'], ['Piedra', gem.material.name], ['Tamaño', gemLabel(GEM_SIZES, input.sizeBand)],
    ['Certificado de laboratorio', gemLabel(GEM_CERT, input.certificate)], ['Tratamiento declarado', gemLabel(GEM_TREAT, input.treatment)]];
}

function drawGemForm() {
  gem.material = null;
  const detail = el('div', { style: 'display:grid;gap:16px' });
  const pick = (key) => {
    gem.material = QRUBRIC.materials.find((m) => m.key === key);
    gem.cert = choices('gcert', GEM_CERT, 'ninguno', evaluate);
    gem.size = choices('gsize', GEM_SIZES, 'no_se', evaluate);
    gem.treat = choices('gtreat', GEM_TREAT, 'no_se', evaluate);
    detail.replaceChildren(
      group('Certificado de laboratorio', gem.cert.node, 'Un certificado es lo que más pesa para que la lectura sea «documentada».'),
      group('Tamaño', gem.size.node),
      group('¿Tiene algún tratamiento declarado?', gem.treat.node, 'Responde lo que sepas. «No sé» es una respuesta válida.'));
    evaluate();
  };
  formHost.replaceChildren(
    el('div', { class: 'field', role: 'group' }, el('p', { class: 'label' }, '¿Qué piedra crees que es?'),
      el('div', { class: 'tiles', role: 'radiogroup', 'aria-label': 'Piedra' }, gemMaterials().map((m) => el('label', { class: 'tile' },
        el('input', { type: 'radio', name: 'gem-material', value: m.key, onchange: () => pick(m.key) }),
        el('span', { class: 'tile-face' }, chem(m.key), el('b', {}, m.name), el('small', {}, m.key === 'no_se' ? 'Sin definir' : 'Piedra')))))),
    detail);
  evaluate();
  drawLearn();
}

function evaluateGem() {
  if (!gem.material) {
    report.replaceChildren(el('div', { class: 'gcard empty' }, el('p', { class: 'eyebrow' }, 'Tu lectura'),
      el('p', {}, 'Elige qué piedra crees que es. La lectura aparece aquí y cambia con cada respuesta.')));
    return;
  }
  const input = gemInput();
  let r;
  try { r = evaluateQuilate(input, QRUBRIC); } catch { report.replaceChildren(el('p', { class: 'error', role: 'alert' }, 'No se pudo calcular esa lectura. Revisa los datos.')); return; }
  const level = r.certainty.level;
  const idx = GEM_LEVELS.indexOf(level);
  const levelName = QRUBRIC.texts[`certainty_${level}`];
  report.replaceChildren(
    printHead('Buril · Gema', gemAnswers(input)),
    el('div', { class: 'report-head' }, el('p', { class: 'eyebrow' }, 'Lectura preliminar'), el('h2', {}, gem.material.name),
      el('p', { class: 'small no-print' }, 'Se actualiza mientras respondes.')),
    reportCard(shareMessage('Hola Dario, te comparto una gema desde Buril.', gemAnswers(input), `Lectura preliminar: ${levelName}`), OWNER),
    el('section', { class: 'gcard' },
      el('h3', {}, 'Qué tan segura es la identificación'),
      el('div', { class: 'gauge', role: 'img', 'aria-label': `Certeza: ${levelName}` },
        GEM_LEVELS.map((l, i) => el('div', { class: `seg${i <= idx ? ' on' : ''}${i === idx ? ' now' : ''}` }, el('span', {}, QRUBRIC.texts[`certainty_${l}`])))),
      el('p', { class: 'small' }, GEM_LEVEL_WHY[level])),
    el('section', { class: 'gcard' }, el('h3', {}, 'En palabras'), el('p', {}, r.reading), list('Si pasas por el local, trae', r.bring)),
    el('p', { class: 'small' }, 'Esta es una lectura breve de identificación, hecha sin ver la piedra: no es un avalúo ni dice cuánto vale. Solo la revisión en persona la confirma. Los precios solo se dan en el local.'),
    el('p', { class: 'small no-print' }, 'Aquí no se guarda nada: si compartes por WhatsApp, el mensaje lo envías tú.'),
    printFoot(OWNER));
}

function drawGemLearn() {
  learnHost.replaceChildren(el('section', { class: 'learn' },
    el('p', { class: 'eyebrow' }, 'Aprende'),
    el('h2', {}, 'Cómo se identifica una gema, en breve'),
    el('div', { class: 'learn-grid' },
      el('article', { class: 'gcard' }, el('h3', {}, '1. Cada piedra tiene su composición'),
        el('p', { class: 'small' }, 'El diamante es carbono; el rubí y el zafiro son corindón con trazas distintas; la esmeralda es berilo con cromo. Es lo que se confirma con instrumentos.')),
      el('article', { class: 'gcard' }, el('h3', {}, '2. La certeza se gana con papeles'),
        el('p', { class: 'small' }, 'Un certificado de laboratorio es lo que lleva la lectura al nivel más alto. Sin él, la lectura es «probable» como máximo.')),
      el('article', { class: 'gcard' }, el('h3', {}, '3. Es una lectura, no un precio'),
        el('p', { class: 'small' }, 'Esto solo ayuda a identificar la piedra. No da valor ni es un avalúo: los precios solo se dan en el local.')))));
}

// ── report ──
function evaluate() {
  if (category === 'gema') return evaluateGem();
  const { rubric, form } = DATA[category];
  const missing = form.factors.filter((f) => !scores[f.key]);
  if (missing.length) {
    report.replaceChildren(
      el('div', { class: 'report-head' }, el('p', { class: 'eyebrow' }, 'Tu lectura'), el('p', { class: 'small' }, `Responde los cuatro factores para ver el escalón. Faltan: ${missing.map((f) => f.name.toLowerCase()).join(', ')}.`)),
      el('section', { class: 'gcard' }, el('h3', {}, 'Los cuatro factores'), radar(form, rubric, null)),
      el('section', { class: 'gcard' }, el('h3', {}, 'Los escalones'), scoreTrack(rubric, null)));
    return;
  }
  let r;
  try {
    r = evaluateBuril({ category, scores: { ...scores }, signals: [...signals] }, rubric);
  } catch (err) {
    report.replaceChildren(el('p', { class: 'error', role: 'alert' }, 'No se pudo calcular esa lectura. Revisa los datos.'));
    return;
  }
  const tiers = form.tiers;
  report.replaceChildren(
    printHead('Buril', answers()),
    el('div', { class: 'report-head' },
      el('p', { class: 'eyebrow' }, 'Lectura preliminar'),
      el('h2', {}, r.tier.name),
      el('p', { class: 'small no-print' }, 'Se actualiza mientras respondes.')),
    reportCard(shareMessage('Hola Dario, te comparto una pieza desde Buril.', answers(), `Lectura preliminar: ${r.tier.name}`), OWNER),
    el('section', { class: 'gcard' },
      el('h3', {}, 'Dónde cae la pieza'),
      el('div', {},
        el('div', { class: 'meter', role: 'img', 'aria-label': `Escalón ${r.meter.active} de ${r.meter.steps}` }, tiers.map((t, i) => el('div', { class: i < r.meter.active ? 'on' : '' }))),
        el('div', { class: 'meter-labels' }, tiers.map((t, i) => el('span', { class: i === r.meter.active - 1 ? 'on' : '' }, t.name)))),
      scoreTrack(rubric, r),
      el('p', {}, r.tier.description)),
    el('section', { class: 'gcard' }, el('h3', {}, 'Qué pesó'), radar(form, rubric, r), list('', r.drivers.lines)),
    el('section', { class: 'gcard' }, el('h3', {}, 'En palabras'), el('p', {}, r.reading), list('Si pasas por el local, trae', r.bring), el('p', { class: 'quote' }, r.reviewer.line)),
    el('p', { class: 'small' }, r.limits, ' Los precios solo se dan en el local.'),
    el('p', { class: 'small no-print' }, 'Aquí no se guarda nada: si compartes por WhatsApp, el mensaje lo envías tú.'),
    printFoot(OWNER));
}

// ── the teaching part ──
function drawLearn() {
  if (category === 'gema') return drawGemLearn();
  const { rubric, form } = DATA[category];
  learnHost.replaceChildren(el('section', { class: 'learn' },
    el('p', { class: 'eyebrow' }, 'Aprende'),
    el('h2', {}, 'Cómo se lee el valor de una pieza'),
    el('div', { class: 'learn-grid' },
      el('article', { class: 'gcard' },
        el('h3', {}, '1. Cuatro factores, no todos pesan igual'),
        el('p', { class: 'small' }, 'El oficio es el que más pesa; la demanda del momento pesa menos porque cambia rápido.'),
        weightsBar(rubric, form)),
      el('article', { class: 'gcard' },
        el('h3', {}, '2. Cada factor, de 1 a 5'),
        ...form.factors.map((f) => el('div', { class: 'anch' }, el('b', {}, f.name), el('span', {}, `1 · ${f.anchors[0]}`), el('span', {}, `5 · ${f.anchors[f.anchors.length - 1]}`)))),
      el('article', { class: 'gcard' },
        el('h3', {}, '3. Cuatro escalones'),
        scoreTrack(rubric, null),
        ...form.tiers.map((t) => el('div', { class: 'anch' }, el('b', {}, t.name), el('span', {}, t.description)))),
      el('article', { class: 'gcard' },
        el('h3', {}, '4. Cuando hay duda, se baja un escalón'),
        el('p', { class: 'small' }, 'Si una lectura queda justo por encima de un escalón, la mostramos en el de abajo y decimos que puede subir con la pieza en mano.'),
        el('p', { class: 'small' }, 'Buril no da precios, no es un avalúo y no es una propuesta de compra: los precios solo se dan en el local.')))));
}

const tabs = el('div', { class: 'tabs no-print', role: 'group', 'aria-label': 'Categoría' },
  CATS.map(([v, l]) => el('button', { type: 'button', class: 'tab', 'aria-pressed': String(v === category), onclick: (e) => {
    category = v;
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
    drawForm();
  } }, l)));

drawForm();
app.replaceChildren(
  ribbon('Vista previa · borrador de textos pendiente de aprobación de Daniel y Dario · no se guarda nada'),
  el('main', { class: 'wrap wide' },
    el('header', { style: 'display:grid;gap:12px' },
      el('p', { class: 'eyebrow' }, 'Panama Treasures · Buril'),
      el('h1', {}, 'El workshop de Dario'),
      el('p', { class: 'lede' }, '¿No tienes tiempo de pasarte por el local? Compártenos tu mercancía y te responderemos. En el workshop, Dario mide cuánto oficio tiene tu pieza, qué tan exclusiva es, cuánto se pregunta por ella hoy y qué historia lleva. Si es una gema, usa la pestaña Gema: una lectura breve para identificarla.'),
      el('p', { class: 'small' }, 'Los precios solo se dan en el local.')),
    tabs,
    el('div', { class: 'split' }, formHost, report),
    learnHost));
