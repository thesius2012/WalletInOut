// Both ends of the inbox in one process: app/inbox.js asks, inbox/src/worker.js answers, SQLite holds the real tables in place of D1.
import test, { afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import worker from '../inbox/src/worker.js';
import * as app from '../app/inbox.js';
import { emptyState, takeItems } from '../app/core.js';

const DAY = 86400000, START = Date.UTC(2026, 11, 25, 5), tables = path.join(import.meta.dirname, '..', 'inbox', 'migrations');
function d1() {
  const db = new DatabaseSync(':memory:');
  for (const f of fs.readdirSync(tables).sort()) db.exec(fs.readFileSync(path.join(tables, f), 'utf8'));
  const ask = (sql, given = [], values = /\?1/.test(sql) ? [Object.fromEntries(given.map((v, i) => ['?' + (i + 1), v]))] : given) => ({
    bind: (...v) => { assert.ok(!v.includes(undefined), 'D1 refuses undefined'); return ask(sql, v); },
    first: async () => db.prepare(sql).get(...values) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...values).map(r => ({ ...r })) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...values).changes) } }),
  });
  return { prepare: sql => ask(sql), batch: async list => { const out = []; for (const x of list) out.push(await x.run()); return out; } };
}
let env, key, link;
const call = (route, opt) => worker.fetch(new Request(new URL(route, app.INBOX), { duplex: 'half', ...opt }), env);
const mine = (method, route = '/box', body, k = key) => call(route, { method, body, headers: { authorization: 'Bearer ' + k } });
const send = async (body, to = link) => { const r = await call(to, { method: 'POST', body }); return [r.status, await r.text()]; };
const bill = (sum, shop) => `Giao dịch thành công\n${sum}\nCửa hàng\n${shop}\nSố dư ví\n1.250.000đ`;
const fill = async (n, from = 0) => { for (let i = from; i < from + n; i++) assert.equal((await send(bill(`${10 + i}.000đ`, 'Quán ' + i)))[0], 200); };
const newBox = async () => { const k = app.newKey(); await app.openBox(k); return [k, await app.sendAddress(k)]; };

beforeEach(async () => {
  mock.timers.enable({ apis: ['Date'], now: START });
  mock.method(globalThis, 'fetch', (url, opt) => worker.fetch(new Request(url, opt), env));
  env = { DB: d1(), NEW_BOX: { limit: async () => ({ success: true }) } };
  [key, link] = await newBox();
});
afterEach(() => { mock.timers.reset(); mock.restoreAll(); });

/* ---- from the shortcut to the book ---- */
test('a payment sent to the link reaches the app that holds the key', async () => {
  assert.deepEqual(await send(JSON.stringify({ Text: bill('45.000đ', 'Phở Hòa') })), [200, 'Đã ghi 45.000đ, Phở Hòa']);
  const [{ id, ...item }, ...rest] = await app.waitingItems(key);
  assert.deepEqual([item, rest], [{ amount: 45000, place: 'Phở Hòa', at: START }, []]);
  await app.markDone(key, [id]);
  assert.deepEqual(await app.waitingItems(key), []);
});
test('the answer reads well for a large sum and without a shop', async () => {
  assert.deepEqual(await send('Thành công\n12.345.678đ'), [200, 'Đã ghi 12.345.678đ']);
});
test('payments come in the order they were made', async () => {
  await fill(3);
  assert.deepEqual((await app.waitingItems(key)).map(i => i.amount), [10000, 11000, 12000]);
});
test('a payment made after the box was emptied is not mistaken for an old one', async () => {
  await send(bill('45.000đ', 'Phở Hòa'));
  const first = await app.waitingItems(key), book = takeItems(emptyState(), first).state;
  await app.markDone(key, first.map(i => i.id));
  await send(bill('60.000đ', 'Xăng dầu'));
  assert.equal(takeItems(book, await app.waitingItems(key)).added, 1);
});
test('only the items named as done are removed, and naming none removes none', async () => {
  await fill(3);
  const [a, b, c] = (await app.waitingItems(key)).map(i => i.id);
  await app.markDone(key, []);
  assert.equal((await app.waitingItems(key)).length, 3);
  await app.markDone(key, [b]);
  assert.deepEqual((await app.waitingItems(key)).map(i => i.id), [a, c]);
});
test('a screen that shows no payment is refused with the reason, and nothing is kept', async () => {
  const [status, text] = await send('Xác nhận giao dịch\n45.000đ');
  assert.equal(status, 422); assert.match(text, /thành công/);
  assert.deepEqual(await app.waitingItems(key), []);
});
test('a long screen is read to where the shop stands', async () => {
  await send(`Thành công\n45.000đ\n${'Quảng cáo\n'.repeat(200)}Cửa hàng\nPhở Hòa`);
  assert.equal((await app.waitingItems(key))[0].place, 'Phở Hòa');
});
test('a screen of 20.000 bytes is read, one byte more is refused', async () => {
  const text = 'Thành công\n45.000đ\n', pad = 20000 - new TextEncoder().encode(text).length;
  assert.equal((await send(text + 'x'.repeat(pad)))[0], 200);
  assert.equal((await send(text + 'x'.repeat(pad + 1)))[0], 413);
});

