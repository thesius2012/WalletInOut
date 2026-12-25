// The screens of the expense app as text (app/views.js): what a person reads on them. How they look and react is up to the browser tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as v from '../app/views.js';
import * as b from '../app/budget.js';
import { emptyState } from '../app/core.js';

const today = '2026-12-25';
let n = 0;
const exp = (cat, amount, date = today, more = {}) => ({ id: 'e' + ++n, amount, date, cat, note: '', at: n, ...more });
const book = (limits = {}, expenses = [], more = {}) => ({ ...emptyState(), expenses, plans: Object.keys(limits).length ? { '2026-12': { income: 0, save: 0, limits } } : {}, ...more });
const read = html => html.replace(/<(?!\/?(?:b|i|span|small)\b)[^>]*>/g, ' ').replace(/<[^>]*>/g, '').replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c)).replace(/\s+/g, ' ').trim();
const home = (s, day = today) => v.overviewScreen(s, day, ''), says = (html, ...texts) => { for (const t of texts) assert.ok(read(html).includes(t), `"${t}" is not in: ${read(html)}`); }, silent = (html, ...texts) => { for (const t of texts) assert.ok(!read(html).includes(t), `"${t}" is in: ${read(html)}`); };
const button = (html, start) => html.match(new RegExp(`<button[^>]*${start}[^>]*>`))[0];

