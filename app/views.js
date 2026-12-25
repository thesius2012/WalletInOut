// The screens as text: each takes the book and gives back HTML. What a tap does stands in app.js.
import * as c from './core.js';
import * as b from './budget.js';

export const esc = s => String(s).replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);
const PATHS = { back: 'M15 5l-7 7 7 7', close: 'M6 6l12 12M18 6L6 18', cal: 'M4 6h16v14H4zM4 11h16M8 3v5M16 3v5', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0', del: 'M9 5h11v14H9l-6-7zM12 9.5l5 5M17 9.5l-5 5', scan: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 8h3v3H8zM13 13h3v3h-3zM13 8h3M8 13v3' };
export const inLink = id => encodeURIComponent(id.replace(/[\ud800-\udfff]/gu, '\ufffd'));      // half a character in an id must not stop the screen
export const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;
export const backBar = (title, more = '') => `<div class="bar"><button class="round" data-do="back" aria-label="Quay lại">${icon('back')}</button><h1>${title}</h1>${more}</div>`;
const { money, brief } = b;
export const dm = day => `${Number(day.slice(8))}/${Number(day.slice(5, 7))}`;
const d = day => Number(day.slice(8)), year = (day, today) => day.slice(0, 4) === today.slice(0, 4) ? '' : '/' + day.slice(0, 4);
export const periodName = (state, p, today) => state.startDay === 1 ? `tháng ${Number(p.slice(5))}${year(p, today)}` : `kỳ ${dm(b.rangeOf(p, state.startDay).from)}${year(p, today)}`;
const upper = s => s[0].toUpperCase() + s.slice(1), share = (part, all) => all > 0 ? Math.max(0, Math.min(100, part / all * 100)) : 0;
export const nextPlan = (state, today) => { const p = b.periodOf(today, state.startDay); return Object.values(b.planOf(state, p).limits).some(Boolean) ? c.shiftMonth(p, 1) : p; };
const row = (state, e, under) => { const name = c.categoryOf(state, e.cat).name; return `<button class="item" data-do="edit" data-id="${esc(e.id)}"><span>${esc(e.note || name)}<small>${under ?? (e.ask ? 'Chưa chọn quỹ' : esc(name))}</small></span><span class="amount">${money(e.amount)}</span></button>`; };

