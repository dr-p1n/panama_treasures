// Arcade: the two screens of the game admin (Juegos, Tablas por campaña). Panels with sub-panels that open under the row they belong to.
// The server decides everything that matters (roles, who is #1, the campaign being over, one award per launch, one live launch per game); these screens
// guide the person and show what the server answered. Texts are Spanish DRAFTS until Julio approves them. Player names and e-mails use textContent only.
import { api, el, fold, toast } from './dom.js';
import { formatWhen } from './format.js';
import { RUN_STATUS_LABEL, gameFieldErrors } from './game-format.js';
import { usd } from './loyalty-format.js';

const BASE = '/admin/api/game';
const NS = 'http://www.w3.org/2000/svg';
const when = (ms) => formatWhen(ms);
const put = (node, ...kids) => node.replaceChildren(...kids.flat().filter((k) => k != null && k !== false)); // replaceChildren(null) would write the word "null"
const errLine = (text) => el('p', { class: 'field-error', role: 'alert' }, text);
const n0 = (n) => Number(n).toLocaleString('en-US');
const mmss = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
const dateFmt = (ms, opts) => new Date(ms).toLocaleDateString('es-PA', { timeZone: 'America/Panama', ...opts });
const longDate = (ms) => dateFmt(ms, { day: 'numeric', month: 'long', year: 'numeric' }); // "13 de diciembre de 2026"
const dayMonth = (ms) => dateFmt(ms, { day: 'numeric', month: 'long' }); // "13 de diciembre"
/** "20 nov – 13 dic 2026" for the options of a campaign list. */
function rangeText(startsAt, endsAt) {
  const short = (ms, year) => dateFmt(ms, { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) }).replace(/\./g, '');
  if (startsAt != null && endsAt != null) return `${short(startsAt)} – ${short(endsAt, true)}`;
  if (endsAt != null) return `hasta ${short(endsAt, true)}`;
  if (startsAt != null) return `desde ${short(startsAt, true)}`;
  return 'sin fechas';
}
const listY = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`);

/** A refused field (400 with `fields`) gets its own line under the input; anything else is a toast. */
function showError(e, slots, inputs = {}) {
  for (const p of Object.values(slots)) p.textContent = '';
  for (const i of Object.values(inputs)) i?.removeAttribute?.('aria-invalid');
  if (e.data?.fields) {
    const msgs = gameFieldErrors(e.data.fields);
    for (const [k, m] of Object.entries(msgs)) { if (slots[k]) slots[k].textContent = m; inputs[k]?.setAttribute?.('aria-invalid', 'true'); }
    Object.keys(msgs).map((k) => inputs[k]).find(Boolean)?.focus?.();
    if (!Object.keys(msgs).some((k) => slots[k])) toast(e.message, { tone: 'error' });
  } else toast(e.message, { tone: 'error' });
}

/** What a skin looks like, as a tiny SVG built with attributes only (the CSP forbids inline style): sky, ground, drifting particles. */
function skinPreview(c) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 120 80'); svg.setAttribute('class', 'gm-prev'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', `Vista previa de ${c.label}`);
  const add = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); svg.append(n); };
  add('rect', { x: 0, y: 0, width: 120, height: 80, rx: 8, fill: c.bg });
  add('rect', { x: 0, y: 70, width: 120, height: 10, fill: c.ground });
  const dots = [[12, 14], [30, 40], [48, 10], [66, 30], [84, 16], [102, 44], [20, 58], [92, 60], [58, 52]];
  dots.forEach(([x, y], i) => add('circle', { cx: x, cy: y, r: 1.6 + (i % 3) * 0.5, fill: c.parts[i % c.parts.length], 'fill-opacity': c.partAlpha }));
  add('circle', { cx: 40, cy: 44, r: 8, fill: '#D9B44A' }); // Nugget, always gold
  return svg;
}

// ───────────────────────────── Juegos (owner) ─────────────────────────────
export function renderGameLaunches(body) {
  const box = el('div', {}, el('p', { class: 'muted' }, 'Cargando…'));
  body.replaceChildren(box);

  async function load() {
    try { draw(await api(`${BASE}/games`)); } catch (e) { box.replaceChildren(el('p', { class: 'notice error' }, e.message)); }
  }

  const themeSelect = (d, current) => el('select', {}, ...d.themes.filter((t) => t.valid).map((t) => el('option', { value: t.id, selected: t.id === current }, t.name)));

  function draw(d) {
    put(box,
      ...d.games.map((g) => gameCard(g, d)),
      prizeGiftCard(d.prizeGift),
      el('section', { class: 'card' }, el('h2', {}, '¿Un juego nuevo?'), el('p', { class: 'muted' }, 'Cuando se instale un juego nuevo, aparece aquí para lanzarlo en una campaña.')));
  }

  /** The owner decides, here and not in code, whether the #1 of a launch also gets a gold bar and for how much. Off until turned on. */
  function prizeGiftCard(pg) {
    const on = el('input', { type: 'checkbox', checked: !!pg?.enabled });
    const amount = el('input', { type: 'text', inputmode: 'numeric', maxlength: '6', autocomplete: 'off', placeholder: 'Ej.: 250', value: pg?.amountCents ? String(pg.amountCents / 100) : '', 'aria-label': 'Monto del lingote (USD)' });
    const errs = { enabled: errLine(''), amountUsd: errLine('') };
    const save = el('button', { type: 'submit', class: 'btn primary' }, 'Guardar');
    const state = pg?.enabled && pg.amountCents ? `encendido, $${(pg.amountCents / 100).toLocaleString('en-US')}` : 'apagado';
    return el('section', { class: 'card' }, fold('prize-gift', `Lingote para el #1 · ${state}`, 'sect',
      el('p', { class: 'muted small' }, 'Al marcar al ganador como premiado, el sistema puede crear además un lingote en su billetera, con la vigencia que se fija en Lealtad → Ajustes.'),
      el('form', { class: 'panel', novalidate: true, onsubmit: async (ev) => {
        ev.preventDefault(); save.disabled = true;
        try { await api(`${BASE}/prize-gift`, { method: 'PUT', body: { enabled: on.checked, amountUsd: amount.value.trim() } }); toast('Guardado.'); load(); }
        catch (e) { showError(e, errs, { enabled: on, amountUsd: amount }); } finally { save.disabled = false; }
      } },
      el('label', { class: 'check' }, on, el('span', {}, 'El #1 de cada campaña gana un lingote')),
      el('label', { class: 'field' }, el('span', {}, 'Monto del lingote (USD, dólares enteros)'), amount, el('p', { class: 'hint' }, 'Apagado, el premio sigue siendo solo el texto de cada lanzamiento. Solo cuenta para los ganadores que se marquen después de guardar.'), errs.amountUsd), errs.enabled,
      el('div', { class: 'row' }, save))));
  }

  function gameCard(g, d) {
    const names = d.themes.filter((t) => t.valid).map((t) => t.name);
    const about = el('p', { class: 'muted' }, [g.blurb, names.length ? `Skins disponibles: ${listY(names)}.` : ''].filter(Boolean).join(' '));
    return g.live ? liveCard(g, d, about) : idleCard(g, d, about);
  }

  /** A game that is launched: what it is showing, and the two things the owner can do (change skin/prize, remove). */
  function liveCard(g, d, about) {
    const l = g.live;
    const theme = d.themes.find((t) => t.id === l.themeId);
    const sub = el('div', { class: 'gm-sub', hidden: true });
    const change = el('button', { type: 'button', class: 'btn', 'aria-expanded': 'false', onclick: () => {
      if (!sub.hidden) { sub.hidden = true; change.setAttribute('aria-expanded', 'false'); return; }
      sub.hidden = false; change.setAttribute('aria-expanded', 'true'); put(sub, changeForm(l, d));
    } }, 'Cambiar skin o premio');
    const remove = el('button', { type: 'button', class: 'btn danger', onclick: async () => {
      if (!globalThis.confirm(`¿Retirar «${g.name}» del arcade? Los clientes ya no lo verán. Las tablas y partidas quedan guardadas.`)) return;
      remove.disabled = true;
      try { draw(await api(`${BASE}/launch/remove`, { method: 'POST', body: { launchId: l.launchId } })); toast('Juego retirado del arcade.'); }
      catch (e) { toast(e.message, { tone: 'error' }); remove.disabled = false; }
    } }, 'Retirar del arcade');
    const until = l.campaign.endsAt != null ? ` · hasta el ${longDate(l.campaign.endsAt)}` : '';
    return el('section', { class: 'card' },
      el('div', { class: 'reg-head' }, el('h2', {}, g.name), el('span', { class: 'badge ok' }, 'En vivo')),
      about,
      el('div', { class: 'para' },
        el('p', {}, el('strong', {}, 'Lanzado en: '), `${l.campaign.title}${until}`),
        l.visible ? null : el('p', { class: 'notice' }, l.campaign.startsAt != null ? `Se verá desde el ${longDate(l.campaign.startsAt)}.` : 'Todavía no se ve en la tienda.'),
        theme?.config ? el('div', { class: 'gm-skin' }, skinPreview(theme.config), el('p', { class: 'muted small' }, `Skin: ${l.themeName} · Premio del #1: ${l.prize || 'sin premio'} · ${n0(l.players)} jugadores · ${n0(l.accepted)} partidas válidas`))
          : el('p', { class: 'muted small' }, `Skin: ${l.themeName} · Premio del #1: ${l.prize || 'sin premio'} · ${n0(l.players)} jugadores · ${n0(l.accepted)} partidas válidas`),
        el('p', { class: 'muted small' }, 'Se retira solo cuando termina la campaña. Las tablas y partidas quedan guardadas.')),
      el('div', { class: 'row' }, change, remove), sub);
  }

  /** Sub-panel of a live card: the skin and the prize. Only what changed is sent. */
  function changeForm(l, d) {
    const skin = themeSelect(d, l.themeId);
    const prize = el('input', { type: 'text', maxlength: '120', autocomplete: 'off', value: l.prize, placeholder: 'Ej.: un lingote de $50' });
    const errs = { themeId: errLine(''), prize: errLine('') };
    const save = el('button', { type: 'submit', class: 'btn primary' }, 'Guardar');
    return el('form', { class: 'panel', novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      const body = { launchId: l.launchId };
      if (skin.value !== l.themeId) body.themeId = skin.value;
      if (prize.value.trim() !== l.prize) body.prize = prize.value.trim();
      if (Object.keys(body).length === 1) { toast('No hay nada que cambiar.'); return; }
      save.disabled = true;
      try { draw(await api(`${BASE}/launch`, { method: 'PATCH', body })); toast('Cambios guardados.'); }
      catch (e) { showError(e, errs, { themeId: skin, prize }); save.disabled = false; }
    } },
    el('label', { class: 'field' }, el('span', {}, 'Skin'), skin, el('p', { class: 'hint' }, 'Las partidas que ya empezaron terminan con el skin con el que arrancaron.'), errs.themeId),
    el('label', { class: 'field' }, el('span', {}, 'Premio del #1 (opcional)'), prize, el('p', { class: 'hint' }, 'Si lo deja vacío, la tabla no promete ningún premio.'), errs.prize),
    el('div', { class: 'row' }, save));
  }

  /** A game that is not launched: pick the campaign, the skin and (optionally) the prize. */
  function idleCard(g, d, about) {
    const head = el('div', { class: 'reg-head' }, el('h2', {}, g.name), el('span', { class: 'badge off' }, 'No lanzado'));
    if (!d.campaigns.length) return el('section', { class: 'card' }, head, about, el('p', { class: 'notice' }, 'No hay campañas listas para lanzar un juego. Cree o publique una en Campañas.'));
    if (!d.themes.some((t) => t.valid)) return el('section', { class: 'card' }, head, about, el('p', { class: 'notice error' }, 'No hay ningún skin válido: el juego no tiene cómo dibujarse.'));
    const campaign = el('select', {}, ...d.campaigns.map((c) => el('option', { value: c.id }, `${c.title} · ${rangeText(c.startsAt, c.endsAt)}`)));
    const skin = themeSelect(d, null);
    const prize = el('input', { type: 'text', maxlength: '120', autocomplete: 'off', placeholder: 'Ej.: un lingote de $50' });
    const errs = { campaignId: errLine(''), themeId: errLine(''), prize: errLine('') };
    const go = el('button', { type: 'submit', class: 'btn primary' }, 'Lanzar en la campaña');
    return el('section', { class: 'card' }, head, about,
      el('form', { class: 'panel', novalidate: true, onsubmit: async (ev) => {
        ev.preventDefault();
        go.disabled = true;
        try { draw(await api(`${BASE}/launch`, { method: 'POST', body: { gameId: g.id, campaignId: campaign.value, themeId: skin.value, prize: prize.value.trim() } })); toast(`«${g.name}» ya está lanzado.`); }
        catch (e) { showError(e, errs, { campaignId: campaign, themeId: skin, prize }); go.disabled = false; }
      } },
      el('label', { class: 'field' }, el('span', {}, 'Campaña'), campaign, el('p', { class: 'hint' }, 'El juego se ve en el arcade desde que empieza la campaña y se retira solo cuando termina.'), errs.campaignId),
      el('label', { class: 'field' }, el('span', {}, 'Skin'), skin, errs.themeId),
      el('label', { class: 'field' }, el('span', {}, 'Premio del #1 (opcional)'), prize, el('p', { class: 'hint' }, 'Si lo deja vacío, la tabla no promete ningún premio.'), errs.prize),
      el('div', { class: 'row' }, go)));
  }

  load();
}