test('nothing a person typed can become part of a page', () => {
  const bad = `x" onfocus='y' <img src=z>&`, s = book({ [bad]: 1000, an: 5e6 }, [exp(bad, 5000, today, { id: bad, note: bad }), exp('an', 100)], { categories: [{ id: bad, name: bad, icon: bad }, { id: 'an', name: 'Ăn', icon: '' }], marks: { 25: bad } }), item = { id: bad, name: bad, limit: 5, spent: 9, alert: 80, rule: 'ask', custom: true };
  const plan = { p: '2026-12', income: 5, save: 0, limits: { [bad]: 5 } }, days = v.historyDays(s, { text: '', cat: '' }, 60, today);
  for (const [name, html] of Object.entries({
    home: v.overviewScreen(s, today, '', 'https://quy.example/' + bad), fund: v.fundScreen(s, bad, today), cover: v.coverScreen(s, bad, today).html, gives: v.coverScreen(book({ [bad]: 5e6, an: 1 }, [exp('an', 100)], { categories: s.categories }), 'an', today).html, days: days.html + days.sum, history: v.historyScreen(s, { text: bad, cat: bad }),
    report: v.reportScreen(s, '2026-12', today), split: v.splitScreen(s, plan, today, false), limits: v.limitsScreen([item], plan, bad, false), calendar: v.calendarScreen(s, '2026-12', today, today), marks: v.marksScreen(s, 25, today),
  })) { assert.doesNotMatch(html, /<img|x" onfocus|onfocus='/, name); assert.match(html, /&#60;img|%3Cimg/, name); }
});
test('the overview says what is left, what is missing, or that nothing is planned', () => {
  says(home(book({ an: 1e6 }, [exp('an', 300000)])), 'Còn tiêu được tới hết ngày 31/12 700.000 đ', 'Còn 7 ngày, khoảng 100.000 đ mỗi ngày');
  const over = home(book({ an: 1e6 }, [exp('an', 1200000)])); says(over, 'Đã tiêu quá 200.000 đ', 'Ăn uống vượt 200.000 đ'); assert.match(over, /href="#bu-an"/);
  says(home(book({}, [exp('an', 45000)])), 'Đã chi từ ngày 1/12 45.000 đ'); says(home(book()), 'Chưa có khoản chi nào');
  says(home(book({ an: 5000 }), '2026-12-31'), 'Còn 1 ngày');
});
test('the overview shows a fund with a limit, or with spending beside planned ones, but no hidden one', () => {
  const tubes = s => [...home(s).matchAll(/class="tube (\w+)" href="#([^"]+)"/g)].map(m => [m[1], m[2]]);
  assert.deepEqual(tubes(book({ an: 1e6, mua: 1000 }, [exp('di', 5000), exp('mua', 2000)])), [['ok', 'quy-an'], ['none', 'quy-di'], ['over', 'bu-mua']]); assert.deepEqual(tubes(book({}, [exp('di', 5000)])), []);
  const s = book({ an: 1e6 }, [exp('di', 5000)]); s.categories = s.categories.map(c => c.id === 'di' ? { ...c, hidden: true } : c); assert.deepEqual(tubes(s), [['ok', 'quy-an']]);
});
test('a reminder shows from three days before until its day, the nearest first', () => {
  const s = book({}, [], { marks: { 28: 'Tiền điện' } });
  silent(home(s, '2026-12-24'), 'Tiền điện'); says(home(s, '2026-12-25'), 'Tiền điện còn 3 ngày'); says(home(s, '2026-12-28'), 'Tiền điện hôm nay'); silent(home(s, '2026-12-29'), 'Tiền điện');
  says(home(book({}, [], { marks: { 1: 'Lương', 31: 'Nhà' } }), '2026-12-30'), 'Nhà còn 1 ngày, Lương còn 2 ngày'); silent(home(book(), '2026-12-31'), 'Bắt đầu kỳ mới');
});
test('the overview offers to split the next period only when this one is planned', () => {
  says(home(book()), 'Chia quỹ tháng 12'); says(home(book({ an: 5000 })), 'Chia quỹ tháng 1'); says(home(book({ an: 0 })), 'Chia quỹ tháng 12');
  assert.equal(v.nextPlan(book({ an: 5000 }), today), '2027-01');
});
test('the list of the last two days says how many entries it leaves out', () => {
  const html = home(book({}, [1, 2, 3, 4].map(i => exp('an', i * 1000)).concat(exp('an', 9000, '2026-12-24', { note: 'Phở' }), exp('an', 7000, '2026-12-20', { note: 'Bún' }))));
  says(html, 'Hôm nay Xem cả 4 khoản', 'Hôm qua 9.000 đ'); silent(html, 'Bún'); assert.equal(html.match(/data-do="edit"/g).length, 4);
});
test('a payment nobody has given a fund yet says so', () => {
  says(home(book({}, [exp('khac', 5000, today, { ask: true, note: 'Phở Hòa' })])), 'Phở HòaChưa chọn quỹ'); says(home(book({}, [exp('khac', 5000)])), 'KhácKhác');
});
test('periods are named after their month, or after their first day', () => {
  const s = emptyState(), later = { ...s, startDay: 25 }; assert.deepEqual([v.periodName(s, '2026-12', today), v.periodName(s, '2025-12', today), v.periodName(later, '2026-11', today), v.periodName(later, '2025-12', today)], ['tháng 12', 'tháng 12/2025', 'kỳ 25/11', 'kỳ 25/12/2025']);
});
test('a fund says what is left in it and a daily amount that lasts', () => {
  const at = (spent, limit = 1e6) => v.fundScreen(book(limit ? { an: limit } : {}, spent ? [exp('an', spent)] : []), 'an', today);
  says(at(300000), '700.000 đ còn lại trong 1.000.000 đ', 'Tiêu khoảng 100.000 đ mỗi ngày là vừa tới hết tháng', '70%'); says(at(1e6), '0 đ còn lại', 'Quỹ gần như đã hết'); says(at(1200000), '200.000 đ vượt hạn mức', 'Bù từ quỹ khác', '0%'); says(at(5000, 0), '5.000 đ đã chi, chưa đặt hạn mức');
  assert.equal(v.fundScreen(book(), 'gone', today), null);
});
test('covering a fund takes what is missing, but never more than the other fund has', () => {
  const s = book({ an: 1e6, di: 300000, mua: 100000 }, [exp('mua', 600000)]), first = v.coverScreen(s, 'mua', today), small = v.coverScreen(s, 'mua', today, 'di');
  assert.deepEqual([first.from, first.amount, small.from, small.amount], ['an', 500000, 'di', 300000]); says(first.html, '500.000 đ Đã chi 600.000 đ, hạn mức 100.000 đ', 'sau khi bù500.000 đ'); silent(first.html, 'không đủ'); says(small.html, 'sẽ còn vượt 200.000 đ', 'sau khi bù0 đ');
  assert.equal(v.coverScreen(s, 'mua', today, 'gone').from, 'an'); assert.equal(v.coverScreen(s, 'an', today), null);
  const alone = v.coverScreen(book({ mua: 1000 }, [exp('mua', 5000)]), 'mua', today); assert.deepEqual([alone.from, alone.amount], [undefined, 0]); assert.match(alone.html, /href="#han-muc-mua"/);
});
test('the list of entries names its days and its sum, and shows older days when asked', () => {
  const list = (expenses, shown = 60, filter = { text: '', cat: '' }) => v.historyDays(book({}, expenses), filter, shown, today), sum = (...days) => read(list(days.map(d => exp('an', 1000, d))).sum);
  assert.deepEqual([sum('2026-12-25'), sum('2026-12-03', '2026-12-25'), sum('2026-11-30', '2026-12-25'), sum('2025-12-31', '2026-01-02')], ['25/12: 1.000 đ', '3–25/12: 2.000 đ', '30/11–25/12: 2.000 đ', '31/12/2025–2/1: 2.000 đ']);
  const two = [exp('an', 1000, '2026-12-01'), exp('an', 2000, '2026-12-02')]; silent(list(two, 2).html, 'Xem thêm'); says(list(two, 1).html, 'Xem thêm ngày cũ hơn'); silent(list(two, 1).html, '1.000 đ');
  says(list([]).html, 'Chưa có khoản chi nào'); says(list(two, 60, { text: 'phở', cat: '' }).html, 'Không có khoản nào khớp'); assert.equal(list([]).sum, '');
});
test('a hidden fund can be filtered by only while it is the filter', () => {
  const s = emptyState(); s.categories[0].hidden = true; silent(v.historyScreen(s, { text: '', cat: '' }), 'Ăn uống'); says(v.historyScreen(s, { text: '', cat: 'an' }), 'Ăn uống');
});
test('the report says more, less or the same, and than what', () => {
  const at = (now, before, p = '2026-12') => v.reportScreen(book({}, [exp('an', now, '2026-12-02'), exp('an', before, '2026-11-02'), exp('an', 5000, '2026-10-02')]), p, today);
  says(at(9000, 5000), 'Nhiều hơn 4.000 đ so với cùng kỳ tháng 11'); says(at(5000, 9000), 'Ít hơn 4.000 đ so với cùng kỳ tháng 11'); says(at(5000, 5000), 'Bằng cùng kỳ tháng 11'); says(at(1000, 9000, '2026-11'), 'Nhiều hơn 4.000 đ so với tháng 10');
  silent(v.reportScreen(book({}, [exp('an', 5000)]), '2026-12', today), 'so với', 'Bằng'); says(v.reportScreen(book(), '2026-12', today), 'Chưa có khoản chi nào trong tháng 12');
  assert.match(button(at(1, 1), 'aria-label="Kỳ sau"'), /disabled/); assert.doesNotMatch(button(at(1, 1, '2026-11'), 'aria-label="Kỳ sau"'), /disabled/);
});
test('a split is saved only when income is there and every dong has a place', () => {
  const s = book({ an: 1000 }, [exp('an', 45000, '2026-11-03')]), at = (income, save, limits, saved = false, p = '2026-12') => v.splitScreen(s, { p, income, save, limits }, today, saved);
  says(at(0, 0, {}), 'Kỳ này bạn có bao nhiêu tiền?', 'Nhập thu nhập trước'); says(at(9000, 1000, { an: 5000 }), 'Chưa chia vào quỹ nào 3.000 đ', 'Chia hết để lưu', 'Tháng 11 đã chi 45k'); says(at(9000, 5000, { an: 5000 }), 'Đã chia quá thu nhập 1.000 đ', 'Bớt lại để lưu');
  const done = at(9000, 4000, { an: 5000 }); says(done, 'Chia quỹ tháng 12/2026', 'Đã chia hết 0 đ', 'Lưu cho tháng 12', 'Chia cho kỳ sau'); assert.match(button(done, 'data-do="split-save"'), /main/);
  for (const x of [at(0, 0, {}), at(9000, 0, {}), at(0, 0, { an: 5 })]) assert.match(button(x, 'data-do="split-save"'), /off/);
  says(at(9000, 4000, { an: 5000 }, true), 'Đã lưu cho tháng 12'); says(at(9000, 4000, { an: 5000 }, false, '2027-01'), 'Chia quỹ tháng 1/2027', 'Chia lại kỳ này');
});
test('a hidden fund takes nothing from what is left to split', () => {
  const s = emptyState(); s.categories[0].hidden = true; assert.equal(v.splitRest(s, { income: 9000, save: 1000, limits: { an: 5000, di: 2000 } }), 6000);
});
test('the limits are compared with the income that is not saved', () => {
  const at = (limit, income = 9e6, save = 1e6) => { const t = v.limitTotals([{ limit }, { limit: 1e6 }], { income, save }); return [t.total, t.over, t.note]; };
  assert.deepEqual(at(6e6), ['7.000.000 đ', false, 'Còn 1.000.000 đ chưa đặt trong 8 tr dành để chi']); assert.deepEqual(at(7e6), ['8.000.000 đ', false, 'Vừa đủ 8 tr dành để chi mỗi kỳ']); assert.deepEqual(at(8e6), ['9.000.000 đ', true, 'Vượt 1.000.000 đ so với 8 tr dành để chi']); assert.deepEqual(at(1e6, 0, 0), ['2.000.000 đ', false, 'Tổng hạn mức mỗi kỳ']);
});
test('a limit says when it is near and when it is passed, as the overview does', () => {
  const at = (spent, limit = 100000) => read(v.limitHead({ name: 'Ăn', spent, limit, alert: 80 }));
  assert.deepEqual([at(79999), at(80000), at(100000), at(150000), at(5000, 0)], ['Ăn 80k / 100k', 'Ăn sắp chạm80k / 100k', 'Ăn sắp chạm100k / 100k', 'Ăn vượt 50k150k / 100k', 'Ăn 5k / chưa đặt']);
});
test('the calendar starts each month on the right weekday, whatever the time zone', () => {
  const zone = process.env.TZ, blanks = m => v.calendarScreen(emptyState(), m, m + '-01', '2030-01-01').match(/<\/span>((?:<span><\/span>)*)<button class="d/)[1].length / 13;
  try { for (const tz of ['Asia/Ho_Chi_Minh', 'America/Los_Angeles', 'Pacific/Kiritimati']) { process.env.TZ = tz; assert.deepEqual(['2026-06', '2026-12', '2026-11', '2028-02'].map(blanks), [0, 1, 6, 1], tz); } } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
});
test('the calendar colours a day by what was spent, and closes the days to come', () => {
  const html = v.calendarScreen(book({}, [exp('an', 1e6, '2026-12-01'), exp('an', 999999, '2026-12-02'), exp('an', 5e5, '2026-12-03'), exp('an', 499999, '2026-12-04')]), '2026-12', today, today), at = day => button(html, `data-day="2026-12-${day}"`);
  assert.deepEqual(['01', '02', '03', '04', '05'].map(x => at(x).match(/class="d(\d)/)[1]), ['3', '2', '2', '1', '0']); assert.doesNotMatch(at('25'), /disabled/); assert.match(at('25'), / now"/); assert.match(at('26'), /chưa tới.*disabled/);
  assert.match(button(html, 'aria-label="Tháng sau"'), /disabled/); assert.doesNotMatch(button(v.calendarScreen(emptyState(), '2026-11', '2026-11-01', today), 'aria-label="Tháng sau"'), /disabled/); says(html, 'Tháng 12/2026', 'Đã chi 2.999.998 đ', 'Hôm nay, 25/12 0 đ Ngày này không có khoản chi nào');
});
test('choosing the first day of the period shows its last day and what is left of it', () => {
  const at = (start, day = today) => v.periodScreen(emptyState(), start, 'from', day, false);
  says(at(1), 'Đến ngàyCuối tháng', 'Kỳ này: 1/12 – 31/12 31 ngày', 'còn 7 ngày. Quỹ mới bắt đầu ngày 1/1'); says(at(10), 'Đến ngày9 tháng sau', 'Kỳ này: 10/12 – 9/1'); says(at(25, '2026-12-24'), 'Kỳ này: 25/11 – 24/12 30 ngày', 'còn 1 ngày');
  silent(at(28), 'Tháng không có ngày'); says(at(29), 'Tháng không có ngày 29 thì tính ngày cuối tháng'); assert.match(at(1), /data-day="31" aria-pressed="true"/);
});
test('a day of the month shows its reminder, or a field to write one', () => {
  const s = book({}, [], { marks: { 5: 'Tiền nước' } }), at = day => v.marksScreen(s, day, today); says(at(5), 'Ngày 5Tiền nước Xóa mốc', '5Tiền nướccòn 11 ngày', '1Bắt đầu kỳ mớicòn 7 ngày'); says(at(6), 'Thêm mốc cho ngày 6'); silent(at(28), 'Tháng không có ngày'); says(at(29), 'Tháng không có ngày 29 thì tính vào ngày cuối tháng');
});
test('a fund that is far over does not draw its bar past the end', () => {
  const s = book({ an: 1000, di: 5000 }, [exp('an', 90000)]), plan = { p: '2026-12', income: 1000, save: 9000, limits: { an: 50000 } };
  for (const html of [home(s), v.fundScreen(s, 'an', today), v.reportScreen(s, '2026-12', today), v.limitHead({ name: 'Ăn', spent: 90000, limit: 1000, alert: 80 }), v.splitScreen(s, plan, today, false)])
    for (const [, part] of html.matchAll(/(?:width|height|flex-basis):(-?[\d.]+)%/g)) assert.ok(part >= 0 && part <= 100, part + '% in ' + html);
});