/* ---- 1. Tổng quan ---- */
export function overviewScreen(state, today, notice, fundHref) {
  const o = b.overview(state, today), plan = nextPlan(state, today), funds = o.funds.filter(f => !f.hidden && (f.set || (f.spent && o.planned))), days = c.history(state).slice(0, 2), marks = b.marksOf(state, today).filter(m => !m.first && m.days <= 3).sort((x, y) => x.days - y.days);
  const hero = o.left === null
    ? `<p class="muted">Đã chi từ ngày ${dm(o.from)}</p><h1 class="big">${money(o.spent)}</h1><p class="muted">Chia tiền vào từng quỹ để biết còn tiêu được bao nhiêu.</p>`
    : `<p class="muted">${o.left < 0 ? 'Đã tiêu quá' : `Còn tiêu được tới hết ngày ${dm(o.to)}`}</p><h1 class="big${o.left < 0 ? ' over-ink' : ''}">${money(Math.abs(o.left))}</h1><p class="muted">Còn ${o.daysLeft} ngày${o.perDay ? `, khoảng ${money(o.perDay)} mỗi ngày` : ' tới hết kỳ'}</p>`;
  return `<div class="page home"><div class="head">
    <div class="bar"><a class="range" href="#lich" aria-label="Kỳ ${dm(o.from)} đến ${dm(o.to)}. Mở lịch chi tiêu">${icon('cal')}${dm(o.from)} – ${dm(o.to)}</a><a class="pill" href="#chia-quy">Chia quỹ <span class="wide">${periodName(state, plan, today).split('/20')[0]}</span></a><a class="round" href="#caidat" aria-label="Cài đặt">${icon('gear')}</a></div>
    <div>${hero}</div>
    ${funds.length ? `<div class="tubes${funds.length > 5 ? ' two' : ''}" style="--n:${funds.length > 5 ? Math.ceil(funds.length / 2) : 5}">${funds.map(f => `<a class="tube ${f.state}" href="#${f.state === 'over' ? 'bu' : 'quy'}-${esc(inLink(f.id))}"><div class="glass"><i style="height:${share(f.left, f.limit)}%"></i></div><span>${esc(f.name)}</span><b>${f.set ? brief(f.left) : 'chi ' + brief(f.spent)}</b></a>`).join('')}</div>` : ''}</div>
    <div class="pad">${notice}${o.over.map(f => `<a class="warn" href="#bu-${esc(inLink(f.id))}"><span>${esc(f.name)} vượt <b>${money(-f.left)}</b></span><span>Bù từ quỹ khác</span></a>`).join('')}
    ${marks.length ? `<a class="warn rose" href="#lich-moc"><span>${marks.map(m => `${esc(m.name)} <b>${m.days ? `còn ${m.days} ngày` : 'hôm nay'}</b>`).join(', ')}</span><span>Mốc nhắc</span></a>` : ''}
    ${fundHref ? `<a class="warn rose" id="fund" href="${esc(fundHref)}" target="_blank" rel="noopener noreferrer"><span>Quỹ đi chợ chung</span><span>Mở quỹ</span></a>` : ''}
    ${days.length ? days.map((x, i) => { const most = i ? 1 : 3; return `<section class="plain"><div class="day-head"><h2>${c.dayLabel(x.date, today)}</h2>${x.items.length > most ? `<a class="btn link" href="#giao-dich">Xem cả ${x.items.length} khoản</a>` : `<span class="muted">${money(x.total)}</span>`}</div>${x.items.slice(0, most).map((e, k) => (k ? '' : '<div class="plain">') + row(state, e)).join('')}</div></section>`; }).join('') : '<div class="empty"><p>Chưa có khoản chi nào.</p><a class="btn main" href="#them">Ghi khoản đầu tiên</a></div>'}</div></div>`;
}

