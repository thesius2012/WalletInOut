// Uses the built app in Edge at phone size, the way a person would. The clock stands at 25/12/2026.  npm run e2e
// The two halves do not need each other and run side by side; the first one switches its own server off to test without a network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { build } from '../tools/build.mjs';
import { serve } from '../tools/serve.mjs';

const root = path.join(import.meta.dirname, '..'), dist = path.join(root, 'dist'), shots = path.join(root, 'shots');
build(dist); fs.mkdirSync(shots, { recursive: true });
let server = await serve(dist, 5181); const other = await serve(dist, 5191);
const url = 'http://localhost:5181/', url2 = 'http://localhost:5191/', browser = await chromium.launch({ channel: 'msedge' }), errors = [], NOW = new Date(2026, 11, 25, 10);
const open = async (opt = {}, state, url = url2) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, hasTouch: true, locale: 'vi-VN', acceptDownloads: true, ...opt }), page = await ctx.newPage(); page.setDefaultTimeout(6000);
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text())); await page.clock.install({ time: NOW });
  if (state) { await page.goto(url + 'xong.html'); await page.evaluate(s => localStorage.setItem('chitieu:v1', s), JSON.stringify(state)); }
  await page.goto(url); await page.evaluate(() => document.fonts.ready); return page;
};
const shot = (p, name) => p.screenshot({ path: path.join(shots, name + '.png') });
const type = async (p, keys) => { for (const k of keys) await p.locator(`[data-key="${k}"]`).tap(); };
const cat = (p, name) => p.locator('.cat', { hasText: name }).tap(), save = p => p.locator('.save').tap();
const toast = (p, text) => p.locator('#toast.show', { hasText: text }).waitFor({ timeout: 3000 }), undo = p => p.locator('#toast button').tap();
const to = (p, hash) => p.evaluate(h => { location.hash = h; }, hash), tab = (p, name) => p.locator('nav a', { hasText: name }).tap(), plus = p => p.locator('nav .plus').tap();
const text = (p, q) => p.locator(q).first().textContent(), book = p => p.evaluate(() => JSON.parse(localStorage.getItem('chitieu:v1')));
const is = (p, q, want) => p.locator(q, { hasText: want }).first().waitFor();
const fits = async (p, where) => assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#view *')].filter(x => !x.closest('svg') && x.getClientRects().length && (x.getBoundingClientRect().right > innerWidth + 1 || (x.matches('.big, .sum, input, .btn, .tab, .cat, td') && x.scrollWidth > x.clientWidth + 1))).map(x => x.outerHTML.slice(0, 90))), [], where + ' is wider than the screen');
const step = async (name, run) => { await run(); console.log('ok  ' + name); };

