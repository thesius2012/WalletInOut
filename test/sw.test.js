// The offline copies (app/sw.js and quy/app/sw.js), run with a stand-in for the browser's cache.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const book = { file: 'app/sw.js', home: 'https://example.vn/app/' }, fund = { file: 'quy/app/sw.js', home: 'https://quy.example/' };
function phone(old = [], { file, home } = book) {
  const code = fs.readFileSync(path.join(import.meta.dirname, '..', file), 'utf8');
  const kept = new Map(old.map(name => [name, new Map()])), on = {}, asked = [], did = [];
  class Request { constructor(url, opt = {}) { this.url = new URL(url, home).href; this.method = opt.method ?? 'GET'; this.cache = opt.cache; this.mode = opt.mode; } }
  const all = {};
  const open = async name => {
    if (all.broken) throw new Error('storage');
    if (!kept.has(name)) kept.set(name, new Map());
    const files = kept.get(name);
    return { addAll: async list => { for (const r of list) files.set(r.url, r.cache === 'reload' ? 'new copy' : 'stale copy'); }, match: async (r, opt) => { const { href } = new URL(r.url ?? r, home); return files.get(opt?.ignoreSearch ? href.split('?')[0] : href); } };
  };
  const self = { registration: { scope: home }, skipWaiting() { did.push('installed'); }, clients: { claim() { did.push('in charge'); } }, addEventListener: (name, run) => { on[name] = run; } };
  vm.runInNewContext(code.replace('__VERSION__', 'v2'), { self, Request, URL, caches: { open, keys: async () => [...kept.keys()], delete: async name => kept.delete(name) }, fetch: async r => { asked.push(r.url); return 'network'; } });
  const wake = name => { let work; on[name]({ waitUntil: w => { work = w; } }); return work; };
  const get = (url, opt) => { let answer = 'left to the browser'; on.fetch({ request: new Request(url, opt), respondWith: a => { answer = a; } }); return answer; };
  return Object.assign(all, { kept, asked, did, wake, get });
}

test('once installed the app opens without a network, also from a link with extras', async () => {
  const p = phone(); await p.wake('install');
  for (const url of ['./', 'index.html', 'core.js', 'xong.html?status=ok']) assert.equal(await p.get(url), 'new copy', url);
  assert.deepEqual(p.asked, []);
});
test('a file outside the copy is still asked from the network', async () => {
  const p = phone(); await p.wake('install');
  assert.equal(await p.get('other.html'), 'network');
});
test('a new version clears its own old copies and nothing of other apps on the same address', async () => {
  const p = phone(['chitieu-v1', 'other-app-v1']); await p.wake('install'); await p.wake('activate');
  assert.deepEqual([...p.kept.keys()].sort(), ['chitieu-v2', 'other-app-v1']);
});
test('a new version takes over at once, without waiting for the app to be closed', async () => {
  const p = phone(['chitieu-v1']); await p.wake('install'); await p.wake('activate');
  assert.deepEqual(p.did, ['installed', 'in charge']);
});
test('messages to the inbox and to other sites never pass through the offline copy', async () => {
  const p = phone(); await p.wake('install');
  assert.equal(p.get('https://inbox.example/box'), 'left to the browser');
  assert.equal(p.get('index.html', { method: 'POST' }), 'left to the browser');
});

/* ---- the shared fund ---- */
const KEY = 'a1'.repeat(16);
test('the fund opens without a network from its invitation, and the key in the address is not sent out for it', async () => {
  const p = phone([], fund); await p.wake('install');
  for (const url of ['./', '?quy=' + KEY, 'index.html?quy=' + KEY]) assert.equal(await p.get(url, { mode: 'navigate' }), 'new copy', url);
  for (const url of ['app.js', 'fund.js', 'core.js?x=1']) assert.equal(await p.get(url), 'new copy', url);
  assert.deepEqual(p.asked, []); assert.ok(![...p.kept.get('quy-v2').keys()].some(url => url.includes(KEY)));
});
test('the money of the fund never passes through the offline copy', async () => {
  const p = phone([], fund); await p.wake('install');
  for (const [url, opt] of [['api/sync', { method: 'POST' }], ['api/fund', { method: 'PUT' }], ['api/sync'], ['app.js', { method: 'POST' }], ['https://other.example/app.js']]) assert.equal(p.get(url, opt), 'left to the browser', url);
});
test('a file outside the copy of the fund is still asked from the network', async () => {
  const p = phone([], fund); await p.wake('install'); assert.equal(await p.get('later.js'), 'network');
});
test('a new version of the fund takes over at once and clears the old one', async () => {
  const p = phone(['quy-v1'], fund); await p.wake('install'); await p.wake('activate');
  assert.deepEqual([...p.kept.keys()], ['quy-v2']); assert.deepEqual(p.did, ['installed', 'in charge']);
});
test('an app whose copy cannot be read comes from the network', async () => {
  for (const kind of [book, fund]) { const p = phone([], kind); p.broken = true; assert.equal(await p.get('app.js'), 'network', kind.file); }
});
