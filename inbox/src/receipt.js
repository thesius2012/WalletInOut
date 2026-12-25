// Finds the sum and the shop in the words read from a MoMo screen. Null when it shows no finished payment.
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đ₫]/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
const MONEY = /(?<![\d.,])(\d{1,3}(?:[.,]\d{3})+|\d{4,9})\s*(?:vnd|d)(?![a-z0-9])/;
// MoMo prints the đ small and gray, so it is often lost or misread. A line that is only a grouped number counts too.
const LOOSE = /^[-+]?\s*(\d{1,3}(?:[.,]\d{3})+)(?:\s*\S{1,2})?$/;
const moneyIn = line => line.match(MONEY) ?? line.match(LOOSE);
// "Hoàn", "Giảm" and "Xu" are also names of people and shops, so these words count only where a name cannot stand.
const OTHER = /^(hoan|giam|xu)\b\W*(\d|$)|\b(hoan (tien|lai|phi)|giam gia|(tien|duoc|da|momo) (hoan|giam)|\d+ xu|xu momo|(momo|dung|bang|them|nhan|doi) xu|so du|uu dai|khuyen mai|voucher|tich luy|con lai|han muc|(phu|tong|mien) phi|phi (giao dich|dich vu|chuyen|thanh toan|van chuyen))\b|^phi\W*(\d|$)/;
const TOTAL = /\b(tong tien|so tien|tong cong|tong thanh toan)\b/;
const SHOP = /^(ten cua hang|cua hang|ten nguoi nhan|nguoi nhan|nha cung cap|ten don vi|nguoi ban|diem ban)\b\s*:?/;
const SHORT = /^(toi|den|dich vu|don vi)\s*(:|$)/;

const received = all => /(?<!nguoi )\bnhan (duoc )?tien thanh cong/.test(all);
const paid = all => /thanh cong/.test(all) && !/(khong|chua) thanh cong|that bai/.test(all);

// The words in what the shortcut sent. Any field name will do: the iPhone keyboard turns "text" into "Text".
export function wordsOf(body) {
  let data;
  try { data = JSON.parse(body); } catch { return body; }
  const words = (v, deep) => typeof v === 'string' ? [v] : v && typeof v === 'object' && deep < 4 ? Object.values(v).flatMap(x => words(x, deep + 1)) : [];
  return words(data, 0).join('\n');
}
// What to tell a person whose screen could not be read.
export function refusal(text) {
  if (!text.trim()) return 'Phím tắt không gửi chữ nào. Trong phím tắt, ở ô text, hãy chọn Văn bản từ hình ảnh.';
  if (!paid(plain(text))) return 'Không thấy chữ “thành công” trên màn hình. Đợi MoMo báo xong rồi gõ lại.';
  if (received(plain(text))) return 'Đây là tiền nhận vào, không phải khoản chi.';
  return 'Không đọc được số tiền. Hãy tự ghi trong app.';
}
export function readReceipt(text) {
  const raw = text.split(/[\r\n]+/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean), lines = raw.map(plain), all = lines.join('\n');
  if (!paid(all) || received(all)) return null;
  const sums = [];
  lines.forEach((line, i) => {
    const hit = moneyIn(line);
    if (!hit) return;
    // A line with nothing but money takes its meaning from the line above.
    const bare = LOOSE.test(line) || !line.replace(MONEY, '').replace(/[-+ ]/g, ''), about = bare && i && !moneyIn(lines[i - 1]) ? lines[i - 1] : line;
    if (!OTHER.test(about)) sums.push({ amount: Number(hit[1].replace(/[.,]/g, '')), total: TOTAL.test(about) });
  });
  const best = sums.find(s => s.total) ?? sums[0];
  if (!best?.amount || best.amount >= 1e9) return null;      // a sum that large was misread, or made up
  let place = '';
  for (let i = 0; i < lines.length && !place; i++) {
    const hit = lines[i].match(SHOP) ?? lines[i].match(SHORT);
    if (!hit) continue;
    const rest = raw[i].replace(/:\s*/, ': ').split(' ').slice(hit[1].split(' ').length).join(' ').replace(/^:\s*/, ''), next = lines[i + 1] ?? '';
    place = rest || (moneyIn(next) || SHOP.test(next) || SHORT.test(next) ? '' : raw[i + 1] ?? '');
  }
  if (MONEY.test(plain(place))) place = '';                // the line also held money, perhaps the balance
  return { amount: best.amount, place: place.slice(0, 80) };
}
