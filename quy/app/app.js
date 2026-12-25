// The screens of the shared fund. Rules live in fund.js, money and days in core.js (from the expense app).
import * as c from './core.js';
import * as f from './fund.js';

const $ = q => document.querySelector(q);
const esc = s => String(s).replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);
const view = $('#view'), toast = $('#toast'), today = () => c.dayKey(new Date());
const agent = navigator.userAgent, installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const iphone = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1), insideOtherApp = /Zalo|FBAN|FBAV|Instagram|; wv\)/.test(agent);

/* ---- storage: one book for each key ---- */
const local = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => localStorage.setItem(k, v) };
const key = f.keyFrom(location.search) || local.get('quy:last') || '', book = 'quy:v1:' + key;
const inviteLink = k => `${location.origin}/?quy=${k}`;
let state = f.readState(local.get(book)) ?? f.emptyState();
if (key) { try { local.set('quy:last', key); } catch { /* said at the first save */ } if (!f.keyFrom(location.search)) history.replaceState(null, '', `/?quy=${key}${location.hash}`); }      // so that adding it to the home screen keeps the fund
function change(make) {
  const next = make(f.readState(local.get(book)) ?? state);                       // another tab may have written meanwhile
  try { local.set(book, JSON.stringify(next)); } catch { say('Chưa lưu được: bộ nhớ của trình duyệt đã đầy hoặc bị chặn.', { bad: true }); return false; }
  state = next; return true;
}
const entry = (kind, more) => ({ id: f.newId(), kind, amount: 0, who: '', note: '', date: today(), at: Date.now(), gone: 0, ...more });

/* ---- messages ---- */
let toastTimer, toastAction;
function say(text, { bad = false, label = '', action = null } = {}) {
  toastAction = action; toast.className = 'show' + (bad ? ' bad' : '');
  toast.innerHTML = `<span>${esc(text)}</span>${action ? `<button data-do="toast">${esc(label)}</button>` : ''}`;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.className = bad ? 'bad' : ''; }, action || bad ? 7000 : 3500);
}