/* ---- twice, and too many ---- */
test('two taps within a minute are one payment, a later one is another', async () => {
  await send(bill('45.000đ', 'Phở Hòa'));
  mock.timers.tick(59000);
  assert.deepEqual(await send(bill('45.000đ', 'Phở Hòa')), [200, '45.000đ vừa được ghi rồi.']);
  mock.timers.tick(2000);
  assert.match((await send(bill('45.000đ', 'Phở Hòa')))[1], /^Đã ghi/);
  assert.equal((await app.waitingItems(key)).length, 2);
});
test('another sum, another shop or another person in the same minute is another payment', async () => {
  const [, other] = await newBox();
  await send(bill('45.000đ', 'Phở Hòa'));
  for (const [sum, shop, to] of [['46.000đ', 'Phở Hòa', link], ['45.000đ', 'Bún Lan', link], ['45.000đ', 'Phở Hòa', other]])
    assert.match((await send(bill(sum, shop), to))[1], /^Đã ghi/);
});
test('a box takes 200 payments, then says it is full and keeps what it has', async () => {
  await fill(200);
  const [status, text] = await send(bill('5.000đ', 'Trà đá'));
  assert.equal(status, 507); assert.match(text, /đầy/);
  const items = await app.waitingItems(key);
  assert.deepEqual([items.length, items[0].amount], [200, 10000]);
  await app.markDone(key, [items[0].id]);
  assert.equal((await send(bill('5.000đ', 'Trà đá')))[0], 200);
});
test('many payments at the same moment do not overfill the box', async () => {
  await fill(195);
  const said = await Promise.all(Array.from({ length: 20 }, (_, i) => send(bill(`${500 + i}.000đ`, 'Quán'))));
  assert.equal(said.filter(([status]) => status === 200).length, 5);
  assert.equal((await app.waitingItems(key)).length, 200);
});
test('a full box of one person does not stop another', async () => {
  await fill(200);
  const [k, to] = await newBox();
  assert.equal((await send(bill('5.000đ', 'Trà đá'), to))[0], 200);
  assert.equal((await app.waitingItems(k)).length, 1);
});
test('a payment nobody fetches is kept for 60 days and then removed', async () => {
  await send(bill('45.000đ', 'Phở Hòa'));
  mock.timers.tick(60 * DAY - 60000); await worker.scheduled({}, env);
  assert.equal((await app.waitingItems(key)).length, 1);
  mock.timers.tick(120000); await worker.scheduled({}, env);
  assert.equal((await app.waitingItems(key)).length, 0);
});