/* ---- 3. Chi tiết quỹ, 4. bù quỹ ---- */
export function fundScreen(state, id, today) {
  const p = b.periodOf(today, state.startDay), f = b.fundsOf(state, p).find(x => x.id === id), { to } = b.rangeOf(p, state.startDay);
  if (!f) return null;
  const weeks = b.weeksOf(state, p, today, id), top = Math.max(...weeks.map(w => w.total)), left = b.daysBetween(today, to) + 1, perDay = Math.floor(f.left / left / 1000) * 1000, part = share(f.left, f.limit), items = c.history(state, { cat: id }).flatMap(x => x.items), href = esc(inLink(id));
  return `<div class="page"><div class="head"><div class="bar"><button class="round" data-do="back" aria-label="Quay lại">${icon('back')}</button></div>
    <div class="fund-head"><div><div><h1>${esc(f.name)}</h1><p class="big mid${Math.abs(f.set ? f.left : f.spent) >= 1e8 ? ' long' : ''}${f.left < 0 && f.set ? ' over-ink' : ''}">${money(f.set ? Math.abs(f.left) : f.spent)}</p><p class="muted">${!f.set ? 'đã chi, chưa đặt hạn mức' : f.left < 0 ? `vượt hạn mức ${money(f.limit)}` : `còn lại trong ${money(f.limit)}`}</p></div>
      ${!f.set ? '' : f.left < 0 ? `<a class="btn link" href="#bu-${href}">Bù từ quỹ khác</a>` : `<p>${perDay ? `Tiêu khoảng ${money(perDay)} mỗi ngày là vừa tới hết ${state.startDay === 1 ? 'tháng' : 'kỳ'}.` : 'Quỹ gần như đã hết.'}</p>`}</div>
      ${f.set ? `<div class="glass" role="img" aria-label="Quỹ còn ${Math.round(part)}%"><b>${Math.round(part)}%</b><i style="height:${part}%"></i></div>` : ''}</div></div>
    <div class="pad"><section class="spent-rows"><h2>Đã chi ${money(f.spent)}</h2>${weeks.map(w => `<div class="spent-row"><span class="muted">${d(w.from)}–${dm(w.to)}</span><i style="width:${share(w.total, top)}%"></i><b>${brief(w.total)}</b></div>`).join('')}</section>
    <section class="plain"><div class="day-head"><h2>Khoản chi gần đây</h2>${items.length > 4 ? `<button class="btn link" data-do="open-cat" data-cat="${esc(id)}">Xem tất cả</button>` : ''}</div><div class="plain">${items.slice(0, 4).map(e => row(state, e, c.dayLabel(e.date, today))).join('') || '<p class="muted">Chưa có khoản nào.</p>'}</div></section></div>
    <div class="foot">${f.hidden ? '' : `<a class="btn" href="#han-muc-${href}">Sửa hạn mức</a><button class="btn main" data-do="add-to" data-cat="${esc(id)}">Thêm khoản chi</button>`}</div></div>`;
}
export function coverScreen(state, id, today, chosen) {
  const p = b.periodOf(today, state.startDay), f = b.fundsOf(state, p).find(x => x.id === id);
  if (f?.state !== 'over') return null;
  const need = -f.left, list = b.sources(state, p, id), from = list.find(x => x.id === chosen) ?? list[0], amount = from ? Math.min(need, from.left) : 0;
  return { from: from?.id, amount, html: `<div class="page"><div class="head warned"><div class="bar"><button class="round" data-do="back" aria-label="Quay lại">${icon('back')}</button></div><div><h1>${esc(f.name)} đang vượt</h1><p class="big">${money(need)}</p><p>Đã chi ${money(f.spent)}, hạn mức ${money(f.limit)}</p></div></div>
    <div class="pad limits">${list.length ? `<h2>Lấy ${money(amount)} từ quỹ nào?</h2>${list.map(x => `<button class="source" data-do="source" data-id="${esc(x.id)}" aria-pressed="${x === from}"><span>${esc(x.name)}<small>Đang còn ${money(x.left)}</small></span><span><small>sau khi bù</small>${money(x.left - Math.min(need, x.left))}</span></button>`).join('')}${amount < need ? `<p class="muted">Quỹ này không đủ, sẽ còn vượt ${money(need - amount)}. Bù tiếp từ quỹ khác sau.</p>` : ''}` : '<p>Không còn quỹ nào dư tiền để bù. Bạn có thể nâng hạn mức của quỹ này.</p>'}</div>
    <div class="foot">${from ? `<button class="btn main" data-do="cover">Chuyển từ ${esc(from.name)}</button>` : `<a class="btn main" href="#han-muc-${esc(inLink(id))}">Sửa hạn mức</a>`}</div></div>` };
}

/* ---- 5. Giao dịch ---- */
export function historyDays(state, filter, shown, today) {
  const days = c.history(state, filter), total = days.reduce((n, x) => n + x.total, 0), from = days.at(-1)?.date, to = days[0]?.date;
  return { sum: days.length ? `${from === to ? dm(to) : `${from.slice(0, 7) === to.slice(0, 7) ? d(from) : dm(from) + year(from, today)}–${dm(to)}`}: <b>${money(total)}</b>` : '', html: days.length
    ? days.slice(0, shown).map(x => `<section><div class="day-head"><h2>${c.dayLabel(x.date, today)}</h2><span class="muted">${money(x.total)}</span></div><div class="list">${x.items.map(e => row(state, e)).join('')}</div></section>`).join('') + (days.length > shown ? '<p class="empty"><button class="btn" data-do="more">Xem thêm ngày cũ hơn</button></p>' : '')
    : `<div class="empty"><p>${state.expenses.length ? 'Không có khoản nào khớp.' : 'Chưa có khoản chi nào.'}</p>${state.expenses.length ? '<button class="btn" data-do="clear">Bỏ lọc</button>' : '<a class="btn main" href="#them">Ghi khoản đầu tiên</a>'}</div>` };
}
export const historyScreen = (state, filter) => `<div class="page"><div class="pad top"><div class="title"><h1>Giao dịch</h1><span class="muted" id="range"></span></div>
  <input class="field" id="find" type="search" placeholder="Tìm ghi chú" aria-label="Tìm ghi chú" value="${esc(filter.text)}">
  <div class="tabs" role="group" aria-label="Lọc theo quỹ">${[{ id: '', name: 'Tất cả' }, ...state.categories.filter(x => !x.hidden || x.id === filter.cat)].map(x => `<button class="tab" data-do="only" data-cat="${esc(x.id)}" aria-pressed="${x.id === filter.cat}">${esc(x.name)}</button>`).join('')}</div><div class="block" id="days"></div></div></div>`;

