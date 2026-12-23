// cuse service.js — SERVICE（ホシノ）
// 台帳（ledger.js）を「料金・使い方・棚卸し」の目線で見せる画面
// ・月末の棚卸し：1件ずつ「今月使った？」に答える（左右スワイプでも）。使ってないものは見直し候補へ
// ・解約したら「浮いたお金」に積み上がる（解約した時点で1回分）
// ・更新の3日前になると知らせる
(() => {
'use strict';
const $ = id => document.getElementById(id);
const { esc } = Kit;
const C = () => window.CUSE;
const toast = (t, ok = true) => C().toast(t, ok);
const yen = n => '¥' + Math.round(n || 0).toLocaleString('ja-JP');
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const md = s => { if (!s) return ''; const [, m, d] = s.split('-'); return `${+m}/${+d}`; };
const daysTo = s => Math.round((new Date(s + 'T00:00') - new Date(ymd(new Date()) + 'T00:00')) / 864e5);

const KINDS = [{ k: 'sub', label: 'サブスク' }, { k: 'once', label: '買い切り' }, { k: 'free', label: '無料' }];
const CYCLES = [{ k: 'month', label: '毎月' }, { k: 'year', label: '毎年' }, { k: 'week', label: '毎週' }];
const PAYS = [{ k: 'debitA', label: 'デビットA' }, { k: 'debitB', label: 'デビットB' }, { k: 'paypay', label: 'PayPay' }, { k: 'cash', label: '現金' }];
const FREQ = [{ k: 'high', label: 'よく使う' }, { k: 'mid', label: 'たまに' }, { k: 'low', label: 'ほぼ使わない' }];
const ANS = { high: 'よく使った', mid: 'たまに', none: '使ってない' };
const USES = { high: 12, mid: 3 };
const label = (L, k) => (L.find(x => x.k === k) || {}).label || '';

// ---- 棚卸し：どの月をやるか（25日〜月末は今月。1〜5日は先月が残っていれば先月） ----
const mkey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const targets = () => Ledger.active().sort((a, b) => (a.kind === 'sub' ? 0 : 1) - (b.kind === 'sub' ? 0 : 1) || Ledger.monthly(b) - Ledger.monthly(a));
const stockMonth = () => {
  const now = new Date(), cur = mkey(now), prev = mkey(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  if (now.getDate() <= 5 && targets().some(s => !(s.checks || {})[prev] && s.created < new Date(now.getFullYear(), now.getMonth(), 1).getTime())) return prev;
  return cur;
};
const inSeason = () => { const d = new Date().getDate(); return d >= 25 || d <= 5; };
const pending = m => targets().filter(s => !(s.checks || {})[m]);
const lastAns = s => { const ks = Object.keys(s.checks || {}).sort(); return ks.length ? s.checks[ks[ks.length - 1]] : null; };
const isReview = s => {
  if (s.kind !== 'sub' || s.status === 'cancelled') return false;
  const ks = Object.keys(s.checks || {}).sort(), a = ks.map(k => s.checks[k]);
  if (a.length && a[a.length - 1] === 'none') return true;
  if (a.length >= 2 && a.slice(-2).every(x => x === 'mid') && Ledger.monthly(s) >= 1000) return true;
  return !a.length && s.freq === 'low';
};
const perUse = s => { const m = Ledger.monthly(s); if (!m) return ''; const f = lastAns(s) || s.freq; if (f === 'none' || f === 'low') return '使っていない月あり'; const u = USES[f === 'high' ? 'high' : f === 'mid' ? 'mid' : ''] || 0; return u ? `1回あたり 約${yen(m / u)}` : ''; };
const soon = () => Ledger.subs().filter(s => s.next && daysTo(s.next) >= 0 && daysTo(s.next) <= 3).sort((a, b) => a.next.localeCompare(b.next));

// ---- ホシノのひとこと ----
const line = () => {
  const act = Ledger.active();
  if (!act.length) return [1, 'うへ〜、まだ何も登録されてないね〜。よく使うものから入れてこっか〜'];
  const m = stockMonth(), p = pending(m);
  if (inSeason() && p.length) return [6, 'うへ〜、月末だよ〜。恒例の棚卸し、一緒にやろっか〜'];
  const so = soon(); if (so.length) { const d = daysTo(so[0].next); return [4, `${so[0].name}の更新、${d ? `あと${d}日` : '今日'}だよ〜。続けるならそのままで大丈夫〜`]; }
  const rv = act.filter(isReview); if (rv.length) return [3, `${rv[0].name}、最近使ってないみたい〜。解約、考えてみる〜？`];
  return [2, 'うへ〜、いい感じに整ってるね〜。おじさん安心だよ〜'];
};

let tab = 'stock', hoshi = null, sheet = null, mounted = false;
const TABS = [
  { k: 'stock', label: '棚卸し', color: '#8a6ee0', svg: '<svg width="56" height="58" viewBox="0 0 72 76" aria-hidden="true"><rect x="8" y="14" width="56" height="58" rx="8" fill="#f3eeff" stroke="#8a6ee0" stroke-width="2.5"/><rect x="24" y="8" width="24" height="12" rx="4" fill="#fff" stroke="#8a6ee0" stroke-width="2.5"/><path d="M20 36l4 4 7-8M20 54l4 4 7-8" fill="none" stroke="#8a6ee0" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M38 37h16M38 55h12" stroke="#c9b8ff" stroke-width="2.5" stroke-linecap="round"/></svg>' },
  { k: 'sub', label: 'サブスク', color: '#c0466e', svg: '<svg width="56" height="58" viewBox="0 0 72 76" aria-hidden="true"><rect x="6" y="20" width="60" height="40" rx="8" fill="#ffeef4" stroke="#e0628f" stroke-width="2.5"/><path d="M6 32h60" stroke="#e0628f" stroke-width="2.5"/><circle cx="54" cy="58" r="11" fill="#fff" stroke="#e0628f" stroke-width="2.5"/><path d="M49 58a5 5 0 0 1 9-3M59 58a5 5 0 0 1-9 3" fill="none" stroke="#e0628f" stroke-width="2" stroke-linecap="round"/></svg>' },
  { k: 'once', label: '買い切り', color: '#a8581a', svg: '<svg width="56" height="58" viewBox="0 0 72 76" aria-hidden="true"><path d="M14 26h44l-4 44H18z" fill="#fff4e2" stroke="#e0963a" stroke-width="2.5" stroke-linejoin="round"/><path d="M26 30v-8a10 10 0 0 1 20 0v8" fill="none" stroke="#e0963a" stroke-width="2.5" stroke-linecap="round"/><path d="M40 44l10 0 6 6-10 10-6-6z" fill="#fff" stroke="#e0963a" stroke-width="2" stroke-linejoin="round"/><circle cx="44" cy="48" r="1.8" fill="#e0963a"/></svg>' },
  { k: 'free', label: '無料', color: '#2f7a4e', svg: '<svg width="56" height="58" viewBox="0 0 72 76" aria-hidden="true"><path d="M10 34l26-14 26 14v30a6 6 0 0 1-6 6H16a6 6 0 0 1-6-6z" fill="#e6f6ec" stroke="#2f8a58" stroke-width="2.5" stroke-linejoin="round"/><path d="M10 34l26 16 26-16" fill="none" stroke="#2f8a58" stroke-width="2.5" stroke-linejoin="round"/><text x="36" y="16" text-anchor="middle" font-family="Inter Tight, sans-serif" font-weight="500" font-size="11" fill="#2f8a58">FREE</text></svg>' },
];

// ---- 画面 ----
const render = (enter = false) => {
  const act = Ledger.active(), subs = Ledger.subs(), mon = subs.reduce((a, s) => a + s.monthly, 0);
  const rv = act.filter(isReview), so = soon(), nx = subs.filter(s => s.next).sort((a, b) => a.next.localeCompare(b.next))[0];
  const savedAll = Ledger.totalSaved();
  $('svHero').innerHTML = `
    <div class="sh-top">
      <div class="sv-sum"><span class="lbl en">MONTHLY SUBSCRIPTION</span><b class="sv-big" id="svMon">${yen(mon)}</b><small>年にすると ${yen(mon * 12)} ・ ${subs.length}件</small></div>
      <div class="sh-chibi" id="svHoshi"></div>
    </div>
    <div class="sv-mini">
      <div class="g"><span>浮いたお金</span><b id="svSaved">${yen(savedAll)}</b></div>
      <div class="y"><span>見直し候補</span><b>${rv.length}件</b></div>
      <div class="b"><span>次の更新</span><b>${nx ? md(nx.next) : '—'}</b></div>
    </div>
    <p class="sh-say" id="svSay"></p>`;
  hoshi = Kit.chibi($('svHoshi'), 'hoshino', { ex: enter ? 6 : 1 });
  const [ex, text] = line();
  $('svSay').textContent = text; $('svSay').classList.add('in'); hoshi.base = ex;
  if (enter) { setTimeout(() => hoshi.set(ex), 1200); Kit.count($('svMon'), mon, { fmt: yen }); Kit.count($('svSaved'), savedAll, { fmt: yen }); } else hoshi.set(ex, false);
  const m = stockMonth(), p = pending(m);
  Kit.tabs($('svTabs'), TABS.map(t => ({ ...t, badge: t.k === 'stock' && inSeason() && p.length ? p.length : t.k === 'sub' && so.length ? '!' : '' })), tab, k => { tab = k; body(true); });
  body(enter);
  const n = Ledger.all().filter(s => s.status === 'cancelled').length;
  $('svFoot').innerHTML = `<button class="sv-link" data-va="gone"><span>解約・退会したサービス ${n}件</span><span>›</span></button>
    <button class="sv-link" data-va="shot"><span>アイコンをまとめて入れる（ホーム画面のスクショから）</span><span>›</span></button>
    <p class="sx-foot">名前・料金などは iPhone の中だけに保存し、GAS にも送りません</p>`;
};

const row = s => {
  const rv = isReview(s), d = s.next ? daysTo(Ledger.rollNext(s)) : null;
  const sub = s.kind === 'sub' ? `${s.price ? `${yen(s.price)}/${{ month: '月', year: '年', week: '週' }[s.cycle || 'month']}` : '料金未入力'}${s.next ? ` ・ 更新 ${md(Ledger.rollNext(s))}` : ''}` : label(KINDS, s.kind);
  const tag = d != null && d >= 0 && d <= 3 ? `<em class="sv-tag p">${d ? `あと${d}日` : '今日更新'}</em>` : rv ? '<em class="sv-tag y">見直し</em>' : (lastAns(s) || s.freq) === 'high' ? '<em class="sv-tag g">よく使う</em>' : '';
  return `<button class="sv-row${rv ? ' rv' : ''}" data-va="open" data-id="${s.id}">${Ledger.iconHTML(s, 44)}<span class="t"><b>${esc(s.name)}${s.hasLogin ? '<i class="sv-key" aria-label="パスワード登録あり"></i>' : ''}</b><small>${sub}</small></span>${tag}</button>`;
};
// カテゴリごとに開閉（閉じていても中のアイコンを小さく見せる）。開け閉めは覚えておく
const OKEY = 'cuse.v1.svcOpen';
const opened = () => { try { return JSON.parse(localStorage.getItem(OKEY) || '{}'); } catch (e) { return {}; } };
const isOpen = (t, c, n) => { const o = opened()[t + ':' + c]; return o == null ? n <= 3 : o; };
const groups = list => Ledger.CATS.map(c => { const l = list.filter(s => s.cat === c.k); if (!l.length) return ''; const sum = l.reduce((a, s) => a + Ledger.monthly(s), 0), op = isOpen(tab, c.k, l.length);
  const rv = l.filter(isReview).length;
  return `<div class="sv-grp${op ? ' open' : ''}" data-cat="${c.k}">
    <button class="sv-gh" data-va="grp" data-cat="${c.k}" aria-expanded="${op}"><span class="sv-gi" style="background:${c.bg}">${Ledger.catIcon(c.k, 15)}</span><b>${c.label}</b><em>${l.length}</em>${sum ? `<small>月 ${yen(sum)}</small>` : ''}${rv ? '<i class="sv-gr">見直し</i>' : ''}
      <span class="sv-gp">${op ? '' : l.slice(0, 5).map(s => Ledger.iconHTML(s, 22)).join('') + (l.length > 5 ? `<u>+${l.length - 5}</u>` : '')}</span><i class="sv-gc" aria-hidden="true"></i></button>
    <div class="sv-gb">${op ? l.map(row).join('') : ''}</div></div>`; }).join('');
const body = (anim = false) => {
  const host = $('svBody');
  if (tab === 'stock') host.innerHTML = stockHTML();
  else { const l = Ledger.active().filter(s => s.kind === tab); host.innerHTML = `${l.length > 3 ? `<div class="sv-tools"><span>${l.length}件</span><button data-va="grpAll" data-v="1">すべて開く</button><button data-va="grpAll" data-v="0">すべて閉じる</button></div>` : ''}<div class="sx-card sv-list">${l.length ? groups(l) : `<p class="sx-empty">${label(KINDS, tab)}のサービスはまだありません</p>`}</div><button class="sv-add" data-va="add">＋ サービスを追加</button>`; }
  host.querySelectorAll('.sx-card').forEach((c, i) => { if (anim && !Kit.RM()) c.style.animationDelay = i * 60 + 'ms'; c.classList.add('in'); });
  Ledger.hydrate(host);
  if (tab === 'stock') wireStack();
};

// ---- 棚卸し ----
const stockHTML = () => {
  const m = stockMonth(), all = targets(), p = pending(m), [y, mm] = m.split('-');
  const done = all.length - p.length, rv = Ledger.active().filter(isReview);
  const head = `<div class="sx-hd"><b>${+mm}月の棚卸し</b><small>${done} / ${all.length} 件</small></div>
    <div class="sv-bar"><i style="width:${all.length ? done / all.length * 100 : 0}%"></i></div>`;
  let card;
  if (!all.length) card = '<p class="sx-empty">サービスを登録すると、毎月末にここで「使った？」を確かめます</p>';
  else if (!p.length) card = `<div class="sv-done"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4 8-9"/></svg><b>今月の棚卸しは完了</b><small>次は ${+mm % 12 + 1}月25日から</small></div>`;
  else if (!inSeason() && !early) card = `<div class="sv-wait"><b>月末（25日〜）に、ホシノが1件ずつ聞きます</b><small>答えるのは「よく使った／たまに／使ってない」の3つだけ</small><button class="btn ghost sm" data-va="early">今やる</button></div>`;
  else card = stackHTML(p);
  return `<div class="sx-card">${head}${card}</div>
    ${rv.length ? `<div class="sx-card"><div class="sx-hd"><b>見直し候補</b><small>${rv.length}件 ・ 月 ${yen(rv.reduce((a, s) => a + Ledger.monthly(s), 0))}</small></div>${rv.map(row).join('')}</div>` : ''}
    <button class="sv-add" data-va="add">＋ サービスを追加（サブスク・無料・買い切り）</button>`;
};
let early = false;
const stackHTML = p => {
  const top = p[0], d = Ledger.monthly(top);
  return `<div class="sv-stack" id="svStack">
    ${p[2] ? '<i class="st3"></i>' : ''}${p[1] ? '<i class="st2"></i>' : ''}
    <div class="sv-card" id="svCard" data-id="${top.id}">
      <div class="h">${Ledger.iconHTML(top, 46)}<div><b>${esc(top.name)}</b><small>${top.kind === 'sub' ? `${d ? yen(d) + '/月 ・ ' : ''}` : label(KINDS, top.kind) + ' ・ '}今月、使った？</small></div></div>
      <div class="a"><button class="g" data-ans="high">よく使った</button><button class="y" data-ans="mid">たまに</button><button class="p" data-ans="none">使ってない</button></div>
    </div></div><p class="sv-hint">右にスワイプで「よく使った」、左で「使ってない」</p>`;
};
const answer = async (id, ans, dir) => {
  const m = stockMonth(), s = Ledger.get(id); if (!s) return;
  const card = $('svCard');
  if (card && !Kit.RM()) { card.style.transition = 'transform .32s ease, opacity .32s'; card.style.transform = `translateX(${dir * 420}px) rotate(${dir * 14}deg)`; card.style.opacity = '0'; await new Promise(r => setTimeout(r, 260)); }
  Ledger.update(id, { checks: { ...(s.checks || {}), [m]: ans } });
  if (!pending(m).length) { early = false; render(); Kit.success('棚卸し完了'); if (hoshi) { hoshi.base = 5; hoshi.set(5); } $('svSay').textContent = '棚卸し完了〜。おつかれさま〜。使ってないのは、下にまとめておいたよ〜'; }
  else { body(); if (ans === 'none') hoshi && hoshi.flash(3, 1400); }
};
const wireStack = () => {
  const card = $('svCard'); if (!card) return;
  card.querySelector('.a').onclick = e => { const b = e.target.closest('[data-ans]'); if (!b) return; answer(card.dataset.id, b.dataset.ans, b.dataset.ans === 'none' ? -1 : b.dataset.ans === 'high' ? 1 : 0.0001); };
  let x0 = null, dx = 0;
  card.addEventListener('touchstart', e => { if (e.target.closest('button')) return; x0 = e.touches[0].clientX; dx = 0; card.style.transition = 'none'; }, { passive: true });
  card.addEventListener('touchmove', e => { if (x0 == null) return; dx = e.touches[0].clientX - x0; card.style.transform = `translateX(${dx}px) rotate(${dx / 24}deg)`; card.classList.toggle('to-g', dx > 50); card.classList.toggle('to-p', dx < -50); }, { passive: true });
  card.addEventListener('touchend', () => { if (x0 == null) return; x0 = null; card.classList.remove('to-g', 'to-p'); if (dx > 90) answer(card.dataset.id, 'high', 1); else if (dx < -90) answer(card.dataset.id, 'none', -1); else { card.style.transition = 'transform .3s var(--pop)'; card.style.transform = ''; } });
};

// ---- 詳細シート ----
const closeSheet = () => { if (sheet) { const s = sheet; sheet = null; s.close(); } };
const seg = (id, L, v) => `<div class="es-seg" id="${id}">${L.map(x => `<button class="${x.k === v ? 'on' : ''}" data-v="${x.k}">${x.label}</button>`).join('')}</div>`;
const openSvc = id => {
  const s = Ledger.get(id); if (!s) return;
  closeSheet();
  const hist = Object.keys(s.checks || {}).sort().slice(-6);
  sheet = Kit.sheet(`
    <div class="sv-dh"><button class="sv-ib" data-va="icon" data-id="${s.id}" aria-label="アイコンを変える">${Ledger.iconHTML(s, 64)}<span>変える</span></button>
      <div><span class="lbl en">${s.status === 'cancelled' ? 'CANCELLED' : 'SERVICE'}</span><input class="sv-name" id="sdName" value="${esc(s.name)}" aria-label="サービス名"></div></div>
    ${s.status === 'cancelled' ? `<p class="sv-gone">${new Date(s.cancelledAt).toLocaleDateString('ja-JP')} に解約 ・ これまでに ${yen(Ledger.saved(s))} 浮きました</p>` : ''}
    <div class="field"><span>カテゴリ</span><div class="sv-cats" id="sdCat">${Ledger.CATS.map(c => `<button class="${c.k === s.cat ? 'on' : ''}" data-v="${c.k}" style="--cc:${c.c};--cb:${c.bg}">${Ledger.catIcon(c.k, 14)}${c.label}</button>`).join('')}</div></div>
    <div class="field"><span>種類</span>${seg('sdKind', KINDS, s.kind)}</div>
    <div id="sdSub" ${s.kind === 'sub' ? '' : 'hidden'}>
      <div class="sv-2"><label class="field"><span>料金（円）</span><input id="sdPrice" type="number" inputmode="numeric" min="0" value="${s.price || ''}"></label><div class="field"><span>周期</span>${seg('sdCyc', CYCLES, s.cycle || 'month')}</div></div>
      <label class="field"><span>次の更新日</span><input id="sdNext" type="date" value="${Ledger.rollNext(s) || ''}"></label>
      <div class="field"><span>支払い</span>${seg('sdPay', PAYS, s.pay)}</div>
    </div>
    <div class="field"><span>ふだんの使い方</span>${seg('sdFreq', FREQ, s.freq)}</div>
    ${hist.length || perUse(s) ? `<div class="sv-info">${perUse(s) ? `<b>${perUse(s)}</b>` : ''}${hist.length ? `<div class="sv-hist">${hist.map(k => `<span class="${s.checks[k]}"><i></i>${+k.split('-')[1]}月</span>`).join('')}</div>` : ''}</div>` : ''}
    <label class="field"><span>サイトのURL</span><input id="sdUrl" value="${esc(s.url)}" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="https://"></label>
    <label class="field"><span>解約ページのURL</span><input id="sdCancel" value="${esc(s.cancelUrl)}" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="https://"></label>
    <label class="field"><span>メモ</span><textarea id="sdNote" rows="2">${esc(s.note)}</textarea></label>
    <button class="sv-sec" data-va="sec" data-id="${s.id}"><i class="sv-key"></i><span><b>パスワード</b><small>${s.hasLogin ? 'SECURITY に登録あり（中身は金庫の中）' : 'まだ登録していません'}</small></span><em>${s.hasLogin ? '開く' : '登録する'} ›</em></button>
    <div class="row2 es-act">${s.status === 'cancelled'
      ? `<button class="btn ghost" data-va="del" data-id="${s.id}">台帳から消す</button><button class="btn" data-va="back" data-id="${s.id}">また使い始めた</button>`
      : `<button class="btn ghost" data-va="cancel" data-id="${s.id}">${s.kind === 'sub' ? '解約した' : '使うのをやめた'}</button><button class="btn" data-va="save" data-id="${s.id}">保存</button>`}</div>
    ${s.cancelUrl && s.status !== 'cancelled' ? `<a class="es-open" href="${esc(s.cancelUrl)}" target="_blank" rel="noopener noreferrer">解約ページを開く ›</a>` : ''}`, { cls: 'tall', onClose: () => { sheet = null; } });
  Ledger.hydrate(sheet.el);
  const S = sheet.el;
  S.querySelectorAll('.es-seg,.sv-cats').forEach(g => g.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; g.querySelectorAll('button').forEach(z => z.classList.toggle('on', z === b)); if (g.id === 'sdKind') S.querySelector('#sdSub').hidden = b.dataset.v !== 'sub'; }));
};
const readSheet = () => {
  const S = sheet.el, v = id => S.querySelector(id)?.value ?? '', on = id => S.querySelector(id + ' .on')?.dataset.v || '';
  return { name: v('#sdName').trim(), cat: on('#sdCat') || 'other', kind: on('#sdKind') || 'free', price: Math.max(0, parseInt(v('#sdPrice'), 10) || 0), cycle: on('#sdCyc') || 'month', next: v('#sdNext'), pay: on('#sdPay'), freq: on('#sdFreq'), url: v('#sdUrl').trim(), cancelUrl: v('#sdCancel').trim(), note: v('#sdNote') };
};

const act = async (k, b) => {
  const id = b.dataset.id;
  if (k === 'open') openSvc(id);
  if (k === 'grp') {
    const o = opened(), key = tab + ':' + b.dataset.cat, g = b.closest('.sv-grp'), l = Ledger.active().filter(s => s.kind === tab && s.cat === b.dataset.cat);
    const op = !g.classList.contains('open'); o[key] = op; localStorage.setItem(OKEY, JSON.stringify(o));
    g.classList.toggle('open', op); b.setAttribute('aria-expanded', op);
    b.querySelector('.sv-gp').innerHTML = op ? '' : l.slice(0, 5).map(s => Ledger.iconHTML(s, 22)).join('') + (l.length > 5 ? `<u>+${l.length - 5}</u>` : '');
    const gb = g.querySelector('.sv-gb'); gb.innerHTML = op ? l.map(row).join('') : '';
    if (op && !Kit.RM()) gb.querySelectorAll('.sv-row').forEach((r, i) => { r.style.animationDelay = i * 30 + 'ms'; r.classList.add('drop'); });
    Ledger.hydrate(g);
  }
  if (k === 'grpAll') { const o = opened(); Ledger.CATS.forEach(c => { o[tab + ':' + c.k] = b.dataset.v === '1'; }); localStorage.setItem(OKEY, JSON.stringify(o)); body(); }
  if (k === 'add') { const s = await Ledger.pick({ title: 'サービスを追加' }); if (s) { render(); openSvc(s.id); } }
  if (k === 'early') { early = true; $('svBody').querySelector('.sv-wait').outerHTML = stackHTML(pending(stockMonth())); wireStack(); Ledger.hydrate($('svBody')); }
  if (k === 'save') { const p = readSheet(); if (!p.name) { toast('名前を入れてください', false); return; } Ledger.update(id, p); closeSheet(); render(); Kit.success('保存しました'); }
  if (k === 'cancel') {
    const s = Ledger.get(id); if (sheet) Ledger.update(id, readSheet());
    if (!confirm(`${s.name} を「${s.kind === 'sub' ? '解約した' : '使うのをやめた'}」にしますか？\n（解約・退会したサービスの一覧に移ります）`)) return;
    const before = Ledger.totalSaved(); Ledger.cancel(id); closeSheet(); render();
    Kit.success(s.kind === 'sub' ? '解約しました' : 'おつかれさま');
    if (hoshi) { hoshi.base = 5; hoshi.set(5); $('svSay').textContent = s.kind === 'sub' ? `おお〜、${s.name}解約できたね〜。浮いたお金、増えたよ〜` : 'うへ〜、すっきりしたね〜'; }
    const el = $('svSaved'); if (el && Ledger.totalSaved() > before) { const to = Ledger.totalSaved(); Kit.count(el, to, { fmt: yen, ms: 900 }); }
    if (s.hasLogin) setTimeout(() => toast('パスワードは SECURITY に残っています。退会したら消してOK'), 1600);
  }
  if (k === 'back') { Ledger.restore(id); closeSheet(); render(); toast('使っているサービスに戻しました'); }
  if (k === 'del') { const s = Ledger.get(id); if (confirm(`${s.name} を台帳から消しますか？${s.hasLogin ? '\n（SECURITY のパスワードは残ります）' : ''}`)) { Ledger.remove(id); closeSheet(); goneList(); render(); } }
  if (k === 'icon') {
    const s = Ledger.get(id);
    const how = await choose('アイコン', [{ k: 'photo', label: '写真から選ぶ' }, { k: 'shot', label: 'スクショからタップで切り抜く' }, ...(s.icon ? [{ k: 'clear', label: '画像を外す' }] : [])]);
    if (how === 'photo') { if (await Ledger.pickIconPhoto(id)) Kit.success(); openSvc(id); render(); }
    if (how === 'shot') Ledger.iconFromShot([id], () => { openSvc(id); render(); });
    if (how === 'clear') { await Ledger.clearIcon(id); openSvc(id); render(); }
    if (!how) openSvc(id);
  }
  if (k === 'shot') {
    const ids = Ledger.active().filter(s => !s.icon).map(s => s.id);
    if (!ids.length) { toast('アイコンのないサービスはありません'); return; }
    Ledger.iconFromShot(ids, () => render());
  }
  if (k === 'gone') goneList();
  if (k === 'sec') { closeSheet(); Security.openFor(id); }
};
const choose = (title, opts) => new Promise(res => {
  closeSheet(); let done = false;
  sheet = Kit.sheet(`<div class="es-h"><span class="lbl en">SELECT</span><b>${esc(title)}</b></div><div class="ch-list">${opts.map(o => `<button class="btn ghost" data-v="${o.k}">${esc(o.label)}</button>`).join('')}</div>`, { onClose: () => { sheet = null; if (!done) res(null); } });
  sheet.el.querySelector('.ch-list').onclick = e => { const b = e.target.closest('button'); if (!b) return; done = true; res(b.dataset.v); closeSheet(); };
});
const goneList = () => {
  closeSheet();
  const l = Ledger.all().filter(s => s.status === 'cancelled').sort((a, b) => (b.cancelledAt || 0) - (a.cancelledAt || 0));
  sheet = Kit.sheet(`<div class="es-h"><span class="lbl en">CANCELLED</span><b>解約・退会したサービス</b></div>
    <p class="sx-note">これまでに浮いたお金 <b>${yen(Ledger.totalSaved())}</b></p>
    ${l.length ? l.map(s => `<button class="sv-row" data-va="open" data-id="${s.id}">${Ledger.iconHTML(s, 40)}<span class="t"><b>${esc(s.name)}</b><small>${new Date(s.cancelledAt).toLocaleDateString('ja-JP')} ・ ${yen(Ledger.saved(s))} 浮いた</small></span><i class="chev"></i></button>`).join('') : '<p class="sx-empty">まだありません</p>'}`, { cls: 'tall', onClose: () => { sheet = null; } });
  Ledger.hydrate(sheet.el);
};

// ---- 入口 ----
const open = () => { early = false; C().show('service'); render(true); };
const wire = () => {
  if (mounted) return; mounted = true;
  $('svBack').onclick = () => { closeSheet(); C().show('home'); };
  const route = e => { const b = e.target.closest('[data-va]'); if (b) act(b.dataset.va, b); };
  $('service').addEventListener('click', route);
  document.body.addEventListener('click', e => { if (e.target.closest('.ksheet')) route(e); });
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();

// メニューのひとこと（11文字以内）
const tileText = () => {
  const act = Ledger.active(); if (!act.length) return 'まだ登録なし';
  const p = pending(stockMonth()); if (inSeason() && p.length) return `棚卸し あと${p.length}件`;
  const so = soon(); if (so.length) { const d = daysTo(so[0].next), t = `${so[0].name} ${d ? d + '日後' : '今日'}更新`; return t.length <= 11 ? t : `${d ? d + '日後' : '今日'}に更新あり`; }
  const rv = act.filter(isReview).length; if (rv) return `見直し候補 ${rv}件`;
  const mon = Ledger.subs().reduce((a, s) => a + s.monthly, 0); const t = `月${yen(mon)}・${Ledger.subs().length}件`; return t.length <= 11 ? t : `月${yen(mon)}`;
};
// お知らせのチラシ用：月末の棚卸し
const stock = () => { const m = stockMonth(); return { season: inSeason(), month: m, list: pending(m).map(s => ({ id: s.id, name: s.name, price: Math.round(Ledger.monthly(s)), kind: label(KINDS, s.kind), icon: Ledger.iconHTML(s, 34) })) }; };
const reply = (id, ans) => { const s = Ledger.get(id); if (s) Ledger.update(id, { checks: { ...(s.checks || {}), [stockMonth()]: ans } }); };
window.Service = Object.freeze({ stock, reply, open, tileText, isReview });
})();
