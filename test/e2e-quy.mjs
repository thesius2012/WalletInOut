// Three phones share one fund, over the real service on this computer.  npm run e2e:quy
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { build } from '../quy/build.mjs';

const root = path.join(import.meta.dirname, '..'), quy = path.join(root, 'quy'), shots = path.join(root, 'shots'), given = process.argv[2], url = given ?? 'http://localhost:8790', cli = path.join(root, 'inbox', 'node_modules', 'wrangler', 'bin', 'wrangler.js'), opt = { cwd: quy, stdio: 'ignore', env: { ...process.env, CI: '1' } };
fs.mkdirSync(shots, { recursive: true });
if (!given) {
  build(); execFileSync(process.execPath, [cli, 'd1', 'migrations', 'apply', 'quy-di-cho', '--local'], opt);
  const service = spawn(process.execPath, [cli, 'dev', '--local', '--port', '8790'], opt);
  process.on('exit', () => { try { execFileSync('taskkill', ['/pid', String(service.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { service.kill(); } });
}
for (let i = 0; ; i++) { try { await fetch(url); break; } catch { if (i > 60) throw new Error('the service does not start'); await new Promise(r => setTimeout(r, 400)); } }
const browser = await chromium.launch({ channel: 'msedge' }), errors = [], step = async (name, run) => { await run(); console.log('ok  ' + name); };
async function phone(more = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'], ...more }), p = await ctx.newPage();
  p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|404/.test(m.text()) && errors.push(m.text()));
  const tap = q => p.locator(q).tap(), fresh = () => p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
  return { ctx, p, tap, fresh, toast: t => p.locator('#toast.show', { hasText: t }).waitFor(), left: t => p.locator('.purse .big', { hasText: new RegExp('^' + t.replaceAll('.', '\\.') + '$') }).waitFor(), shot: n => p.screenshot({ path: path.join(shots, n + '.png') }),
    async write(kind, digits, { who, note } = {}) { await tap(`a[href="#${kind}"]`); for (const d of [...digits, '000']) await tap(`[data-key="${d}"]`); if (who) await p.locator('.cat', { hasText: who }).tap(); if (note) await p.fill('#note', note); await tap('[data-do=save]'); } };
}
const A = await phone(), B = await phone(), C = await phone({ colorScheme: 'dark' }); let link;
await step('one person makes the fund and gets a link', async () => {
  await A.p.goto(url); await A.shot('40-start'); await A.p.fill('[name=n0]', 'An'); await A.p.fill('[name=n1]', 'Bình'); await A.p.fill('[name=n2]', 'Chi'); await A.p.locator('form[data-form=make] button').tap(); await A.left('0 đ');
  assert.match(A.p.url(), /\?quy=[0-9a-f]{32}$/); await A.p.evaluate(() => { navigator.share = undefined; }); await A.tap('[data-do=invite]'); await A.toast('Đã chép link'); link = await A.p.evaluate(() => navigator.clipboard.readText()); assert.equal(link, A.p.url());
});
await step('the others open it and say who they are', async () => {
  await B.p.goto(link); await B.p.locator('.item', { hasText: 'Bình' }).waitFor(); await B.shot('41-who'); await B.p.locator('.item', { hasText: 'Bình' }).tap(); await B.left('0 đ');
  await C.p.goto(url); await C.p.fill('[name=link]', 'Vào quỹ nè: ' + link); await C.p.locator('form[data-form=join] button').tap(); await C.p.locator('.item', { hasText: 'Chi' }).tap(); await C.left('0 đ');
});
await step('money in and a trip to the market are seen by all three', async () => {
  await A.write('gop', '500'); await A.toast('Đã ghi 500.000 đ. Quỹ còn 500.000 đ'); await B.fresh(); await B.toast('An góp 500.000 đ'); await B.left('500.000 đ');
  await B.write('gop', '500', { who: 'Chi' }); await B.left('1.000.000 đ');
  await B.tap('a[href="#di-cho"]'); for (const d of '127500') await B.tap(`[data-key="${d}"]`); await B.p.fill('#note', 'Rau, thịt, trứng'); await B.p.waitForTimeout(3700); await B.shot('42-write'); await B.tap('[data-do=save]'); await B.left('872.500 đ');
  await C.fresh(); await C.left('872.500 đ'); await C.p.locator('.item', { hasText: 'Rau, thịt, trứng' }).waitFor(); await A.fresh(); await A.left('872.500 đ');
  assert.match(await A.p.locator('tbody tr', { hasText: 'Bình' }).innerText(), /chưa góp[\s\S]*127\.500 đ[\s\S]*1 lần/);
});
await step('without a network it is written, kept over a restart, and sent later', async () => {
  await C.p.evaluate(() => navigator.serviceWorker.ready); await C.p.reload(); await C.left('872.500 đ'); await C.p.waitForFunction(() => navigator.serviceWorker.controller); await C.ctx.setOffline(true);
  await C.write('di-cho', '60', { note: 'Cá' }); await C.left('812.500 đ'); await C.p.reload(); await C.left('812.500 đ'); await C.p.locator('.notice', { hasText: 'Chưa gửi được 1 khoản' }).waitFor(); await C.p.locator('.item', { hasText: 'chờ gửi' }).waitFor(); await C.shot('43-offline');
  await C.ctx.setOffline(false); await C.p.locator('.notice', { hasText: 'Chưa gửi' }).waitFor({ state: 'detached' }); await A.fresh(); await A.left('812.500 đ');
});
await step('anybody corrects or removes an entry, and undo brings it back', async () => {
  await A.p.locator('.item', { hasText: 'Cá' }).tap(); assert.equal(await A.p.locator('.record .sum').textContent(), '60.000 đ'); for (const k of ['back', 'back', 'back', 'back', '5', '000']) await A.tap(`[data-key="${k}"]`); assert.equal(await A.p.locator('.effect').textContent(), 'Quỹ sẽ còn 807.500 đ'); await A.shot('44-edit'); await A.tap('[data-do=save]'); await A.toast('Đã sửa 65.000 đ'); await C.fresh(); await C.left('807.500 đ');
  await C.p.locator('.item', { hasText: 'Cá' }).tap(); await C.tap('[data-do=delete]'); await C.left('872.500 đ'); await C.tap('[data-do=toast]'); await C.left('807.500 đ'); await C.p.waitForTimeout(500); await A.fresh(); await A.left('807.500 đ');
});
await step('typing is not disturbed when something new comes in', async () => {
  await A.tap('a[href="#di-cho"]'); await A.tap('[data-key="9"]'); await A.tap('[data-key="000"]'); await A.p.fill('#note', 'Gạo'); await B.write('di-cho', '7'); await B.left('800.500 đ'); await A.fresh(); await A.toast('Bình đi chợ 7.000 đ');
  assert.deepEqual([await A.p.inputValue('#note'), await A.p.locator('.record .sum').textContent()], ['Gạo', '9.000 đ']); await A.tap('[data-do=back]'); await A.left('800.500 đ');
});
await step('names, a fourth person and the name of the fund reach the others', async () => {
  await A.tap('a[href="#caidat"]'); await A.p.locator('[data-name]').nth(1).fill('Bình Béo'); await A.p.fill('#fund-name', '<b>Chợ</b> "nhà"'); await A.p.locator('#fund-name').blur(); await A.toast('Đã đổi tên quỹ'); await A.p.fill('form[data-form=add] input', 'Dũng'); await A.p.locator('form[data-form=add] button').tap(); await A.p.locator('[data-name]').nth(3).waitFor(); await A.p.waitForTimeout(3700); await A.shot('45-settings');
  await B.fresh(); await B.p.locator('h1', { hasText: '<b>Chợ</b> "nhà"' }).waitFor(); await B.p.locator('tbody th', { hasText: 'Bình Béo' }).waitFor(); await B.p.locator('tbody th', { hasText: 'Dũng' }).waitFor();
});
await step('an empty sum is refused, and a fund below zero says so', async () => {
  await B.tap('a[href="#di-cho"]'); await B.tap('[data-do=save]'); await B.toast('Nhập số tiền'); await B.tap('[data-key="9"]'); assert.equal(await B.p.locator('.effect').textContent(), 'Bấm 000 để thành 9.000 đ'); await B.tap('[data-do=save]'); await B.toast('nhỏ quá'); await B.tap('#toast'); await B.tap('[data-do=back]'); await B.write('di-cho', '900', { note: 'Tiệc' }); await B.p.locator('.head.warned', { hasText: 'Quỹ đang âm' }).waitFor(); await B.left('−99.500 đ'); await B.p.waitForTimeout(3700); await B.shot('46-low');
});
await step('no screen is wider than the phone, also a small one', async () => {
  await C.fresh(); await C.p.locator('.head.warned').waitFor(); await C.p.waitForTimeout(3700); await C.shot('47-dark'); await C.p.setViewportSize({ width: 320, height: 568 });
  for (const h of ['', '#caidat', '#di-cho']) { await C.p.evaluate(x => { location.hash = x; }, h); await C.p.waitForTimeout(250); assert.deepEqual(await C.p.evaluate(() => [...document.querySelectorAll('#view *')].filter(x => !x.closest('svg') && (x.getBoundingClientRect().right > innerWidth + 1 || (x.matches('.big, .sum, .btn, td') && x.scrollWidth > x.clientWidth + 1))).map(x => x.outerHTML.slice(0, 90))), [], h || 'home'); await C.shot('48-small' + h.slice(1)); }
});
if (!given) await step('a new version comes by itself, but not while something is typed', async () => {
  await A.p.evaluate(() => navigator.serviceWorker.ready); await A.p.reload(); await A.p.waitForFunction(() => navigator.serviceWorker.controller); await A.tap('[data-do=back]'); await A.tap('a[href="#di-cho"]'); await A.tap('[data-key="4"]');
  fs.appendFileSync(path.join(quy, 'dist', 'sw.js'), '\n// a later version'); await A.p.waitForTimeout(1500); await A.fresh(); await A.p.waitForTimeout(3000); assert.equal(await A.p.locator('.record .sum').textContent(), '4 đ');
  await A.tap('[data-do=back]'); await A.toast('App đã lên bản mới'); await A.left('−99.500 đ');
});
await step('a wrong link and a wrong paste are explained', async () => {
  const D = await phone(); await D.p.goto(url + '/?quy=' + '0f'.repeat(16)); await D.p.locator('.empty', { hasText: 'Link này không đúng' }).waitFor(); await D.tap('[data-do=forget]'); await D.p.fill('[name=link]', 'abc'); await D.p.locator('form[data-form=join] button').tap(); await D.toast('Link này không đúng');
});
await browser.close(); assert.deepEqual(errors, [], 'no errors in the console'); console.log('all done'); process.exit(0);
