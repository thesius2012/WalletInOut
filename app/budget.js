// Rules of the funds. A category is a fund: it has a limit for each period, and expenses take from it. No screen and no storage in here.
// plans: { '2026-12': { income, save, limits: { category: dong } } }, each holds until the next one. moves: what was shifted between funds in one period.
import { groupDigits, shiftDay, shiftMonth } from './core.js';

/* ---- money ---- */
export const pressDigit = (entry, key) => { if (key === 'back') return entry.slice(0, -1); const next = (entry + key).replace(/^0+/, ''); return next.length > 9 ? entry : next; };
export const money = n => (n < 0 ? '−' : '') + groupDigits(Math.abs(Math.round(n))) + ' đ';
const comma = n => String(n).replace('.', ',');
export function brief(n) {
  const a = Math.abs(n), sign = n < 0 ? '−' : '';
  return !a ? '0' : a >= 999500 ? `${sign}${comma(Math.round(a / 1e4) / 100)} tr` : `${sign}${a < 10000 ? comma(Math.round(a / 100) / 10) : Math.round(a / 1000)}k`;
}

/* ---- periods: named after the month they start in ---- */
const lastDay = month => { const [y, m] = month.split('-').map(Number); return new Date(y, m, 0).getDate(); };
export const dayIn = (month, n) => `${month}-${String(Math.min(n, lastDay(month))).padStart(2, '0')}`;
export const daysBetween = (a, z) => { const at = k => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((at(z) - at(a)) / 86400000); };
export const periodOf = (day, start) => { const month = day.slice(0, 7); return day >= dayIn(month, start) ? month : shiftMonth(month, -1); };
export function rangeOf(p, start) { const from = dayIn(p, start), to = shiftDay(dayIn(shiftMonth(p, 1), start), -1); return { from, to, days: daysBetween(from, to) + 1 }; }

/* ---- limits ---- */
const own = (o, k) => o && Object.hasOwn(o, k) ? o[k] : undefined;
export function planOf(state, p) {
  const key = Object.keys(state.plans).filter(k => k <= p).sort().at(-1);
  return key ? state.plans[key] : { income: state.budget, save: 0, limits: {} };
}
export function limitOf(state, p, cat) {
  const c = state.categories.find(x => x.id === cat);
  return !c || c.hidden ? 0 : Math.max(0, (own(planOf(state, p).limits, cat) ?? 0) + (own(own(state.moves, p), cat) ?? 0));
}
const add = list => list.reduce((n, e) => n + e.amount, 0);
const inside = (state, { from, to }) => state.expenses.filter(e => e.date >= from && e.date <= to);
// A fund that gave all its money to others has a limit of 0, which is not the same as none.
const isSet = (state, p, cat, limit) => limit > 0 || (own(planOf(state, p).limits, cat) > 0 && state.categories.some(c => c.id === cat && !c.hidden));
const judge = (set, limit, spent, alert) => !set ? 'none' : spent > limit ? 'over' : spent && spent >= limit * alert / 100 ? 'near' : 'ok';
export function fundsOf(state, p, range = rangeOf(p, state.startDay)) {
  const list = inside(state, range), known = new Set(state.categories.map(c => c.id)), stray = [...new Set(list.map(e => e.cat))].filter(id => !known.has(id)).map(id => ({ id, name: 'Không rõ', hidden: true }));
  return [...state.categories, ...stray].map(c => {
    const limit = limitOf(state, p, c.id), set = isSet(state, p, c.id, limit), spent = add(list.filter(e => e.cat === c.id)), alert = c.alert ?? 80;
    return { id: c.id, name: c.name, hidden: !!c.hidden, alert, rule: c.rule ?? 'remind', set, limit, spent, left: limit - spent, state: judge(set, limit, spent, alert) };
  }).filter(f => !f.hidden || f.spent);
}
// The fund of an expense as it will be once that expense is written. An expense that is being edited does not count twice.
export function after(state, { id, cat, amount, date }) {
  const p = periodOf(date, state.startDay), limit = limitOf(state, p, cat), set = isSet(state, p, cat, limit), alert = state.categories.find(c => c.id === cat)?.alert ?? 80;
  const spent = amount + add(inside(state, rangeOf(p, state.startDay)).filter(e => e.cat === cat && e.id !== id));
  return { set, limit, spent, left: limit - spent, state: judge(set, limit, spent, alert) };
}
export function overview(state, today) {
  const p = periodOf(today, state.startDay), range = rangeOf(p, state.startDay), funds = fundsOf(state, p), { income, save } = planOf(state, p), limited = funds.filter(f => f.set), spent = add(inside(state, range));
  const left = income ? income - save - spent : limited.length ? limited.reduce((n, f) => n + f.left, 0) : null, daysLeft = daysBetween(today, range.to) + 1;
  return { p, ...range, funds, spent, left, daysLeft, perDay: left > 0 ? Math.floor(left / daysLeft / 1000) * 1000 : 0, over: limited.filter(f => f.state === 'over'), planned: limited.length > 0 };
}
export const sources = (state, p, cat) => fundsOf(state, p).filter(f => f.id !== cat && f.limit && f.left > 0).sort((a, z) => z.left - a.left);

