import test from 'node:test';
import assert from 'node:assert/strict';
import * as pay from '../app/pay.js';
import { emptyState, mergeBackup, makeBackup } from '../app/core.js';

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
test('a payment that waits for an answer never enters a backup', () => {
  const s = { ...emptyState(), pending: 'a', payApp: 'mb' };
  assert.equal(emptyState().pending, ''); assert.equal(emptyState().payApp, '');
  assert.doesNotMatch(makeBackup(s), /pending|payApp/);
  assert.equal(mergeBackup(s, emptyState()).state.payApp, 'mb');
});
