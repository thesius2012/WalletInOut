// The way the apps move to a new version (app/update.js), with a stand-in for the page and its service worker.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { justUpdated, keepFresh } from '../app/update.js';

const NAMES = ['navigator', 'document', 'sessionStorage', 'location', 'setInterval', 'clearInterval'], real = NAMES.map(n => [n, Object.getOwnPropertyDescriptor(globalThis, n)]);
afterEach(() => { for (const [n, d] of real) if (d) Object.defineProperty(globalThis, n, d); else delete globalThis[n]; });
const settle = () => new Promise(r => setImmediate(r));
// installed: a version is already in charge. fails: the network is gone.
function page({ installed = true, fails = false, blocked = false } = {}) {
  const kept = new Map(), clocks = new Map(), on = {}, p = { reloads: 0, looks: 0, busy: false, hidden: false, field: '' }, listen = (name, run) => { on[name] = run; };
  const look = async () => { p.looks++; if (fails) throw new Error('no network'); }, shut = () => { if (blocked) throw new Error('blocked'); };
  const all = {
    navigator: { serviceWorker: { controller: installed ? {} : null, addEventListener: listen, register: async () => { if (fails === 'register') throw new Error('no network'); return { update: look }; } } },
    document: { get hidden() { return p.hidden; }, get activeElement() { return p.field === null ? null : { matches: q => q.split(', ').includes(p.field) }; }, addEventListener: listen },
    sessionStorage: { getItem: k => { shut(); return kept.get(k) ?? null; }, setItem: (k, v) => { shut(); kept.set(k, v); }, removeItem: k => { shut(); kept.delete(k); } },
    location: { reload() { p.reloads++; } },
    setInterval: (run, every) => { const id = clocks.size + 1; clocks.set(id, { run, every, now: 0 }); return id; }, clearInterval: id => { clocks.get(id).run = null; },      // the timers of node:test go on after a stop from within
  };
  for (const n of NAMES) Object.defineProperty(globalThis, n, { value: all[n], configurable: true, writable: true });
  return Object.assign(p, { start: () => keepFresh(() => !p.busy), arrive: () => on.controllerchange(), show(hidden) { p.hidden = hidden; on.visibilitychange(); }, wait: s => { for (let i = 0; i < s; i++) for (const c of clocks.values()) if ((c.now += 1000) >= c.every) { c.now = 0; c.run?.(); } } });
}

test('a new version is shown once, soon after it arrived, and the app says so once', () => {
  const p = page(); p.start(); p.wait(5); assert.equal(p.reloads, 0);
  p.arrive(); p.wait(10); assert.equal(p.reloads, 1);
  assert.deepEqual([justUpdated(), justUpdated()], [true, false]);
});
test('the first install does not reload the page, the version after it does', () => {
  const p = page({ installed: false }); p.start(); p.arrive(); p.wait(10); assert.equal(p.reloads, 0); assert.equal(justUpdated(), false);
  p.arrive(); p.wait(10); assert.equal(p.reloads, 1);
});
test('the reload waits as long as something could get lost', () => {
  for (const [name, on, off] of [['something is not saved yet', { busy: true }, { busy: false }], ['a field is being typed in', { field: 'input' }, { field: '' }], ['a list is open', { field: 'select' }, { field: '' }], ['the app is not in sight', { hidden: true }, { hidden: false }]]) {
    const p = page(); p.start(); Object.assign(p, on); p.arrive(); p.wait(600); assert.equal(p.reloads, 0, name);
    Object.assign(p, off); p.wait(2); assert.equal(p.reloads, 1, name);
  }
});
test('two new versions while the app is busy make one reload', () => {
  const p = page(); p.start(); p.busy = true; p.arrive(); p.wait(3); p.arrive(); p.wait(3); p.busy = false; p.wait(10); assert.equal(p.reloads, 1);
});
test('a page where nothing has the focus is up to date as well', () => {
  const p = page(); p.start(); p.field = null; p.arrive(); p.wait(2); assert.equal(p.reloads, 1);
});
test('blocked storage costs only the message', () => {
  const p = page({ blocked: true }); p.start(); p.arrive(); p.wait(5); assert.equal(p.reloads, 1); assert.equal(justUpdated(), false);
});
test('a browser that cannot keep an offline copy still runs the app', () => {
  page(); Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true }); assert.doesNotThrow(() => keepFresh(() => true));
});
test('the app looks for a new version each time it comes back, not when it goes away', async () => {
  const p = page(); p.start(); await settle(); p.show(true); assert.equal(p.looks, 0); p.show(false); p.show(true); p.show(false); assert.equal(p.looks, 2);
});
test('without a network looking for a new version fails quietly', async t => {
  const loud = t.mock.fn(); process.on('unhandledRejection', loud);
  try {
    const p = page({ fails: true }); p.start(); await settle(); p.show(false); await settle(); assert.equal(p.looks, 1);
    page({ fails: 'register' }).start(); await settle(); assert.equal(loud.mock.callCount(), 0);
  } finally { process.off('unhandledRejection', loud); }
});
