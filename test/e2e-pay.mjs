// Scans a VietQR code with a pretend camera and follows the hand-off to a pretend bank page.  npm run e2e:pay
// dl.vietqr.io forbids scripts, so it is always answered here and never reached.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { build } from '../tools/build.mjs';
import { serve } from '../tools/serve.mjs';

const root = path.join(import.meta.dirname, '..'), dist = path.join(root, 'dist-pay'), shots = path.join(root, 'shots');
build(dist); fs.mkdirSync(shots, { recursive: true });
const server = await serve(dist, 5182), url = 'http://localhost:5182/', errors = [];
const svg = fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'vietqr.svg'), 'utf8'), film = path.join(shots, 'camera.mjpeg'), photo = path.join(shots, 'code.png'), blank = path.join(shots, 'blank.png');
const maker = await chromium.launch({ channel: 'msedge' });
{
  const m = await maker.newPage({ viewport: { width: 640, height: 480 } });
  await m.setContent(`<body style="margin:0;background:#99a;display:grid;place-items:center;height:100vh"><img style="width:300px;padding:20px;background:#fff;transform:rotate(7deg)" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}">`);
  await m.waitForTimeout(300); fs.writeFileSync(film, await m.screenshot({ type: 'jpeg', quality: 90 })); await m.screenshot({ path: photo });
  await m.setContent('<body style="background:#456">'); await m.screenshot({ path: blank });
}
await maker.close();
const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${film}`] });
const links = [];
const open = async (opt = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, hasTouch: true, locale: 'vi-VN', userAgent: iphone, permissions: ['camera', 'clipboard-read', 'clipboard-write'], ...opt });
  await ctx.route('https://dl.vietqr.io/**', r => { links.push(r.request().url()); return r.fulfill({ contentType: 'text/html', body: 'bank' }); });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await p.goto(url); await p.evaluate(() => document.fonts.ready); return p;
};
const shot = (p, name) => p.screenshot({ path: path.join(shots, name + '.png') });
const toast = (p, text) => p.locator('#toast.show', { hasText: text }).waitFor();
const spent = p => p.evaluate(() => JSON.parse(localStorage.getItem('chitieu:v1'))?.expenses.reduce((n, e) => n + e.amount, 0) ?? 0);
const to = (p, hash) => p.evaluate(h => { location.hash = h; }, hash);
const reachable = async p => { const s = await p.locator('.save').boundingBox(); assert.ok(s.y + s.height <= p.viewportSize().height, 'Ghi và trả tiền is below the edge'); };
const step = async (name, run) => { await run(); console.log('ok  ' + name); };

const p = await open();
await step('the camera reads the code and fills in the sum', async () => {
  await to(p, 'them'); await p.locator('[data-do=scan]').tap(); await p.locator('.notice.pay').waitFor();
  assert.equal(await p.locator('.sum').textContent(), '45.000 đ'); assert.match(await p.locator('.notice.pay').textContent(), /Trả tới Vietcombank 0000000000/);
  assert.equal(await p.locator('#scanner').evaluate(d => d.open), false); await reachable(p); await shot(p, '20-pay');
});
const scan = async p => { await to(p, 'them'); await p.locator('[data-do=scan]').tap(); };
const bank = p => p.waitForURL('https://dl.vietqr.io/**');
const saved = p => p.evaluate(() => JSON.parse(localStorage.getItem('chitieu:v1')).expenses.map(e => [e.cat, e.note, Boolean(e.ask)]));
await step('nothing is saved before an app is chosen', async () => {
  await p.locator('.save').tap(); await toast(p, 'Chọn app để trả tiền'); assert.equal(links.length, 0); assert.equal(await spent(p), 0);
});
await step('no category is needed to pay: the expense is written, then the bank opens', async () => {
  await p.locator('#pay-app').selectOption('mb'); await p.locator('#note').fill('riêng tư'); await shot(p, '21-pay-ready'); await p.locator('.save').tap(); await bank(p);
  assert.deepEqual(links, ['https://dl.vietqr.io/pay?app=mb&am=45000&tn=Ban+so+3&ba=0000000000@vcb&url=' + url + 'xong.html']);
});
await step('back in the app one tap gives the category', async () => {
  await p.goto(url); await p.locator('.notice', { hasText: 'Đã trả 45.000 đ' }).waitFor(); assert.equal(await spent(p), 45000); await shot(p, '22-asked');
  await p.locator('.chip', { hasText: 'Ăn uống' }).tap(); await toast(p, 'Đã ghi 45.000 đ, Ăn uống'); assert.equal(await p.locator('.notice').count(), await p.locator('.notice', { hasText: 'Cài app' }).count());
  assert.deepEqual(await saved(p), [['an', 'riêng tư', false]]);
});
await step('the next scan goes straight to the bank and knows the category', async () => {
  await scan(p); await bank(p); assert.equal(links.length, 2); await p.goto(url);
  assert.equal(await p.locator('.chip').count(), 0); await p.locator('.notice', { hasText: 'Ăn uống' }).waitFor(); await shot(p, '27-known'); await p.locator('[data-do=paid]').tap();
  assert.deepEqual(await saved(p), [['an', 'riêng tư', false], ['an', 'riêng tư', false]]); await p.reload(); assert.equal(await p.locator('[data-do=paid]').count(), 0);
});
await step('"not paid" takes the expense out', async () => {
  await scan(p); await bank(p); await p.goto(url); assert.equal(await spent(p), 135000); await p.locator('[data-do=unpaid]').tap(); await toast(p, 'Đã bỏ khoản này'); assert.equal(await spent(p), 90000);
});
await step('only the banks that are ticked are offered, and the list can be changed while paying', async () => {
  const names = () => p.locator('#pay-app option').allTextContents(), all = async () => { await p.locator('#pay-app').waitFor(); return (await names()).length === 38; }, tick = name => p.locator('.pick .check', { hasText: name }).tap(), ok = () => p.locator('#sheet [type=submit]').tap();
  await to(p, 'caidat'); assert.ok(await all()); await p.locator('[data-do=banks]').tap(); await tick('MB Bank'); await tick('VCB Digibank'); await shot(p, '28-banks');
  assert.ok(await p.locator('#sheet').evaluate(d => { const r = d.getBoundingClientRect(), b = d.querySelector('[type=submit]').getBoundingClientRect(); return r.top >= 0 && b.bottom <= r.bottom && r.bottom <= innerHeight; }), 'Lưu is out of sight');
  await ok(); await toast(p, 'Đã lưu 2 app'); assert.deepEqual(await names(), ['Chọn app', 'MB Bank', 'VCB Digibank', 'Sửa danh sách này…']); assert.equal(await p.locator('#pay-app').inputValue(), 'mb'); await shot(p, '29-banks-set');
  await p.locator('#pay-app').selectOption('vcb'); await scan(p); await p.locator('.notice.pay').waitFor(); await p.locator('#note').fill('giữ lại'); await p.locator('#pay-app').selectOption('edit'); await tick('MB Bank'); await ok();
  assert.deepEqual(await names(), ['Chọn app', 'VCB Digibank', 'Sửa danh sách này…']); assert.equal(await p.locator('#pay-app').inputValue(), 'vcb'); assert.equal(await p.locator('#note').inputValue(), 'giữ lại'); assert.equal(await p.locator('.sum').textContent(), '45.000 đ');
  await p.locator('[data-do=back]').tap(); await to(p, 'caidat'); await p.reload(); assert.equal((await names()).length, 3); await p.locator('[data-do=banks]').tap(); await tick('VCB Digibank'); await ok(); assert.ok(await all());
});
await step('a bank that fills in nothing waits for a tap and gets the account number copied', async () => {
  await to(p, 'caidat'); await p.locator('#pay-app').selectOption('vcb');
  await scan(p); await p.locator('.notice.pay', { hasText: 'chép sẵn' }).waitFor(); assert.equal(await p.locator('.cat[aria-pressed=true]').textContent(), 'Ăn uốngđã chi 90k'); await reachable(p); await shot(p, '23-paste');
  await p.evaluate(() => { const c = navigator.clipboard, real = c.writeText.bind(c); c.writeText = t => { sessionStorage.copied = t; return real(t); }; });
  await p.locator('.save').tap(); await bank(p); assert.match(links.at(-1), /app=vcb/);
  await p.goto(url); assert.equal(await p.evaluate(() => sessionStorage.copied), '0000000000'); await p.locator('[data-do=paid]').tap();
});
await step('the camera can start with the app, but not over an open question', async () => {
  await to(p, 'caidat'); await p.locator('#auto-scan').check(); await p.goto(url); await p.locator('.notice.pay').waitFor();
  await p.locator('.save').tap(); await bank(p); await p.goto(url); await p.locator('[data-do=paid]').waitFor(); await p.waitForTimeout(500); assert.equal(await p.locator('#scanner').evaluate(d => d.open), false);
  await p.locator('[data-do=paid]').tap(); await to(p, 'caidat'); await p.locator('#auto-scan').uncheck();
});
await step('"only write" saves without opening a bank', async () => {
  const before = links.length; await scan(p); await p.locator('[data-do=no-pay]').tap(); await p.locator('.cat', { hasText: 'Khác' }).tap(); await p.locator('.save').tap(); await toast(p, 'Đã ghi 45.000 đ'); assert.equal(links.length, before);
});
await step('a picture works too, without a camera, on a small dark phone', async () => {
  const q = await open({ viewport: { width: 320, height: 568 }, colorScheme: 'dark' }); await q.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error('no')); }); await to(q, 'them');
  await q.locator('[data-do=scan]').tap(); await q.locator('#scan-says', { hasText: 'Không mở được camera' }).waitFor(); await shot(q, '24-no-camera');
  await q.locator('#picture').setInputFiles(blank); await q.locator('#scan-says', { hasText: 'Không thấy mã' }).waitFor();
  await q.locator('#picture').setInputFiles(photo); await q.locator('.notice.pay').waitFor(); assert.equal(await q.locator('.sum').textContent(), '45.000 đ'); await reachable(q);
  assert.equal(await q.locator('#view').evaluate(v => v.scrollTop), 0, 'who gets the money is out of sight'); await shot(q, '25-small');
  for (const keys of ['9', '99999', '999999999']) {
    while (await q.locator('.sum').textContent() !== '0 đ') await q.locator('[data-key=back]').tap();
    for (const k of keys) await q.locator(`[data-key="${k}"]`).tap();
    assert.ok(await q.locator('.sum').evaluate(x => x.scrollWidth <= x.clientWidth), keys + ' is cut'); await reachable(q);
  }
  await q.locator('[data-do=no-pay]').tap();
  assert.ok(await q.locator('#note').evaluate(n => { const c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(n).font; return c.measureText(n.placeholder).width <= n.clientWidth - 28; }), 'the hint in the note field is cut'); await q.context().close();
});
await step('closing the scanner turns the camera off', async () => {
  const q = await open(); await q.evaluate(() => { const m = navigator.mediaDevices, real = m.getUserMedia.bind(m); m.getUserMedia = async o => (window.cam = await real(o)); self.jsQR = null; });
  await q.evaluate(async () => { await import('./scan.js'); self.jsQR = () => null; }); await to(q, 'them');
  await q.locator('[data-do=scan]').tap(); await q.locator('#scan-says', { hasText: 'Đưa mã' }).waitFor(); await q.waitForTimeout(400); await shot(q, '26-scanner'); await q.locator('[data-do=scan-close]').tap();
  assert.deepEqual(await q.evaluate(() => window.cam.getTracks().map(t => t.readyState)), ['ended']); await q.context().close();
});
await browser.close(); server.close(); server.closeAllConnections();
assert.deepEqual(errors, [], 'no errors in the console'); console.log('all done');
