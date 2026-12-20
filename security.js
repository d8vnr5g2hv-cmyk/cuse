// cuse security.js — SECURITY（ヒナ）
// 中身はすべて Vault（vault.js）の中。ここで扱う平文は、金庫が開いている間だけメモリにある
// ・パスワード：登録／作る／コピー／漏洩チェック（HIBP・k-匿名）／使い回しと古さの検出
// ・2段階認証：設定の有無、バックアップコードの保管
// ・メール：どのメールをどのサービスに使っているか（乗っ取られたときの被害範囲）
// ・点検：重要アカウントの点検リスト、金庫の設定（Face ID・パスワード変更・リセット）
(() => {
'use strict';
const $ = id => document.getElementById(id);
const { esc, mono } = Kit;
const C = () => window.CUSE;                       // app.js が用意する道具（toast・show・バックアップ）
const toast = (t, ok = true) => C().toast(t, ok);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const DAY = 864e5;
const SUMMARY = 'cuse.v1.secSummary';               // メニュー用の件数だけ（秘密は入れない）

const TFA = [
  { k: 'none', label: 'なし' }, { k: 'sms', label: 'SMS' }, { k: 'app', label: '認証アプリ' },
  { k: 'passkey', label: 'パスキー' }, { k: 'other', label: 'その他' }
];
const tfaLabel = k => (TFA.find(t => t.k === k) || TFA[0]).label;
const CHECKS = [
  { k: 'pw', label: 'パスワードを変えた' }, { k: 'tfa', label: '2段階認証がオン' },
  { k: 'log', label: 'ログイン履歴を見た' }, { k: 'dev', label: '端末を整理した' }
];
const defaultKeys = () => DEFAULT_KEYS.map((n, i) => ({ id: 'k' + i, name: n, done: {} }));
const DEFAULT_KEYS = ['Apple ID', 'Google（Gmail）', 'GitHub', 'デビットA の銀行', 'デビットB の銀行', 'PayPay', '携帯キャリア'];

// ---- ヒナのひとこと ----
const LINE = {
  none: [1, 'パスワードの金庫を作っておきましょう。鍵は先生しか持てないようにするわ。'],
  locked: [1, '鍵がかかってるわ。開けるなら、先生本人だって確かめさせて。'],
  empty: [1, 'まずはよく使うサービスから登録して。全部じゃなくていいわ。'],
  leaked: n => [3, `漏れたパスワードが${n}件。……先にそこから片付けて、先生。`],
  reused: n => [3, `同じパスワードの使い回しが${n}件あるわ。ひとつずつ変えていきましょう。`],
  no2fa: name => [1, `大事なアカウントに2段階認証がないの。${name}から設定して。`],
  old: n => [1, `1年以上変えてないパスワードが${n}件。時間があるときでいいわ。`],
  good: [5, '問題なし。……よくやったわね、先生。'],
  changed: [5, '変えたのね。……えらいわ、先生。'],
  pwned: [4, '……これ、漏れてるわ。すぐ別のパスワードにして。'],
  safe: [2, '漏れた記録はなかったわ。'],
  lockedNow: [1, '鍵をかけたわ。'],
};

// ---- 状態 ----
let tab = 'pw', hina = null, query = '', pillT = 0, curSheet = null, openKey = null;
const V = () => Vault.read();

// ---- 点数と問題の洗い出し ----
const analyze = d => {
  const items = d.items, now = Date.now();
  const byPw = {}; items.forEach(x => { if (x.pw) (byPw[x.pw] = byPw[x.pw] || []).push(x.id); });
  const reusedIds = new Set(Object.values(byPw).filter(a => a.length > 1).flat());
  const leaked = items.filter(x => x.leaked || x.pwned > 0);
  const reused = items.filter(x => reusedIds.has(x.id));
  const no2fa = items.filter(x => x.important && (!x.tfa || x.tfa === 'none'));
  const old = items.filter(x => x.pw && x.pwAt && now - x.pwAt > 365 * DAY);
  const weak = items.filter(x => x.pw && x.pw.length < 10);
  let score = null;
  if (items.length) {
    score = 100 - Math.min(45, leaked.length * 15) - Math.min(25, reused.length * 5) - Math.min(18, no2fa.length * 6)
      - Math.min(5, items.filter(x => !x.important && (!x.tfa || x.tfa === 'none')).length) - Math.min(10, old.length * 2) - Math.min(12, weak.length * 3);
    score = Math.max(0, Math.round(score));
  }
  // 先に対応するもの（重い順）
  const issues = [];
  const seen = new Set();
  const push = (x, kind, text, w) => { const key = x.id + kind; if (seen.has(key)) return; seen.add(key); issues.push({ x, kind, text, w }); };
  leaked.forEach(x => push(x, 'leak', x.pwned > 0 ? `漏洩したパスワード（${x.pwned.toLocaleString()}回）を使用中` : '漏洩したパスワードを使用中', 100));
  reused.forEach(x => push(x, 'reuse', `ほか${byPw[x.pw].length - 1}件と同じパスワード`, 60 + (x.important ? 10 : 0)));
  no2fa.forEach(x => push(x, 'tfa', '2段階認証がオフ', 40));
  weak.forEach(x => push(x, 'weak', `パスワードが短い（${x.pw.length}文字）`, 30));
  old.forEach(x => push(x, 'old', `${Math.floor((now - x.pwAt) / (365 * DAY))}年以上変えていない`, 10));
  issues.sort((a, b) => b.w - a.w);
  const flags = id => ({ leak: leaked.some(x => x.id === id), reuse: reusedIds.has(id), tfa: no2fa.some(x => x.id === id), old: old.some(x => x.id === id), weak: weak.some(x => x.id === id) });
  return { score, leaked, reused, no2fa, old, weak, issues, flags, byPw };
};
const saveSummary = a => {
  try { localStorage.setItem(SUMMARY, JSON.stringify(a ? { score: a.score, issues: new Set(a.issues.map(i => i.x.id)).size, total: V().items.length, at: Date.now() } : null)); } catch (e) {}
};
const summary = () => { try { return JSON.parse(localStorage.getItem(SUMMARY) || 'null'); } catch (e) { return null; } };
const pickLine = (d, a) => {
  if (!d.items.length) return LINE.empty;
  if (a.leaked.length) return LINE.leaked(a.leaked.length);
  if (a.reused.length) return LINE.reused(a.reused.length);
  if (a.no2fa.length) return LINE.no2fa(a.no2fa[0].name);
  if (a.old.length) return LINE.old(a.old.length);
  return LINE.good;
};
const say = ([ex, text], flash = false) => {
  const b = $('sxSay'); if (b) { b.classList.remove('in'); void b.offsetWidth; b.textContent = text; b.classList.add('in'); }
  if (!hina) return;
  if (flash) hina.flash(ex, 2200); else { hina.base = ex; hina.set(ex); }
};

// ---- タブ ----
const TABS = [
  { k: 'pw', label: 'パスワード', color: '#8a6ee0', svg: '<svg width="56" height="58" viewBox="0 0 72 76" aria-hidden="true"><circle cx="26" cy="30" r="17" fill="#f3eeff" stroke="#8a6ee0" stroke-width="2.5"/><circle cx="26" cy="30" r="6" fill="#fff" stroke="#8a6ee0" stroke-width="2.5"/><path d="M38 42l24 24M52 56l6-6M46 50l5-5" stroke="#8a6ee0" stroke-width="3" stroke-linecap="round"/></svg>' },
  { k: 'tfa', label: '2段階認証', color: '#4a7ad8', svg: '<svg width="56" height="58" viewBox="0 0 72 76" aria-hidden="true"><rect x="18" y="6" width="36" height="64" rx="8" fill="#eef4ff" stroke="#4a7ad8" stroke-width="2.5"/><path d="M32 12h8" stroke="#4a7ad8" stroke-width="2.5" stroke-linecap="round"/><path d="M36 26l11 4v8c0 7-5 11-11 13-6-2-11-6-11-13v-8z" fill="#fff" stroke="#4a7ad8" stroke-width="2.2" stroke-linejoin="round"/><text x="36" y="62" text-anchor="middle" font-family="Inter Tight, sans-serif" font-weight="500" font-size="8" fill="#4a7ad8" letter-spacing="1">2FA</text></svg>' },
  { k: 'mail', label: 'メール', color: '#e0628f', svg: '<svg width="56" height="58" viewBox="0 0 72 76" aria-hidden="true"><rect x="6" y="20" width="60" height="44" rx="8" fill="#ffeef4" stroke="#e0628f" stroke-width="2.5"/><path d="M8 24l28 22 28-22" fill="none" stroke="#e0628f" stroke-width="2.5" stroke-linejoin="round"/><circle cx="56" cy="18" r="12" fill="#fff" stroke="#e0628f" stroke-width="2.5"/><text x="56" y="23" text-anchor="middle" font-family="Inter Tight, sans-serif" font-weight="500" font-size="14" fill="#e0628f">@</text></svg>' },
  { k: 'check', label: '点検', color: '#2f8a58', svg: '<svg width="56" height="58" viewBox="0 0 72 76" aria-hidden="true"><path d="M36 6l26 9v20c0 17-12 28-26 34C22 63 10 52 10 35V15z" fill="#e6f6ec" stroke="#2f8a58" stroke-width="2.5" stroke-linejoin="round"/><path d="M24 37l8 8 16-16" fill="none" stroke="#2f8a58" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>' },
];

// ---- 台帳との同期 ----
// ・台帳につながっていない項目（前の版で入れたもの）は、名前から台帳に入れてつなぐ
// ・台帳で名前を変えたら、こちらの表示名もそろえる
// ・台帳の「パスワード登録あり」の印を合わせる（中身は渡さない）
const syncLedger = async () => {
  if (Vault.state() !== 'open') return false;
  const d = V(); let changed = false;
  if (d.items.some(x => !x.sid || (Ledger.get(x.sid) && Ledger.get(x.sid).name !== x.name) || !Ledger.get(x.sid))) {
    await Vault.write(dd => dd.items.forEach(x => {
      if (!x.sid || !Ledger.get(x.sid)) x.sid = Ledger.ensure(x.name || 'サービス').id;
      const l = Ledger.get(x.sid); if (l && l.name !== x.name) x.name = l.name;
    }));
    changed = true;
  }
  const has = new Set(V().items.map(x => x.sid));
  Ledger.all().forEach(l => { if (!!l.hasLogin !== has.has(l.id)) Ledger.update(l.id, { hasLogin: has.has(l.id) }); });
  return changed;
};
let pendingSid = null;
const runPending = () => {
  if (!pendingSid || Vault.state() !== 'open') return;
  const sid = pendingSid; pendingSid = null;
  const x = V().items.find(i => i.sid === sid);
  setTimeout(() => x ? openEdit(x.id) : openEdit(null, { sid }), 300);
};

// ---- 画面全体 ----
const render = (enter = false) => {
  const st = Vault.state();
  if (st === 'open' && !render._sync) { render._sync = true; syncLedger().then(ch => { render._sync = false; if (ch) render(); }).catch(() => { render._sync = false; }); }
  $('secPill').hidden = st !== 'open';
  if (st !== 'open') { closeSheet(); renderClosed(st, enter); return; }
  const d = V(), a = analyze(d); saveSummary(a);
  $('sxHero').innerHTML = `
    <div class="sh-top">
      <div class="sh-score">${Kit.ring(a.score)}<div><span class="lbl en">SAFETY SCORE</span><b>${a.score == null ? 'まだ登録がありません' : a.score >= 80 ? '安全圏です' : a.score >= 60 ? 'あと少しで安全圏' : '要対応が多めです'}</b><small>80点以上で合格</small></div></div>
      <div class="sh-chibi" id="sxHina"></div>
    </div>
    <div class="sh-stats">
      <div class="st-p"><span>漏洩</span><b>${a.leaked.length}</b></div>
      <div class="st-y"><span>使い回し</span><b>${a.reused.length}</b></div>
      <div class="st-b"><span>2段階なし</span><b>${a.no2fa.length}</b></div>
      <div class="st-v"><span>1年以上</span><b>${a.old.length}</b></div>
    </div>
    <p class="sh-say" id="sxSay"></p>`;
  hina = Kit.chibi($('sxHina'), 'hina', { ex: enter ? 6 : 1 });
  const line = pickLine(d, a);
  if (enter) { $('sxSay').textContent = line[1]; $('sxSay').classList.add('in'); hina.base = line[0]; setTimeout(() => hina.set(line[0]), 1200); }
  else say(line);
  $('sxTabs').hidden = false;
  Kit.tabs($('sxTabs'), TABS.map(t => ({ ...t, badge: t.k === 'pw' && a.issues.length ? a.issues.length : '' })), tab, k => { tab = k; renderBody(true); });
  renderBody(enter);
};
const renderClosed = (st, enter) => {
  const s = summary();
  $('sxHero').innerHTML = `
    <div class="sh-top">
      <div class="sh-score">${Kit.ring(st === 'locked' && s ? s.score : null)}<div><span class="lbl en">SAFETY SCORE</span><b>${st === 'none' ? '金庫がまだありません' : '鍵がかかっています'}</b><small>${st === 'locked' && s ? `要対応 ${s.issues}件 ・ 登録 ${s.total}件` : 'この中身はiPhoneの外に出ません'}</small></div></div>
      <div class="sh-chibi" id="sxHina"></div>
    </div>
    <p class="sh-say" id="sxSay"></p>`;
  hina = Kit.chibi($('sxHina'), 'hina', { ex: enter ? 6 : 1 });
  const line = st === 'none' ? LINE.none : LINE.locked;
  $('sxSay').textContent = line[1]; $('sxSay').classList.add('in');
  if (enter) setTimeout(() => hina.set(line[0]), 1200); else hina.set(line[0]);
  $('sxTabs').hidden = true;
  const pk = Vault.pkSupported();
  $('sxBody').innerHTML = st === 'none' ? `
    <div class="sx-card in">
      <b class="sx-h">パスワードの金庫を作る</b>
      <ul class="sx-ul">
        <li>中身はこのiPhoneの中だけ。GAS・Claude・GitHub には送りません</li>
        <li>開くのは Face ID かマスターパスワードだけ。90秒さわらないか、画面から離れると自動で閉じます</li>
        <li><b>マスターパスワードは忘れると戻せません。</b>紙に書いて家に置いておくのがおすすめです</li>
      </ul>
      <button class="btn sx-wide" data-sa="setup">マスターパスワードを決める</button>
    </div>` : `
    <div class="sx-card in sx-unlock">
      ${Vault.hasPasskey() ? `<button class="btn sx-wide sx-face" data-sa="unlockPk"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9v1.5M15 9v1.5M12 9v4h-1M9.5 16c1.5 1.2 3.5 1.2 5 0"/></svg>Face ID で開ける</button>` : ''}
      <button class="btn ${Vault.hasPasskey() ? 'ghost ' : ''}sx-wide" data-sa="unlockPw">マスターパスワードで開ける</button>
      ${!Vault.hasPasskey() && pk ? '<p class="sx-note">開いたあと「点検 → 金庫の設定」から Face ID で開けるようにできます。</p>' : ''}
    </div>`;
};

const renderBody = (anim = false) => {
  if (Vault.state() !== 'open') return;
  const d = V(), a = analyze(d), host = $('sxBody');
  host.innerHTML = tab === 'pw' ? bodyPw(d, a) : tab === 'tfa' ? bodyTfa(d, a) : tab === 'mail' ? bodyMail(d, a) : bodyCheck(d, a);
  if (anim && !Kit.RM()) host.querySelectorAll('.sx-card').forEach((c, i) => { c.style.animationDelay = (i * 60) + 'ms'; c.classList.add('in'); });
  else host.querySelectorAll('.sx-card').forEach(c => c.classList.add('in'));
  Ledger.hydrate(host);
};

const ico = x => { const s = x.sid && Ledger.get(x.sid); if (s) return Ledger.iconHTML(s, 40); const m = mono(x.name); return `<i class="sv-ic" style="background:${m.color}">${esc(m.ch)}</i>`; };
const badges = f => [f.leak && '<em class="bd p">漏洩</em>', f.reuse && '<em class="bd y">使い回し</em>', f.tfa && '<em class="bd b">2段階なし</em>', f.weak && '<em class="bd y">短い</em>', f.old && '<em class="bd v">古い</em>'].filter(Boolean).join('');

const bodyPw = (d, a) => {
  const q = query.trim().toLowerCase();
  const list = d.items.filter(x => !q || (x.name + ' ' + (x.user || '') + ' ' + (x.url || '')).toLowerCase().includes(q)).sort((x, y) => (y.important ? 1 : 0) - (x.important ? 1 : 0) || x.name.localeCompare(y.name, 'ja'));
  return `
  ${a.issues.length ? `<div class="sx-card"><div class="sx-hd"><b>先に対応するもの</b><small>${d.items.length}件 保存中</small></div>
    ${a.issues.slice(0, 5).map(i => `<div class="sx-iss ${i.kind}">${ico(i.x)}<div class="t"><b>${esc(i.x.name)}</b><small>${esc(i.text)}</small></div><button class="btn sm" data-sa="${i.kind === 'tfa' ? 'edit' : 'change'}" data-id="${i.x.id}">${i.kind === 'tfa' ? '設定' : '変える'}</button></div>`).join('')}
    ${a.issues.length > 5 ? `<p class="sx-note">ほか ${a.issues.length - 5}件</p>` : ''}</div>` : ''}
  <div class="sx-tools">
    <button data-sa="gen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 0 1 14-5M20 12a8 8 0 0 1-14 5M18 3v4h-4M6 21v-4h4"/></svg>パスワード生成</button>
    <button data-sa="pwnAll"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>漏洩チェック</button>
    <button data-sa="backup"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 19h14"/></svg>バックアップ</button>
  </div>
  <div class="sx-card">
    <div class="sx-hd"><b>保存しているパスワード</b><button class="btn sm" data-sa="add">＋ 追加</button></div>
    ${d.items.length > 4 ? `<input class="sx-q" id="sxQ" type="search" placeholder="サービス名・ID・URLで探す" value="${esc(query)}" autocomplete="off">` : ''}
    <div class="sx-list">${list.length ? list.map(x => `<button class="sx-row" data-sa="edit" data-id="${x.id}">${ico(x)}<span class="t"><b>${esc(x.name)}${x.important ? '<i class="star" aria-label="重要">★</i>' : ''}</b><small>${esc(x.user || 'ID未入力')}</small><span class="bds">${badges(a.flags(x.id))}</span></span><i class="chev" aria-hidden="true"></i></button>`).join('')
      : `<p class="sx-empty">${q ? '見つかりませんでした' : 'まだありません。「＋ 追加」から、よく使うサービスを入れてください'}</p>`}</div>
  </div>
  <p class="sx-foot">最後のバックアップ ${C().lastBackupText()} ・ この画面の中身はiPhoneの外に出ません</p>`;
};

const bodyTfa = (d, a) => {
  const off = d.items.filter(x => !x.tfa || x.tfa === 'none').sort((x, y) => (y.important ? 1 : 0) - (x.important ? 1 : 0));
  const on = d.items.filter(x => x.tfa && x.tfa !== 'none');
  const codes = d.items.filter(x => (x.codes || []).length);
  return `
  <div class="sx-card"><div class="sx-hd"><b>2段階認証がオフ</b><small>${off.length}件</small></div>
    ${off.length ? off.map(x => `<div class="sx-iss tfa">${ico(x)}<div class="t"><b>${esc(x.name)}${x.important ? '<i class="star">★</i>' : ''}</b><small>${x.important ? '重要なアカウントです' : '設定できるならオンに'}</small></div><button class="btn sm" data-sa="tfaSet" data-id="${x.id}">設定した</button></div>`).join('') : '<p class="sx-empty">ぜんぶオンです</p>'}
  </div>
  <div class="sx-card"><div class="sx-hd"><b>オンになっているもの</b><small>${on.length}件</small></div>
    ${on.length ? on.map(x => `<button class="sx-row" data-sa="edit" data-id="${x.id}">${ico(x)}<span class="t"><b>${esc(x.name)}</b><small>${tfaLabel(x.tfa)}</small></span><i class="chev"></i></button>`).join('') : '<p class="sx-empty">まだありません</p>'}
  </div>
  <div class="sx-card"><div class="sx-hd"><b>バックアップコード</b><small>スマホをなくしたときの入口</small></div>
    ${codes.length ? codes.map(x => { const left = x.codes.filter(c => !(x.used || []).includes(c)).length; return `<button class="sx-row" data-sa="codes" data-id="${x.id}">${ico(x)}<span class="t"><b>${esc(x.name)}</b><small>残り ${left} / ${x.codes.length}</small></span><i class="chev"></i></button>`; }).join('') : '<p class="sx-empty">サービスの編集画面から、コードを貼り付けて保管できます</p>'}
  </div>`;
};

const bodyMail = (d, a) => {
  const used = {}; d.items.forEach(x => { const m = (x.user || '').trim().toLowerCase(); if (m.includes('@')) (used[m] = used[m] || []).push(x); });
  const known = d.emails.map(e => e.addr.toLowerCase());
  const extra = Object.keys(used).filter(m => !known.includes(m));
  const row = (addr, e) => {
    const list = used[addr.toLowerCase()] || [], open = openKey === addr;
    const risky = e && (!e.tfa || e.tfa === 'none');
    return `<div class="sx-mail${open ? ' open' : ''}">
      <button class="sx-row" data-sa="mailOpen" data-addr="${esc(addr)}"><i class="sv-ic mail">@</i><span class="t"><b>${esc(addr)}</b><small>${list.length}件のサービスに使用${e ? ` ・ 2段階認証 ${tfaLabel(e.tfa)}` : ' ・ 未登録のメール'}</small>${risky ? '<span class="bds"><em class="bd b">2段階なし</em></span>' : ''}</span><i class="chev"></i></button>
      ${open ? `<div class="sx-mx"><p class="sx-note">このメールが乗っ取られると、パスワードの再設定で <b>${list.length}件</b> に入られる可能性があります。</p>
        ${list.map(x => `<button class="sx-chip" data-sa="edit" data-id="${x.id}">${esc(x.name)}</button>`).join('')}
        <div class="row2">${e ? `<button class="btn ghost sm" data-sa="mailEdit" data-id="${e.id}">2段階認証・メモ</button><button class="btn ghost sm" data-sa="mailDel" data-id="${e.id}">一覧から外す</button>` : `<button class="btn sm" data-sa="mailAdd" data-addr="${esc(addr)}">メールとして登録</button>`}</div></div>` : ''}
    </div>`;
  };
  return `
  <div class="sx-card"><div class="sx-hd"><b>使っているメールアドレス</b><button class="btn sm" data-sa="mailAdd">＋ 追加</button></div>
    <p class="sx-note">サービスのログインIDにメールを入れると、ここに自動で集まります。</p>
    ${d.emails.map(e => row(e.addr, e)).join('')}${extra.map(m => row(m, null)).join('')}
    ${!d.emails.length && !extra.length ? '<p class="sx-empty">まだありません</p>' : ''}
  </div>`;
};

const bodyCheck = (d, a) => {
  const keys = d.keys || defaultKeys();
  const age = t => t ? Math.floor((Date.now() - t) / DAY) : null;
  return `
  <div class="sx-card"><div class="sx-hd"><b>重要アカウントの点検</b><button class="btn sm ghost" data-sa="keyAdd">＋ 追加</button></div>
    <p class="sx-note">お金や、ほかのサービスの入口になるアカウントです。3か月に1回くらい見直すと安心です。</p>
    ${keys.map(k => { const done = CHECKS.filter(c => k.done && k.done[c.k]).length, last = Math.max(0, ...CHECKS.map(c => (k.done || {})[c.k] || 0)); return `
      <div class="sx-key${done === 4 ? ' ok' : ''}"><div class="kh"><b>${esc(k.name)}</b><small>${done}/4${last ? ` ・ ${age(last) === 0 ? '今日' : age(last) + '日前'}` : ''}</small><button class="x" data-sa="keyDel" data-id="${k.id}" aria-label="${esc(k.name)}を外す">×</button></div>
      <div class="kc">${CHECKS.map(c => `<button class="${k.done && k.done[c.k] ? 'on' : ''}" data-sa="keyCk" data-id="${k.id}" data-c="${c.k}" aria-pressed="${!!(k.done && k.done[c.k])}"><i></i>${c.label}</button>`).join('')}</div></div>`; }).join('')}
  </div>
  <div class="sx-card"><div class="sx-hd"><b>金庫の設定</b></div>
    <div class="sx-set"><span><b>Face ID で開ける</b><small>${Vault.hasPasskey() ? 'オン' : Vault.pkSupported() ? 'オフ' : 'この環境では使えません'}</small></span>${Vault.pkSupported() ? `<button class="btn sm${Vault.hasPasskey() ? ' ghost' : ''}" data-sa="${Vault.hasPasskey() ? 'pkOff' : 'pkOn'}">${Vault.hasPasskey() ? '外す' : 'オンにする'}</button>` : ''}</div>
    <div class="sx-set"><span><b>マスターパスワード</b><small>10文字以上・忘れると戻せません</small></span><button class="btn sm ghost" data-sa="chpw">変える</button></div>
    <div class="sx-set"><span><b>自動で鍵をかける</b><small>90秒さわらない／画面から離れたとき</small></span><button class="btn sm ghost" data-sa="lock">今かける</button></div>
    <div class="sx-set danger"><span><b>金庫をリセット</b><small>中身を全部消して、作り直します</small></span><button class="btn sm ghost" data-sa="reset">リセット</button></div>
  </div>`;
};

// ---- 編集シート ----
const closeSheet = () => { if (curSheet) { const s = curSheet; curSheet = null; s.close(); } };
const openEdit = (id, { focusPw = false, sid = null } = {}) => {
  const d = V(), l0 = sid && Ledger.get(sid), x = id ? d.items.find(i => i.id === id) : { id: uid(), sid, name: l0 ? l0.name : '', url: l0 ? l0.url : '', user: '', pw: '', tfa: 'none', important: false, note: '', codes: [], used: [] };
  if (!x) return;
  const isNew = !id;
  const emails = [...new Set([...d.emails.map(e => e.addr), ...d.items.map(i => i.user).filter(u => u && u.includes('@'))])];
  closeSheet();
  curSheet = Kit.sheet(`
    <div class="es-h"><span class="lbl en">${isNew ? 'NEW' : 'EDIT'}</span><b>${isNew ? 'パスワードを登録' : 'パスワードを編集'}</b></div>
    <button class="es-svc" id="esSvc">${ico(x)}<span><b id="esName">${esc(x.name) || 'サービスを選ぶ'}</b><small>サービスを変える</small></span><i class="chev"></i></button>
    <label class="field"><span>ログインID・メール</span><input id="esUser" value="${esc(x.user)}" list="esMails" autocomplete="off" autocapitalize="off" spellcheck="false"><datalist id="esMails">${emails.map(m => `<option value="${esc(m)}">`).join('')}</datalist></label>
    <div class="field"><span>パスワード</span>
      <div class="es-pw"><input id="esPw" type="password" value="${esc(x.pw)}" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="btn ghost sm" id="esShow">表示</button></div>
      <div class="es-pwb"><button class="btn ghost sm" id="esGen">強いのを作る</button><button class="btn ghost sm" id="esCopy">コピー</button><button class="btn ghost sm" id="esPwn">漏洩チェック</button></div>
      <p class="es-pmsg" id="esPmsg">${x.pwned > 0 ? `漏洩した記録があります（${x.pwned.toLocaleString()}回）` : x.pwned === 0 ? '漏洩した記録はありません' : ''}</p>
    </div>
    <label class="field"><span>ログインページのURL</span><input id="esUrl" value="${esc(x.url)}" placeholder="https://" inputmode="url" autocapitalize="off" spellcheck="false"></label>
    <div class="field"><span>2段階認証</span><div class="es-seg" id="esTfa">${TFA.map(t => `<button class="${(x.tfa || 'none') === t.k ? 'on' : ''}" data-v="${t.k}">${t.label}</button>`).join('')}</div></div>
    <div class="es-sw"><span><b>重要なアカウント</b><small>お金・メール・ほかの入口になるもの</small></span><button class="sw${x.important ? ' on' : ''}" id="esImp" aria-pressed="${!!x.important}"></button></div>
    <div class="es-sw"><span><b>このパスワードは漏れた</b><small>不正ログインがあった・漏洩の連絡が来た</small></span><button class="sw${x.leaked ? ' on' : ''}" id="esLeak" aria-pressed="${!!x.leaked}"></button></div>
    <label class="field"><span>バックアップコード（1行に1つ）</span><textarea id="esCodes" rows="3" autocapitalize="off" spellcheck="false">${esc((x.codes || []).join('\n'))}</textarea></label>
    <label class="field"><span>メモ</span><textarea id="esNote" rows="2">${esc(x.note)}</textarea></label>
    <div class="row2 es-act">${isNew ? '' : '<button class="btn ghost" id="esDel">削除</button>'}<button class="btn" id="esSave">保存</button></div>
    ${x.url ? `<a class="es-open" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">ログインページを開く ›</a>` : ''}`, { onClose: () => { curSheet = null; } });
  const S = curSheet.el, q = s => S.querySelector(s);
  Ledger.hydrate(S);
  let curSid = x.sid || null;
  const pickSvc = async () => { const keep = curSheet; curSheet = null; keep.el.style.visibility = 'hidden'; const l = await Ledger.pick({ title: 'どのサービスのパスワード？' }); keep.el.style.visibility = ''; curSheet = keep; if (!l) return; curSid = l.id; q('#esSvc').outerHTML = `<button class="es-svc" id="esSvc">${Ledger.iconHTML(l, 40)}<span><b id="esName">${esc(l.name)}</b><small>サービスを変える</small></span><i class="chev"></i></button>`; Ledger.hydrate(S); q('#esSvc').onclick = pickSvc; if (!q('#esUrl').value && l.url) q('#esUrl').value = l.url; };
  q('#esSvc').onclick = pickSvc;
  let pwChanged = false, imp = !!x.important, leak = !!x.leaked, pwned = x.pwned;
  q('#esPw').addEventListener('input', () => { pwChanged = true; leak = false; q('#esLeak').classList.remove('on'); pwned = undefined; q('#esPmsg').textContent = ''; });
  q('#esShow').onclick = () => { const i = q('#esPw'); i.type = i.type === 'password' ? 'text' : 'password'; q('#esShow').textContent = i.type === 'password' ? '表示' : '隠す'; };
  q('#esGen').onclick = () => { const i = q('#esPw'); i.value = Vault.generate(20); i.type = 'text'; q('#esShow').textContent = '隠す'; i.dispatchEvent(new Event('input')); q('#esPmsg').textContent = '20文字のパスワードを作りました。サービス側でも変えてから保存してください'; };
  q('#esCopy').onclick = () => copy(q('#esPw').value);
  q('#esPwn').onclick = async () => { const v = q('#esPw').value; if (!v) return; q('#esPmsg').textContent = '調べています…'; try { pwned = await Vault.pwnedCount(v); q('#esPmsg').textContent = pwned ? `漏洩した記録があります（${pwned.toLocaleString()}回）。別のパスワードにしてください` : '漏洩した記録はありません'; say(pwned ? LINE.pwned : LINE.safe, true); } catch (e) { q('#esPmsg').textContent = e.message; } };
  q('#esTfa').onclick = e => { const b = e.target.closest('button'); if (!b) return; q('#esTfa').querySelectorAll('button').forEach(z => z.classList.toggle('on', z === b)); };
  q('#esImp').onclick = () => { imp = !imp; q('#esImp').classList.toggle('on', imp); };
  q('#esLeak').onclick = () => { leak = !leak; q('#esLeak').classList.toggle('on', leak); };
  if (q('#esDel')) q('#esDel').onclick = async () => { if (!confirm(`${x.name} を削除しますか？`)) return; await Vault.write(dd => { dd.items = dd.items.filter(i => i.id !== x.id); }); closeSheet(); await syncLedger(); render(); toast('削除しました'); };
  q('#esSave').onclick = async () => {
    const lg = curSid && Ledger.get(curSid); if (!lg) { toast('サービスを選んでください', false); q('#esSvc').click(); return; }
    const name = lg.name;
    const pw = q('#esPw').value, codes = q('#esCodes').value.split('\n').map(s => s.trim()).filter(Boolean);
    const next = { ...x, sid: lg.id, name, user: q('#esUser').value.trim(), pw, url: q('#esUrl').value.trim(), tfa: q('#esTfa .on')?.dataset.v || 'none', important: imp, leaked: leak, note: q('#esNote').value, codes, used: (x.used || []).filter(c => codes.includes(c)), pwned };
    if (pwChanged || isNew) next.pwAt = pw ? Date.now() : null;
    await Vault.write(dd => { const i = dd.items.findIndex(z => z.id === x.id); if (i >= 0) dd.items[i] = next; else dd.items.push(next); });
    closeSheet(); await syncLedger(); render(); Kit.success(isNew ? '追加しました' : '保存しました');
    if (!isNew && pwChanged && pw) say(LINE.changed, true);
    // 変えたパスワード（新しく入れたもの）は、裏で漏洩チェックしておく
    if (pw && (pwChanged || isNew) && pwned === undefined && navigator.onLine) {
      try { const n = await Vault.pwnedCount(pw); if (Vault.state() === 'open') { await Vault.write(dd => { const z = dd.items.find(i => i.id === x.id); if (z && z.pw === pw) z.pwned = n; }); render(); if (n) say(LINE.pwned, true); } } catch (e) {}
    }
  };
  if (focusPw) setTimeout(() => q('#esGen').focus(), 350);
};

let clipT = 0;
const copy = async v => {
  if (!v) return;
  try { await navigator.clipboard.writeText(v); toast('コピーしました（60秒後に消します）'); clearTimeout(clipT); clipT = setTimeout(() => { if (document.hasFocus()) navigator.clipboard.writeText('').catch(() => {}); }, 60000); }
  catch (e) { toast('コピーできませんでした', false); }
};

const openGen = () => {
  closeSheet();
  let len = 20;
  curSheet = Kit.sheet(`
    <div class="es-h"><span class="lbl en">GENERATOR</span><b>パスワードを作る</b></div>
    <div class="gen-out" id="gnOut"></div>
    <div class="field"><span>長さ <b id="gnLen">20</b> 文字</span><input type="range" id="gnR" min="12" max="40" value="20"></div>
    <div class="row2"><button class="btn ghost" id="gnNew">作り直す</button><button class="btn" id="gnCopy">コピー</button></div>
    <p class="sx-note">大文字・小文字・数字・記号を必ず混ぜ、0とO・1とlのような紛らわしい文字は使いません。</p>`, { onClose: () => { curSheet = null; } });
  const S = curSheet.el, gen = () => { S.querySelector('#gnOut').textContent = Vault.generate(len); };
  S.querySelector('#gnR').oninput = e => { len = +e.target.value; S.querySelector('#gnLen').textContent = len; gen(); };
  S.querySelector('#gnNew').onclick = gen; S.querySelector('#gnCopy').onclick = () => copy(S.querySelector('#gnOut').textContent);
  gen();
};

const openCodes = id => {
  const x = V().items.find(i => i.id === id); if (!x) return;
  closeSheet();
  const draw = () => {
    const z = V().items.find(i => i.id === id) || x;
    curSheet.el.querySelector('#cdList').innerHTML = z.codes.map(c => { const u = (z.used || []).includes(c); return `<button class="cd${u ? ' used' : ''}" data-c="${esc(c)}">${esc(c)}<small>${u ? '使った' : 'タップでコピー'}</small></button>`; }).join('');
  };
  curSheet = Kit.sheet(`<div class="es-h"><span class="lbl en">BACKUP CODES</span><b>${esc(x.name)}</b></div>
    <p class="sx-note">使ったコードは長押しで「使った」にできます。</p><div class="cd-list" id="cdList"></div>`, { onClose: () => { curSheet = null; } });
  draw();
  const L = curSheet.el.querySelector('#cdList'); let lp = 0;
  L.addEventListener('pointerdown', e => { const b = e.target.closest('.cd'); if (!b) return; lp = setTimeout(async () => { lp = -1; const c = b.dataset.c; await Vault.write(dd => { const z = dd.items.find(i => i.id === id); z.used = z.used || []; z.used = z.used.includes(c) ? z.used.filter(u => u !== c) : [...z.used, c]; }); draw(); }, 550); });
  L.addEventListener('pointerup', e => { const b = e.target.closest('.cd'); if (lp > 0) { clearTimeout(lp); if (b) copy(b.dataset.c); } lp = 0; });
  L.addEventListener('pointerleave', () => { if (lp > 0) clearTimeout(lp); lp = 0; });
};

const openMail = (e0, addr0 = '') => {
  closeSheet();
  const e = e0 || { id: uid(), addr: addr0, tfa: 'none', note: '' };
  curSheet = Kit.sheet(`<div class="es-h"><span class="lbl en">EMAIL</span><b>${e0 ? esc(e.addr) : 'メールアドレスを登録'}</b></div>
    <label class="field"><span>メールアドレス</span><input id="mlAddr" type="email" value="${esc(e.addr)}" autocapitalize="off" spellcheck="false"></label>
    <div class="field"><span>このメールの2段階認証</span><div class="es-seg" id="mlTfa">${TFA.map(t => `<button class="${e.tfa === t.k ? 'on' : ''}" data-v="${t.k}">${t.label}</button>`).join('')}</div></div>
    <label class="field"><span>メモ（何用のメールか など）</span><input id="mlNote" value="${esc(e.note)}"></label>
    <div class="row2 es-act"><button class="btn" id="mlSave">保存</button></div>`, { onClose: () => { curSheet = null; } });
  const S = curSheet.el;
  S.querySelector('#mlTfa').onclick = ev => { const b = ev.target.closest('button'); if (!b) return; S.querySelectorAll('#mlTfa button').forEach(z => z.classList.toggle('on', z === b)); };
  S.querySelector('#mlSave').onclick = async () => {
    const addr = S.querySelector('#mlAddr').value.trim(); if (!addr.includes('@')) { toast('メールアドレスを入れてください', false); return; }
    const next = { ...e, addr, tfa: S.querySelector('#mlTfa .on')?.dataset.v || 'none', note: S.querySelector('#mlNote').value.trim() };
    await Vault.write(dd => { const i = dd.emails.findIndex(z => z.id === e.id); if (i >= 0) dd.emails[i] = next; else dd.emails.push(next); });
    openKey = addr; closeSheet(); renderBody(); Kit.success('保存しました');
  };
};

// ---- 操作 ----
const act = async (k, b) => {
  try {
    if (k === 'setup') {
      const pw = await C().pwAsk({ lbl: 'VAULT', ttl: 'マスターパスワードを決める', msg: '金庫を開ける鍵です。10文字以上。忘れると中身は戻せません（こちらでも復元できません）。', twice: true, validate: v => Vault.setup(v) });
      if (!pw) return;
      Kit.success('金庫を作りました');
      if (Vault.pkSupported() && confirm('Face ID でも開けるようにしますか？（あとからでも設定できます）')) { try { await Vault.addPasskey(); toast('Face ID で開けるようにしました'); } catch (e) { toast(e.message, false); } }
      render(true);
    }
    if (k === 'unlockPw') { const pw = await C().pwAsk({ lbl: 'VAULT', ttl: '金庫を開ける', msg: Vault.waitMs() ? `入力ミスが続いたので、${Math.ceil(Vault.waitMs() / 1000)}秒待ってください` : 'マスターパスワードを入れてください。', min: 1, validate: v => Vault.unlockPw(v) }); if (pw) { render(); runPending(); } }
    if (k === 'unlockPk') { await Vault.unlockPasskey(); render(); runPending(); }
    if (k === 'add') { const l = await Ledger.pick({ title: 'どのサービスのパスワード？' }); if (l) { const have = V().items.find(i => i.sid === l.id); openEdit(have ? have.id : null, { sid: l.id }); } }
    if (k === 'edit') openEdit(b.dataset.id);
    if (k === 'change') openEdit(b.dataset.id, { focusPw: true });
    if (k === 'gen') openGen();
    if (k === 'codes') openCodes(b.dataset.id);
    if (k === 'backup') C().bkOut();
    if (k === 'lock') Vault.lock();
    if (k === 'pwnAll') {
      const items = V().items.filter(x => x.pw); if (!items.length) { toast('調べるパスワードがありません', false); return; }
      b.disabled = true; let hit = 0, n = 0;
      const uniq = [...new Set(items.map(x => x.pw))];
      const res = {};
      for (const p of uniq) { b.lastChild.textContent = `確認中 ${++n}/${uniq.length}`; res[p] = await Vault.pwnedCount(p); if (res[p]) hit++; }
      await Vault.write(dd => dd.items.forEach(x => { if (x.pw in res) x.pwned = res[x.pw]; }));
      render(); say(hit ? LINE.pwned : LINE.safe, true); toast(hit ? `漏洩したパスワードが ${hit}種類 見つかりました` : '漏洩した記録はありませんでした', !hit);
    }
    if (k === 'tfaSet') {
      const x = V().items.find(i => i.id === b.dataset.id);
      const pick = await choose(`${x.name} の2段階認証`, TFA.filter(t => t.k !== 'none'));
      if (!pick) return;
      await Vault.write(dd => { dd.items.find(i => i.id === x.id).tfa = pick; }); render(); Kit.success('オンにしました'); say(LINE.changed, true);
    }
    if (k === 'mailOpen') { openKey = openKey === b.dataset.addr ? null : b.dataset.addr; renderBody(); }
    if (k === 'mailAdd') openMail(null, b.dataset.addr || '');
    if (k === 'mailEdit') openMail(V().emails.find(e => e.id === b.dataset.id));
    if (k === 'mailDel') { await Vault.write(dd => { dd.emails = dd.emails.filter(e => e.id !== b.dataset.id); }); renderBody(); }
    if (k === 'keyCk' || k === 'keyDel' || k === 'keyAdd') {
      let name = null; if (k === 'keyAdd') { name = prompt('点検するアカウントの名前'); if (!name || !name.trim()) return; }
      await Vault.write(dd => {
        if (!dd.keys) dd.keys = defaultKeys();
        if (k === 'keyAdd') dd.keys.push({ id: uid(), name: name.trim(), done: {} });
        if (k === 'keyDel') dd.keys = dd.keys.filter(z => z.id !== b.dataset.id);
        if (k === 'keyCk') { const z = dd.keys.find(z => z.id === b.dataset.id); z.done = z.done || {}; if (z.done[b.dataset.c]) delete z.done[b.dataset.c]; else z.done[b.dataset.c] = Date.now(); }
      });
      renderBody(); if (k === 'keyCk' && b.classList.contains('on') === false) Kit.success();
    }
    if (k === 'pkOn') { await Vault.addPasskey(); toast('Face ID で開けるようにしました'); renderBody(); }
    if (k === 'pkOff') { if (confirm('Face ID で開けるのをやめますか？（マスターパスワードでは開けます）')) { Vault.removePasskey(); renderBody(); } }
    if (k === 'chpw') {
      let oldPw = await C().pwAsk({ lbl: 'VAULT', ttl: '今のマスターパスワード', min: 1 }); if (!oldPw) return;
      const nw = await C().pwAsk({ lbl: 'VAULT', ttl: '新しいマスターパスワード', msg: '10文字以上。忘れると戻せません。', twice: true, validate: v => Vault.changePassword(oldPw, v) });
      oldPw = null; if (nw) Kit.success('変えました');
    }
    if (k === 'reset') {
      const w = prompt('金庫の中身を全部消します。元に戻せません。\n消すなら「けす」と入力してください。');
      if (w === 'けす') { Vault.destroy(); localStorage.removeItem(SUMMARY); render(); toast('金庫をリセットしました'); }
    }
  } catch (e) { if (e && e.name === 'NotAllowedError') toast('キャンセルしました', false); else toast(e.message || 'うまくいきませんでした', false); }
};

// 選択肢のシート（2段階認証の種類など）
const choose = (title, opts) => new Promise(res => {
  closeSheet();
  let done = false;
  curSheet = Kit.sheet(`<div class="es-h"><span class="lbl en">SELECT</span><b>${esc(title)}</b></div><div class="ch-list">${opts.map(o => `<button class="btn ghost" data-v="${o.k}">${esc(o.label)}</button>`).join('')}</div>`, { onClose: () => { curSheet = null; if (!done) res(null); } });
  curSheet.el.querySelector('.ch-list').onclick = e => { const b = e.target.closest('button'); if (!b) return; done = true; res(b.dataset.v); closeSheet(); };
});

// ---- 自動ロックまでの残り ----
const tickPill = () => {
  const ms = Vault.idleLeft(), p = $('secPill');
  if (!p || p.hidden) return;
  const s = Math.ceil(ms / 1000); $('secPillT').textContent = `自動ロックまで ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  p.classList.toggle('soon', s <= 15);
};

// ---- 入口 ----
const open = () => { C().show('security'); tab = tab || 'pw'; query = ''; render(true); clearInterval(pillT); pillT = setInterval(tickPill, 1000); tickPill(); };
Vault.onLock(why => {
  closeSheet();
  if ($('security').classList.contains('on')) { render(); if (why !== 'hidden') say(LINE.lockedNow); }
});
document.addEventListener('DOMContentLoaded', () => {});
const wire = () => {
  $('secBack').onclick = () => { closeSheet(); clearInterval(pillT); C().show('home'); };
  $('secPill').onclick = () => Vault.lock();
  $('security').addEventListener('click', e => { const b = e.target.closest('[data-sa]'); if (b) act(b.dataset.sa, b); });
  $('security').addEventListener('input', e => { if (e.target.id === 'sxQ') { query = e.target.value; const pos = e.target.selectionStart; renderBody(); const n = $('sxQ'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } } });
  // シートの中のボタンも同じ操作に流す
  document.body.addEventListener('click', e => { const b = e.target.closest('.ksheet [data-sa]'); if (b) act(b.dataset.sa, b); });
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();

// メニューのタイルに出すひとこと（秘密は使わない）
const tileText = () => {
  const st = Vault.state(), s = summary();
  if (st === 'none') return '金庫はまだありません';
  const lock = st === 'open' ? '解錠中' : 'ロック中';
  return s ? `${s.issues ? `要対応${s.issues}件` : '問題なし'}・${lock}` : lock;
};
// SERVICE から：そのサービスのパスワードを開く（閉じていれば開けたあとに）
const openFor = sid => { pendingSid = sid; open(); runPending(); };
window.Security = Object.freeze({ open, openFor, tileText });
})();
