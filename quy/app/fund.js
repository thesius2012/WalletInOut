// Rules of the shared fund: who gave, who spent, what still has to be sent. No screen, no storage and no network in here.
// entries: what the service holds. out: own changes it has not confirmed, each with the state it was made from (base).
export const emptyState = () => ({ me: '', rev: 0, entries: [], out: [] });
const PARCEL = 50;
const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
export const newId = () => hex(8);
export const newKey = () => hex(16);
export const keyFrom = text => text.trim().match(/(?:^|[?&]quy=)([0-9a-f]{32})(?!\w)/)?.[1] ?? '';

/* ---- changes, and the talk with the service ---- */
const pick = ({ id, kind, amount, who, note, date, at, gone }) => ({ id, kind, amount, who, note, date, at, gone });
const sign = e => JSON.stringify([e.amount, e.who, e.note, e.date, e.gone]);
// An entry that was read from the book carries the number it had then, so a correction that came in meanwhile is noticed. Without a number the newest state counts.
export function put(state, entry) {
  const old = state.out.find(e => e.id === entry.id), held = state.entries.find(e => e.id === entry.id);
  const next = { ...pick(entry), base: old?.base ?? entry.rev ?? held?.rev ?? 0, was: old ? [...old.was, sign(old)] : [] };
  return { ...state, out: old ? state.out.map(e => e === old ? next : e) : [...state.out, next] };
}
export const waiting = state => state.out.slice(0, PARCEL).map(({ was, ...e }) => e);
// lost: own changes that came after somebody else's. news: money that others wrote since the last time.
export function takeReply(state, sent, { rev, entries }) {
  const fresh = new Map(entries.map(e => [e.id, e])), asked = new Map(sent.map(e => [e.id, sign(e)])), mine = new Set(state.out.map(e => e.id)), lost = [], out = [];
  for (const e of state.out) {
    const now = fresh.get(e.id);
    if (!now || !asked.has(e.id)) out.push(e);
    else if (sign(now) === sign(e)) continue;
    else if (sign(now) === asked.get(e.id) || e.was.includes(sign(now))) out.push({ ...e, base: now.rev, was: [] });      // an earlier form of the same change had arrived
    else lost.push({ mine: e, now });
  }
  const news = state.rev ? entries.filter(e => isMoney(e) && !e.gone && !mine.has(e.id) && !asked.has(e.id)) : [];
  return { state: { ...state, rev, entries: [...state.entries.filter(e => !fresh.has(e.id)), ...entries], out }, lost, news };
}
export function readState(text) {
  let s; try { s = JSON.parse(text); } catch { return null; }
  const rows = list => Array.isArray(list) && list.every(e => e && typeof e.id === 'string' && typeof e.note === 'string' && typeof e.date === 'string' && Number.isSafeInteger(e.amount));
  return s && typeof s.me === 'string' && Number.isSafeInteger(s.rev) && rows(s.entries) && rows(s.out) && s.out.every(e => Array.isArray(e.was)) ? s : null;
}

/* ---- views ---- */
const isMoney = e => e.kind === 'chi' || e.kind === 'gop';
const rows = state => { const changed = new Set(state.out.map(e => e.id)); return [...state.entries.filter(e => !changed.has(e.id)), ...state.out]; };
const byTime = (a, b) => a.at - b.at || a.id.localeCompare(b.id);
export const entryOf = (state, id) => rows(state).find(e => e.id === id && !e.gone);
export const everybody = state => rows(state).filter(e => e.kind === 'nguoi').sort(byTime);
export const people = state => everybody(state).filter(e => !e.gone);
export const nameOf = (state, id) => everybody(state).find(p => p.id === id)?.note ?? 'Không rõ';
export const fundName = state => rows(state).find(e => e.kind === 'ten')?.note ?? 'Quỹ đi chợ';
const money = state => rows(state).filter(e => isMoney(e) && !e.gone);
const total = (list, kind) => list.reduce((n, e) => n + (e.kind === kind ? e.amount : 0), 0);
export const balance = state => { const list = money(state); return total(list, 'gop') - total(list, 'chi'); };
// The money of this month is what was left at its start plus what came in; part is how much of it is left, in percent.
export function purse(state, today) {
  const left = balance(state), of = left + total(money(state).filter(e => e.date.startsWith(today.slice(0, 7))), 'chi');
  return { left, of, part: of > 0 ? Math.max(0, Math.round(left / of * 100)) : 0 };
}
// The month before or after. Past this month it goes from one written month to the next, so an entry with a date far ahead can be found. Empty: no further.
export function monthBeside(state, month, by, now) {
  if (by < 0 ? month <= now : month < now) { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7); }
  const ahead = [now, ...money(state).map(e => e.date.slice(0, 7)).filter(m => m > now)].filter(m => by < 0 ? m < month : m > month).sort();
  return (by < 0 ? ahead.at(-1) : ahead[0]) ?? '';
}
export function monthView(state, month) {
  const list = money(state).filter(e => e.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date) || byTime(b, a)), days = new Map();
  for (const e of list) days.set(e.date, [...(days.get(e.date) ?? []), e]);
  return {
    given: total(list, 'gop'), spent: total(list, 'chi'), days: [...days].map(([date, items]) => ({ date, items })),
    people: everybody(state).map(p => { const own = list.filter(e => e.who === p.id); return { id: p.id, name: p.note, gone: p.gone, given: total(own, 'gop'), spent: total(own, 'chi'), trips: own.filter(e => e.kind === 'chi').length, any: own.length > 0 }; }).filter(p => !p.gone || p.any),
  };
}
const cell = text => { const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text; return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe; };
export function toCsv(state) {
  const lines = money(state).sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b)).map(e => [e.date, e.kind === 'gop' ? 'Góp quỹ' : 'Đi chợ', cell(nameOf(state, e.who)), e.kind === 'gop' ? e.amount : -e.amount, cell(e.note)].join(','));
  return '\ufeff' + ['Ngày,Loại,Người,Số tiền,Ghi chú', ...lines].join('\r\n') + '\r\n';
}
