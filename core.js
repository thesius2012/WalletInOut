// Rules of the expense book: money, days, sums, files. No screen and no storage in here.

export const CATEGORIES = [
  { id: 'an', name: 'Ăn uống', icon: '🍜' },
  { id: 'di', name: 'Đi lại', icon: '🛵' },
  { id: 'nha', name: 'Nhà cửa', icon: '🏠' },
  { id: 'mua', name: 'Mua sắm', icon: '🛍️' },
  { id: 'khoe', name: 'Sức khỏe', icon: '💊' },
  { id: 'choi', name: 'Giải trí', icon: '🎬' },
  { id: 'khac', name: 'Khác', icon: '📦' },
];
export const emptyState = () => ({ v: 1, expenses: [], categories: CATEGORIES.map(c => ({ ...c })), budget: 0, plans: {}, moves: {}, marks: {}, startDay: 1, backupAt: 0, snoozeUntil: 0, payApp: '', myApps: [], pending: '', autoScan: false, inboxKey: '', fundKey: '', seen: [] });

/* ---- money ---- */
// An entry is what the keypad typed, in thousands of dong: "45" is 45.000đ, "45,5" is 45.500đ.
export function pressKey(entry, key) {
  if (key === 'back') return entry.slice(0, -1);
  const [whole, part] = entry.split(',');
  if (key === ',') return part === undefined ? (whole || '0') + ',' : entry;
  if (part !== undefined) return part.length < 3 ? entry + key : entry;
  if (whole === '0') return key;
  return whole.length < 6 ? entry + key : entry;
}
export function entryToAmount(entry) {
  const [whole, part = ''] = entry.split(',');
  return Number(whole || 0) * 1000 + Number(part.padEnd(3, '0'));
}
export function amountToEntry(amount) {
  const part = String(amount % 1000).padStart(3, '0').replace(/0+$/, '');
  return Math.floor(amount / 1000) + (part ? ',' + part : '');
}
export const groupDigits = n => String(n).replace(/\B(?=(\d{3})+$)/g, '.');
export const formatVnd = n => (n < 0 ? '-' : '') + groupDigits(Math.abs(Math.round(n))) + 'đ';