/* ---- 6. Báo cáo ---- */
export function reportScreen(state, p, today) {
  const r = b.report(state, p, today), top = Math.max(...r.weeks.map(w => w.total)), gap = r.total - r.before, now = p >= b.periodOf(today, state.startDay);
  return `<div class="page"><div class="pad top"><div><div class="title"><h1>Báo cáo</h1><div class="step"><button data-do="period" data-by="-1" aria-label="Kỳ trước">‹</button><span class="muted">${r.from.slice(0, 7) === r.to.slice(0, 7) ? d(r.from) : dm(r.from)}–${dm(r.to)}/${r.to.slice(0, 4)}</span><button data-do="period" data-by="1" aria-label="Kỳ sau" ${now ? 'disabled' : ''}>›</button></div></div></div>
    <div><p class="muted">Đã chi</p><p class="big">${money(r.total)}</p>${r.before ? `<p>${gap ? `${gap > 0 ? 'Nhiều' : 'Ít'} hơn <b>${money(Math.abs(gap))}</b> so với` : 'Bằng'} ${r.running ? 'cùng kỳ ' : ''}${periodName(state, c.shiftMonth(p, -1), today)}</p>` : ''}</div>
    ${r.total ? `<section class="card"><h2>Theo tuần</h2><div class="weeks">${r.weeks.map(w => `<div><b>${brief(w.total)}</b><i style="height:${Math.round(share(w.total, top) * 1.1)}px"></i><span class="muted">${d(w.from)}${w.from === w.to ? '' : `–${d(w.to)}`}</span></div>`).join('')}</div></section>` : `<div class="empty"><p>Chưa có khoản chi nào trong ${periodName(state, p, today)}.</p></div>`}
    <section class="block"><div class="day-head"><h2>Theo quỹ</h2><a class="btn link" href="#han-muc">Sửa hạn mức</a></div>${r.funds.map(f => `<button class="share" data-do="open-fund" data-id="${esc(f.id)}"><span><span>${esc(f.name)}</span><span class="${f.state === 'over' ? 'over-ink' : ''}">${brief(f.spent)}${f.set ? ` / ${brief(f.limit)}${f.state === 'over' ? ' (vượt)' : ''}` : ', chưa có hạn mức'}</span></span>${f.set ? `<span class="meter ${f.state === 'over' ? 'over' : ''}"><b style="width:${share(f.spent, f.limit)}%"></b></span>` : ''}</button>`).join('') || '<p class="muted">Chưa đặt hạn mức cho quỹ nào.</p>'}</section></div></div>`;
}

