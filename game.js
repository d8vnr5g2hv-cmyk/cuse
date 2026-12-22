// cuse game.js — GAME（ミヤコ）
// スロットとリズムゲームの入口。メダルの枚数・今日のスロットの結果・リズムの最高記録を並べる
// 新しい最高記録が出ていたら、戻ってきたときにキラキラさせる
(() => {
'use strict';
const $ = id => document.getElementById(id);
const { esc } = Kit;
const C = () => window.CUSE;
const read = k => { try { return JSON.parse(localStorage.getItem(k) || 'null') || {}; } catch (e) { return {}; } };
const SEEN = 'cuse.v1.gameSeen';
const DIFF = { easy: 'EASY', normal: 'NORMAL', hard: 'HARD', expert: 'EXPERT' };

let miya = null;
const bests = () => { const r = read('cuse.v1.rhythm'); return Object.entries(r.best || {}).map(([k, v]) => { const i = k.lastIndexOf('_'); return { key: k, song: k.slice(0, i), diff: k.slice(i + 1), ...v }; }); };
const newRecords = () => { if (localStorage.getItem(SEEN) == null) return []; const seen = read(SEEN); return bests().filter(b => !seen[b.key] || seen[b.key] < b.score); };
const markSeen = () => { const s = {}; bests().forEach(b => { s[b.key] = b.score; }); localStorage.setItem(SEEN, JSON.stringify(s)); };

const line = (sl, nr) => {
  if (nr.length) return [5, `新記録ですね。${DIFF[nr[0].diff] || nr[0].diff} で ${nr[0].score.toLocaleString()} 点。……すごいです、先生。`];
  const today = new Date(), d = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  if (sl.day === d && (sl.big || 0) > 0) return [2, `今日はBIG ${sl.big}回。……運がいいですね、先生。`];
  if ((sl.coins || 0) < 3 && sl.day) return [3, 'メダルが足りません。……明日の朝、また配られます。'];
  return [1, 'おかえりなさい、先生。今日はどれで遊びますか？'];
};

const render = (enter = false) => {
  const sl = read('cuse.v1.slot'), B = bests(), nr = newRecords();
  const today = new Date(), d = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`, isT = sl.day === d;
  const coins = sl.coins || 0;
  $('gmHero').innerHTML = `
    <div class="sh-top"><div class="gm-sum"><span class="lbl en">MEDALS</span><b class="gm-big" id="gmCoins">${coins.toLocaleString()}</b><small>毎朝300枚くばられます</small></div><div class="sh-chibi" id="gmMiya"></div></div>
    <p class="sh-say" id="gmSay"></p>`;
  miya = Kit.chibi($('gmMiya'), 'miyako', { ex: enter ? 6 : 1 });
  const [ex, t] = line(sl, nr); $('gmSay').textContent = t; $('gmSay').classList.add('in'); miya.base = ex;
  if (enter) { setTimeout(() => miya.set(ex), 1200); Kit.count($('gmCoins'), coins, { fmt: n => n.toLocaleString('ja-JP') }); } else miya.set(ex, false);
  const top = B.slice().sort((a, b) => b.score - a.score);
  $('gmBody').innerHTML = `
    <a class="gm-card slot" href="slot.html">
      <span class="gm-ic"><svg viewBox="0 0 48 48" aria-hidden="true"><rect x="5" y="10" width="30" height="30" rx="6"/><path d="M14 18v14M20 18v14M26 18v14"/><path d="M35 24h5V12"/><circle cx="40" cy="9" r="3"/></svg></span>
      <span class="gm-t"><b class="en">SLOT</b><small>シャーレスロット</small></span>
      <span class="gm-st">${isT ? `<span><i>今日</i><b>${(sl.games || 0).toLocaleString()}</b>G</span><span><i>BIG</i><b>${sl.big || 0}</b></span><span><i>REG</i><b>${sl.reg || 0}</b></span>` : '<span class="gm-nt">今日はまだ回していません</span>'}</span>
      <i class="gm-go" aria-hidden="true"></i></a>
    <a class="gm-card rhythm" href="rhythm.html">
      <span class="gm-ic"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M18 35V12l20-4v23"/><circle cx="13" cy="35" r="5"/><circle cx="33" cy="31" r="5"/></svg></span>
      <span class="gm-t"><b class="en">RHYTHM</b><small>リズムゲーム</small></span>
      <span class="gm-st">${top.length ? top.slice(0, 3).map(b => `<span class="${nr.some(n => n.key === b.key) ? 'new' : ''}"><i>${DIFF[b.diff] || esc(b.diff)}</i><b>${esc(b.rank || '')}</b>${b.score.toLocaleString()}${b.fc ? '<em>FC</em>' : ''}</span>`).join('') : '<span class="gm-nt">まだ記録がありません</span>'}</span>
      <i class="gm-go" aria-hidden="true"></i></a>
    ${(sl.past || []).length ? `<div class="sx-card in gm-past"><div class="sx-hd"><b>スロットの最近</b><small>答え合わせ</small></div>${(sl.past || []).slice(0, 5).map(p => `<div class="gm-pr"><span>${esc(String(p.d).slice(5).replace('-', '/'))}</span><b>設定 ${esc(String(p.s))}</b><small>${p.mode === 'random' ? 'おまかせ' : '自分で選んだ'}</small></div>`).join('')}</div>` : ''}`;
  if (nr.length && enter && !Kit.RM()) sparkle($('gmBody').querySelector('.gm-card.rhythm'));
  markSeen();
};
// 51 キラキラ（新記録のときだけ）
const sparkle = el => { if (!el) return; for (let i = 0; i < 10; i++) { const s = document.createElement('i'); s.className = 'gm-sp'; s.style.left = 10 + Math.random() * 80 + '%'; s.style.top = 10 + Math.random() * 80 + '%'; s.style.animationDelay = 300 + i * 90 + 'ms'; el.appendChild(s); setTimeout(() => s.remove(), 2200); } };

const open = () => { C().show('game'); render(true); };
const wire = () => { $('gmBack').onclick = () => C().show('home'); };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
const tileText = () => { const sl = read('cuse.v1.slot'), nr = newRecords(); if (nr.length) return 'リズム 新記録！'; return `メダル ${(sl.coins || 0).toLocaleString()}枚`; };
window.Game = Object.freeze({ open, tileText });
})();
