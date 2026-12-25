// REAL follows the layout of a real MoMo transfer screen, with other names and numbers. The other screens are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readReceipt, refusal, wordsOf } from '../inbox/src/receipt.js';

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

const REAL = sum => `16:38\n72\nGiao dịch thành công\nChi tiết\n${sum}\nKhông tính vào chi tiêu\n16:38 - 25/12/2026 - Mã giao dịch: #123456789012 >\nChuyển tiền ngân hàng\nTừ\nmo\nmo\nNguyễn Văn A\n“NGUYEN VAN A chuyen tien qua MoMo”\nTới\nTRAN THI B\nVietcombank - 0123456789012\nLưu người nhận để tìm lại nhanh hơn\nLưu\nGiao dịch được xử lý chỉ trong 1,0 giây\nChuyển thêm\nChia tiền\nChi tiêu tháng này\nQuản lý chi tiêu tự động\nĐã chi đến\nBao nhiêu?\nNhận đến 180k/ tháng\nXem ngay!`;
test('the real transfer screen is read, however the small gray đ comes out', () => {
  for (const sum of ['10.000 đ', '10.000đ', '10.000 ₫', '10.000\nđ', '10.000', '10.000 a', '10.000 *', '10,000 d']) assert.deepEqual(readReceipt(REAL(sum)), { amount: 10000, place: 'TRAN THI B' }, sum);
});
test('a sum without đ comes before an advert with đ', () => {
  assert.equal(readReceipt(REAL('10.000') + '\nVay nhanh 5.000.000đ').amount, 10000);
});
test('a balance without đ is still not the sum', () => {
  assert.equal(readReceipt('Giao dịch thành công\nSố dư ví\n1.250.000'), null);
});
test('the words are found under any field name, or as plain text', () => {
  for (const body of ['{"text":"Thành công"}', '{"Text":"Thành công"}', '{"text ":"Thành công"}', '{"":["Thành công"]}', '"Thành công"', 'Thành công']) assert.equal(wordsOf(body), 'Thành công', body);
  for (const body of ['', '{}', '{"text":""}', '{"text":null}', 'null']) assert.equal(wordsOf(body), '', body);
});
test('a refusal says which part went wrong', () => {
  assert.match(refusal(' '), /không gửi chữ nào/);
  assert.match(refusal('Xác nhận\n45.000đ'), /thành công/);
  assert.match(refusal('Giao dịch thành công'), /số tiền/);
});
test('an absurd sum is refused, not stored', () => {
  for (const s of ['999.999.999.999.999đ', '1.000.000.000đ', '1' + '.999'.repeat(200) + 'đ']) assert.equal(readReceipt('Thành công\n' + s), null, s.slice(0, 24));
  assert.equal(readReceipt('Thành công\n999.999.999đ').amount, 999999999);
});
test('a balance read on the line of the shop is not kept as its name', () => {
  assert.equal(readReceipt('Thành công\n45.000đ\nCửa hàng: Phở Hòa Số dư ví 1.250.000đ').place, '');
});
test('deeply nested input is no words, and no crash', () => {
  assert.equal(wordsOf('['.repeat(9000) + '"a"' + ']'.repeat(9000)), '');
});
test('a payment that failed or is not done yet is refused, whatever else the screen says', () => {
  for (const s of ['Giao dịch thất bại\n45.000đ\nXem các giao dịch thành công', 'Giao dịch chưa thành công\n45.000đ', 'Thành công\n0.000đ']) assert.equal(readReceipt(s), null, s);
});
test('the labeled total wins over a sum that stands before it', () => {
  assert.equal(readReceipt('Thành công\n100.000đ\nTổng tiền\n89.000đ').amount, 89000);
});
test('money that is not the price is passed over, by any of its names', () => {
  for (const name of ['Số dư', 'Phí', 'Hoàn tiền', 'Giảm giá', 'Ưu đãi', 'Khuyến mãi', 'Voucher', 'Xu', 'Tích lũy', 'Còn lại', 'Hạn mức'])
    for (const line of [`${name}: 20.000đ`, `${name}\n20.000đ`, `${name}\n20.000`]) assert.equal(readReceipt(`Thành công\n${line}\n45.000đ`).amount, 45000, line);
});
test('points and other counts are not money', () => {
  assert.equal(readReceipt('Thành công\nNhận 1.000 điểm\n45.000đ').amount, 45000);
});
test('a missing shop name stays empty, and the next label is not taken for it', () => {
  assert.equal(readReceipt('Thành công\nCửa hàng\n45.000đ').place, '');
  assert.equal(readReceipt('Thành công\n45.000đ\nCửa hàng\nTới\nTRAN THI B').place, 'TRAN THI B');
  assert.equal(readReceipt('Thành công\n45.000đ\nCửa hàng').place, '');
});
test('a screen sent as a list of lines is read like one text', () => {
  assert.deepEqual(readReceipt(wordsOf(JSON.stringify({ text: ['Thành công', '45.000', 'Cửa hàng', 'Phở Hòa'] }))), { amount: 45000, place: 'Phở Hòa' });
});
test('a colon that stands alone is not part of the shop name', () => {
  assert.equal(readReceipt('Thành công\n45.000đ\nCửa hàng : Phở Hòa').place, 'Phở Hòa');
});
test('letters with separate accent marks are read the same', () => {
  const read = readReceipt('Giao dịch thành công\n45.000đ\nCửa hàng: Phở Hòa'.normalize('NFD'));
  assert.deepEqual([read.amount, read.place.normalize('NFC')], [45000, 'Phở Hòa']);
});
test('a shop name right after the colon is read whole', () => {
  assert.equal(readReceipt('Thành công\n45.000đ\nCửa hàng:Phở Hòa').place, 'Phở Hòa');
  assert.equal(readReceipt('Thành công\n45.000đ\nCửa hàng:Phở\nThời gian\n12:30').place, 'Phở');
});
test('money that came in is no expense, and the phone says so', () => {
  const text = 'Nhận tiền thành công\n45.000đ\nTừ\nTRAN THI B';
  assert.equal(readReceipt(text), null); assert.match(refusal(text), /nhận vào/);
  assert.equal(readReceipt('Giao dịch thành công\n45.000đ\nTên người nhận\nTRAN THI B').amount, 45000);
});
test('a person or shop called Phi is not a fee', () => {
  for (const name of ['NGUYEN VAN PHI', 'Phi Long']) assert.deepEqual(readReceipt(`Thành công\nTới\n${name}\n45.000đ`), { amount: 45000, place: name });
  for (const fee of ['Phí giao dịch\n2.000đ', 'Phí 2.000đ', 'Phụ phí\n2.000đ', 'Tổng phí: 2.000đ', 'Phí dịch vụ\n2.000đ']) assert.equal(readReceipt('Thành công\n' + fee), null, fee);
});
test('a person called Hoàn is not a refund', () => {
  assert.deepEqual(readReceipt('Thành công\nTới\nNGUYEN VAN HOAN\n45.000đ'), { amount: 45000, place: 'NGUYEN VAN HOAN' });
  for (const name of ['LE GIAM', 'Quán Xu Xu', 'Tran Thi Hoan']) for (const text of [`Thành công\nTới\n${name}\n45.000đ`, `Thành công\nTới: ${name} 45.000đ`]) assert.equal(readReceipt(text)?.amount, 45000, text);
});
test('money given back, a discount and coins are still not what was paid', () => {
  for (const other of ['Hoàn tiền\n5.000đ', 'Hoàn tiền: 5.000đ', 'Tiền hoàn 5.000đ', 'Hoàn 5.000đ', 'Được hoàn 5.000đ', 'Hoàn lại 5.000đ', 'Giảm giá\n5.000đ', 'Giảm 5.000đ', 'Giảm: -5.000đ', 'Đã giảm 5.000đ', 'Tiền giảm\n5.000đ', 'Dùng xu\n5.000đ', 'Xu\n5.000đ', 'Đổi 50 xu 5.000đ'])
    assert.equal(readReceipt('Thành công\n' + other), null, other);
});
