import assert from 'node:assert/strict';
import test from 'node:test';
import { confirmLeave, isDirty, setDirty } from '../public/admin/guard.js';

test('nothing unsaved: leaving never asks', () => {
  let asked = 0;
  globalThis.confirm = () => { asked += 1; return false; };
  setDirty(false);
  assert.equal(confirmLeave(), true);
  assert.equal(asked, 0);
});

test('unsaved: leaving asks in Spanish; "no" stays and keeps the flag, "sí" leaves and clears it', () => {
  const questions = [];
  globalThis.confirm = (q) => { questions.push(q); return false; };
  setDirty(true);
  assert.equal(confirmLeave(), false);
  assert.equal(isDirty(), true);
  globalThis.confirm = (q) => { questions.push(q); return true; };
  assert.equal(confirmLeave(), true);
  assert.equal(isDirty(), false);
  assert.match(questions[0], /cambios sin guardar/);
});