/* ---- one expense ---- */
const oneExpense = async () => {
const p = await open({}, null, url);
await step('a new book says what to do first', async () => {
  await is(p, '.empty', 'Chưa có khoản chi nào'); assert.equal(await text(p, '.big'), '0 đ'); assert.equal(await p.locator('.tube').count(), 0); await shot(p, '01-empty'); await p.locator('.empty .btn').tap(); await is(p, 'h1', 'Thêm khoản chi');
});
await step('a save that lacks something says what, and 45 without zeros is not taken', async () => {
  assert.equal(await p.locator('nav').isVisible(), false); await save(p); await toast(p, 'Nhập số tiền trước'); await type(p, '45'); assert.equal(await text(p, '.effect'), 'Bấm 000 để thành 45.000 đ');
  await cat(p, 'Ăn uống'); await save(p); await toast(p, 'nhỏ quá'); assert.equal(await book(p), null); await type(p, ['back', 'back']); await type(p, ['5', '0', '000']); await cat(p, 'Ăn uống');
});
await step('an expense is written, shown, and can be undone', async () => {
  await p.locator('#note').fill('Phở <b>bò</b>'); assert.equal(await text(p, '.sum'), '50.000 đ'); await shot(p, '02-entry'); await save(p); await toast(p, 'Đã ghi 50.000 đ, Ăn uống');
  assert.equal(await text(p, '.big'), '50.000 đ'); assert.match(await text(p, '.item'), /Phở <b>bò<\/b>/); await undo(p); await toast(p, 'Đã bỏ'); assert.equal((await book(p)).expenses.length, 0);
  await plus(p); assert.equal(await text(p, '.sum'), '0 đ', 'the last entry is still there'); await type(p, ['4', '5', '5', '0', '0']); await cat(p, 'Đi lại'); await save(p); await p.reload(); assert.equal(await text(p, '.big'), '45.500 đ');
});
await step('a past day can be chosen, a future one not', async () => {
  await plus(p); await p.locator('.day input').fill('2026-12-24'); assert.equal(await text(p, '.day .field'), '24/12/2026'); await type(p, ['2', '0', '000']); await cat(p, 'Khác'); await p.locator('#note').fill('Phở <b>bò</b>'); await save(p); await toast(p, 'hôm qua');
  await plus(p); assert.equal(await text(p, '.day .field'), '25/12/2026'); await p.locator('.day input').evaluate(x => { x.value = '2026-12-28'; x.dispatchEvent(new Event('change', { bubbles: true })); }); await toast(p, 'Chưa tới ngày đó'); assert.equal(await text(p, '.day .field'), '25/12/2026'); await p.locator('[data-do=back]').tap();
});
await step('the list finds without accents and filters by fund', async () => {
  await tab(p, 'Giao dịch'); assert.equal(await p.locator('.item').count(), 2); await p.locator('#find').fill('pho bo'); assert.equal(await p.locator('.item').count(), 0); await p.locator('#find').fill('pho'); assert.match(await text(p, '.item'), /Phở <b>bò<\/b>/);
  await p.locator('#find').fill(''); await p.locator('.tab', { hasText: 'Đi lại' }).tap(); assert.equal(await p.locator('.item').count(), 1); assert.match(await text(p, '#range'), /25\/12: 45\.500 đ/); await p.locator('.tab', { hasText: 'Tất cả' }).tap();
});
await step('an expense is edited, deleted and brought back, and the way back leads to the list', async () => {
  await p.locator('.item', { hasText: 'Phở' }).tap(); await is(p, 'h1', 'Sửa khoản chi'); assert.equal(await text(p, '.sum'), '20.000 đ'); await shot(p, '03-edit'); await type(p, ['back', 'back', 'back', 'back', '5', '000']); await save(p); await toast(p, 'Đã lưu thay đổi');
  await is(p, 'h1', 'Giao dịch'); await is(p, '.item', '25.000 đ'); await p.locator('.item', { hasText: 'Phở' }).tap(); await p.locator('[data-do=delete]').tap(); await toast(p, 'Đã xóa 25.000 đ'); assert.equal(await p.locator('.item').count(), 1); await undo(p); await p.locator('.item').nth(1).waitFor();
});
await step('a full storage keeps what was typed', async () => {
  await plus(p); await p.evaluate(() => { window.keep = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('full'); }; }); await type(p, ['9', '9', '000']); await cat(p, 'Khác'); await save(p); await toast(p, 'Chưa lưu được');
  assert.equal(await text(p, '.sum'), '99.000 đ'); await p.evaluate(() => { Storage.prototype.setItem = window.keep; }); await p.locator('#toast').tap(); await p.locator('[data-do=back]').tap();
});
await step('income is split over the funds, also a sum that is not round', async () => {
  await tab(p, 'Chia quỹ'); await is(p, 'h1', 'Chia quỹ tháng 12/2026'); await p.locator('[data-do=split-save]').tap(); await p.locator('#sheet input').fill('7300000'); assert.equal(await p.locator('#sheet input').inputValue(), '7.300.000'); await p.locator('#sheet [type=submit]').tap(); assert.equal(await text(p, '.rest'), '7.300.000 đ');
  const row = name => p.locator('.share-row', { hasText: name }); for (let i = 0; i < 4; i++) await row('Ăn uống').locator('[data-by="1"]').tap(); await row('Đi lại').locator('.exact').tap(); await p.locator('#sheet input').fill('1250000'); await p.locator('#sheet [type=submit]').tap(); assert.equal(await text(p, '.rest'), '4.050.000 đ');
  await p.locator('[data-do=split-save]').tap(); await toast(p, 'chưa chia'); for (let i = 0; i < 9; i++) await row('Để dành').locator('[data-by="1"]').tap(); assert.equal(await text(p, '.rest'), '0 đ'); await shot(p, '04-split'); await p.locator('[data-do=split-save]').tap(); await is(p, '.btn.done', 'Đã lưu cho tháng 12');
  await p.locator('[data-do=back]').tap(); await is(p, 'h1', 'Giao dịch'); await tab(p, 'Tổng quan'); assert.equal(await text(p, '.big'), '3.179.500 đ'); await is(p, '.head', 'Còn 7 ngày, khoảng 454.000 đ mỗi ngày'); await is(p, '.pill', 'tháng 1'); assert.equal(await p.locator('.tube').count(), 3); await shot(p, '05-home');
});
let file;
await step('a backup carries the funds to another phone', async () => {
  await to(p, 'caidat'); await p.evaluate(() => { navigator.canShare = () => false; }); const wait = p.waitForEvent('download'); await p.locator('[data-do="backup"]').tap(); const got = await wait; assert.match(got.suggestedFilename(), /^chi-tieu-2026-12-25\.txt$/); file = path.join(shots, 'backup.txt'); await got.saveAs(file); await toast(p, 'Đã tạo file sao lưu');
  const q = await open(); await to(q, 'caidat'); await q.locator('#file').setInputFiles(file); await toast(q, 'Đã khôi phục 2 khoản chi'); await to(q, 'tong-quan'); await is(q, '.big', '3.179.500 đ'); await undo(q); await is(q, '.big', '0 đ'); assert.deepEqual((await book(q)).plans, {});
  await to(q, 'caidat'); await q.locator('#file').setInputFiles(path.join(root, 'package.json')); await toast(q, 'không phải file sao lưu'); await q.context().close();
});
await step('it opens without a network', async () => {
  await p.evaluate(() => navigator.serviceWorker.ready); await new Promise(r => { server.closeAllConnections(); server.close(r); }); await p.goto(url); await plus(p); await type(p, ['1', '0', '000']); await cat(p, 'Ăn uống'); await save(p); await toast(p, 'Đã ghi 10.000 đ'); server = await serve(dist, 5181);
});

};