/* ---- changes ---- */
const without = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
export function setLimits(state, p, limits) {
  const base = planOf(state, p);
  return { ...state, plans: { ...state.plans, [p]: { ...base, limits: { ...base.limits, ...limits } } }, moves: { ...state.moves, [p]: without(state.moves[p] ?? {}, Object.keys(limits)) } };
}
export const setPlan = (state, p, { income, save, limits }) => ({ ...state, plans: { ...state.plans, [p]: { income, save, limits } }, moves: without(state.moves, [p]) });
export function cover(state, p, from, to, amount) {
  const now = state.moves[p] ?? {};
  return { ...state, moves: { ...state.moves, [p]: { ...now, [from]: (own(now, from) ?? 0) - amount, [to]: (own(now, to) ?? 0) + amount } } };
}
export function setStart(state, startDay, today) {
  const old = periodOf(today, state.startDay), next = periodOf(today, startDay), { [old]: moved, ...moves } = state.moves;
  if (old === next || !Object.keys(state.plans).length) return { ...state, startDay };
  // A plan that was already made for the coming period stays the plan of the coming period.
  const coming = next > old && state.plans[next], after = shiftMonth(next, 1);
  return { ...state, startDay, plans: { ...(coming ? { [after]: coming } : {}), ...state.plans, [next]: planOf(state, old) }, moves: moved ? { ...moves, [next]: moved } : moves };
}

/* ---- report, calendar, reminders ---- */
export function weeksOf(state, p, today, cat) {
  const { from, to } = rangeOf(p, state.startDay), end = today < to ? today : to, list = inside(state, { from, to: end }).filter(e => !cat || e.cat === cat), weeks = [];
  for (let a = from; a <= end; a = shiftDay(a, 7)) { const z = shiftDay(a, 6) < end ? shiftDay(a, 6) : end; weeks.push({ from: a, to: z, total: add(list.filter(e => e.date >= a && e.date <= z)) }); }
  return weeks;
}
export function report(state, p, today) {
  const { from, to } = rangeOf(p, state.startDay), running = today >= from && today <= to, last = rangeOf(shiftMonth(p, -1), state.startDay), same = shiftDay(last.from, daysBetween(from, today));
  return {
    from, to: running ? today : to, running, total: add(inside(state, { from, to })), weeks: weeksOf(state, p, today), funds: fundsOf(state, p).filter(f => f.set || f.spent).sort((a, z) => z.spent - a.spent),
    before: add(inside(state, { from: last.from, to: running && same < last.to ? same : last.to })),
  };
}
export const spentOn = (state, day) => add(state.expenses.filter(e => e.date === day));
export const monthTotal = (state, month) => add(state.expenses.filter(e => e.date.startsWith(month)));
export function marksOf(state, today) {
  const month = today.slice(0, 7), days = n => { const day = dayIn(month, n); return daysBetween(today, day >= today ? day : dayIn(shiftMonth(month, 1), n)); };
  return [{ day: state.startDay, name: 'Bắt đầu kỳ mới', first: true }, ...Object.entries(state.marks).map(([day, name]) => ({ day: Number(day), name }))].map(m => ({ ...m, days: days(m.day) })).sort((a, z) => a.day - z.day || (z.first ? 1 : 0) - (a.first ? 1 : 0));
}
export const monthDays = month => Array.from({ length: lastDay(month) }, (_, i) => dayIn(month, i + 1));
