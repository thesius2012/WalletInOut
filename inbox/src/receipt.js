// Finds the sum and the shop in the words read from a MoMo screen. Null when it shows no finished payment.
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đ₫]/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
const MONEY = /(?<![\d.,])(\d{1,3}(?:[.,]\d{3})+|\d{4,9})\s*(?:vnd|d)(?![a-z0-9])/;
const OTHER = /\b(so du|phi|hoan|giam|uu dai|khuyen mai|voucher|xu|tich luy|con lai|han muc)\b/;
const TOTAL = /\b(tong tien|so tien|tong cong|tong thanh toan)\b/;
const SHOP = /^(ten cua hang|cua hang|ten nguoi nhan|nguoi nhan|nha cung cap|ten don vi|nguoi ban|diem ban)\b\s*:?/;
const SHORT = /^(toi|den|dich vu|don vi)\s*(:|$)/;

export function readReceipt(text) {
  const raw = text.split(/[\r\n]+/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean), lines = raw.map(plain), all = lines.join('\n');
  if (!/thanh cong/.test(all) || /(khong|chua) thanh cong|that bai/.test(all)) return null;
  const sums = [];
  lines.forEach((line, i) => {
    const hit = line.match(MONEY);
    if (!hit) return;
    // A line with nothing but money takes its meaning from the line above.
    const bare = !line.replace(MONEY, '').replace(/[-+ ]/g, ''), about = bare && i && !MONEY.test(lines[i - 1]) ? lines[i - 1] : line;
    if (!OTHER.test(about)) sums.push({ amount: Number(hit[1].replace(/[.,]/g, '')), total: TOTAL.test(about) });
  });
  const best = sums.find(s => s.total) ?? sums[0];
  if (!best?.amount) return null;
  let place = '';
  for (let i = 0; i < lines.length && !place; i++) {
    const hit = lines[i].match(SHOP) ?? lines[i].match(SHORT);
    if (!hit) continue;
    const rest = raw[i].split(' ').slice(hit[1].split(' ').length).join(' ').replace(/^:\s*/, ''), next = lines[i + 1] ?? '';
    place = rest || (MONEY.test(next) || SHOP.test(next) || SHORT.test(next) ? '' : raw[i + 1] ?? '');
  }
  return { amount: best.amount, place: place.slice(0, 80) };
}
