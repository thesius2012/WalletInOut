// The shared fund: every phone sends its changes here and gets those of the others. The pages of the app are served from the same address.
// Whoever has the key of a fund can read and change it. Only a hash of the key is kept.
const LONGEST = 64000, PARCEL = 50, MOST = 10000;      // a phone keeps the whole fund, and has room for about this much
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

async function fundOf(req) {
  const key = req.headers.get('authorization')?.match(/^Bearer ([0-9a-f]{32})$/)?.[1];
  if (!key) return null;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('quy:' + key));
  return [...new Uint8Array(hash)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}
// The body as text, or null when it is too long. Reads no further than that.
async function bodyOf(req) {
  if (Number(req.headers.get('content-length')) > LONGEST) return null;
  const parts = []; let size = 0;
  for await (const part of req.body ?? []) { size += part.length; if (size > LONGEST) return null; parts.push(part); }
  return new TextDecoder().decode(await new Blob(parts).arrayBuffer());
}
// One home with IPv6 has endless addresses, so its network counts.
const sender = req => { const ip = req.headers.get('cf-connecting-ip') ?? ''; return ip.includes(':') ? ip.split('::')[0].split(':').slice(0, 4).join(':') : ip; };
const count = (v, most = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(v) && v >= 0 && v <= most;
const isDay = v => { const m = typeof v === 'string' && v.match(/^(2[01]\d\d)-(\d\d)-(\d\d)$/); return !!m && new Date(Date.UTC(m[1], m[2] - 1, m[3])).toISOString().startsWith(v); };
const isId = v => typeof v === 'string' && /^[0-9a-f]{16}$/.test(v);
function fits(e) {
  if (!e || typeof e !== 'object' || typeof e.note !== 'string' || e.note.length > 120 || !isDay(e.date) || !count(e.at) || !count(e.base) || !count(e.gone, 1)) return false;
  if (e.kind === 'chi' || e.kind === 'gop') return isId(e.id) && isId(e.who) && count(e.amount, 999999999) && e.amount > 0;
  if (e.amount !== 0 || e.who !== '' || !e.note.trim()) return false;
  return e.kind === 'nguoi' ? isId(e.id) : e.kind === 'ten' && e.id === 'ten' && !e.gone;
}
async function sync(req, env, fund) {
  const text = await bodyOf(req);
  if (text === null) return json({ error: 'too long' }, 413);
  let since, entries;
  try { ({ since, entries } = JSON.parse(text)); } catch { /* refused below */ }
  if (!count(since) || !Array.isArray(entries) || entries.length > PARCEL || !entries.every(fits) || new Set(entries.map(e => e.id)).size !== entries.length) return json({ error: 'bad entries' }, 400);
  if (!await env.DB.prepare('SELECT 1 FROM funds WHERE fund = ?').bind(fund).first()) return json({ error: 'no fund' }, 404);
  const sent = JSON.stringify(entries.map(({ id, kind, amount, who, note, date, at, gone, base }) => ({ id, kind, amount, who, note, date, at, gone, base })));
  // One transaction, so no phone can see a number whose entries are not there yet. A change made from an older state than the one held is not taken.
  if (entries.length) await env.DB.batch([
    env.DB.prepare('UPDATE funds SET rev = rev + 1 WHERE fund = ?').bind(fund),
    env.DB.prepare(`INSERT INTO entries (fund, id, kind, amount, who, note, date, at, gone, rev)
      SELECT ?1, value->>'id', value->>'kind', value->>'amount', value->>'who', value->>'note', value->>'date', value->>'at', value->>'gone', (SELECT rev FROM funds WHERE fund = ?1) FROM json_each(?2)
      WHERE (SELECT COUNT(*) FROM entries WHERE fund = ?1) < ?3 OR EXISTS (SELECT 1 FROM entries WHERE fund = ?1 AND id = value->>'id')
      ON CONFLICT (fund, id) DO UPDATE SET amount = excluded.amount, who = excluded.who, note = excluded.note, date = excluded.date, gone = excluded.gone, rev = excluded.rev
      WHERE kind = excluded.kind AND rev <= (SELECT value->>'base' FROM json_each(?2) WHERE value->>'id' = excluded.id)`).bind(fund, sent, MOST),
  ]);
  const { results } = await env.DB.prepare(`SELECT f.rev AS top, e.id, e.kind, e.amount, e.who, e.note, e.date, e.at, e.gone, e.rev FROM funds f
    LEFT JOIN entries e ON e.fund = f.fund AND (e.rev > ?2 OR e.id IN (SELECT value->>'id' FROM json_each(?3))) WHERE f.fund = ?1`).bind(fund, since, sent).all();
  return json({ rev: results[0].top, entries: results.filter(r => r.id).map(({ top, ...e }) => e) });
}
export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url), route = `${req.method} ${pathname}`;
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (route !== 'PUT /api/fund' && route !== 'POST /api/sync') return json({ error: 'not found' }, 404);
    const fund = await fundOf(req);
    if (!fund) return json({ error: 'no key' }, 401);
    const syncs = route === 'POST /api/sync';
    if (!(await (syncs ? env.SYNC : env.NEW_FUND).limit({ key: sender(req) })).success) return json({ error: 'too many' }, 429);
    if (syncs) return sync(req, env, fund);
    await env.DB.prepare('INSERT OR IGNORE INTO funds (fund, made) VALUES (?, ?)').bind(fund, Date.now()).run();
    return json({ ok: true });
  },
};
