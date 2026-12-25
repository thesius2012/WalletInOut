// The four screens. Rules live in core.js, storage in store.js.
import * as c from './core.js';
import { createStore, KEY } from './store.js';
import { INBOX, closeBox, markDone, newKey, openBox, sendAddress, waitingItems } from './inbox.js';
import { fundLink, readInvite } from './fund-link.js';
import { payApps, payLink, readQr } from './pay.js';

const $ = (q, root = document) => root.querySelector(q);
const esc = s => String(s).replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);
const view = $('#view'), toast = $('#toast'), sheet = $('#sheet');
const today = () => c.dayKey(new Date());

const blank = () => ({ id: null, entry: '', cat: '', note: '', date: null, pay: null });      // date null: today, whatever day that is by then
let store, draft = blank(), month = today().slice(0, 7), filter = { text: '', cat: '' }, shownDays = 60, installPrompt = null;

/* ---- messages ---- */
let toastTimer, toastAction;
function say(text, { bad = false, label = '', action = null } = {}) {
  toastAction = action;
  toast.className = 'show' + (bad ? ' bad' : '');
  toast.innerHTML = `<span>${esc(text)}</span>${action ? `<button data-do="toast">${esc(label)}</button>` : ''}`;
  toast.hidePopover?.(); toast.showPopover?.();          // on top, also of an open sheet
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.className = bad ? 'bad' : ''; }, action || bad ? 7000 : 3000);
}
function commit(change) {
  try { store.update(change); return true; }
  catch { say('Chưa lưu được: bộ nhớ của trình duyệt đã đầy hoặc bị chặn. Nội dung bạn nhập vẫn còn.', { bad: true }); return false; }
}

/* ---- where the app is running ---- */
const agent = navigator.userAgent;
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const iphone = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
const insideOtherApp = /Zalo|FBAN|FBAV|Instagram|; wv\)/.test(agent);
function notices() {
  const list = [], s = store.get(), asked = s.expenses.filter(e => e.ask).sort((a, b) => a.at - b.at), waiting = s.expenses.find(e => e.id === s.pending) ?? asked[0], id = waiting && esc(waiting.id);
  if (waiting) list.push(waiting.ask
    ? `<p>${waiting.from ? 'MoMo: đã' : 'Đã'} trả <b>${c.formatVnd(waiting.amount)}</b>${waiting.from && waiting.note ? ` tới ${esc(waiting.note)}` : ''} cho việc gì?${asked.length > 1 ? ` <span class="muted">Còn ${asked.length} khoản cần chọn.</span>` : ''}</p><div class="chips">${s.categories.filter(x => !x.hidden).map(x => `<button class="chip" data-do="paid-as" data-id="${id}" data-cat="${esc(x.id)}"><span aria-hidden="true">${esc(x.icon)}</span> ${esc(x.name)}</button>`).join('')}</div><div class="row"><button class="btn link over" data-do="unpaid" data-id="${id}">${waiting.from ? 'Không phải khoản chi, bỏ' : 'Chưa trả, bỏ khoản này'}</button></div>`
    : `<p>Đã trả <b>${c.formatVnd(waiting.amount)}</b> chưa? Đã ghi vào ${esc(c.categoryOf(s, waiting.cat).name)}.</p><div class="row"><button class="btn link" data-do="paid">Đã trả</button><button class="btn link over" data-do="unpaid" data-id="${id}">Chưa trả, bỏ khoản này</button></div>`);
  if (store.damaged) list.push(`<p>Không đọc được dữ liệu cũ trên máy. Bản gốc vẫn được giữ lại. Nếu có file sao lưu, hãy khôi phục trong <a href="#caidat">Cài đặt</a>.</p>`);
  if (insideOtherApp) list.push(`<p><b>Mở bằng ${iphone ? 'Safari' : 'Chrome'} trước khi ghi.</b> Bạn đang xem trong một app khác, những gì ghi ở đây sẽ không có trong app sau khi cài.</p>`);
  else if (iphone && !installed) list.push(`<p><b>Cài app trước khi ghi.</b> Trong Safari, bấm Chia sẻ, chọn Thêm vào MH chính, rồi mở app từ màn hình chính. Những gì ghi ở đây sẽ không có trong app sau khi cài.</p>`);
  else if (installPrompt) list.push(`<p>Đưa app ra màn hình chính để mở nhanh hơn.</p><div class="row"><button class="btn link" data-do="install">Cài app</button></div>`);
  if (c.needsBackup(s, Date.now())) list.push(`<p>${s.backupAt ? 'Đã hơn 30 ngày chưa sao lưu.' : 'Sổ chưa được sao lưu lần nào.'} Mất máy là mất dữ liệu.</p><div class="row"><button class="btn link" data-do="backup">Sao lưu ngay</button><button class="btn link" data-do="snooze">Để tuần sau</button></div>`);
  return list.slice(0, 1).map(html => `<div class="notice">${html}</div>`).join('');       // one at a time, most important first
}

