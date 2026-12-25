// Ties the screens together: what is open, what a tap does, what is written. Rules live in core.js and budget.js, screens in views.js, storage in store.js.
import * as c from './core.js';
import * as b from './budget.js';
import * as v from './views.js';
import { createStore, KEY } from './store.js';
import { INBOX, closeBox, markDone, newKey, openBox, sendAddress, waitingItems } from './inbox.js';
import { fundLink, readInvite } from './fund-link.js';
import { chooseApps, payApps, payLink, readQr, shownApps } from './pay.js';

const $ = (q, root = document) => root.querySelector(q);
const { esc } = v, { money } = b;
const view = $('#view'), toast = $('#toast'), sheet = $('#sheet');
const today = () => c.dayKey(new Date());

const blank = (more = {}) => ({ id: null, entry: '', cat: '', note: '', date: null, pay: null, old: 0, ...more });      // date null: today, whatever day that is by then
let store, draft = blank(), filter = { text: '', cat: '' }, shownDays = 60, installPrompt = null, before = '';
// What is open on the other screens and not written yet.
let period = '', split = null, limits = null, source = '', cal = { month: '', day: '' }, start = null, markDay = 5;

/* ---- messages ---- */
let toastTimer, toastAction;
function say(text, { bad = false, label = '', action = null } = {}) {
  toastAction = action;
  toast.className = 'show' + (bad ? ' bad' : '');
  if (action) delete toast.dataset.do; else toast.dataset.do = 'toast';      // a message without a button goes away at a tap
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
  const list = [], s = store.get(), asked = s.expenses.filter(e => e.ask).sort((x, y) => x.at - y.at), waiting = s.expenses.find(e => e.id === s.pending) ?? asked[0], id = waiting && esc(waiting.id);
  if (waiting) list.push(waiting.ask
    ? `<p>${waiting.from ? 'MoMo: đã' : 'Đã'} trả <b>${money(waiting.amount)}</b>${waiting.from && waiting.note ? ` tới ${esc(waiting.note)}` : ''}. Lấy từ quỹ nào?${asked.length > 1 ? ` <span class="muted">Còn ${asked.length} khoản cần chọn.</span>` : ''}</p><div class="chips">${s.categories.filter(x => !x.hidden).map(x => `<button class="chip" data-do="paid-as" data-id="${id}" data-cat="${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div><div class="row"><button class="btn link low" data-do="unpaid" data-id="${id}">${waiting.from ? 'Không phải khoản chi, bỏ' : 'Chưa trả, bỏ khoản này'}</button></div>`
    : `<p>Đã trả <b>${money(waiting.amount)}</b> chưa? Đã ghi vào quỹ ${esc(c.categoryOf(s, waiting.cat).name)}.</p><div class="row"><button class="btn link" data-do="paid">Đã trả</button><button class="btn link low" data-do="unpaid" data-id="${id}">Chưa trả, bỏ khoản này</button></div>`);
  if (store.damaged) list.push(`<p>Không đọc được dữ liệu cũ trên máy. Bản gốc vẫn được giữ lại. Nếu có file sao lưu, hãy khôi phục trong <a href="#caidat">Cài đặt</a>.</p>`);
  if (insideOtherApp) list.push(`<p><b>Mở bằng ${iphone ? 'Safari' : 'Chrome'} trước khi ghi.</b> Bạn đang xem trong một app khác, những gì ghi ở đây sẽ không có trong app sau khi cài.</p>`);
  else if (iphone && !installed) list.push(`<p><b>Cài app trước khi ghi.</b> Trong Safari, bấm Chia sẻ, chọn Thêm vào MH chính, rồi mở app từ màn hình chính. Những gì ghi ở đây sẽ không có trong app sau khi cài.</p>`);
  else if (installPrompt) list.push(`<p>Đưa app ra màn hình chính để mở nhanh hơn.</p><div class="row"><button class="btn link" data-do="install">Cài app</button></div>`);
  if (c.needsBackup(s, Date.now())) list.push(`<p>${s.backupAt ? 'Đã hơn 30 ngày chưa sao lưu.' : 'Sổ chưa được sao lưu lần nào.'} Mất máy là mất dữ liệu.</p><div class="row"><button class="btn link" data-do="backup">Sao lưu ngay</button><button class="btn link" data-do="snooze">Để tuần sau</button></div>`);
  return list.slice(0, 1).map(html => `<div class="notice">${html}</div>`).join('');       // one at a time, most important first
}

