// The inbox between the iPhone shortcut and the app. It keeps sum, shop and time until the app has fetched them.
// The app holds a secret key; the box name is made from it. The shortcut only knows the name, so it can add but not read.
import { readReceipt, refusal, wordsOf } from './receipt.js';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, PUT, POST, DELETE', 'access-control-max-age': '86400' };
const MOST = 200, LONGEST = 20000, DAY = 86400000;
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' } });
const tell = (text, status = 200) => new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
const vnd = n => String(n).replace(/\B(?=(\d{3})+$)/g, '.') + 'đ';

async function boxOf(req) {
  const key = req.headers.get('authorization')?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
  if (!key) return null;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return [...new Uint8Array(hash)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}
// The body as text, or null when it is too long. Reads no further than that, also when the length was not told.
async function bodyOf(req) {
  if (Number(req.headers.get('content-length')) > LONGEST) return null;
  const parts = [];
  let size = 0;
  for await (const part of req.body ?? []) { size += part.length; if (size > LONGEST) return null; parts.push(part); }
  return new TextDecoder().decode(await new Blob(parts).arrayBuffer());
}
async function add(req, env, box) {
  const body = await bodyOf(req);
  if (body === null) return tell('Nội dung quá dài.', 413);
  if (!await env.DB.prepare('SELECT 1 FROM boxes WHERE box = ?').bind(box).first()) return tell('Hộp thư này không còn. Mở app Chi tiêu, vào Cài đặt để lấy link mới.', 404);
  const text = wordsOf(body).slice(0, 5000), found = readReceipt(text), now = Date.now();
  if (!found) return tell(refusal(text), 422);
  // Check and write in one statement, so many at once cannot get past the limit.
  const { meta } = await env.DB.prepare(`INSERT INTO items (box, amount, place, at) SELECT ?1, ?2, ?3, ?4
    WHERE (SELECT COUNT(*) FROM items WHERE box = ?1) < ?5 AND NOT EXISTS (SELECT 1 FROM items WHERE box = ?1 AND amount = ?2 AND place = ?3 AND at > ?6)`).bind(box, found.amount, found.place, now, MOST, now - 60000).run();
  if (meta.changes) return tell(`Đã ghi ${vnd(found.amount)}${found.place ? `, ${found.place}` : ''}`);
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM items WHERE box = ?').bind(box).first();
  return n >= MOST ? tell('Hộp thư đầy. Mở app Chi tiêu để nhận các khoản cũ.', 507) : tell(`${vnd(found.amount)} vừa được ghi rồi.`);
}

export default {
  // Once a day: what nobody fetched for 60 days goes.
  async scheduled(event, env) { await env.DB.prepare('DELETE FROM items WHERE at < ?').bind(Date.now() - 60 * DAY).run(); },
  async fetch(req, env) {
    const { pathname } = new URL(req.url), { method } = req;
    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const name = pathname.match(/^\/in\/([0-9a-f]{32})$/)?.[1];
    if (name) return method === 'POST' ? add(req, env, name) : tell('Link này dành cho Phím tắt.', 405);
    if (pathname !== '/box' && pathname !== '/box/done') return json({ error: 'not found' }, 404);
    const box = await boxOf(req);
    if (!box) return json({ error: 'no key' }, 401);
    if (pathname === '/box/done' && method === 'POST') {
      const body = await bodyOf(req);
      if (body === null) return json({ error: 'too long' }, 413);
      let ids;
      try { ids = JSON.parse(body)?.ids; } catch { /* refused below */ }
      if (!Array.isArray(ids) || !ids.every(Number.isSafeInteger)) return json({ error: 'bad ids' }, 400);
      if (ids.length) await env.DB.prepare('DELETE FROM items WHERE box = ? AND id IN (SELECT value FROM json_each(?))').bind(box, JSON.stringify(ids)).run();
      return json({ ok: true });
    }
    if (pathname === '/box' && method === 'PUT') {
      if (!(await env.NEW_BOX.limit({ key: req.headers.get('cf-connecting-ip') ?? '' })).success) return json({ error: 'too many' }, 429);
      await env.DB.prepare('INSERT OR IGNORE INTO boxes (box, made) VALUES (?, ?)').bind(box, Date.now()).run();
      return json({ box });
    }
    if (pathname === '/box' && method === 'GET') return json({ items: (await env.DB.prepare('SELECT id, amount, place, at FROM items WHERE box = ? ORDER BY id').bind(box).all()).results });
    if (pathname === '/box' && method === 'DELETE') { await env.DB.batch(['items', 'boxes'].map(t => env.DB.prepare(`DELETE FROM ${t} WHERE box = ?`).bind(box))); return json({ ok: true }); }
    return json({ error: 'not found' }, 404);
  },
};