/* ---- Ghi ---- */
// Line pattern in the manner of a printed note: one wave, turned around the window.
const pattern = (() => {
  const ring = turn => Array.from({ length: 121 }, (_, i) => {
    const a = i / 120 * 2 * Math.PI, r = 62 + 20 * Math.sin(8 * a + turn);
    return `${i ? 'L' : 'M'}${(304 + r * Math.cos(a)).toFixed(1)} ${(65 + r * Math.sin(a)).toFixed(1)}`;
  }).join('') + 'Z';
  const wave = turn => Array.from({ length: 61 }, (_, i) => `${i ? 'L' : 'M'}${i * 6} ${(65 + 46 * Math.sin(i / 9 + turn) * Math.cos(i / 23)).toFixed(1)}`).join('');
  return `<svg viewBox="0 0 360 130" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><path d="${[0, .8, 1.6, 2.4, 3.2, 4, 4.8, 5.6].map(ring).join('')}${[0, .3, .6, .9, 1.2, 1.5].map(wave).join('')}"/></svg>`;
})();

function sumHtml() {
  const amount = c.entryToAmount(draft.entry), full = c.formatVnd(amount), [whole, part] = draft.entry.split(',');
  const typed = draft.entry ? c.groupDigits(whole) + (part === undefined ? '' : '.' + part) : '';
  const all = part === undefined ? full : `${c.groupDigits(whole)}.${part.padEnd(3, '0')}đ`;
  return { amount, length: all.length, html: `${typed}<span class="rest">${draft.entry ? all.slice(typed.length) : '0đ'}</span>` };
}
function paintBill() {                                   // changes in place, so quick typing never loses a tap
  const { amount, length, html } = sumHtml(), sum = $('.sum');
  $('.record').dataset.bill = c.noteFor(amount);
  sum.innerHTML = html;
  sum.className = 'sum' + (length > 10 ? ' longer' : length > 8 ? ' long' : '');
  $('.window').textContent = draft.cat ? c.categoryOf(store.get(), draft.cat).icon : '';
  for (const b of view.querySelectorAll('.cat')) b.setAttribute('aria-pressed', b.dataset.cat === draft.cat);
}
function paintDay() {
  const day = draft.date ?? today();
  $('.day').classList.toggle('past', day !== today());
  $('.day span').textContent = c.dayLabel(day, today());
}
function recordScreen() {
  const s = store.get(), spent = s.expenses.reduce((n, e) => n + (e.date === today() ? e.amount : 0), 0);
  const cats = s.categories.filter(x => !x.hidden || x.id === draft.cat);
  const key = (k, label = k) => `<button data-key="${k}">${label}</button>`;
  view.innerHTML = `<div class="record">
    ${draft.id ? '' : draft.pay ? payStrip() : notices()}
    <div class="top">${draft.id ? '<h1>Sửa khoản chi</h1>' : `<p>Hôm nay đã chi <b class="amount">${c.formatVnd(spent)}</b></p>`}
      <label class="day"><span></span><input type="date" aria-label="Ngày chi" max="${today()}" value="${draft.date ?? today()}"></label></div>
    <div class="bill">${pattern}<output class="sum" aria-label="Số tiền"></output><div class="window" aria-hidden="true"></div></div>
    <div class="cats" role="group" aria-label="Danh mục">${cats.map(x => `<button class="cat" data-cat="${esc(x.id)}"><i aria-hidden="true">${esc(x.icon)}</i>${esc(x.name)}</button>`).join('')}</div>
    <div class="note-row"><input class="field" id="note" maxlength="120" placeholder="Ghi chú" aria-label="Ghi chú" autocomplete="off" enterkeyhint="done" value="${esc(draft.note)}">${draft.id || draft.pay ? '' : '<button class="btn" data-do="scan"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 8h3v3H8zM13 13h3v3h-3zM13 8h3M8 13v3"/></svg>Quét QR</button>'}</div>
    ${draft.id ? '<div class="actions"><button class="btn link" data-do="cancel">Không sửa nữa</button><button class="btn link over" data-do="delete">Xóa khoản này</button></div>' : ''}
    <div class="keys">${key(1)}${key(2)}${key(3)}<button data-key="back" aria-label="Xóa một số"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h11v14H9l-6-7zM12 9.5l5 5M17 9.5l-5 5"/></svg></button>
      ${key(4)}${key(5)}${key(6)}<button class="save" data-do="save">${draft.pay ? 'Lưu<br>và trả' : 'Lưu'}</button>${key(7)}${key(8)}${key(9)}${key(',')}<button class="zero" data-key="0">0</button></div>
  </div>`;
  paintBill(); paintDay();
}
/* ---- trả bằng QR: the expense is written first, then the bank app opens ---- */
const appOf = id => payApps(iphone).find(a => a.id === id);
const payeeKey = pay => `${pay.code}:${pay.account}`;
function appSelect() {
  const option = a => `<option value="${a.id}" ${a.id === store.get().payApp ? 'selected' : ''}>${esc(a.name)}</option>`, apps = payApps(iphone);
  return `<select class="field" id="pay-app" aria-label="App để trả tiền"><option value="">Chọn app</option><optgroup label="Tự điền sẵn">${apps.filter(a => a.fills).map(option).join('')}</optgroup><optgroup label="Phải dán số tài khoản">${apps.filter(a => !a.fills).map(option).join('')}</optgroup></select>`;
}
function payStrip() {
  const app = appOf(store.get().payApp);
  return `<div class="notice pay"><p>Trả tới <b>${esc(draft.pay.bank)}</b> ${esc(draft.pay.account)}</p><button class="btn link" data-do="no-pay">Chỉ ghi, không trả</button>
    <label>Mở app ${appSelect()}</label>
    ${app && !app.fills ? `<p class="muted">${esc(app.name)} không tự điền được. Số tài khoản sẽ được chép sẵn để bạn dán.</p>` : ''}</div>`;
}
let stopCamera = null, scanning = 0;
const scanner = $('#scanner'), scanSays = text => { $('#scan-says').textContent = text; };
function closeScanner() { scanning++; stopCamera?.(); stopCamera = null; if (scanner.open) scanner.close(); }
function useCode(text) {
  const code = readQr(text);
  if (!code) { scanSays('Đây không phải mã thanh toán, hoặc mã bị mờ.'); return false; }
  closeScanner();
  const known = code.payee && c.recall(store.get(), payeeKey(code.payee));
  draft = { ...draft, pay: code.payee && { ...code.payee, purpose: code.purpose }, entry: code.amount ? c.amountToEntry(code.amount) : draft.entry, cat: draft.cat || known?.cat || '', note: draft.note || known?.note || code.name.slice(0, 120) };
  recordScreen(); view.scrollTop = 0;
  if (code.payee && code.amount && appOf(store.get().payApp)?.fills) { save(); return true; }      // straight on to the transfer screen
  if (!code.payee) say('Mã này không mở được app ngân hàng. Bạn trả như thường lệ, app chỉ ghi khoản chi.');
  return true;
}
async function openScanner() {
  const turn = ++scanning;
  scanSays('Đang mở camera…'); scanner.showModal();
  try {
    const { scanCamera } = await import('./scan.js');
    if (turn !== scanning) return;
    const stop = await scanCamera($('video', scanner), text => turn !== scanning || useCode(text));
    if (turn !== scanning) return stop();                // closed while the camera was starting
    stopCamera = stop; scanSays('Đưa mã vào khung hình.');
  } catch { if (turn === scanning) scanSays('Không mở được camera. Hãy cho phép dùng camera, hoặc chọn ảnh có mã.'); }
}
async function scanFile(file) {
  try { const { scanPicture } = await import('./scan.js'), text = await scanPicture(file); if (text) useCode(text); else scanSays('Không thấy mã QR trong ảnh này.'); }
  catch { scanSays('Không đọc được ảnh này.'); }
}
function openBank(app, pay, amount) {
  if (!app.fills) navigator.clipboard?.writeText(pay.account).catch(() => {});
  location.href = payLink(app.id, pay, amount, pay.purpose, new URL('xong.html', location.href.split('#')[0]).href);
}