/* ---- Thêm khoản chi ---- */
const showDay = day => day.split('-').reverse().join('/');
const amountOf = () => Number(draft.entry), dayOf = () => draft.date ?? today();
const tooSmall = () => amountOf() > 0 && amountOf() < 1000 && amountOf() !== draft.old;      // nothing costs less than 1.000 đ: the zeros are missing
function paintSum() {                                    // changes in place, so quick typing never loses a tap
  const s = store.get(), amount = amountOf(), line = $('.effect'), name = c.categoryOf(s, draft.cat).name;
  $('.sum').textContent = money(amount); $('.sum').classList.toggle('long', amount >= 1e8);
  const f = draft.cat ? b.after(s, { id: draft.id, cat: draft.cat, amount, date: dayOf() }) : null;
  line.className = 'effect ' + (f?.state ?? '');
  line.textContent = tooSmall() ? `Bấm 000 để thành ${money(amount * 1000)}` : !f ? (amount ? 'Chọn quỹ để ghi' : 'Nhập số tiền') : !f.limit ? `Quỹ ${name} chưa đặt hạn mức` : f.left < 0 ? `Quỹ ${name} sẽ vượt ${money(-f.left)}` : `Quỹ ${name} sẽ còn ${money(f.left)}${f.state === 'near' ? ', sắp chạm' : ''}`;
  for (const x of view.querySelectorAll('.cat')) x.setAttribute('aria-pressed', x.dataset.cat === draft.cat);
  $('.save').classList.toggle('off', !amount || tooSmall()); $('.save').classList.toggle('main', !!amount && !tooSmall());
}
function paintFunds() {
  const s = store.get(), funds = new Map(b.fundsOf(s, b.periodOf(dayOf(), s.startDay)).map(f => [f.id, f]));
  $('#funds').innerHTML = s.categories.filter(x => !x.hidden || x.id === draft.cat).map(x => { const f = funds.get(x.id); return `<button class="cat" data-cat="${esc(x.id)}">${esc(x.name)}<small>${!f?.limit ? (f?.spent ? 'đã chi ' + b.brief(f.spent) : 'chưa có hạn mức') : f.left < 0 ? 'vượt ' + money(-f.left) : 'còn ' + money(f.left)}</small></button>`; }).join('');
  $('.day .field').textContent = showDay(dayOf()); paintSum();
}
function recordScreen() {
  const key = (k, label = k) => `<button data-key="${k}">${label}</button>`;
  view.innerHTML = `<div class="record${draft.pay ? ' paying' : ''}"><div class="top"><div class="bar"><h1>${draft.id ? 'Sửa khoản chi' : 'Thêm khoản chi'}</h1>${draft.id ? '<button class="pill soft low" data-do="delete">Xóa</button>' : draft.pay ? '' : `<button class="pill soft" data-do="scan">${v.icon('scan')}Quét QR</button>`}<button class="round" data-do="back" aria-label="Đóng">${v.icon('close')}</button></div></div>
    ${draft.pay ? payStrip() : ''}
    <div class="sum-box" aria-live="polite"><output class="sum" aria-label="Số tiền"></output><p class="effect"></p></div>
    <div class="cats"><h2>Lấy từ quỹ</h2><div class="tabs" id="funds" role="group" aria-label="Lấy từ quỹ"></div></div>
    <div class="note-row"><label><span>Ghi chú</span><input class="field" id="note" maxlength="120" placeholder="Ví dụ: Ăn trưa" aria-label="Ghi chú" autocomplete="off" enterkeyhint="done" value="${esc(draft.note)}"></label><label class="day"><span>Ngày</span><span class="field"></span><input type="date" aria-label="Ngày chi" max="${today()}" value="${dayOf()}"></label></div>
    <div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '000', 0].map(k => key(k)).join('')}<button data-key="back" aria-label="Xóa một số">${v.icon('del')}</button></div>
    <div class="foot"><button class="btn save" data-do="save">${draft.id ? 'Lưu thay đổi' : draft.pay ? 'Ghi và trả tiền' : 'Ghi khoản chi'}</button></div></div>`;
  paintFunds();
}
/* ---- trả bằng QR: the expense is written first, then the bank app opens ---- */
const appOf = id => payApps(iphone).find(a => a.id === id);
const payeeKey = pay => `${pay.code}:${pay.account}`;
function appSelect() {
  const option = a => `<option value="${a.id}" ${a.id === store.get().payApp ? 'selected' : ''}>${esc(a.name)}</option>`, apps = shownApps(payApps(iphone), store.get().myApps);
  const group = (label, list) => list.length ? `<optgroup label="${label}">${list.map(option).join('')}</optgroup>` : '';
  return `<select class="field" id="pay-app" aria-label="App để trả tiền"><option value="">Chọn app</option>${group('Tự điền sẵn', apps.filter(a => a.fills))}${group('Phải dán số tài khoản', apps.filter(a => !a.fills))}<option value="edit">Sửa danh sách này…</option></select>`;
}
function banksSheet() {
  const all = payApps(iphone), mine = store.get().myApps, group = (label, list) => `<fieldset><legend>${label}</legend>${list.map(a => `<label class="check"><input type="checkbox" name="app" value="${a.id}" ${mine.includes(a.id) ? 'checked' : ''}> ${esc(a.name)}</label>`).join('')}</fieldset>`;
  openSheet('Ngân hàng bạn xài', `<p class="muted">Ô chọn app chỉ hiện những app được đánh dấu. Không đánh dấu app nào thì hiện hết.</p><div class="pick">${group('Tự điền sẵn', all.filter(a => a.fills))}${group('Phải dán số tài khoản', all.filter(a => !a.fills))}</div>`, f => {
    const chosen = f.getAll('app');
    if (!commit(s => ({ ...s, ...chooseApps(chosen, s.payApp) }))) return false;
    render(); say(chosen.length ? `Đã lưu ${chosen.length} app.` : 'Đang hiện tất cả các app.');
  });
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
  draft = { ...draft, pay: code.payee && { ...code.payee, purpose: code.purpose }, entry: code.amount ? String(code.amount) : draft.entry, cat: draft.cat || known?.cat || '', note: draft.note || known?.note || code.name.slice(0, 120) };
  recordScreen();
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


function save(sure = false) {
  const amount = amountOf(), pay = draft.pay, app = pay && appOf(store.get().payApp), s = store.get();
  if (!amount) return say('Nhập số tiền trước.');
  if (tooSmall()) return say(`${money(amount)} thì nhỏ quá. Bấm 000 để thành ${money(amount * 1000)}.`);
  if (!draft.cat && !pay) return say('Chọn quỹ trước khi ghi.');
  if (pay && !app) return say('Chọn app để trả tiền trước.');
  const editing = draft.id, day = dayOf(), fields = { amount, cat: draft.cat || c.spareCategory(s), note: draft.note.trim(), date: day }, f = b.after(s, { id: editing, ...fields });
  if (draft.cat && f.state === 'over' && sure !== true && s.categories.find(x => x.id === draft.cat)?.rule === 'ask')
    return openSheet('Vượt hạn mức', `<p>Ghi khoản này thì quỹ ${esc(c.categoryOf(s, draft.cat).name)} vượt <b>${money(-f.left)}</b>.</p>`, () => { save(true); }, 'Vẫn ghi', 'Xem lại');
  const item = { id: editing ?? crypto.randomUUID(), at: Date.now(), ...fields, ...(pay ? { payee: payeeKey(pay) } : {}), ...(draft.cat ? {} : { ask: true }) };
  if (!commit(x => ({ ...x, expenses: editing ? x.expenses.map(e => e.id === editing ? { ...e, ...fields, ask: undefined } : e) : [...x.expenses, item], ...(pay ? { pending: item.id } : {}) }))) return;
  if (editing) { back(); return say('Đã lưu thay đổi.'); }
  navigator.storage?.persist?.().catch(() => {});
  go('tong-quan');
  if (pay) return openBank(app, pay, amount);
  const when = day === today() ? '' : `, ${c.dayLabel(day, today()).toLowerCase()}`, name = c.categoryOf(store.get(), item.cat).name;
  say(`Đã ghi ${money(amount)}, ${name}${when}${f.state === 'over' ? `. Quỹ vượt ${money(-f.left)}` : f.state === 'near' ? '. Quỹ sắp chạm hạn mức' : ''}`, { label: 'Hoàn tác', action: () => {
    if (commit(x => ({ ...x, expenses: x.expenses.filter(e => e.id !== item.id) }))) { render(); say('Đã bỏ khoản vừa ghi.'); }
  } });
}
function remove() {
  const item = store.get().expenses.find(e => e.id === draft.id);
  if (!commit(s => ({ ...s, expenses: s.expenses.filter(e => e.id !== draft.id) }))) return;
  back();
  if (item) say(`Đã xóa ${money(item.amount)}`, { label: 'Hoàn tác', action: () => {
    if (commit(s => ({ ...s, expenses: [...s.expenses, item] }))) { render(); say('Đã khôi phục khoản chi.'); }
  } });
}

/* ---- Giao dịch ---- */
function historyList() { const { sum, html } = v.historyDays(store.get(), filter, shownDays, today()); $('#range').innerHTML = sum; $('#days').innerHTML = html; }
function historyScreen() { view.innerHTML = v.historyScreen(store.get(), filter); historyList(); }

/* ---- Chia quỹ ---- */
function openSplit(p) {
  const s = store.get(), { income, save: kept } = b.planOf(s, p);
  split = { p, income, save: kept, saved: false, touched: false, limits: Object.fromEntries(s.categories.filter(x => !x.hidden).map(x => [x.id, b.limitOf(s, p, x.id)])) };
}
function splitScreen() { if (!split) openSplit(v.nextPlan(store.get(), today())); view.innerHTML = v.splitScreen(store.get(), split, today(), split.saved); }
const setShare = (id, n) => { split = { ...split, saved: false, touched: true, ...(id ? { limits: { ...split.limits, [id]: n } } : { save: n }) }; render(); };
function moneySheet(title, now, done) {
  const digits = t => t.replace(/\D/g, '').slice(0, 9);
  openSheet(title, `<label>Số tiền, tính bằng đồng<input class="field" name="n" inputmode="numeric" autocomplete="off" value="${now ? c.groupDigits(now) : ''}" placeholder="0"></label>`, f => done(Number(digits(f.get('n')))), 'Xong');
  const input = $('input', sheet); input.oninput = () => { const n = Number(digits(input.value)); input.value = n ? c.groupDigits(n) : ''; }; input.select();
}
function saveSplit() {
  const { p, income, save: kept, limits: parts } = split, rest = v.splitRest(store.get(), split);
  if (!income) return actions.income();
  if (rest) return say(rest > 0 ? `Còn ${money(rest)} chưa chia. Không biết để đâu thì cho vào Để dành.` : `Đã chia quá ${money(-rest)}. Bớt lại ở một quỹ.`);
  if (commit(s => b.setPlan(s, p, { income, save: kept, limits: parts }))) { split = { ...split, saved: true, touched: false }; limits = null; render(); }
}

/* ---- Hạn mức ---- */
const thisPeriod = () => b.periodOf(today(), store.get().startDay);
function openLimits(open = '') {
  const s = store.get(), funds = new Map(b.fundsOf(s, thisPeriod()).map(f => [f.id, f])), stock = new Set(c.CATEGORIES.map(x => x.id));
  const items = s.categories.filter(x => !x.hidden).map(x => ({ id: x.id, name: x.name, limit: funds.get(x.id).limit, was: funds.get(x.id).limit, spent: funds.get(x.id).spent, alert: x.alert ?? 80, rule: x.rule ?? 'remind', custom: !stock.has(x.id) }));
  limits = { items, open: open || items.find(x => x.limit && x.spent >= x.limit * x.alert / 100)?.id || items[0]?.id, saved: false, touched: false };
}
function limitsScreen() { if (!limits) openLimits(); view.innerHTML = v.limitsScreen(limits.items, b.planOf(store.get(), thisPeriod()), limits.open, limits.saved); }
const touchLimits = (items, more = {}) => { limits = { ...limits, saved: false, touched: true, items, ...more }; };
const changeLimit = more => touchLimits(limits.items.map(x => x.id === limits.open ? { ...x, ...more } : x));
function typeLimit(input) {                              // the rest of the screen follows without touching the field that is being typed in
  const limit = Number(input.value.replace(/\D/g, '').slice(0, 9)), tail = input.value.length - input.selectionStart; changeLimit({ limit });
  input.value = c.groupDigits(limit); const at = Math.max(0, input.value.length - tail); input.setSelectionRange(at, at);
  const t = v.limitTotals(limits.items, b.planOf(store.get(), thisPeriod())), save = $('[data-do=limit-save]');
  $('#limit-total').textContent = t.total; $('#limit-note').textContent = t.note; $('#limit-note').classList.toggle('over-ink', t.over);
  input.closest('.limit').firstElementChild.innerHTML = v.limitHead(limits.items.find(x => x.id === limits.open)); save.className = 'btn main'; save.textContent = 'Lưu hạn mức';
}
function saveLimits() {
  const { items } = limits, have = new Map(items.map(x => [x.id, x]));
  if (!items.length) return say('Phải còn ít nhất một mục.', { bad: true });
  const done = commit(s => {
    const known = new Set(s.categories.map(x => x.id)), used = new Set(s.expenses.map(e => e.cat));
    const categories = s.categories.filter(x => x.hidden || have.has(x.id) || used.has(x.id)).map(x => { const y = have.get(x.id); return y ? { ...x, alert: y.alert, rule: y.rule } : { ...x, hidden: true }; });
    for (const x of items) if (!known.has(x.id)) categories.push({ id: x.id, name: x.name, icon: '🏷️', alert: x.alert, rule: x.rule });
    const changed = items.filter(x => x.limit !== x.was);
    return changed.length ? b.setLimits({ ...s, categories }, thisPeriod(), Object.fromEntries(changed.map(x => [x.id, x.limit]))) : { ...s, categories };
  });
  if (!done) return;
  const { open } = limits; openLimits(open); limits.saved = true; split = null; render();
}

/* ---- Lịch ---- */
function calScreen(tab) {
  const s = store.get();
  if (tab === 'ky') { start ??= { day: s.startDay, side: 'from', saved: false }; view.innerHTML = v.periodScreen(s, start.day, start.side, today(), start.saved); }
  else if (tab === 'moc') view.innerHTML = v.marksScreen(s, markDay, today());
  else { if (!cal.month) cal = { month: today().slice(0, 7), day: today() }; view.innerHTML = v.calendarScreen(s, cal.month, cal.day, today()); }
}

/* ---- Cài đặt ---- */
function settingsScreen() {
  const s = store.get(), last = s.backupAt ? c.dayLabel(c.dayKey(new Date(s.backupAt)), today()).toLowerCase() : '', { income } = b.planOf(s, thisPeriod());
  view.innerHTML = `<div class="page"><div class="head">${v.backBar('Cài đặt', '<a class="pill" href="huong-dan.html">Hướng dẫn</a>')}</div><div class="pad set">
    <section class="block"><h2>Tiền mỗi kỳ</h2><div class="list"><a class="item" href="#chia-quy"><span>Thu nhập và chia quỹ</span><span class="muted">${income ? money(income) : 'Chưa nhập'}</span></a><a class="item" href="#han-muc"><span>Hạn mức từng mục</span><span class="muted">Sửa</span></a><a class="item" href="#lich-ky"><span>Kỳ chi tiêu</span><span class="muted">${s.startDay === 1 ? 'Từ ngày 1' : `Từ ngày ${s.startDay}`}</span></a></div></section>
    <section class="block"><h2>Quét QR</h2><p class="muted">Quét mã có sẵn số tiền thì app mở thẳng màn hình chuyển khoản. Chỉ các app trong nhóm "Tự điền sẵn" làm được như vậy.</p>
      <div class="list"><button class="item" data-do="banks"><span>Ngân hàng bạn xài</span><span class="muted">${s.myApps.length ? `${s.myApps.length} app` : 'Tất cả'}</span></button></div>
      <label class="block"><span>App để trả tiền</span>${appSelect()}</label>
      <label class="check"><input type="checkbox" id="auto-scan" ${s.autoScan ? 'checked' : ''}> Mở app là quét luôn</label></section>
    ${inboxSection(s)}
    <section class="block"><h2>Quỹ đi chợ chung</h2><p class="muted">${s.fundKey ? 'Bấm Quỹ đi chợ chung ở màn Tổng quan để mở quỹ của nhóm. Khoản chi trong sổ này không ai trong nhóm thấy.' : 'Nhóm bạn có quỹ đi chợ thì dán link mời vào đây để có nút mở quỹ ở màn Tổng quan.'}</p>
      <div><button class="btn" data-do="${s.fundKey ? 'fund-off">Bỏ nút Quỹ' : 'fund-on">Thêm nút Quỹ'}</button></div></section>
    <section class="block"><h2>Tên các quỹ</h2><div class="list">${s.categories.map(x => `<button class="item" data-do="category" data-id="${esc(x.id)}"><span>${esc(x.name)}</span><span class="muted">${x.hidden ? 'Đang ẩn' : 'Sửa'}</span></button>`).join('')}</div>
      <div><button class="btn" data-do="category" data-id="">Thêm quỹ</button></div></section>
    <section class="block"><h2>Sao lưu</h2><p class="muted">Dữ liệu chỉ nằm trên máy này. Mất máy, xóa app hoặc xóa dữ liệu trình duyệt là mất hết. Hãy cất file sao lưu vào Zalo, Drive hoặc iCloud.</p>
      <p class="muted">${last ? `Lần sao lưu gần nhất: ${last}.` : 'Chưa sao lưu lần nào.'}</p>
      <div class="actions"><button class="btn main" data-do="backup">Sao lưu</button><button class="btn" data-do="restore">Khôi phục từ file</button></div></section>
    <section class="block"><h2>Xem bằng Excel</h2><p class="muted">Xuất toàn bộ khoản chi ra file CSV. File này chỉ để xem, không dùng để khôi phục.</p>
      <div><button class="btn" data-do="csv">Xuất CSV</button></div></section>
    <input type="file" id="file" accept=".txt,.json,text/plain,application/json" hidden></div></div>`;
}
function openSheet(title, body, onSubmit, yes = 'Lưu', no = 'Không lưu') {
  sheet.innerHTML = `<form><h1 id="sheet-title">${title}</h1>${body}<div class="actions"><button class="btn main" type="submit">${yes}</button><button class="btn" type="button" data-do="close">${no}</button></div></form>`;
  $('form', sheet).onsubmit = e => { e.preventDefault(); if (onSubmit(new FormData(e.target)) !== false) sheet.close(); };
  sheet.showModal();
}
function fundSheet() {
  openSheet('Thêm nút Quỹ', `<label>Link mời của nhóm<input class="field" name="link" autocomplete="off" required placeholder="Dán link vào đây"></label><p class="muted">Lấy link trong app Quỹ đi chợ: Cài đặt, Chép link.</p>`, f => {
    const fundKey = readInvite(f.get('link'));
    if (!fundKey) { say('Đây không phải link mời của Quỹ đi chợ. Chép lại cả link rồi dán.', { bad: true }); return false; }
    if (!commit(s => ({ ...s, fundKey }))) return false;
    render(); say('Đã thêm nút Quỹ ở màn Tổng quan.');
  });
}
function categorySheet(id) {
  const old = store.get().categories.find(x => x.id === id);
  openSheet(old ? 'Sửa quỹ' : 'Thêm quỹ', `<label>Tên<input class="field" name="name" maxlength="20" required autocomplete="off" value="${esc(old?.name ?? '')}"></label>${old ? `<label class="check"><input type="checkbox" name="hidden" ${old.hidden ? 'checked' : ''}> Ẩn quỹ này</label>` : ''}`, f => {
    const name = f.get('name').trim(), hidden = f.get('hidden') === 'on';
    if (!name) { say('Nhập tên quỹ.'); return false; }
    if (hidden && !store.get().categories.some(x => !x.hidden && x.id !== id)) { say('Phải còn ít nhất một quỹ không ẩn.', { bad: true }); return false; }
    const { hidden: _, ...rest } = old ?? { id: crypto.randomUUID(), icon: '🏷️' }, next = { ...rest, name, ...(hidden ? { hidden } : {}) };
    if (!commit(s => ({ ...s, categories: old ? s.categories.map(x => x.id === id ? next : x) : [...s.categories, next] }))) return false;
    if (hidden && draft.cat === id) draft.cat = '';
    render(); say(old ? 'Đã lưu quỹ.' : `Đã thêm quỹ ${name}.`);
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
    if (commit(s => ({ ...s, expenses: s.expenses.filter(e => !came.has(e.id)), ...Object.fromEntries(['categories', 'budget', 'plans', 'moves', 'marks', 'startDay'].map(k => [k, before[k]])) }))) { render(); say('Đã bỏ các khoản vừa khôi phục.'); }
  } });
}

