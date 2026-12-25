import test from 'node:test';
import assert from 'node:assert/strict';
import * as pay from '../app/pay.js';
import { emptyState, mergeBackup, makeBackup } from '../app/core.js';
import { BANKS } from '../app/banks.js';

const f = (id, v) => id + String(v.length).padStart(2, '0') + v;
const seal = body => body + '6304' + pay.checksum(body + '6304');
const code = ({ bin = '970436', account = '0123456789', kind = 'QRIBFTTA', amount = '', name = '', about = '' } = {}) => seal(
  f('00', '01') + f('01', '11') + f('38', f('00', 'A000000727') + f('01', f('00', bin) + f('01', account)) + f('02', kind)) + f('53', '704')
  + (amount && f('54', amount)) + f('58', 'VN') + (name && f('59', name)) + (about && f('62', f('08', about))));
const back = 'https://example.vn/app/xong.html';

test('the checksum is the one QR payment codes use', () => assert.equal(pay.checksum('123456789'), '29B1'));
test('a VietQR code gives bank, account, amount and purpose', () => {
  assert.deepEqual(pay.readQr(code({ amount: '45000', name: 'QUAN PHO', about: 'Ban so 3' })),
    { amount: 45000, purpose: 'Ban so 3', name: 'QUAN PHO', payee: { code: 'vcb', bank: 'Vietcombank', account: '0123456789' } });
});
test('a printed code without an amount leaves it to be typed', () => assert.equal(pay.readQr(code()).amount, 0));
test('a damaged code is refused, so money cannot go to a wrong account', () => {
  const good = code({ amount: '45000' });
  assert.equal(pay.readQr(good.replace('0123456789', '0123456780')), null);
});
test('text that is no payment code is refused', () => {
  for (const text of ['', 'https://example.vn', '000201', '0'.repeat(80), 'WIFI:S:quan;P:12345678;;', seal('0002')]) assert.equal(pay.readQr(text), null, text);
});
test('a payment code of another kind still gives its amount, with nobody to pay', () => {
  const other = seal(f('00', '01') + f('26', f('00', 'A000000775') + f('01', '0100112437')) + f('53', '704') + f('54', '30000') + f('58', 'VN'));
  assert.deepEqual([pay.readQr(other).amount, pay.readQr(other).payee], [30000, null]);
  assert.equal(pay.readQr(code({ kind: 'QRIBFTTC' })).payee, null);
  assert.equal(pay.readQr(code({ bin: '999999' })).payee, null);
  assert.equal(pay.readQr(code({ account: '12&am=9' })).payee, null);
});
test('an absurd amount is left out', () => {
  for (const amount of ['-5', 'abc', '1000000000', '0']) assert.equal(pay.readQr(code({ amount })).amount, 0, amount);
  assert.equal(pay.readQr(code({ amount: '45000.00' })).amount, 45000);
});
test('the bank link follows the VietQR format, with @ and the way back left as they are', () => {
  const { payee } = pay.readQr(code());
  assert.equal(pay.payLink('mb', payee, 45000, 'Bàn số 3 & đá', back),
    `https://dl.vietqr.io/pay?app=mb&am=45000&tn=Ban+so+3+da&ba=0123456789@vcb&url=${back}`);
  assert.match(pay.payLink('mb', payee, 45000, '', back), /&tn=Chuyen\+tien&/);
});
test('MoMo is only opened', () => assert.equal(pay.payLink('momo', pay.readQr(code()).payee, 1000, '', back), 'momo://'));
test('apps that fill in the details come first, by kind of phone', () => {
  const iphone = pay.payApps(true);
  assert.ok(iphone.find(a => a.id === 'mb').fills);
  assert.equal(iphone.find(a => a.id === 'momo').fills, false);
  assert.ok(iphone.findIndex(a => !a.fills) === iphone.filter(a => a.fills).length);
});
test('only the chosen banks are offered, and all of them when none is chosen', () => {
  const all = pay.payApps(true);
  assert.deepEqual(pay.shownApps(all, ['vcb', 'mb', 'gone']).map(a => a.id), ['mb', 'vcb']);
  for (const none of [[], ['gone'], undefined, null]) assert.equal(pay.shownApps(all, none).length, all.length);
});
test('choosing banks keeps the app to pay with only when it is among them', () => {
  assert.deepEqual(pay.chooseApps(['mb', 'vcb'], 'vcb'), { myApps: ['mb', 'vcb'], payApp: 'vcb' });
  assert.deepEqual(pay.chooseApps(['mb', 'vcb'], 'acb'), { myApps: ['mb', 'vcb'], payApp: '' });
  assert.deepEqual(pay.chooseApps(['mb'], ''), { myApps: ['mb'], payApp: 'mb' }, 'the only one needs no second choice');
  assert.deepEqual(pay.chooseApps([], 'acb'), { myApps: [], payApp: 'acb' });
});
test('a payment that waits for an answer never enters a backup', () => {
  const s = { ...emptyState(), pending: 'a', payApp: 'mb', myApps: ['mb'] };
  assert.equal(emptyState().pending, ''); assert.equal(emptyState().payApp, '');
  assert.doesNotMatch(makeBackup(s), /pending|payApp|myApps/);
  assert.equal(mergeBackup(s, emptyState()).state.payApp, 'mb'); assert.deepEqual(mergeBackup(s, emptyState()).state.myApps, ['mb']);
});
test('a code is read with spaces around it and a checksum in small letters', () => {
  const letters = Array.from({ length: 20 }, (_, i) => code({ amount: String(1000 + i) })).find(x => /[A-F]/.test(x.slice(-4)));
  assert.ok(pay.readQr(` ${letters.slice(0, -4)}${letters.slice(-4).toLowerCase()}\n`));
});
test('a code whose fields do not add up is refused, even with a good checksum', () => {
  for (const wrong of ['5999AB', 'ab02xx', '59']) assert.equal(pay.readQr(seal(f('00', '01') + wrong)), null, wrong);
});
test('an amount with a part of a dong is rounded, so the book holds whole numbers', () => assert.equal(pay.readQr(code({ amount: '45000.4' })).amount, 45000));
test('an account number has up to 19 characters', () => {
  assert.equal(pay.readQr(code({ account: '1'.repeat(19) })).payee.account.length, 19);
  assert.equal(pay.readQr(code({ account: '1'.repeat(20) })).payee, null);
});
test('only the VietQR network names an account to pay', () => {
  const other = code().replace('A000000727', 'A000000775').slice(0, -8);
  assert.equal(pay.readQr(seal(other)).payee, null);
});
test('the purpose in the bank link is plain letters and at most 50 long', () => {
  const tn = purpose => pay.payLink('mb', { account: '1', code: 'vcb' }, 1, purpose, back).match(/&tn=([^&]*)/)[1];
  assert.equal(tn('TRẢ ĐƠN 5'), 'TRA+DON+5');
  assert.equal(tn('Trả đơn'.normalize('NFD')), 'Tra+don');
  assert.equal(tn('x'.repeat(200)).length, 50);
  assert.equal(tn('🍜 ???'), 'Chuyen+tien');
});
test('a code of a common bank is paid to that bank', () => {
  for (const [bin, bank] of [['970415', 'icb'], ['970418', 'bidv'], ['970422', 'mb'], ['970416', 'acb'], ['970448', 'ocb'], ['970436', 'vcb'], ['970407', 'tcb']]) assert.equal(pay.readQr(code({ bin })).payee?.code, bank, bin);
});
test('no code in the bank list can break the link', () => {
  for (const [bin, bank] of BANKS) assert.match(`${bin} ${bank}`, /^\d{6} [a-z0-9 -]+$/);
});
test('the banks the README promises are filled in on both kinds of phone', () => {
  for (const iphone of [true, false]) for (const id of ['mb', 'bidv', 'icb', 'acb', 'ocb']) assert.ok(pay.payApps(iphone).find(a => a.id === id)?.fills, id);
});
