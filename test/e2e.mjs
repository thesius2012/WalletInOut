// Uses the built app in Edge at phone size, the way a person would.  npm run e2e
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { build } from '../tools/build.mjs';
import { serve } from '../tools/serve.mjs';

const root = path.join(import.meta.dirname, '..'), dist = path.join(root, 'dist'), shots = path.join(root, 'shots');
build(dist); fs.mkdirSync(shots, { recursive: true });
let server = await serve(dist, 5181);
const url = 'http://localhost:5181/', browser = await chromium.launch({ channel: 'msedge' }), errors = [];
const open = async (opt = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, hasTouch: true, locale: 'vi-VN', acceptDownloads: true, ...opt });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url); await page.evaluate(() => document.fonts.ready);
  return page;
};
const shot = (p, name) => p.screenshot({ path: path.join(shots, name + '.png') });
const type = async (p, keys) => { for (const k of keys) await p.locator(`[data-key="${k}"]`).tap(); };
const cat = (p, name) => p.locator('.cat', { hasText: name }).tap();
const toast = (p, text) => p.locator('#toast.show', { hasText: text }).waitFor({ timeout: 3000 });
const tab = (p, name) => p.locator('nav a', { hasText: name }).tap();
const fits = async (p, where) => {
  const r = await p.evaluate(() => ({ x: document.documentElement.scrollWidth - innerWidth, y: document.querySelector('#view').scrollHeight - document.querySelector('#view').clientHeight }));
  assert.ok(r.x <= 0, `${where}: wider than the screen by ${r.x}`); return r.y;
};
const step = async (name, run) => { await run(); console.log('ok  ' + name); };