/* ---- moving around ---- */
const screens = {
  'tong-quan': () => { const top = view.scrollTop, { fundKey } = store.get(); view.innerHTML = v.overviewScreen(store.get(), today(), notices(), fundKey && fundLink(fundKey)); view.scrollTop = top; },
  them: recordScreen, 'giao-dich': historyScreen, 'chia-quy': splitScreen, 'han-muc': limitsScreen, caidat: settingsScreen,
  'bao-cao': () => { view.innerHTML = v.reportScreen(store.get(), period ||= thisPeriod(), today()); },
  lich: () => calScreen(''), 'lich-ky': () => calScreen('ky'), 'lich-moc': () => calScreen('moc'),
};
const OLD = { ghi: 'them', thang: 'bao-cao', lichsu: 'giao-dich' }, MAIN = ['tong-quan', 'giao-dich', 'bao-cao'];
// A screen, or a screen of one fund: quy-an, bu-an, han-muc-an.
function where(hash = location.hash.slice(1)) {
  if (Object.hasOwn(OLD, hash)) return { name: OLD[hash] };
  if (Object.hasOwn(screens, hash)) return { name: hash };
  const m = hash.match(/^(quy|bu|han-muc)-(.+)$/); let id = '';
  try { id = m ? decodeURIComponent(m[2]) : ''; } catch { /* not a link of this app */ }
  return id && store.get().categories.some(x => x.id === id) ? { name: m[1], id } : { name: 'tong-quan' };
}
const go = hash => { history.replaceState(null, '', '#' + hash); arrive(); };
const back = () => { const at = where().name; go(!before || before === location.hash.slice(1) || (before === 'lich' && at.startsWith('lich')) ? 'tong-quan' : before); };
let shown = '';
function arrive() {                                      // a new address: forget what the last screen had open
  const hash = location.hash.slice(1), at = where(), left = shown && where(shown);
  if (left && left.name !== at.name) {
    if (left.name === 'them') draft = blank();
    if (left.name === 'han-muc' && limits?.touched) { const kept = limits; say('Hạn mức vừa sửa chưa được lưu.', { label: 'Lưu', action: () => { limits = kept; saveLimits(); limits = null; render(); say('Đã lưu hạn mức.'); } }); }
    if (left.name === 'chia-quy' && split?.touched) say('Phần chia quỹ vừa rồi chưa được lưu.');
    if (left.name === 'han-muc') limits = null; if (left.name === 'chia-quy') split = null; if (left.name === 'lich-ky') start = null; if (left.name === 'bao-cao') period = '';
  }
  if (at.name === 'han-muc' && at.id && limits?.open !== at.id) openLimits(at.id);
  if (MAIN.includes(at.name) || at.name === 'quy' || at.name === 'caidat' || at.name === 'lich') before = hash || 'tong-quan';
  if (at.name === 'bu') source = '';
  shown = hash || 'tong-quan'; render(); view.scrollTop = 0;
}
function render() {
  const at = where();
  for (const a of document.querySelectorAll('nav a')) a.hash === '#' + at.name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  $('nav').hidden = !MAIN.includes(at.name);
  if (at.name === 'quy' || at.name === 'bu') {
    const html = at.name === 'quy' ? v.fundScreen(store.get(), at.id, today()) : v.coverScreen(store.get(), at.id, today(), source)?.html;
    if (!html) return go('tong-quan');
    view.innerHTML = html;
  } else screens[at.name]();
  const head = view.querySelector('.head'); $('meta[name=theme-color]').content = rgb(getComputedStyle(head ?? document.body).backgroundColor);
}
const rgb = color => '#' + color.match(/\d+/g).slice(0, 3).map(n => Number(n).toString(16).padStart(2, '0')).join('');      // the bar of the phone above the app
const actions = {
  toast: () => { const run = toastAction; toastAction = null; toast.className = ''; run?.(); },
  back, save, delete: remove, backup, scan: openScanner, 'scan-close': closeScanner, 'scan-picture': () => $('#picture').click(),
  banks: banksSheet,
  'no-pay': () => { draft.pay = null; recordScreen(); },
  'paid-as': el => {
    const { id, cat } = el.dataset, item = store.get().expenses.find(e => e.id === id);
    if (commit(s => ({ ...s, pending: s.pending === id ? '' : s.pending, expenses: s.expenses.map(e => e.id === id ? { ...e, cat, ask: undefined } : e) }))) { render(); say(`Đã ghi ${money(item.amount)}, ${c.categoryOf(store.get(), cat).name}`); }
  },
  paid: () => { if (commit(s => ({ ...s, pending: '' }))) render(); },
  unpaid: el => { const { id } = el.dataset; if (commit(s => ({ ...s, pending: s.pending === id ? '' : s.pending, expenses: s.expenses.filter(e => e.id !== id) }))) { render(); say('Đã bỏ khoản này.'); } },
  'inbox-on': inboxOn, 'inbox-off': inboxOff,
  'inbox-copy': async () => { try { await navigator.clipboard.writeText(await sendAddress(store.get().inboxKey)); say('Đã chép link. Dán vào tác vụ Lấy nội dung của URL.'); } catch { say('Không chép được link. Thử lại lần nữa.', { bad: true }); } },
  'fund-on': fundSheet,
  'fund-off': () => { const { fundKey } = store.get(); if (commit(s => ({ ...s, fundKey: '' }))) { render(); say('Đã bỏ nút Quỹ. Quỹ của nhóm vẫn còn.', { label: 'Hoàn tác', action: () => { if (commit(s => ({ ...s, fundKey }))) render(); } }); } },
  snooze: () => { if (commit(s => ({ ...s, snoozeUntil: Date.now() + 7 * 86400000 }))) render(); },
  install: async () => { const p = installPrompt; installPrompt = null; await p?.prompt(); render(); },
  edit: el => {
    const e = store.get().expenses.find(x => x.id === el.dataset.id);
    if (e) { location.hash = 'them'; draft = blank({ id: e.id, entry: String(e.amount), old: e.amount, cat: e.ask ? '' : e.cat, note: e.note, date: e.date }); }
  },
  'add-to': el => { location.hash = 'them'; draft = blank({ cat: el.dataset.cat }); },
  // Báo cáo, Giao dịch
  period: el => { period = c.shiftMonth(period, Number(el.dataset.by)); render(); },
  'open-fund': el => { if (period === thisPeriod() && store.get().categories.some(x => x.id === el.dataset.id)) location.hash = 'quy-' + encodeURIComponent(el.dataset.id); else actions['open-cat']({ dataset: { cat: el.dataset.id } }); },
  'open-cat': el => { filter = { text: '', cat: el.dataset.cat }; location.hash = 'giao-dich'; },
  only: el => { filter.cat = el.dataset.cat; for (const x of view.querySelectorAll('.tab')) x.setAttribute('aria-pressed', x === el); historyList(); },
  more: () => { shownDays += 60; historyList(); },
  clear: () => { filter = { text: '', cat: '' }; render(); },
  // Bù quỹ
  source: el => { source = el.dataset.id; render(); },
  cover: () => {
    const { id } = where(), p = thisPeriod(), { from, amount } = v.coverScreen(store.get(), id, today(), source), { moves } = store.get(), name = k => c.categoryOf(store.get(), k).name;
    if (!commit(s => b.cover(s, p, from, id, amount))) return;
    source = ''; go('tong-quan'); say(`Đã chuyển ${money(amount)} từ ${name(from)} sang ${name(id)}`, { label: 'Hoàn tác', action: () => { if (commit(s => ({ ...s, moves }))) render(); } });
  },
  // Chia quỹ
  'split-period': () => { const now = thisPeriod(); openSplit(split.p === now ? c.shiftMonth(now, 1) : now); render(); },
  income: () => moneySheet('Thu nhập kỳ này', split.income, income => { split = { ...split, income, saved: false, touched: true }; render(); }),
  step: el => { const { id, by } = el.dataset, n = id ? split.limits[id] : split.save, rest = v.splitRest(store.get(), split); setShare(id, by === '1' ? Math.min(999999999, n + (rest > 0 && rest < 500000 ? rest : 500000)) : Math.max(0, n - 500000)); },
  exact: el => { const { id } = el.dataset; moneySheet(id ? esc(c.categoryOf(store.get(), id).name) : 'Để dành', id ? split.limits[id] : split.save, n => setShare(id, n)); },
  'split-save': saveSplit,
  // Hạn mức
  'limit-open': el => { limits.open = limits.open === el.dataset.id ? '' : el.dataset.id; const top = view.scrollTop; render(); view.scrollTop = top; },
  'limit-step': el => { const { limit } = limits.items.find(x => x.id === limits.open); changeLimit({ limit: Math.max(0, Math.min(999999999, limit + 100000 * Number(el.dataset.by))) }); render(); },
  'limit-alert': el => { changeLimit({ alert: Number(el.dataset.value) }); render(); },
  'limit-rule': el => { changeLimit({ rule: el.dataset.value }); render(); },
  'limit-remove': () => { touchLimits(limits.items.filter(x => x.id !== limits.open), { open: '' }); render(); },
  'limit-save': saveLimits,
  // Lịch
  'cal-tab': el => go('lich' + (el.dataset.tab && '-' + el.dataset.tab)),
  'cal-month': el => { const month = c.shiftMonth(cal.month, Number(el.dataset.by)); cal = { month, day: month === today().slice(0, 7) ? today() : month + '-01' }; render(); },
  'cal-day': el => { cal.day = el.dataset.day; render(); },
  side: el => { start.side = el.dataset.side; render(); },
  start: el => { const n = Number(el.dataset.day); start = { ...start, saved: false, day: start.side === 'from' ? n : n === 31 ? 1 : n + 1 }; render(); },
  preset: el => { start = { ...start, saved: false, day: Number(el.dataset.day) }; render(); },
  'period-save': () => { if (commit(s => b.setStart(s, start.day, today()))) { start.saved = true; period = ''; split = limits = null; render(); } },
  'mark-day': el => { markDay = Number(el.dataset.day); render(); },
  'mark-remove': () => { if (commit(s => ({ ...s, marks: Object.fromEntries(Object.entries(s.marks).filter(([k]) => k !== String(markDay))) }))) render(); },
  category: el => categorySheet(el.dataset.id),
  close: () => sheet.close(),
  csv: () => store.get().expenses.length ? giveFile(`chi-tieu-${today()}.csv`, c.toCsv(store.get()), 'text/csv') : say('Chưa có khoản chi nào để xuất.'),
  restore: () => $('#file').click(),
};
const forms = {
  'limit-add': name => { const id = crypto.randomUUID(); touchLimits([...limits.items, { id, name, limit: 500000, was: 0, spent: 0, alert: 80, rule: 'remind', custom: true }], { open: id }); render(); $(`[data-limit="${id}"]`).scrollIntoView({ block: 'center' }); },
  mark: name => { if (commit(s => ({ ...s, marks: { ...s.marks, [markDay]: name } }))) render(); },
};
const press = key => { draft.entry = b.pressDigit(draft.entry, key); paintSum(); };

