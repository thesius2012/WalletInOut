import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, KEY } from '../app/store.js';
import { emptyState } from '../app/core.js';

const memory = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { map: m, full: false, getItem: k => m.get(k) ?? null, setItem(k, v) { if (this.full) throw new Error('QuotaExceeded'); m.set(k, String(v)); } };
};
const add = id => s => ({ ...s, expenses: [...s.expenses, { id, amount: 1000, date: '2026-12-01', cat: 'an', note: '', at: 1 }] });

test('a new phone starts empty, with categories', () => {
  const s = createStore(memory()).get();
  assert.equal(s.expenses.length, 0);
  assert.equal(s.categories.length, 7);
});
test('a change is still there after a restart', () => {
  const m = memory();
  createStore(m).update(add('a'));
  assert.deepEqual(createStore(m).get().expenses.map(e => e.id), ['a']);
});
test('a failed write throws and leaves the state as it was', () => {
  const m = memory(), s = createStore(m);
  s.update(add('a'));
  m.full = true;
  assert.throws(() => s.update(add('b')));
  assert.deepEqual(s.get().expenses.map(e => e.id), ['a']);
});
test('a change made in another tab is not overwritten', () => {
  const m = memory(), one = createStore(m), two = createStore(m);
  one.update(add('a'));
  two.update(add('b'));
  assert.deepEqual(createStore(m).get().expenses.map(e => e.id), ['a', 'b']);
});
test('damaged data is set aside, never overwritten', () => {
  const m = memory({ [KEY]: '{"expenses":[{' }), s = createStore(m);
  assert.equal(s.damaged, true);
  s.update(add('a'));
  assert.ok([...m.map.entries()].some(([k, v]) => k !== KEY && v === '{"expenses":[{'));
  assert.equal(createStore(m).damaged, false);
});
test('older data without newer fields gets the defaults', () => {
  const m = memory({ [KEY]: JSON.stringify({ expenses: [], categories: emptyState().categories }) });
  assert.equal(createStore(m).get().budget, 0);
});
test('data of a wrong shape is set aside like damaged data', () => {
  for (const raw of ['null', '5', '{}', '{"expenses":[]}', '{"expenses":{},"categories":[]}']) {
    const m = memory({ [KEY]: raw }), s = createStore(m);
    assert.equal(s.damaged, true, raw); assert.equal(s.get().categories.length, 7);
    s.update(add('a'));
    assert.ok([...m.map].some(([k, v]) => k !== KEY && v === raw), raw);
  }
});
test('the warning about damaged data ends with the first change that is written', () => {
  const s = createStore(memory({ [KEY]: '{' }));
  s.update(add('a'));
  assert.equal(s.damaged, false);
});
test('damaged data that cannot be set aside stays where it is', () => {
  const m = memory({ [KEY]: '{' }); m.full = true;
  assert.throws(() => createStore(m));
  assert.equal(m.map.get(KEY), '{');
});
test('a second damage does not replace what was set aside the first time', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1 });
  const m = memory({ [KEY]: '{one' }); createStore(m).update(add('a'));
  t.mock.timers.tick(1000); m.map.set(KEY, '{two'); createStore(m).update(add('b'));
  for (const raw of ['{one', '{two']) assert.ok([...m.map.values()].includes(raw), raw);
});
test('what another tab wrote shows after a reload', () => {
  const m = memory(), one = createStore(m), two = createStore(m);
  one.update(add('a')); two.reload();
  assert.deepEqual(two.get().expenses.map(e => e.id), ['a']);
});
test('opening the app again and again does not fill the phone with copies of damaged data', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1 });
  const m = memory({ [KEY]: '{' });
  Object.defineProperty(m, 'length', { get: () => m.map.size }); m.key = i => [...m.map.keys()][i] ?? null;
  for (let i = 0; i < 5; i++) { createStore(m); t.mock.timers.tick(1000); }
  assert.equal([...m.map.keys()].filter(k => k !== KEY).length, 1);
});