const color = (p, q) => p.locator(q).evaluate(e => getComputedStyle(e).backgroundColor);
const reachable = async (p, where) => {
  const nav = await p.locator('nav').boundingBox(), save = await p.locator('.save').boundingBox();
  assert.ok(save.y + save.height <= nav.y + 1, `${where}: Lưu goes ${Math.round(save.y + save.height - nav.y)}px below the edge`);
};
const p = await open();
await step('the bill and Lưu take the color of the note', async () => {
  await p.addStyleTag({ content: '*{transition:none!important}' });
  for (const [keys, want] of [['', 'rgb(107, 103, 128)'], ['45', 'rgb(37, 99, 168)'], ['50', 'rgb(181, 54, 111)'], ['500', 'rgb(14, 111, 123)']]) {
    await type(p, keys); assert.equal(await color(p, '.bill'), want, 'bill ' + keys); assert.equal(await color(p, '.save'), want, 'Lưu ' + keys);
    await type(p, [...keys].map(() => 'back'));
  }
});
await step('an empty save says what is missing', async () => {
  assert.equal(await fits(p, 'record'), 0, 'the empty record screen needs no scrolling'); await shot(p, '01-empty');
  await p.locator('.save').tap(); await toast(p, 'Nhập số tiền trước');
  await type(p, '45'); await p.locator('.save').tap(); await toast(p, 'Chọn danh mục trước');
});
await step('45 is saved as 45.000đ and can be undone', async () => {
  assert.equal(await p.locator('.sum').textContent(), '45.000đ');
  await cat(p, 'Ăn uống'); await p.locator('#note').fill('Phở <b>bò</b>'); await shot(p, '02-entry');
  await p.locator('.save').tap(); await toast(p, 'Đã lưu 45.000đ, Ăn uống');
  assert.equal(await p.locator('.top .amount').textContent(), '45.000đ');
  await p.locator('#toast button').tap(); await toast(p, 'Đã bỏ');
  assert.equal(await p.locator('.top .amount').textContent(), '0đ');
});
await step('half thousands show while they are typed', async () => {
  await type(p, '45,'); assert.equal(await p.locator('.sum').textContent(), '45.000đ');
  await type(p, '5'); assert.equal(await p.locator('.sum').textContent(), '45.500đ');
  await cat(p, 'Đi lại'); await p.locator('.save').tap(); await toast(p, 'Đã lưu 45.500đ');
});
await step('a saved expense is there after a reload', async () => {
  await p.reload(); assert.equal(await p.locator('.top .amount').textContent(), '45.500đ');
});
await step('a past day can be chosen, a future one not', async () => {
  const day = by => p.evaluate(n => { const d = new Date(); d.setDate(d.getDate() + n); return new Intl.DateTimeFormat('en-CA').format(d); }, by);
  await p.locator('.day input').fill(await day(-1)); assert.equal(await p.locator('.day span').textContent(), 'Hôm qua');
  await type(p, '20'); await cat(p, 'Khác'); await p.locator('#note').fill('Phở <b>bò</b>'); await p.locator('.save').tap(); await toast(p, 'hôm qua');
  await p.locator('.day input').fill(await day(3)); await toast(p, 'Chưa tới ngày đó'); assert.equal(await p.locator('.day span').textContent(), 'Hôm nay');
});
await step('history finds without accents and shows notes as text', async () => {
  await tab(p, 'Lịch sử'); await p.locator('#find').fill('pho bo'); assert.equal(await p.locator('.item').count(), 0);
  await p.locator('#find').fill('pho'); assert.equal(await p.locator('.item').count(), 1);
  assert.match(await p.locator('.item').textContent(), /Phở <b>bò<\/b>/);
});
await step('an expense is edited, deleted and brought back', async () => {
  await p.locator('.item').tap(); assert.equal(await p.locator('.sum').textContent(), '20.000đ'); assert.equal(await fits(p, 'edit'), 0, 'the edit screen needs no scrolling'); await shot(p, '03-edit');
  await p.locator('[data-key="back"]').tap(); await type(p, '5'); await p.locator('.save').tap(); await toast(p, 'Đã lưu thay đổi');
  assert.match(await p.locator('.item').textContent(), /25\.000đ/);
  await p.locator('.item').tap(); await p.locator('[data-do="delete"]').tap(); await toast(p, 'Đã xóa 25.000đ'); assert.equal(await p.locator('.item').count(), 0);
  await p.locator('#toast button').tap(); await p.locator('.item').waitFor();
});
await step('a full storage keeps what was typed', async () => {
  await tab(p, 'Ghi'); await p.evaluate(() => { window.keep = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('full'); }; });
  await type(p, '99'); await cat(p, 'Khác'); await p.locator('.save').tap(); await toast(p, 'Chưa lưu được'); await shot(p, '04-full');
  assert.equal(await p.locator('.sum').textContent(), '99.000đ');
  await p.evaluate(() => { Storage.prototype.setItem = window.keep; }); await type(p, ['back', 'back']);
});

