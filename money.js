// cuse money.js — MONEY（ユウカ）
// ・口座ごとの残高（デビット2枚・PayPay・現金）。「残高を合わせる」でずれた分は使途不明として記録
// ・家計簿：今までの記録（cuse.v1.money）をそのまま使う。チャットからの記録もここに入る
// ・固定費：自分で入れたもの＋サービス台帳のサブスク。引き落とし日が来たら自動で家計簿に入り、口座から減る
//   引き落とし日に残高が足りなくなりそうなら、口座ごとに先回りして知らせる
// ・支払い待ち：払う予定・滞納、立て替え（貸し）・借り、割り勘
// ・給料日：今日使えるお金（急な出費があれば翌日から組み直す）、給料日のあとの見込み、貯金目標、買う予定
// 金額はGASには送らない（チャットに渡すのは今までどおり「今月の支出合計」だけ）
(() => {
'use strict';
const $ = id => document.getElementById(id);
const { esc } = Kit;
const C = () => window.CUSE;
const toast = (t, ok = true) => C().toast(t, ok);
const WKEY = 'cuse.v1.wallet';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => ymd(new Date());
const addD = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
const md = s => { const d = parse(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
const WD = ['日', '月', '火', '水', '木', '金', '土'];
const mdw = s => `${md(s)}（${WD[parse(s).getDay()]}）`;
const yen = n => (n < 0 ? '−' : '') + '¥' + Math.abs(Math.round(n || 0)).toLocaleString('ja-JP');
const neg = n => n ? '−' + yen(n).slice(1) : '¥0';
const days = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);

// ---- 口座・カテゴリの初期値 ----
const ACCTS0 = [
  { k: 'debitA', name: 'デビットA', tag: 'DEBIT A', g: ['#cfe0ff', '#9dbcf5'], ink: '#1d3a78', type: 'card' },
  { k: 'debitB', name: 'デビットB', tag: 'DEBIT B', g: ['#e3d9ff', '#b9a4f5'], ink: '#3b2a85', type: 'card' },
  { k: 'paypay', name: 'PayPay', tag: 'PayPay', g: ['#ffd2dc', '#ff9fb4'], ink: '#8a1f3a', type: 'pay' },
  { k: 'cash', name: '現金', tag: 'CASH', g: ['#e2f5e8', '#b8e3c6'], ink: '#1f5a3a', type: 'cash' },
];
// カテゴリのアイコン（線画）と色（パステル12色）
const ICONS = {
  meal: '<path d="M4 11h16a8 8 0 0 1-16 0zM8 7c0-1.2 1-1.2 1-2.6M12 7c0-1.2 1-1.2 1-2.6"/>',
  dine: '<path d="M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M16 3c-2 1.5-2.5 4-2.5 7h2.5v11"/>',
  daily: '<path d="M5 8h14l-1.5 11h-11zM9 8a3 3 0 0 1 6 0"/>',
  train: '<rect x="6" y="3.5" width="12" height="13" rx="3"/><path d="M6 11h12M9 20l-1.5 1.5M15 20l1.5 1.5M9.5 14h.01M14.5 14h.01"/>',
  game: '<rect x="3.5" y="8" width="17" height="9" rx="4.5"/><path d="M8 11v3M6.5 12.5h3M15.5 12h.01M17.5 13.5h.01"/>',
  drink: '<path d="M6 4h12l-1.5 7a4.5 4.5 0 0 1-9 0zM12 15.5V20M8.5 20h7"/>',
  house: '<path d="M4 11l8-6.5 8 6.5v8.5h-5v-5.5h-6v5.5H4z"/>',
  other: '<circle cx="6.5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="17.5" cy="12" r="1.4"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M4 13h16M12 9v11M12 9c-1.5-3-5-3-5-1s3 1 5 1c2 0 5 1 5-1s-3.5-2-5 1"/>',
  cloth: '<path d="M9 4l3 2 3-2 5 3-2 4-2-1v10H8V10l-2 1-2-4z"/>',
  book: '<path d="M5 4.5h10a2 2 0 0 1 2 2V20H7a2 2 0 0 1-2-2zM17 17H7a2 2 0 0 0-2 2"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 17.5h2"/>',
  beauty: '<path d="M12 3c3 4 5 6.5 5 9.5a5 5 0 0 1-10 0C7 9.5 9 7 12 3z"/>',
  health: '<rect x="4" y="7" width="16" height="12" rx="3"/><path d="M12 10v6M9 13h6M9 7V5h6v2"/>',
  pet: '<circle cx="7" cy="10" r="1.8"/><circle cx="17" cy="10" r="1.8"/><circle cx="10" cy="6.5" r="1.8"/><circle cx="14" cy="6.5" r="1.8"/><path d="M8 17c0-2.5 2-4.5 4-4.5s4 2 4 4.5c0 1.5-2 2-4 2s-4-.5-4-2z"/>',
  q: '<circle cx="12" cy="12" r="8.5"/><path d="M9.8 9.6a2.3 2.3 0 1 1 3.2 2.1c-.6.3-1 .8-1 1.5v.6M12 16.8h.01"/>',
};
const COLORS = [['#fff3d6', '#c98a10'], ['#ffe6ee', '#c0466e'], ['#efeaff', '#6a52c8'], ['#e6f6ec', '#2f8a58'], ['#e8f1ff', '#3a64b8'], ['#fff0e2', '#c0702a'], ['#e4f6f6', '#2a8a8a'], ['#fde8f7', '#b04a9a'], ['#f1f5df', '#6a8a1c'], ['#eef0f6', '#5e6480'], ['#ffeceb', '#c0504a'], ['#e9ecff', '#4a52c0']];
const CATS0 = [['食費', 'meal', 0], ['外食', 'dine', 5], ['日用品', 'daily', 3], ['交通', 'train', 4], ['娯楽', 'game', 2], ['交際', 'drink', 1], ['固定費', 'house', 6], ['その他', 'other', 9], ['使途不明', 'q', 10]].map(([k, icon, c]) => ({ k, icon, c }));

// ---- 保存データ ----
let W = null;
const load = () => {
  if (W) return W;
  try { W = JSON.parse(localStorage.getItem(WKEY) || 'null'); } catch (e) { W = null; }
  if (!W) {
    W = { v: 1, setupAt: 0, accts: ACCTS0.map(a => ({ ...a, base: 0, baseAt: 0 })), def: 'debitA', cats: CATS0, tx: [], fixed: [], owe: [], wants: [], quick: [], goal: { name: '同棲資金', target: 500000, monthly: 0, saved: 0 }, salary: { take: 0, acct: 'debitA' }, salaryDone: {}, posted: {} };
    // 前の版の「給料の使い道」から、手取りと買う予定を引き継ぐ
    try {
      const plans = JSON.parse(localStorage.getItem('cuse.v1.plans') || '{}'), keys = Object.keys(plans).sort();
      const last = keys.length ? plans[keys[keys.length - 1]] : null;
      if (last) { if (last.take) W.salary.take = last.take; (last.wants || []).filter(w => !w.bought).forEach(w => W.wants.push({ id: w.id || uid(), name: w.name, amount: w.amount || 0, must: !!w.must, date: w.date || '' })); }
    } catch (e) {}
  }
  W.cats.forEach(c => { if (c.c == null) c.c = 9; });
  if (!W.cats.some(c => c.k === '使途不明')) W.cats.push({ k: '使途不明', icon: 'q', c: 10 });
  return W;
};
const save = () => { try { localStorage.setItem(WKEY, JSON.stringify(W)); } catch (e) {} };
const items = () => C().moneyList();              // app.js の S.money（家計簿）と同じ配列
const saveItems = () => C().saveMoney();
const acct = k => load().accts.find(a => a.k === k) || load().accts[0];
const catOf = k => load().cats.find(c => c.k === k) || load().cats.find(c => c.k === 'その他') || load().cats[0];
const catIcon = (k, size = 18) => { const c = catOf(k), col = COLORS[c.c % COLORS.length]; return `<span class="mn-ci" style="--cb:${col[0]};--cc:${col[1]};--s:${size + 14}px"><svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${col[1]}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[c.icon] || ICONS.other}</svg></span>`; };
const catColor = k => COLORS[catOf(k).c % COLORS.length];

// ---- 残高 ----
// 口座の残高 ＝ 合わせた時の額 ＋ そのあとの収入・移動 − そのあとの支出（家計簿）
const bal = k => {
  const a = acct(k), w = load();
  if (!w.setupAt) return 0;
  let b = a.base;
  w.tx.forEach(t => { if ((t.at || 0) < a.baseAt) return; if (t.to === k) b += t.amount; if (t.from === k) b -= t.amount; });
  items().forEach(x => { if ((x.acct || w.def) === k && (x.at || 0) >= a.baseAt) b -= x.amount; });
  return b;
};
const total = () => load().accts.reduce((s, a) => s + bal(a.k), 0);

// ---- 給料日（15日。土日なら前の平日） ----
const paydayOf = (y, m) => { const d = new Date(y, m, 15); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1); return ymd(d); };
const nextPayday = (from = today()) => { const d = parse(from); let p = paydayOf(d.getFullYear(), d.getMonth()); if (p <= from) p = paydayOf(d.getFullYear(), d.getMonth() + 1); return p; };
const lastPayday = (from = today()) => { const d = parse(from); let p = paydayOf(d.getFullYear(), d.getMonth()); if (p > from) p = paydayOf(d.getFullYear(), d.getMonth() - 1); return p; };

// ---- 固定費・サブスクの引き落とし日 ----
const clampDay = (y, m, day) => { const last = new Date(y, m + 1, 0).getDate(); return ymd(new Date(y, m, Math.min(day, last))); };
const fixedDates = (f, from, to) => { const out = []; let d = parse(from); d = new Date(d.getFullYear(), d.getMonth(), 1); for (let i = 0; i < 40; i++) { const s = clampDay(d.getFullYear(), d.getMonth(), f.day); if (s > to) break; if (s >= from) out.push(s); d.setMonth(d.getMonth() + 1); } return out; };
const stepBack = (s, cyc) => { const d = parse(s); if (cyc === 'year') d.setFullYear(d.getFullYear() - 1); else if (cyc === 'week') d.setDate(d.getDate() - 7); else { const day = d.getDate(); d.setMonth(d.getMonth() - 1); if (d.getDate() !== day) d.setDate(0); } return ymd(d); };
const stepFwd = (s, cyc) => { const d = parse(s); if (cyc === 'year') d.setFullYear(d.getFullYear() + 1); else if (cyc === 'week') d.setDate(d.getDate() + 7); else { const day = d.getDate(); d.setMonth(d.getMonth() + 1); if (d.getDate() !== day) d.setDate(0); } return ymd(d); };
const subDates = (s, from, to) => {
  if (!s.next) return [];
  let d = s.next; const out = [];
  let n = 0; while (d > from && n++ < 400) d = stepBack(d, s.cycle);
  n = 0; while (d <= to && n++ < 400) { if (d >= from) out.push(d); d = stepFwd(d, s.cycle); }
  return out;
};
// これから出ていく予定（期間内）
const upcoming = (from, to) => {
  const w = load(), out = [];
  w.fixed.forEach(f => fixedDates(f, from, to).forEach(d => out.push({ date: d, name: f.name, amount: f.amount, acct: f.acct || w.def, kind: 'fixed', id: f.id, approx: f.approx })));
  if (window.Ledger) Ledger.subs().forEach(s => { if (s.price) subDates(s, from, to).forEach(d => out.push({ date: d, name: s.name, amount: Math.round(s.price), acct: s.pay || w.def, kind: 'sub', id: s.id })); });
  return out.sort((a, b) => a.date.localeCompare(b.date));
};

// ---- 引き落とし日が来たら家計簿に入れる（同じものは2回入れない） ----
const tick = () => {
  const w = load(); if (!w.setupAt) return 0;
  const from = ymd(new Date(w.setupAt)), to = today();
  const have = new Set(items().filter(x => x.fx).map(x => x.fx));
  let n = 0;
  upcoming(from, to).forEach(u => {
    const key = `${u.kind}:${u.id}:${u.date}`; if (have.has(key)) return;
    const at = Math.max(w.setupAt + 1, parse(u.date).getTime() + 9 * 36e5);
    items().push({ id: uid(), date: u.date, amount: u.amount, cat: '固定費', text: u.name, at, acct: u.acct, fx: key }); n++;
  });
  if (n) saveItems();
  return n;
};

// ---- 先回りの残高チェック（口座ごと・次の35日） ----
const forecast = () => {
  const w = load(), t = today(), to = addD(t, 35), out = [];
  if (!w.setupAt) return out;
  const ev = upcoming(addD(t, 1), to).map(u => ({ ...u, sign: -1 }));
  w.owe.filter(o => !o.done && (o.kind === 'pay' || o.kind === 'borrow') && o.acct).forEach(o => ev.push({ date: o.due && o.due > t ? o.due : addD(t, 1), name: o.name, amount: o.amount, acct: o.acct, sign: -1 }));
  if (w.salary.take > 0) { let p = nextPayday(t); while (p <= to) { ev.push({ date: p, name: '給料', amount: w.salary.take, acct: w.salary.acct, sign: 1 }); p = nextPayday(p); } }
  ev.sort((a, b) => a.date.localeCompare(b.date) || a.sign - b.sign);
  w.accts.forEach(a => {
    let b = bal(a.k);
    for (const e of ev) { if (e.acct !== a.k) continue; b += e.sign * e.amount; if (b < 0) { out.push({ acct: a, date: e.date, name: e.name, short: -b }); break; } }
  });
  return out;
};

// ---- 今日使えるお金・給料日のあと ----
const plan = () => {
  const w = load(), t = today(), np = nextPayday(t), left = Math.max(1, days(t, np));
  const due = upcoming(t, addD(np, -1)).filter(u => !items().some(x => x.fx === `${u.kind}:${u.id}:${u.date}`));
  const dueSum = due.reduce((s, u) => s + u.amount, 0);
  const oweSum = w.owe.filter(o => !o.done && (o.kind === 'pay' || o.kind === 'borrow')).reduce((s, o) => s + o.amount, 0);
  const lendSum = w.owe.filter(o => !o.done && o.kind === 'lend').reduce((s, o) => s + o.amount, 0);
  const mustSum = w.wants.filter(x => x.must && !x.done).reduce((s, x) => s + x.amount, 0);
  const cyc = lastPayday(t), savedThis = (w.goal.log || []).filter(l => l.at >= parse(cyc).getTime()).reduce((s, l) => s + l.amount, 0);
  const goalLeft = Math.max(0, (w.goal.monthly || 0) - savedThis);
  const spentToday = items().filter(x => !x.fx && x.date === t).reduce((s, x) => s + x.amount, 0);
  const free = total() - dueSum - oweSum - mustSum - goalLeft;
  const perToday = Math.floor((free + spentToday) / left);
  const todayLeft = perToday - spentToday;
  const tomorrow = left > 1 ? Math.floor((free - Math.max(0, todayLeft)) / (left - 1)) : perToday;
  // 給料日のあと（次の期間）
  const np2 = nextPayday(np), nd = days(np, np2);
  const nextDue = upcoming(np, addD(np2, -1));
  const nextFixed = nextDue.reduce((s, u) => s + u.amount, 0);
  const take = w.salary.take || 0;
  const after = take - nextFixed - (w.goal.monthly || 0);
  return { np, left, due, dueSum, oweSum, lendSum, mustSum, goalLeft, free, perToday, todayLeft, spentToday, tomorrow, np2, nd, nextDue, nextFixed, take, after, perDayAfter: Math.floor(after / Math.max(1, nd)) };
};

// ---- ユウカのひとこと ----
const line = () => {
  const w = load();
  if (!w.setupAt) return [1, 'まずは今の残高を教えてください、先生。そこから全部計算します。'];
  const t = today(), late = w.owe.filter(o => !o.done && (o.kind === 'pay' || o.kind === 'borrow') && o.due && o.due < t);
  if (late.length) return [3, `${late[0].name}が${days(late[0].due, t)}日遅れています。今日中に払っておきましょう、先生。`];
  const fc = forecast(); if (fc.length) return [4, `${fc[0].acct.name}、${md(fc[0].date)}の${fc[0].name}で${yen(fc[0].short)}足りなくなります。入金しておいてください。`];
  const p = plan();
  if (p.todayLeft < 0) return [3, `今日の分、${yen(-p.todayLeft)}使いすぎです。明日から調整しますからね、先生。`];
  if (w.salary.take && !w.salaryDone[lastPayday()] && lastPayday() >= ymd(new Date(w.setupAt))) return [2, 'お給料、入りましたか？ 給料日のタブで記録してください。'];
  return [2, `今日はあと${yen(p.todayLeft)}使えます。この調子です、先生。`];
};

// ---- 画面 ----
let tab = 'book', yu = null, sheet = null, month = today().slice(0, 7), flipped = null;
const TABS = [
  { k: 'book', label: '家計簿', color: '#8a5a0c', svg: '<svg width="52" height="58" viewBox="0 0 72 78" aria-hidden="true"><path d="M12 4 H60 V70 l-6-5 -6 5 -6-5 -6 5 -6-5 -6 5 -6-5 -6 5z" fill="#fff8e2" stroke="#d6a32c" stroke-width="2.5" stroke-linejoin="round"/><path d="M20 18 H52 M20 28 H44 M20 38 H48" stroke="#d6a32c" stroke-width="2.5" stroke-linecap="round"/><text x="52" y="56" text-anchor="end" font-family="Inter Tight, sans-serif" font-weight="500" font-size="11" fill="#a8761c">¥</text></svg>' },
  { k: 'fixed', label: '固定費', color: '#3a64b8', svg: '<svg width="52" height="58" viewBox="0 0 72 78" aria-hidden="true"><rect x="8" y="14" width="56" height="56" rx="10" fill="#eef4ff" stroke="#4a7ad8" stroke-width="2.5"/><path d="M8 30 H64" stroke="#4a7ad8" stroke-width="2.5"/><path d="M22 8 V20 M50 8 V20" stroke="#4a7ad8" stroke-width="2.5" stroke-linecap="round"/><circle cx="24" cy="44" r="3" fill="#4a7ad8"/><circle cx="36" cy="44" r="3" fill="#a9c2f0"/><circle cx="48" cy="44" r="3" fill="#a9c2f0"/><circle cx="24" cy="57" r="3" fill="#a9c2f0"/><circle cx="36" cy="57" r="6" fill="#ffd6e5" stroke="#4a7ad8" stroke-width="2"/></svg>' },
  { k: 'owe', label: '支払い待ち', color: '#a8581a', svg: '<svg width="52" height="58" viewBox="0 0 72 78" aria-hidden="true"><rect x="6" y="22" width="60" height="44" rx="8" fill="#fff1e4" stroke="#e0863a" stroke-width="2.5"/><path d="M8 26 L36 48 L64 26" fill="none" stroke="#e0863a" stroke-width="2.5" stroke-linejoin="round"/></svg>' },
  { k: 'pay', label: '給料日', color: '#5a46b0', svg: '<svg width="52" height="58" viewBox="0 0 72 78" aria-hidden="true"><ellipse cx="36" cy="46" rx="27" ry="22" fill="#f3eeff" stroke="#8a6ee0" stroke-width="2.5"/><path d="M14 36 l-6-8 10 3" fill="#f3eeff" stroke="#8a6ee0" stroke-width="2.5" stroke-linejoin="round"/><circle cx="24" cy="42" r="2.5" fill="#8a6ee0"/><path d="M60 46 h5" stroke="#8a6ee0" stroke-width="2.5" stroke-linecap="round"/><path d="M24 66 v6 M46 66 v6" stroke="#8a6ee0" stroke-width="3" stroke-linecap="round"/><rect x="30" y="22" width="14" height="4" rx="2" fill="#8a6ee0"/><circle cx="37" cy="12" r="7" fill="#ffe29a" stroke="#c98a10" stroke-width="2"/></svg>' },
];

const cardHTML = a => {
  const b = bal(a.k), recent = items().filter(x => (x.acct || load().def) === a.k).sort((x, y) => (y.at || 0) - (x.at || 0)).slice(0, 3);
  return `<button class="mn-acard${flipped === a.k ? ' flip' : ''} t-${a.type}" data-ma="flip" data-k="${a.k}" style="--g1:${a.g[0]};--g2:${a.g[1]};--ink:${a.ink}" aria-label="${esc(a.name)} 残高 ${yen(b)}">
    <span class="f"><span class="tg">${esc(a.tag)}${a.type === 'card' ? '<i class="chip"></i>' : a.type === 'pay' ? '<i class="dot"></i>' : '<i class="coin"></i>'}</span><b class="en">${Math.round(b).toLocaleString('ja-JP')}</b></span>
    <span class="bk">${recent.length ? recent.map(x => `<small>${esc(x.text).slice(0, 6)} <i>${yen(x.amount)}</i></small>`).join('') : '<small>記録なし</small>'}</span></button>`;
};

const render = (enter = false) => {
  const w = load(); tick();
  const tot = total();
  $('mnHero').innerHTML = `
    <div class="sh-top"><div class="mn-sum"><span class="lbl en">TOTAL BALANCE</span><b class="mn-big" id="mnTot">${w.setupAt ? yen(tot) : '—'}</b><button class="mn-adj" data-ma="adjust">${w.setupAt ? '残高を合わせる ›' : '今の残高を入れる ›'}</button></div><div class="sh-chibi" id="mnYu"></div></div>
    <div class="mn-cards">${w.accts.map(cardHTML).join('')}</div>
    <p class="sh-say" id="mnSay"></p>`;
  yu = Kit.chibi($('mnYu'), 'yuuka', { ex: enter ? 6 : 1 });
  const [ex, text] = line(); $('mnSay').textContent = text; $('mnSay').classList.add('in'); yu.base = ex;
  if (enter) { setTimeout(() => yu.set(ex), 1200); if (w.setupAt) Kit.count($('mnTot'), tot, { fmt: yen }); } else yu.set(ex, false);
  const late = w.owe.filter(o => !o.done && (o.kind === 'pay' || o.kind === 'borrow') && o.due && o.due < today()).length;
  Kit.tabs($('mnTabs'), TABS.map(t => ({ ...t, badge: t.k === 'owe' && w.owe.filter(o => !o.done).length ? w.owe.filter(o => !o.done).length : t.k === 'fixed' && forecast().length ? '!' : '' })), tab, k => { tab = k; body(true); });
  if (late) $('mnTabs').querySelector('[data-k=owe] em')?.classList.add('late');
  body(enter);
  C().renderStatus && C().renderStatus();
};
const body = (anim = false) => {
  const h = $('mnBody');
  h.innerHTML = tab === 'book' ? bookHTML() : tab === 'fixed' ? fixedHTML() : tab === 'owe' ? oweHTML() : payHTML();
  h.querySelectorAll('.sx-card').forEach((c, i) => { if (anim && !Kit.RM()) c.style.animationDelay = i * 60 + 'ms'; c.classList.add('in'); });
  h.querySelectorAll('[data-count]').forEach(el => Kit.count(el, +el.dataset.count, { fmt: yen }));
  h.querySelectorAll('.mn-bar i').forEach((el, i) => { const w = el.dataset.w; if (Kit.RM()) { el.style.width = w; return; } el.style.width = '0'; setTimeout(() => { el.style.width = w; }, 80 + i * 40); });
  Ledger.hydrate(h);
};

// 家計簿
const bookHTML = () => {
  const L = items().filter(x => x.date.slice(0, 7) === month).sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
  const sum = L.reduce((s, x) => s + x.amount, 0);
  const [y, m] = month.split('-').map(Number), prevKey = `${m === 1 ? y - 1 : y}-${pad(m === 1 ? 12 : m - 1)}`;
  const prev = items().filter(x => x.date.slice(0, 7) === prevKey).reduce((s, x) => s + x.amount, 0);
  const by = {}; L.forEach(x => { by[x.cat] = (by[x.cat] || 0) + x.amount; });
  const cats = Object.entries(by).sort((a, b) => b[1] - a[1]);
  const diff = sum - prev;
  const days_ = {}; L.forEach(x => (days_[x.date] = days_[x.date] || []).push(x));
  return `<div class="sx-card">
    <div class="mn-mh"><button data-ma="mprev" aria-label="前の月">‹</button><div><span>${y}年${m}月の支出</span><b data-count="${sum}">${yen(sum)}</b></div><button data-ma="mnext" aria-label="次の月"${month >= today().slice(0, 7) ? ' disabled' : ''}>›</button></div>
    ${prev ? `<span class="mn-diff ${diff <= 0 ? 'g' : 'p'}">先月より ${diff <= 0 ? '−' : '＋'}${yen(Math.abs(diff)).slice(1)}</span>` : ''}
    ${cats.length ? `<div class="mn-bar">${cats.map(([k, v]) => `<i data-w="${(v / sum * 100).toFixed(2)}%" style="background:linear-gradient(90deg,${catColor(k)[0]},${catColor(k)[1]}55)"></i>`).join('')}</div>
    <div class="mn-cc">${cats.map(([k, v]) => `<span style="background:${catColor(k)[0]}">${esc(k)} <b>${Math.round(v).toLocaleString()}</b></span>`).join('')}</div>` : '<p class="sx-empty">この月の記録はまだありません</p>'}
  </div>
  ${Object.keys(days_).map(d => `<div class="sx-card mn-day"><div class="mn-dh"><b>${mdw(d)}</b><small>${yen(days_[d].reduce((s, x) => s + x.amount, 0))}</small></div>
    ${days_[d].map(x => `<button class="mn-row" data-ma="edit" data-id="${x.id}">${catIcon(x.cat)}<span class="t"><b>${esc(x.text)}</b><small>${esc(x.cat)} ・ ${esc(acct(x.acct || load().def).name)}${x.fx ? ' ・ 自動' : ''}</small></span><b class="a">${yen(x.amount)}</b></button>`).join('')}</div>`).join('')}
  <button class="sv-add" data-ma="cats">カテゴリを編集する（名前・アイコン・色）</button>`;
};

// 固定費
const fixedHTML = () => {
  const w = load(), t = today(), to = addD(t, 34), up = upcoming(t, to);
  const monthly = w.fixed.reduce((s, f) => s + f.amount, 0) + (window.Ledger ? Ledger.subs().reduce((s, x) => s + x.monthly, 0) : 0);
  const fc = forecast();
  return `${fc.length ? `<div class="sx-card mn-warn">${fc.map(f => `<div><b>${esc(f.acct.name)}が ${yen(f.short)} 足りなくなります</b><small>${mdw(f.date)} の ${esc(f.name)} のとき。それまでに入金かチャージを</small></div>`).join('')}</div>` : ''}
  <div class="sx-card"><div class="sx-hd"><b>毎月の固定費</b><small>月 ${yen(monthly)}</small></div>
    <div class="mn-up">${up.length ? up.map(u => `<button class="mn-row" data-ma="${u.kind === 'sub' ? 'svc' : 'fixedEdit'}" data-id="${u.id}">${u.kind === 'sub' ? Ledger.iconHTML(Ledger.get(u.id), 32) : catIcon('固定費', 16)}<span class="t"><b>${esc(u.name)}${u.approx ? '<i class="mn-ap">だいたい</i>' : ''}</b><small>${mdw(u.date)} ・ ${esc(acct(u.acct).name)}${u.kind === 'sub' ? ' ・ サブスク' : ''}${items().some(x => x.fx === `${u.kind}:${u.id}:${u.date}`) ? ' ・ 引き落とし済み' : ''}</small></span><b class="a">${yen(u.amount)}</b></button>`).join('') : '<p class="sx-empty">これから1か月の引き落としはありません</p>'}</div>
  </div>
  <div class="row2 mn-2"><button class="sv-add" data-ma="fixedAdd">＋ 固定費（家賃・電気など）</button><button class="sv-add" data-ma="subAdd">＋ サブスク</button></div>
  <p class="sx-foot">サブスクは SERVICE の台帳から自動で入ります。引き落とし日が来たら家計簿に入り、口座から減ります</p>`;
};

// 支払い待ち
const OWE = { pay: '払う', lend: '貸している', borrow: '借りている' };
const oweHTML = () => {
  const w = load(), t = today(), open = w.owe.filter(o => !o.done).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));
  const done = w.owe.filter(o => o.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 5);
  const row = o => { const late = (o.kind !== 'lend') && o.due && o.due < t, d = o.due ? days(t, o.due) : null;
    return `<div class="mn-owe ${o.kind}${late ? ' late' : ''}"><span class="k">${OWE[o.kind]}</span><div class="t"><b>${esc(o.name)}</b><small>${o.who ? esc(o.who) + ' ・ ' : ''}${o.due ? (late ? `${-d}日遅れ` : d === 0 ? '今日まで' : `${mdw(o.due)}まで`) : '期限なし'}${o.acct ? ' ・ ' + esc(acct(o.acct).name) : ''}</small></div><b class="a">${yen(o.amount)}</b><button class="btn sm" data-ma="oweDone" data-id="${o.id}">${o.kind === 'lend' ? '返ってきた' : '払った'}</button></div>`; };
  const sum = k => open.filter(o => o.kind === k).reduce((s, o) => s + o.amount, 0);
  return `<div class="sx-card"><div class="mn-ot"><div class="p"><span>払う・借り</span><b>${yen(sum('pay') + sum('borrow'))}</b></div><div class="g"><span>貸している</span><b>${yen(sum('lend'))}</b></div></div>
    ${open.length ? open.map(row).join('') : '<p class="sx-empty">支払い待ちはありません</p>'}</div>
  <div class="row2 mn-2"><button class="sv-add" data-ma="oweAdd">＋ 支払い・貸し借り</button><button class="sv-add" data-ma="split">＋ 割り勘・立て替え</button></div>
  ${done.length ? `<div class="sx-card"><div class="sx-hd"><b>済んだもの</b></div>${done.map(o => `<div class="mn-owe done"><span class="k">${OWE[o.kind]}</span><div class="t"><b>${esc(o.name)}</b><small>${new Date(o.doneAt).toLocaleDateString('ja-JP')}</small></div><b class="a">${yen(o.amount)}</b><button class="x" data-ma="oweDel" data-id="${o.id}" aria-label="消す">×</button></div>`).join('')}</div>` : ''}`;
};

