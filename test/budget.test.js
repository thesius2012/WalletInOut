// Rules of the funds: periods, limits, moves between funds, what is left.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as b from '../app/budget.js';
import { dayLabel, emptyState, makeBackup, mergeBackup, readBackup, shiftDay, shiftMonth } from '../app/core.js';

const today = '2026-12-25';
let n = 0;
const exp = (cat, amount, date = today, more = {}) => ({ id: 'e' + ++n, amount, date, cat, note: '', at: n, ...more });
// The example of the design: 30 million in, 10 saved, 20 to spend.
const plan = { income: 30e6, save: 10e6, limits: { an: 8e6, nha: 5e6, di: 2e6, mua: 3e6, choi: 2e6 } };
const spent = [exp('an', 6350000, '2026-12-03'), exp('nha', 4200000, '2026-12-05'), exp('di', 1240000, '2026-12-10'), exp('mua', 3180000, '2026-12-20'), exp('choi', 1120000)];
const design = (more = {}) => ({ ...emptyState(), expenses: spent, plans: { '2026-12': plan }, ...more });

test('typed digits are dong, and 000 is one key', () => {
  const type = keys => keys.reduce(b.pressDigit, '');
  assert.equal(type(['6', '5', '000']), '65000'); assert.equal(type(['0', '000', '5']), '5'); assert.equal(type(['4', '5', 'back']), '4'); assert.equal(type(['back']), '');
  assert.equal(type([...'123456789', '1']), '123456789'); assert.equal(type([...'1234567', '000']), '1234567');
});
test('money reads as in the design', () => {
  assert.deepEqual([3910000, 0, -180000].map(b.money), ['3.910.000 đ', '0 đ', '−180.000 đ']);
  assert.deepEqual([1650000, 800000, -180000, 8e6, 3500000, 999600, 1234567, 500, 0].map(b.brief), ['1,65 tr', '800k', '−180k', '8 tr', '3,5 tr', '1 tr', '1,23 tr', '0,5k', '0']);
});
test('a period starts on the chosen day, also in short months and over the year end', () => {
  const of = (day, start) => { const p = b.periodOf(day, start), r = b.rangeOf(p, start); return [p, r.from, r.to, r.days]; };
  assert.deepEqual(of('2026-12-25', 1), ['2026-12', '2026-12-01', '2026-12-31', 31]);
  assert.deepEqual(of('2026-12-24', 25), ['2026-11', '2026-11-25', '2026-12-24', 30]); assert.deepEqual(of('2027-01-05', 25), ['2026-12', '2026-12-25', '2027-01-24', 31]);
  assert.deepEqual(of('2027-02-27', 31), ['2027-01', '2027-01-31', '2027-02-27', 28]); assert.deepEqual(of('2027-02-28', 31), ['2027-02', '2027-02-28', '2027-03-30', 31]);
});
test('every day belongs to exactly one period', () => {
  for (const start of [1, 2, 15, 28, 29, 30, 31]) for (let d = new Date(2027, 0, 1), last = ''; d.getFullYear() < 2029; d.setDate(d.getDate() + 1)) {
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, p = b.periodOf(day, start), r = b.rangeOf(p, start);
    assert.ok(r.from <= day && day <= r.to, `${day} from ${start}`); assert.ok(p >= last); last = p;
  }
});
test('the overview shows the figures of the design', () => {
  const o = b.overview(design(), today);
  assert.deepEqual([o.left, o.daysLeft, o.perDay, o.spent], [3910000, 7, 558000, 16090000]);
  assert.deepEqual(o.funds.filter(f => f.limit).map(f => [f.id, f.left, f.state]), [['an', 1650000, 'ok'], ['di', 760000, 'ok'], ['nha', 800000, 'near'], ['mua', -180000, 'over'], ['choi', 880000, 'ok']]);
  assert.deepEqual(o.over.map(f => f.id), ['mua']);
});
test('without an income only funds with a limit count, and without limits nothing is left or missing', () => {
  const some = design({ plans: { '2026-12': { income: 0, save: 0, limits: { an: 8e6, mua: 3e6 } } } }), o = b.overview(some, today);
  assert.equal(o.left, 1650000 - 180000); assert.equal(b.overview(design({ plans: {} }), today).left, null);
});
test('the monthly budget of the earlier version still counts', () => {
  assert.equal(b.overview(design({ plans: {}, budget: 20e6 }), today).left, 3910000);
});
test('limits hold for later periods until they change, and not for earlier ones', () => {
  const s = b.setLimits(design(), '2027-01', { an: 9e6 });
  assert.deepEqual(['2026-11', '2026-12', '2027-01', '2027-06'].map(p => b.limitOf(s, p, 'an')), [0, 8e6, 9e6, 9e6]); assert.equal(b.limitOf(s, '2027-06', 'nha'), 5e6);
});
test('covering a fund moves money for this period only', () => {
  const s = b.cover(design(), '2026-12', 'an', 'mua', 180000), o = b.overview(s, today), left = id => o.funds.find(f => f.id === id).left;
  assert.deepEqual([left('mua'), left('an'), o.left, o.over.length], [0, 1470000, 3910000, 0]); assert.equal(b.limitOf(s, '2027-01', 'an'), 8e6); assert.equal(b.limitOf(s, '2027-01', 'mua'), 3e6);
  assert.equal(b.limitOf(b.setLimits(s, '2026-12', { mua: 4e6 }), '2026-12', 'mua'), 4e6, 'a limit that was typed is the limit'); assert.equal(b.limitOf(b.setLimits(s, '2026-12', { mua: 4e6 }), '2026-12', 'an'), 7820000);
});
test('only funds with money left can cover, the fullest first', () => {
  assert.deepEqual(b.sources(design(), '2026-12', 'mua').map(f => f.id), ['an', 'choi', 'nha', 'di']);
});
test('a fund is near its limit from the chosen share on', () => {
  const at = (amount, alert) => b.fundsOf({ ...emptyState(), categories: [{ id: 'an', name: 'Ăn', icon: '', alert }], expenses: [exp('an', amount)], plans: { '2026-12': { income: 0, save: 0, limits: { an: 100000 } } } }, '2026-12')[0].state;
  assert.deepEqual([at(79999), at(80000), at(100000), at(100001), at(80000, 90), at(70000, 70)], ['ok', 'near', 'near', 'over', 'ok', 'near']);
});
test('a hidden category has no limit, but shows while money went out of it', () => {
  const s = design(); s.categories = s.categories.map(c => c.id === 'an' ? { ...c, hidden: true } : c);
  assert.equal(b.fundsOf(s, '2026-12').find(f => f.id === 'an').limit, 0); assert.equal(b.fundsOf(s, '2027-01').some(f => f.id === 'an'), false);
});
test('what a new expense does to its fund is known before it is written', () => {
  const s = design(); assert.deepEqual(b.after(s, { cat: 'an', amount: 65000, date: today }), { set: true, limit: 8e6, left: 1585000, state: 'near', spent: 6415000 });
  assert.equal(b.after(s, { id: spent[0].id, cat: 'an', amount: 1000, date: today }).left, 7999000, 'the old amount of an edited expense does not count'); assert.equal(b.after(s, { cat: 'an', amount: 5, date: '2026-11-30' }).limit, 0);
});
test('the report compares with the same days of the period before, and cuts it in weeks', () => {
  const s = design({ expenses: [...spent, exp('an', 1e6, '2026-11-25'), exp('an', 7e6, '2026-11-26')] }), r = b.report(s, '2026-12', today);
  assert.deepEqual([r.total, r.before, r.to], [16090000, 1e6, today]); assert.deepEqual(r.weeks.map(w => [w.from.slice(8), w.to.slice(8), w.total]), [['01', '07', 10550000], ['08', '14', 1240000], ['15', '21', 3180000], ['22', '25', 1120000]]);
  const past = b.report(s, '2026-11', today); assert.deepEqual([past.total, past.to, past.weeks.length], [8e6, '2026-11-30', 5]);
});
test('a longer month counts the whole shorter one before it', () => {
  assert.equal(b.report({ ...emptyState(), expenses: [exp('an', 5000, '2026-02-28')] }, '2026-03', '2026-03-31').before, 5000);
});
test('a plan is kept for its period and clears the moves', () => {
  const s = b.setPlan(b.cover(design(), '2026-12', 'an', 'mua', 180000), '2026-12', { ...plan, limits: { an: 20e6 } }); assert.deepEqual([b.limitOf(s, '2026-12', 'an'), b.limitOf(s, '2026-12', 'mua')], [20e6, 0]);
});
test('changing the first day of the period keeps the limits and the moves that hold now', () => {
  const s = b.setStart(b.cover(design(), '2026-12', 'an', 'mua', 180000), 28, today); assert.equal(b.periodOf(today, s.startDay), '2026-11'); assert.deepEqual([b.limitOf(s, '2026-11', 'an'), b.limitOf(s, '2026-11', 'mua')], [7820000, 3180000]);
});
test('reminders count down to their next day', () => {
  const s = { ...emptyState(), marks: { 23: 'Tiền điện', 25: 'Internet', 31: 'Lương' } };
  assert.deepEqual(b.marksOf(s, today).map(m => [m.day, m.name, m.days]), [[1, 'Bắt đầu kỳ mới', 7], [23, 'Tiền điện', 29], [25, 'Internet', 0], [31, 'Lương', 6]]); assert.equal(b.marksOf(s, '2027-02-28').find(m => m.day === 31).days, 0);
});
test('a backup brings plans, moves, reminders and the period to a new phone', () => {
  const s = { ...b.cover(design({ startDay: 25, marks: { 5: 'Nước' } }), '2026-12', 'an', 'mua', 5000) }; s.categories = s.categories.map(c => c.id === 'an' ? { ...c, alert: 90, rule: 'ask' } : c);
  const got = mergeBackup(emptyState(), readBackup(makeBackup(s))).state; for (const k of ['plans', 'moves', 'marks', 'startDay', 'categories', 'expenses']) assert.deepEqual(got[k], s[k], k);
  const own = mergeBackup(design({ startDay: 5, marks: { 5: 'Của tôi' } }), readBackup(makeBackup(s))).state; assert.deepEqual([own.startDay, own.marks[5]], [5, 'Của tôi']);
});
test('damaged settings in a backup are left out, the expenses still come', () => {
  const file = more => readBackup(JSON.stringify({ app: 'chi-tieu', expenses: [], categories: [{ id: 'an', name: 'Ăn', icon: '', alert: 'x', rule: '<b>' }], ...more }));
  for (const more of [{ plans: 5, moves: null, marks: [], startDay: 40 }, { plans: { x: plan, '2026-12': { income: -1, limits: {} }, '2026-11': null }, moves: { '2026-12': { an: 1.5 } }, marks: { 40: 'x', 5: 7, 6: ' ' }, startDay: '3' }, {}]) { const f = file(more); assert.deepEqual([f.plans, f.moves, f.marks, f.startDay], [{}, {}, {}, 1]); assert.deepEqual(f.categories, [{ id: 'an', name: 'Ăn', icon: '' }]); }
  const evil = readBackup('{"app":"chi-tieu","expenses":[],"categories":[],"plans":{"__proto__":{"income":1},"2026-12":{"income":5,"save":1,"limits":{"__proto__":9,"an":4,"di":-4}}}}'); assert.deepEqual(Object.keys(evil.plans['2026-12'].limits), ['an']); assert.equal({}.income, undefined);
});
test('a category named like a built-in word has no limit by accident', () => {
  const s = { ...emptyState(), categories: [{ id: 'constructor', name: 'x', icon: '' }, { id: 'toString', name: 'y', icon: '' }], expenses: [exp('constructor', 5)] }; assert.deepEqual(b.fundsOf(s, '2026-12').map(f => f.limit), [0, 0]); assert.equal(b.overview(s, today).left, null);
});
test('months step over the year end, and leap days count only in leap years', () => {
  assert.deepEqual([shiftMonth('2026-01', -1), shiftMonth('2026-12', 1)], ['2025-12', '2027-01']); assert.deepEqual(['2027-02', '2028-02', '2100-02', '2000-02'].map(m => b.monthDays(m).length), [28, 29, 28, 29]);
  assert.deepEqual([shiftDay('2028-02-28', 1), shiftDay('2028-03-01', -1), dayLabel('2026-12-31', '2027-01-01')], ['2028-02-29', '2028-02-29', 'Hôm qua']);
});
test('a budget spent to the last dong leaves nothing, not no budget, and the daily amount never adds up to more', () => {
  const o = budget => b.overview({ ...emptyState(), budget, expenses: [exp('an', 500000, '2026-12-01')] }, today); assert.deepEqual([o(500000).left, o(500000).perDay, o(400000).perDay], [0, 0, 0]); assert.ok(o(1234567).perDay * 7 <= o(1234567).left);
});
test('a past period does not count what was spent after it', () => {
  const r = b.report({ ...emptyState(), expenses: [exp('an', 5, '2026-11-30'), exp('an', 7, '2026-12-01'), exp('an', 9, '2027-11-02')] }, '2026-11', '2027-11-05'); assert.deepEqual([r.total, r.weeks.at(-1).total], [5, 5]);
});
test('money is written the Vietnamese way', () => {
  for (const [n, text] of [[45000, '45.000 đ'], [1234567, '1.234.567 đ'], [0, '0 đ'], [-20000, '−20.000 đ']]) assert.equal(b.money(n), text);
});
test('short sums keep one decimal below 10k and never read as a thousand k', () => {
  assert.deepEqual([1500, 9400, 10400, 999499, 999500, -1500].map(b.brief), ['1,5k', '9,4k', '10k', '999k', '1 tr', '−1,5k']);
});
test('limits hold in whatever order the periods were planned', () => {
  const s = design({ plans: { '2027-01': { ...plan, limits: { an: 2 } }, '2026-12': { ...plan, limits: { an: 1 } } } }); assert.deepEqual(['2026-12', '2027-01', '2027-02'].map(p => b.limitOf(s, p, 'an')), [1, 2, 2]);
});
test('money spent in a category that is gone still shows, without its old limit', () => {
  const s = design(); s.categories = s.categories.filter(c => c.id !== 'di'); const f = b.fundsOf(s, '2026-12').find(f => f.id === 'di');
  assert.deepEqual([f.name, f.spent, f.limit, f.hidden], ['Không rõ', 1240000, 0, true]); assert.equal(b.overview(s, today).left, 3910000);
});
test('a limit never falls below nothing', () => {
  assert.equal(b.limitOf({ ...design(), moves: { '2026-12': { an: -9e6 } } }, '2026-12', 'an'), 0);
});
test('a fund keeps its own rule and share, also for an expense that is not written yet', () => {
  const s = { ...emptyState(), categories: [{ id: 'an', name: 'Ăn', icon: '', alert: 70, rule: 'ask' }], plans: { '2026-12': { income: 0, save: 0, limits: { an: 100000 } } } };
  assert.equal(b.after(s, { cat: 'an', amount: 70000, date: today }).state, 'near'); assert.equal(b.fundsOf(s, '2026-12')[0].rule, 'ask'); assert.equal(b.fundsOf(design(), '2026-12')[0].rule, 'remind');
});
test('a new expense counts in the period of its day, not of its month', () => {
  const s = design({ startDay: 25, plans: { '2026-11': { income: 0, save: 0, limits: { an: 7e6 } }, '2026-12': { income: 0, save: 0, limits: { an: 1e6 } } } });
  assert.deepEqual([b.after(s, { cat: 'an', amount: 1000, date: '2026-12-24' }).left, b.after(s, { cat: 'an', amount: 1000, date: '2026-12-25' }).left], [649000, 999000]);
});
test('only a plan with limits counts as planned', () => {
  assert.equal(b.overview(design(), today).planned, true); assert.equal(b.overview(design({ plans: {} }), today).planned, false);
});
test('a fund cannot cover itself, and one that is just used up cannot cover another', () => {
  const s = design({ expenses: [...spent, exp('di', 760000)] }); assert.deepEqual(b.sources(s, '2026-12', 'an').map(f => f.id), ['choi', 'nha']);
});
test('covering twice adds up, in both directions', () => {
  const s = b.cover(b.cover(design(), '2026-12', 'an', 'mua', 100000), '2026-12', 'an', 'mua', 80000); assert.deepEqual([b.limitOf(s, '2026-12', 'an'), b.limitOf(s, '2026-12', 'mua')], [7820000, 3180000]);
  assert.equal(b.limitOf(b.cover(s, '2026-12', 'mua', 'an', 180000), '2026-12', 'an'), 8e6);
});
test('a fund that gave all its money away is over as soon as something is spent from it', () => {
  const s = b.cover(design({ expenses: [exp('mua', 5e6)] }), '2026-12', 'di', 'mua', 2e6); assert.equal(b.after(s, { cat: 'di', amount: 50000, date: today }).state, 'over');
});
test('a fund that gave all its money away still shows as a fund with a limit, one that never had any does not', () => {
  const s = b.cover(design(), '2026-12', 'di', 'mua', 2e6), of = id => { const { set, limit, state } = b.fundsOf(s, '2026-12').find(f => f.id === id); return [set, limit, state]; };
  assert.deepEqual([of('di'), of('khac')], [[true, 0, 'over'], [false, 0, 'none']]);
});
test('a plan made for the coming period stays one when the first day moves', () => {
  const next = { ...plan, limits: { an: 1e6 } }, s = b.setStart(design({ startDay: 25, plans: { '2026-11': plan, '2026-12': next } }), 5, '2026-12-10');
  assert.deepEqual([b.periodOf('2026-12-10', s.startDay), b.limitOf(s, '2026-12', 'an'), b.limitOf(s, '2027-01', 'an')], ['2026-12', 8e6, 1e6]);
  const both = b.setStart(design({ startDay: 25, plans: { '2026-11': plan, '2026-12': next, '2027-01': { ...plan, limits: { an: 7 } } } }), 5, '2026-12-10'); assert.equal(b.limitOf(both, '2027-01', 'an'), 7);
});
test('a new plan leaves the moves of other periods alone', () => {
  const s = b.setPlan(b.cover(design(), '2026-12', 'an', 'mua', 180000), '2027-01', plan); assert.equal(b.limitOf(s, '2026-12', 'mua'), 3180000);
});
test('the weeks of one fund hold only its money, and the last one ends with the period', () => {
  const s = design(); assert.deepEqual(b.weeksOf(s, '2026-12', today, 'mua').map(w => w.total), [0, 0, 3180000, 0]);
  assert.deepEqual(b.weeksOf(s, '2026-12', '2026-12-07').map(w => w.to), ['2026-12-07']); assert.deepEqual(b.weeksOf(s, '2026-12', '2026-12-08').map(w => w.to), ['2026-12-07', '2026-12-08']);
  assert.deepEqual(b.weeksOf(s, '2026-12', '2027-01-05').map(w => w.to.slice(8)), ['07', '14', '21', '28', '31']);
});
test('the report runs from the first to the last day of the period', () => {
  const s = design(), at = (p, day) => { const { running, to } = b.report(s, p, day); return [running, to]; };
  assert.deepEqual([at('2026-12', '2026-12-01'), at('2026-12', '2026-12-31'), at('2026-12', '2027-01-01')], [[true, '2026-12-01'], [true, '2026-12-31'], [false, '2026-12-31']]);
});
test('the report lists the largest fund first, and also one without a limit', () => {
  const funds = b.report(design({ expenses: [...spent, exp('khoe', 7e6)] }), '2026-12', today).funds; assert.deepEqual(funds.map(f => f.id), ['khoe', 'an', 'nha', 'mua', 'di', 'choi']);
});
test('money of this month is never counted as money of the shorter month before', () => {
  assert.equal(b.report({ ...emptyState(), expenses: [exp('an', 5000, '2026-02-28'), exp('an', 7000, '2026-03-01')] }, '2026-03', '2026-03-31').before, 5000);
});
test('the start of the period stands before a reminder of the same day', () => {
  assert.deepEqual(b.marksOf({ ...emptyState(), startDay: 5, marks: { 5: 'Nước', 2: 'Điện' } }, today).map(m => m.name), ['Điện', 'Bắt đầu kỳ mới', 'Nước']);
});
test('the calendar adds up one day and one month, not the ones beside it', () => {
  const s = { ...emptyState(), expenses: [exp('an', 1, '2026-11-30'), exp('an', 2, '2026-12-01'), exp('di', 4, '2026-12-01'), exp('an', 8, '2026-12-31'), exp('an', 16, '2027-01-01')] };
  assert.deepEqual([b.spentOn(s, '2026-12-01'), b.spentOn(s, '2026-12-02'), b.monthTotal(s, '2026-12')], [6, 0, 14]);
});
test('a backup keeps every sensible setting up to its edge, and drops what lies past it', () => {
  const file = more => readBackup(JSON.stringify({ app: 'chi-tieu', expenses: [], categories: [], ...more }));
  assert.deepEqual([1, 31, 0, 32, 1.5].map(startDay => file({ startDay }).startDay), [1, 31, 1, 1, 1]);
  assert.deepEqual(file({ marks: { 0: 'x', 1: 'a', 31: 'b', 32: 'x', 5: 'y'.repeat(60) } }).marks, { 1: 'a', 5: 'y'.repeat(40), 31: 'b' });
  const p = { income: 5, save: 0, limits: {} }; assert.deepEqual(file({ plans: { '2026-00': p, '2026-01': p, '2026-12': p, '2026-13': p, '2026-02': { income: 5, limits: {} } } }).plans, { '2026-01': p, '2026-12': p });
});
test('restoring on a phone in use keeps its own plans, moves and first day', () => {
  const file = readBackup(makeBackup(design({ startDay: 25, plans: { '2026-12': { ...plan, limits: { an: 1 } }, '2026-10': { ...plan, limits: { an: 3 } } }, moves: { '2026-12': { an: 5 } } }))), own = b.cover(design(), '2026-12', 'an', 'mua', 180000), got = mergeBackup(own, file).state;
  assert.deepEqual([b.limitOf(got, '2026-12', 'an'), b.limitOf(got, '2026-10', 'an'), got.startDay], [7820000, 3, 1]);
});
test('a phone without expenses keeps a first day that was already chosen, and takes the budget of the file', () => {
  const got = mergeBackup({ ...emptyState(), startDay: 5, budget: 1 }, readBackup(makeBackup(design({ startDay: 25, budget: 9 })))).state; assert.deepEqual([got.startDay, got.budget], [5, 9]);
});
test('a backup changes no limit of this phone, now or later', () => {
  const file = readBackup(makeBackup({ ...design(), plans: { '2026-10': { ...plan, limits: { an: 3 } }, '2027-01': { ...plan, limits: { an: 1 } } }, moves: { '2026-12': { an: -8e6 }, '2026-10': { an: 2 } } })), got = mergeBackup(design(), file).state;
  assert.deepEqual(['2026-10', '2026-12', '2027-01'].map(p => b.limitOf(got, p, 'an')), [5, 8e6, 8e6]);
});
test('an older backup does not change limits that were planned anew since', () => {
  const covered = b.cover(design(), '2026-12', 'an', 'mua', 180000), now = b.setPlan(covered, '2026-12', { ...plan, limits: { an: 6e6, mua: 5e6 } }), got = mergeBackup(now, readBackup(makeBackup(covered))).state;
  assert.deepEqual([b.limitOf(got, '2026-12', 'an'), b.limitOf(got, '2026-12', 'mua')], [6e6, 5e6]);
});