/* ---- 7. Chia quỹ ---- */
const TONES = { an: '#e58fae', nha: '#8fcdb8', di: '#ffe08a', mua: '#f7b48a', choi: '#a9c4f5', khoe: '#c6dc8a', khac: '#d2c2ba' }, MORE = ['#9fd3de', '#e8c1ec', '#dcc58e', '#b9c7a4'];
const toneOf = (state, id) => Object.hasOwn(TONES, id) ? TONES[id] : MORE[Math.max(0, state.categories.filter(x => !Object.hasOwn(TONES, x.id)).findIndex(x => x.id === id)) % MORE.length];
export const splitRest = (state, x) => x.income - x.save - state.categories.reduce((n, k) => n + (k.hidden ? 0 : x.limits[k.id] ?? 0), 0);
export function splitScreen(state, x, today, saved) {
  const rest = splitRest(state, x), before = c.shiftMonth(x.p, -1), last = b.fundsOf(state, before), was = upper(periodName(state, before, today)), now = b.periodOf(today, state.startDay), name = periodName(state, x.p, today);
  const rows = [...state.categories.filter(k => !k.hidden).map(k => ({ id: k.id, name: k.name, tone: toneOf(state, k.id), n: x.limits[k.id] ?? 0, hint: `${was} đã chi ${brief(last.find(f => f.id === k.id)?.spent ?? 0)}` })), { id: '', name: 'Để dành', tone: '#b59ad6', n: x.save, hint: `${was} để dành ${brief(b.planOf(state, before).save)}` }];
  return `<div class="page"><div class="head">${backBar(`Chia quỹ ${name}${state.startDay === 1 && !name.includes('/') ? '/' + x.p.slice(0, 4) : ''}`)}
    <div aria-live="polite"><p class="muted">${!x.income ? 'Kỳ này bạn có bao nhiêu tiền?' : rest < 0 ? 'Đã chia quá thu nhập' : rest ? 'Chưa chia vào quỹ nào' : 'Đã chia hết'}</p><p class="big rest ${rest < 0 ? 'over' : rest ? '' : 'zero'}">${money(Math.abs(rest))}</p><button class="income" data-do="income">${x.income ? `Thu nhập ${money(x.income)}` : 'Nhập thu nhập'}</button><button class="income" data-do="split-period">${x.p === now ? 'Chia cho kỳ sau' : 'Chia lại kỳ này'}</button></div>
    <div class="split" aria-hidden="true">${rows.map(r => `<i style="flex-basis:${share(r.n, Math.max(x.income, x.income - rest))}%;background:${r.tone}"></i>`).join('')}</div></div>
    <div class="pad limits">${rows.map(r => `<div class="share-row"><i class="tone" aria-hidden="true" style="background:${r.tone}"></i><div>${esc(r.name)}<small>${r.hint}</small></div><span class="steps"><button data-do="step" data-id="${esc(r.id)}" data-by="-1" aria-label="Bớt ở ${esc(r.name)}">−</button><button class="exact" data-do="exact" data-id="${esc(r.id)}" aria-label="${esc(r.name)}: ${money(r.n)}. Gõ số khác">${brief(r.n)}</button><button data-do="step" data-id="${esc(r.id)}" data-by="1" aria-label="Thêm vào ${esc(r.name)}">+</button></span></div>`).join('')}</div>
    <div class="foot"><button class="btn ${saved ? 'done' : rest || !x.income ? 'off' : 'main'}" data-do="split-save">${saved ? `Đã lưu cho ${name}` : !x.income ? 'Nhập thu nhập trước' : rest > 0 ? 'Chia hết để lưu' : rest < 0 ? 'Bớt lại để lưu' : `Lưu cho ${name}`}</button></div></div>`;
}

