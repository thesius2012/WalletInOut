// Runs the inbox service on this computer and plays both sides: the shortcut that sends, the app that fetches.  npm run e2e:inbox
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { INBOX } from '../app/inbox.js';
import { build } from '../tools/build.mjs';
import { serve } from '../tools/serve.mjs';

const root = path.join(import.meta.dirname, '..'), dist = path.join(root, 'dist-inbox'), shots = path.join(root, 'shots'), inbox = path.join(root, 'inbox'), api = 'http://localhost:8788', url = 'http://localhost:5183/';
build(dist); fs.mkdirSync(shots, { recursive: true });
const file = path.join(dist, 'inbox.js'); fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/export const INBOX = '[^']*'/, `export const INBOX = '${api}'`));
const page = path.join(dist, 'index.html'); fs.writeFileSync(page, fs.readFileSync(page, 'utf8').replace(INBOX, api));
const cli = path.join(inbox, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
execFileSync(process.execPath, [cli, 'd1', 'migrations', 'apply', 'chi-tieu', '--local'], { cwd: inbox, stdio: 'ignore', env: { ...process.env, CI: '1' } });
const service = spawn(process.execPath, [cli, 'dev', '--local', '--port', '8788'], { cwd: inbox, stdio: 'ignore', env: { ...process.env, CI: '1' } });
const stop = () => { try { execFileSync('taskkill', ['/pid', String(service.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { service.kill(); } };
process.on('exit', stop);
for (let i = 0; ; i++) { try { await fetch(api); break; } catch { if (i > 60) throw new Error('the service does not start'); await new Promise(r => setTimeout(r, 400)); } }
const server = await serve(dist, 5183), browser = await chromium.launch({ channel: 'msedge' }), errors = [];
const step = async (name, run) => { await run(); console.log('ok  ' + name); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'] }), p = await ctx.newPage();
p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|422/.test(m.text()) && errors.push(m.text()));
const toast = text => p.locator('#toast.show', { hasText: text }).waitFor(), tab = name => p.evaluate(h => { location.hash = h; }, { 'Cài đặt': 'caidat', 'Ghi': 'tong-quan' }[name]), shot = name => p.screenshot({ path: path.join(shots, name + '.png') });
const screen = (sum, shop) => `9:41\nGiao dịch thành công\n${sum}\nCửa hàng\n${shop}\nSố dư ví\n1.250.000đ`;
const book = () => p.evaluate(() => JSON.parse(localStorage.getItem('chitieu:v1')));
let link, key;
const send = async text => { const r = await fetch(link, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) }); return [r.status, await r.text()]; };
const mine = (method, k = key, route = '/box', body) => fetch(api + route, { method, headers: { authorization: 'Bearer ' + k }, body: body && JSON.stringify(body) });

await p.goto(url);
await step('turning it on gives a link for the shortcut', async () => {
  await tab('Cài đặt'); await p.locator('[data-do=inbox-on]').tap(); await toast('Đã bật'); await p.locator('[data-do=inbox-copy]').tap(); await toast('Đã chép link');
  link = await p.evaluate(() => navigator.clipboard.readText()); key = (await book()).inboxKey; assert.match(link, /^http:\/\/localhost:8788\/in\/[0-9a-f]{32}$/); assert.ok(!link.includes(key.slice(0, 32)));
  await p.locator('[data-do=inbox-copy]').scrollIntoViewIfNeeded(); await p.waitForTimeout(3200); await shot('30-inbox');
});
await step('the shortcut hears what was written, and twice is once', async () => {
  assert.deepEqual(await send(screen('45.000đ', 'Phở Hòa')), [200, 'Đã ghi 45.000đ, Phở Hòa']); assert.deepEqual(await send(screen('45.000đ', 'Phở Hòa')), [200, '45.000đ vừa được ghi rồi.']);
  assert.equal((await send('Xác nhận giao dịch\n45.000đ'))[0], 422); assert.equal((await send(screen('60.000đ', 'Xăng dầu')))[0], 200); assert.equal((await send('x'.repeat(30000)))[0], 413);
});
await step('only sum, shop and time are kept, and only for the holder of the key', async () => {
  const kept = await (await mine('GET')).text(); assert.doesNotMatch(kept, /1250000|1\.250|Số dư/); assert.deepEqual(Object.keys(JSON.parse(kept).items[0]).sort(), ['amount', 'at', 'id', 'place']);
  assert.equal((await fetch(link)).status, 405); assert.equal((await fetch(api + '/box')).status, 401); assert.equal((await mine('GET', link.split('/').at(-1))).status, 401);
  const other = 'ab'.repeat(32); await mine('PUT', other); assert.deepEqual((await (await mine('GET', other)).json()).items, []);
  await mine('POST', other, '/box/done', { ids: JSON.parse(kept).items.map(i => i.id) }); assert.equal((await (await mine('GET')).json()).items.length, 2, 'a stranger emptied the box'); await mine('DELETE', other);
});
await step('the app takes them in, asks for each, and empties the box', async () => {
  await tab('Ghi'); await p.reload(); await toast('Đã thêm 2 khoản từ MoMo'); assert.equal(await p.locator('.big').textContent(), '105.000 đ');
  await p.locator('.notice', { hasText: 'MoMo: đã trả 45.000 đ tới Phở Hòa' }).waitFor(); await p.waitForTimeout(3200); await shot('31-ask');
  await p.locator('.chip', { hasText: 'Ăn uống' }).tap(); await p.locator('.notice', { hasText: 'Xăng dầu' }).waitFor(); await p.locator('[data-do=unpaid]').tap(); await toast('Đã bỏ');
  assert.equal(await p.locator('.big').textContent(), '45.000 đ'); assert.deepEqual((await (await mine('GET')).json()).items, []); await p.reload(); await p.waitForTimeout(600); assert.equal((await book()).expenses.length, 1);
});
await step('the same shop is filed without a question', async () => {
  await send(screen('52.000đ', 'PHỞ HÒA')); await p.reload(); await toast('Đã thêm 1 khoản'); assert.equal(await p.locator('.chip').count(), 0); assert.equal((await book()).expenses[1].cat, 'an');
});
await step('without a network nothing breaks, and nothing is lost', async () => {
  await send(screen('30.000đ', 'Phở Hòa')); await p.evaluate(() => navigator.serviceWorker.ready); await ctx.setOffline(true); await p.reload(); assert.equal((await book()).expenses.length, 2);
  await ctx.setOffline(false); await toast('Đã thêm 1 khoản'); assert.equal((await book()).expenses.length, 3);
});
await step('turning it off kills the link', async () => {
  await tab('Cài đặt'); await p.locator('[data-do=inbox-off]').tap(); await toast('Đã tắt'); assert.equal((await send(screen('10.000đ', 'X')))[0], 404); assert.equal((await book()).inboxKey, '');
});
await browser.close(); server.close(); server.closeAllConnections();
assert.deepEqual(errors, [], 'no errors in the console'); console.log('all done'); process.exit(0);