document.addEventListener('click', e => {
  const el = e.target.closest('[data-do], [data-key], .cat, .day input');
  if (!el) return;
  if (el.dataset.key) press(el.dataset.key);
  else if (el.matches('.cat')) { draft.cat = el.dataset.cat; paintSum(); }
  else if (el.matches('.day input')) { try { el.showPicker(); } catch { /* the browser opens it itself */ } }
  else actions[el.dataset.do]?.(el);
});
view.addEventListener('submit', e => { e.preventDefault(); const name = new FormData(e.target).get('name').trim(); if (name) forms[e.target.dataset.form]?.(name); });
view.addEventListener('input', e => {
  if (e.target.id === 'note') draft.note = e.target.value;
  if (e.target.id === 'find') { filter.text = e.target.value; historyList(); }
  if (e.target.id === 'limit') typeLimit(e.target);
});
view.addEventListener('change', e => {
  if (e.target.id === 'pay-app' && e.target.value === 'edit') { render(); banksSheet(); }
  else if (e.target.id === 'pay-app') { const payApp = e.target.value; if (commit(s => ({ ...s, payApp }))) render(); }
  if (e.target.id === 'auto-scan') { const autoScan = e.target.checked; if (!commit(s => ({ ...s, autoScan }))) render(); }
  if (e.target.matches('.day input')) {
    const day = e.target.value;
    if (day && day < '2000') { e.target.value = dayOf(); return say('Năm chưa đúng. Chọn lại ngày.'); }
    if (day > today()) say('Chưa tới ngày đó. Chọn hôm nay hoặc một ngày đã qua.');
    draft.date = !day || day >= today() ? null : day;
    e.target.value = dayOf(); paintFunds();
  }
  if (e.target.id === 'file' && e.target.files[0]) { restore(e.target.files[0]); e.target.value = ''; }
});
$('#picture').addEventListener('change', e => { if (e.target.files[0]) scanFile(e.target.files[0]); e.target.value = ''; });
scanner.addEventListener('close', closeScanner);
document.addEventListener('keydown', e => {              // a real keyboard works too
  if (where().name !== 'them' || sheet.open || scanner.open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.id === 'note') { if (e.key === 'Enter' && !e.isComposing) e.target.blur(); return; }
  if (e.target.matches('input, select')) return;
  if (/^[0-9]$/.test(e.key)) press(e.key);
  else if (e.key === 'Backspace') press('back');
  else if (e.key === 'Enter' && !e.target.closest('button, a')) save();
});
addEventListener('hashchange', () => { arrive(); view.focus({ preventScroll: true }); });
addEventListener('storage', e => { if (e.key === KEY) { store.reload(); render(); } });
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; if (where().name === 'tong-quan') render(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => store && render());
let lastDay = today();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return closeScanner();
  if (!draft.id && !draft.entry) draft.date = null;      // coming back later means today again
  if (lastDay !== today()) { lastDay = today(); period = ''; cal = { month: '', day: '' }; }
  if (!sheet.open && !document.activeElement?.matches('input')) render();
  fetchInbox();
});

