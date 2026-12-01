import test from 'node:test';
import assert from 'node:assert/strict';
import { attentionRows, campaignHeading } from '../public/admin/summary-format.js';

const owner = { role: 'owner', tabs: ['summary', 'inventory', 'drafts', 'jewelry-drafts', 'gem-drafts', 'leads'] };
const editor = { role: 'editor', tabs: ['summary', 'inventory', 'drafts', 'jewelry-drafts', 'gem-drafts'] };
const sales = { role: 'sales', tabs: ['summary', 'inventory', 'leads'] };

test('rows: the three approval queues merge into one row; its button opens the first queue that has pieces', () => {
  const rows = attentionRows({ drafts: { pending: 0 }, jewelryDrafts: { pending: 1, gems: 2 } }, owner);
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].key, rows[0].count, rows[0].text], ['approve', 3, 'piezas esperan su aprobación']);
  assert.deepEqual(rows[0].button, { label: 'Revisar y aprobar', tab: 'jewelry-drafts', primary: true });
  assert.equal(attentionRows({ drafts: { pending: 1 } }, owner)[0].text, 'pieza espera su aprobación');
});

test('rows: an editor only sees the list (an owner decides); appointments need the Citas tab', () => {
  const e = attentionRows({ drafts: { pending: 2 }, appointments: { requested: 3 } }, editor);
  assert.deepEqual(e.map((r) => r.key), ['approve', 'appointments']);
  assert.equal(e[0].button.label, 'Ver la lista');
  assert.equal(e[0].text, 'piezas esperan aprobación de un propietario');
  assert.equal(e[1].button, null); // editors have no Citas tab: the count is still told, with no dead button
  const s = attentionRows({ drafts: { pending: 2 }, appointments: { requested: 1 } }, sales);
  assert.deepEqual(s.map((r) => [r.key, r.text, r.button?.tab]), [['approve', 'piezas esperan aprobación de un propietario', undefined], ['appointments', 'cita por confirmar', 'leads']]);
});

test('rows: unanswered consultas get their own row with a Responder button, only when the role has the tab', () => {
  const withTab = { role: 'sales', tabs: ['summary', 'inventory', 'leads', 'consultas'] };
  const r = attentionRows({ consultas: { new: 2 } }, withTab);
  assert.deepEqual([r[0].key, r[0].count, r[0].text, r[0].button], ['consultas', 2, 'consultas «Comparte tu pieza» sin responder', { label: 'Responder', tab: 'consultas', primary: false }]);
  assert.equal(attentionRows({ consultas: { new: 1 } }, withTab)[0].text, 'consulta «Comparte tu pieza» sin responder');
  assert.equal(attentionRows({ consultas: { new: 1 } }, editor)[0].button, null);
  assert.deepEqual(attentionRows({ consultas: { new: 0 } }, withTab), []);
});

test('rows: zero, missing and junk counts draw nothing', () => {
  assert.deepEqual(attentionRows({}, owner), []);
  assert.deepEqual(attentionRows({ drafts: { pending: 0 }, jewelryDrafts: { pending: null, gems: 'x' }, appointments: { requested: 0 } }, owner), []);
});

test('campaignHeading names the phase', () => {
  assert.equal(campaignHeading('live'), 'Campaña en vivo');
  assert.equal(campaignHeading('upcoming'), 'Próxima campaña');
  assert.equal(campaignHeading('ended'), 'Última campaña');
});
