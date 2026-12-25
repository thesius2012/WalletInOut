// The shared market fund: rules of the app, and three phones that talk to the real service over a real SQLite table.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import worker from '../quy/src/worker.js';
import * as f from '../quy/app/fund.js';
import { build } from '../quy/build.mjs';
import { d1 } from './d1.js';

const KEY = 'a1'.repeat(16), day = '2026-12-25';
let env, clock = 1000;
const call = (route, method, body, key = KEY) => worker.fetch(new Request('https://quy.test' + route, { method, duplex: 'half', headers: { authorization: 'Bearer ' + key }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env);
const phone = () => ({ state: f.emptyState(), lost: [], news: [] });
const row = (kind, amount, who, more = {}) => ({ id: f.newId(), kind, amount, who, note: '', date: day, at: ++clock, gone: 0, ...more });
const person = name => row('nguoi', 0, '', { note: name });
const write = (p, e) => { p.state = f.put(p.state, e); return e; };
const post = async (p, sent = f.waiting(p.state)) => { const r = await call('/api/sync', 'POST', { since: p.state.rev, entries: sent }); assert.equal(r.status, 200); return [sent, await r.json()]; };
const take = (p, [sent, reply]) => { const out = f.takeReply(p.state, sent, reply); Object.assign(p, out); return out; };
const sync = async p => take(p, await post(p));
let an, binh, chi, A, B, C;
beforeEach(async () => {
  env = { DB: d1(path.join(import.meta.dirname, '..', 'quy', 'migrations')), NEW_FUND: { limit: async () => ({ success: true }) }, ASSETS: { fetch: async () => new Response('page') } };
  assert.equal((await call('/api/fund', 'PUT')).status, 200);
  [an, binh, chi] = [phone(), phone(), phone()];
  write(an, row('ten', 0, '', { id: 'ten', note: 'Quỹ đi chợ' })); [A, B, C] = ['An', 'Bình', 'Chi'].map(n => write(an, person(n)).id);
  await sync(an); await sync(binh); await sync(chi);
});
const all = async () => { for (const p of [an, binh, chi, an, binh, chi]) await sync(p); };

/* ---- the three phones ---- */
test('what one person writes, the other two see', async () => {
  write(an, row('gop', 500000, A)); write(binh, row('gop', 500000, B)); write(chi, row('chi', 120000, C, { note: 'Rau, thịt' }));
  await all();
  for (const p of [an, binh, chi]) { assert.equal(f.balance(p.state), 880000); assert.deepEqual(f.waiting(p.state), []); }
  assert.deepEqual(f.people(binh.state).map(p => p.note), ['An', 'Bình', 'Chi']); assert.equal(f.fundName(chi.state), 'Quỹ đi chợ');
});
test('without a network it counts at once, and goes out later exactly once', async () => {
  write(an, row('gop', 300000, A)); assert.equal(f.balance(an.state), 300000);
  const [sent] = await post(an);                                                  // arrived, but the answer was lost
  assert.equal(f.waiting(an.state).length, 1);
  assert.deepEqual((await sync(an)).lost, [], 'sending the same again is no conflict'); await sync(binh);
  assert.equal(f.balance(binh.state), 300000); assert.equal(sent.length, 1);
});
test('a correction and a removal reach everybody', async () => {
  const e = write(an, row('chi', 50000, A)); await all();
  write(binh, { ...e, amount: 70000 }); await all(); assert.equal(f.balance(chi.state), -70000);
  write(chi, { ...e, amount: 70000, gone: 1 }); await all(); assert.equal(f.balance(an.state), 0); assert.equal(f.monthView(an.state, '2026-12').days.length, 0);
});
test('of two corrections made apart the first one stays, and the second person is told', async () => {
  const e = write(an, row('chi', 50000, A)); await all();
  write(an, { ...e, amount: 60000 }); write(binh, { ...e, amount: 99000 }); await sync(an);
  const { lost } = await sync(binh); assert.deepEqual(lost.map(x => [x.mine.amount, x.now.amount]), [[99000, 60000]]);
  await all(); for (const p of [an, binh, chi]) assert.equal(f.balance(p.state), -60000);
});
test('an old correction does not bring back what was removed', async () => {
  const e = write(an, row('chi', 50000, A)); await all();
  write(an, { ...e, gone: 1 }); await sync(an); write(binh, { ...e, note: 'Cá' }); await all();
  assert.equal(f.balance(binh.state), 0);
});
test('a change made while the last one is on its way is not lost', async () => {
  const e = write(an, row('chi', 50000, A)), going = await post(an);
  write(an, { ...e, amount: 80000 }); take(an, going);
  assert.equal(f.balance(an.state), -80000); assert.equal(f.waiting(an.state).length, 1);
  assert.deepEqual((await sync(an)).lost, []); await sync(binh); assert.equal(f.balance(binh.state), -80000);
});
test('a correction made after an answer was lost still goes through', async () => {
  const e = write(an, row('chi', 50000, A)); await post(an); write(an, { ...e, amount: 55000 }); write(an, { ...e, amount: 80000 });
  assert.deepEqual((await sync(an)).lost, []); await all(); assert.equal(f.balance(binh.state), -80000);
});
test('a full fund keeps the new entry waiting on the phone, and still takes corrections', async () => {
  const e = write(an, row('chi', 50000, A)); await sync(an);
  await env.DB.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 20000) INSERT INTO entries SELECT fund, 'x' || i, 'chi', 1, 'x', '', '2026-01-01', 1, 1, 1 FROM n, funds`).run();
  write(an, row('chi', 7000, A)); write(an, { ...e, amount: 60000 }); await sync(an);
  assert.equal(f.waiting(an.state).length, 1); await sync(binh); assert.equal(f.balance(binh.state), -60000);
});
test('the app names what others wrote, not its own and not the first load', async () => {
  write(an, row('chi', 50000, A)); assert.deepEqual((await sync(an)).news, []);
  assert.deepEqual((await sync(binh)).news.map(e => e.amount), [50000]); assert.deepEqual((await sync(phone())).news, []);
  assert.deepEqual((await sync(binh)).news, []);
});
test('only what changed is sent again', async () => {
  write(an, row('chi', 50000, A)); await all();
  assert.deepEqual((await post(an))[1].entries, []);
});
test('more than one parcel of waiting entries goes out in turn', async () => {
  for (let i = 0; i < 120; i++) write(an, row('chi', 1000, A));
  await sync(an); assert.equal(f.waiting(an.state).length, 50); assert.equal(an.state.out.length, 70);
  await sync(an); await sync(an); assert.equal(an.state.out.length, 0); await sync(binh); assert.equal(f.balance(binh.state), -120000);
});

/* ---- the service ---- */
test('another key sees nothing, no key and a wrong key are refused', async () => {
  const other = 'b2'.repeat(16); write(an, row('chi', 50000, A)); await sync(an);
  assert.equal((await call('/api/sync', 'POST', { since: 0, entries: [] }, other)).status, 404);
  await call('/api/fund', 'PUT', undefined, other); assert.deepEqual((await (await call('/api/sync', 'POST', { since: 0, entries: [] }, other)).json()).entries, []);
  for (const bad of ['', 'x', KEY.toUpperCase(), KEY + '0']) assert.equal((await call('/api/sync', 'POST', { since: 0, entries: [] }, bad)).status, 401, bad);
});
test('making a fund twice keeps what is in it, and too many new funds are refused', async () => {
  write(an, row('chi', 50000, A)); await sync(an); await call('/api/fund', 'PUT'); await sync(binh); assert.equal(f.balance(binh.state), -50000);
  env.NEW_FUND.limit = async () => ({ success: false }); assert.equal((await call('/api/fund', 'PUT', undefined, 'c3'.repeat(16))).status, 429);
});
test('entries that make no sense are refused as a whole', async () => {
  const good = { ...row('chi', 1000, A), base: 0 };
  for (const bad of [{ id: 'x' }, { id: '__proto__' }, { kind: 'x' }, { amount: 0 }, { amount: -5 }, { amount: 1.5 }, { amount: 1e9 }, { amount: '5' }, { who: '' }, { who: 'An' }, { note: 'x'.repeat(121) }, { note: null }, { date: '2026-02-30' }, { date: '0026-01-01' }, { date: '' }, { at: 'x' }, { at: -1 }, { gone: 2 }, { base: -1 }, { base: undefined }, { kind: 'ten' }, { kind: 'nguoi', amount: 0, note: ' ' }])
    assert.equal((await call('/api/sync', 'POST', { since: 0, entries: [good, { ...good, id: f.newId(), ...bad }] })).status, 400, JSON.stringify(bad));
  for (const body of ['', 'x', 'null', '[]', '{}', { since: 0 }, { since: -1, entries: [] }, { since: 0, entries: {} }, { since: 0, entries: [null] }, { since: 0, entries: [good, good] }, { since: 0, entries: Array.from({ length: 51 }, () => ({ ...good, id: f.newId() })) }])
    assert.equal((await call('/api/sync', 'POST', body)).status, 400, JSON.stringify(body).slice(0, 60));
  assert.equal((await call('/api/sync', 'POST', 'x'.repeat(70000))).status, 413);
  await sync(an); assert.equal(f.balance(an.state), 0);
});
test('an entry cannot turn from money in to money out', async () => {
  const e = write(an, row('gop', 50000, A)); await sync(an); write(an, { ...e, kind: 'chi' }); await sync(an); assert.equal(f.balance(an.state), 50000);
});
test('unknown addresses of the service say so, other addresses are the pages', async () => {
  assert.equal((await call('/api/x', 'GET')).status, 404); assert.equal((await call('/api/sync', 'GET')).status, 404); assert.equal(await (await call('/', 'GET')).text(), 'page');
});

/* ---- rules ---- */
test('a month shows who gave, who went, and the days, newest first', () => {
  let s = an.state;
  for (const e of [row('gop', 500000, A), row('gop', 200000, B), row('chi', 80000, C, { date: '2026-12-02' }), row('chi', 20000, C), row('chi', 30000, A), row('chi', 999, B, { date: '2026-11-30' })]) s = f.put(s, e);
  const m = f.monthView(s, '2026-12');
  assert.deepEqual([m.given, m.spent], [700000, 130000]);
  assert.deepEqual(m.people.map(p => [p.name, p.given, p.spent, p.trips]), [['An', 500000, 30000, 1], ['Bình', 200000, 0, 0], ['Chi', 0, 100000, 2]]);
  assert.deepEqual(m.days.map(d => [d.date, d.items.map(e => e.amount)]), [[day, [30000, 20000, 200000, 500000]], ['2026-12-02', [80000]]]);
  assert.equal(f.balance(s), 700000 - 130000 - 999);
});
test('a person who left keeps the name on old entries, and is asked for no more', () => {
  let s = f.put(an.state, row('chi', 5000, B)); s = f.put(s, { ...f.people(s)[1], gone: 1 });
  assert.deepEqual(f.people(s).map(p => p.note), ['An', 'Chi']); assert.equal(f.nameOf(s, B), 'Bình');
  assert.deepEqual(f.monthView(s, '2026-12').people.map(p => p.name), ['An', 'Bình', 'Chi']); assert.deepEqual(f.monthView(s, '2026-11').people.map(p => p.name), ['An', 'Chi']);
});
test('the key is read from an invitation, however it was pasted', () => {
  for (const t of [`https://quy.test/?quy=${KEY}`, ` Vào quỹ nè: https://quy.test/?quy=${KEY}\n`, `?quy=${KEY}`, KEY]) assert.equal(f.keyFrom(t), KEY, t);
  for (const t of ['', 'https://quy.test/', '?quy=abc', KEY + 'f', 'quy=' + KEY + 'zz']) assert.equal(f.keyFrom(t), '', t);
});
test('ids are new each time and pass the service', () => {
  const ids = new Set(Array.from({ length: 500 }, f.newId)); assert.equal(ids.size, 500); for (const id of ids) assert.match(id, /^[0-9a-f]{16}$/);
});
test('the file for Excel holds the money, and no cell runs as a formula', () => {
  let s = f.put(an.state, row('gop', 500000, A)); s = f.put(s, row('chi', 45000, C, { note: '=1+1, "cá"' })); s = f.put(s, row('chi', 1, A, { gone: 1 }));
  assert.equal(f.toCsv(s), '\ufeffNgày,Loại,Người,Số tiền,Ghi chú\r\n2026-12-25,Góp quỹ,An,500000,\r\n2026-12-25,Đi chợ,Chi,-45000,"\'=1+1, ""cá"""\r\n');
});
test('the tube shows what is left of the money there was this month', async () => {
  assert.deepEqual(f.purse(an.state, day), { left: 0, of: 0, part: 0 });
  write(an, row('gop', 400000, A, { date: '2026-11-30' })); write(an, row('chi', 100000, A, { date: '2026-11-30' })); write(an, row('gop', 700000, B)); write(an, row('chi', 250000, C));
  assert.deepEqual(f.purse(an.state, day), { left: 750000, of: 1000000, part: 75 });
  write(an, row('chi', 900000, C)); assert.deepEqual(f.purse(an.state, day), { left: -150000, of: 1000000, part: 0 });
});
test('a stored book that is damaged is not taken', () => {
  assert.deepEqual(f.readState(JSON.stringify(an.state)), an.state);
  for (const t of [null, '', 'x', 'null', '{}', '{"rev":1}', '{"me":"","rev":0,"entries":{},"out":[]}', '{"me":"","rev":0,"entries":[null],"out":[]}']) assert.equal(f.readState(t), null, t);
});

/* ---- the files ---- */
test('a build is complete: every file is in the offline copy, nothing points to another site, no code in the page', () => {
  const out = fs.mkdtempSync(path.join(import.meta.dirname, '..', 'dist-test-'));
  try {
    const one = build(out); assert.equal(build(out), one);
    const files = fs.readdirSync(out, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(out, path.join(e.parentPath, e.name)).replaceAll('\\', '/')), read = n => fs.readFileSync(path.join(out, n), 'utf8'), sw = read('sw.js');
    assert.ok(sw.includes('quy-' + one)); const kept = JSON.parse(sw.match(/const FILES = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
    assert.deepEqual(kept.sort(), ['./', ...files.filter(n => !['sw.js', 'index.html', '_headers'].includes(n) && !n.endsWith('.txt'))].sort());
    for (const n of files.filter(n => /\.(html|css|js|webmanifest)$/.test(n))) assert.doesNotMatch(read(n).replaceAll('http://www.w3.org/2000/svg', ''), /https?:\/\//, n);
    assert.doesNotMatch(read('index.html') + read('app.js'), /\bstyle=|<script>|\bon\w+="/); assert.match(read('_headers'), /default-src 'none'.*frame-ancestors 'none'/); assert.match(read('_headers'), /Referrer-Policy: no-referrer/);
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
});