try { store = createStore(localStorage); } catch { /* storage is blocked */ }
if (store) {
  arrive();
  let updated = false;
  try { updated = !!sessionStorage.getItem('updated'); sessionStorage.removeItem('updated'); } catch { /* only the message is lost */ }
  if (updated) say('App đã lên bản mới.');
  else if (store.get().autoScan && where().name === 'tong-quan' && !store.get().expenses.some(e => e.id === store.get().pending || e.ask)) { go('them'); openScanner(); }
  fetchInbox();
  addEventListener('online', fetchInbox);
}
else view.innerHTML = '<div class="empty"><p>Trình duyệt đang chặn việc lưu dữ liệu nên app không chạy được. Hãy tắt chế độ ẩn danh hoặc cho phép trang này lưu dữ liệu, rồi mở lại.</p></div>';

/* ---- a new version: fetched in the background, shown as soon as nothing can get lost ---- */
if ('serviceWorker' in navigator) {
  const sw = navigator.serviceWorker;
  let running = !!sw.controller, waiting = 0;            // no controller yet: this is the first install, not an update
  const idle = () => ['tong-quan', 'giao-dich', 'bao-cao', 'quy', 'lich'].includes(where().name) && !document.hidden && !sheet.open && !scanner.open && !fetching && !(toastAction && toast.classList.contains('show')) && !document.activeElement?.matches('input, select');
  if (store) sw.addEventListener('controllerchange', () => {
    if (!running) { running = true; return; }
    waiting ||= setInterval(() => {
      if (!idle()) return;
      clearInterval(waiting);
      try { sessionStorage.setItem('updated', '1'); } catch { /* only the message is lost */ }
      location.reload();
    }, 1000);
  });
  // An iPhone keeps the app open for days, so it also looks each time the app comes back.
  sw.register('sw.js').then(reg => document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); })).catch(() => {});
}
