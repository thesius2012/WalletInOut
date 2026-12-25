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
  env = { DB: d1(path.join(import.meta.dirname, '..', 'quy', 'migrations')), NEW_FUND: { limit: async () => ({ success: true }) }, SYNC: { limit: async () => ({ success: true }) }, ASSETS: { fetch: async () => new Response('page') } };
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
  await env.DB.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 10000) INSERT INTO entries SELECT fund, 'x' || i, 'chi', 1, 'x', '', '2026-01-01', 1, 1, 1 FROM n, funds`).run();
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

test('two corrections of different things are still two corrections, and the second person is told', async () => {
  for (const [mine, theirs] of [[{ note: 'Cá' }, { note: 'Thịt' }], [{ date: '2026-12-24' }, { date: '2026-12-23' }], [{ who: B }, { who: C }], [{ gone: 1 }, {}]]) {
    const e = write(an, row('chi', 50000, A)); await all();
    write(an, { ...e, ...mine }); write(binh, { ...e, ...theirs }); await sync(an);
    assert.equal((await sync(binh)).lost.length, 1, JSON.stringify(mine)); await all();
    for (const p of [an, binh, chi]) assert.partialDeepStrictEqual(p.state.entries.find(x => x.id === e.id), { ...e, ...mine });
  }
});
test('the same correction made by two people is no conflict', async () => {
  const e = write(an, row('chi', 50000, A)); await all();
  write(an, { ...e, amount: 60000 }); write(binh, { ...e, amount: 60000 }); await sync(an); assert.deepEqual((await sync(binh)).lost, []); assert.deepEqual(binh.state.out, []);
});
test('a correction that arrived first also stays when this phone corrects twice meanwhile', async () => {
  const e = write(an, row('chi', 50000, A)); await all();
  write(an, { ...e, amount: 60000 }); await sync(an); const going = await post(binh);
  write(binh, { ...e, amount: 70000 }); take(binh, going); write(binh, { ...e, amount: 80000 });
  assert.equal((await sync(binh)).lost.length, 1); await all(); for (const p of [an, binh, chi]) assert.equal(f.balance(p.state), -60000);
});
test('a correction by somebody else stays when the answer to the first sending was lost', async () => {
  const e = write(an, row('chi', 50000, A)); await post(an); await sync(binh); write(binh, { ...e, amount: 70000 }); await sync(binh);
  await all(); for (const p of [an, binh, chi]) { assert.equal(f.balance(p.state), -70000); assert.deepEqual(p.state.out, []); }
});
test('an entry written and removed without a network never shows on another phone', async () => {
  const e = write(an, row('chi', 50000, A)); write(an, { ...e, gone: 1 }); await sync(an);
  const { news } = await sync(binh); assert.deepEqual(news, []); assert.equal(f.balance(binh.state), 0); assert.equal(f.entryOf(binh.state, e.id), undefined);
});
test('a removal that is undone brings the entry back for everybody', async () => {
  const e = write(an, row('chi', 50000, A)); await all();
  write(an, { ...e, gone: 1 }); await all(); assert.equal(f.balance(binh.state), 0); write(an, { ...e, gone: 0 }); await all();
  for (const p of [an, binh, chi]) assert.equal(f.balance(p.state), -50000);
});
test('an entry opened before somebody else corrected it does not undo that correction', async () => {
  const { id } = write(an, row('chi', 50000, A)); await all();
  const opened = f.entryOf(binh.state, id); write(an, { ...f.entryOf(an.state, id), amount: 60000 }); await sync(an); await sync(binh);
  write(binh, { ...opened, note: 'Rau' }); const { lost } = await sync(binh); await all();
  assert.equal(f.balance(an.state), -60000); assert.equal(lost.length, 1);
});
test('an entry opened before somebody else removed it does not come back by saving it', async () => {
  const { id } = write(an, row('chi', 50000, A)); await all();
  const opened = f.entryOf(binh.state, id); write(an, { ...f.entryOf(an.state, id), gone: 1 }); await sync(an); await sync(binh);
  write(binh, { ...opened, note: 'Rau' }); await sync(binh); await all(); assert.equal(f.balance(an.state), 0);
});
test('new names are no news about money, and neither is a removal', async () => {
  const e = write(an, row('chi', 50000, A)); await all();
  write(an, person('Dũng')); write(an, { ...e, gone: 1 }); await sync(an); assert.deepEqual((await sync(binh)).news, []);
});
test('an answer that comes in twice does not announce the own entry', async () => {
  await all(); write(an, row('chi', 50000, A)); const going = await post(an); take(an, going); assert.deepEqual(take(an, going).news, []); assert.equal(f.balance(an.state), -50000);
});
test('what a person wrote before being taken out still arrives and still counts', async () => {
  write(chi, row('chi', 30000, C)); write(an, { ...f.people(an.state).find(p => p.id === C), gone: 1 }); await sync(an); await all();
  for (const p of [an, binh, chi]) { assert.equal(f.balance(p.state), -30000); assert.deepEqual(f.people(p.state).map(x => x.note), ['An', 'Bình']); assert.deepEqual(f.monthView(p.state, '2026-12').people.filter(x => x.gone).map(x => [x.name, x.spent]), [['Chi', 30000]]); }
});
test('all phones show entries of the same moment in the same order', async () => {
  const one = write(an, row('chi', 1000, A, { id: '0'.repeat(16), at: 5 })), two = write(binh, row('chi', 2000, B, { id: 'f'.repeat(16), at: 5 }));
  for (const p of [an, binh]) write(p, p === an ? two : one);                      // each phone has them in another order
  const order = p => f.monthView(p.state, '2026-12').days[0].items.map(e => e.id); assert.deepEqual(order(an), order(binh));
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

test('a full parcel of the longest notes goes through', async () => {
  for (let i = 0; i < 50; i++) write(an, row('chi', 999999999, A, { note: 'ệ'.repeat(120), at: Date.UTC(2026, 11, 25) }));
  await sync(an); assert.equal(an.state.out.length, 0); await sync(binh); assert.equal(f.monthView(binh.state, '2026-12').days[0].items[0].note.length, 120);
});
test('a person or a fund name that makes no sense is refused', async () => {
  const good = { ...person('Dũng'), base: 0 }, name = { ...good, id: 'ten', kind: 'ten' };
  assert.equal((await call('/api/sync', 'POST', { since: 0, entries: [good, name] })).status, 200);
  for (const bad of [{ ...good, note: ' ' }, { ...good, note: '' }, { ...good, amount: 5 }, { ...good, who: A }, { ...good, id: '"><b>' }, { ...good, id: 'ten' }, { ...name, id: A }, { ...name, gone: 1 }, { ...name, note: ' ' }, { ...row('chi', 5000, A), base: 0, date: '0202-12-25' }])
    assert.equal((await call('/api/sync', 'POST', { since: 0, entries: [bad] })).status, 400, JSON.stringify(bad));
});
test('a fund takes 10.000 entries and not one more, and does not count those of another fund', async () => {
  const other = 'b2'.repeat(16), one = () => [{ ...row('chi', 1000, A), base: 0 }], taken = async (key, sent = one()) => (await (await call('/api/sync', 'POST', { since: 1e9, entries: sent }, key)).json()).entries.length;
  await env.DB.prepare("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 9995) INSERT INTO entries SELECT fund, 'x' || i, 'chi', 1, 'x', '', '2026-01-01', 1, 0, 1 FROM n, funds").run();
  await call('/api/fund', 'PUT', undefined, other); assert.deepEqual([await taken(KEY), await taken(KEY), await taken(other)], [1, 0, 1]);
});
test('a correction changes everything a person can type, on every phone', async () => {
  const e = write(an, row('chi', 50000, A, { note: 'Rau' })); await all(); const next = { ...e, amount: 80000, who: B, note: 'Cá', date: '2026-12-24' };
  write(binh, next); await all(); for (const p of [an, binh, chi]) assert.partialDeepStrictEqual(f.entryOf(p.state, e.id), next);
});
test('money in that is sent again as money out changes nothing', async () => {
  const e = write(an, row('gop', 50000, A)); await sync(an); write(an, { ...e, kind: 'chi', amount: 80000 }); await sync(an); await all(); for (const p of [an, binh]) assert.equal(f.balance(p.state), 50000);
});
test('asking for news changes nothing in the fund', async () => {
  const { rev } = an.state; for (let i = 0; i < 3; i++) await sync(binh); await sync(an); assert.equal(an.state.rev, rev);
});
test('opening a fund a second time does not cut off phones that already follow it', async () => {
  await call('/api/fund', 'PUT'); write(an, row('chi', 50000, A)); await sync(an); await sync(binh); assert.equal(f.balance(binh.state), -50000);
});
test('funds made earlier are still found by their key, and the key itself is not kept', async () => {
  const [{ fund }] = (await env.DB.prepare('SELECT * FROM funds').all()).results; assert.equal(fund, '36db0db34665da4c31aebc0dd29bba3f');
  const { results } = await env.DB.prepare('SELECT * FROM entries').all(); assert.ok(!JSON.stringify(results).includes(KEY));
});
test('one address that makes too many funds is stopped, others are not', async () => {
  const seen = {}; env.NEW_FUND.limit = async ({ key }) => ({ success: (seen[key] = (seen[key] ?? 0) + 1) <= 1 });
  const make = async from => (await worker.fetch(new Request('https://quy.test/api/fund', { method: 'PUT', headers: { authorization: 'Bearer ' + f.newKey(), 'cf-connecting-ip': from } }), env)).status;
  assert.deepEqual([await make('192.0.2.1'), await make('192.0.2.1'), await make('192.0.2.2')], [200, 429, 200]);
});
test('one address that talks too often is stopped before the book is read, and a home with IPv6 counts as one', async () => {
  const seen = {}; env.SYNC.limit = async ({ key }) => ({ success: (seen[key] = (seen[key] ?? 0) + 1) <= 1 }); env.DB = null;
  const talk = async from => { try { return (await worker.fetch(new Request('https://quy.test/api/sync', { method: 'POST', body: '{"since":0,"entries":[]}', headers: { authorization: 'Bearer ' + KEY, 'cf-connecting-ip': from } }), env)).status; } catch { return 'let through'; } };
  assert.deepEqual([await talk('2001:db8:1:2:3::1'), await talk('2001:db8:1:2:ffff::9'), await talk('2001:db8:1:3::1'), await talk('192.0.2.1'), await talk('192.0.2.1')], ['let through', 429, 'let through', 'let through', 429]);
});
test('a field the service does not know is left out, however deep it is', async () => {
  const e = f.waiting(f.put(f.emptyState(), row('chi', 5000, A)))[0]; e.x = JSON.parse('['.repeat(1500) + ']'.repeat(1500));
  const r = await call('/api/sync', 'POST', { since: 0, entries: [e] }); assert.equal(r.status, 200); assert.ok((await r.json()).entries.some(x => x.id === e.id && !('x' in x)));
});
test('an entry far ahead can be reached month by month, and back', () => {
  let s = f.emptyState(); for (const date of ['2026-11-02', '2027-03-01', '2199-12-31']) s = f.put(s, row('chi', 5000, 'x', { date }));
  const go = (from, by) => f.monthBeside(s, from, by, '2026-12');
  assert.deepEqual(['2026-11', '2026-12', '2027-03', '2199-12'].map(m => go(m, 1)), ['2026-12', '2027-03', '2199-12', '']);
  assert.deepEqual(['2199-12', '2027-03', '2026-12', '2026-01'].map(m => go(m, -1)), ['2027-03', '2026-12', '2026-11', '2025-12']);
  const [far] = s.out.filter(e => e.date > '2100'); s = f.put(s, { ...far, gone: 1 }); assert.equal(go('2027-03', 1), '');
});
test('undoing a removal that was already sent works, as it starts from the newest state', async () => {
  const { id } = write(an, row('chi', 50000, A)); await all(); const e = f.entryOf(an.state, id); write(an, { ...e, gone: 1 }); await sync(an);
  write(an, { ...e, gone: 0, rev: undefined }); const { lost } = await sync(an); await all(); assert.deepEqual([lost.length, f.balance(binh.state)], [0, -50000]);
});
test('no answer about money is kept by the browser', async () => {
  for (const r of [await call('/api/sync', 'POST', { since: 0, entries: [] }), await call('/api/fund', 'PUT')]) assert.equal(r.headers.get('cache-control'), 'no-store');
});
test('the app is never told an entry arrived when the database failed', async () => {
  write(an, row('chi', 50000, A)); env.DB.batch = async () => { throw new Error('D1_ERROR'); };
  assert.ok(await call('/api/sync', 'POST', { since: an.state.rev, entries: f.waiting(an.state) }).then(r => r.status, () => 500) >= 500);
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

test('a stored book with one damaged part is not taken', () => {
  const s = f.put(an.state, row('chi', 5000, A)), [e] = s.out;
  for (const bad of [{ me: 5 }, { rev: '1' }, { rev: undefined }, { out: null }, { out: [{ ...e, was: undefined }] }, ...['id', 'note', 'date', 'amount'].flatMap(k => [{ out: [{ ...e, [k]: undefined }] }, { entries: [{ ...e, [k]: null }] }]), { entries: [{ ...e, amount: 1.5 }] }]) assert.equal(f.readState(JSON.stringify({ ...s, ...bad })), null, JSON.stringify(bad));
  assert.deepEqual(f.readState(JSON.stringify(s)), s);
});
test('changes that wait for a network are still there after the app was closed', async () => {
  write(an, row('chi', 50000, A)); an.state = f.readState(JSON.stringify(an.state)); await sync(an); await sync(binh); assert.equal(f.balance(binh.state), -50000);
});
test('a fund without a name and a person nobody knows still have words to show', () => {
  assert.equal(f.fundName(f.emptyState()), 'Quỹ đi chợ'); assert.equal(f.nameOf(f.emptyState(), A), 'Không rõ');
});
test('a fund that starts the month in debt shows an empty tube', () => {
  const s = f.put(an.state, row('chi', 50000, A, { date: '2026-11-30' })); assert.deepEqual(f.purse(s, day), { left: -50000, of: -50000, part: 0 });
});
test('the money of a month begins anew on its first day, also over the year end', () => {
  let s = f.put(an.state, row('gop', 300000, A, { date: '2026-12-01' })); s = f.put(s, row('chi', 100000, A, { date: '2026-12-31' }));
  assert.deepEqual(f.purse(s, '2026-12-31'), { left: 200000, of: 300000, part: 67 }); assert.deepEqual(f.purse(s, '2027-01-01'), { left: 200000, of: 200000, part: 100 });
  assert.equal(f.monthView(s, '2027-01').days.length, 0);
});
test('the file for Excel goes by day, then by the time of writing, and keeps names and notes in one cell', () => {
  let s = f.put(an.state, { ...f.people(an.state)[0], note: '@An, "Út"' });
  for (const e of [row('chi', 3000, A, { at: 9, note: '+84' }), row('chi', 2000, A, { at: 8, note: 'một\nhai' }), row('chi', 1000, A, { at: 10, date: '2026-12-01', note: '-5' })]) s = f.put(s, e);
  const who = `"'@An, ""Út"""`; assert.deepEqual(f.toCsv(s).split('\r\n').slice(1, 4), [`2026-12-01,Đi chợ,${who},-1000,'-5`, `2026-12-25,Đi chợ,${who},-2000,"một\nhai"`, `2026-12-25,Đi chợ,${who},-3000,'+84`]);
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
