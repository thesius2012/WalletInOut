// The inbox between the iPhone shortcut and the app. It keeps sum, shop and time until the app has fetched them.
// The app holds a secret key; the box name is made from it. The shortcut only knows the name, so it can add but not read.
import { readReceipt } from './receipt.js';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, PUT, POST, DELETE', 'access-control-max-age': '86400' };
const MOST = 200, DAY = 86400000;
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' } });
const tell = (text, status = 200) => new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
const vnd = n => String(n).replace(/\B(?=(\d{3})+$)/g, '.') + 'đ';

async function boxOf(req) {
  const key = req.headers.get('authorization')?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
  if (!key) return null;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return [...new Uint8Array(hash)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}
async function add(req, env, box) {
  if (Number(req.headers.get('content-length')) > 20000) return tell('Nội dung quá dài.', 413);
  let text = await req.text();
  if (text.length > 20000) return tell('Nội dung quá dài.', 413);
  try { text = String(JSON.parse(text).text ?? ''); } catch { /* sent as plain text */ }
  if (!await env.DB.prepare('SELECT 1 FROM boxes WHERE box = ?').bind(box).first()) return tell('Hộp thư này không còn. Mở app Chi tiêu, vào Cài đặt để lấy link mới.', 404);
  const found = readReceipt(text), now = Date.now();
  if (!found) return tell('Không thấy khoản nào đã trả thành công trên màn hình. Hãy tự ghi trong app.', 422);
  await env.DB.prepare('DELETE FROM items WHERE box = ? AND at < ?').bind(box, now - 60 * DAY).run();
  const seen = await env.DB.prepare('SELECT COUNT(*) AS n, MAX(CASE WHEN amount = ? AND place = ? AND at > ? THEN 1 ELSE 0 END) AS twice FROM items WHERE box = ?').bind(found.amount, found.place, now - 60000, box).first();
  if (seen.twice) return tell(`${vnd(found.amount)} vừa được ghi rồi.`);
  if (seen.n >= MOST) return tell('Hộp thư đầy. Mở app Chi tiêu để nhận các khoản cũ.', 507);
  await env.DB.prepare('INSERT INTO items (box, amount, place, at) VALUES (?, ?, ?, ?)').bind(box, found.amount, found.place, now).run();
  return tell(`Đã ghi ${vnd(found.amount)}${found.place ? `, ${found.place}` : ''}`);
}

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url), { method } = req;
    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const name = pathname.match(/^\/in\/([0-9a-f]{32})$/)?.[1];
    if (name) return method === 'POST' ? add(req, env, name) : tell('Link này dành cho Phím tắt.', 405);
    if (pathname !== '/box' && pathname !== '/box/done') return json({ error: 'not found' }, 404);
    const box = await boxOf(req);
    if (!box) return json({ error: 'no key' }, 401);
    if (pathname === '/box/done' && method === 'POST') {
      const ids = (await req.json().catch(() => ({}))).ids;
      if (!Array.isArray(ids) || ids.length > MOST || !ids.every(Number.isSafeInteger)) return json({ error: 'bad ids' }, 400);
      if (ids.length) await env.DB.batch(ids.map(id => env.DB.prepare('DELETE FROM items WHERE id = ? AND box = ?').bind(id, box)));
      return json({ ok: true });
    }
    if (pathname === '/box' && method === 'PUT') { await env.DB.prepare('INSERT OR IGNORE INTO boxes (box, made) VALUES (?, ?)').bind(box, Date.now()).run(); return json({ box }); }
    if (pathname === '/box' && method === 'GET') return json({ items: (await env.DB.prepare('SELECT id, amount, place, at FROM items WHERE box = ? ORDER BY id').bind(box).all()).results });
    if (pathname === '/box' && method === 'DELETE') { await env.DB.batch(['items', 'boxes'].map(t => env.DB.prepare(`DELETE FROM ${t} WHERE box = ?`).bind(box))); return json({ ok: true }); }
    return json({ error: 'not found' }, 404);
  },
};