/* ---- who may do what ---- */
test('only a whole key opens a box, and the link is no key', async () => {
  await send(bill('45.000đ', 'Phở Hòa'));
  for (const k of ['', key.slice(1), key + '0', key.toUpperCase().replace(/^./, 'A'), link.split('/').at(-1)])
    for (const [method, route] of [['GET', '/box'], ['PUT', '/box'], ['DELETE', '/box'], ['POST', '/box/done']]) assert.equal((await mine(method, route, undefined, k)).status, 401, method + route);
  assert.equal((await call('/box')).status, 401);
  assert.equal((await app.waitingItems(key)).length, 1);
});
test('one person can neither see, remove nor close what belongs to another', async () => {
  await send(bill('45.000đ', 'Phở Hòa'));
  const [item] = await app.waitingItems(key), [other] = await newBox();
  assert.deepEqual(await app.waitingItems(other), []);
  await app.markDone(other, [item.id]); await app.closeBox(other);
  assert.deepEqual(await app.waitingItems(key), [item]);
});
test('the link only takes payments: nothing can be read or removed with it', async () => {
  for (const method of ['GET', 'PUT', 'DELETE', 'PATCH']) assert.equal((await call(link, { method })).status, 405, method);
});
test('after turning it off the link is dead, and what waited is gone for good', async () => {
  await send(bill('45.000đ', 'Phở Hòa')); await app.closeBox(key);
  const [status, text] = await send(bill('45.000đ', 'Phở Hòa'));
  assert.equal(status, 404); assert.match(text, /không còn/);
  await app.openBox(key);
  assert.deepEqual(await app.waitingItems(key), []);
});
test('opening a box again keeps what waits in it', async () => {
  await send(bill('45.000đ', 'Phở Hòa')); await app.openBox(key);
  assert.equal((await app.waitingItems(key)).length, 1);
});
test('one address that opens too many boxes is stopped, others are not', async () => {
  const seen = {};
  env.NEW_BOX.limit = async ({ key: from }) => ({ success: (seen[from] = (seen[from] ?? 0) + 1) <= 2 });
  const open = async from => { const k = app.newKey(), r = await call('/box', { method: 'PUT', headers: { authorization: 'Bearer ' + k, 'cf-connecting-ip': from } }); return [r.status, (await send(bill('45.000đ', 'A'), await app.sendAddress(k)))[0]]; };
  assert.deepEqual([await open('192.0.2.1'), await open('192.0.2.1'), await open('192.0.2.1'), await open('192.0.2.2')], [[200, 200], [200, 200], [429, 404], [200, 200]]);
});
test('a list of done items that makes no sense is refused and removes nothing', async () => {
  await fill(2);
  for (const body of ['', '{', 'null', '{}', '{"ids":null}', '{"ids":"1"}', '{"ids":{"length":1}}', '{"ids":[1,"2"]}', '{"ids":[1.5]}', '{"ids":[null]}']) assert.equal((await mine('POST', '/box/done', body || undefined)).status, 400, body);
  assert.equal((await mine('POST', '/box/done', JSON.stringify({ ids: [1], x: 'x'.repeat(20000) }))).status, 413);
  assert.equal((await app.waitingItems(key)).length, 2);
});
test('the browser lets the app ask, read every answer and keep none of them', async () => {
  const before = await call('/box', { method: 'OPTIONS' });
  assert.equal(before.status, 204);
  for (const method of ['GET', 'PUT', 'POST', 'DELETE']) assert.ok(before.headers.get('access-control-allow-methods').includes(method), method);
  for (const name of ['authorization', 'content-type']) assert.ok(before.headers.get('access-control-allow-headers').includes(name), name);
  for (const r of [before, await mine('GET'), await mine('GET', '/box', undefined, 'x'), await mine('GET', '/nothing')]) assert.equal(r.headers.get('access-control-allow-origin'), '*');
  assert.equal((await mine('GET')).headers.get('cache-control'), 'no-store');
});

/* ---- when things fail ---- */
test('the phone is never told a payment was written when the database failed', async () => {
  env.DB.prepare = () => { throw new Error('D1_ERROR'); };
  const status = await send(bill('45.000đ', 'Phở Hòa')).then(([s]) => s, () => 500);
  assert.ok(status >= 500);
});
test('the app takes no failed answer for a good one', async () => {
  for (const status of [401, 404, 429, 500, 503]) {
    globalThis.fetch.mock.mockImplementation(async () => Response.json({ items: [], ok: true }, { status }));
    for (const ask of [app.openBox, app.closeBox, app.waitingItems, k => app.markDone(k, [1])]) await assert.rejects(ask(key), String(status));
  }
});
test('an inbox that never answers does not hold the app up', async t => {
  t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort());
  globalThis.fetch.mock.mockImplementation((url, { signal } = {}) => new Promise((_, no) => { if (signal?.aborted) no(signal.reason); }));
  await assert.rejects(app.waitingItems(key));
});
test('every key is new, and neither the link nor an address asked holds it', async () => {
  const keys = new Set(Array.from({ length: 50 }, app.newKey));
  assert.equal(keys.size, 50);
  for (const k of keys) assert.match(k, /^[0-9a-f]{64}$/);
  await app.waitingItems(key); await app.markDone(key, [1]);
  for (const url of [link, ...globalThis.fetch.mock.calls.map(x => String(x.arguments[0]))]) assert.ok(!url.includes(key) && !url.includes(key.slice(0, 32)), url);
});