/* ---- the others ---- */
let line = 'ok', busy = false, again = false;                                     // ok, off, full, or none: the service has no such fund
const ask = (k, method, path, body) => fetch('/api/' + path, { method, headers: { authorization: 'Bearer ' + k, 'content-type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(12000) });
async function sync() {
  if (!key) return;
  if (busy) { again = true; return; }
  busy = true;
  const was = line, before = JSON.stringify(state);
  try {
    do {
      again = false;
      const sent = f.waiting(state), res = await ask(key, 'POST', 'sync', { since: state.rev, entries: sent });
      if (res.status === 404) { line = 'none'; break; }
      if (!res.ok) throw new Error('sync ' + res.status);
      const reply = await res.json(), had = new Set(reply.entries.map(e => e.id)); let out;
      if (!change(s => (out = f.takeReply(s, sent, reply)).state)) break;
      line = sent.some(e => !had.has(e.id)) ? 'full' : 'ok';
      if (out.lost.length) say(`${out.lost.length > 1 ? 'Vài khoản' : 'Khoản này'} đã được người khác sửa trước, nên giữ theo bản đó. Bạn xem lại nhé.`, { bad: true });
      else if (out.news.length === 1) { const [e] = out.news; say(`${f.nameOf(state, e.who)} ${e.kind === 'gop' ? 'góp' : 'đi chợ'} ${c.formatVnd(e.amount)}`); }
      else if (out.news.length) say(`Có ${out.news.length} khoản mới từ mọi người`);
      if (line === 'ok' && state.out.length) again = true;
    } while (again);
  } catch { line = 'off'; } finally { busy = false; }
  if (line !== was || JSON.stringify(state) !== before) refresh();
}
const refresh = () => { if (!['#di-cho', '#gop'].includes(location.hash) && !location.hash.startsWith('#sua-') && !view.contains(document.activeElement?.closest('input, select'))) render(); };
function save(...entries) { const ok = change(s => entries.reduce(f.put, s)); if (ok) sync(); return ok; }

/* ---- pieces ---- */
const icon = { back: 'M15 5l-7 7 7 7', set: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0', del: 'M9 5h11v14H9l-6-7zM12 9.5l5 5M17 9.5l-5 5' };
const svg = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${icon[name]}"/></svg>`;
const face = id => { const i = f.everybody(state).findIndex(p => p.id === id); return `<i class="face" data-c="${i < 0 ? 0 : i % 6}" aria-hidden="true">${esc([...f.nameOf(state, id).trim()][0] ?? '?')}</i>`; };
// The plastic market basket: straps over and under, the sum on its label.
const basket = `<svg class="weave" viewBox="0 0 360 196" preserveAspectRatio="none" aria-hidden="true"><defs><pattern id="w" width="30" height="30" patternUnits="userSpaceOnUse" y="6"><path class="up" d="M0 0h30v30H0z"/><path class="gap" d="M0 0h1.5v30H0zM15 0h1.5v30H15z"/><path class="one" d="M0 1h16.5v13H0z"/><path class="two" d="M15 16h16.5v13H15z"/></pattern></defs><path d="M10 52h340l-15 130a14 14 0 0 1-14 12H39a14 14 0 0 1-14-12z" fill="url(#w)"/><path class="handle" d="M92 50C92-8 268-8 268 50"/><rect class="rim" x="2" y="42" width="356" height="20" rx="10"/></svg>`;

/* ---- first screens ---- */
function startScreen() {
  view.innerHTML = `<div class="stack start"><div class="basket small">${basket}</div><h1>Quỹ đi chợ chung</h1><p>Ai góp, ai đi chợ, quỹ còn bao nhiêu. Cả nhóm cùng thấy.</p>
    <form class="stack" data-form="make"><h2>Tạo quỹ mới</h2>${['Tên bạn', 'Người thứ hai', 'Người thứ ba'].map((t, i) => `<input class="field" name="n${i}" maxlength="40" placeholder="${t}" aria-label="${t}" autocomplete="off" ${i ? '' : 'required'}>`).join('')}<button class="btn main">Tạo quỹ</button></form>
    <form class="stack" data-form="join"><h2>Đã có người tạo rồi</h2><input class="field" name="link" placeholder="Dán link mời vào đây" aria-label="Link mời" autocomplete="off" required><button class="btn">Vào quỹ</button></form></div>`;
}
function whoScreen() {
  const list = f.people(state);
  if (!list.length) { view.innerHTML = `<div class="empty"><p>${line === 'off' ? 'Chưa có mạng nên chưa mở được quỹ.' : line === 'none' ? 'Link này không đúng, hoặc quỹ không còn. Xin lại link từ người tạo quỹ.' : 'Đang mở quỹ…'}</p>${line === 'off' ? '<button class="btn" data-do="retry">Thử lại</button>' : line === 'none' ? '<button class="btn" data-do="forget">Về màn hình đầu</button>' : ''}</div>`; return; }
  view.innerHTML = `<div class="stack start"><div class="basket small">${basket}</div><h1>${esc(f.fundName(state))}</h1><p>Bạn là ai trong nhóm?</p><div class="list">${list.map(p => `<button class="item" data-do="me" data-id="${p.id}">${face(p.id)}<span>${esc(p.note)}</span></button>`).join('')}</div>
    <form class="line" data-form="new-me"><input class="field" name="name" maxlength="40" placeholder="Tên khác" aria-label="Tên khác" autocomplete="off" required><button class="btn">Thêm tôi</button></form></div>`;
}

/* ---- home ---- */
let month = today().slice(0, 7);
function notice() {
  const n = state.out.filter(e => e.kind === 'chi' || e.kind === 'gop').length, box = html => `<div class="notice">${html}</div>`;
  if (line === 'none') return box('<p>Quỹ này không còn trên máy chủ. Những gì bạn thấy là bản trên máy này.</p>');
  if (line === 'full') return box('<p>Quỹ đã đầy, khoản mới chưa gửi được cho mọi người. Tải file Excel trong Cài đặt rồi tạo quỹ mới.</p>');
  if (line === 'off') return box(`<p>${n ? `Chưa gửi được ${n} khoản. Có mạng là app tự gửi.` : 'Đang mất mạng, số tiền này có thể chưa mới nhất.'}</p>`);
  if (local.get('quy:installed') || installed) return '';
  if (insideOtherApp) return box(`<p>Mở link này bằng ${iphone ? 'Safari' : 'Chrome'} để cài app ra màn hình chính.</p>`);
  return box(`<p>${iphone ? 'Bấm Chia sẻ, chọn <b>Thêm vào MH chính</b> để lần sau mở như một app.' : 'Mở menu của trình duyệt, chọn <b>Thêm vào màn hình chính</b> để lần sau mở như một app.'}</p><button class="btn link" data-do="hide">Đã hiểu</button>`);
}
function homeScreen() {
  const now = today().slice(0, 7), left = f.balance(state), m = f.monthView(state, month), text = c.formatVnd(left), label = `Tháng ${Number(month.slice(5))}${month.slice(0, 4) === now.slice(0, 4) ? '' : '/' + month.slice(0, 4)}`;
  const nothing = !state.entries.concat(state.out).some(e => (e.kind === 'chi' || e.kind === 'gop') && !e.gone), waiting = new Set(state.out.map(e => e.id)), top = view.scrollTop;
  view.innerHTML = `<div class="stack">
    <header class="title"><h1>${esc(f.fundName(state))}</h1><a class="round" href="#caidat" aria-label="Cài đặt">${svg('set')}</a></header>${notice()}
    <div class="basket">${basket}<div class="plate${left < 0 ? ' low' : ''}"><p>${left < 0 ? 'Quỹ đang âm' : 'Quỹ còn'}</p><output class="sum${text.length > 11 ? ' longer' : text.length > 9 ? ' long' : ''}">${text}</output></div></div>
    <div class="two"><a class="btn main" href="#di-cho">Đi chợ</a><a class="btn" href="#gop">Góp quỹ</a></div>
    ${nothing ? `<div class="empty"><p>Chưa có khoản nào. Ai góp trước thì bấm Góp quỹ.</p><button class="btn" data-do="invite">Gửi link mời</button></div>` : `
    <section class="block"><div class="month"><button data-do="month" data-by="-1" aria-label="Tháng trước">‹</button><h2>${label}</h2><button data-do="month" data-by="1" aria-label="Tháng sau" ${month >= now ? 'disabled' : ''}>›</button></div>
      <table><thead><tr><th scope="col"><span class="away">Người</span></th><th scope="col">Góp</th><th scope="col">Đi chợ</th></tr></thead>
      <tbody>${m.people.map(p => `<tr><th scope="row"><div class="who">${face(p.id)}<span>${esc(p.name)}</span></div></th><td>${p.given ? c.formatVnd(p.given) : '<span class="muted">chưa góp</span>'}</td><td>${p.trips ? `${c.formatVnd(p.spent)}<small>${p.trips} lần</small>` : '<span class="muted">0đ</span>'}</td></tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Cả nhóm</th><td>${c.formatVnd(m.given)}</td><td>${c.formatVnd(m.spent)}</td></tr></tfoot></table></section>
    <section>${m.days.map(d => `<div class="group"><h3>${c.dayLabel(d.date, today())}</h3><div class="list">${d.items.map(e => `<a class="item" href="#sua-${e.id}">${face(e.who)}<span>${esc(e.note || (e.kind === 'gop' ? 'Góp quỹ' : 'Đi chợ'))}<small>${esc(f.nameOf(state, e.who))}${e.kind === 'gop' ? ' góp' : ''}${waiting.has(e.id) ? ', chờ gửi' : ''}</small></span><b class="amount ${e.kind}">${e.kind === 'gop' ? '+' : '−'}${c.formatVnd(e.amount)}</b></a>`).join('')}</div></div>`).join('') || `<p class="muted center">${label} chưa có khoản nào.</p>`}</section>`}
  </div>`;
  view.scrollTop = top;
}

/* ---- write one entry ---- */
let draft = null;
function openDraft(hash) {
  if (hash.startsWith('#sua-')) { const e = f.entryOf(state, hash.slice(5)); return e && (e.kind === 'chi' || e.kind === 'gop') ? { ...e, old: e, entry: c.amountToEntry(e.amount) } : null; }
  return { ...entry(hash === '#gop' ? 'gop' : 'chi', { who: state.me }), entry: '' };
}
function paintSum() {
  const [whole, part] = draft.entry.split(','), all = c.formatVnd(c.entryToAmount(draft.entry)), typed = draft.entry ? c.groupDigits(whole) + (part === undefined ? '' : '.' + part) : '';
  $('.write .sum').innerHTML = `${typed}<span class="rest">${draft.entry ? all.slice(typed.length) : '0đ'}</span>`;
}
function writeScreen() {
  const chi = draft.kind === 'chi', who = f.people(state), list = who.some(p => p.id === draft.who) ? who : [...who, ...f.everybody(state).filter(p => p.id === draft.who)], k = (n, label = n) => `<button data-key="${n}">${label}</button>`;
  view.innerHTML = `<div class="write">
    <header class="title"><button class="round" data-do="back" aria-label="Quay lại">${svg('back')}</button><h1>${draft.old ? (chi ? 'Sửa lần đi chợ' : 'Sửa khoản góp') : chi ? 'Đi chợ' : 'Góp quỹ'}</h1><label class="day"><span>${c.dayLabel(draft.date, today())}</span><input type="date" aria-label="Ngày" min="2020-01-01" max="${today()}" value="${draft.date}"></label></header>
    <output class="sum" aria-label="Số tiền"></output>
    <fieldset><legend>${chi ? 'Ai đi chợ?' : 'Ai góp?'}</legend><div class="chips">${list.map(p => `<button class="chip" data-do="who" data-id="${p.id}" aria-pressed="${p.id === draft.who}">${face(p.id)}${esc(p.note)}</button>`).join('')}</div></fieldset>
    <input class="field" id="note" maxlength="120" placeholder="${chi ? 'Mua gì? Rau, thịt, trứng…' : 'Ghi chú'}" aria-label="${chi ? 'Mua gì' : 'Ghi chú'}" autocomplete="off" enterkeyhint="done" value="${esc(draft.note)}">
    ${draft.old ? '<button class="btn link low" data-do="delete">Xóa khoản này</button>' : ''}
    <div class="keys">${k(1)}${k(2)}${k(3)}<button data-key="back" aria-label="Xóa một số">${svg('del')}</button>${k(4)}${k(5)}${k(6)}<button class="save" data-do="save">Lưu</button>${k(7)}${k(8)}${k(9)}${k(',')}<button class="zero" data-key="0">0</button></div></div>`;
  paintSum();
}
function saveDraft() {
  const amount = c.entryToAmount(draft.entry), { old, entry: typed, ...e } = draft;
  if (!amount) return say('Nhập số tiền trước. 45 là 45.000đ.', { bad: true });
  if (!e.who) return say(e.kind === 'chi' ? 'Chọn ai đi chợ.' : 'Chọn ai góp.', { bad: true });
  if (!save({ ...e, amount, note: e.note.trim() })) return;
  month = e.date.slice(0, 7); go('');
  say(`${old ? 'Đã sửa' : 'Đã ghi'} ${c.formatVnd(amount)}. Quỹ còn ${c.formatVnd(f.balance(state))}`);
}

/* ---- settings ---- */
function settingsScreen() {
  view.innerHTML = `<div class="stack"><header class="title"><button class="round" data-do="back" aria-label="Quay lại">${svg('back')}</button><h1>Cài đặt</h1></header>
    <section class="block"><h2>Link mời</h2><p class="muted">Ai có link này đều xem và sửa được quỹ, nên chỉ gửi cho người trong nhóm. Giữ lại link để mở quỹ khi đổi máy.</p><div class="two"><button class="btn main" data-do="invite">Gửi link</button><button class="btn" data-do="copy">Chép link</button></div></section>
    <section class="block"><h2>Người trong nhóm</h2>${f.people(state).map(p => `<div class="line">${face(p.id)}<input class="field" data-name="${p.id}" maxlength="40" aria-label="Tên của ${esc(p.note)}" value="${esc(p.note)}">${p.id === state.me ? '<span class="muted">là bạn</span>' : `<button class="btn link low" data-do="drop" data-id="${p.id}" aria-label="Bỏ ${esc(p.note)}">Bỏ</button>`}</div>`).join('')}
      <form class="line" data-form="add"><input class="field" name="name" maxlength="40" placeholder="Thêm người" aria-label="Tên người mới" autocomplete="off" required><button class="btn">Thêm</button></form></section>
    <section class="block"><h2>Tên quỹ</h2><input class="field" id="fund-name" maxlength="40" aria-label="Tên quỹ" value="${esc(f.fundName(state))}"></section>
    <section class="block"><h2>Trên máy này</h2><button class="btn" data-do="csv">Tải file Excel</button><button class="btn" data-do="not-me">Đổi người dùng máy này</button></section></div>`;
}

/* ---- moving around ---- */
function go(hash) { history.replaceState(null, '', location.pathname + location.search + hash); route(); }
function route() {
  const { hash } = location;
  draft = null;
  if (key && state.me && (hash === '#di-cho' || hash === '#gop' || hash.startsWith('#sua-'))) { draft = openDraft(hash); if (!draft) return go(''); }
  render(); view.scrollTop = 0;
}
function render() {
  if (state.me && !f.people(state).some(p => p.id === state.me)) change(s => ({ ...s, me: '' }));      // somebody took this person out
  if (!key) startScreen(); else if (!state.me) whoScreen(); else if (draft) writeScreen(); else if (location.hash === '#caidat') settingsScreen(); else homeScreen();
}
const copy = async () => { try { await navigator.clipboard.writeText(inviteLink(key)); say('Đã chép link mời'); } catch { prompt('Chép link này:', inviteLink(key)); } };
const actions = {
  toast() { const run = toastAction; toast.className = ''; run?.(); },
  back: () => go(''), retry: () => { line = 'ok'; render(); sync(); },
  forget() { localStorage.removeItem('quy:last'); location.replace('/'); },
  me({ id }) { if (change(s => ({ ...s, me: id }))) route(); },
  'not-me'() { if (change(s => ({ ...s, me: '' }))) go(''); },
  hide() { local.set('quy:installed', '1'); render(); },
  month({ by }) { month = c.shiftMonth(month, Number(by)); render(); },
  who({ id }) { draft.who = id; for (const b of view.querySelectorAll('.chip')) b.setAttribute('aria-pressed', b.dataset.id === id); },
  save: saveDraft, copy,
  delete() { const e = draft.old; if (save({ ...e, gone: 1 })) { go(''); say(`Đã xóa ${c.formatVnd(e.amount)}`, { label: 'Hoàn tác', action: () => { if (save({ ...e, gone: 0 })) render(); } }); } },
  drop({ id }) { const p = f.people(state).find(x => x.id === id); if (p && save({ ...p, gone: 1 })) { render(); say(`Đã bỏ ${p.note}. Các khoản cũ vẫn còn.`, { label: 'Hoàn tác', action: () => { if (save({ ...p, gone: 0 })) render(); } }); } },
  async invite() { if (!navigator.share) return copy(); try { await navigator.share({ title: f.fundName(state), text: `Vào ${f.fundName(state)} chung nè:`, url: inviteLink(key) }); } catch (e) { if (e.name !== 'AbortError') copy(); } },
  csv() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([f.toCsv(state)], { type: 'text/csv' })); a.download = `quy-di-cho-${today()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); },
};
const forms = {
  async make(data, form) {
    const names = ['n0', 'n1', 'n2'].map(n => data.get(n).trim()).filter(Boolean), button = form.querySelector('button');
    if (!data.get('n0').trim()) return say('Nhập tên bạn trước.', { bad: true });
    button.disabled = true;
    try {
      const fresh = f.newKey(), res = await ask(fresh, 'PUT', 'fund'); if (!res.ok) throw new Error('fund ' + res.status);
      const at = Date.now(), team = names.map((note, i) => entry('nguoi', { note, at: at + i })), first = [entry('ten', { id: 'ten', note: 'Quỹ đi chợ' }), ...team].reduce(f.put, f.emptyState());
      local.set('quy:v1:' + fresh, JSON.stringify({ ...first, me: team[0].id })); location.replace('/?quy=' + fresh);
    } catch { button.disabled = false; say('Chưa tạo được quỹ. Kiểm tra mạng rồi thử lại.', { bad: true }); }
  },
  join(data) { const k = f.keyFrom(data.get('link')); if (k) location.replace('/?quy=' + k); else say('Link này không đúng. Chép lại cả link mời rồi dán.', { bad: true }); },
  'new-me'(data) { const p = entry('nguoi', { note: data.get('name').trim() }); if (p.note && save(p) && change(s => ({ ...s, me: p.id }))) route(); },
  add(data) { const note = data.get('name').trim(); if (note && save(entry('nguoi', { note }))) render(); },
};
document.addEventListener('click', e => {
  const press = e.target.closest('[data-key]'), act = e.target.closest('[data-do]');
  if (press && draft) { draft.entry = c.pressKey(draft.entry, press.dataset.key); paintSum(); } else if (act) actions[act.dataset.do]?.(act.dataset);
});
document.addEventListener('submit', e => { e.preventDefault(); forms[e.target.dataset.form]?.(new FormData(e.target), e.target); });
document.addEventListener('input', e => { if (e.target.id === 'note') draft.note = e.target.value; });
document.addEventListener('keydown', e => {
  if (!draft || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.id === 'note') { if (e.key === 'Enter') e.target.blur(); return; }
  const k = /^[0-9,]$/.test(e.key) ? e.key : e.key === '.' ? ',' : e.key === 'Backspace' ? 'back' : '';
  if (k) { e.preventDefault(); draft.entry = c.pressKey(draft.entry, k); paintSum(); }
});
document.addEventListener('change', e => {
  const t = e.target, text = t.value.trim();
  if (t.type === 'date' && draft) { if (t.validity.valid && t.value) draft.date = t.value; else t.value = draft.date; t.previousElementSibling.textContent = c.dayLabel(draft.date, today()); }
  if (t.dataset.name) { const p = f.people(state).find(x => x.id === t.dataset.name); if (!p || !text) t.value = p?.note ?? ''; else if (text !== p.note && save({ ...p, note: text })) say('Đã đổi tên'); }
  if (t.id === 'fund-name') { if (!text) t.value = f.fundName(state); else if (text !== f.fundName(state) && save(entry('ten', { id: 'ten', note: text }))) say('Đã đổi tên quỹ'); }
});
addEventListener('hashchange', route); addEventListener('online', sync);
addEventListener('storage', e => { if (e.key === book) { state = f.readState(e.newValue) ?? state; refresh(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
setInterval(() => { if (!document.hidden && line !== 'none') sync(); }, 15000);
route(); sync();
navigator.serviceWorker?.register('sw.js').catch(() => {});