// 給料日
const payHTML = () => {
  const w = load(), p = plan(), t = today(), lp = lastPayday(t);
  const askSalary = w.setupAt && !w.salaryDone[lp] && lp >= ymd(new Date(w.setupAt)) && lp <= t;
  const g = w.goal, pct = g.target ? Math.min(100, g.saved / g.target * 100) : 0;
  return `${askSalary ? `<div class="sx-card mn-sal"><b>${md(lp)} のお給料、入りましたか？</b><div class="row2"><input id="mnSal" type="number" inputmode="numeric" value="${w.salary.take || ''}" placeholder="手取り"><button class="btn" data-ma="salary">入った</button></div><small>${esc(acct(w.salary.acct).name)} に入金として記録します（口座は下で変えられます）</small></div>` : ''}
  <div class="sx-card mn-today"><div class="mn-tl"><span>今日使えるお金</span><b class="${p.todayLeft < 0 ? 'neg' : ''}" data-count="${p.todayLeft}">${yen(p.todayLeft)}</b><small>今日の目安 ${yen(p.perToday)} ・ 使った ${yen(p.spentToday)}</small></div>
    <div class="mn-tr"><div><span>明日から1日</span><b>${yen(p.tomorrow)}</b></div><div><span>給料日まで</span><b>${p.left}日</b></div></div>
    <details class="mn-how"><summary>計算のしかた</summary>
      <div class="mn-calc"><span>残高の合計</span><b>${yen(total())}</b><span>給料日までの固定費・サブスク</span><b>${neg(p.dueSum)}</b><span>支払い待ち・借り</span><b>${neg(p.oweSum)}</b><span>買う予定（絶対）</span><b>${neg(p.mustSum)}</b><span>今期の貯金（残り）</span><b>${neg(p.goalLeft)}</b><span class="s">自由に使えるお金</span><b class="s">${yen(p.free)}</b></div>
      <p class="sx-note">急な出費があっても、次の日から1日の目安を自動で組み直します。</p></details>
  </div>
  <div class="sx-card"><div class="sx-hd"><b>${md(p.np)} の給料日のあと</b><small>${md(p.np)}〜${md(addD(p.np2, -1))}</small></div>
    ${p.take ? `<div class="mn-calc"><span>手取り</span><b>${yen(p.take)}</b><span>固定費・サブスク</span><b>${neg(p.nextFixed)}</b><span>貯金</span><b>${neg(g.monthly || 0)}</b><span class="s">自由に使えるお金</span><b class="s">${yen(p.after)}</b><span>1日あたり</span><b>${yen(p.perDayAfter)}</b></div>` : '<p class="sx-empty">手取りを入れると、給料日のあとの見込みが出ます</p>'}
    <div class="mn-set"><label>手取り<input id="mnTake" type="number" inputmode="numeric" value="${w.salary.take || ''}" placeholder="例 280000"></label><label>入る口座<select id="mnSalAcct">${w.accts.map(a => `<option value="${a.k}"${a.k === w.salary.acct ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label><button class="btn ghost sm" data-ma="takeSave">保存</button></div>
  </div>
  <div class="sx-card"><div class="sx-hd"><b>貯金：${esc(g.name)}</b><small>${yen(g.saved)} / ${yen(g.target)}</small></div>
    <div class="mn-goal"><i style="width:${pct}%"></i></div>
    <div class="mn-set"><label>毎月<input id="mnGm" type="number" inputmode="numeric" value="${g.monthly || ''}" placeholder="例 50000"></label><button class="btn ghost sm" data-ma="goalSave">保存</button><button class="btn sm" data-ma="goalAdd">貯金した</button></div>
  </div>
  <div class="sx-card"><div class="sx-hd"><b>買う予定</b><button class="btn sm ghost" data-ma="wantAdd">＋ 追加</button></div>
    ${w.wants.filter(x => !x.done).length ? w.wants.filter(x => !x.done).map(x => `<div class="mn-want"><span class="mn-must ${x.must ? 'on' : ''}">${x.must ? '絶対' : 'できたら'}</span><div class="t"><b>${esc(x.name)}</b><small>${x.date ? mdw(x.date) + 'までに' : ''}${x.from ? ' ・ ' + esc(x.from) : ''}</small></div><b class="a">${yen(x.amount)}</b><button class="btn sm" data-ma="wantBuy" data-id="${x.id}">買った</button></div>`).join('') : '<p class="sx-empty">ありません</p>'}
  </div>`;
};

// ---- 記録シート ----
const closeSheet = () => { if (sheet) { const s = sheet; sheet = null; s.close(); } };
const segA = (id, v) => `<div class="es-seg" id="${id}">${load().accts.map(a => `<button class="${a.k === v ? 'on' : ''}" data-v="${a.k}">${esc(a.name)}</button>`).join('')}</div>`;
const catPick = (id, v) => `<div class="mn-cp" id="${id}">${load().cats.filter(c => c.k !== '使途不明' || v === '使途不明').map(c => `<button class="${c.k === v ? 'on' : ''}" data-v="${esc(c.k)}">${catIcon(c.k, 16)}<small>${esc(c.k)}</small></button>`).join('')}</div>`;
const wireSeg = S => S.querySelectorAll('.es-seg,.mn-cp').forEach(g => g.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; g.querySelectorAll('button').forEach(z => z.classList.toggle('on', z === b)); g.dispatchEvent(new Event('pick')); }));
const openRecord = (x = null) => {
  closeSheet();
  const w = load(), isNew = !x, d = x || { amount: '', cat: '食費', acct: w.def, text: '', date: today() };
  sheet = Kit.sheet(`
    <div class="es-h"><span class="lbl en">${isNew ? 'RECORD' : 'EDIT'}</span><b>${isNew ? '記録する' : '記録を直す'}</b></div>
    ${isNew ? `<div class="es-seg mn-kind" id="rcKind"><button class="on" data-v="out">支出</button><button data-v="in">収入</button><button data-v="move">移動・チャージ</button></div>` : ''}
    ${isNew && w.quick.length ? `<div class="mn-quick">${w.quick.map(q => `<button data-ma="quick" data-id="${q.id}">${catIcon(q.cat, 14)}<span>${esc(q.label)}<b>${yen(q.amount)}</b></span></button>`).join('')}</div>` : ''}
    <div class="mn-amt"><span>¥</span><input id="rcAmt" type="number" inputmode="numeric" value="${d.amount}" placeholder="0" aria-label="金額"></div>
    <div id="rcOut"><div class="field"><span>カテゴリ</span>${catPick('rcCat', d.cat)}</div>
      <label class="field"><span>メモ</span><input id="rcText" value="${esc(d.text)}" placeholder="例：急な飲み（梅田）"></label></div>
    <div class="field"><span id="rcAL">支払い</span>${segA('rcAcct', d.acct || w.def)}</div>
    <div class="field" id="rcToF" hidden><span>入れる先</span>${segA('rcTo', 'paypay')}</div>
    <label class="field"><span>日付</span><input id="rcDate" type="date" value="${d.date}"></label>
    ${x && x.fx ? '<p class="sx-note">固定費・サブスクから自動で入った記録です</p>' : ''}
    <div class="row2 es-act">${isNew ? '<button class="btn ghost" id="rcQ">ボタンにする</button>' : '<button class="btn ghost" id="rcDel">削除</button>'}<button class="btn" id="rcOk">${isNew ? '記録する' : '保存'}</button></div>`, { onClose: () => { sheet = null; } });
  const S = sheet.el, q = s => S.querySelector(s); wireSeg(S);
  const kind = () => q('#rcKind .on')?.dataset.v || 'out';
  if (q('#rcKind')) q('#rcKind').addEventListener('pick', () => { const k = kind(); q('#rcOut').hidden = k === 'move'; q('#rcToF').hidden = k !== 'move'; q('#rcAL').textContent = k === 'in' ? '入った口座' : k === 'move' ? '出す口座' : '支払い'; q('#rcCat').closest('.field').hidden = k !== 'out'; });
  setTimeout(() => q('#rcAmt').focus(), 380);
  const read = () => ({ amount: Math.round(+q('#rcAmt').value || 0), cat: q('#rcCat .on')?.dataset.v || 'その他', text: q('#rcText').value.trim(), acct: q('#rcAcct .on')?.dataset.v || w.def, to: q('#rcTo .on')?.dataset.v, date: q('#rcDate').value || today() });
  q('#rcOk').onclick = () => {
    const r = read(); if (r.amount <= 0) { toast('金額を入れてください', false); q('#rcAmt').focus(); return; }
    if (!isNew) { Object.assign(x, { amount: r.amount, cat: r.cat, text: r.text || r.cat, acct: r.acct, date: r.date }); saveItems(); closeSheet(); render(); Kit.success('保存しました'); return; }
    const k = kind();
    if (k === 'out') { items().push({ id: uid(), date: r.date, amount: r.amount, cat: r.cat, text: r.text || r.cat, at: Date.now(), acct: r.acct }); saveItems(); w.def = r.acct; }
    if (k === 'in') w.tx.push({ id: uid(), at: Date.now(), date: r.date, amount: r.amount, to: r.acct, text: r.text || '収入' });
    if (k === 'move') { if (r.to === r.acct) { toast('出す口座と入れる先が同じです', false); return; } w.tx.push({ id: uid(), at: Date.now(), date: r.date, amount: r.amount, from: r.acct, to: r.to, text: 'チャージ・移動' }); }
    save(); closeSheet(); tab = k === 'out' ? tab : tab; render(); Kit.success('記録しました'); afterRecord();
  };
  if (q('#rcDel')) q('#rcDel').onclick = () => { if (!confirm('この記録を消しますか？')) return; const L = items(), i = L.indexOf(x); if (i >= 0) L.splice(i, 1); saveItems(); closeSheet(); render(); };
  if (q('#rcQ')) q('#rcQ').onclick = () => { const r = read(); if (r.amount <= 0 || kind() !== 'out') { toast('支出の金額を入れてから押してください', false); return; } const label = prompt('ボタンの名前', r.text || r.cat); if (!label) return; w.quick.push({ id: uid(), label: label.trim(), amount: r.amount, cat: r.cat, acct: r.acct }); save(); toast('ワンタップ記録に追加しました'); openRecord(); };
};
const afterRecord = () => { const p = plan(); if (yu) { if (p.todayLeft < 0) { yu.flash(3, 2400); $('mnSay').textContent = `今日の分、${yen(-p.todayLeft)}使いすぎです。明日から1日${yen(p.tomorrow)}にしますからね。`; } else { yu.flash(5, 1800); $('mnSay').textContent = '記録しました。……ちゃんと付けてえらいです、先生。'; } } };

// ---- 残高を合わせる ----
const openAdjust = () => {
  closeSheet(); const w = load(), first = !w.setupAt;
  sheet = Kit.sheet(`<div class="es-h"><span class="lbl en">BALANCE</span><b>${first ? '今の残高を入れる' : '残高を合わせる'}</b></div>
    <p class="sx-note">${first ? '銀行アプリ・PayPay・財布を見て、今の残高を入れてください。ここから先は記録に合わせて自動で増減します。' : '実際の残高を入れると、ずれた分を「使途不明」（多いときは「残高調整」の収入）として記録します。'}</p>
    ${w.accts.map(a => `<label class="field mn-ab"><span><i style="background:linear-gradient(135deg,${a.g[0]},${a.g[1]})"></i>${esc(a.name)}${first ? '' : ` <small>記録上 ${yen(bal(a.k))}</small>`}</span><input type="number" inputmode="numeric" data-k="${a.k}" value="${first ? '' : Math.round(bal(a.k))}" placeholder="0"></label>`).join('')}
    <div class="row2 es-act"><button class="btn" id="abOk">${first ? 'はじめる' : '合わせる'}</button></div>`, { onClose: () => { sheet = null; } });
  sheet.el.querySelector('#abOk').onclick = () => {
    const now = Date.now(); let unk = 0;
    sheet.el.querySelectorAll('input[data-k]').forEach(i => {
      const a = acct(i.dataset.k), v = Math.round(+i.value || 0);
      if (first) { a.base = v; a.baseAt = now; return; }
      const diff = v - bal(a.k); if (!diff) return;
      if (diff < 0) { items().push({ id: uid(), date: today(), amount: -diff, cat: '使途不明', text: '使途不明（残高合わせ）', at: now, acct: a.k, unk: 1 }); unk += -diff; }
      else w.tx.push({ id: uid(), at: now, date: today(), amount: diff, to: a.k, text: '残高調整' });
    });
    if (first) w.setupAt = now;
    saveItems(); save(); closeSheet(); render();
    if (first) Kit.success('はじめました');
    else if (unk) { yu && yu.flash(3, 2400); $('mnSay').textContent = `${yen(unk)}が使途不明です。……何に使ったか思い出したら、家計簿で直してくださいね。`; }
    else Kit.success('合わせました');
  };
};

// ---- 固定費 ----
const openFixed = f0 => {
  closeSheet(); const w = load(), isNew = !f0, f = f0 || { id: uid(), name: '', amount: '', day: 27, acct: w.def, approx: false };
  sheet = Kit.sheet(`<div class="es-h"><span class="lbl en">FIXED</span><b>${isNew ? '固定費を追加' : esc(f.name)}</b></div>
    <label class="field"><span>名前</span><input id="fxN" value="${esc(f.name)}" placeholder="例：家賃・電気代・スマホ"></label>
    <div class="sv-2"><label class="field"><span>金額</span><input id="fxA" type="number" inputmode="numeric" value="${f.amount}"></label><label class="field"><span>毎月の引き落とし日</span><input id="fxD" type="number" inputmode="numeric" min="1" max="31" value="${f.day}"></label></div>
    <div class="field"><span>引き落とし口座</span>${segA('fxAc', f.acct)}</div>
    <div class="es-sw"><span><b>月によって変わる</b><small>電気代など。「だいたい」で入れて、払ったら家計簿で直せます</small></span><button class="sw${f.approx ? ' on' : ''}" id="fxAp"></button></div>
    <div class="row2 es-act">${isNew ? '' : '<button class="btn ghost" id="fxDel">削除</button>'}<button class="btn" id="fxOk">保存</button></div>`, { onClose: () => { sheet = null; } });
  const S = sheet.el, q = s => S.querySelector(s); wireSeg(S); let ap = !!f.approx;
  q('#fxAp').onclick = () => { ap = !ap; q('#fxAp').classList.toggle('on', ap); };
  q('#fxOk').onclick = () => { const n = q('#fxN').value.trim(), a = Math.round(+q('#fxA').value || 0), d = Math.min(31, Math.max(1, Math.round(+q('#fxD').value || 1))); if (!n || !a) { toast('名前と金額を入れてください', false); return; }
    Object.assign(f, { name: n, amount: a, day: d, acct: q('#fxAc .on')?.dataset.v || w.def, approx: ap }); if (isNew) { f.created = Date.now(); w.fixed.push(f); } save(); closeSheet(); render(); Kit.success('保存しました'); };
  if (q('#fxDel')) q('#fxDel').onclick = () => { if (!confirm(`${f.name} を消しますか？（今までの家計簿の記録は残ります）`)) return; w.fixed = w.fixed.filter(z => z.id !== f.id); save(); closeSheet(); render(); };
};

// ---- 支払い待ち ----
const openOwe = () => {
  closeSheet(); const w = load();
  sheet = Kit.sheet(`<div class="es-h"><span class="lbl en">PAYMENT</span><b>支払い・貸し借りを追加</b></div>
    <div class="es-seg" id="owK"><button class="on" data-v="pay">払う予定</button><button data-v="lend">貸している</button><button data-v="borrow">借りている</button></div>
    <label class="field"><span>なに？</span><input id="owN" placeholder="例：電気代・飲み会の立て替え"></label>
    <div class="sv-2"><label class="field"><span>金額</span><input id="owA" type="number" inputmode="numeric"></label><label class="field"><span>期限</span><input id="owD" type="date"></label></div>
    <label class="field"><span>相手（あれば）</span><input id="owW" placeholder="例：山下さん"></label>
    <div class="field"><span>口座</span>${segA('owAc', w.def)}</div>
    <div class="row2 es-act"><button class="btn" id="owOk">追加</button></div>`, { onClose: () => { sheet = null; } });
  const S = sheet.el, q = s => S.querySelector(s); wireSeg(S);
  q('#owOk').onclick = () => { const n = q('#owN').value.trim(), a = Math.round(+q('#owA').value || 0); if (!n || !a) { toast('なにと金額を入れてください', false); return; }
    w.owe.push({ id: uid(), kind: q('#owK .on').dataset.v, name: n, amount: a, due: q('#owD').value, who: q('#owW').value.trim(), acct: q('#owAc .on')?.dataset.v || w.def, done: false, at: Date.now() }); save(); closeSheet(); render(); Kit.success('追加しました'); };
};
const openSplit = () => {
  closeSheet(); const w = load();
  sheet = Kit.sheet(`<div class="es-h"><span class="lbl en">SPLIT</span><b>割り勘・立て替え</b></div>
    <label class="field"><span>なに？</span><input id="spN" placeholder="例：梅田の飲み会"></label>
    <div class="sv-2"><label class="field"><span>合計</span><input id="spT" type="number" inputmode="numeric"></label><label class="field"><span>人数（自分も入れて）</span><input id="spP" type="number" inputmode="numeric" value="4" min="2"></label></div>
    <div class="es-sw"><span><b>自分がまとめて払った</b><small>オン：みんなの分を立て替え ／ オフ：誰かに払ってもらった</small></span><button class="sw on" id="spMe"></button></div>
    <label class="field"><span>相手</span><input id="spW" placeholder="例：岡池山"></label>
    <div class="field"><span>口座</span>${segA('spAc', w.def)}</div>
    <div class="mn-calc" id="spR"></div>
    <div class="row2 es-act"><button class="btn" id="spOk">記録する</button></div>`, { onClose: () => { sheet = null; } });
  const S = sheet.el, q = s => S.querySelector(s); wireSeg(S); let me = true;
  const calc = () => { const tot = Math.round(+q('#spT').value || 0), n = Math.max(2, Math.round(+q('#spP').value || 2)), mine = Math.ceil(tot / n); q('#spR').innerHTML = tot ? `<span>自分の分</span><b>${yen(mine)}</b><span>${me ? '立て替え（返ってくる）' : '払ってもらった（返す）'}</span><b>${yen(me ? tot - mine : mine)}</b>` : ''; return { tot, n, mine }; };
  q('#spT').oninput = q('#spP').oninput = calc;
  q('#spMe').onclick = () => { me = !me; q('#spMe').classList.toggle('on', me); calc(); };
  q('#spOk').onclick = () => { const { tot, mine } = calc(), name = q('#spN').value.trim() || '割り勘', who = q('#spW').value.trim(), ac = q('#spAc .on')?.dataset.v || w.def; if (!tot) { toast('合計を入れてください', false); return; }
    if (me) { items().push({ id: uid(), date: today(), amount: mine, cat: '交際', text: `${name}（自分の分）`, at: Date.now(), acct: ac }); w.tx.push({ id: uid(), at: Date.now(), date: today(), amount: tot - mine, from: ac, text: `${name}（立て替え）` }); w.owe.push({ id: uid(), kind: 'lend', name, amount: tot - mine, who, acct: ac, due: '', done: false, at: Date.now(), split: 1 }); }
    else w.owe.push({ id: uid(), kind: 'borrow', name, amount: mine, who, acct: ac, due: addD(today(), 7), done: false, at: Date.now() });
    saveItems(); save(); closeSheet(); render(); Kit.success('記録しました'); };
};

// ---- カテゴリの編集 ----
const openCats = () => {
  closeSheet(); const w = load();
  const draw = () => { sheet.el.querySelector('#ctL').innerHTML = w.cats.map((c, i) => `<div class="mn-ce"><button class="ci" data-ci="${i}">${catIcon(c.k, 18)}</button><input value="${esc(c.k)}" data-cn="${i}" ${c.k === '使途不明' || c.k === '固定費' ? 'disabled' : ''}><button class="mv" data-cu="${i}" aria-label="上へ">▲</button>${c.k === '使途不明' || c.k === '固定費' ? '<span class="x"></span>' : `<button class="x" data-cd="${i}" aria-label="消す">×</button>`}</div>`).join(''); };
  sheet = Kit.sheet(`<div class="es-h"><span class="lbl en">CATEGORY</span><b>カテゴリを編集</b></div><p class="sx-note">アイコンを押すと、絵と色を選べます。名前を変えると、今までの記録も新しい名前になります。</p><div id="ctL"></div><button class="sv-add" id="ctAdd">＋ カテゴリを追加</button><div id="ctPick"></div>`, { cls: 'tall', onClose: () => { sheet = null; render(); } });
  draw(); const S = sheet.el;
  S.addEventListener('change', e => { const i = e.target.dataset.cn; if (i == null) return; const nw = e.target.value.trim(), old = w.cats[i].k; if (!nw || w.cats.some((c, j) => c.k === nw && j != i)) { e.target.value = old; return; } w.cats[i].k = nw; items().forEach(x => { if (x.cat === old) x.cat = nw; }); w.quick.forEach(x => { if (x.cat === old) x.cat = nw; }); saveItems(); save(); draw(); });
  S.addEventListener('click', e => {
    const up = e.target.closest('[data-cu]'); if (up) { const i = +up.dataset.cu; if (i > 0) { [w.cats[i - 1], w.cats[i]] = [w.cats[i], w.cats[i - 1]]; save(); draw(); } }
    const dl = e.target.closest('[data-cd]'); if (dl) { const c = w.cats[+dl.dataset.cd]; if (confirm(`「${c.k}」を消しますか？（記録は「その他」になります）`)) { items().forEach(x => { if (x.cat === c.k) x.cat = 'その他'; }); w.cats.splice(+dl.dataset.cd, 1); saveItems(); save(); draw(); } }
    const ci = e.target.closest('[data-ci]'); if (ci) { const i = +ci.dataset.ci; S.querySelector('#ctPick').innerHTML = `<div class="mn-pick"><b>「${esc(w.cats[i].k)}」の絵と色</b><div class="ic">${Object.keys(ICONS).map(k => `<button data-pi="${k}" class="${w.cats[i].icon === k ? 'on' : ''}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#3a4060" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</svg></button>`).join('')}</div><div class="co">${COLORS.map((c, j) => `<button data-pc="${j}" class="${w.cats[i].c === j ? 'on' : ''}" style="background:${c[0]};--cc:${c[1]}" aria-label="色${j + 1}"></button>`).join('')}</div></div>`; S.querySelector('#ctPick').dataset.i = i; S.querySelector('#ctPick').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
    const pi = e.target.closest('[data-pi]'), pc = e.target.closest('[data-pc]');
    if (pi || pc) { const i = +S.querySelector('#ctPick').dataset.i; if (pi) w.cats[i].icon = pi.dataset.pi; if (pc) w.cats[i].c = +pc.dataset.pc; save(); draw(); S.querySelectorAll('#ctPick [data-pi]').forEach(b => b.classList.toggle('on', b.dataset.pi === w.cats[i].icon)); S.querySelectorAll('#ctPick [data-pc]').forEach(b => b.classList.toggle('on', +b.dataset.pc === w.cats[i].c)); }
    if (e.target.id === 'ctAdd') { const n = prompt('新しいカテゴリの名前'); if (n && n.trim() && !w.cats.some(c => c.k === n.trim())) { w.cats.splice(w.cats.length - 1, 0, { k: n.trim(), icon: 'other', c: (w.cats.length * 5) % 12 }); save(); draw(); } }
  });
};

// ---- 操作 ----
const act = async (k, b) => {
  const w = load(), id = b.dataset.id;
  if (k === 'flip') { if (!w.setupAt) { openAdjust(); return; } flipped = flipped === b.dataset.k ? null : b.dataset.k; b.classList.toggle('flip', flipped === b.dataset.k); $('mnHero').querySelectorAll('.mn-acard').forEach(c => { if (c !== b) c.classList.remove('flip'); }); }
  if (k === 'adjust') openAdjust();
  if (k === 'add') { if (!w.setupAt) { openAdjust(); return; } openRecord(); }
  if (k === 'edit') openRecord(items().find(x => x.id === id));
  if (k === 'quick') { const q = w.quick.find(z => z.id === id); items().push({ id: uid(), date: today(), amount: q.amount, cat: q.cat, text: q.label, at: Date.now(), acct: q.acct }); saveItems(); closeSheet(); render(); Kit.success(`${q.label} ${yen(q.amount)}`); afterRecord(); }
  if (k === 'mprev' || k === 'mnext') { const [y, m] = month.split('-').map(Number), d = new Date(y, m - 1 + (k === 'mprev' ? -1 : 1), 1); month = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; body(); }
  if (k === 'cats') openCats();
  if (k === 'fixedAdd') openFixed(null);
  if (k === 'fixedEdit') openFixed(w.fixed.find(f => f.id === id));
  if (k === 'subAdd') { const s = await Ledger.pick({ title: 'どのサブスク？' }); if (s) { if (s.kind !== 'sub') Ledger.update(s.id, { kind: 'sub' }); C().show('service'); Service.open(); setTimeout(() => toast('料金・更新日・支払い口座を入れてください'), 600); setTimeout(() => document.querySelector(`#service [data-va=open][data-id="${s.id}"]`)?.click(), 700); } }
  if (k === 'svc') { Service.open(); setTimeout(() => document.querySelector(`#service [data-va=open][data-id="${id}"]`)?.click(), 500); }
  if (k === 'oweAdd') openOwe();
  if (k === 'split') openSplit();
  if (k === 'oweDone') {
    const o = w.owe.find(z => z.id === id); o.done = true; o.doneAt = Date.now();
    if (o.kind === 'lend') w.tx.push({ id: uid(), at: Date.now(), date: today(), amount: o.amount, to: o.acct || w.def, text: `${o.name}（返ってきた）` });
    else items().push({ id: uid(), date: today(), amount: o.amount, cat: o.split ? '交際' : o.kind === 'borrow' ? '交際' : 'その他', text: o.name, at: Date.now(), acct: o.acct || w.def });
    saveItems(); save(); render(); Kit.success(o.kind === 'lend' ? '返ってきました' : '払いました'); yu && yu.flash(5, 1800);
  }
  if (k === 'oweDel') { w.owe = w.owe.filter(z => z.id !== id); save(); body(); }
  if (k === 'salary') { const v = Math.round(+$('mnSal').value || 0); if (!v) return; const lp = lastPayday(); w.tx.push({ id: uid(), at: Date.now(), date: lp, amount: v, to: w.salary.acct, text: '給料' }); w.salaryDone[lp] = v; if (!w.salary.take) w.salary.take = v; save(); render(); Kit.success('おつかれさまでした'); yu && yu.flash(5, 2000); }
  if (k === 'takeSave') { w.salary.take = Math.round(+$('mnTake').value || 0); w.salary.acct = $('mnSalAcct').value; save(); body(); Kit.success('保存しました'); }
  if (k === 'goalSave') { w.goal.monthly = Math.round(+$('mnGm').value || 0); save(); body(); Kit.success('保存しました'); }
  if (k === 'goalAdd') { const v = Math.round(+prompt('いくら貯金しましたか？（口座から貯金に移したら記録）', w.goal.monthly || '') || 0); if (!v) return; const ac = w.salary.acct || w.def; w.goal.saved += v; (w.goal.log = w.goal.log || []).push({ at: Date.now(), amount: v }); w.tx.push({ id: uid(), at: Date.now(), date: today(), amount: v, from: ac, text: `貯金（${w.goal.name}）` }); save(); render(); Kit.success('貯金しました'); yu && yu.flash(5, 2000); }
  if (k === 'wantAdd') { const n = prompt('買うもの'); if (!n) return; const a = Math.round(+prompt('いくらくらい？') || 0); const must = confirm('「絶対」買うものですか？（OK＝絶対／キャンセル＝できたら）'); w.wants.push({ id: uid(), name: n.trim(), amount: a, must, date: '' }); save(); body(); }
  if (k === 'wantBuy') { const x = w.wants.find(z => z.id === id); x.done = true; items().push({ id: uid(), date: today(), amount: x.amount, cat: 'その他', text: x.name, at: Date.now(), acct: w.def }); saveItems(); save(); render(); Kit.success('買いました'); }
};

// ---- 入口 ----
const open = () => { C().show('money'); render(true); };
const wire = () => {
  $('mnBack').onclick = () => { closeSheet(); C().show('home'); };
  const route = e => { const b = e.target.closest('[data-ma]'); if (b) act(b.dataset.ma, b); };
  $('money').addEventListener('click', route);
  document.body.addEventListener('click', e => { if (e.target.closest('.ksheet')) route(e); });
  $('mnFab').onclick = () => act('add', $('mnFab'));
  tick();
  C().renderStatus && C().renderStatus();
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();

// メニュー・上の帯に出すもの（11文字以内）
const tileText = () => {
  const w = load(); if (!w.setupAt) return '残高がまだ未入力';
  const t = today(), late = w.owe.filter(o => !o.done && o.kind !== 'lend' && o.due && o.due < t).length;
  if (late) return `支払い遅れ ${late}件`;
  if (forecast().length) return '残高不足の見込みあり';
  const p = plan(); return `今日あと${yen(p.todayLeft)}`;
};
const statusText = () => load().setupAt ? { label: '残高', value: yen(total()), neg: total() < 0 } : null;
// お知らせのチラシ用：近い支払い・払った・金額の直し
const dues = (n = 3) => { const w = load(), t = today(), to = addD(t, n), nm = k => k ? acct(k).name : '';
  const a = w.owe.filter(o => !o.done && o.kind !== 'lend' && o.due && o.due <= to).map(o => ({ kind: 'owe', id: o.id, name: o.name, amount: o.amount, due: o.due, left: days(t, o.due), late: Math.max(0, -days(t, o.due)), acct: nm(o.acct) }));
  const b = w.setupAt ? upcoming(addD(t, 1), to).map(u => ({ kind: u.kind, id: u.id, name: u.name, amount: u.amount, due: u.date, left: days(t, u.date), late: 0, acct: nm(u.acct) })) : [];
  return a.concat(b).sort((x, y) => x.due.localeCompare(y.due)); };
const short = () => { const to = addD(today(), 7); return forecast().filter(f => f.date <= to).map(f => ({ acct: f.acct.name, date: f.date, name: f.name, short: f.short })); };
const payOwe = id => { const w = load(), o = w.owe.find(z => z.id === id); if (!o || o.done) return; o.done = true; o.doneAt = Date.now(); items().push({ id: uid(), date: today(), amount: o.amount, cat: o.split || o.kind === 'borrow' ? '交際' : 'その他', text: o.name, at: Date.now(), acct: o.acct || w.def }); saveItems(); save(); };
const setAmt = (kind, id, n) => { const w = load(); if (kind === 'owe') { const o = w.owe.find(z => z.id === id); if (o) o.amount = n; } else if (kind === 'fixed') { const f = w.fixed.find(z => z.id === id); if (f) f.amount = n; } else if (kind === 'sub' && window.Ledger) Ledger.update(id, { price: n }); save(); };
window.Money = Object.freeze({ dues, short, payOwe, setAmt, open, tileText, statusText, defAcct: () => load().def, tick, addWant: (name, amount, from) => { load().wants.push({ id: uid(), name, amount: amount || 0, must: false, date: '', from: from || '' }); save(); } });
})();
