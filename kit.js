// cuse kit.js — MONEY / SERVICE / SECURITY / FOOD / GAME で共通に使う部品
// ・Kit.chibi   : デフォルメキャラ（1枚に6表情のスプライト）を丸の中に出す。表情を変えるときだけ弾む
// ・Kit.tabs    : 形で選ぶタブ（押すとつぶれて戻る・下の線がすべる）
// ・Kit.sheet   : 下からせり上がるシート
// ・Kit.ring    : グラデーションの円グラフ（0から描く）
// ・Kit.count   : 数字のカウントアップ
// 動きは iPhone の「視差効果を減らす」がオンなら出さない
(() => {
'use strict';
const RM = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---- デフォルメキャラ ----
// 表情: 1 ふつう / 2 笑顔 / 3 困った / 4 びっくり / 5 やったね / 6 決めポーズ
const CHIBI = {
  yuuka:   { img: 'chibi_yuuka.webp',   bg: ['#fff3c9', '#ffe2a8'] },
  hoshino: { img: 'chibi_hoshino.webp', bg: ['#ffe4ee', '#ffc9dd'] },
  hina:    { img: 'chibi_hina.webp',    bg: ['#ece6ff', '#d9ccff'] },
  mika:    { img: 'chibi_mika.webp',    bg: ['#ffe9f1', '#f9d3e3'] },
  miyako:  { img: 'chibi_miyako.webp',  bg: ['#e2efff', '#c9dcff'] },
};
// 1マス512pxの中の、映す範囲 [x, y, 大きさ]
const FRAME = { wide: [16, 0, 480], face: [56, 24, 420] };
const paint = (el, who, ex, frame) => {
  const c = CHIBI[who]; if (!c) return;
  const size = el.clientWidth || parseFloat(getComputedStyle(el).width) || 80;
  const [fx, fy, fs] = FRAME[frame] || FRAME.wide, k = size / fs, i = Math.max(1, Math.min(6, ex)) - 1;
  const cx = (i % 3) * 512 + fx, cy = Math.floor(i / 3) * 512 + fy;
  const im = el.querySelector('i');
  im.style.backgroundImage = `url(${c.img})`;
  im.style.backgroundSize = `${1536 * k}px ${1024 * k}px`;
  im.style.backgroundPosition = `${-cx * k}px ${-cy * k}px`;
};
const chibi = (el, who, { ex = 1, frame = 'wide' } = {}) => {
  const c = CHIBI[who];
  el.classList.add('chibi'); el.style.setProperty('--cb1', c.bg[0]); el.style.setProperty('--cb2', c.bg[1]);
  if (!el.querySelector('i')) el.innerHTML = '<i aria-hidden="true"></i>';
  let cur = ex; el.dataset.ex = ex;
  const api = {
    set(n, anim = true) {
      if (n === cur && el.dataset.painted) return;
      cur = n; el.dataset.ex = n; paint(el, who, n, frame); el.dataset.painted = 1;
      if (anim && !RM()) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
    },
    // しばらくだけ別の表情にして戻す
    flash(n, ms = 1600, back) { api.set(n); clearTimeout(api._t); api._t = setTimeout(() => api.set(back ?? api.base ?? 1), ms); },
    base: ex,
    refresh() { paint(el, who, cur, frame); }
  };
  paint(el, who, ex, frame); el.dataset.painted = 1;
  // 3D表示がオンなら、上のカードに3Dの本人を出す（表情の番号だけを渡す）
  if (window.S3D && frame === 'wide' && el.closest('.mg-hero')) { try { S3D.hero(el, who, api); const set0 = api.set; api.set = (n, a) => { set0(n, a); S3D.mood(n); }; } catch (e) { console.warn(e); } }
  return api;
};

// ---- 形のタブ ----
// items: [{ k, label, color, svg }]
const tabs = (host, items, cur, onPick) => {
  host.classList.add('ktabs'); host.setAttribute('role', 'tablist');
  host.innerHTML = items.map(t => `<button class="ktab${t.k === cur ? ' on' : ''}" role="tab" aria-selected="${t.k === cur}" data-k="${t.k}" style="--tc:${t.color}">
    <span class="kt-ic">${t.svg}</span><b>${esc(t.label)}</b>${t.badge ? `<em>${t.badge}</em>` : ''}</button>`).join('') + '<i class="ktab-bar" aria-hidden="true"></i>';
  const bar = host.querySelector('.ktab-bar');
  const place = () => { const b = host.querySelector('.ktab.on'); if (!b) return; const r = b.getBoundingClientRect(), h = host.getBoundingClientRect(); bar.style.transform = `translateX(${r.left - h.left + r.width / 2 - 9}px)`; bar.style.background = b.style.getPropertyValue('--tc'); };
  requestAnimationFrame(place);
  host.onclick = e => {
    const b = e.target.closest('.ktab'); if (!b) return;
    if (!RM()) { b.classList.remove('squash'); void b.offsetWidth; b.classList.add('squash'); }
    if (b.classList.contains('on')) return;
    host.querySelectorAll('.ktab').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-selected', on); });
    place(); onPick(b.dataset.k);
  };
  return { place };
};

// ---- 下からのシート ----
const sheet = (html, { onClose, cls = '' } = {}) => {
  const scrim = document.createElement('div'); scrim.className = 'ksheet-scrim';
  const el = document.createElement('div'); el.className = 'ksheet ' + cls; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  el.innerHTML = `<i class="ks-grip" aria-hidden="true"></i><div class="ks-body">${html}</div>`;
  document.body.append(scrim, el);
  requestAnimationFrame(() => { scrim.classList.add('on'); el.classList.add('on'); });
  let closed = false;
  const close = () => { if (closed) return; closed = true; scrim.classList.remove('on'); el.classList.remove('on'); setTimeout(() => { scrim.remove(); el.remove(); }, 400); onClose && onClose(); };
  scrim.onclick = close;
  // 上の取っ手を下にスワイプで閉じる
  let y0 = null; const grip = el.querySelector('.ks-grip');
  grip.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
  grip.addEventListener('touchend', e => { if (y0 != null && e.changedTouches[0].clientY - y0 > 60) close(); y0 = null; });
  return { el, close, body: el.querySelector('.ks-body') };
};

// ---- 円グラフ（グラデーション・0から描く） ----
let ringN = 0;
const ring = (score, { size = 84, colors = ['#ffb3d1', '#b79bff', '#8fc3ff'], track = '#e6defd', label = '/ 100' } = {}) => {
  const id = 'kr' + (++ringN), r = size * 35 / 84, cx = size / 2, C = 2 * Math.PI * r, v = Math.max(0, Math.min(100, score ?? 0)) / 100;
  const ang = v * 2 * Math.PI, ex = cx + r * Math.sin(ang), ey = cx - r * Math.cos(ang);
  return `<svg class="kring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${score ?? '—'} ${label}">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">${colors.map((c, i) => `<stop offset="${i / (colors.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>
    <filter id="${id}g" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.5"/></filter></defs>
    <circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="${track}" stroke-width="7"/>
    ${score == null ? '' : `<g class="kr-arc" style="--C:${C};--V:${C * (1 - v)}" transform="rotate(-90 ${cx} ${cx})">
      <circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="url(#${id})" stroke-width="7" stroke-linecap="round" stroke-dasharray="${C}" filter="url(#${id}g)" opacity=".5"/>
      <circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="url(#${id})" stroke-width="7" stroke-linecap="round" stroke-dasharray="${C}"/></g>
      ${v > 0.02 ? `<circle class="kr-dot" cx="${ex}" cy="${ey}" r="3.4" fill="#fff" stroke="${colors[colors.length - 1]}" stroke-width="1.6"/>` : ''}`}
    <text x="${cx}" y="${cx + 4}" text-anchor="middle" font-family="Inter Tight, sans-serif" font-weight="300" font-size="${size * 24 / 84}" fill="#1c2340">${score ?? '—'}</text>
    <text x="${cx}" y="${cx + 16}" text-anchor="middle" font-family="Inter Tight, sans-serif" font-size="8" fill="rgba(28,35,64,.55)">${label}</text></svg>`;
};

// ---- 数字のカウントアップ ----
const count = (el, to, { ms = 700, fmt = n => n.toLocaleString('ja-JP') } = {}) => {
  if (RM()) { el.textContent = fmt(to); return; }
  const t0 = performance.now(), from = 0;
  const step = t => { const p = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(Math.round(from + (to - from) * e)); if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
};

// ---- 成功ポップ（緑のチェック） ----
const success = (text = '') => {
  if (RM()) return;
  const d = document.createElement('div'); d.className = 'ksuccess';
  d.innerHTML = `<i><svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9"/></svg></i>${text ? `<b>${esc(text)}</b>` : ''}`;
  document.body.append(d); setTimeout(() => d.remove(), 1300);
};

// ---- 名前から決まる色と頭文字（サービスのアイコン代わり） ----
const PAL = ['#e5483d', '#6b5bd6', '#2c3a55', '#4a7ad8', '#2f8a58', '#e0863a', '#c0466e', '#2a9a8a', '#8a6ee0', '#d6a32c'];
const mono = name => { let h = 0; for (const ch of String(name)) h = (h * 31 + ch.codePointAt(0)) >>> 0; const s = String(name).trim(); return { color: PAL[h % PAL.length], ch: (s[0] || '?').toUpperCase() }; };

window.Kit = Object.freeze({ chibi, tabs, sheet, ring, count, success, mono, esc, RM, CHIBI });
})();