// A month and a half of life, for the charts.
await p.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('chitieu:v1')), key = d => new Intl.DateTimeFormat('en-CA').format(d);
  const plan = [['an', 45, 'Bún bò'], ['an', 35, ''], ['di', 60, 'Đổ xăng'], ['choi', 120, 'Xem phim'], ['mua', 320, 'Áo khoác'], ['khoe', 85, 'Thuốc cảm'], ['an', 150, 'Lẩu với nhóm bạn đại học ở quận Bình Thạnh']];
  for (let i = 0; i < 50; i++) { const d = new Date(); d.setDate(d.getDate() - i); for (const j of [i, i * 3 + 1]) { const [cat, k, note] = plan[j % 7]; s.expenses.push({ id: `x${i}-${j}`, cat, note, amount: (k + i % 4) * 1000, date: key(d), at: i }); } }
  localStorage.setItem('chitieu:v1', JSON.stringify(s));
});
await p.reload();
await step('a budget is set and explained', async () => {
  await tab(p, 'Cài đặt'); await p.locator('[data-do="budget"]').tap(); await p.locator('#sheet input').fill('8000');
  assert.equal(await p.locator('#reads').textContent(), '= 8.000.000đ'); await shot(p, '05-budget');
  await p.locator('dialog [type=submit]').tap(); await toast(p, 'Đã đặt ngân sách 8.000.000đ'); await fits(p, 'settings'); await shot(p, '06-settings');
});
await step('the month shows sums, days and categories', async () => {
  await tab(p, 'Tháng'); await fits(p, 'month'); await shot(p, '07-month');
  const box = await p.locator('.plot').boundingBox(); await p.touchscreen.tap(box.x + 5, box.y + 40);
  assert.match(await p.locator('#picked').textContent(), /1\/\d+: [\d.]+đ|Hôm (nay|qua)/);
  await p.locator('.share').first().scrollIntoViewIfNeeded(); await p.locator('#view').evaluate(v => { v.scrollTop = v.scrollHeight; }); assert.equal(await p.locator('.share', { hasText: /\b0%/ }).count(), 0, 'nothing spent reads as 0%'); await shot(p, '08-month-low');
  await p.locator('.share').first().tap(); await p.locator('#only').waitFor(); assert.notEqual(await p.locator('#only').inputValue(), ''); await shot(p, '09-history');
});
await step('a category is added and hidden', async () => {
  await tab(p, 'Cài đặt'); await p.locator('[data-do="category"][data-id=""]').tap(); await p.locator('[name=name]').fill('Cà phê'); await p.locator('[name=icon]').fill('☕'); await p.locator('dialog [type=submit]').tap(); await toast(p, 'Đã thêm');
  await tab(p, 'Ghi'); await p.locator('.cat', { hasText: 'Cà phê' }).waitFor(); await fits(p, 'record'); await reachable(p, 'with a reminder'); await shot(p, '10-reminder');
  await tab(p, 'Cài đặt'); await p.locator('.item', { hasText: 'Cà phê' }).tap(); await p.locator('[name=hidden]').check(); await p.locator('dialog [type=submit]').tap();
  await tab(p, 'Ghi'); assert.equal(await p.locator('.cat', { hasText: 'Cà phê' }).count(), 0);
});
await step('the last visible category cannot be hidden, and the reason shows above the sheet', async () => {
  const q = await open(); await q.evaluate(() => { localStorage.setItem('chitieu:v1', JSON.stringify({ expenses: [], categories: [{ id: 'an', name: 'Ăn', icon: '🍜' }] })); }); await q.reload();
  await tab(q, 'Cài đặt'); await q.locator('.item').tap(); await q.locator('[name=hidden]').check(); await q.locator('dialog [type=submit]').tap(); await toast(q, 'ít nhất một danh mục');
  assert.ok(await q.locator('#toast').evaluate(t => t.matches(':popover-open')), 'the message is behind the sheet'); await q.waitForTimeout(300); await shot(q, '14-last'); await q.context().close();
});
let file;
await step('a backup goes to a file and stops the reminder', async () => {
  await p.evaluate(() => { navigator.canShare = () => false; });
  const wait = p.waitForEvent('download'); await p.locator('[data-do="backup"]').tap(); const d = await wait;
  assert.match(d.suggestedFilename(), /^chi-tieu-\d{4}-\d\d-\d\d\.txt$/); file = path.join(shots, 'backup.txt'); await d.saveAs(file);
  await toast(p, 'Đã tạo file sao lưu'); assert.equal(await p.locator('.notice').count(), 0);
});
await step('the file brings everything back on another phone', async () => {
  const q = await open(); await tab(q, 'Cài đặt'); await q.locator('#file').setInputFiles(file); await toast(q, 'Đã khôi phục 102 khoản chi');
  await q.locator('#file').setInputFiles(file); await toast(q, 'đã có sẵn');
  await q.locator('#file').setInputFiles(path.join(root, 'package.json')); await toast(q, 'không phải file sao lưu'); await q.context().close();
});
await step('it opens without a network', async () => {
  await p.evaluate(() => navigator.serviceWorker.ready); await new Promise(r => { server.closeAllConnections(); server.close(r); });
  await p.reload(); await type(p, '10'); await cat(p, 'Ăn uống'); await p.locator('.save').tap(); await toast(p, 'Đã lưu 10.000đ');
  server = await serve(dist, 5181);
});
await step('small phone and dark mode', async () => {
  const q = await open({ viewport: { width: 320, height: 568 }, colorScheme: 'dark' }); await type(q, '123456,789'); await cat(q, 'Nhà cửa');
  assert.equal(await q.locator('.sum').textContent(), '123.456.789đ'); await fits(q, 'small'); await reachable(q, 'small');
  const sum = await q.locator('.sum').boundingBox(), win = await q.locator('.window').boundingBox(); assert.ok(sum.x + sum.width <= win.x - 4, 'the sum runs into the window'); await shot(q, '11-small-dark');
  await q.locator('.save').tap(); await tab(q, 'Tháng'); await shot(q, '12-month-dark'); await q.context().close();
});
await step('the button to the shared fund shows only for who has one, and opens it', async () => {
  const key = 'a1'.repeat(16), link = `https://quy-di-cho.chi-tieu-hop-thu.workers.dev/?quy=${key}`, q = await open({ viewport: { width: 320, height: 568 } }), fund = q.locator('#fund');
  await q.context().route('https://quy-di-cho.**', r => r.fulfill({ contentType: 'text/html', body: 'quỹ' })); assert.equal(await fund.isVisible(), false);
  await tab(q, 'Cài đặt'); await q.locator('[data-do=fund-on]').tap(); await q.locator('[name=link]').fill('https://example.com/?quy=' + key); await q.locator('dialog [type=submit]').tap(); await toast(q, 'không phải link mời');
  await q.locator('[name=link]').fill('Vào Quỹ đi chợ chung nè: ' + link); await q.locator('dialog [type=submit]').tap(); await toast(q, 'Đã thêm nút Quỹ'); await tab(q, 'Ghi'); await fits(q, 'five tabs'); await reachable(q, 'five tabs'); await q.waitForTimeout(3300); await shot(q, '15-fund');
  await q.reload(); const popup = q.context().waitForEvent('page'); await fund.tap(); const other = await popup; await other.waitForLoadState(); assert.equal(other.url(), link); await other.close();
  await tab(q, 'Cài đặt'); await q.locator('[data-do=fund-off]').tap(); await toast(q, 'Đã bỏ nút'); assert.equal(await fund.isVisible(), false); await q.locator('#toast button').tap(); await fund.waitFor(); await q.context().close();
});
await step('an iPhone in Safari and a page inside Zalo get told first', async () => {
  const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  let q = await open({ userAgent: ios }); assert.match(await q.locator('.notice').textContent(), /Cài app trước khi ghi/); await shot(q, '13-iphone'); await q.context().close();
  q = await open({ userAgent: ios + ' Zalo iOS/500' }); assert.match(await q.locator('.notice').textContent(), /Mở bằng Safari/); await q.context().close();
});
await step('the guide opens from Settings, fits a small phone, and leads back', async () => {
  const g = await open({ viewport: { width: 320, height: 568 } });
  await tab(g, 'Cài đặt'); await g.locator('.title a').tap(); await g.locator('.guide h1').waitFor();
  assert.ok(await g.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth <= m.clientWidth && document.documentElement.scrollWidth <= innerWidth && m.scrollHeight > m.clientHeight; }), 'the guide does not fit or does not scroll');
  await g.locator('.guide > a').tap(); await g.locator('h1', { hasText: 'Cài đặt' }).waitFor(); await g.context().close();
  for (const colorScheme of ['light', 'dark']) { const w = await open({ viewport: { width: 390, height: 3700 }, colorScheme }); await w.goto(url + 'huong-dan.html'); await w.evaluate(() => document.fonts.ready); await shot(w, '40-guide-' + colorScheme); await w.context().close(); }
});
await browser.close(); server.close(); server.closeAllConnections();
assert.deepEqual(errors, [], 'no errors in the console');
console.log('all done');