function save() {
  const amount = c.entryToAmount(draft.entry), pay = draft.pay, app = pay && appOf(store.get().payApp);
  if (!amount) return say('Nhập số tiền trước. Gõ 45 là 45.000đ.');
  if (!draft.cat && !pay) return say('Chọn danh mục trước khi lưu.');
  if (pay && !app) { view.scrollTop = 0; return say('Chọn app để trả tiền trước.'); }
  const editing = draft.id, day = draft.date ?? today(), fields = { amount, cat: draft.cat || c.spareCategory(store.get()), note: draft.note.trim(), date: day };
  const item = { id: editing ?? crypto.randomUUID(), at: Date.now(), ...fields, ...(pay ? { payee: payeeKey(pay) } : {}), ...(draft.cat ? {} : { ask: true }) };
  if (!commit(s => ({ ...s, expenses: editing ? s.expenses.map(e => e.id === editing ? { ...e, ...fields, ask: undefined } : e) : [...s.expenses, item], ...(pay ? { pending: item.id } : {}) }))) return;
  if (editing) { draft = blank(); go('lichsu'); return say('Đã lưu thay đổi.'); }
  draft = { ...blank(), date: draft.date };              // the day stays, for writing down several past expenses
  recordScreen();
  navigator.storage?.persist?.().catch(() => {});
  if (pay) return openBank(app, pay, amount);
  const when = day === today() ? '' : `, ${c.dayLabel(day, today()).toLowerCase()}`;
  say(`Đã lưu ${c.formatVnd(amount)}, ${c.categoryOf(store.get(), item.cat).name}${when}`, { label: 'Hoàn tác', action: () => {
    if (commit(s => ({ ...s, expenses: s.expenses.filter(e => e.id !== item.id) }))) { render(); say('Đã bỏ khoản vừa lưu.'); }
  } });
}
function remove() {
  const item = store.get().expenses.find(e => e.id === draft.id);
  if (!commit(s => ({ ...s, expenses: s.expenses.filter(e => e.id !== draft.id) }))) return;
  draft = blank(); go('lichsu');
  if (item) say(`Đã xóa ${c.formatVnd(item.amount)}`, { label: 'Hoàn tác', action: () => {
    if (commit(s => ({ ...s, expenses: [...s.expenses, item] }))) { render(); say('Đã khôi phục khoản chi.'); }
  } });
}

