// The screens below are made up. Put in the words of a real MoMo screen (without names) as soon as there is one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readReceipt } from '../inbox/src/receipt.js';

test('a paid bill gives the sum and the shop', () => {
  assert.deepEqual(readReceipt('9:41\nGiao dịch thành công\n45.000đ\nCửa hàng\nPhở Hòa\nThời gian\n12:30 - 25/12/2026\nNguồn tiền\nVí MoMo\nSố dư ví\n1.250.000đ'), { amount: 45000, place: 'Phở Hòa' });
});
test('name and value on one line', () => {
  assert.deepEqual(readReceipt('Thanh toán thành công\nSố tiền: 120,000 VND\nNhà cung cấp: Highlands Coffee\nPhí giao dịch 0đ'), { amount: 120000, place: 'Highlands Coffee' });
});
test('the labeled sum wins over other money on the screen', () => {
  assert.equal(readReceipt('Hoàn tiền đến 50.000đ\nGiao dịch thành công\nTổng tiền\n89.000đ\nGiảm giá\n11.000đ').amount, 89000);
});
test('balance, fee, refund and discount are never the sum', () => {
  assert.equal(readReceipt('Thành công\nSố dư: 2.000.000đ\nPhí: 1.100đ\nƯu đãi 20.000đ'), null);
});
test('letters misread without accents still work', () => {
  assert.deepEqual(readReceipt('Giao dich thanh cong\n-35.000d\nNguoi nhan\nNGUYEN VAN A'), { amount: 35000, place: 'NGUYEN VAN A' });
});
test('a transfer names the receiver', () => {
  assert.equal(readReceipt('Chuyển tiền thành công\n200.000₫\nTới\nTRAN THI B\n').place, 'TRAN THI B');
});
test('a screen that shows no finished payment is refused', () => {
  for (const s of ['', 'Xác nhận giao dịch\n45.000đ', 'Giao dịch thất bại\n45.000đ', 'Giao dịch không thành công\n45.000đ', 'Giao dịch thành công']) assert.equal(readReceipt(s), null, s);
});
test('a phone number or an order number is not money', () => {
  assert.equal(readReceipt('Giao dịch thành công\nMã giao dịch\n98765432100\n0901234567\n15.000đ').amount, 15000);
});
test('a shop name is kept short and on one line', () => {
  assert.ok(readReceipt('Thành công\n15.000đ\nCửa hàng\n' + 'x'.repeat(300)).place.length <= 80);
});