/* ---- 9. Hạn mức ---- */
export function limitTotals(items, plan) {
  const total = items.reduce((n, x) => n + x.limit, 0), spend = plan.income - plan.save, gap = spend - total;
  return { total: money(total), over: !!plan.income && gap < 0, note: !plan.income ? 'Tổng hạn mức mỗi kỳ' : gap < 0 ? `Vượt ${money(-gap)} so với ${brief(spend)} dành để chi` : gap ? `Còn ${money(gap)} chưa đặt trong ${brief(spend)} dành để chi` : `Vừa đủ ${brief(spend)} dành để chi mỗi kỳ` };
}
export function limitHead(x) {
  const set = x.limit || (x.given && !x.was), over = set && x.spent > x.limit,      // given: all of its money went to other funds
    near = !over && x.limit && x.spent >= x.limit * x.alert / 100;
  return `<span class="name"><span>${esc(x.name)} <small class="${over ? 'over-ink' : 'near-ink'}">${over ? 'vượt ' + brief(x.spent - x.limit) : near ? 'sắp chạm' : ''}</small></span><span>${brief(x.spent)} / <b>${set ? brief(x.limit) : 'chưa đặt'}</b></span></span><span class="meter ${over ? 'over' : near ? 'near' : ''}" aria-hidden="true"><b style="width:${share(x.spent, x.limit)}%"></b>${x.limit ? `<i style="left:${x.alert}%"></i>` : ''}</span>`;
}
export function limitsScreen(items, plan, open, saved) {
  const t = limitTotals(items, plan), tab = (act, on, value, text) => `<button class="tab" data-do="${act}" data-value="${value}" aria-pressed="${on}">${text}</button>`;
  return `<div class="page"><div class="head">${backBar('Hạn mức từng mục')}<div aria-live="polite"><p class="big mid" id="limit-total">${t.total}</p><p class="muted${t.over ? ' over-ink' : ''}" id="limit-note">${t.note}</p></div></div>
    <div class="pad limits">${items.map(x => `<div class="limit" data-limit="${esc(x.id)}"><button data-do="limit-open" data-id="${esc(x.id)}" aria-expanded="${x.id === open}">${limitHead(x)}</button>${x.id !== open ? '' : `<div class="limit-edit"><div class="amounts"><button class="btn" data-do="limit-step" data-by="-1" aria-label="Bớt 100.000 đồng">−100k</button><input class="field" id="limit" inputmode="numeric" autocomplete="off" aria-label="Hạn mức ${esc(x.name)}, đồng" value="${c.groupDigits(x.limit)}"><button class="btn" data-do="limit-step" data-by="1" aria-label="Thêm 100.000 đồng">+100k</button></div>
      <div class="choice"><small>Nhắc khi tới</small>${[70, 80, 90].map(n => tab('limit-alert', n === x.alert, n, n + '%')).join('')}</div><div class="choice"><small>Khi vượt</small>${[['remind', 'Chỉ nhắc'], ['ask', 'Hỏi lại']].map(([v, text]) => tab('limit-rule', v === x.rule, v, text)).join('')}</div>${x.custom ? '<button class="btn sand" data-do="limit-remove">Bỏ mục này</button>' : ''}</div>`}</div>`).join('')}
      <form class="line" data-form="limit-add"><input class="field" name="name" maxlength="20" autocomplete="off" placeholder="Mục mới, ví dụ: Con cái" aria-label="Tên mục mới" required><button class="btn">Thêm</button></form></div>
    <div class="foot"><button class="btn ${saved ? 'done' : 'main'}" data-do="limit-save">${saved ? 'Đã lưu hạn mức' : 'Lưu hạn mức'}</button></div></div>`;
}

