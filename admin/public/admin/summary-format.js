// Resumen = "Qué necesita atención": the rows (a count and one button each), from /admin/api/summary. No DOM, so node --test can import it.
// All texts are Spanish and DRAFTS until approved. A row appears only when its count is above zero and the role has the screen it leads to.

const plural = (n, one, many) => (n === 1 ? one : many);

/** [{ key, count, text, button: { label, tab, primary } | null }] */
export function attentionRows(s, me) {
  const rows = [];
  const has = (tab) => me.tabs.includes(tab);
  const owner = me.role === 'owner';

  const queues = [['drafts', s.drafts?.pending], ['jewelry-drafts', s.jewelryDrafts?.pending], ['gem-drafts', s.jewelryDrafts?.gems]]
    .map(([tab, n]) => [tab, Number.isFinite(n) ? n : 0]);
  const waiting = queues.reduce((sum, [, n]) => sum + n, 0);
  if (waiting > 0) {
    const tab = (queues.find(([t, n]) => n > 0 && has(t)) || [])[0];
    rows.push({
      key: 'approve', count: waiting,
      text: owner ? plural(waiting, 'pieza espera su aprobación', 'piezas esperan su aprobación') : plural(waiting, 'pieza espera aprobación de un propietario', 'piezas esperan aprobación de un propietario'),
      button: tab ? { label: owner ? 'Revisar y aprobar' : 'Ver la lista', tab, primary: true } : null,
    });
  }

  const requested = s.appointments?.requested || 0;
  if (requested > 0) {
    rows.push({ key: 'appointments', count: requested, text: plural(requested, 'cita por confirmar', 'citas por confirmar'), button: has('leads') ? { label: 'Ver citas', tab: 'leads', primary: false } : null });
  }

  const consultas = s.consultas?.new || 0; // the API sends it only to roles that may open Consultas
  if (consultas > 0) {
    rows.push({ key: 'consultas', count: consultas, text: plural(consultas, 'consulta «Comparte tu pieza» sin responder', 'consultas «Comparte tu pieza» sin responder'), button: has('consultas') ? { label: 'Responder', tab: 'consultas', primary: false } : null });
  }
  return rows;
}

export const SUMMARY_TEXT = {
  title: 'Qué necesita atención',
  allClear: 'Todo al día: nada espera su respuesta.',
  campaignNone: 'Todavía no hay campañas.',
};

const CAMPAIGN_TITLE = { live: 'Campaña en vivo', upcoming: 'Próxima campaña' };
export const campaignHeading = (phase) => CAMPAIGN_TITLE[phase] || 'Última campaña';