/* ---- Tháng ---- */
const monthName = m => `Tháng ${Number(m.slice(5))}` + (m.slice(0, 4) === today().slice(0, 4) ? '' : `/${m.slice(0, 4)}`);
const niceTop = n => { const step = 10 ** Math.floor(Math.log10(n)); return [1, 2, 4, 5, 10].find(k => k * step >= n) * step; };
function monthScreen() {
  const s = store.get(), now = today(), running = month === now.slice(0, 7), m = c.summarize(s, month, now);
  const gap = m.total - m.before, lastName = monthName(c.shiftMonth(month, -1)).toLowerCase();
  const compare = !m.before ? '' : `${gap === 0 ? 'Bằng' : `${gap > 0 ? 'Nhiều hơn' : 'Ít hơn'} ${c.formatVnd(Math.abs(gap))} so với`} ${running ? 'cùng kỳ ' : ''}${lastName}`;
  const budget = m.left === null ? (running ? '<div><a class="btn link" href="#caidat">Đặt ngân sách tháng</a></div>' : '') : `<div class="block">
    <div class="meter${m.left < 0 ? ' over' : ''}"><b style="width:${Math.min(100, m.total / s.budget * 100)}%"></b></div>
    <p>${m.left < 0 ? `<b>Vượt ngân sách ${c.formatVnd(-m.left)}</b>` : `<b>Còn ${c.formatVnd(m.left)}</b>`} <span class="muted">trên ${c.formatVnd(s.budget)}</span></p>
    ${m.perDay ? `<p class="muted">Khoảng ${c.formatVnd(Math.floor(m.perDay / 1000) * 1000)} mỗi ngày cho ${m.daysLeft} ngày còn lại, tính cả hôm nay.</p>` : ''}</div>`;
  const top = m.count ? niceTop(Math.max(...m.byDay)) : 0;
  view.innerHTML = `<div class="stack">
    <div class="month"><button data-do="prev" aria-label="Tháng trước">‹</button><h1>${monthName(month)}</h1><button data-do="next" aria-label="Tháng sau" ${running ? 'disabled' : ''}>›</button></div>
    <div><p class="muted">Đã chi</p><p class="hero">${c.formatVnd(m.total)}</p>${compare ? `<p class="muted">${compare}</p>` : ''}</div>
    ${budget}
    ${m.count ? `<section class="block"><h2>Theo ngày</h2><p class="muted" id="picked" aria-live="polite">Chạm vào một ngày để xem số tiền.</p>
      <div><div class="plot" tabindex="0" role="group" aria-label="Chi theo ngày. Dùng phím mũi tên trái, phải để xem từng ngày.">
        ${[1, .5].map(k => `<div class="line" style="bottom:${k * 100}%"><span>${c.formatShort(top * k)}</span></div>`).join('')}
        ${m.byDay.map(n => `<b style="height:${n / top * 100}%${n ? ';min-height:2px' : ''}"></b>`).join('')}</div>
      <div class="ticks" aria-hidden="true">${m.byDay.map((_, i) => `<span>${i === 0 || (i + 1) % 5 === 0 ? i + 1 : ''}</span>`).join('')}</div></div></section>
    <section class="block"><h2>Theo danh mục</h2><div>${m.byCategory.map(x => { const k = c.categoryOf(s, x.id); return `<button class="share" data-do="open-cat" data-cat="${esc(x.id)}"><i aria-hidden="true">${esc(k.icon)}</i><span>${esc(k.name)} <span class="muted">${x.share < .01 ? 'dưới 1' : Math.round(x.share * 100)}%</span></span><span class="amount">${c.formatVnd(x.total)}</span><span class="meter" style="grid-column:2/-1"><b style="width:${x.total / m.byCategory[0].total * 100}%"></b></span></button>`; }).join('')}</div></section>`
    : `<div class="empty"><p>${running ? 'Tháng này chưa có khoản chi nào.' : 'Không có khoản chi nào trong tháng này.'}</p>${running ? '<a class="btn main" href="#ghi" style="text-decoration:none">Ghi khoản đầu tiên</a>' : ''}</div>`}
  </div>`;
  const plot = $('.plot');
  if (!plot) return;
  const bars = [...plot.querySelectorAll('b')];
  let at = -1;
  const pick = i => {
    at = Math.max(0, Math.min(bars.length - 1, i));
    plot.classList.add('picked');
    bars.forEach((b, k) => b.classList.toggle('on', k === at));
    $('#picked').innerHTML = `${c.dayLabel(`${month}-${String(at + 1).padStart(2, '0')}`, now)}: <b>${c.formatVnd(m.byDay[at])}</b>`;
  };
  const point = e => { const r = plot.getBoundingClientRect(); pick(Math.floor((e.clientX - r.left) / r.width * bars.length)); };
  plot.addEventListener('pointerdown', point);
  plot.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons) point(e); });
  plot.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault(); pick(at + (e.key === 'ArrowRight' ? 1 : -1));
  });
}

