// The offline copy (app/sw.js), run with a stand-in for the browser's cache.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const code = fs.readFileSync(path.join(import.meta.dirname, '..', 'app', 'sw.js'), 'utf8'), home = 'https://example.vn/app/';
function phone(old = []) {
  const kept = new Map(old.map(name => [name, new Map()])), on = {}, asked = [], did = [];
  class Request { constructor(url, opt = {}) { this.url = new URL(url, home).href; this.method = opt.method ?? 'GET'; this.cache = opt.cache; } }
  const open = async name => {
    if (!kept.has(name)) kept.set(name, new Map());
    const files = kept.get(name);
    return { addAll: async list => { for (const r of list) files.set(r.url, r.cache === 'reload' ? 'new copy' : 'stale copy'); }, match: async (r, opt) => files.get(opt?.ignoreSearch ? r.url.split('?')[0] : r.url) };
  };
  const self = { registration: { scope: home }, skipWaiting() { did.push('installed'); }, clients: { claim() { did.push('in charge'); } }, addEventListener: (name, run) => { on[name] = run; } };
  vm.runInNewContext(code.replace('__VERSION__', 'v2'), { self, Request, caches: { open, keys: async () => [...kept.keys()], delete: async name => kept.delete(name) }, fetch: async r => { asked.push(r.url); return 'network'; } });
  const wake = name => { let work; on[name]({ waitUntil: w => { work = w; } }); return work; };
  const get = (url, opt) => { let answer = 'left to the browser'; on.fetch({ request: new Request(url, opt), respondWith: a => { answer = a; } }); return answer; };
  return { kept, asked, did, wake, get };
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
