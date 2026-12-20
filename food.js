// cuse food.js — FOOD（ミカ）
// ・上：今日の献立（朝・昼・夜）と1週間の帯。夜はキッチンで決めた料理が自動で入る
// ・手作り：今日の献立（レシピ提案・買い物・好き嫌い ＝ 前のキッチン）／作った記録／家にあるもの／欲しい道具
// ・外食：お店（場所・地図・ジャンル・値段・何が美味しかったか・写真・また行く）
// ・好きなもの：コンビニの商品・スイーツなど（店・値段・評価・写真）
// ・食べたい：URLやスクショをためておくボード（作った・行ったら記録へ移せる）
// 写真は iPhone の中（IndexedDB）に縮めて保存し、バックアップにも入る。GAS には送らない
(() => {
'use strict';
const $ = id => document.getElementById(id);
const { esc } = Kit;
const C = () => window.CUSE;
const toast = (t, ok = true) => C().toast(t, ok);
const FKEY = 'cuse.v1.food';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => ymd(new Date());
const addD = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
const WD = ['日', '月', '火', '水', '木', '金', '土'];
const yen = n => '¥' + Math.round(n || 0).toLocaleString('ja-JP');
const stars = n => '★★★★★'.slice(0, n || 0) + '☆☆☆☆☆'.slice(0, 5 - (n || 0));

// ---- データ ----
let F = null;
const load = () => {
  if (F) return F;
  try { F = JSON.parse(localStorage.getItem(FKEY) || 'null'); } catch (e) { F = null; }
  F = Object.assign({ v: 1, log: [], shops: [], favs: [], wish: [], tools: [], plan: {}, genres: [] }, F || {});
  // 前のキッチンの「作った」記録を引き継ぐ
  if (!F.mig) { F.mig = 1; const kit = C().kit && C().kit(); (kit && kit.cooked || []).forEach(c => { if (!F.log.some(l => l.url && l.url === c.url && l.date === c.date)) F.log.push({ id: uid(), date: c.date, name: c.name, url: c.url || '', rating: 0, memo: '', img: '' }); }); save(); }
  return F;
};
const save = () => { try { localStorage.setItem(FKEY, JSON.stringify(F)); } catch (e) { toast('保存できませんでした（容量がいっぱいかも）', false); } };
const kit = () => C().kit();

// ---- 献立 ----
const SLOTS = [
  { k: 'morning', en: 'MORNING', c: ['#fff8e6', '#b8861c', '#ffe8b0'], svg: '<path d="M5 12a7 7 0 0 1 14 0v5H5z" fill="#ffe29a" stroke="#c98a10" stroke-width="1.5"/><path d="M8 12h8" stroke="#c98a10" stroke-width="1.5" stroke-linecap="round"/>' },
  { k: 'lunch', en: 'LUNCH', c: ['#eaf6ee', '#2f8a58', '#c6ead3'], svg: '<rect x="4" y="7" width="16" height="11" rx="3" fill="#d8f2e2" stroke="#2f8a58" stroke-width="1.5"/><path d="M12 7v11M4 12.5h8" stroke="#2f8a58" stroke-width="1.5"/>' },
  { k: 'dinner', en: 'DINNER', c: ['#ffe9f1', '#c0466e', '#ffd0e0'], svg: '<path d="M4 11h16a8 8 0 0 1-16 0z" fill="#ffd6e2" stroke="#c0466e" stroke-width="1.5"/><path d="M9 7c0-1.2 1-1.2 1-2.6M13 7c0-1.2 1-1.2 1-2.6" fill="none" stroke="#c0466e" stroke-width="1.5" stroke-linecap="round"/>' },
];
const dayPlan = d => {
  const p = Object.assign({ morning: '', lunch: '', dinner: '' }, load().plan[d] || {});
  const k = kit().days && kit().days[d];
  if (!p.dinner && k && k.chosen && k.chosen.length) p.dinner = k.chosen.map(r => r.name).join('・');
  return p;
};
let sel = today();

const LINES = { 0: [1, '今日はなに食べる？ 「手作り」でレシピ探してあげるね☆'], 1: [2, '決まったね！ 足りない材料は買い物リストに入れといたよ'], 2: [6, '材料そろった？ じゃあ作ろっか、先生♪'], 3: [5, 'おつかれさま！ 写真撮った？ 作った記録に残しとこ☆'] };
const stage = () => { const d = kit().days && kit().days[today()]; if (!d || !d.chosen || !d.chosen.length) return 0; if (d.chosen.every(r => d.made.includes(r.url))) return 3; const sl = C().kitShopList(); return sl.some(x => !d.bought.includes(x.name)) ? 1 : 2; };

let tab = 'home', sub = 'today', mika = null, sheet = null, filt = '';
const TABS = [
  { k: 'home', label: '手作り', color: '#c0466e', svg: '<svg width="58" height="54" viewBox="0 0 76 70" aria-hidden="true"><path d="M8 32 L38 6 L68 32 V64 a4 4 0 0 1-4 4 H12 a4 4 0 0 1-4-4z" fill="#ffd6e5" stroke="#f0789f" stroke-width="2.5" stroke-linejoin="round"/><rect x="50" y="10" width="8" height="14" rx="1.5" fill="#ffd6e5" stroke="#f0789f" stroke-width="2.5"/><rect x="30" y="44" width="16" height="24" rx="3" fill="#fff" stroke="#f0789f" stroke-width="2"/><rect x="15" y="38" width="10" height="10" rx="2" fill="#fff8e6" stroke="#f0789f" stroke-width="2"/><rect x="51" y="38" width="10" height="10" rx="2" fill="#fff8e6" stroke="#f0789f" stroke-width="2"/></svg>' },
  { k: 'out', label: '外食', color: '#a8581a', svg: '<svg width="58" height="54" viewBox="0 0 76 70" aria-hidden="true"><rect x="10" y="28" width="56" height="40" rx="4" fill="#fff4e2" stroke="#e0963a" stroke-width="2.5"/><path d="M6 14 H70 L66 30 H10z" fill="#fff" stroke="#e0963a" stroke-width="2.5" stroke-linejoin="round"/><path d="M18 14 L16 30 M30 14 L29 30 M46 14 L47 30 M58 14 L60 30" stroke="#e0963a" stroke-width="2"/><path d="M10 30 q4 6 8 0 q4 6 8 0 q4 6 8 0 q4 6 8 0 q4 6 8 0 q4 6 8 0 q4 6 8 0" fill="#ffd9a6" stroke="#e0963a" stroke-width="2"/><rect x="18" y="44" width="16" height="24" rx="2" fill="#fff" stroke="#e0963a" stroke-width="2"/><rect x="40" y="44" width="18" height="12" rx="2" fill="#e8f1ff" stroke="#e0963a" stroke-width="2"/></svg>' },
  { k: 'fav', label: '好きなもの', color: '#5a46b0', svg: '<svg width="58" height="54" viewBox="0 0 76 70" aria-hidden="true"><path d="M20 10 H56 V18 H20z" fill="#efeaff" stroke="#8a6ee0" stroke-width="2.5" stroke-linejoin="round"/><path d="M18 18 H58 a4 4 0 0 1 4 4 V62 a6 6 0 0 1-6 6 H20 a6 6 0 0 1-6-6 V22 a4 4 0 0 1 4-4z" fill="#f6f2ff" stroke="#8a6ee0" stroke-width="2.5"/><path d="M38 56 C26 47 26 38 33 37 C36 36.5 38 39 38 40 C38 39 40 36.5 43 37 C50 38 50 47 38 56z" fill="#ffb8d2" stroke="#8a6ee0" stroke-width="2"/></svg>' },
  { k: 'wish', label: '食べたい', color: '#2a7a6a', svg: '<svg width="58" height="54" viewBox="0 0 76 70" aria-hidden="true"><path d="M16 6 H60 a4 4 0 0 1 4 4 V68 L38 54 L12 68 V10 a4 4 0 0 1 4-4z" fill="#e6f6f2" stroke="#2f9a86" stroke-width="2.5" stroke-linejoin="round"/><path d="M38 18 l4 8 9 1.3-6.5 6.3 1.5 9-8-4.2-8 4.2 1.5-9-6.5-6.3 9-1.3z" fill="#fff3c4" stroke="#2f9a86" stroke-width="2" stroke-linejoin="round"/></svg>' },
];
const SUBS = [{ k: 'today', label: '今日の献立' }, { k: 'log', label: '作った記録' }, { k: 'stock', label: '家にあるもの' }, { k: 'tools', label: '欲しい道具' }];

// ---- 上のカード ----
const hero = (enter = false) => {
  const p = dayPlan(sel), d = parse(sel), isT = sel === today();
  const sl = C().kitShopList(), kd = kit().days && kit().days[today()], left = sl.filter(x => !(kd && kd.bought || []).includes(x.name)).length;
  const week = [...Array(7)].map((_, i) => addD(today(), i));
  const dotC = s => { const q = dayPlan(s); return q.dinner ? '#ff9cba' : q.lunch ? '#8fd3a8' : q.morning ? '#ffc56b' : ''; };
  $('fdHero').innerHTML = `<div class="fd-dots" aria-hidden="true"></div>
    <div class="sh-top"><div><span class="lbl en">${isT ? "TODAY'S MENU" : 'MENU'}</span><b class="fd-date">${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）のごはん</b></div><div class="sh-chibi" id="fdMika"></div></div>
    <div class="fd-slots">${SLOTS.map(s => `<button class="fd-slot${p[s.k] ? '' : ' none'}" data-fa="slot" data-s="${s.k}" style="--b:${s.c[0]};--t:${s.c[1]};--r:${s.c[2]}"><span class="en">${s.en}</span><i><svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">${s.svg}</svg></i><b>${esc(p[s.k] || '未定')}</b></button>`).join('')}</div>
    <div class="fd-week">${week.map(s => { const x = parse(s); return `<button class="${s === sel ? 'on' : ''}" data-fa="day" data-d="${s}"><span class="${x.getDay() === 0 ? 'su' : x.getDay() === 6 ? 'sa' : ''}">${WD[x.getDay()]}</span><b class="en">${x.getDate()}</b><i style="background:${dotC(s) || 'transparent'}"></i></button>`; }).join('')}</div>
    <div class="fd-act"><button data-fa="shop">買い物リスト ${left ? `<em>${left}</em>` : ''}</button><button class="pk" data-fa="made">作った！</button></div>
    <p class="sh-say" id="fdSay"></p>`;
  mika = Kit.chibi($('fdMika'), 'mika', { ex: enter ? 6 : 1 });
  const [ex, t] = LINES[stage()]; $('fdSay').textContent = t; $('fdSay').classList.add('in'); mika.base = ex;
  if (enter) setTimeout(() => mika.set(ex), 1200); else mika.set(ex, false);
};

// ---- 画面 ----
const render = (enter = false) => {
  load(); hero(enter);
  Kit.tabs($('fdTabs'), TABS.map(t => ({ ...t, badge: t.k === 'wish' && load().wish.filter(w => !w.done).length ? load().wish.filter(w => !w.done).length : '' })), tab, k => { tab = k; filt = ''; body(true); });
  body(enter);
};
const body = (anim = false) => {
  const home = tab === 'home';
  $('fdHomeP').hidden = !home; $('fdBody').hidden = home;
  if (home) {
    $('fdSub').innerHTML = SUBS.map(s => `<button class="${s.k === sub ? 'on' : ''}" data-fa="sub" data-v="${s.k}">${s.label}</button>`).join('');
    $('fdHomeP').querySelectorAll('[data-sp]').forEach(el => { el.hidden = el.dataset.sp !== sub; });
    if (sub === 'today' || sub === 'stock') C().renderKitchen();
    if (sub === 'log') $('fdLog').innerHTML = logHTML();
    if (sub === 'tools') $('fdTools').innerHTML = toolsHTML();
  } else $('fdBody').innerHTML = tab === 'out' ? outHTML() : tab === 'fav' ? favHTML() : wishHTML();
  const host = home ? $('fdHomeP') : $('fdBody');
  if (anim && !Kit.RM()) host.querySelectorAll('.fd-card,.kt-card:not([hidden])').forEach((c, i) => { c.style.animation = 'none'; void c.offsetWidth; c.style.animation = `kIn .4s var(--ease) both ${i * 50}ms`; });
  Ledger.hydratePhotos(host);
};

const photo = (key, cls = '') => `<i class="fd-ph ${cls}${key ? '' : ' empty'}"${key ? ` data-ph="${key}"` : ''} aria-hidden="true"></i>`;
const chips = (all, cur, act) => all.length > 1 ? `<div class="fd-chips"><button class="${!cur ? 'on' : ''}" data-fa="${act}" data-v="">すべて</button>${all.map(g => `<button class="${g === cur ? 'on' : ''}" data-fa="${act}" data-v="${esc(g)}">${esc(g)}</button>`).join('')}</div>` : '';

// 作った記録
const logHTML = () => {
  const L = load().log.slice().sort((a, b) => b.date.localeCompare(a.date));
  return `<div class="fd-card"><div class="sx-hd"><b>作った記録</b><small>${L.length}品</small></div>
    ${L.length ? `<div class="fd-grid">${L.map(x => `<button class="fd-tile" data-fa="logEdit" data-id="${x.id}">${photo(x.img)}<span><b>${esc(x.name)}</b><small><em class="st">${stars(x.rating)}</em> ${parse(x.date).getMonth() + 1}/${parse(x.date).getDate()}</small></span></button>`).join('')}</div>` : '<p class="sx-empty">「作った！」を押すと、ここに残ります</p>'}</div>
    <button class="sv-add" data-fa="logAdd">＋ 作ったごはんを記録</button>`;
};
// 欲しい道具
const toolsHTML = () => {
  const L = load().tools;
  return `<div class="fd-card"><div class="sx-hd"><b>欲しい調理器具</b><small>${L.length}件</small></div>
    ${L.length ? L.map(x => `<div class="fd-tool">${photo(x.img, 'sm')}<div class="t"><b>${esc(x.name)}</b><small>${x.price ? yen(x.price) : '値段未入力'}${x.url ? ' ・ <a href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">ページ ›</a>' : ''}</small></div>${x.sent ? '<em class="fd-sent">買う予定に入れた</em>' : `<button class="btn sm" data-fa="toolSend" data-id="${x.id}">買う予定へ</button>`}<button class="x" data-fa="toolEdit" data-id="${x.id}" aria-label="編集">⋯</button></div>`).join('') : '<p class="sx-empty">欲しい道具をためておくと、MONEY の「買う予定」に送れます</p>'}</div>
    <button class="sv-add" data-fa="toolAdd">＋ 欲しい道具</button>`;
};
// 外食
const outHTML = () => {
  const all = load().shops, gs = [...new Set(all.map(s => s.genre).filter(Boolean))];
  const L = all.filter(s => !filt || s.genre === filt).sort((a, b) => (b.again ? 1 : 0) - (a.again ? 1 : 0) || (b.rating || 0) - (a.rating || 0));
  return `${chips(gs, filt, 'outF')}
    ${L.length ? L.map(s => `<div class="fd-card fd-shop">
      <button class="fd-sh" data-fa="shopEdit" data-id="${s.id}">${photo(s.img, 'shop')}<span class="t"><b>${esc(s.name)}</b><small>${[s.genre, s.area, s.price ? `${yen(s.price)}/人` : ''].filter(Boolean).map(esc).join(' ・ ')}</small><em class="st">${stars(s.rating)}</em>${s.again ? '<em class="fd-again">また行く</em>' : ''}</span></button>
      ${s.good ? `<p class="fd-good">${esc(s.good)}</p>` : ''}
      <div class="fd-sa"><a class="btn ghost sm" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.name + ' ' + (s.area || ''))}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>地図</a><button class="btn ghost sm" data-fa="visit" data-id="${s.id}">今日行った</button><small>${(s.visits || []).length ? `${(s.visits || []).length}回 ・ 最後 ${parse(s.visits[s.visits.length - 1]).getMonth() + 1}/${parse(s.visits[s.visits.length - 1]).getDate()}` : ''}</small></div></div>`).join('') : `<div class="fd-card"><p class="sx-empty">${filt ? 'このジャンルのお店はありません' : '美味しかったお店を残しておこう'}</p></div>`}
    <button class="sv-add" data-fa="shopAdd">＋ お店を追加</button>`;
};
// 好きなもの
const FAV_KINDS = ['コンビニ', 'スイーツ', 'お菓子', '飲み物', '食材', 'お酒', 'その他'];
const favHTML = () => {
  const all = load().favs, ks = FAV_KINDS.filter(k => all.some(f => f.kind === k));
  const L = all.filter(f => !filt || f.kind === filt).sort((a, b) => (b.rating || 0) - (a.rating || 0));
  return `${chips(ks, filt, 'favF')}
    ${L.length ? `<div class="fd-grid fav">${L.map(f => `<button class="fd-tile" data-fa="favEdit" data-id="${f.id}">${photo(f.img)}<span><b>${esc(f.name)}</b><small>${[f.store, f.price ? yen(f.price) : ''].filter(Boolean).map(esc).join(' ・ ')}</small><em class="st">${stars(f.rating)}</em></span></button>`).join('')}</div>` : `<div class="fd-card"><p class="sx-empty">セブンのこれ美味しかった、をためておこう</p></div>`}
    <button class="sv-add" data-fa="favAdd">＋ 好きなものを追加</button>`;
};
// 食べたい
const WISH_K = { cook: '作りたい', eat: '食べたい', go: '行きたい' };
const wishHTML = () => {
  const L = load().wish.filter(w => !w.done && (!filt || w.kind === filt)).sort((a, b) => (b.at || 0) - (a.at || 0));
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  return `${chips(Object.keys(WISH_K).filter(k => load().wish.some(w => !w.done && w.kind === k)).map(k => WISH_K[k]), filt ? WISH_K[filt] : '', 'wishF')}
    ${L.length ? `<div class="fd-board">${L.map(w => `<button class="fd-pin k-${w.kind}" data-fa="wishEdit" data-id="${w.id}">${w.img ? photo(w.img, 'pin') : ''}<span><em>${WISH_K[w.kind]}</em><b>${esc(w.title || host(w.url) || 'メモ')}</b>${w.url ? `<small>${esc(host(w.url))}</small>` : ''}${w.memo ? `<small>${esc(w.memo)}</small>` : ''}</span></button>`).join('')}</div>` : `<div class="fd-card"><p class="sx-empty">レシピのURLや、お店のスクショをためておこう</p></div>`}
    <button class="sv-add" data-fa="wishAdd">＋ URL・スクショを追加</button>
    ${load().wish.some(w => w.done) ? `<p class="sx-foot">叶えたもの ${load().wish.filter(w => w.done).length}件</p>` : ''}`;
};

// ---- シート ----
const closeSheet = () => { if (sheet) { const s = sheet; sheet = null; s.close(); } };
const starInput = (id, v) => `<div class="fd-stars" id="${id}" data-v="${v || 0}">${[1, 2, 3, 4, 5].map(n => `<button class="${n <= (v || 0) ? 'on' : ''}" data-n="${n}" aria-label="${n}つ星">★</button>`).join('')}</div>`;
const photoInput = (id, key) => `<button class="fd-phin" id="${id}" data-key="${key || ''}">${photo(key, 'big')}<span>${key ? '写真を変える' : '＋ 写真'}</span></button>`;
const wireForm = S => {
  S.querySelectorAll('.fd-stars').forEach(g => g.onclick = e => { const b = e.target.closest('button'); if (!b) return; const n = +b.dataset.n === +g.dataset.v ? 0 : +b.dataset.n; g.dataset.v = n; g.querySelectorAll('button').forEach(x => x.classList.toggle('on', +x.dataset.n <= n)); if (n === 5 && !Kit.RM()) heartBeat(g); });
  S.querySelectorAll('.fd-phin').forEach(b => b.onclick = async () => { const k = await Ledger.pickPhoto(); if (!k) return; b.dataset.key = k; b.innerHTML = `${photo(k, 'big')}<span>写真を変える</span>`; Ledger.hydratePhotos(b); });
  S.querySelectorAll('.es-seg,.fd-chips.pick').forEach(g => g.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; g.querySelectorAll('button').forEach(z => z.classList.toggle('on', z === b)); }));
  S.querySelectorAll('.sw[data-tg]').forEach(b => b.onclick = () => b.classList.toggle('on'));
};
const val = (S, s) => S.querySelector(s)?.value?.trim() ?? '';
const segV = (S, s) => S.querySelector(s + ' .on')?.dataset.v || '';
const heartBeat = el => { const h = document.createElement('i'); h.className = 'fd-hb'; h.textContent = '♥'; el.style.position = 'relative'; el.appendChild(h); setTimeout(() => h.remove(), 900); };
const hearts = () => { if (Kit.RM()) return; for (let i = 0; i < 7; i++) { const h = document.createElement('i'); h.className = 'fd-float'; h.textContent = '♥'; h.style.left = (38 + Math.random() * 24) + '%'; h.style.animationDelay = i * 90 + 'ms'; h.style.fontSize = 14 + Math.random() * 12 + 'px'; document.body.appendChild(h); setTimeout(() => h.remove(), 1900); } };
const delBtn = (isNew) => isNew ? '' : '<button class="btn ghost" data-fd="del">削除</button>';

// 献立のひと枠
const openSlot = slot => {
  closeSheet();
  const p = dayPlan(sel), s = SLOTS.find(x => x.k === slot), recent = [...new Set(load().log.slice(-12).reverse().map(l => l.name))].slice(0, 6), wcook = load().wish.filter(w => !w.done && w.kind === 'cook').slice(0, 4).map(w => w.title).filter(Boolean);
  sheet = Kit.sheet(`<div class="es-h"><span class="lbl en">${s.en}</span><b>${parse(sel).getMonth() + 1}/${parse(sel).getDate()} の${{ morning: '朝', lunch: '昼', dinner: '夜' }[slot]}ごはん</b></div>
    <label class="field"><span>なに食べる？</span><input id="slIn" value="${esc(p[slot])}" placeholder="例：トースト・お弁当・外食"></label>
    <div class="fd-q">${['外食', 'コンビニ', '出前', 'なし', ...recent, ...wcook].map(t => `<button data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>
    ${slot === 'dinner' && sel === today() ? '<button class="sv-add" data-fd="recipe">レシピを提案してもらう（手作り）</button>' : ''}
    <div class="row2 es-act"><button class="btn ghost" data-fd="clear">消す</button><button class="btn" data-fd="ok">決める</button></div>`, { onClose: () => { sheet = null; } });
  const S = sheet.el;
  S.querySelector('.fd-q').onclick = e => { const b = e.target.closest('button'); if (b) { S.querySelector('#slIn').value = b.dataset.t; } };
  S.onclick = e => { const a = e.target.closest('[data-fd]')?.dataset.fd; if (!a) return;
    const P = (load().plan[sel] ||= {});
    if (a === 'ok') { P[slot] = val(S, '#slIn'); save(); closeSheet(); hero(); }
    if (a === 'clear') { P[slot] = ''; save(); closeSheet(); hero(); }
    if (a === 'recipe') { closeSheet(); tab = 'home'; sub = 'today'; render(); setTimeout(() => document.querySelector('#ktAsk input')?.focus(), 400); } };
};

// 作った記録
const openLog = (x0, prefill = {}) => {
  closeSheet(); const isNew = !x0, x = x0 || { id: uid(), date: today(), name: '', url: '', rating: 0, memo: '', img: '', ...prefill };
  sheet = Kit.sheet(`<div class="es-h"><span class="lbl en">COOKED</span><b>${isNew ? '作ったごはん' : esc(x.name)}</b></div>
    ${photoInput('lgPh', x.img)}
    <label class="field"><span>料理の名前</span><input id="lgN" value="${esc(x.name)}" placeholder="例：豚キムチ鍋"></label>
    <div class="field"><span>どうだった？</span>${starInput('lgS', x.rating)}</div>
    <label class="field"><span>メモ（次はこうする など）</span><textarea id="lgM" rows="2">${esc(x.memo)}</textarea></label>
    <div class="sv-2"><label class="field"><span>日付</span><input id="lgD" type="date" value="${x.date}"></label><label class="field"><span>レシピURL</span><input id="lgU" value="${esc(x.url)}" inputmode="url" autocapitalize="off"></label></div>
    <div class="row2 es-act">${delBtn(isNew)}<button class="btn" data-fd="ok">保存</button></div>
    ${x.url ? `<a class="es-open" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">レシピを開く ›</a>` : ''}`, { cls: 'tall', onClose: () => { sheet = null; } });
  const S = sheet.el; wireForm(S); Ledger.hydratePhotos(S);
  S.querySelector('.es-act').onclick = e => { const a = e.target.closest('[data-fd]')?.dataset.fd; if (!a) return;
    const F = load();
    if (a === 'del') { if (!confirm('この記録を消しますか？')) return; Ledger.delPhoto(x.img); F.log = F.log.filter(z => z.id !== x.id); }
    if (a === 'ok') { const n = val(S, '#lgN'); if (!n) { toast('料理の名前を入れてください', false); return; } const k = S.querySelector('#lgPh').dataset.key; if (x.img && x.img !== k) Ledger.delPhoto(x.img); Object.assign(x, { name: n, rating: +S.querySelector('#lgS').dataset.v, memo: val(S, '#lgM'), date: val(S, '#lgD') || today(), url: val(S, '#lgU'), img: k }); if (isNew) F.log.push(x); }
    save(); closeSheet(); render(); if (a === 'ok') { Kit.success(isNew ? '記録しました' : '保存しました'); if (isNew) { hearts(); mika && mika.flash(5, 2000); } } };
};

// 欲しい道具
const openTool = x0 => {
  closeSheet(); const isNew = !x0, x = x0 || { id: uid(), name: '', price: 0, url: '', img: '', sent: false };
  sheet = Kit.sheet(`<div class="es-h"><span class="lbl en">TOOL</span><b>${isNew ? '欲しい道具' : esc(x.name)}</b></div>
    ${photoInput('tlPh', x.img)}
    <label class="field"><span>なに？</span><input id="tlN" value="${esc(x.name)}" placeholder="例：鋳物ホーロー鍋"></label>
    <div class="sv-2"><label class="field"><span>値段</span><input id="tlP" type="number" inputmode="numeric" value="${x.price || ''}"></label><label class="field"><span>URL</span><input id="tlU" value="${esc(x.url)}" inputmode="url" autocapitalize="off"></label></div>
    <div class="row2 es-act">${delBtn(isNew)}<button class="btn" data-fd="ok">保存</button></div>`, { cls: 'tall', onClose: () => { sheet = null; } });
  const S = sheet.el; wireForm(S); Ledger.hydratePhotos(S);
  S.querySelector('.es-act').onclick = e => { const a = e.target.closest('[data-fd]')?.dataset.fd; if (!a) return; const F = load();
    if (a === 'del') { Ledger.delPhoto(x.img); F.tools = F.tools.filter(z => z.id !== x.id); }
    if (a === 'ok') { const n = val(S, '#tlN'); if (!n) { toast('名前を入れてください', false); return; } Object.assign(x, { name: n, price: Math.round(+val(S, '#tlP') || 0), url: val(S, '#tlU'), img: S.querySelector('#tlPh').dataset.key }); if (isNew) F.tools.push(x); }
    save(); closeSheet(); body(); if (a === 'ok') Kit.success('保存しました'); };
};

// お店
const GENRES = ['ラーメン', '寿司', '焼肉', '居酒屋', 'カフェ', '定食', '中華', 'イタリアン', 'カレー', 'うどん・そば', 'バー', 'スイーツ'];
const openShop = (x0, prefill = {}) => {
  closeSheet(); const isNew = !x0, x = x0 || { id: uid(), name: '', genre: '', area: '', price: 0, good: '', rating: 0, again: true, img: '', url: '', memo: '', visits: [], ...prefill };
  const gs = [...new Set([...GENRES, ...load().shops.map(s => s.genre).filter(Boolean)])];
  sheet = Kit.sheet(`<div class="es-h"><span class="lbl en">RESTAURANT</span><b>${isNew ? 'お店を追加' : esc(x.name)}</b></div>
    ${photoInput('shPh', x.img)}
    <label class="field"><span>お店の名前</span><input id="shN" value="${esc(x.name)}" placeholder="例：麺屋〇〇"></label>
    <div class="field"><span>ジャンル</span><div class="fd-chips pick" id="shG">${gs.map(g => `<button class="${g === x.genre ? 'on' : ''}" data-v="${esc(g)}">${esc(g)}</button>`).join('')}<button data-v="__new">＋ ほか</button></div></div>
    <div class="sv-2"><label class="field"><span>場所（駅・エリア）</span><input id="shA" value="${esc(x.area)}" placeholder="例：梅田"></label><label class="field"><span>1人いくら</span><input id="shP" type="number" inputmode="numeric" value="${x.price || ''}"></label></div>
    <div class="field"><span>どうだった？</span>${starInput('shS', x.rating)}</div>
    <label class="field"><span>何が美味しかった？</span><textarea id="shGd" rows="2" placeholder="例：味玉つけ麺。スープ割りが最高">${esc(x.good)}</textarea></label>
    <div class="es-sw"><span><b>また行く</b><small>一覧の上に出ます</small></span><button class="sw${x.again ? ' on' : ''}" data-tg="1" id="shAg"></button></div>
    <label class="field"><span>URL（食べログ・インスタなど）</span><input id="shU" value="${esc(x.url)}" inputmode="url" autocapitalize="off"></label>
    <div class="row2 es-act">${delBtn(isNew)}<button class="btn" data-fd="ok">保存</button></div>
    ${x.url ? `<a class="es-open" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">ページを開く ›</a>` : ''}`, { cls: 'tall', onClose: () => { sheet = null; } });
  const S = sheet.el; wireForm(S); Ledger.hydratePhotos(S);
  S.querySelector('#shG').addEventListener('click', e => { const b = e.target.closest('[data-v="__new"]'); if (!b) return; const n = prompt('ジャンル'); if (n && n.trim()) { b.insertAdjacentHTML('beforebegin', `<button class="on" data-v="${esc(n.trim())}">${esc(n.trim())}</button>`); b.classList.remove('on'); } });
  S.querySelector('.es-act').onclick = e => { const a = e.target.closest('[data-fd]')?.dataset.fd; if (!a) return; const F = load();
    if (a === 'del') { if (!confirm(`${x.name} を消しますか？`)) return; Ledger.delPhoto(x.img); F.shops = F.shops.filter(z => z.id !== x.id); }
    if (a === 'ok') { const n = val(S, '#shN'); if (!n) { toast('お店の名前を入れてください', false); return; } const g = segV(S, '#shG'); Object.assign(x, { name: n, genre: g === '__new' ? '' : g, area: val(S, '#shA'), price: Math.round(+val(S, '#shP') || 0), rating: +S.querySelector('#shS').dataset.v, good: val(S, '#shGd'), again: S.querySelector('#shAg').classList.contains('on'), url: val(S, '#shU'), img: S.querySelector('#shPh').dataset.key }); if (isNew) { if (!x.visits.length) x.visits = [today()]; F.shops.push(x); } }
    save(); closeSheet(); body(); if (a === 'ok') { Kit.success(isNew ? '追加しました' : '保存しました'); if (isNew && !Kit.RM()) setTimeout(() => document.querySelector('.fd-shop .fd-ph.shop')?.classList.add('drop'), 50); } };
};

// 好きなもの
const STORES = ['セブン', 'ローソン', 'ファミマ', 'スーパー', 'その他'];
const openFav = x0 => {
  closeSheet(); const isNew = !x0, x = x0 || { id: uid(), name: '', kind: 'コンビニ', store: 'セブン', price: 0, rating: 0, img: '', memo: '' };
  sheet = Kit.sheet(`<div class="es-h"><span class="lbl en">FAVORITE</span><b>${isNew ? '好きなもの' : esc(x.name)}</b></div>
    ${photoInput('fvPh', x.img)}
    <label class="field"><span>商品名</span><input id="fvN" value="${esc(x.name)}" placeholder="例：金のビーフシチュー"></label>
    <div class="field"><span>種類</span><div class="fd-chips pick" id="fvK">${FAV_KINDS.map(k => `<button class="${k === x.kind ? 'on' : ''}" data-v="${k}">${k}</button>`).join('')}</div></div>
    <div class="field"><span>どこで買う？</span><div class="fd-chips pick" id="fvS">${STORES.map(k => `<button class="${k === x.store ? 'on' : ''}" data-v="${k}">${k}</button>`).join('')}</div></div>
    <div class="sv-2"><label class="field"><span>値段</span><input id="fvP" type="number" inputmode="numeric" value="${x.price || ''}"></label><div class="field"><span>好き度</span>${starInput('fvR', x.rating)}</div></div>
    <label class="field"><span>メモ</span><input id="fvM" value="${esc(x.memo)}" placeholder="例：温めると最強"></label>
    <div class="row2 es-act">${delBtn(isNew)}<button class="btn" data-fd="ok">保存</button></div>`, { cls: 'tall', onClose: () => { sheet = null; } });
  const S = sheet.el; wireForm(S); Ledger.hydratePhotos(S);
  S.querySelector('.es-act').onclick = e => { const a = e.target.closest('[data-fd]')?.dataset.fd; if (!a) return; const F = load();
    if (a === 'del') { Ledger.delPhoto(x.img); F.favs = F.favs.filter(z => z.id !== x.id); }
    if (a === 'ok') { const n = val(S, '#fvN'); if (!n) { toast('商品名を入れてください', false); return; } Object.assign(x, { name: n, kind: segV(S, '#fvK') || 'その他', store: segV(S, '#fvS'), price: Math.round(+val(S, '#fvP') || 0), rating: +S.querySelector('#fvR').dataset.v, memo: val(S, '#fvM'), img: S.querySelector('#fvPh').dataset.key }); if (isNew) F.favs.push(x); }
    save(); closeSheet(); body(); if (a === 'ok') { Kit.success(isNew ? '追加しました' : '保存しました'); if (isNew) hearts(); } };
};

// 食べたい
const openWish = x0 => {
  closeSheet(); const isNew = !x0, x = x0 || { id: uid(), kind: 'cook', title: '', url: '', img: '', memo: '', done: false, at: Date.now() };
  sheet = Kit.sheet(`<div class="es-h"><span class="lbl en">WISH</span><b>${isNew ? 'ためておく' : esc(x.title || '食べたい')}</b></div>
    <div class="es-seg" id="wsK">${Object.entries(WISH_K).map(([k, l]) => `<button class="${k === x.kind ? 'on' : ''}" data-v="${k}">${l}</button>`).join('')}</div>
    <label class="field"><span>URL（レシピ・お店のページ・インスタなど）</span><input id="wsU" value="${esc(x.url)}" inputmode="url" autocapitalize="off" placeholder="https://"></label>
    ${photoInput('wsPh', x.img)}
    <label class="field"><span>タイトル</span><input id="wsT" value="${esc(x.title)}" placeholder="例：濃厚チーズリゾット"></label>
    <label class="field"><span>メモ</span><input id="wsM" value="${esc(x.memo)}"></label>
    <div class="row2 es-act">${isNew ? '' : '<button class="btn ghost" data-fd="del">削除</button><button class="btn ghost" data-fd="done">叶えた</button>'}<button class="btn" data-fd="ok">保存</button></div>
    ${x.url ? `<a class="es-open" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">ページを開く ›</a>` : ''}`, { cls: 'tall', onClose: () => { sheet = null; } });
  const S = sheet.el; wireForm(S); Ledger.hydratePhotos(S);
  // URL を貼ったらタイトルが空ならドメインを入れておく
  S.querySelector('#wsU').addEventListener('change', e => { const t = S.querySelector('#wsT'); if (!t.value) { try { t.placeholder = new URL(e.target.value).hostname.replace(/^www\./, ''); } catch (er) {} } });
  S.querySelector('.es-act').onclick = e => { const a = e.target.closest('[data-fd]')?.dataset.fd; if (!a) return; const F = load();
    const read = () => Object.assign(x, { kind: segV(S, '#wsK') || 'cook', url: val(S, '#wsU'), title: val(S, '#wsT'), memo: val(S, '#wsM'), img: S.querySelector('#wsPh').dataset.key });
    if (a === 'del') { Ledger.delPhoto(x.img); F.wish = F.wish.filter(z => z.id !== x.id); save(); closeSheet(); body(); return; }
    if (a === 'ok') { read(); if (!x.url && !x.title && !x.img) { toast('URL・写真・タイトルのどれかを入れてください', false); return; } if (isNew) F.wish.push(x); save(); closeSheet(); render(); Kit.success('ためました'); return; }
    if (a === 'done') { read(); x.done = true; x.doneAt = Date.now(); save(); closeSheet(); render();
      if (x.kind === 'cook') { tab = 'home'; sub = 'log'; render(); openLog(null, { name: x.title, url: x.url }); }
      else if (x.kind === 'go') { tab = 'out'; render(); openShop(null, { name: x.title, url: x.url }); }
      else Kit.success('おいしかった？'); }
  };
};

// ---- 操作 ----
const act = async (k, b) => {
  const id = b.dataset.id, F = load();
  if (k === 'slot') openSlot(b.dataset.s);
  if (k === 'day') { sel = b.dataset.d; hero(); }
  if (k === 'shop') { tab = 'home'; sub = 'today'; render(); setTimeout(() => $('ktShop').scrollIntoView({ behavior: Kit.RM() ? 'auto' : 'smooth', block: 'start' }), 250); }
  if (k === 'made') {
    const kd = kit().days && kit().days[today()], todo = kd && kd.chosen.findIndex(r => !kd.made.includes(r.url));
    if (kd && todo >= 0) { const btn = document.querySelector(`#ktToday [data-k=made][data-i="${todo}"]`); if (btn) { C().kitMade(todo); hearts(); render(); return; } }
    openLog(null, { name: dayPlan(today()).dinner || '' });
  }
  if (k === 'sub') { sub = b.dataset.v; body(true); }
  if (k === 'logAdd') openLog(null);
  if (k === 'logEdit') openLog(F.log.find(x => x.id === id));
  if (k === 'toolAdd') openTool(null);
  if (k === 'toolEdit') openTool(F.tools.find(x => x.id === id));
  if (k === 'toolSend') { const x = F.tools.find(z => z.id === id); if (!window.Money) return; Money.addWant(x.name, x.price, 'FOOD'); x.sent = true; save(); body(); Kit.success('MONEY の買う予定に入れました'); }
  if (k === 'shopAdd') openShop(null);
  if (k === 'shopEdit') openShop(F.shops.find(x => x.id === id));
  if (k === 'visit') { const s = F.shops.find(x => x.id === id); (s.visits ||= []).push(today()); save(); body(); Kit.success(`${s.name} ${s.visits.length}回目`); }
  if (k === 'favAdd') openFav(null);
  if (k === 'favEdit') openFav(F.favs.find(x => x.id === id));
  if (k === 'wishAdd') openWish(null);
  if (k === 'wishEdit') openWish(F.wish.find(x => x.id === id));
  if (k === 'outF' || k === 'favF') { filt = b.dataset.v; body(); }
  if (k === 'wishF') { filt = Object.keys(WISH_K).find(z => WISH_K[z] === b.dataset.v) || ''; body(); }
};

// ---- 入口 ----
const open = () => { load(); sel = today(); C().show('kitchen'); render(true); };
const wire = () => {
  $('kitchen').addEventListener('click', e => { const b = e.target.closest('[data-fa]'); if (b) act(b.dataset.fa, b); });
  document.body.addEventListener('click', e => { if (!e.target.closest('.ksheet')) return; const b = e.target.closest('[data-fa]'); if (b) act(b.dataset.fa, b); });
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();

// キッチンで「作った」を押したら、作った記録にも入れる
const logCooked = r => { const F = load(); if (F.log.some(l => l.url && l.url === r.url && l.date === today())) return; F.log.push({ id: uid(), date: today(), name: r.name, url: r.url || '', rating: 0, memo: '', img: '' }); save(); };
// キッチンの画面が描き直されたら上のカードも合わせる
const refresh = () => { if ($('kitchen').classList.contains('on') && $('fdHero').innerHTML) hero(); };
const tileText = () => { const p = dayPlan(today()); if (p.dinner) { const t = '夜は' + p.dinner; return t.length > 11 ? t.slice(0, 10) + '…' : t; } if (p.lunch) { const t = '昼は' + p.lunch; return t.length > 11 ? t.slice(0, 10) + '…' : t; } return '今日のごはんは未定'; };
window.Food = Object.freeze({ open, logCooked, refresh, tileText });
})();