/* ---- Lịch sử ---- */
function historyList() {
  const s = store.get(), days = c.history(s, filter), now = today();
  $('#days').innerHTML = days.length ? days.slice(0, shownDays).map(d => `<section class="group"><header><h2>${c.dayLabel(d.date, now)}</h2><span class="muted amount">${c.formatVnd(d.total)}</span></header>
    <div class="list">${d.items.map(e => { const k = c.categoryOf(s, e.cat); return `<button class="item" data-do="edit" data-id="${esc(e.id)}"><i aria-hidden="true">${esc(k.icon)}</i><span>${esc(e.note || k.name)}${e.note ? `<small>${esc(k.name)}</small>` : ''}</span><span class="amount">${c.formatVnd(e.amount)}</span></button>`; }).join('')}</div></section>`).join('')
    + (days.length > shownDays ? '<p class="empty"><button class="btn" data-do="more">Xem thêm ngày cũ hơn</button></p>' : '')
    : `<div class="empty"><p>${s.expenses.length ? 'Không có khoản nào khớp.' : 'Chưa có khoản chi nào.'}</p>${s.expenses.length ? '<button class="btn" data-do="clear">Bỏ lọc</button>' : '<a class="btn main" href="#ghi" style="text-decoration:none">Ghi khoản đầu tiên</a>'}</div>`;
}
function historyScreen() {
  view.innerHTML = `<div class="stack"><h1>Lịch sử</h1>
    <div class="filters"><input class="field" id="find" type="search" placeholder="Tìm ghi chú" aria-label="Tìm ghi chú" value="${esc(filter.text)}">
    <select class="field" id="only" aria-label="Lọc theo danh mục"><option value="">Mọi danh mục</option>${store.get().categories.map(x => `<option value="${esc(x.id)}" ${x.id === filter.cat ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
    <div id="days"></div></div>`;
  historyList();
}

/* ---- Cài đặt ---- */
function settingsScreen() {
  const s = store.get(), last = s.backupAt ? c.dayLabel(c.dayKey(new Date(s.backupAt)), today()).toLowerCase() : '';
  view.innerHTML = `<div class="stack"><div class="title"><h1>Cài đặt</h1><a class="btn link" href="huong-dan.html">Hướng dẫn</a></div>
    <section class="block"><h2>Ngân sách mỗi tháng</h2><p class="muted">${s.budget ? `Đang đặt ${c.formatVnd(s.budget)}.` : 'Chưa đặt. Có ngân sách thì app cho biết còn tiêu được bao nhiêu mỗi ngày.'}</p>
      <div><button class="btn" data-do="budget">${s.budget ? 'Đổi ngân sách' : 'Đặt ngân sách'}</button></div></section>
    <section class="block"><h2>Quét QR</h2><p class="muted">Quét mã có sẵn số tiền thì app mở thẳng màn hình chuyển khoản. Chỉ các app trong nhóm "Tự điền sẵn" làm được như vậy.</p>
      <label class="block"><span>App để trả tiền</span>${appSelect()}</label>
      <label class="check"><input type="checkbox" id="auto-scan" ${s.autoScan ? 'checked' : ''}> Mở app là quét luôn</label></section>
    ${inboxSection(s)}
    <section class="block"><h2>Quỹ đi chợ chung</h2><p class="muted">${s.fundKey ? 'Bấm Quỹ ở thanh dưới để mở quỹ của nhóm. Khoản chi trong sổ này không ai trong nhóm thấy.' : 'Nhóm bạn có quỹ đi chợ thì dán link mời vào đây để có nút mở quỹ ở thanh dưới.'}</p>
      <div><button class="btn" data-do="${s.fundKey ? 'fund-off">Bỏ nút Quỹ' : 'fund-on">Thêm nút Quỹ'}</button></div></section>
    <section class="block"><h2>Danh mục</h2><div class="list">${s.categories.map(x => `<button class="item" data-do="category" data-id="${esc(x.id)}"><i aria-hidden="true">${esc(x.icon)}</i><span>${esc(x.name)}</span><span class="muted">${x.hidden ? 'Đang ẩn' : 'Sửa'}</span></button>`).join('')}</div>
      <div><button class="btn" data-do="category" data-id="">Thêm danh mục</button></div></section>
    <section class="block"><h2>Sao lưu</h2><p class="muted">Dữ liệu chỉ nằm trên máy này. Mất máy, xóa app hoặc xóa dữ liệu trình duyệt là mất hết. Hãy cất file sao lưu vào Zalo, Drive hoặc iCloud.</p>
      <p class="muted">${last ? `Lần sao lưu gần nhất: ${last}.` : 'Chưa sao lưu lần nào.'}</p>
      <div class="actions"><button class="btn main" data-do="backup">Sao lưu</button><button class="btn" data-do="restore">Khôi phục từ file</button></div></section>
    <section class="block"><h2>Xem bằng Excel</h2><p class="muted">Xuất toàn bộ khoản chi ra file CSV. File này chỉ để xem, không dùng để khôi phục.</p>
      <div><button class="btn" data-do="csv">Xuất CSV</button></div></section>
    <input type="file" id="file" accept=".txt,.json,text/plain,application/json" hidden></div>`;
}
function openSheet(title, body, onSubmit) {
  sheet.innerHTML = `<form><h1 id="sheet-title">${title}</h1>${body}<div class="actions"><button class="btn main" type="submit">Lưu</button><button class="btn" type="button" data-do="close">Không lưu</button></div></form>`;
  $('form', sheet).onsubmit = e => { e.preventDefault(); if (onSubmit(new FormData(e.target)) !== false) sheet.close(); };
  sheet.showModal();
}
function budgetSheet() {
  const s = store.get(), digits = v => v.replace(/\D/g, '').slice(0, 6);
  openSheet('Ngân sách mỗi tháng', `<label>Số tiền, tính bằng nghìn đồng<input class="field" name="k" inputmode="numeric" autocomplete="off" value="${s.budget ? Math.round(s.budget / 1000) : ''}" placeholder="5000"></label><p class="muted" id="reads"></p>`, f => {
    const budget = Number(digits(f.get('k'))) * 1000;
    if (!commit(x => ({ ...x, budget }))) return false;
    render(); say(budget ? `Đã đặt ngân sách ${c.formatVnd(budget)}.` : 'Đã bỏ ngân sách.');
  });
  const input = $('input', sheet), tell = () => { input.value = digits(input.value); $('#reads').textContent = Number(input.value) ? `= ${c.formatVnd(input.value * 1000)}` : 'Để trống là không đặt ngân sách.'; };
  input.oninput = tell; tell();
}
function fundSheet() {
  openSheet('Thêm nút Quỹ', `<label>Link mời của nhóm<input class="field" name="link" autocomplete="off" required placeholder="Dán link vào đây"></label><p class="muted">Lấy link trong app Quỹ đi chợ: Cài đặt, Chép link.</p>`, f => {
    const fundKey = readInvite(f.get('link'));
    if (!fundKey) { say('Đây không phải link mời của Quỹ đi chợ. Chép lại cả link rồi dán.', { bad: true }); return false; }
    if (!commit(s => ({ ...s, fundKey }))) return false;
    render(); say('Đã thêm nút Quỹ ở thanh dưới.');
  });
}
function categorySheet(id) {
  const old = store.get().categories.find(x => x.id === id);
  openSheet(old ? 'Sửa danh mục' : 'Thêm danh mục', `<label>Tên<input class="field" name="name" maxlength="20" required autocomplete="off" value="${esc(old?.name ?? '')}"></label>
    <label>Biểu tượng, chọn từ bàn phím emoji<input class="field" name="icon" maxlength="12" autocomplete="off" value="${esc(old?.icon ?? '')}" placeholder="☕"></label>
    ${old ? `<label class="check"><input type="checkbox" name="hidden" ${old.hidden ? 'checked' : ''}> Ẩn khỏi màn hình Ghi</label>` : ''}`, f => {
    const name = f.get('name').trim(), hidden = f.get('hidden') === 'on';
    const icon = [...new Intl.Segmenter('vi').segment(f.get('icon').trim())][0]?.segment ?? '🏷️';
    if (!name) { say('Nhập tên danh mục.'); return false; }
    if (hidden && !store.get().categories.some(x => !x.hidden && x.id !== id)) { say('Phải còn ít nhất một danh mục hiện trên màn hình Ghi.', { bad: true }); return false; }
    const next = { id: old?.id ?? crypto.randomUUID(), name, icon, ...(hidden ? { hidden } : {}) };
    if (!commit(s => ({ ...s, categories: old ? s.categories.map(x => x.id === id ? next : x) : [...s.categories, next] }))) return false;
    if (hidden && draft.cat === id) draft.cat = '';
    render(); say(old ? 'Đã lưu danh mục.' : `Đã thêm danh mục ${name}.`);
  });
}

/* ---- hộp thư: payments the iPhone shortcut read from the MoMo screen ---- */
function inboxSection(s) {
  if (!INBOX) return '';
  if (!s.inboxKey) return `<section class="block"><h2>Tự ghi từ MoMo</h2><p class="muted">Trả bằng MoMo xong, gõ 2 lần vào lưng iPhone là khoản chi tự vào sổ. Chữ trên màn hình được gửi tới hộp thư trên mạng. Hộp thư chỉ giữ số tiền, nơi nhận và giờ, app lấy về thì xóa.</p><div><button class="btn" data-do="inbox-on">Bật tự ghi</button></div></section>`;
  return `<section class="block"><h2>Tự ghi từ MoMo</h2><p class="muted">Đang bật. Chép link, rồi làm theo hướng dẫn để cài trên iPhone. Chỉ cần cài một lần.</p>
    <div class="actions"><button class="btn main" data-do="inbox-copy">Chép link</button><a class="btn" href="huong-dan.html#momo">Xem hướng dẫn</a><button class="btn" data-do="inbox-off">Tắt tự ghi</button></div></section>`;
}
async function inboxOn() {
  const inboxKey = newKey();
  try { await openBox(inboxKey); } catch { return say('Không kết nối được hộp thư. Kiểm tra mạng rồi thử lại.', { bad: true }); }
  if (commit(s => ({ ...s, inboxKey }))) { render(); say('Đã bật. Giờ chép link và cài Phím tắt.'); }
}
async function inboxOff() {
  await fetchInbox();                                    // nothing that already arrived gets lost
  try { await closeBox(store.get().inboxKey); } catch { return say('Không kết nối được hộp thư. Kiểm tra mạng rồi thử lại.', { bad: true }); }
  if (commit(s => ({ ...s, inboxKey: '' }))) { render(); say('Đã tắt. Link trong Phím tắt không còn dùng được.'); }
}
let fetching = false;
async function fetchInbox() {
  const key = store.get().inboxKey;
  if (!INBOX || !key || fetching || !navigator.onLine) return;
  fetching = true;
  try {
    const items = await waitingItems(key);
    let added = 0;
    if (items.length && commit(s => { const r = c.takeItems(s, items); added = r.added; return r.state; })) {
      if (added && !sheet.open && !document.activeElement?.matches('input, select')) render();
      if (added) say(`Đã thêm ${added} khoản từ MoMo.`);
      await markDone(key, items.map(x => x.id));         // only after they are safely in the book
    }
  } catch { /* no network: they wait for the next time */ }
  finally { fetching = false; }
}

/* ---- files ---- */
// Phones hand the file to another app; elsewhere it is downloaded. False when the person backs out.
async function giveFile(name, text, type) {
  const file = new File([text], name, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}
async function backup() {                                // .txt, since phones refuse to share .json
  if (!store.get().expenses.length) return say('Chưa có khoản chi nào để sao lưu.');
  if (!await giveFile(`chi-tieu-${today()}.txt`, c.makeBackup(store.get()), 'text/plain')) return;
  if (commit(s => ({ ...s, backupAt: Date.now() }))) { render(); say('Đã tạo file sao lưu. Nhớ cất ở nơi khác máy này.'); }
}
async function restore(file) {
  const before = store.get();
  let found, added;
  try { found = c.readBackup(await file.text()); }
  catch (e) { return say(e.message, { bad: true }); }
  if (!commit(s => { const r = c.mergeBackup(s, found); added = r.added; return r.state; })) return;
  render(); if (!added) return say('Mọi khoản trong file đã có sẵn trên máy.');
  const kept = new Set(before.expenses.map(e => e.id)), came = new Set(found.expenses.map(e => e.id).filter(id => !kept.has(id)));
  say(`Đã khôi phục ${added} khoản chi.`, { label: 'Hoàn tác', action: () => {
    if (commit(s => ({ ...s, expenses: s.expenses.filter(e => !came.has(e.id)), categories: before.categories, budget: before.budget }))) { render(); say('Đã bỏ các khoản vừa khôi phục.'); }
  } });
}

/* ---- moving around ---- */
const screens = { ghi: recordScreen, thang: monthScreen, lichsu: historyScreen, caidat: settingsScreen };
const here = () => Object.hasOwn(screens, location.hash.slice(1)) ? location.hash.slice(1) : 'ghi';
const go = name => { if (here() === name) render(); else location.hash = name; };
function render() {
  for (const a of document.querySelectorAll('nav a')) a.hash === '#' + here() ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  const { fundKey } = store.get(), fund = $('#fund');
  fund.hidden = !fundKey; if (fundKey) fund.href = fundLink(fundKey); else fund.removeAttribute('href');
  screens[here()]();
}
const actions = {
  toast: () => { const run = toastAction; toastAction = null; toast.className = ''; run?.(); },
  save, delete: remove, backup, scan: openScanner, 'scan-close': closeScanner, 'scan-picture': () => $('#picture').click(),
  'no-pay': () => { draft.pay = null; recordScreen(); },
  'paid-as': el => {
    const { id, cat } = el.dataset, item = store.get().expenses.find(e => e.id === id);
    if (commit(s => ({ ...s, pending: s.pending === id ? '' : s.pending, expenses: s.expenses.map(e => e.id === id ? { ...e, cat, ask: undefined } : e) }))) { render(); say(`Đã lưu ${c.formatVnd(item.amount)}, ${c.categoryOf(store.get(), cat).name}`); }
  },
  paid: () => { if (commit(s => ({ ...s, pending: '' }))) render(); },
  unpaid: el => { const { id } = el.dataset; if (commit(s => ({ ...s, pending: s.pending === id ? '' : s.pending, expenses: s.expenses.filter(e => e.id !== id) }))) { render(); say('Đã bỏ khoản này.'); } },
  'inbox-on': inboxOn, 'inbox-off': inboxOff,
  'inbox-copy': async () => { try { await navigator.clipboard.writeText(await sendAddress(store.get().inboxKey)); say('Đã chép link. Dán vào tác vụ Lấy nội dung của URL.'); } catch { say('Không chép được link. Thử lại lần nữa.', { bad: true }); } },
  budget: budgetSheet, 'fund-on': fundSheet,
  'fund-off': () => { const { fundKey } = store.get(); if (commit(s => ({ ...s, fundKey: '' }))) { render(); say('Đã bỏ nút Quỹ. Quỹ của nhóm vẫn còn.', { label: 'Hoàn tác', action: () => { if (commit(s => ({ ...s, fundKey }))) render(); } }); } },
  cancel: () => { draft = blank(); go('lichsu'); },
  snooze: () => { if (commit(s => ({ ...s, snoozeUntil: Date.now() + 7 * 86400000 }))) render(); },
  install: async () => { const p = installPrompt; installPrompt = null; await p?.prompt(); render(); },
  prev: () => { month = c.shiftMonth(month, -1); render(); },
  next: () => { month = c.shiftMonth(month, 1); render(); },
  'open-cat': el => { filter = { text: '', cat: el.dataset.cat }; go('lichsu'); },
  more: () => { shownDays += 60; historyList(); },
  clear: () => { filter = { text: '', cat: '' }; render(); },
  edit: el => {
    const e = store.get().expenses.find(x => x.id === el.dataset.id);
    if (e) { draft = { id: e.id, entry: c.amountToEntry(e.amount), cat: e.cat, note: e.note, date: e.date }; go('ghi'); }
  },
  category: el => categorySheet(el.dataset.id),
  close: () => sheet.close(),
  csv: () => store.get().expenses.length ? giveFile(`chi-tieu-${today()}.csv`, c.toCsv(store.get()), 'text/csv') : say('Chưa có khoản chi nào để xuất.'),
  restore: () => $('#file').click(),
};
const press = key => { draft.entry = c.pressKey(draft.entry, key); paintBill(); };

document.addEventListener('click', e => {
  const el = e.target.closest('[data-do], [data-key], .cat, .day input');
  if (!el) return;
  if (el.dataset.key) press(el.dataset.key);
  else if (el.matches('.cat')) { draft.cat = el.dataset.cat; paintBill(); }
  else if (el.matches('.day input')) { try { el.showPicker(); } catch { /* the browser opens it itself */ } }
  else actions[el.dataset.do]?.(el);
});
view.addEventListener('input', e => {
  if (e.target.id === 'note') draft.note = e.target.value;
  if (e.target.id === 'find') { filter.text = e.target.value; historyList(); }
});
view.addEventListener('change', e => {
  if (e.target.id === 'pay-app') { const payApp = e.target.value; if (commit(s => ({ ...s, payApp }))) render(); }
  if (e.target.id === 'auto-scan') { const autoScan = e.target.checked; if (!commit(s => ({ ...s, autoScan }))) render(); }
  if (e.target.id === 'only') { filter.cat = e.target.value; historyList(); }
  if (e.target.matches('.day input')) {
    const day = e.target.value;
    if (day && day < '2000') { e.target.value = draft.date ?? today(); return say('Năm chưa đúng. Chọn lại ngày.'); }
    if (day > today()) say('Chưa tới ngày đó. Chọn hôm nay hoặc một ngày đã qua.');
    draft.date = !day || day >= today() ? null : day;
    e.target.value = draft.date ?? today(); paintDay();
  }
  if (e.target.id === 'file' && e.target.files[0]) { restore(e.target.files[0]); e.target.value = ''; }
});
$('#picture').addEventListener('change', e => { if (e.target.files[0]) scanFile(e.target.files[0]); e.target.value = ''; });
scanner.addEventListener('close', closeScanner);
document.addEventListener('keydown', e => {              // a real keyboard works too
  if (here() !== 'ghi' || sheet.open || scanner.open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.id === 'note') { if (e.key === 'Enter' && !e.isComposing) e.target.blur(); return; }
  if (e.target.matches('input, select')) return;
  if (/^[0-9,]$/.test(e.key)) press(e.key);
  else if (e.key === 'Backspace') press('back');
  else if (e.key === 'Enter' && !e.target.closest('button, a')) save();
});
addEventListener('hashchange', () => {
  if (here() !== 'ghi' && draft.id) draft = blank();     // leaving an edit drops it
  render(); view.scrollTop = 0; view.focus({ preventScroll: true });
});
addEventListener('storage', e => { if (e.key === KEY) { store.reload(); render(); } });
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; if (here() === 'ghi' && !draft.entry) render(); });
let lastDay = today();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return closeScanner();
  if (!draft.id && !draft.entry) draft.date = null;      // coming back later means today again
  if (lastDay !== today()) { if (month === lastDay.slice(0, 7)) month = today().slice(0, 7); lastDay = today(); }
  if (!sheet.open && document.activeElement?.id !== 'find') render();
  fetchInbox();
});

try { store = createStore(localStorage); } catch { /* storage is blocked */ }
if (store) {
  render();
  if (store.get().autoScan && here() === 'ghi' && !store.get().expenses.some(e => e.id === store.get().pending || e.ask)) openScanner();
  fetchInbox();
  addEventListener('online', fetchInbox);
}
else view.innerHTML = '<div class="empty"><p>Trình duyệt đang chặn việc lưu dữ liệu nên app không chạy được. Hãy tắt chế độ ẩn danh hoặc cho phép trang này lưu dữ liệu, rồi mở lại.</p></div>';
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
