// Campañas > Resultados (owner only): the log of every campaign (also the finished and archived ones) with its sales, spend and ROAS, and for
// one campaign: the spend lines (add, edit, delete), the ROAS by channel, the attributed sales (to confirm or correct) and, apart, the other
// sales of the period as a reference. Money is read from /admin/api/campaign-results, which only the owner may call. Texts are DRAFTS.
import { api, el, toast } from './dom.js';
import { fieldErrors, formatWhen } from './format.js';
import { PHASE_TONE } from './campaigns-format.js';
import { askConfirm } from './confirm-dialog.js';
import { askSale } from './sale-prompt.js';
import { subClosed, subOpened } from './back.js';
import {
  CHANNELS, CHANNEL_LABEL, LOG_TEXT as T, amountFromText, dayText, moneyEventText, pendingText, phaseText, roasMeaning, roasText, salesText, todayPanama, usd, windowText,
} from './campaign-log-format.js';

const tile = (label, value, note) => el('div', { class: 'stat' }, el('strong', {}, value), el('span', { class: 'muted small' }, label), note ? el('span', { class: 'hint' }, note) : null);
const badgeTone = (c) => (PHASE_TONE[c.phase] === 'ok' ? 'ok' : PHASE_TONE[c.phase] === 'warn' ? 'warn' : '');