/* ---- 8. Lịch ---- */
const CAL_TABS = [['', 'Lịch chi'], ['ky', 'Kỳ chi tiêu'], ['moc', 'Mốc nhắc']];
const calHead = tab => `<div class="head">${backBar('Lịch chi tiêu')}<div class="tabs">${CAL_TABS.map(([id, name]) => `<button class="tab" data-do="cal-tab" data-tab="${id}" aria-pressed="${id === tab}">${name}</button>`).join('')}</div></div>`;
export function calendarScreen(state, month, day, today) {
  const days = b.monthDays(month), before = (new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1).getDay() + 6) % 7, items = c.history(state).find(x => x.date === day)?.items ?? [];
  return `<div class="page">${calHead('')}<div class="pad"><div class="title month"><div class="step"><button data-do="cal-month" data-by="-1" aria-label="Tháng trước">‹</button><h2>Tháng ${Number(month.slice(5))}/${month.slice(0, 4)}</h2><button data-do="cal-month" data-by="1" aria-label="Tháng sau" ${month >= today.slice(0, 7) ? 'disabled' : ''}>›</button></div><span class="muted">Đã chi <b>${money(b.monthTotal(state, month))}</b></span></div>
    <div class="cal spend">${['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(w => `<span>${w}</span>`).join('')}${'<span></span>'.repeat(before)}${days.map(x => { const n = b.spentOn(state, x), late = x > today; return `<button class="d${n >= 1e6 ? 3 : n >= 5e5 ? 2 : n ? 1 : 0}${x === today ? ' now' : ''}" data-do="cal-day" data-day="${x}" aria-pressed="${x === day}" aria-label="Ngày ${d(x)}${late ? ', chưa tới' : `, đã chi ${money(n)}`}" ${late ? 'disabled' : ''}>${d(x)}${late ? '' : `<small>${brief(n).replace(' ', '')}</small>`}</button>`; }).join('')}</div>
    <section class="card" aria-live="polite"><div class="title"><h2>${day === today ? `Hôm nay, ${dm(day)}` : c.dayLabel(day, today)}</h2><b>${money(b.spentOn(state, day))}</b></div><div class="plain">${items.map(e => row(state, e)).join('') || '<p class="muted">Ngày này không có khoản chi nào.</p>'}</div></section></div></div>`;
}
export function periodScreen(state, start, side, today, saved) {
  const p = b.periodOf(today, start), r = b.rangeOf(p, start), left = b.daysBetween(today, r.to) + 1, end = start === 1 ? 31 : start - 1;
  return `<div class="page">${calHead('ky')}<div class="pad"><div class="ends"><button class="end" data-do="side" data-side="from" aria-pressed="${side === 'from'}"><small><i></i>Từ ngày</small>${start} <small class="in">mỗi tháng</small></button><button class="end" data-do="side" data-side="to" aria-pressed="${side === 'to'}"><small><i></i>Đến ngày</small>${start === 1 ? 'Cuối tháng' : `${end} <small class="in">tháng sau</small>`}</button></div>
    <div class="cal">${Array.from({ length: 31 }, (_, i) => i + 1).map(n => `<button class="${n === start ? 'first' : n === end ? 'last' : ''}" data-do="start" data-day="${n}" aria-pressed="${n === start || n === end}" aria-label="Ngày ${n}${n === start ? ', ngày bắt đầu kỳ' : n === end ? ', ngày kết thúc kỳ' : ''}">${n}</button>`).join('')}</div>
    <div class="presets">${[[1, '1 – cuối tháng'], [5, '5 – 4'], [10, '10 – 9'], [25, '25 – 24']].map(([n, name]) => `<button class="tab" data-do="preset" data-day="${n}" aria-pressed="${n === start}">${name}</button>`).join('')}</div>
    <section class="card" aria-live="polite"><div class="title"><h2>Kỳ này: ${dm(r.from)} – ${dm(r.to)}</h2><small>${r.days} ngày</small></div><div class="meter time"><b style="width:${share(r.days - left, r.days)}%"></b></div><small>Tính cả hôm nay ${dm(today)} còn ${left} ngày. Quỹ mới bắt đầu ngày ${dm(c.shiftDay(r.to, 1))}.${start > 28 ? ` Tháng không có ngày ${start} thì tính ngày cuối tháng.` : ''}</small></section></div>
    <div class="foot"><button class="btn ${saved ? 'done' : 'main'}" data-do="period-save">${saved ? 'Đã lưu kỳ của bạn' : 'Lưu kỳ của tôi'}</button></div></div>`;
}
export function marksScreen(state, day, today) {
  const name = Object.hasOwn(state.marks, day) ? state.marks[day] : '';
  return `<div class="page">${calHead('moc')}<div class="pad"><div class="cal marks">${Array.from({ length: 31 }, (_, i) => i + 1).map(n => { const has = Object.hasOwn(state.marks, n); return `<button class="${n === state.startDay ? 'first' : has ? 'marked' : ''}" data-do="mark-day" data-day="${n}" aria-pressed="${n === day}" aria-label="Ngày ${n}${has ? ', ' + esc(state.marks[n]) : ''}">${n}</button>`; }).join('')}</div>
    <section class="card">${name ? `<div class="item"><span><small>Ngày ${day}</small>${esc(name)}</span><button class="btn sand" data-do="mark-remove">Xóa mốc</button></div>` : `<form class="block" data-form="mark"><label for="mark"><b>Thêm mốc cho ngày ${day}</b></label><div class="line"><input class="field" id="mark" name="name" maxlength="40" autocomplete="off" placeholder="Ví dụ: Lương về" required><button class="btn main">Thêm</button></div></form>`}${day > 28 ? `<small>Tháng không có ngày ${day} thì tính vào ngày cuối tháng.</small>` : ''}</section>
    <div>${b.marksOf(state, today).map(m => `<div class="mark"><b class="${m.first ? 'first' : ''}">${m.day}</b><span>${esc(m.name)}</span><small>${m.days ? `còn ${m.days} ngày` : 'hôm nay'}</small></div>`).join('')}</div><p class="muted">App nhắc ở màn Tổng quan từ 3 ngày trước. App không gửi thông báo khi đang đóng.</p></div></div>`;
}