/* ---- days: always local, as YYYY-MM-DD ---- */
const two = n => String(n).padStart(2, '0');
export const dayKey = d => `${String(d.getFullYear()).padStart(4, '0')}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const toDate = key => { const [y, m, d] = key.split('-').map(Number), day = new Date(2000, 0, 1); day.setFullYear(y, m - 1, d); return day; };
export const shiftDay = (key, by) => { const d = toDate(key); d.setDate(d.getDate() + by); return dayKey(d); };
export const shiftMonth = (month, by) => { const [y, m] = month.split('-').map(Number); return dayKey(new Date(y, m - 1 + by, 1)).slice(0, 7); };
const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
export function dayLabel(key, today) {
  if (key === today) return 'Hôm nay';
  if (key === shiftDay(today, -1)) return 'Hôm qua';
  const [y, m, d] = key.split('-');
  return `${WEEKDAYS[toDate(key).getDay()]}, ${Number(d)}/${Number(m)}` + (y === today.slice(0, 4) ? '' : '/' + y);
}
const isDay = key => typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && dayKey(toDate(key)) === key;

/* ---- views ---- */
export const categoryOf = (state, id) => state.categories.find(c => c.id === id) ?? { id, name: 'Không rõ', icon: '❔' };
// What was chosen the last time this person or shop was paid.
export function recall(state, payee) {
  const last = state.expenses.filter(e => e.payee === payee && !e.ask).sort((a, b) => b.at - a.at)[0];
  return last ? { cat: state.categories.some(k => k.id === last.cat && !k.hidden) ? last.cat : '', note: last.note } : null;
}
// Payments the shortcut sent. "seen" remembers the numbers, so one that was thrown out does not come back.
export function takeItems(state, items) {
  const fresh = items.filter(x => !state.seen.includes(x.id) && isMoney(x.amount) && x.amount > 0), expenses = fresh.map(({ id, amount, place, at }) => {
    const payee = place && 'momo:' + plain(place), known = payee ? recall(state, payee) : null;
    return { id: 'in-' + id, amount, date: dayKey(new Date(at)), at, note: known?.note || place, cat: known?.cat || spareCategory(state), ...(payee ? { payee } : {}), from: 'momo', ...(known?.cat ? {} : { ask: true }) };
  });
  return { added: fresh.length, state: { ...state, expenses: [...state.expenses, ...expenses], seen: [...state.seen, ...fresh.map(x => x.id)].slice(-400) } };
}
export const spareCategory = state => { const shown = state.categories.filter(k => !k.hidden); return (shown.find(k => k.id === 'khac') ?? shown[0]).id; };
const sum = list => list.reduce((n, e) => n + e.amount, 0);

const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
export function history(state, { text = '', cat = '' } = {}) {
  const want = plain(text), days = new Map();
  const items = state.expenses
    .filter(e => (!cat || e.cat === cat) && (!want || plain(e.note + ' ' + categoryOf(state, e.cat).name).includes(want)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
  for (const e of items) days.set(e.date, [...(days.get(e.date) ?? []), e]);
  return [...days].map(([date, list]) => ({ date, total: sum(list), items: list }));
}

/* ---- files ---- */
const cell = text => {
  const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
export function toCsv(state) {
  const rows = [...state.expenses].sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at)
    .map(e => [e.date, cell(categoryOf(state, e.cat).name), e.amount, cell(e.note)].join(','));
  return '\ufeff' + ['Ngày,Danh mục,Số tiền,Ghi chú', ...rows].join('\r\n') + '\r\n';
}

export const makeBackup = ({ expenses, categories, budget, plans, moves, marks, startDay }) => JSON.stringify({ app: 'chi-tieu', v: 1, budget, plans, moves, marks, startDay, categories, expenses });
const isText = (v, min = 0) => typeof v === 'string' && v.length >= min;
const isMoney = v => Number.isSafeInteger(v) && v >= 0;
const isExpense = e => e && isText(e.id, 1) && isMoney(e.amount) && e.amount > 0 && isDay(e.date) && isText(e.cat, 1) && isText(e.note);
const isCategory = c => c && isText(c.id, 1) && isText(c.name, 1) && isText(c.icon);
// Settings that make no sense are left out one by one, so they never cost the expenses.
const kept = (o, fits, make = v => v) => Object.fromEntries((o && typeof o === 'object' && !Array.isArray(o) ? Object.entries(o) : []).filter(([k, v]) => k !== '__proto__' && fits(v, k)).map(([k, v]) => [k, make(v)]));
const isPeriod = k => /^\d{4}-(0[1-9]|1[0-2])$/.test(k), isObject = v => !!v && typeof v === 'object';
const filled = o => Object.fromEntries(Object.entries(o).filter(([, v]) => Object.keys(v).length));
export function readBackup(text) {
  let file = null;
  try { file = JSON.parse(text); } catch { /* refused below */ }
  if (file?.app !== 'chi-tieu' || !Array.isArray(file.expenses) || !Array.isArray(file.categories) || !file.expenses.every(isExpense) || !file.categories.every(isCategory))
    throw new Error('Đây không phải file sao lưu của app này.');
  return {
    ...emptyState(),
    expenses: file.expenses.map(e => ({ id: e.id, amount: e.amount, date: e.date, cat: e.cat, note: e.note, at: Number(e.at) || 0, ...(isText(e.payee, 1) ? { payee: e.payee } : {}), ...(e.ask === true ? { ask: true } : {}) })),
    categories: file.categories.map(c => ({ id: c.id, name: c.name, icon: c.icon, ...(c.hidden ? { hidden: true } : {}), ...([70, 80, 90].includes(c.alert) ? { alert: c.alert } : {}), ...(['remind', 'ask'].includes(c.rule) ? { rule: c.rule } : {}) })),
    budget: isMoney(file.budget) ? file.budget : 0,
    plans: kept(file.plans, (v, k) => isPeriod(k) && isObject(v) && isMoney(v.income) && isMoney(v.save), v => ({ income: v.income, save: v.save, limits: kept(v.limits, isMoney) })),
    moves: filled(kept(file.moves, (v, k) => isPeriod(k) && isObject(v), v => kept(v, Number.isSafeInteger))),
    marks: kept(file.marks, (v, k) => /^([1-9]|[12]\d|3[01])$/.test(k) && isText(v) && v.trim(), v => v.slice(0, 40)),
    startDay: Number.isInteger(file.startDay) && file.startDay >= 1 && file.startDay <= 31 ? file.startDay : 1,
  };
}
const union = (first, second) => [...first, ...second.filter(x => !first.some(y => y.id === x.id))];
export function mergeBackup(now, file) {
  const expenses = union(now.expenses, file.expenses), fresh = !now.expenses.length;
  const categories = fresh ? union(file.categories, now.categories) : union(now.categories, file.categories);
  return {
    added: expenses.length - now.expenses.length,
    state: {
      ...now, expenses,
      categories: categories.every(k => k.hidden) ? categories.map(({ hidden, ...k }) => k) : categories,
      budget: (fresh && file.budget) || now.budget || file.budget,
      plans: { ...file.plans, ...now.plans }, moves: { ...file.moves, ...now.moves }, marks: { ...file.marks, ...now.marks }, startDay: fresh && now.startDay === 1 ? file.startDay : now.startDay,
    },
  };
}
export const needsBackup = (state, now) => state.expenses.length >= 10 && now - state.backupAt > 30 * 86400000 && now > state.snoozeUntil;