export async function renderCampaignLog(root) {
  const body = el('div', {});
  root.replaceChildren(body);

  async function showList() {
    subClosed();
    body.replaceChildren(el('p', { class: 'muted' }, 'Cargando…'));
    let data;
    try { data = await api('/admin/api/campaign-results'); } catch (err) { body.replaceChildren(el('p', { class: 'notice error' }, err.message)); return; }
    const t = data.totals;
    body.replaceChildren(
      el('p', { class: 'muted small' }, T.intro),
      el('section', { class: 'card' },
        el('h2', {}, 'Total de todas las campañas'),
        el('div', { class: 'stats' },
          tile('Ventas atribuidas', String(t.sales), pendingText(t.pending)), tile('Ingreso atribuido', usd(t.revenueUsd)),
          tile('Gasto', usd(t.spendUsd)), tile('ROAS', roasText(t.roas, t.roasState), roasMeaning(t.roas))),
        el('p', { class: 'hint' }, T.roasHelp)),
      data.campaigns.length
        ? el('ul', { class: 'records' }, data.campaigns.map((c) => el('li', {}, el('button', { type: 'button', class: 'record log-row', onclick: () => showOne(c.id) },
          el('span', { class: 'record-label' },
            el('strong', {}, c.titleEs || c.titleEn || c.slug),
            el('span', { class: 'muted small' }, ` · ${windowText(c)}`),
            el('span', { class: 'log-metrics small' },
              el('span', {}, `${salesText(c.sales)} · ${usd(c.revenueUsd)}`),
              el('span', {}, `Gasto ${usd(c.spendUsd)}`),
              el('span', {}, `ROAS ${roasText(c.roas, c.roasState)}`),
              el('span', {}, `${c.registrations} registro(s) del formulario`),
              el('span', {}, `${c.clicks} clic(s) a WhatsApp`),
              c.other ? el('span', { class: 'muted' }, `Otras ventas del periodo: ${c.other.sales} (${usd(c.other.revenueUsd)})`) : null)),
          c.pending ? el('span', { class: 'badge warn' }, pendingText(c.pending)) : null,
          el('span', { class: `badge ${badgeTone(c)}` }, phaseText(c))))))
        : el('p', { class: 'muted' }, T.empty));
  }

  async function showOne(id, { keepScroll = false } = {}) {
    const y = keepScroll ? window.scrollY : 0;
    if (body.isConnected) subOpened(showList);
    body.replaceChildren(el('p', { class: 'muted' }, 'Cargando…'));
    let d;
    try { d = await api(`/admin/api/campaign-results/${encodeURIComponent(id)}`); } catch (err) { body.replaceChildren(el('p', { class: 'notice error' }, err.message)); return; }
    const m = d.metrics;
    const c = d.campaign;
    const reload = () => showOne(id, { keepScroll: true });

    // ── spend lines ──
    const spendForm = (line, onDone) => {
      const date = el('input', { type: 'date', value: line?.spentOn || todayPanama(d.now), 'aria-label': 'Fecha' });
      const channel = el('select', { 'aria-label': 'Canal' }, CHANNELS.map((ch) => el('option', { value: ch, selected: (line?.channel || 'meta') === ch }, CHANNEL_LABEL[ch])));
      const amount = el('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '0.00', value: line ? String(line.amountUsd) : '', 'aria-label': 'Monto en dólares' });
      const note = el('input', { type: 'text', maxlength: '200', placeholder: 'Nota (opcional)', value: line?.note || '', 'aria-label': 'Nota' });
      const err = el('p', { class: 'field-error', role: 'alert' });
      return el('form', { class: 'spend-form', novalidate: true, onsubmit: async (ev) => {
        ev.preventDefault();
        err.textContent = '';
        const n = amountFromText(amount.value);
        if (Number.isNaN(n)) { err.textContent = 'Escriba el monto en dólares, mayor que cero y con hasta dos decimales (por ejemplo 45.50).'; amount.focus(); return; }
        try {
          if (line) await api(`/admin/api/campaign-spend/${line.id}`, { method: 'PATCH', body: { spentOn: date.value, channel: channel.value, amountUsd: n, note: note.value, expectedUpdatedAt: line.updatedAt } });
          else await api('/admin/api/campaign-spend', { method: 'POST', body: { campaignId: id, spentOn: date.value, channel: channel.value, amountUsd: n, note: note.value } });
          toast(line ? 'Gasto actualizado.' : 'Gasto anotado.');
          onDone();
        } catch (e) { err.textContent = e.data?.fields ? fieldErrors(e.data.fields) : e.message; if (e.code === 'conflict') reload(); }
      } },
      el('div', { class: 'spend-fields' }, date, channel, amount, note),
      err,
      el('div', { class: 'row' }, el('button', { type: 'submit', class: 'btn primary' }, line ? 'Guardar gasto' : 'Anotar gasto'), line ? el('button', { type: 'button', class: 'btn', onclick: () => reload() }, 'Cancelar') : null));
    };

    const spendRow = (x) => el('li', { class: 'log-line' },
      el('span', {}, `${dayText(x.spentOn)} · ${CHANNEL_LABEL[x.channel] || x.channel} · `, el('strong', {}, usd(x.amountUsd)), x.note ? el('span', { class: 'muted' }, ` · ${x.note}`) : null),
      el('span', { class: 'row' },
        el('button', { type: 'button', class: 'btn', onclick: (ev) => { ev.currentTarget.closest('li').replaceChildren(spendForm(x, reload)); } }, 'Editar'),
        el('button', { type: 'button', class: 'btn danger', onclick: async () => {
          if (!(await askConfirm({ title: 'Borrar este gasto', message: [`${dayText(x.spentOn)} · ${CHANNEL_LABEL[x.channel]} · ${usd(x.amountUsd)}`, 'Queda anotado en el historial de la campaña.'], confirmLabel: 'Borrar gasto', danger: true }))) return;
          try { await api(`/admin/api/campaign-spend/${x.id}`, { method: 'DELETE' }); toast('Gasto borrado.'); reload(); } catch (e) { toast(e.message, { tone: 'error' }); }
        } }, 'Borrar')));

    // ── sales ──
    const confirmSale = (s) => askSale({
      id: s.id, itemId: s.itemId, label: s.label, priceUsd: s.priceUsd, listPriceUsd: s.listPriceUsd, channel: s.channel, updatedAt: s.updatedAt,
      campaignId: s.campaignId, suggestedCampaignId: id, suggestedTitle: c.titleEs || c.slug, buyerId: s.buyerId ?? null, confirmed: s.confirmed,
    }, { canBuyer: true, role: 'owner' }).then((out) => { if (out) reload(); });
    const saleRow = (s, mine) => el('li', { class: 'log-line' },
      el('span', {}, el('strong', {}, `${String(s.itemId).toUpperCase()} `), s.label && s.label !== s.itemId ? `${s.label} · ` : '', `${formatWhen(s.soldAt)} · `, el('strong', {}, usd(s.priceUsd)),
        s.priceUsd !== s.listPriceUsd ? el('span', { class: 'muted' }, ` (esperado ${usd(s.listPriceUsd)})`) : null,
        s.channel ? el('span', { class: 'muted' }, ` · ${CHANNEL_LABEL[s.channel]}`) : null,
        s.origin === 'backfill' ? el('span', { class: 'muted' }, ' · anterior al registro ') : null,
        !s.confirmed ? el('span', { class: 'badge warn' }, 'por confirmar') : null),
      mine
        ? el('button', { type: 'button', class: 'btn', onclick: () => confirmSale(s) }, s.confirmed ? 'Corregir' : 'Confirmar')
        : el('button', { type: 'button', class: 'btn', title: 'Solo si la campaña lista esta pieza', onclick: async () => {
          try { await api(`/admin/api/sales/${s.id}`, { method: 'PATCH', body: { campaignId: id, expectedUpdatedAt: s.updatedAt } }); toast('La venta ahora cuenta para esta campaña.'); reload(); } catch (e) { toast(e.data?.fields ? fieldErrors(e.data.fields) : e.message, { tone: 'error' }); }
        } }, 'Contar para esta campaña'));

    const byChannel = d.byChannel.length
      ? el('table', { class: 'log-table' },
        el('thead', {}, el('tr', {}, ['Canal', 'Gasto', 'Ventas', 'Ingreso', 'ROAS'].map((h) => el('th', { scope: 'col' }, h)))),
        el('tbody', {}, d.byChannel.map((r) => el('tr', {}, el('th', { scope: 'row' }, CHANNEL_LABEL[r.channel] || r.channel), el('td', {}, usd(r.spendUsd)), el('td', {}, String(r.sales)), el('td', {}, usd(r.revenueUsd)), el('td', {}, roasText(r.roas, r.roasState))))))
      : el('p', { class: 'muted' }, 'Sin gasto ni ventas por canal todavía.');
    const hasBackfill = d.sales.some((s) => s.origin === 'backfill');

    body.replaceChildren(
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn', onclick: () => showList() }, '← Todas las campañas')),
      el('section', { class: 'card' },
        el('h2', {}, c.titleEs || c.titleEn || c.slug, ' ', el('span', { class: `badge ${badgeTone(c)}` }, phaseText(c))),
        el('p', { class: 'muted small' }, windowText(c)),
        el('div', { class: 'stats' },
          tile('Ventas atribuidas', String(m.sales), pendingText(m.pending)), tile('Ingreso atribuido', usd(m.revenueUsd)), tile('Gasto', usd(m.spendUsd)),
          tile('ROAS', roasText(m.roas, m.roasState), roasMeaning(m.roas))),
        el('div', { class: 'stats' },
          tile('Registros del formulario', String(m.registrations)), tile('Clics a WhatsApp (canal campaña)', String(m.clicks)),
          m.other ? tile('Otras ventas del periodo (referencia)', `${m.other.sales} · ${usd(m.other.revenueUsd)}`) : null),
        el('p', { class: 'hint' }, T.roasHelp)),
      el('section', { class: 'card' }, el('h3', {}, 'ROAS por canal'), byChannel,
        el('p', { class: 'hint' }, 'El ingreso se asigna al canal que usted indique al confirmar cada venta; las ventas sin canal salen aparte y no tienen ROAS propio.')),
      el('section', { class: 'card' }, el('h3', {}, 'Gasto'),
        d.spend.length ? el('ul', { class: 'log-list' }, d.spend.map(spendRow)) : el('p', { class: 'muted' }, 'Todavía no hay gasto anotado. Sin gasto no hay ROAS.'),
        el('h4', {}, 'Anotar un gasto'), spendForm(null, reload)),
      el('section', { class: 'card' }, el('h3', {}, 'Ventas atribuidas a esta campaña'),
        hasBackfill ? el('p', { class: 'hint' }, T.backfillNote) : null,
        d.sales.length ? el('ul', { class: 'log-list' }, d.sales.map((s) => saleRow(s, true))) : el('p', { class: 'muted' }, 'Todavía no hay ventas atribuidas. Una pieza vendida dentro de las fechas de la campaña, y que esté en su lista, se atribuye sola.')),
      el('section', { class: 'card' }, el('h3', {}, `Otras ventas del periodo (${d.otherSales.total})`), el('p', { class: 'hint' }, T.otherHelp),
        d.otherSales.shown.length ? el('ul', { class: 'log-list' }, d.otherSales.shown.map((s) => saleRow(s, false))) : el('p', { class: 'muted' }, m.other ? 'Ninguna.' : 'La campaña no tiene fechas de inicio y cierre, así que no hay un periodo.')),
      d.events.length ? el('section', { class: 'card' }, el('h3', {}, 'Historial del dinero'),
        el('ul', { class: 'log-list' }, d.events.map((e) => el('li', { class: 'muted small' }, `${formatWhen(e.at)} · ${e.actor} · ${moneyEventText(e)}`)))) : null);
    if (y) window.scrollTo(0, y);
  }

  return showList();
}