/* ---- the month of the design ---- */
const stock = [['an', 'Ăn uống'], ['nha', 'Nhà cửa'], ['di', 'Đi lại'], ['mua', 'Mua sắm'], ['choi', 'Giải trí']].map(([id, name]) => ({ id, name, icon: '' }));
const e = (id, cat, amount, date, note) => ({ id, cat, amount, date, note, at: Number(id.slice(1)) });
const month = { v: 1, categories: stock, backupAt: NOW.getTime(), budget: 0, plans: { '2026-12': { income: 30e6, save: 10e6, limits: { an: 8e6, nha: 5e6, di: 2e6, mua: 3e6, choi: 2e6 } } }, expenses: [e('e1', 'an', 5258000, '2026-12-03', 'Đi chợ'), e('e2', 'nha', 4200000, '2026-12-05', 'Sửa nhà'), e('e3', 'di', 1240000, '2026-12-10', 'Đổ xăng'), e('e4', 'mua', 2730000, '2026-12-20', 'Áo khoác'), e('e5', 'choi', 1065000, '2026-12-21', ''), e('e6', 'an', 680000, '2026-12-24', 'Ăn tối'), e('e7', 'mua', 450000, '2026-12-24', 'Quà'), e('e8', 'an', 412000, '2026-12-25', 'Siêu thị'), e('e9', 'choi', 55000, '2026-12-25', 'Cà phê')] };
const designMonth = async () => {
const m = await open({}, month);
await step('the overview shows what is left, for all and for each fund', async () => {
  assert.equal(await text(m, '.big'), '3.910.000 đ'); assert.deepEqual(await m.locator('.tube b').allTextContents(), ['1,65 tr', '800k', '760k', '−180k', '880k']); await is(m, '.btn.link', 'Xem cả 2 khoản'); await is(m, '.warn', 'Mua sắm vượt 180.000 đ'); await shot(m, '06-overview');
});
await step('a fund tells its story and takes an expense', async () => {
  await m.locator('.tube', { hasText: 'Ăn uống' }).tap(); await is(m, '.head', 'Tiêu khoảng 235.000 đ mỗi ngày'); assert.equal(await m.locator('.spent-row').count(), 4); await shot(m, '07-fund'); await m.locator('[data-do=add-to]').tap(); assert.equal(await text(m, '.cat[aria-pressed=true]'), 'Ăn uốngcòn 1.650.000 đ');
  await type(m, ['6', '5', '000']); assert.equal(await text(m, '.effect'), 'Quỹ Ăn uống sẽ còn 1.585.000 đ, sắp chạm'); await cat(m, 'Mua sắm'); assert.equal(await text(m, '.effect'), 'Quỹ Mua sắm sẽ vượt 245.000 đ'); await m.locator('[data-do=back]').tap(); await is(m, 'h1', 'Ăn uống');
});
await step('a fund that went over is covered from another, and it can be undone', async () => {
  await to(m, 'tong-quan'); await m.locator('.warn').tap(); await is(m, 'h1', 'Mua sắm đang vượt'); assert.equal(await m.locator('.source').count(), 4); await m.locator('.source', { hasText: 'Giải trí' }).tap(); await shot(m, '08-cover'); await m.locator('[data-do=cover]').tap();
  await toast(m, 'Đã chuyển 180.000 đ từ Giải trí sang Mua sắm'); assert.equal(await m.locator('.warn').count(), 0); assert.equal(await text(m, '.big'), '3.910.000 đ'); await undo(m); await m.locator('.warn').waitFor();
});
await step('the report compares periods and names the fund that went over', async () => {
  await tab(m, 'Báo cáo'); assert.equal(await text(m, '.big'), '16.090.000 đ'); assert.equal(await m.locator('.weeks > div').count(), 4); await is(m, '.share', '3,18 tr / 3 tr (vượt)'); await shot(m, '09-report'); await m.locator('[data-do=period]').first().tap(); await is(m, '.empty', 'Chưa có khoản chi nào trong tháng 11'); await tab(m, 'Tổng quan');
});
await step('a limit is typed, stays put while typing, and is kept', async () => {
  await to(m, 'han-muc-mua'); const field = m.locator('#limit'); assert.equal(await field.inputValue(), '3.000.000'); await field.fill(''); await field.pressSequentially('3500000'); assert.equal(await field.inputValue(), '3.500.000'); assert.equal(await field.evaluate(x => x === document.activeElement), true);
  assert.match(await text(m, '#limit-note'), /Vượt 500\.000 đ so với 20 tr/); await is(m, '[data-limit=mua] .name', 'sắp chạm'); await m.locator('[data-limit=mua] [data-value=ask]').tap(); await shot(m, '10-limits'); await m.locator('[data-do=limit-save]').tap(); await is(m, '.btn.done', 'Đã lưu hạn mức'); assert.equal((await book(m)).plans['2026-12'].limits.mua, 3.5e6);
});
await step('leaving with an unsaved limit offers to keep it', async () => {
  await m.locator('[data-by="1"]').tap(); await m.locator('[data-do=back]').tap(); await toast(m, 'chưa được lưu'); assert.equal((await book(m)).plans['2026-12'].limits.mua, 3.5e6); await undo(m); await toast(m, 'Đã lưu hạn mức'); assert.equal((await book(m)).plans['2026-12'].limits.mua, 3.6e6);
});
await step('a fund set to ask does ask before it goes over', async () => {
  await to(m, 'them'); await type(m, ['5', '0', '0', '000']); await cat(m, 'Mua sắm'); await save(m); await is(m, '#sheet p', 'vượt 80.000 đ'); await m.locator('#sheet [data-do=close]').tap(); assert.equal((await book(m)).expenses.length, 9); await save(m); await m.locator('#sheet [type=submit]').tap(); await toast(m, 'Quỹ vượt 80.000 đ'); assert.equal((await book(m)).expenses.length, 10); await undo(m);
});
await step('a fund is added and taken away again', async () => {
  await to(m, 'han-muc'); await m.locator('[data-form=limit-add] input').fill('Con cái'); await m.locator('[data-form=limit-add] button').tap(); await is(m, '.limit .name', 'Con cái'); await m.locator('[data-do=limit-save]').tap(); await is(m, '.btn.done', 'Đã lưu'); assert.equal((await book(m)).categories.length, 6);
  await m.locator('[data-do=limit-remove]').tap(); await m.locator('[data-do=limit-save]').tap(); await is(m, '.btn.done', 'Đã lưu'); assert.equal((await book(m)).categories.length, 5);
});
};

