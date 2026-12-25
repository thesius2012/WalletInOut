// Reads VietQR codes and makes the link that opens a bank app with the details filled in.
import { BANKS, PAY_APPS } from './banks.js';

export function checksum(text) {                         // CRC-16/CCITT, the last field of every payment code
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(text)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = (crc & 0x8000 ? crc << 1 ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
// A code is a row of fields: two digits of name, two of length, then the value.
function fields(text) {
  const out = {};
  for (let i = 0; i < text.length;) {
    const size = Number(text.slice(i + 2, i + 4)), value = text.slice(i + 4, i + 4 + size);
    if (!/^\d{4}$/.test(text.slice(i, i + 4)) || value.length !== size) return null;
    out[text.slice(i, i + 2)] = value; i += 4 + size;
  }
  return out;
}
function readPayee(field) {
  const top = fields(field ?? ''), to = top && fields(top['01'] ?? '');
  if (top?.['00'] !== 'A000000727' || top['02'] !== 'QRIBFTTA' || !to || !/^[A-Za-z0-9]{1,19}$/.test(to['01'] ?? '')) return null;
  const bank = BANKS.find(b => b[0] === to['00']);
  return bank ? { code: bank[1], bank: bank[2], account: to['01'] } : null;
}
// Null when the text is no payment code or is damaged. payee is null when no bank app can be opened for it.
export function readQr(text) {
  text = text.trim();
  if (!/^000201.*6304[0-9A-Fa-f]{4}$/s.test(text) || checksum(text.slice(0, -4)) !== text.slice(-4).toUpperCase()) return null;
  const f = fields(text);
  if (!f) return null;
  const amount = Math.round(Number(f['54'] ?? 0));
  return {
    amount: amount > 0 && amount < 1e9 ? amount : 0,
    purpose: fields(f['62'] ?? '')?.['08'] ?? '', name: f['59'] ?? '', payee: readPayee(f['38']),
  };
}

const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9 ]+/g, ' ').trim().replace(/ +/g, '+').slice(0, 50);
export function payLink(app, payee, amount, purpose, back) {
  if (app === 'momo') return 'momo://';
  return `https://dl.vietqr.io/pay?app=${app}&am=${amount}&tn=${plain(purpose) || 'Chuyen+tien'}&ba=${payee.account}@${payee.code}&url=${back}`;
}
export function payApps(iphone) {
  const all = PAY_APPS.map(([id, name, ios, android]) => ({ id, name, fills: Boolean(iphone ? ios : android) }));
  return [...all.filter(a => a.fills), { id: 'momo', name: 'MoMo', fills: false }, ...all.filter(a => !a.fills)];
}
export function shownApps(all, mine) {                   // the banks this person uses; none chosen means all
  const some = all.filter(a => mine?.includes(a.id));
  return some.length ? some : all;
}
export const chooseApps = (myApps, payApp) => ({ myApps, payApp: !myApps.length || myApps.includes(payApp) ? payApp : myApps.length === 1 ? myApps[0] : '' });
