// Attacks a local copy of the app and the inbox. Each step states the safe behaviour: HOLE means it does not hold.  node test/e2e-security.mjs
// Nothing leaves this computer: every address outside localhost is answered or refused here.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright-core';
import { emptyState, readBackup, toCsv, makeBackup, mergeBackup } from '../app/core.js';
import { INBOX } from '../app/inbox.js';
import { checksum, readQr } from '../app/pay.js';
import { build } from '../tools/build.mjs';
import { serve } from '../tools/serve.mjs';

const root = path.join(import.meta.dirname, '..'), inbox = path.join(root, 'inbox'), api = 'http://localhost:8789', url = 'http://localhost:5184/', DAY = 86400000;
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'chi-tieu-security-')), dist = path.join(temp, 'site'), data = path.join(temp, 'db');
const wait = ms => new Promise(r => setTimeout(r, ms));

/* ---- a local copy of everything ---- */
build(dist);
for (const f of fs.readdirSync(dist).filter(f => /\.(js|html)$/.test(f))) { const at = path.join(dist, f); fs.writeFileSync(at, fs.readFileSync(at, 'utf8').replaceAll(INBOX, api)); }
assert.ok(!fs.readFileSync(path.join(dist, 'inbox.js'), 'utf8').includes('workers.dev'), 'the copy still points at the real inbox');
const cli = path.join(inbox, 'node_modules', 'wrangler', 'bin', 'wrangler.js'), env = { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true', CLOUDFLARE_CF_FETCH_ENABLED: 'false' };
execFileSync(process.execPath, [cli, 'd1', 'migrations', 'apply', 'chi-tieu', '--local', '--persist-to', data], { cwd: inbox, stdio: 'ignore', env });
const d1 = path.join(data, 'v3', 'd1', 'miniflare-D1DatabaseObject'), dbFile = path.join(d1, fs.readdirSync(d1).find(f => /^[0-9a-f]{64}\.sqlite$/.test(f)));
const sql = (text, ...values) => { const db = new DatabaseSync(dbFile); try { return db.prepare(text).all(...values); } finally { db.close(); } };

// Made-up keys, one box for each attack.
const keyOf = n => createHash('sha256').update('local test ' + n).digest('hex'), boxOf = key => createHash('sha256').update(key).digest('hex').slice(0, 32);
const NAMES = ['owner', 'other', 'crash', 'huge', 'race', 'old', 'markup', 'hidden'], key = Object.fromEntries(NAMES.map(n => [n, keyOf(n)])), box = Object.fromEntries(NAMES.map(n => [n, boxOf(key[n])]));
for (const n of NAMES) sql('INSERT INTO boxes (box, made) VALUES (?, ?)', box[n], Date.now() - 90 * DAY);
sql('INSERT INTO items (box, amount, place, at) VALUES (?, 45000, ?, ?)', box.old, 'old shop', Date.now() - 61 * DAY);
{ const db = new DatabaseSync(dbFile), add = db.prepare('INSERT INTO items (box, amount, place, at) VALUES (?, ?, ?, ?)'); db.exec('BEGIN'); for (let i = 0; i < 199; i++) add.run(box.race, 1000 + i, 'shop', Date.now() - DAY); db.exec('COMMIT'); db.close(); }

let log = '';
const service = spawn(process.execPath, [cli, 'dev', '--local', '--port', '8789', '--persist-to', data, '--test-scheduled'], { cwd: inbox, stdio: ['ignore', 'pipe', 'pipe'], env });
service.stdout.on('data', d => { log += d; }); service.stderr.on('data', d => { log += d; });
process.on('exit', () => {
  try { execFileSync('taskkill', ['/pid', String(service.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { service.kill(); }
  try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* the system clears its temporary folder */ }
});
for (let i = 0; ; i++) { try { await fetch(api); break; } catch { if (i > 60) throw new Error('the service does not start\n' + log); await wait(300); } }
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
async function openApp(state, { hash = '', opt = {}, before } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, hasTouch: true, serviceWorkers: 'block', ...opt }), errors = [];
  await ctx.route(u => u.hostname !== 'localhost', r => { const u = r.request().url(); asked.push(u); return u.startsWith('https://dl.vietqr.io/') ? r.fulfill({ contentType: 'text/html', body: 'bank' }) : r.abort(); });
  await before?.(ctx);
  const p = await ctx.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', e => errors.push(e.message));
  await p.goto(url + 'xong.html'); await p.evaluate(s => localStorage.setItem('chitieu:v1', s), JSON.stringify({ ...emptyState(), ...state })); await p.goto(url + hash);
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
await step('no link to the app opens it broken', async () => {
  const bad = [];
  for (const hash of ['#__proto__', '#constructor', '#toString', '#nothing', '#quy-', '#quy-__proto__', '#bu-%', '#han-muc-constructor', '#bu-an']) { const p = await openApp({}, { hash }); await wait(150); if (!await p.locator('.home').count() || p.errors.length) bad.push(`${hash} (${p.errors[0] ?? 'empty screen'})`); await p.done(); }
  assert.deepEqual(bad, [], 'broken by ' + bad.join(', '));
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

await browser.close(); server.close(); server.closeAllConnections();
console.log(`${held} held, ${holes} ${holes === 1 ? 'hole' : 'holes'}`); process.exit(holes ? 1 : 0);