/* ---- each with its own phone ---- */
const apart = async () => {
await step('the last fund cannot be hidden, and the reason shows above the sheet', async () => {
  const q = await open({}, { expenses: [], categories: [stock[0]] }); await to(q, 'caidat'); await q.locator('.item[data-do=category]').tap(); await q.locator('[name=hidden]').check(); await q.locator('dialog [type=submit]').tap(); await toast(q, 'ít nhất một quỹ'); assert.ok(await q.locator('#toast').evaluate(t => t.matches(':popover-open')), 'the message is behind the sheet'); await q.context().close();
});
};
const calendar = async () => {
const m = await open({}, month);
await step('the calendar shows each day', async () => {
  await to(m, 'tong-quan'); await m.locator('.range').tap(); await is(m, '.card', 'Hôm nay, 25/12'); assert.equal(await m.locator('.cal button:disabled').count(), 6); await m.locator('[data-day="2026-12-24"]').tap(); assert.equal(await m.locator('.card .item').count(), 2); await is(m, '.card', '1.130.000 đ'); await shot(m, '11-calendar');
  await m.locator('.item', { hasText: 'Quà' }).tap(); await is(m, 'h1', 'Sửa khoản chi'); await m.locator('[data-do=back]').tap(); await is(m, '.card', '1.130.000 đ'); await m.locator('[data-do=back]').tap(); await m.locator('.home').waitFor();
});
await step('the period starts on another day and the limits stay', async () => {
  await to(m, 'lich'); await m.locator('.tab', { hasText: 'Kỳ chi tiêu' }).tap(); await m.locator('[data-do=side][data-side=to]').tap(); await m.locator('[data-do=start][data-day="9"]').tap(); await is(m, '.card', 'Kỳ này: 10/12 – 9/1'); await shot(m, '12-period'); await m.locator('[data-do=period-save]').tap(); await is(m, '.btn.done', 'Đã lưu kỳ'); await m.locator('[data-do=back]').tap(); await is(m, '.range', '10/12 – 9/1'); assert.equal(await m.locator('.tube').count(), 5);
  await to(m, 'lich-ky'); await m.locator('[data-do=preset][data-day="1"]').tap(); await m.locator('[data-do=period-save]').tap(); await is(m, '.btn.done', 'Đã lưu kỳ');
});
await step('a reminder is set, shows on the overview when it is near, and is removed', async () => {
  await to(m, 'lich-moc'); await m.locator('[data-day="27"]').tap(); await m.locator('#mark').fill('Tiền <i>điện</i>'); await m.locator('[data-form=mark] button').tap(); await is(m, '.mark', 'Tiền <i>điện</i>'); await shot(m, '13-marks'); await to(m, 'tong-quan'); await is(m, '.warn.rose', 'Tiền <i>điện</i> còn 2 ngày'); await to(m, 'lich-moc'); await m.locator('[data-do=mark-remove]').tap(); assert.deepEqual((await book(m)).marks, {});
});
};
const apart2 = async () => {
await step('a book from before the funds keeps its budget and its expenses', async () => {
  const q = await open({}, { v: 1, budget: 5e6, categories: [{ id: 'an', name: 'Ăn uống', icon: '🍜' }], expenses: [e('e1', 'an', 45000, '2026-12-24', 'Phở'), e('e2', 'an', 12500, '2026-11-30', '')] });
  assert.equal(await text(q, '.big'), '4.955.000 đ'); await tab(q, 'Giao dịch'); assert.equal(await q.locator('.item').count(), 2); await q.context().close();
});
await step('the button to the shared fund shows only for who has one, and opens it', async () => {
  const key = 'a1'.repeat(16), link = `https://quy-di-cho.chi-tieu-hop-thu.workers.dev/?quy=${key}`, q = await open({ viewport: { width: 320, height: 568 } }, month), fund = q.locator('#fund'); await q.context().route('https://quy-di-cho.**', r => r.fulfill({ contentType: 'text/html', body: 'quỹ' })); assert.equal(await fund.count(), 0);
  await to(q, 'caidat'); await q.locator('[data-do=fund-on]').tap(); await q.locator('[name=link]').fill('https://example.com/?quy=' + key); await q.locator('dialog [type=submit]').tap(); await toast(q, 'không phải link mời'); await q.locator('[name=link]').fill('Vào Quỹ đi chợ chung nè: ' + link); await q.locator('dialog [type=submit]').tap(); await toast(q, 'Đã thêm nút Quỹ');
  await to(q, 'tong-quan'); const popup = q.context().waitForEvent('page'); await fund.tap(); const page = await popup; await page.waitForLoadState(); assert.equal(page.url(), link); await page.close(); await to(q, 'caidat'); await q.locator('[data-do=fund-off]').tap(); await toast(q, 'Đã bỏ nút'); await undo(q); assert.equal((await book(q)).fundKey, key); await q.context().close();
});
await step('an iPhone in Safari and a page inside Zalo get told first', async () => {
  const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  let q = await open({ userAgent: ios }); assert.match(await text(q, '.notice'), /Cài app trước khi ghi/); await q.context().close(); q = await open({ userAgent: ios + ' Zalo iOS/500' }); assert.match(await text(q, '.notice'), /Mở bằng Safari/); await q.context().close();
});
await step('every screen fits a small phone and a large one, light and dark, and old links still work', async () => {
  const seven = { ...month, budget: 0, categories: [...stock, { id: 'khoe', name: 'Sức khỏe', icon: '' }, { id: 'khac', name: 'Khác', icon: '' }], plans: { '2026-12': { income: 300e6, save: 100e6, limits: { an: 158e6, nha: 5e6, di: 2e6, mua: 3e6, choi: 2e6, khoe: 1e6, khac: 5e5 } } }, marks: { 25: 'Tiền điện' } };
  await Promise.all([[320, 568, 'dark'], [375, 667, 'light'], [430, 932, 'light']].map(async ([width, height, colorScheme]) => {
    const q = await open({ viewport: { width, height }, colorScheme }, seven);
    for (const h of ['tong-quan', 'them', 'quy-an', 'bu-mua', 'giao-dich', 'bao-cao', 'chia-quy', 'han-muc', 'lich', 'lich-ky', 'lich-moc', 'caidat']) { await to(q, h); await q.waitForTimeout(80); await fits(q, `${h} at ${width}`); }
    await to(q, 'them'); await type(q, '999999999'); await cat(q, 'Ăn uống'); await fits(q, 'a large sum at ' + width); const s = await q.locator('.save').boundingBox(); assert.ok(s.y + s.height <= height, 'Ghi khoản chi is out of sight at ' + width); assert.ok((await q.locator('.cat').first().boundingBox()).height >= 44); await shot(q, '14-add-' + width);
    for (const [old, title] of [['ghi', 'Thêm khoản chi'], ['thang', 'Báo cáo'], ['lichsu', 'Giao dịch']]) { await to(q, old); await is(q, 'h1', title); } await q.context().close();
  }));
});
await step('the guide opens from Settings, fits a small phone, and leads back', async () => {
  const g = await open({ viewport: { width: 320, height: 568 } }); await g.locator('[href="#caidat"]').tap(); await g.locator('.bar .pill').tap(); await g.locator('.guide h1').waitFor();
  assert.ok(await g.evaluate(() => { const x = document.querySelector('main'); return x.scrollWidth <= x.clientWidth && document.documentElement.scrollWidth <= innerWidth && x.scrollHeight > x.clientHeight; }), 'the guide does not fit or does not scroll'); await g.locator('.guide > a').tap(); await is(g, 'h1', 'Cài đặt'); await g.context().close();
  const w = await open({ viewport: { width: 390, height: 4300 } }); await w.goto(url2 + 'huong-dan.html'); await w.evaluate(() => document.fonts.ready); await shot(w, '40-guide-light'); await w.context().close();
});
};
const updates = async () => {
await step('a new version comes by itself, but never over something half typed', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'chi-tieu-e2e-')), at = 'http://localhost:5192/', site = await serve(folder, 5192), old = build(folder);
  const publish = v => { for (const [f, a, b] of [['style.css', /$/, `\n:root { --release: ${v}; }`], ['sw.js', /chitieu-\w+/, 'chitieu-' + v]]) fs.writeFileSync(path.join(folder, f), fs.readFileSync(path.join(folder, f), 'utf8').replace(a, b)); };
  const q = await open({}, null, at), wake = () => q.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))), release = () => q.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--release').trim());
  const cached = v => q.waitForFunction(async v => (await caches.keys()).join() === 'chitieu-' + v, v), reads = v => q.waitForFunction(v => getComputedStyle(document.documentElement).getPropertyValue('--release').trim() === v, v);
  await q.evaluate(() => { window.first = true; return navigator.serviceWorker.ready; }); await cached(old); await q.waitForTimeout(2000); assert.equal(await q.evaluate(() => window.first), true, 'the first install must not reload');
  await to(q, 'caidat'); await q.locator('#auto-scan').check(); await to(q, 'them'); await type(q, ['4', '5']); publish('two'); await wake(); await cached('two'); await q.waitForTimeout(2000);
  assert.equal(await text(q, '.sum'), '45 đ'); assert.equal(await release(), ''); await type(q, ['000']); await cat(q, 'Ăn uống'); await save(q); await toast(q, 'Đã ghi 45.000 đ'); await q.waitForTimeout(2000); assert.equal(await release(), '', 'it reloaded while the expense could still be undone');
  await q.clock.fastForward(8000); await reads('two'); await toast(q, 'App đã lên bản mới'); assert.equal(await text(q, '.big'), '45.000 đ'); assert.equal(await q.locator('#scanner').evaluate(d => d.open), false);
  publish('three'); await q.locator('nav a', { hasText: 'Giao dịch' }).tap(); await wake(); await reads('three'); await is(q, 'h1', 'Giao dịch'); assert.equal((await book(q)).expenses.length, 1);
  await q.context().close(); site.close(); site.closeAllConnections(); fs.rmSync(folder, { recursive: true });
});
};
await Promise.all([updates(), oneExpense(), designMonth(), calendar(), apart(), apart2()]);
await browser.close(); for (const x of [server, other]) { x.close(); x.closeAllConnections(); }
assert.deepEqual(errors, [], 'no errors in the console');
console.log('all done');