// ───────────────────────────── Tablas por campaña ─────────────────────────────
export function renderGameBoards(body, me) {
  const owner = me.role === 'owner';
  let selected = null; // launchId on screen
  const box = el('div', {}, el('p', { class: 'muted' }, 'Cargando…'));
  body.replaceChildren(box);

  const stats = el('div', { class: 'stats' });
  const slot = el('div', {});
  const stateText = (l) => (l.status === 'live' && !l.ended ? 'en vivo' : l.ended ? 'terminada' : 'retirada');

  async function load() {
    try {
      const { launches } = await api(`${BASE}/boards`);
      if (!launches.length) { put(box, el('section', { class: 'card' }, el('p', { class: 'muted' }, 'Todavía no se ha lanzado ningún juego. Cuando haya uno, su tabla aparece aquí.'))); return; }
      if (!launches.some((l) => l.launchId === selected)) selected = launches[0].launchId;
      const pick = el('select', { 'aria-label': 'Juego y campaña', onchange: () => { selected = Number(pick.value); loadBoard(); } },
        ...launches.map((l) => el('option', { value: String(l.launchId), selected: l.launchId === selected }, `${l.gameName} · ${l.campaignTitle} (${stateText(l)})`)));
      const select = el('label', { class: 'field' }, el('span', {}, 'Juego y campaña'), pick);
      put(box, el('section', { class: 'card' }, select, stats), slot);
      loadBoard();
    } catch (e) { box.replaceChildren(el('p', { class: 'notice error' }, e.message)); }
  }

  async function loadBoard() {
    const asked = selected;
    try {
      const d = await api(`${BASE}/board?launchId=${asked}`);
      if (asked !== selected) return; // the person picked another one while this loaded
      const stat = (label, value) => el('div', { class: 'stat' }, el('strong', {}, value), el('span', {}, label));
      put(stats, stat('jugadores con partidas válidas', n0(d.counts.players)), stat('partidas válidas', n0(d.counts.accepted)), stat('partidas descartadas', n0(d.counts.rejected)));
      put(slot, prizeCard(d),
        el('section', { class: 'card' }, el('h2', {}, 'Los 10 mejores'),
          el('p', { class: 'muted small' }, 'Cuenta la mejor partida de cada jugador en la campaña. Si hay empate, gana quien llegó primero. Los jugadores ven solo su nombre y la inicial del apellido.'),
          ...(d.players.length ? d.players.map((p) => playerRow(p, d)) : [el('p', { class: 'muted' }, 'Todavía no hay partidas válidas en esta campaña.')])));
    } catch (e) { put(slot, el('p', { class: 'notice error' }, e.message)); }
  }

  /** The prize of the #1: the text, who got it (if anyone), and what the owner can do. The browser never says who won: the server reads who is #1. */
  function prizeCard(d) {
    const head = el('h2', {}, 'Premio del #1');
    if (d.award) {
      const a = d.award;
      return el('section', { class: 'card' }, head, el('div', { class: 'reg-head' }, el('strong', {}, a.name || a.email || 'Jugador'), el('span', { class: 'badge ok' }, 'Premiado')),
        el('p', { class: 'muted small' }, [`Premio: ${a.prize}`, a.email, a.whatsapp ? `WhatsApp +${a.whatsapp}` : '', `marcado por ${a.awardedBy}, ${when(a.awardedAt)}`].filter(Boolean).join(' · ')));
    }
    const l = d.launch;
    const over = l.ended || l.status === 'removed';
    const pgOn = d.prizeGift?.enabled;
    const text = [d.prize ? `${d.prize}.` : pgOn ? '' : 'Sin premio definido: la tabla no promete nada.', pgOn ? `Además, el #1 recibe un lingote de ${usd(d.prizeGift.amountCents)} en su billetera.` : '',
      !over && l.endsAt != null ? `La campaña termina el ${dayMonth(l.endsAt)}; el premio se entrega con la campaña completa.` : ''].filter(Boolean).join(' ');
    const sub = el('div', { class: 'gm-sub', hidden: true });
    const buttons = [];
    if (owner) {
      const change = el('button', { type: 'button', class: 'btn', 'aria-expanded': 'false', onclick: () => {
        if (!sub.hidden) { sub.hidden = true; change.setAttribute('aria-expanded', 'false'); return; }
        sub.hidden = false; change.setAttribute('aria-expanded', 'true'); put(sub, prizeForm(d));
      } }, 'Cambiar premio');
      buttons.push(change);
      const top = d.players[0];
      if (d.awardable && top) {
        const go = el('button', { type: 'button', class: 'btn primary', onclick: async () => {
          if (!globalThis.confirm(`¿Marcar a ${top.name || top.publicName} como ganador de esta campaña? Queda a su nombre${d.prizeGift?.enabled ? ` y se crea su lingote de ${usd(d.prizeGift.amountCents)} en su billetera` : ''}, y no se puede deshacer. Antes de confirmar, revise sus partidas más abajo.`)) return;
          go.disabled = true;
          try { await api(`${BASE}/award`, { method: 'POST', body: { launchId: d.launch.launchId } }); toast('Ganador marcado como premiado.'); loadBoard(); }
          catch (e) { toast(e.message, { tone: 'error' }); go.disabled = false; }
        } }, 'Marcar como premiado');
        buttons.push(go);
      }
    }
    const top = d.players[0];
    return el('section', { class: 'card' }, head, el('p', { class: 'muted' }, text),
      d.awardable && top ? el('p', {}, `El #1 es ${top.name || top.publicName} con ${n0(top.bestScore)} puntos.`) : null,
      d.awardable && top && !owner ? el('p', { class: 'muted small' }, 'Un propietario marca al ganador como premiado.') : null,
      d.awardable && owner ? el('p', { class: 'hint' }, 'Antes de premiar, abra «Ver partidas» del #1 y descarte las que no le parezcan creíbles: el sistema acota las partidas imposibles, pero una persona decide.') : null,
      buttons.length ? el('div', { class: 'row' }, ...buttons) : null, sub);
  }

  function prizeForm(d) {
    const prize = el('input', { type: 'text', maxlength: '120', autocomplete: 'off', value: d.prize, placeholder: 'Ej.: un lingote de $50' });
    const errs = { prize: errLine('') };
    const save = el('button', { type: 'submit', class: 'btn primary' }, 'Guardar premio');
    return el('form', { class: 'panel', novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      if (prize.value.trim() === d.prize) { toast('No hay nada que cambiar.'); return; }
      save.disabled = true;
      try { await api(`${BASE}/launch`, { method: 'PATCH', body: { launchId: d.launch.launchId, prize: prize.value.trim() } }); toast('Premio guardado.'); loadBoard(); }
      catch (e) { showError(e, errs, { prize }); save.disabled = false; }
    } },
    el('label', { class: 'field' }, el('span', {}, 'Premio del #1'), prize, el('p', { class: 'hint' }, 'Si lo deja vacío, la tabla no promete ningún premio. Ya no se puede cambiar cuando alguien fue premiado.'), errs.prize),
    el('div', { class: 'row' }, save));
  }

  /** One player of the top 10, with the runs opened under the row. */
  function playerRow(p, d) {
    const sub = el('div', { class: 'gm-sub', hidden: true });
    const open = el('button', { type: 'button', class: 'btn sm', 'aria-expanded': 'false', onclick: async () => {
      if (!sub.hidden) { sub.hidden = true; open.setAttribute('aria-expanded', 'false'); open.textContent = 'Ver partidas'; return; }
      sub.hidden = false; open.setAttribute('aria-expanded', 'true'); open.textContent = 'Ocultar partidas';
      await loadRuns(sub, p, d);
    } }, 'Ver partidas');
    return el('div', { class: 'para' },
      el('div', { class: 'reg-head' }, el('strong', {}, `#${p.rank} ${p.name || p.publicName}`), el('span', { class: 'gm-score' }, `${n0(p.bestScore)} puntos`)),
      el('p', { class: 'muted small' }, [p.email, p.whatsapp ? `WhatsApp +${p.whatsapp}` : '', `${p.runs} partida(s) válida(s)`].filter(Boolean).join(' · ')),
      el('div', { class: 'row' }, open), sub);
  }

  async function loadRuns(sub, p, d) {
    put(sub, el('p', { class: 'muted' }, 'Cargando…'));
    try {
      const r = await api(`${BASE}/runs?launchId=${d.launch.launchId}&customerId=${p.customerId}`);
      const canDiscard = owner && !d.award;
      put(sub, ...(r.runs.length ? r.runs.map((run) => {
        const discard = canDiscard && run.status === 'accepted' ? el('button', { type: 'button', class: 'btn danger sm', onclick: async () => {
          if (!globalThis.confirm(`¿Descartar esta partida de ${n0(run.score)} puntos? Sale de la tabla.`)) return;
          try { await api(`${BASE}/runs/discard`, { method: 'POST', body: { runId: run.id } }); toast('Partida descartada.'); loadBoard(); } catch (e) { toast(e.message, { tone: 'error' }); }
        } }, 'Descartar') : null;
        return el('div', { class: 'gm-run' },
          el('div', { class: 'reg-head' }, el('strong', {}, `${n0(run.score)} puntos`), el('span', { class: `badge ${run.status === 'accepted' ? 'ok' : 'off'}` }, RUN_STATUS_LABEL[run.status])),
          el('p', { class: 'muted small' }, [when(run.startedAt), run.durationMs !== null ? `duró ${mmss(run.durationMs)}` : '', `plata ${run.silver} · oro ${run.gold} · diamante ${run.diamond}`].filter(Boolean).join(' · ')), discard);
      }) : [el('p', { class: 'muted' }, 'Sin partidas cerradas en esta campaña.')]));
    } catch (e) { put(sub, el('p', { class: 'notice error' }, e.message)); }
  }

  load();
}
