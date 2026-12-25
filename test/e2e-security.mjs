// Attacks a local copy of the app, the inbox and the shared fund. Each step states the safe behaviour: HOLE means it does not hold.  node test/e2e-security.mjs
// Nothing leaves this computer: every address outside localhost is answered or refused here.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';
import { dayKey, emptyState, readBackup, shiftMonth, toCsv, makeBackup, mergeBackup } from '../app/core.js';
import { limitOf } from '../app/budget.js';
import { FUND, fundLink, readInvite } from '../app/fund-link.js';
import { INBOX } from '../app/inbox.js';
import { checksum, readQr } from '../app/pay.js';
import { overviewScreen } from '../app/views.js';
import { build as buildFund } from '../quy/build.mjs';
import { build } from '../tools/build.mjs';
import { serve } from '../tools/serve.mjs';

const root = path.join(import.meta.dirname, '..'), inbox = path.join(root, 'inbox'), api = 'http://localhost:8789', url = 'http://localhost:5184/', shared = 'http://localhost:8791', DAY = 86400000;
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'chi-tieu-security-')), dist = path.join(temp, 'site'), data = path.join(temp, 'db');
const wait = ms => new Promise(r => setTimeout(r, ms));

/* ---- a local copy of everything ---- */
build(dist);
for (const f of fs.readdirSync(dist).filter(f => /\.(js|html)$/.test(f))) { const at = path.join(dist, f); fs.writeFileSync(at, fs.readFileSync(at, 'utf8').replaceAll(INBOX, api).replaceAll(FUND, shared)); }
for (const f of ['inbox.js', 'fund-link.js']) assert.ok(!fs.readFileSync(path.join(dist, f), 'utf8').includes('workers.dev'), 'the copy still points at the real service');
const cli = path.join(inbox, 'node_modules', 'wrangler', 'bin', 'wrangler.js'), env = { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true', CLOUDFLARE_CF_FETCH_ENABLED: 'false' };
const fileOf = data => { const d1 = path.join(data, 'v3', 'd1', 'miniflare-D1DatabaseObject'); return path.join(d1, fs.readdirSync(d1).find(f => /^[0-9a-f]{64}\.sqlite$/.test(f))); };
const tables = (cwd, name, to) => promisify(execFile)(process.execPath, [cli, 'd1', 'migrations', 'apply', name, '--local', '--persist-to', to], { cwd, env }), ask = file => (text, ...values) => { const db = new DatabaseSync(file); try { return db.prepare(text).all(...values); } finally { db.close(); } };
// The shared fund runs from a copy too, so quy/dist stays as it is.
const quy = path.join(temp, 'quy'), quyData = path.join(temp, 'quy-db'), quySource = fs.readFileSync(path.join(root, 'quy', 'src', 'worker.js'), 'utf8');
fs.mkdirSync(quy); for (const f of ['src', 'migrations', 'wrangler.toml']) fs.cpSync(path.join(root, 'quy', f), path.join(quy, f), { recursive: true }); buildFund(path.join(quy, 'dist'));
await Promise.all([tables(inbox, 'chi-tieu', data), tables(quy, 'quy-di-cho', quyData)]);
const dbFile = fileOf(data), quyFile = fileOf(quyData), sql = ask(dbFile), quySql = ask(quyFile);

// Made-up keys, one box for each attack.
const keyOf = n => createHash('sha256').update('local test ' + n).digest('hex'), boxOf = key => createHash('sha256').update(key).digest('hex').slice(0, 32);
const NAMES = ['owner', 'other', 'crash', 'huge', 'race', 'old', 'markup', 'hidden'], key = Object.fromEntries(NAMES.map(n => [n, keyOf(n)])), box = Object.fromEntries(NAMES.map(n => [n, boxOf(key[n])]));
for (const n of NAMES) sql('INSERT INTO boxes (box, made) VALUES (?, ?)', box[n], Date.now() - 90 * DAY);
sql('INSERT INTO items (box, amount, place, at) VALUES (?, 45000, ?, ?)', box.old, 'old shop', Date.now() - 61 * DAY);
{ const db = new DatabaseSync(dbFile), add = db.prepare('INSERT INTO items (box, amount, place, at) VALUES (?, ?, ?, ?)'); db.exec('BEGIN'); for (let i = 0; i < 199; i++) add.run(box.race, 1000 + i, 'shop', Date.now() - DAY); db.exec('COMMIT'); db.close(); }

let log = '';
const start = (cwd, ...args) => { const s = spawn(process.execPath, [cli, 'dev', '--local', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'], env }); s.stdout.on('data', d => { log += d; }); s.stderr.on('data', d => { log += d; }); return s; };
const services = [start(inbox, '--port', '8789', '--persist-to', data, '--test-scheduled'), start(quy, '--port', '8791', '--persist-to', quyData)];
process.on('exit', () => {
  for (const s of services) try { execFileSync('taskkill', ['/pid', String(s.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { s.kill(); }
  try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* the system clears its temporary folder */ }
});
for (const at of [api, shared]) for (let i = 0; ; i++) { try { await fetch(at); break; } catch { if (i > 60) throw new Error('the service does not start\n' + log); await wait(300); } }
const server = await serve(dist, 5184), browser = await chromium.launch({ channel: 'msedge' });

/* ---- tools ---- */
let holes = 0, held = 0;
const step = async (name, run) => {
  try { await run(); held++; console.log('ok    ' + name); }
  catch (e) { holes++; console.log('HOLE  ' + name + '\n        ' + String(e.message).split(/\n?\+ actual - expected/)[0].split('\n').filter(Boolean).join(' ').slice(0, 260)); }
};
const mine = (k, method = 'GET', route = '/box', body) => fetch(api + route, { method, headers: { authorization: 'Bearer ' + k }, body });
const itemsOf = async k => (await (await mine(k)).json()).items;
const send = (name, body) => fetch(`${api}/in/${box[name]}`, { method: 'POST', body });
const screen = (sum, shop) => `Giao dịch thành công\n${sum}\nCửa hàng\n${shop}\nMã giao dịch: #123456789012\nSố dư ví\n1.250.000đ`;
const bill = (id, more = {}) => ({ id, amount: 45000, date: '2026-12-01', cat: 'an', note: 'x', at: 1, ...more });
const asked = [];                                        // every address outside this computer
async function openApp(state, { hash = '', opt = {}, before, at = url } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, hasTouch: true, serviceWorkers: 'block', ...opt }), errors = [];
  await ctx.route(u => u.hostname !== 'localhost', r => { const u = r.request().url(); asked.push(u); return u.startsWith('https://dl.vietqr.io/') ? r.fulfill({ contentType: 'text/html', body: 'bank' }) : r.abort(); });
  await before?.(ctx);
  const p = await ctx.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', e => errors.push(e.message));
  await p.goto(at + 'xong.html'); await p.evaluate(s => localStorage.setItem('chitieu:v1', s), JSON.stringify({ ...emptyState(), ...state })); await p.goto(at + hash);
  return Object.assign(p, { errors, done: () => ctx.close(), book: () => p.evaluate(() => JSON.parse(localStorage.getItem('chitieu:v1'))) });
}
const tab = (p, name) => p.evaluate(h => { location.hash = h; }, { 'Cài đặt': 'caidat', 'Tháng': 'bao-cao', 'Lịch sử': 'giao-dich' }[name]);
async function until(check, ms = 5000) { for (const end = Date.now() + ms; ;) { const v = await check(); if (v || Date.now() > end) return v; await wait(100); } }
const restore = async (p, file) => { await tab(p, 'Cài đặt'); await p.locator('#file').setInputFiles({ name: 'b.txt', mimeType: 'text/plain', buffer: Buffer.from(typeof file === 'string' ? file : JSON.stringify(file)) }); await p.locator('#toast.show').waitFor(); };
const MARK = `"'><img src=x onerror=window.__x=1><script>window.__x=1</script>`;
const clean = async (p, where) => { await wait(60); assert.deepEqual(await p.evaluate(() => [window.__x ?? null, document.querySelectorAll('img, body script, iframe').length]), [null, 0], 'markup came alive on ' + where); };

/* ---- the inbox: who gets in ---- */
await step('a box opens only with its own key', async () => {
  await send('owner', screen('45.000đ', 'Phở Hòa')); assert.equal((await itemsOf(key.owner)).length, 1);
  const auth = async a => (await fetch(api + '/box', { headers: a === null ? {} : { authorization: a } })).status;
  for (const a of [null, 'Bearer ' + box.owner, 'bearer ' + key.owner, 'Basic ' + key.owner, `Bearer ${key.owner}' OR 1=1`, 'Bearer ' + key.owner.toUpperCase(), 'Bearer %']) assert.equal(await auth(a), 401, String(a).slice(0, 12));
  assert.deepEqual(await itemsOf(box.owner + box.owner), [], 'the box name works as a key');
  for (const [method, route] of [['GET', '/box?box=' + box.owner], ['DELETE', '/box'], ['POST', '/box/done'], ['PUT', '/box']]) assert.equal((await fetch(api + route, { method, headers: { 'x-http-method-override': 'GET', 'x-original-url': '/box' } })).status, 401, method + route);
  for (const method of ['GET', 'PUT', 'DELETE', 'PATCH']) { const r = await fetch(`${api}/in/${box.owner}`, { method }); assert.equal(r.status, 405); assert.doesNotMatch(await r.text(), /45|Phở/); }
  for (const route of ['/in/', '/in/%27%20OR%201=1', '/in/' + box.owner + '%00', '/__proto__', '//box', '/box/']) assert.equal((await mine(key.owner, 'GET', route)).status, 404, route);
});
await step('another user cannot delete or close what is not theirs', async () => {
  const [item] = await itemsOf(key.owner);
  assert.equal((await mine(key.other, 'POST', '/box/done', JSON.stringify({ ids: [item.id] }))).status, 200);
  for (const ids of [`${item.id} OR 1=1`, [`${item.id}) OR (1=1`], [1.5], [null], { length: 1 }]) assert.equal((await mine(key.other, 'POST', '/box/done', JSON.stringify({ ids }))).status, 400);
  await mine(key.other, 'DELETE'); await mine(key.other, 'PUT'); assert.equal((await itemsOf(key.owner)).length, 1);
});
await step('SQL in a shop name stays a shop name', async () => {
  const name = `x'); DELETE FROM items; --`; await send('owner', screen('46.000đ', name)); const items = await itemsOf(key.owner);
  assert.equal(items.length, 2); assert.equal(items[1].place, name);
});
await step('only sum, place and time are stored, and nothing of the screen is logged', async () => {
  const kept = JSON.stringify([sql('SELECT * FROM items WHERE box = ?', box.owner), sql('SELECT * FROM boxes')]) + log;
  assert.doesNotMatch(kept, /1250000|1\.250\.000|123456789012|Số dư|thành công/);
  await mine(key.owner, 'POST', '/box/done', JSON.stringify({ ids: (await itemsOf(key.owner)).map(i => i.id) })); assert.equal(sql('SELECT * FROM items WHERE box = ?', box.owner).length, 0, 'fetched items stay in the database');
});

/* ---- the inbox: abuse ---- */
await step('a box never holds more than the app can empty, also when many arrive at once', async () => {
  let before = 199;                                      // the count and the write are two trips to the database, so it takes a few tries to meet between them
  for (let round = 0; round < 12 && before <= 200; round++) {
    const full = await itemsOf(key.race); if (full.length >= 199) await mine(key.race, 'POST', '/box/done', JSON.stringify({ ids: full.slice(0, full.length - 195).map(i => i.id) }));
    await Promise.all(Array.from({ length: 30 }, (_, i) => send('race', `Thành công\n${20 + i}.000đ\nCửa hàng\nS${round}-${i}`))); before = (await itemsOf(key.race)).length;
  }
  const p = await openApp({ inboxKey: key.race });
  const empty = await until(async () => !(await itemsOf(key.race)).length); await p.reload(); await wait(500); const left = (await itemsOf(key.race)).length; await p.done();
  assert.ok(empty && !left, `the box held ${before}; after the app took them in twice, ${left} are still there`);
});
await step('no sum from the link can make the backup unreadable', async () => {
  const r = await send('huge', screen('999.999.999.999.999.999.999đ', 'Shop')), says = await r.text(), p = await openApp({ inboxKey: key.huge, expenses: [bill('own')] });
  if (r.ok) await until(async () => (await p.book()).expenses.length > 1); const book = await p.book(); await p.done();
  try { readBackup(makeBackup(book)); } catch (e) { assert.fail(`the inbox said "${says}", the app took it in, and its own backup is refused: ${e.message}`); }
});
await step('an item nobody fetches is gone after 60 days', async () => {
  await mine(key.other, 'PUT'); await send('other', screen('47.000đ', 'Shop')); await fetch(api + '/__scheduled?cron=*+*+*+*+*').catch(() => {}); await wait(300);
  assert.equal(sql('SELECT * FROM items WHERE at < ?', Date.now() - 60 * DAY).length, 0, 'an item of 61 days is still in the database after other use of the service and a scheduled run');
});
await step('malformed input is refused, not a crash', async () => {
  const bad = [];
  for (const [name, ask] of [
    ['done: null', () => mine(key.crash, 'POST', '/box/done', 'null')], ['done: not JSON', () => mine(key.crash, 'POST', '/box/done', '{')],
    ['in: nested JSON', () => send('crash', '['.repeat(9999) + ']'.repeat(9999))], ['in: endless sum', () => send('crash', 'Thành công\n1' + '.999'.repeat(200) + 'đ')],
    ['in: zero', () => send('crash', 'Thành công\n0.000đ')], ['in: null', () => send('crash', 'null')], ['in: __proto__', () => send('crash', '{"__proto__":{"a":"b"}}')], ['in: too long', () => send('crash', 'x'.repeat(20001))],
  ]) { const r = await ask(); await r.text(); if (r.status < 400 || r.status > 499) bad.push(`${name} -> ${r.status}`); }
  assert.deepEqual(bad, [], 'wrong answers: ' + bad.join(', '));
});
await step('a large body is refused on every path, also without a box', async () => {
  assert.equal((await send('crash', 'x'.repeat(1e6))).status, 413);
  const r = await mine(keyOf('nobody'), 'POST', '/box/done', JSON.stringify({ ids: [], x: 'x'.repeat(1e6) })); assert.ok([400, 401, 404, 413].includes(r.status), `/box/done read 1 MB from a key without a box and said ${r.status}`);
});
await step('no text that the link accepts keeps the service busy', async () => {
  const slow = [];                                       // sent in pieces, so there is no content-length to stop it
  for (const [name, s] of Object.entries({ groups: '1' + '.111'.repeat(4900), digits: '1'.repeat(19900), lines: '1.111\n'.repeat(3300), spaces: '1.111' + ' '.repeat(19000) + 'x', 'accents in the wrong order': 'a' + '\u0315\u0300\u05ae\u0300'.repeat(4900) })) {
    const times = []; for (let i = 0; i < 3; i++) { const t = performance.now(); await (await fetch(`${api}/in/${box.crash}`, { method: 'POST', duplex: 'half', body: new Blob(['thanh cong\n' + s]).stream() })).text(); times.push(performance.now() - t); }
    if (Math.min(...times) > 60) slow.push(`${name}: ${Math.round(Math.min(...times))} ms`);
  }
  assert.deepEqual(slow, [], 'slow: ' + slow.join(', '));
});

/* ---- the app: what others put on the screen ---- */
await step('markup in a shop name or a backup is shown, never run', async () => {
  await send('markup', `Thành công\n45.000đ\nCửa hàng\n${MARK}`);
  const p = await openApp({}), id = MARK + 'id';
  await restore(p, { app: 'chi-tieu', v: 1, budget: 5e6, plans: { '2026-12': { income: 5e6, save: 1e6, limits: { [id]: 40000 } } }, marks: { 25: MARK, 26: MARK, 1: MARK }, categories: [{ id, name: MARK, icon: MARK }], expenses: [bill(MARK, { cat: id, note: MARK, payee: MARK, date: '2026-12-24' }), bill('b', { cat: 'gone' + MARK })] }); await clean(p, 'Cài đặt');
  await p.locator('.item[data-do=category]', { hasText: 'onerror' }).first().tap(); await clean(p, 'the category sheet'); await p.locator('#sheet [data-do=close]').tap();
  await p.evaluate(k => { const s = JSON.parse(localStorage.getItem('chitieu:v1')); localStorage.setItem('chitieu:v1', JSON.stringify({ ...s, inboxKey: k })); }, key.markup);
  await p.goto(url); await p.reload(); await p.locator('.notice', { hasText: 'onerror' }).waitFor(); await clean(p, 'the question about a MoMo payment');
  await p.locator('.chip', { hasText: 'onerror' }).tap(); await clean(p, 'the message'); await tab(p, 'Tháng'); await clean(p, 'Báo cáo'); for (const h of ['tong-quan', 'chia-quy', 'han-muc', 'lich', 'lich-moc', 'quy-' + encodeURIComponent(id), 'bu-' + encodeURIComponent(id)]) { await p.evaluate(x => { location.hash = x; }, h); await clean(p, h); }
  await tab(p, 'Lịch sử'); await clean(p, 'Lịch sử'); await p.locator('.item', { hasText: 'onerror' }).first().tap(); await p.locator('#note').waitFor(); await clean(p, 'the edit screen'); assert.deepEqual(p.errors, []); await p.done();
});
const field = (id, v) => id + String(v.length).padStart(2, '0') + v, seal = s => s + '6304' + checksum(s + '6304');
const code = (account, name, purpose) => seal(field('00', '01') + field('01', '12') + field('38', field('00', 'A000000727') + field('01', field('00', '970436') + field('01', account)) + field('02', 'QRIBFTTA')) + field('54', '45000') + field('59', name) + field('62', field('08', purpose)));
await step('a QR code cannot add markup or change where the bank link goes', async () => {
  assert.equal(readQr(code('1&am=9', 'A', 'B')).payee, null); assert.equal(readQr(code('123', 'A', 'B').slice(0, -1) + 'x'), null);
  const text = code('0000000000', '<img src=x onerror=window.__x=1>', 'x&ba=9@evil&url=//evil#"<b>'), fake = `export const scanCamera = async (v, found) => { setTimeout(() => found(${JSON.stringify(text)}), 50); return () => {}; };`;
  const p = await openApp({ payApp: 'mb' }, { before: ctx => ctx.route('**/scan.js', r => r.fulfill({ contentType: 'text/javascript', body: fake })) });
  await p.goto(url + '#them'); await p.locator('[data-do=scan]').tap(); await p.waitForURL('https://dl.vietqr.io/**'); const link = new URL(p.url());
  assert.deepEqual([...link.searchParams], [['app', 'mb'], ['am', '45000'], ['tn', 'x ba 9 evil url evil b'], ['ba', '0000000000@vcb'], ['url', url + 'xong.html']]); assert.equal(link.hash, '');
  await p.goto(url + '#lichsu'); await clean(p, 'Lịch sử after a scan'); await p.done();
});
await step('a backup cannot replace own entries, settings or the inbox key', () => {
  const now = { ...emptyState(), expenses: [bill('own')], budget: 7, inboxKey: 'k'.repeat(64), payApp: 'mb' };
  const file = readBackup('{"app":"chi-tieu","v":1,"__proto__":{"polluted":1},"inboxKey":"evil","payApp":"evil","pending":"own","budget":9,"categories":[{"id":"an","name":"evil","icon":""},{"id":"__proto__","name":"p","icon":""}],"expenses":[{"id":"own","amount":1,"date":"2026-12-01","cat":"__proto__","note":"evil"}]}');
  const { state } = mergeBackup(now, file);
  assert.deepEqual([state.expenses, state.budget, state.inboxKey, state.payApp, state.pending, state.categories[0].name, {}.polluted], [now.expenses, 7, now.inboxKey, 'mb', '', 'Ăn uống', undefined]);
  for (const e of [{ amount: 1e300 }, { amount: -1 }, { amount: 1.5 }, { date: '2026-02-31' }, { note: { a: 1 } }, { id: '' }]) assert.throws(() => readBackup(JSON.stringify({ app: 'chi-tieu', categories: [], expenses: [bill('x', e)] })), JSON.stringify(e));
});
await step('after any accepted backup, MoMo payments still arrive and a category can be chosen', async () => {
  await send('hidden', screen('48.000đ', 'Shop')); const p = await openApp({});
  await restore(p, { app: 'chi-tieu', v: 1, budget: 0, categories: emptyState().categories.map(x => ({ ...x, hidden: true })), expenses: [bill('a')] });
  await p.evaluate(k => { const s = JSON.parse(localStorage.getItem('chitieu:v1')); localStorage.setItem('chitieu:v1', JSON.stringify({ ...s, inboxKey: k })); }, key.hidden);
  await p.goto(url + '#ghi'); await p.reload(); await until(async () => (await p.book()).expenses.length > 1, 2500);
  const cats = await p.locator('.cat, .chip').count(), got = (await p.book()).expenses.length > 1, says = await p.locator('#toast').textContent(); await p.done();
  assert.ok(got && cats, `every category is hidden: ${cats} to choose from, payment taken in: ${got}, the app says "${says}"`);
});
await step('after any accepted backup, a new expense can still be saved', async () => {
  const p = await openApp({}), size = 5 * 1024 * 1024 - (await p.evaluate(() => localStorage.getItem('chitieu:v1').length)) - 500;
  await restore(p, { app: 'chi-tieu', v: 1, budget: 0, categories: [], expenses: Array.from({ length: 50 }, (_, i) => bill('f' + i, { note: 'x'.repeat(Math.floor(size / 50) - 80) })) });
  const undo = p.locator('#toast button'), took = (await p.book()).expenses.length; if (await undo.count()) await undo.tap();
  await p.evaluate(() => { location.hash = '#ghi'; }); await p.locator('.cat').first().tap(); await p.locator('#note').fill('y'.repeat(120));
  let saved = 0; for (; saved < 5; saved++) { const n = (await p.book()).expenses.length; await p.evaluate(() => { location.hash = '#them'; }); await p.locator('[data-key="4"]').tap(); await p.locator('[data-key="000"]').tap(); await p.locator('.cat').first().tap(); await p.locator('#note').fill('y'.repeat(120)); await p.locator('.save').tap(); if ((await p.book()).expenses.length === n) break; }
  const says = await p.locator('#toast').textContent(); await p.done(); assert.equal(saved, 5, `a file of ${took} entries filled the storage, there is no undo, and after ${saved} new expenses the app says "${says}"`);
});
await step('after any accepted backup, the app still starts', async () => {
  const half = '\ud800', day = dayKey(new Date()), p = await openApp({ expenses: [bill('own')] });      // half a character cannot go into an address
  await restore(p, { app: 'chi-tieu', v: 1, categories: [{ id: half, name: 'A', icon: '' }], expenses: [bill('a', { cat: half, date: day })], plans: { [day.slice(0, 7)]: { income: 0, save: 0, limits: { [half]: 50000 } } } });
  await p.goto(url + 'xong.html'); await p.goto(url); await wait(300); const home = await p.locator('.home').count(), gear = await p.locator('a[href="#caidat"]').count(), errors = p.errors; await p.done();
  assert.ok(home && !errors.length, `the app opens empty at every start (${errors[0]}), ways to the settings and the backup button: ${gear}`);
});
await step('no small backup makes the app slow at every start', () => {
  const day = dayKey(new Date()), plans = {}; for (let i = 0; i < 8000; i++) plans[`${String(Math.floor(i / 12)).padStart(4, '0')}-${String(i % 12 + 1).padStart(2, '0')}`] = { income: 1, save: 0, limits: {} };
  const text = JSON.stringify({ app: 'chi-tieu', v: 1, categories: Array.from({ length: 3000 }, (_, i) => ({ id: 'c' + i, name: 'n', icon: '' })), expenses: [bill('a', { date: day })], plans });
  let file; try { file = readBackup(text); } catch { return; }      // refused is fine too
  const { state } = mergeBackup(emptyState(), file), t = performance.now(); overviewScreen(state, day, '', ''); const ms = Math.round(performance.now() - t);
  assert.ok(ms < 800, `a file of ${Math.round(text.length / 1000)} KB makes the first screen take ${ms} ms on this computer, and it grows with categories times periods`);
});
await step('a backup does not change limits the person has set', () => {
  const p = dayKey(new Date()).slice(0, 7), next = shiftMonth(p, 1), now = { ...emptyState(), expenses: [bill('own')], plans: { [p]: { income: 9e6, save: 0, limits: { an: 3e6 } } } };
  const { added, state } = mergeBackup(now, readBackup(JSON.stringify({ app: 'chi-tieu', v: 1, categories: [], expenses: [], plans: { [next]: { income: 1, save: 0, limits: { an: 1 } } }, moves: { [p]: { an: -3e6 } } })));
  assert.deepEqual([limitOf(state, p, 'an'), limitOf(state, next, 'an')], [3e6, 3e6], `the limit of 3.000.000 became ${limitOf(state, p, 'an')} now and ${limitOf(state, next, 'an')} next month; ${added} expenses came in, so the app says nothing is new and offers no undo`);
});
await step('no link to the app opens it broken', async () => {
  const bad = [];
  for (const hash of ['#__proto__', '#constructor', '#toString', '#nothing', '#quy-', '#quy-__proto__', '#bu-%', '#han-muc-constructor', '#bu-an']) { const p = await openApp({}, { hash }); await wait(150); if (!await p.locator('.home').count() || p.errors.length) bad.push(`${hash} (${p.errors[0] ?? 'empty screen'})`); await p.done(); }
  assert.deepEqual(bad, [], 'broken by ' + bad.join(', '));
});

/* ---- a new version that comes by itself ---- */
// A second copy of the app with a scanner that sees a code when it is told to.
const later = path.join(dist, 'next'), laterUrl = url + 'next/'; { const copy = path.join(temp, 'next'); fs.cpSync(dist, copy, { recursive: true }); fs.cpSync(copy, later, { recursive: true }); }
fs.writeFileSync(path.join(later, 'scan.js'), `export const scanCamera = async (v, found) => { window.__found = () => found(${JSON.stringify(code('0000000000', 'SHOP', 'x'))}); return () => {}; };`);
let versions = 0;
const openLater = async (state, before) => { const p = await openApp(state, { at: laterUrl, before, opt: { serviceWorkers: 'allow', isMobile: true } }); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForFunction(() => navigator.serviceWorker.controller); return p; };
const newVersion = p => { fs.appendFileSync(path.join(later, 'sw.js'), `\n// later ${++versions}`); return p.evaluate(async () => { const taken = new Promise(done => navigator.serviceWorker.addEventListener('controllerchange', done, { once: true })); await (await navigator.serviceWorker.ready).update(); await taken; }); };
await step('a new version waits while a sum is typed, then loads once', async () => {
  const p = await openLater({}); let loads = 0; p.on('load', () => loads++);
  await p.goto(laterUrl + '#them'); await p.locator('[data-key="4"]').tap(); await p.locator('[data-key="000"]').tap(); await newVersion(p); await wait(1500); assert.deepEqual([await p.locator('.sum').textContent(), loads], ['4.000 đ', 0]);
  await p.locator('[data-do=back]').tap(); await wait(3200); const n = loads; await p.done(); assert.equal(n, 1, `loaded ${n} times`);
});
await step('a new version does not cut off the way to the bank', async () => {
  const slow = ctx => ctx.route('https://dl.vietqr.io/**', async r => { await wait(2500); await r.fulfill({ contentType: 'text/html', body: 'bank' }).catch(() => {}); });      // a phone network
  const p = await openLater({ payApp: 'mb' }, slow); await p.goto(laterUrl + '#them'); await p.locator('[data-do=scan]').tap(); await p.waitForFunction(() => window.__found); await newVersion(p);
  await p.evaluate(() => { window.__found(); }); await wait(4500); const at = new URL(p.url()); await p.done(); assert.equal(at.hostname, 'dl.vietqr.io', `the payment is written down, but the app reloaded itself to ${at.hash} and the bank never opened`);
});
await step('a new version does not cut off a backup that is being shared', async () => {
  const p = await openLater({ expenses: Array.from({ length: 12 }, (_, i) => bill('e' + i)) }, ctx => ctx.addInitScript(() => { navigator.canShare = () => true; navigator.share = () => new Promise(() => { window.__sharing = true; }); }));
  await p.locator('[data-do=backup]').first().tap(); await p.waitForFunction(() => window.__sharing); await newVersion(p); await wait(2500); const still = await p.evaluate(() => window.__sharing === true); await p.done(); assert.ok(still, 'the page reloaded while the share sheet was open, so the backup is not marked as made');
});

/* ---- the shared fund ---- */
const fundKey = n => createHash('sha256').update('local fund ' + n).digest('hex').slice(0, 32), fundName = key => createHash('sha256').update('quy:' + key).digest('hex').slice(0, 32);
const talk = (key, method, route, body) => fetch(shared + route, { method, headers: { authorization: 'Bearer ' + key }, body: body === undefined || typeof body === 'string' ? body : JSON.stringify(body) });
const sync = (key, entries, since = 0) => talk(key, 'POST', '/api/sync', { since, entries }), held16 = c => c.repeat(16);
const line = (id, more = {}) => ({ id: held16(id), kind: 'chi', amount: 45000, who: held16('a'), note: '', date: dayKey(new Date()), at: 1, gone: 0, base: 0, ...more }), person = (note, more) => line('a', { kind: 'nguoi', amount: 0, who: '', note, ...more });
for (const n of ['mine', 'theirs', 'text', 'late', 'full', 'odd']) quySql('INSERT INTO funds (fund, made) VALUES (?, 1)', fundName(fundKey(n)));
const referers = [];
async function openFund(name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, hasTouch: true }), errors = []; await ctx.route(u => u.hostname !== 'localhost', r => { asked.push(r.request().url()); return r.abort(); });
  const p = await ctx.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', e => errors.push(e.message)); p.on('request', async r => { const h = await r.allHeaders().catch(() => ({})); if (h.referer) referers.push(h.referer); }); await p.goto(`${shared}/?quy=${fundKey(name)}`); return Object.assign(p, { errors, done: () => ctx.close() });
}
await step('a fund opens only with its own key, and other funds cannot reach it', async () => {
  const key = fundKey('mine'); await sync(key, [person('An'), line('1', { note: 'Phở' })]);
  for (const a of ['', 'Bearer ', 'bearer ' + key, 'Bearer ' + key.toUpperCase(), `Bearer ${key}' OR 1=1`]) assert.equal((await fetch(shared + '/api/sync', { method: 'POST', headers: { authorization: a }, body: '{"since":0,"entries":[]}' })).status, 401, a.slice(0, 8));
  for (const k of [fundName(key), fundKey('nobody')]) { const r = await sync(k, []); assert.equal(r.status, 404); assert.doesNotMatch(await r.text(), /Phở/); }
  for (const change of [line('1', { amount: 1, base: 1e9 }), line('1', { gone: 1, base: 1e9 }), line('1', { note: `'); DELETE FROM entries; --`, base: 1e9 })]) assert.equal((await sync(fundKey('theirs'), [change])).status, 200);
  const { entries } = await (await sync(key, [])).json(); assert.deepEqual(entries.map(e => [e.note, e.amount, e.gone]).sort(), [['An', 0, 0], ['Phở', 45000, 0]]);
  for (const [method, route] of [['OPTIONS', '/api/sync'], ['GET', '/api/sync'], ['GET', '/api/fund'], ['DELETE', '/api/fund']]) { const r = await talk(key, method, route); assert.equal(r.status, 404); assert.equal(r.headers.get('access-control-allow-origin'), null, 'another site may ask'); }
});
await step('an old or repeated change to a fund does not win over a newer one', async () => {
  const key = fundKey('mine'), one = async change => (await (await sync(key, [change], 1e6)).json()).entries[0], first = await one(line('2', { amount: 1000 }));
  const second = await one(line('2', { amount: 2000, base: first.rev })); assert.equal(second.amount, 2000);
  for (const change of [line('2', { amount: 1000 }), line('2', { amount: 1000, base: first.rev }), line('2', { kind: 'nguoi', amount: 0, who: '', note: 'x', base: 1e6 })]) { const now = await one(change); assert.deepEqual([now.kind, now.amount, now.rev], ['chi', 2000, second.rev]); }
});
await step('malformed entries are refused by the fund, not a crash', async () => {
  const bad = [], deep = `{"since":0,"entries":[${JSON.stringify(line('3')).slice(0, -1)},"x":${'['.repeat(1500)}${']'.repeat(1500)}}]}`;
  for (const [name, body] of Object.entries({ null: 'null', empty: '', 'not JSON': '{', 'a sum of zero': { since: 0, entries: [line('3', { amount: 0 })] }, 'a negative sum': { since: 0, entries: [line('3', { amount: -5 })] }, 'a huge sum': { since: 0, entries: [line('3', { amount: 1e15 })] }, 'no such day': { since: 0, entries: [line('3', { date: '2026-02-31' })] }, 'an id with markup': { since: 0, entries: [line('3', { id: '"><b>' })] }, 'the same id twice': { since: 0, entries: [line('3'), line('3')] }, 'a long note': { since: 0, entries: [line('3', { note: 'x'.repeat(121) })] }, '1 MB': 'x'.repeat(1e6) })) {
    const r = await talk(fundKey('odd'), 'POST', '/api/sync', body); await r.text(); if (r.status < 400 || r.status > 499) bad.push(`${name} -> ${r.status}`);
  }
  const r = await talk(fundKey('odd'), 'POST', '/api/sync', deep), got = await r.text(); if (r.status >= 500 || got.includes('[[')) bad.push(`a deeply nested extra field -> ${r.status}`);      // an unknown field may be left out instead
  assert.deepEqual(bad, [], 'wrong answers: ' + bad.join(', '));
});
await step('names and notes of other members are shown, never run', async () => {
  await sync(fundKey('text'), [person(MARK), { ...person(MARK), id: 'ten', kind: 'ten' }, line('1', { note: MARK }), line('2', { kind: 'gop', note: MARK })]);
  const p = await openFund('text'); await p.locator('.item', { hasText: 'onerror' }).waitFor(); await clean(p, 'the question who you are'); await p.locator('.item').first().tap(); await p.locator('.home').waitFor(); await clean(p, 'the home of the fund');
  for (const h of ['#caidat', '#di-cho', '#sua-' + held16('1')]) { await p.evaluate(x => { location.hash = x; }, h); await clean(p, h); } await p.evaluate(() => { location.hash = ''; });
  await sync(fundKey('text'), [line('4', { note: MARK })]); await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }); await p.locator('#toast.show', { hasText: 'onerror' }).waitFor(); await clean(p, 'the message about news'); assert.deepEqual(p.errors, []); await p.done();
});
await step('the key of a fund is not kept, logged, cached or passed on', async () => {
  const p = await openFund('mine'); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.locator('.item').first().waitFor();
  const kept = await p.evaluate(async () => (await Promise.all((await caches.keys()).map(async k => (await (await caches.open(k)).keys()).map(r => r.url)))).flat()); await p.done();
  assert.ok(kept.length > 10); assert.ok(!kept.some(u => u.includes('quy=') || u.includes('/api/')), 'the offline copy holds an address with the key'); assert.ok(!referers.some(r => r.includes('quy=')), 'the key goes along as a referer');
  const stored = JSON.stringify([quySql('SELECT * FROM funds'), quySql('SELECT * FROM entries')]) + log; for (const n of ['mine', 'text', 'theirs']) assert.ok(!stored.includes(fundKey(n)), 'the service keeps or logs the key');
  for (const route of ['/', '/app.js', '/nothing']) { const r = await fetch(shared + route); assert.match(r.headers.get('content-security-policy') ?? '', /default-src 'none'.*script-src 'self';.*frame-ancestors 'none'/); assert.equal(r.headers.get('referrer-policy'), 'no-referrer'); }
});
await step('every entry that changes the money of a fund can be found on the screen', async () => {
  const day = dayKey(new Date()); await sync(fundKey('late'), [person('An'), line('1', { kind: 'gop', amount: 1000000, date: day })]); const r = await sync(fundKey('late'), [line('2', { amount: 900000, date: '2199-12-31', note: 'hidden' })]);
  const p = await openFund('late'); await p.locator('.item', { hasText: 'An' }).tap(); await p.locator('.home').waitFor(); const left = await p.locator('.purse .big').textContent(), next = p.locator('.step [data-by="1"]');
  for (let i = 0; i < 3 && await next.isEnabled(); i++) await next.tap(); const seen = await p.locator('.item', { hasText: 'hidden' }).count(), stuck = await next.isDisabled(); await p.done();
  assert.ok(!r.ok || seen || !stuck, `1.000.000 came in and nothing went out on any month that can be opened, yet the fund says ${left}`);
});
await step('a fund as full as the service allows still opens on a phone', async () => {
  const most = Number(quySource.match(/MOST = (\d+)/)[1]), db = new DatabaseSync(quyFile), add = db.prepare(`INSERT INTO entries (fund, id, kind, amount, who, note, date, at, gone, rev) VALUES (?, ?, ?, ?, ?, ?, ?, ${Date.now()}, 0, 1)`), fund = fundName(fundKey('full'));
  db.exec('BEGIN'); db.prepare('UPDATE funds SET rev = 1 WHERE fund = ?').run(fund); add.run(fund, held16('a'), 'nguoi', 0, '', 'An', '2026-12-01'); for (let i = 1; i < most; i++) add.run(fund, String(i).padStart(16, '0'), 'chi', 45000, held16('a'), 'x'.repeat(120), '2026-12-01'); db.exec('COMMIT'); db.close();
  const p = await openFund('full'); await until(() => p.evaluate(() => !!document.querySelector('.item, #toast.show'))); const people = await p.locator('.item').count(), says = await p.locator('#toast').textContent(), shows = await p.locator('#view').innerText(); await p.done();
  assert.ok(people, `with ${most} entries the screen stays at "${shows}" and the app says "${says}"`);
});
await step('an invite opens only the real fund, and a backup neither holds nor sets its key', () => {
  const key = fundKey('mine'); assert.equal(readInvite('Vào nè: ' + fundLink(key)), key);
  for (const text of [key, 'https://attacker.invalid/?quy=' + key, FUND + '.attacker.invalid/?quy=' + key, fundLink(key + 'a'), fundLink('"><img src=x>'), 'javascript:alert(1)']) assert.equal(readInvite(text), '', text.slice(0, 30));
  const now = { ...emptyState(), expenses: [bill('own')], fundKey: key }; assert.ok(!makeBackup(now).includes(key)); assert.equal(mergeBackup(now, readBackup(JSON.stringify({ app: 'chi-tieu', categories: [], expenses: [], fundKey: 'evil' }))).state.fundKey, key);
  assert.match(overviewScreen(now, dayKey(new Date()), '', fundLink(key)), /target="_blank" rel="noopener noreferrer"/);
});

/* ---- what leaves the phone, and the site ---- */
await step('a backup and a CSV hold no inbox key, and no cell of the CSV is a formula', () => {
  const notes = ['=1+1', '+1', '-1', '@a', '\t=1', '\r=1', 'a",=1+1,"', 'a\r\n=1+1'], state = { ...emptyState(), inboxKey: 'SECRETKEY', categories: [{ id: 'an', name: '=2+2', icon: '' }], expenses: notes.map((note, i) => bill('e' + i, { note })) };
  assert.doesNotMatch(makeBackup(state) + toCsv(state), /SECRETKEY|inboxKey/);
  const cells = [...toCsv(state).slice(1).matchAll(/(?:^|,|\r\n)(?:"((?:[^"]|"")*)"|([^,"\r\n]*))/g)].map(m => m[1] ?? m[2]); assert.equal(cells.filter(x => /^[=+\-@\t\r]/.test(x)).length, 0, 'a cell starts like a formula');
});
await step('the offline copy holds only the files of the app', async () => {
  const p = await openApp({ inboxKey: key.owner }, { opt: { serviceWorkers: 'allow' } }); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await wait(400);
  const kept = await p.evaluate(async () => (await Promise.all((await caches.keys()).map(async k => (await (await caches.open(k)).keys()).map(r => r.url)))).flat()), scope = await p.evaluate(async () => (await navigator.serviceWorker.ready).scope); await p.done();
  assert.equal(scope, url); assert.ok(kept.length > 10); for (const u of kept) { const f = new URL(u).pathname; assert.ok(u.startsWith(url) && (f === '/' || fs.existsSync(path.join(root, 'app', f))), u); }
});
await step('the app asks no address but its inbox and, for a scan, the bank link', () => assert.deepEqual([...new Set(asked.map(u => new URL(u).hostname))], ['dl.vietqr.io']));
await step('a content security policy stops foreign script and foreign addresses', async () => {
  const p = await openApp({}), got = await p.evaluate(async () => {
    let refused = false; document.addEventListener('securitypolicyviolation', e => { if (e.effectiveDirective === 'connect-src') refused = true; });
    document.body.insertAdjacentHTML('beforeend', '<img src="nothing" onerror="window.__x = 1">'); await fetch('https://attacker.invalid/').catch(() => {}); await new Promise(r => setTimeout(r, 400)); return { ran: window.__x === 1, refused };
  }); await p.done(); assert.deepEqual(got, { ran: false, refused: true }, `inline script ran: ${got.ran}, a foreign address was refused: ${got.refused}`);
});
// Last, since a limit on new boxes would also stop the steps above.
await step('one stranger cannot make boxes without end', async () => {
  const codes = []; for (let i = 0; i < 60; i++) codes.push((await mine(keyOf('stranger ' + i), 'PUT')).status);
  assert.ok(codes.some(s => s >= 400 && s < 500), `60 boxes in a row, all accepted; the database now holds ${sql('SELECT COUNT(*) AS n FROM boxes')[0].n}`);
});
await step('one stranger cannot make funds or send to them without end', async () => {
  const made = []; for (let i = 0; i < 12; i++) made.push((await talk(fundKey('stranger ' + i), 'PUT', '/api/fund')).status); assert.ok(made.includes(429), 'new funds are not limited');
  const codes = []; for (let i = 0; i < 150; i++) { const r = await sync(fundKey('odd'), [], 1e6); await r.text(); codes.push(r.status); }
  assert.ok(codes.some(s => s >= 400 && s < 500), '150 requests in a row to a fund of their own, all answered; each may write 50 entries or read the whole fund, and all funds and the inbox share one daily allowance');
});

await browser.close(); server.close(); server.closeAllConnections();
console.log(`${held} held, ${holes} ${holes === 1 ? 'hole' : 'holes'}`); process.exit(holes ? 1 : 0);
