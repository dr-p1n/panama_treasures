import test from 'node:test';
import assert from 'node:assert/strict';
import { clientFieldErrors, downloadLists, todoBlocks, waitingTotal } from '../public/admin/todo-format.js';

const T = 1_800_000_000_000;
const todo = {
  appointments: { waiting: 7, items: [{ kind: 'view', name: 'Beto', slotStart: T }], upcomingCount: 1, upcoming: [{ kind: 'sell', name: 'Carla', slotStart: T }] },
  consultas: { waiting: 1, items: [{ name: 'Dani', createdAt: T }] },
  registrations: { waiting: 2, items: [{ name: 'Ana', campaign: 'Black Friday', createdAt: T }] },
  vip: { clients: 12 },
};

test('downloads: each person only gets the lists whose screen they have (VIP and registrations: owner and editor; citas and consultas: owner and sales)', () => {
  const keys = (tabs) => downloadLists(tabs).map((l) => l.key);
  assert.deepEqual(keys(['summary', 'vip', 'campaigns']), ['vip', 'registrations']); // editor
  assert.deepEqual(keys(['summary', 'leads', 'consultas']), ['appointments', 'consultas']); // sales
  assert.deepEqual(keys(['vip', 'campaigns', 'leads', 'consultas']), ['vip', 'registrations', 'appointments', 'consultas']); // owner
  assert.deepEqual(keys(['summary']), []);
});

test('blocks: waiting first, then upcoming and VIP; counts and plural titles; the button needs the screen', () => {
  const owner = todoBlocks(todo, ['leads', 'consultas', 'campaigns', 'vip']);
  assert.deepEqual(owner.map((b) => b.key), ['appointments', 'consultas', 'registrations', 'upcoming', 'vip']);
  assert.equal(owner[0].items[0].title, 'Ver una pieza · Beto');
  assert.equal(owner[0].button.label, 'Ver las 7 citas'); // more than the five shown
  assert.equal(owner[1].title, 'Consulta «Comparte tu pieza» sin responder');
  assert.equal(owner[2].items[0].title, 'Ana · Black Friday');
  assert.equal(owner[3].items[0].title, 'Vender una pieza · Carla');
  assert.equal(owner[4].count, 12);
  assert.equal(todoBlocks(todo, [])[0].button, null);
  assert.equal(waitingTotal(todo), 10);
});

test('blocks: a role the API sent nothing for draws nothing, and an empty block says so', () => {
  assert.deepEqual(todoBlocks({}, ['leads']), []);
  const b = todoBlocks({ consultas: { waiting: 0, items: [] } }, ['consultas'])[0];
  assert.equal(b.empty, 'No hay consultas sin responder.');
  assert.equal(waitingTotal({}), 0);
});

test('Agregar cliente: the server\'s field codes become one Spanish line per field', () => {
  assert.deepEqual(clientFieldErrors({ whatsapp: 'required', consentNote: 'required', name: 'invalid' }), {
    whatsapp: 'Falta el WhatsApp.', consentNote: 'Diga cómo y cuándo aceptó que lo contactemos.', name: 'Escriba el nombre (2 letras o más).',
  });
  assert.equal(clientFieldErrors({ whatsapp: 'invalid' }).whatsapp, 'Escriba un WhatsApp válido, con código de país (de 8 a 15 números).');
  assert.equal(clientFieldErrors({ zzz: 'unknown' }).zzz, 'Revise este campo.');
});

import { todoColumns } from '../public/admin/todo-format.js';
test('columns: three for the owner; sales cannot add clients; the editor has no appointments column', () => {
  const owner = todoColumns(todo, ['leads', 'consultas', 'campaigns', 'vip']);
  assert.deepEqual(owner.map((c) => c.key), ['waiting', 'upcoming', 'lists']);
  assert.deepEqual(owner[0].blocks.map((b) => b.key), ['appointments', 'consultas', 'registrations']);
  assert.equal(owner[0].count, 10);
  assert.equal(owner[1].count, 1);
  assert.deepEqual(owner[2].actions, ['add', 'download']);
  assert.equal(owner[2].count, null);
  const sales = todoColumns({ appointments: todo.appointments, consultas: todo.consultas }, ['leads', 'consultas']);
  assert.deepEqual(sales.map((c) => c.key), ['waiting', 'upcoming', 'lists']);
  assert.deepEqual(sales[2].actions, ['download']); // sales cannot add VIP clients
  assert.deepEqual(sales[2].blocks, []);
  const editor = todoColumns({ registrations: todo.registrations, vip: todo.vip }, ['campaigns', 'vip']);
  assert.deepEqual(editor.map((c) => c.key), ['waiting', 'lists']);
  assert.deepEqual(editor[1].actions, ['add', 'download']);
  assert.deepEqual(todoColumns({}, []), []);
});
