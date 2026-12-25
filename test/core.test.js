import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../app/core.js';

const type = (keys, start = '') => [...keys].reduce(c.pressKey, start);
const exp = (id, amount, date, cat = 'an', note = '', at = 0) => ({ id, amount, date, cat, note, at });
const state = (expenses, extra = {}) => ({ ...c.emptyState(), expenses, ...extra });

test('typed digits count thousands of dong', () => {
  assert.equal(c.entryToAmount(type('45')), 45000);
  assert.equal(c.entryToAmount(type('3500')), 3500000);
  assert.equal(c.entryToAmount(''), 0);
});
test('a comma gives amounts below one thousand', () => {
  assert.equal(c.entryToAmount(type('45,5')), 45500);
  assert.equal(c.entryToAmount(type('0,25')), 250);
  assert.equal(c.entryToAmount(type(',5')), 500);
});
test('the entry refuses keys that make no number', () => {
  assert.equal(type('1,2,3'), '1,23');
  assert.equal(type('007'), '7');
  assert.equal(type('1,2345'), '1,234');
  assert.equal(type('1234567'), '123456');
});
test('backspace removes the last key', () => {
  assert.equal(c.pressKey('45', 'back'), '4');
  assert.equal(c.pressKey('', 'back'), '');
});
test('an amount turns back into the same entry', () => {
  for (const n of [45000, 45500, 250, 3500000, 1001]) assert.equal(c.entryToAmount(c.amountToEntry(n)), n);
  assert.equal(c.amountToEntry(45000), '45');
  assert.equal(c.amountToEntry(45500), '45,5');
});
test('money is written the Vietnamese way', () => {
  assert.equal(c.formatVnd(45000), '45.000đ');
  assert.equal(c.formatVnd(1234567), '1.234.567đ');
  assert.equal(c.formatVnd(0), '0đ');
  assert.equal(c.formatVnd(-20000), '-20.000đ');
});
test('short money for tight places', () => {
  assert.equal(c.formatShort(45000), '45k');
  assert.equal(c.formatShort(1250000), '1,3tr');
  assert.equal(c.formatShort(999600), '1tr');
  assert.equal(c.formatShort(2000000), '2tr');
  assert.equal(c.formatShort(500), '0,5k');
});
test('the note is the largest one not above the amount', () => {
  assert.deepEqual([0, 5000, 10000, 45000, 50000, 199000, 200000, 9e6].map(c.noteFor), [0, 10, 10, 20, 50, 100, 200, 500]);
});
test('a day key uses the local day, also just after midnight', () => {
  assert.equal(c.dayKey(new Date(2026, 0, 5, 0, 10)), '2026-01-05');
  assert.equal(c.dayKey(new Date(2026, 11, 31, 23, 59)), '2026-12-31');
});
test('months step over the year end', () => {
  assert.equal(c.shiftMonth('2026-01', -1), '2025-12');
  assert.equal(c.shiftMonth('2026-12', 1), '2027-01');
  assert.equal(c.daysInMonth('2028-02'), 29);
});
test('days before today are found across a month end', () => {
  assert.equal(c.shiftDay('2026-03-01', -1), '2026-02-28');
});
test('days have names people use', () => {
  assert.equal(c.dayLabel('2026-12-25', '2026-12-25'), 'Hôm nay');
  assert.equal(c.dayLabel('2026-12-24', '2026-12-25'), 'Hôm qua');
  assert.equal(c.dayLabel('2026-12-20', '2026-12-25'), 'Chủ nhật, 20/12');
  assert.equal(c.dayLabel('2025-12-20', '2026-12-25'), 'Thứ bảy, 20/12/2025');
});
test('a month is summed by day and by category, largest first', () => {
  const s = c.summarize(state([exp('a', 10000, '2026-12-01'), exp('b', 50000, '2026-12-02', 'di'), exp('c', 20000, '2026-12-01'), exp('d', 7000, '2026-11-30')]), '2026-12', '2026-12-25');
  assert.equal(s.total, 80000);
  assert.equal(s.byDay.length, 31);
  assert.deepEqual(s.byDay.slice(0, 3), [30000, 50000, 0]);
  assert.deepEqual(s.byCategory.map(x => [x.id, x.total]), [['di', 50000], ['an', 30000]]);
  assert.equal(s.byCategory[0].share, 0.625);
});
test('the running month is compared with the same days of the month before', () => {
  const list = [exp('a', 10000, '2026-12-01'), exp('b', 5000, '2026-11-10'), exp('c', 90000, '2026-11-28')];
  assert.equal(c.summarize(state(list), '2026-12', '2026-12-10').before, 5000);
  assert.equal(c.summarize(state(list), '2026-12', '2027-01-03').before, 95000);
});
test('a longer month counts the whole shorter month before it', () => {
  assert.equal(c.summarize(state([exp('a', 5000, '2026-02-28')]), '2026-03', '2026-03-31').before, 5000);
});
test('the budget says what is left and how much a day, today included', () => {
  const s = c.summarize(state([exp('a', 1000000, '2026-12-01')], { budget: 1700000 }), '2026-12', '2026-12-25');
  assert.equal(s.left, 700000);
  assert.equal(s.daysLeft, 7);
  assert.equal(s.perDay, 100000);
});
test('no daily amount once the budget is spent, or in a past month', () => {
  const st = state([exp('a', 2000000, '2026-12-01')], { budget: 1700000 });
  assert.equal(c.summarize(st, '2026-12', '2026-12-25').left, -300000);
  assert.equal(c.summarize(st, '2026-12', '2026-12-25').perDay, 0);
  assert.equal(c.summarize(st, '2026-12', '2027-01-25').perDay, 0);
  assert.equal(c.summarize(state([]), '2026-12', '2026-12-25').left, null);
});
test('history groups by day, newest first, with a sum', () => {
  const g = c.history(state([exp('a', 1, '2026-12-01', 'an', '', 1), exp('b', 2, '2026-12-02', 'an', '', 2), exp('c', 4, '2026-12-01', 'an', '', 3)]));
  assert.deepEqual(g.map(d => [d.date, d.total, d.items.map(i => i.id)]), [['2026-12-02', 2, ['b']], ['2026-12-01', 5, ['c', 'a']]]);
});
test('history is searched without accents, in notes and category names', () => {
  const st = state([exp('a', 1, '2026-12-01', 'khac', 'Phở bò'), exp('b', 2, '2026-12-01', 'di', 'xăng'), exp('c', 3, '2026-12-01', 'khac', 'Đồ chơi')]);
  const ids = opt => c.history(st, opt).flatMap(d => d.items.map(i => i.id));
  assert.deepEqual(ids({ text: 'pho' }), ['a']);
  assert.deepEqual(ids({ text: 'do choi' }), ['c']);
  assert.deepEqual(ids({ text: 'đi lại' }), ['b']);
  assert.deepEqual(ids({ cat: 'di' }), ['b']);
});
test('CSV opens in Excel with accents and quoting, oldest first', () => {
  const csv = c.toCsv(state([exp('b', 2000, '2026-12-02', 'an', 'bún, "chả"'), exp('a', 1000, '2026-12-01', 'di')]));
  assert.equal(csv, '\ufeffNgày,Danh mục,Số tiền,Ghi chú\r\n2026-12-01,Đi lại,1000,\r\n2026-12-02,Ăn uống,2000,"bún, ""chả"""\r\n');
});
test('CSV never carries a formula', () => {
  assert.match(c.toCsv(state([exp('a', 1, '2026-12-01', 'an', '=1+1')])), /,'=1\+1\r\n$/);
});
test('a backup reads back as it was', () => {
  const st = state([exp('a', 1000, '2026-12-01', 'an', 'phở', 5)], { budget: 9000 });
  const back = c.readBackup(c.makeBackup(st));
  assert.deepEqual(back.expenses, st.expenses);
  assert.deepEqual(back.categories, st.categories);
  assert.equal(back.budget, 9000);
});
test('a file that is no backup is refused', () => {
  for (const bad of ['', 'xin chào', '{}', '[]', 'null', '{"app":"chi-tieu","expenses":[{"id":"a"}]}', '{"app":"chi-tieu","expenses":[]}'])
    assert.throws(() => c.readBackup(bad), /không phải/i, bad);
});
test('a backup with impossible values is refused', () => {
  const file = over => JSON.stringify({ app: 'chi-tieu', ...state([{ ...exp('a', 1000, '2026-12-01'), ...over }]) });
  assert.doesNotThrow(() => c.readBackup(file({})));
  for (const over of [{ amount: -5 }, { amount: 0 }, { amount: 1.5 }, { amount: '1' }, { date: '2026-02-31' }, { date: '2027-02-29' }, { date: 'x' }, { note: 5 }, { id: '' }])
    assert.throws(() => c.readBackup(file(over)), /không phải/i, JSON.stringify(over));
});
test('restoring adds what is missing and keeps what is there', () => {
  const now = state([exp('a', 1, '2026-12-01', 'an', 'mới'), exp('c', 3, '2026-12-03')], { budget: 5 });
  const old = state([exp('a', 1, '2026-12-01', 'an', 'cũ'), exp('b', 2, '2026-12-02', 'x1')], { budget: 9, categories: [...c.emptyState().categories, { id: 'x1', name: 'Cà phê', icon: '☕' }] });
  const { state: merged, added } = c.mergeBackup(now, old);
  assert.equal(added, 1);
  assert.deepEqual(merged.expenses.map(e => [e.id, e.note]), [['a', 'mới'], ['c', ''], ['b', '']]);
  assert.equal(merged.budget, 5);
  assert.equal(c.categoryOf(merged, 'x1').name, 'Cà phê');
});
test('restoring on a new phone also takes the budget and the category names', () => {
  const old = state([exp('a', 1, '2026-12-01')], { budget: 9, categories: [{ id: 'an', name: 'Ăn ngoài', icon: '🍜' }] });
  const { state: merged } = c.mergeBackup(c.emptyState(), old);
  assert.equal(merged.budget, 9);
  assert.equal(c.categoryOf(merged, 'an').name, 'Ăn ngoài');
});
test('an unknown category still shows', () => {
  assert.equal(c.categoryOf(c.emptyState(), 'gone').name, 'Không rõ');
});
test('a backup reminder comes at ten expenses, then every 30 days', () => {
  const day = 86400000, now = 100 * day, ten = Array.from({ length: 10 }, (_, i) => exp('e' + i, 1, '2026-12-01', 'an', '', 99 * day));
  assert.equal(c.needsBackup(state(ten.slice(1)), now), false);
  assert.equal(c.needsBackup(state(ten), now), true);
  assert.equal(c.needsBackup(state(ten, { backupAt: 80 * day }), now), false);
  assert.equal(c.needsBackup(state(ten, { backupAt: 60 * day }), now), true);
  assert.equal(c.needsBackup(state(ten, { snoozeUntil: now + 1 }), now), false);
});
test('a person paid before brings back the newest category and note', () => {
  const paid = (id, cat, note, at, more = {}) => ({ ...exp(id, 1, '2026-12-01', cat, note, at), payee: 'vcb:1', ...more });
  const st = state([paid('b', 'an', 'phở', 2), paid('a', 'di', 'cũ', 1), paid('c', 'khac', '', 3, { ask: true }), exp('d', 1, '2026-12-01', 'mua', '', 9)]);
  assert.deepEqual(c.recall(st, 'vcb:1'), { cat: 'an', note: 'phở' });
  assert.equal(c.recall(st, 'mb:1'), null);
});
test('a hidden category is not brought back', () => {
  const st = state([{ ...exp('a', 1, '2026-12-01', 'an', 'phở'), payee: 'vcb:1' }]);
  st.categories[0].hidden = true;
  assert.deepEqual(c.recall(st, 'vcb:1'), { cat: '', note: 'phở' });
});
test('until a category is chosen an expense counts as other', () => {
  assert.equal(c.spareCategory(c.emptyState()), 'khac');
  assert.equal(c.spareCategory({ categories: [{ id: 'x', name: 'X', icon: '', hidden: true }, { id: 'y', name: 'Y', icon: '' }] }), 'y');
});
test('a backup keeps who was paid', () => {
  assert.equal(c.readBackup(c.makeBackup(state([{ ...exp('a', 1, '2026-12-01'), payee: 'vcb:1' }]))).expenses[0].payee, 'vcb:1');
  assert.ok(!('payee' in c.readBackup(c.makeBackup(state([exp('a', 1, '2026-12-01')]))).expenses[0]));
});
test('payments from the inbox become expenses, on the day they were made', () => {
  const at = new Date(2026, 11, 24, 23, 50).getTime(), { state: s, added } = c.takeItems(c.emptyState(), [{ id: 7, amount: 45000, place: 'Phở Hòa', at }]);
  assert.equal(added, 1);
  assert.deepEqual(s.expenses, [{ id: 'in-7', amount: 45000, date: '2026-12-24', at, note: 'Phở Hòa', cat: 'khac', payee: 'momo:pho hoa', from: 'momo', ask: true }]);
});
test('a known shop needs no question', () => {
  const st = state([{ ...exp('a', 1, '2026-12-01', 'an', 'phở sáng'), payee: 'momo:pho hoa' }]);
  const e = c.takeItems(st, [{ id: 8, amount: 5, place: 'PHỞ HÒA', at: 1 }]).state.expenses[1];
  assert.deepEqual([e.cat, e.note, 'ask' in e], ['an', 'phở sáng', false]);
});
test('a payment without a shop name is asked about every time', () => {
  const one = c.takeItems(c.emptyState(), [{ id: 1, amount: 5, place: '', at: 1 }]).state;
  assert.ok(!('payee' in one.expenses[0]) && one.expenses[0].ask);
});
test('the same payment never comes in twice, also after it was thrown out', () => {
  const item = { id: 7, amount: 5, place: '', at: 1 }, one = c.takeItems(c.emptyState(), [item]).state;
  assert.equal(c.takeItems(one, [item]).added, 0);
  assert.equal(c.takeItems({ ...one, expenses: [] }, [item]).added, 0);
});
test('the inbox key never enters a backup', () => {
  assert.doesNotMatch(c.makeBackup({ ...c.emptyState(), inboxKey: 'secret' }), /secret|inboxKey/);
});
test('a sum that a backup would refuse never gets into the book', () => {
  const s = c.takeItems(c.emptyState(), [{ id: 1, amount: 1e21, place: 'A', at: 1 }, { id: 2, amount: 1.5, place: 'A', at: 1 }, { id: 3, amount: 5000, place: 'A', at: 1 }, { id: 4, amount: 0, place: 'A', at: 1 }]);
  assert.equal(s.added, 1); assert.equal(c.readBackup(c.makeBackup(s.state)).expenses.length, 1);
});
test('a backup that hides every category leaves them all visible', () => {
  const empty = c.emptyState(), file = { ...empty, categories: empty.categories.map(x => ({ ...x, hidden: true })) };
  assert.ok(c.mergeBackup(empty, file).state.categories.every(x => !x.hidden));
});
test('the day is that of the phone, not of London', () => {
  const zone = process.env.TZ, at = Date.UTC(2026, 11, 31, 17, 30);
  try {
    process.env.TZ = 'Asia/Ho_Chi_Minh';                 // half past midnight on New Year's Day there
    assert.equal(c.dayKey(new Date(at)), '2027-01-01');
    assert.equal(c.takeItems(c.emptyState(), [{ id: 1, amount: 5, place: '', at }]).state.expenses[0].date, '2027-01-01');
  } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
});
test('leap days are counted, and only in leap years', () => {
  assert.deepEqual(['2027-02', '2028-02', '2100-02', '2000-02'].map(c.daysInMonth), [28, 29, 28, 29]);
  assert.equal(c.shiftDay('2028-02-28', 1), '2028-02-29');
  assert.equal(c.shiftDay('2028-03-01', -1), '2028-02-29');
  assert.equal(c.dayLabel('2026-12-31', '2027-01-01'), 'Hôm qua');
});
test('the largest and the smallest sum pass through the keypad unchanged', () => {
  for (const n of [1, 999999999]) assert.equal(c.entryToAmount(type(c.amountToEntry(n))), n);
});
test('short money keeps one decimal below ten thousand', () => {
  assert.deepEqual([1500, 9900, 10000].map(c.formatShort), ['1,5k', '9,9k', '10k']);
});
test('the daily amount never adds up to more than what is left', () => {
  const s = c.summarize(state([exp('a', 1000000, '2026-12-01')], { budget: 1500000 }), '2026-12', '2026-12-25');
  assert.ok(s.perDay > 0 && s.perDay * s.daysLeft <= s.left);
});
test('a budget spent to the last dong leaves nothing, not no budget', () => {
  const s = c.summarize(state([exp('a', 500000, '2026-12-01')], { budget: 500000 }), '2026-12', '2026-12-25');
  assert.deepEqual([s.left, s.perDay], [0, 0]);
});
test('spaces that the phone keyboard adds do not spoil a search', () => {
  assert.equal(c.history(state([exp('a', 1, '2026-12-01', 'khac', 'Phở')]), { text: ' phở ' }).length, 1);
});
test('accents stored as separate marks are the same words', () => {
  const st = state([{ ...exp('a', 1, '2026-12-01', 'an', 'Phở bò'.normalize('NFD')), payee: 'momo:pho hoa' }]);
  assert.equal(c.history(st, { text: 'phở bò'.normalize('NFC') }).length, 1);
  assert.equal(c.takeItems(st, [{ id: 1, amount: 5, place: 'Phở Hòa'.normalize('NFD'), at: 1 }]).state.expenses[1].cat, 'an');
});
test('CSV lists one day in the order things were written down', () => {
  const csv = c.toCsv(state([exp('a', 2, '2026-12-01', 'an', 'sau', 9), exp('b', 1, '2026-12-01', 'an', 'trước', 5)]));
  assert.match(csv, /trước\r\n.*sau\r\n$/);
});
test('CSV carries no formula of any kind, also not from a category name', () => {
  for (const start of ['=', '+', '-', '@', '\t']) {
    const csv = c.toCsv(state([exp('a', 1, '2026-12-01', 'x', start + '1')], { categories: [{ id: 'x', name: start + '2', icon: '' }] }));
    assert.equal(csv.split('\r\n')[1], `2026-12-01,'${start}2,1,'${start}1`);
  }
});
test('a note of several lines stays in one CSV cell', () => {
  assert.match(c.toCsv(state([exp('a', 1, '2026-12-01', 'an', 'một\nhai')])), /,"một\nhai"\r\n$/);
});
test('a past month does not count what was spent after it', () => {
  const s = c.summarize(state([exp('a', 5, '2026-11-30'), exp('b', 7, '2026-12-01'), exp('c', 9, '2027-11-02')]), '2026-11', '2027-11-05');
  assert.deepEqual([s.total, s.count, s.byDay.at(-1)], [5, 1, 5]);
});
test('a hidden category is still hidden after restoring', () => {
  const st = c.emptyState(); st.categories[1].hidden = true;
  assert.deepEqual(c.readBackup(c.makeBackup(st)).categories, st.categories);
});
test('damaged details in a backup do not get into the book', () => {
  const file = over => JSON.stringify({ app: 'chi-tieu', ...state([exp('a', 1000, '2026-12-01')]), ...over });
  for (const budget of [-5, 'x', null, 1.5]) assert.equal(c.readBackup(file({ budget })).budget, 0, String(budget));
  assert.equal(c.readBackup(file({ expenses: [{ ...exp('a', 1, '2026-12-01'), at: 'x' }] })).expenses[0].at, 0);
  for (const bad of [null, { id: 'x' }, { id: 'x', name: '', icon: '' }, { id: '', name: 'X', icon: '' }, { id: 'x', name: 'X' }]) assert.throws(() => c.readBackup(file({ categories: [bad] })), /không phải/i, JSON.stringify(bad));
});
test('restoring never takes away a category of this phone', () => {
  const own = { id: 'x1', name: 'Cà phê', icon: '☕' }, one = { categories: [{ id: 'an', name: 'Ăn ngoài', icon: '🍜' }], expenses: [], budget: 0 };
  assert.ok(c.mergeBackup(state([exp('a', 1, '2026-12-01')], { categories: [...c.emptyState().categories, own] }), one).state.categories.some(x => x.id === 'x1'));
  assert.equal(c.mergeBackup(c.emptyState(), one).state.categories.length, 7);
});
test('restoring brings the budget back where none is set', () => {
  assert.equal(c.mergeBackup(state([exp('a', 1, '2026-12-01')]), state([], { budget: 9 })).state.budget, 9);
});
test('the reminder waits for 30 full days', () => {
  const day = 86400000, st = state(Array.from({ length: 10 }, (_, i) => exp('e' + i, 1, '2026-12-01')), { backupAt: 50 * day });
  assert.equal(c.needsBackup(st, 80 * day), false);
  assert.equal(c.needsBackup(st, 80 * day + 1), true);
});
test('a shop whose category is now hidden is asked about again', () => {
  const st = state([{ ...exp('a', 1, '2026-12-01', 'an', 'phở'), payee: 'momo:pho hoa' }]);
  st.categories[0].hidden = true;
  const e = c.takeItems(st, [{ id: 8, amount: 5, place: 'Phở Hòa', at: 1 }]).state.expenses[1];
  assert.deepEqual([e.cat, e.ask], ['khac', true]);
});
test('after hundreds of payments a full box that comes again is still known', () => {
  const box = from => Array.from({ length: 200 }, (_, i) => ({ id: from + i, amount: 5, place: '', at: 1 }));
  const book = [1, 201, 401].reduce((s, from) => c.takeItems(s, box(from)).state, c.emptyState());
  assert.equal(c.takeItems(book, box(401)).added, 0);
  assert.equal(c.takeItems(c.takeItems(book, box(601)).state, box(401)).added, 0);
});
test('a shop nobody has given a category yet is still asked about after restoring a backup', () => {
  const waiting = c.takeItems(c.emptyState(), [{ id: 1, amount: 5, place: 'Phở Hòa', at: 1 }]).state, restored = c.mergeBackup(c.emptyState(), c.readBackup(c.makeBackup(waiting))).state;
  assert.equal(c.takeItems(restored, [{ id: 2, amount: 5, place: 'Phở Hòa', at: 2 }]).state.expenses[1].ask, true);
});
test('one date typed with a short year does not make the whole backup unreadable', () => {
  assert.equal(c.readBackup(c.makeBackup(state([exp('a', 1, '2026-12-01'), exp('b', 1, '0026-12-01')]))).expenses.length, 2);
});
