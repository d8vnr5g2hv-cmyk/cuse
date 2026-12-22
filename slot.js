// シャーレスロット — ジャグラー（アイムジャグラーEX 6号機）の確率を参考にしたブルアカ風スロット
(() => {
'use strict';
const $ = id => document.getElementById(id);
const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const pick = a => a[Math.floor(Math.random() * a.length)];
const KEY = 'cuse.v1.slot';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
const st = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
const dutyFor = (d = new Date()) => { const c = DUTY[d.getDay()]; if (c) return c; const seed = d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate(); return CHAR_ORDER[seed % CHAR_ORDER.length]; };
const DUTYC = dutyFor(), CH = CHARS[DUTYC];

/* ---------- 設定と確率（設定1〜6） ---------- */
// ボーナス確率：アイムジャグラーEX(6号機)の公表値。ブドウは実戦値。そのほかの小役はゲーム用の目安
const P = {
  BIG: [273.1, 269.7, 269.7, 259.0, 259.0, 255.0],
  REG: [439.8, 399.6, 331.0, 315.1, 255.0, 255.0],
  G: [6.06, 6.04, 6.04, 6.04, 6.02, 5.80],
};
const SMALL = { C: 36.0, R: 7.3, B: 1092, P: 1092 };
// ボーナスは本物のジャグラーの2倍当たりやすくしている（設定ごとの差はそのまま）
const BOOST = 2;
const PAY = { G: 8, C: 2, B: 14, P: 10, BIG: 240, REG: 96 };
const SET_W = [30, 20, 20, 15, 10, 5];               // ランダムのときの設定の出やすさ（％）
const randSet = () => { let r = Math.random() * 100; for (let i = 0; i < 6; i++) { if ((r -= SET_W[i]) < 0) return i + 1; } return 1; };
// 日付が変わったら：昨日の設定を記録して、今日の設定を決め、メダルを300枚（持ちメダルはそのまま貯まる）
const DAILY = 300, CAP = 9999999;
const today = ymd();
if (st.day !== today) {
  if (st.day) { (st.past ||= []).unshift({ d: st.day, s: st.setToday, mode: st.mode }); st.past = st.past.slice(0, 7); }
  Object.assign(st, { day: today, setToday: randSet(), games: 0, big: 0, reg: 0, since: 0, log: [], coins: Math.min(CAP, (st.coins || 0) + DAILY) });
}
if (!st.v7) { st.v7 = 1; st.coins = Math.min(CAP, (st.coins || 0) + DAILY); }   // v0.7：毎日の枚数を増やした分を今日も渡す
const addCoins = n => { st.coins = Math.min(CAP, st.coins + n); };
st.mode ??= 'random';
const setting = () => st.mode === 'random' ? st.setToday : st.mode;

/* ---------- リール ---------- */
// 7=ボーナス、BAR、G=ホシノ（ブドウ）、C=ミカ（チェリー）、R=ユウカ（リプレイ）、B=ヒナ（ベル）、P=ミヤコ（ピエロ）
const FACE = { G: 'hoshino', C: 'mika', R: 'yuuka', B: 'hina', P: 'miyako' };
const STRIPS = [
  ['7', 'G', 'R', 'C', 'BAR', 'G', 'R', 'B', 'G', 'C', '7', 'R', 'G', 'P', 'BAR', 'G', 'R', 'C', 'G', 'B', 'R'],
  ['7', 'R', 'G', 'B', 'BAR', 'R', 'G', 'C', 'R', 'G', '7', 'R', 'G', 'P', 'BAR', 'G', 'R', 'B', 'G', 'R', 'C'],
  ['7', 'G', 'R', 'BAR', 'G', 'B', 'R', 'G', 'C', 'R', '7', 'G', 'R', 'P', 'G', 'BAR', 'R', 'G', 'B', 'R', 'G'],
];
const N = 21, SPEED = 24;                             // 1秒に回るコマ数
const KEYOF = { '7': '7', BAR: 'bar', G: 'hoshino', C: 'mika', R: 'yuuka', B: 'hina', P: 'miyako' };
// 自分で作った図柄の画像（slot_sym_〇〇.png）があればそれを使う。なければSVGの図柄
const USER = {};
// 図柄は1枚の画像（slot_syms.png）にまとめてもOK：横4×縦2のマスに
// 上段「7・BAR・ホシノ・ミカ」、下段「ユウカ・ヒナ・ミヤコ・（空き）」の順で並べる
const SPRITE_POS = { '7': [0, 0], bar: [1, 0], hoshino: [2, 0], mika: [3, 0], yuuka: [0, 1], hina: [1, 1], miyako: [2, 1] };
let SPRITE = null;
// 図柄の画像は読み込みに時間がかかることがあるので、待ち時間は決めず、届いた時点で差し替える
const probeSprite = () => new Promise(res => { const im = new Image(); im.onload = () => { SPRITE = im.src; if (reels.every(r => !r.spinning)) { buildStrips(); layout(); } else pendingRebuild = true; res(true); }; im.onerror = () => res(false); im.src = 'slot_syms.png?v=2'; });
let pendingRebuild = false;
const probe = k => new Promise(res => { const im = new Image(); const t = setTimeout(() => res(false), 1500); im.onload = () => { clearTimeout(t); USER[k] = im.src; res(true); }; im.onerror = () => { clearTimeout(t); res(false); }; im.src = `slot_sym_${k}.png`; });
document.body.insertAdjacentHTML('afterbegin', `<svg width="0" height="0" style="position:absolute"><defs>
  <linearGradient id="g7" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffc2df"/><stop offset=".42" stop-color="#ff4fa3"/><stop offset=".72" stop-color="#8a63ff"/><stop offset="1" stop-color="#2a6fe8"/></linearGradient>
  <linearGradient id="gGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3cf"/><stop offset=".35" stop-color="#e8c77a"/><stop offset=".7" stop-color="#b8893a"/><stop offset="1" stop-color="#f3dc9c"/></linearGradient>
  <linearGradient id="gNavy" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#34407a"/><stop offset="1" stop-color="#121a44"/></linearGradient>
  <linearGradient id="gGloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <clipPath id="cFace" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".5"/></clipPath>
</defs></svg>`);
const SEVEN = '<path d="M20 15h62v13L52 88H31l29-58H20z"/>';
const symSVG = s => {
  const k = KEYOF[s]; if (USER[k]) return `<img class="u" src="${USER[k]}" alt="">`;
  if (SPRITE) { const [c, r] = SPRITE_POS[k]; return `<i class="sp" style="background-image:url(${SPRITE});background-position:${c * 100 / 3}% ${r * 100}%"></i>`; }
  if (s === '7') return `<svg viewBox="0 0 100 100"><g stroke-linejoin="round">${SEVEN.replace('<path', '<path fill="none" stroke="#1c2340" stroke-width="13"')}${SEVEN.replace('<path', '<path fill="none" stroke="url(#gGold)" stroke-width="7"')}${SEVEN.replace('<path', '<path fill="url(#g7)"')}</g><path d="M25 19h52v5H28z" fill="#fff" opacity=".55"/><path d="M83 10l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#fff"/></svg>`;
  if (s === 'BAR') return `<svg viewBox="0 0 100 100"><rect x="8" y="30" width="84" height="40" rx="9" fill="url(#gGold)"/><rect x="12" y="34" width="76" height="32" rx="6" fill="url(#gNavy)"/><rect x="15" y="37" width="70" height="26" rx="4" fill="none" stroke="#e8c77a" stroke-width="1.2" opacity=".7"/><text x="50" y="58.5" text-anchor="middle" font-family="Inter Tight,system-ui,sans-serif" font-weight="700" font-size="21" letter-spacing="3" fill="#fff">BAR</text><rect x="14" y="36" width="72" height="9" rx="4" fill="url(#gGloss)" opacity=".35"/></svg>`;
  const c = CHARS[k];   // キャラの図柄：金の縁取りのメダル
  return `<svg viewBox="0 0 100 100"><defs><linearGradient id="ga${s}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c.accent2}"/><stop offset="1" stop-color="${c.accent}"/></linearGradient></defs>
    <circle cx="50" cy="50" r="45" fill="url(#gGold)"/><circle cx="50" cy="50" r="41" fill="url(#ga${s})"/><circle cx="50" cy="50" r="36.5" fill="#fff"/>
    <image href="face_${k}.png" x="15" y="15" width="70" height="70" clip-path="url(#cFace)" preserveAspectRatio="xMidYMid slice"/>
    <circle cx="50" cy="50" r="35" fill="none" stroke="#fff" stroke-width="2.5"/>
    <ellipse cx="50" cy="27" rx="27" ry="12" fill="url(#gGloss)" opacity=".55"/></svg>`;
};
const reels = STRIPS.map((strip) => {
  const el = document.createElement('div'); el.className = 'reel';
  const sEl = document.createElement('div'); sEl.className = 'strip';
  el.appendChild(sEl); $('win').appendChild(el);
  return { el, sEl, strip, pos: Math.floor(Math.random() * N), spinning: false, target: null, stopped: true };
});
const buildStrips = () => reels.forEach(r => { r.sEl.innerHTML = [...r.strip, ...r.strip, ...r.strip].map(s => `<div class="sym">${symSVG(s)}</div>`).join(''); });
let SH = 60;
const layout = () => {
  const box = $('reelbox'), bw = box.clientWidth - 12 - 10, bh = box.clientHeight - 12;
  SH = Math.max(40, Math.floor(Math.min(bw / 3 * 0.86, bh / 3)));
  const RW = Math.floor(Math.min(bw / 3, SH * 1.18));
  const R = document.documentElement.style; R.setProperty('--sh', SH + 'px'); R.setProperty('--rh', SH * 3 + 'px'); R.setProperty('--rw', RW + 'px');
  reels.forEach(draw);
};
const mod = (a, n = N) => ((a % n) + n) % n;
const draw = r => { r.sEl.style.transform = `translateY(${-((mod(r.pos) - 1 + N) * SH)}px)`; };
addEventListener('resize', layout);

/* ---------- 音 ---------- */
const ac = () => Snd.ctx, out = () => Snd.out;
const tone = (f0, f1, dur, type = 'sine', vol = 0.18, delay = 0) => {
  const c = ac(); if (!c) return; const t = c.currentTime + delay;
  const o = c.createOscillator(), g = c.createGain(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(out()); o.start(t); o.stop(t + dur + 0.02);
};
const SFX = {
  lever: () => { tone(180, 60, 0.12, 'square', 0.12); tone(900, 400, 0.05, 'triangle', 0.08); },
  stop: () => tone(520, 260, 0.06, 'square', 0.1),
  coin: (i = 0) => tone(1500, 1800, 0.05, 'triangle', 0.08, i * 0.045),
  lamp: () => [880, 1175, 1568, 2093].forEach((f, i) => tone(f, f * 1.01, 0.5, 'sine', 0.14, i * 0.07)),
  cut: () => { tone(300, 1800, 0.35, 'sawtooth', 0.08); tone(1800, 2400, 0.4, 'triangle', 0.08, 0.3); },
  fan: () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.14, i * 0.09)),
};
const voice = (prefer = 'short') => {
  const list = (VOICES[DUTYC] || []).slice().sort((a, b) => a.d - b.d);
  if (!list.length) return;
  const v = prefer === 'short' ? pick(list.slice(0, Math.max(1, Math.ceil(list.length / 2)))) : pick(list.slice(Math.floor(list.length / 2)));
  Snd.playVoice(v, (i, t) => say(t), () => {});
};

/* ---------- 画面 ---------- */
const LINES = {
  idle: { mika: 'ねえねえようへい先生、今日の台は何設定かな☆', hoshino: 'うへ〜、のんびり回そっか〜。おじさん横で見てるね〜', hina: '……熱くなりすぎないようにね。見てるから', mari: '先生に幸運がありますように。お祈りしていますね', miyako: '台の挙動を監視します。いつでもどうぞ、先生', yuuka: '今日の設定、データから推測してみましょうか' },
  lamp: { mika: 'ペカった☆ ようへい先生、7を狙って！', hoshino: 'うへ〜、光ったよ〜。7、狙ってみよ〜', hina: '……光った。落ち着いて7を狙って', mari: '光りました！ 主のお導きです、7を狙いましょう', miyako: 'ヘイロー点灯を確認。7を狙ってください', yuuka: '光りました！ 計算どおりです。7を狙って！' },
  big: { mika: 'BIGだー！ さすが先生☆ 一緒に喜んじゃう！', hoshino: 'BIGだね〜。おじさん、ちょっと嬉しいかも〜', hina: 'BIG。……ちゃんと取れたね。よかった', mari: 'BIGです！ 恵みに感謝を……！', miyako: 'BIG確保。任務完了です、先生', yuuka: 'BIG！ 収支プラスに一歩前進です！' },
  reg: { mika: 'REGかー、でもおめでとう☆', hoshino: 'REGか〜。まあまあだね〜、うへ', hina: 'REG。次はBIGを取ろう', mari: 'REGですね。小さな恵みにも感謝を', miyako: 'REGです。引き続き警戒を', yuuka: 'REGですね。設定判別には大事なデータです' },
  replay: { mika: 'リプレイ☆ もう一回タダだよ！', hoshino: 'リプレイだ〜。もう一回いけるね〜', hina: 'リプレイ。そのままもう一回', mari: 'リプレイです。もう一度どうぞ', miyako: 'リプレイ。弾薬消費なしで再攻撃です', yuuka: 'リプレイです。メダルは減りませんよ' },
  win: { mika: 'やった☆ ちょっと増えたね！', hoshino: 'お〜、ちょっと増えたね〜', hina: '……うん、悪くない', mari: 'まあ、ささやかな恵みですね', miyako: '小役を回収しました', yuuka: '小役も積み重ねが大事です' },
  miss: { mika: n => `あっ、${n}こぼしちゃった……ドンマイ☆`, hoshino: n => `うへ〜、${n}こぼしちゃったね〜`, hina: n => `${n}、取りこぼし。次は落ち着いて`, mari: n => `${n}が……次はきっと大丈夫です`, miyako: n => `${n}を取りこぼしました。目押しを修正しましょう`, yuuka: n => `${n}、取りこぼしです！ もったいない……` },
  gase: { mika: 'えー、なにもないの！？ ずるーい', hoshino: 'うへ〜、なにもなかった〜', hina: '……ガセね', mari: 'あら……試練でしょうか', miyako: '誤報でした。警戒を継続します', yuuka: 'ガセですね。期待値には影響しません' },
  broke: { mika: 'メダル、なくなっちゃった……明日また300枚もらえるから、今日はここまでにしよ？', hoshino: 'うへ〜、メダルなくなっちゃったね〜。明日また300枚もらえるし、今日はおしまいにしよ〜', hina: 'メダルがなくなったわ。明日また300枚。今日はここまでにして、休んで', mari: 'メダルが尽きてしまいましたね。明日また300枚いただけます。今日はここまでにしましょう', miyako: 'メダル残量ゼロ。明日300枚の補給があります。本日の作戦は終了です', yuuka: 'もう、メダルがなくなったじゃないですか！ 明日また300枚もらえますから、今日はここまでです！' },
};
const FRUIT = { G: 'ホシノ', C: 'ミカ', B: 'ヒナ', P: 'ミヤコ' };
const say = t => { $('msgT').textContent = t; };
const flashWin = () => { $('cab').classList.add('win'); $('win').classList.remove('hit'); void $('win').offsetWidth; $('win').classList.add('hit'); setTimeout(() => $('cab').classList.remove('win'), 900); };
const lampOn = (on, burst) => { $('lamp').classList.toggle('on', on); if (on && burst) { const f = $('flash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); navigator.vibrate?.(60); } };
document.documentElement.style.setProperty('--halo', CH.accent2 || CH.accent);
$('haloSvg').innerHTML = `<defs><linearGradient id="hg" x1="0" x2="1"><stop offset="0" stop-color="${CH.accent}"/><stop offset="1" stop-color="${CH.accent2}"/></linearGradient></defs>
  <ellipse cx="50" cy="50" rx="40" ry="16" fill="none" stroke="url(#hg)" stroke-width="7"/>
  <ellipse cx="50" cy="50" rx="26" ry="9" fill="none" stroke="url(#hg)" stroke-width="4" opacity=".8"/>
  ${[0, 60, 120, 180, 240, 300].map(a => `<circle cx="${50 + Math.cos(a * Math.PI / 180) * 40}" cy="${50 + Math.sin(a * Math.PI / 180) * 16}" r="3.5" fill="${CH.accent2}"/>`).join('')}`;
$('dutyName').textContent = `当番 ${CH.name}`;
// 自分で用意した背景・上パネルの画像があれば使う
{ const im = new Image(); im.onload = () => { $('hallBg').style.backgroundImage = `linear-gradient(rgba(8,12,34,.35),rgba(8,12,34,.75)),url(${im.src})`; $('hallBg').classList.add('img'); }; im.src = 'slot_bg.jpg'; }
{ const im = new Image(); im.onload = () => { $('artImg').src = im.src; }; im.src = 'slot_panel.jpg'; }
const SPL = `splash_${DUTYC}_${1 + Math.floor(Math.random() * 6)}.webp`;
$('artImg').src = SPL;
$('msgName').textContent = CH.name; $('msgFace').src = $('dutyFace').src = `face_${DUTYC}.png`; document.documentElement.style.setProperty('--acc', CH.accent);
const renderCounter = () => {
  $('cG').textContent = st.since; $('cB').textContent = st.big; $('cR').textContent = st.reg; $('cT').textContent = st.games;
  $('credit').textContent = Math.min(st.coins, 99999); $('coins').textContent = st.coins.toLocaleString();
  $('hist').innerHTML = (st.log || []).length ? (st.log || []).slice(0, 12).map(x => `<span class="${x.t}">${x.g}</span>`).join('') : '<em>ボーナス履歴はまだありません</em>';
};

/* ---------- ゲーム ---------- */
let phase = 'idle', flag = null, bonus = st.pend || null, replay = false, lit = !!st.pend, cutPlanned = false, lampWhen = null, stoppedCount = 0, payNow = 0;
const draw1 = (n) => Math.random() < 1 / n;
const lottery = () => {
  const s = setting() - 1;
  if (!bonus) {
    const r = Math.random(), pb = BOOST / P.BIG[s], pr = BOOST / P.REG[s];
    if (r < pb) return { b: 'BIG' };
    if (r < pb + pr) return { b: 'REG' };
  }
  if (draw1(SMALL.R)) return { f: 'R' };
  if (draw1(P.G[s])) return { f: 'G' };
  if (draw1(SMALL.C)) return { f: 'C' };
  if (draw1(SMALL.B)) return { f: 'B' };
  if (draw1(SMALL.P)) return { f: 'P' };
  return {};
};
const want = (ri) => {              // このリールで止めたい図柄
  if (bonus) return bonus === 'REG' && ri === 2 ? 'BAR' : '7';
  if (flag === 'C') return ri === 0 ? 'C' : null;
  return flag;
};
const lineSyms = () => reels.map(r => r.final);
const judge = (syms) => {
  const [a, b, c] = syms;
  if (a === '7' && b === '7' && c === '7') return 'BIG';
  if (a === '7' && b === '7' && c === 'BAR') return 'REG';
  if (a && a === b && b === c && ['G', 'R', 'B', 'P'].includes(a)) return a;
  if (a === 'C') return 'C';
  return null;
};
const allowed = (res) => res === null || res === flag || res === bonus || (res === 'C' && flag === 'C');
const chooseStop = (ri, p) => {
  const r = reels[ri], w = want(ri);
  let best = null, bestScore = Infinity;
  for (let k = 0; k <= 4; k++) {
    const idx = mod(p - k), s = r.strip[idx];
    const syms = lineSyms(); syms[ri] = s;
    let score = k;
    // 止まっていないリールがあるうちは、揃いの判定は保留（チェリーだけは左で決まる）
    const done = syms.every(x => x);
    const res = done ? judge(syms) : (ri === 0 && s === 'C' ? 'C' : null);
    if (!allowed(res)) score += 1000;
    if (w && s === w) score -= 50;
    if (score < bestScore) { bestScore = score; best = idx; }
  }
  return best;
};

const startGame = () => {
  if (phase !== 'idle') return;
  Snd.unlock();
  if (!replay) {
    if (st.coins < 3) { say(LINES.broke[DUTYC]); return; }
    st.coins -= 3; for (let i = 0; i < 3; i++) SFX.coin(i);
  }
  replay = false; payNow = 0; $('pay').textContent = 0; if (!lit) say('…');
  st.games++; st.since++;
  const L = lottery(); flag = L.f || null;
  if (L.b) {
    bonus = L.b; st.pend = bonus;
    const prem = Math.random() < (bonus === 'BIG' ? 1 / 7 : 1 / 20);
    lampWhen = prem ? 'prem' : Math.random() < 1 / 3 ? 'lever' : 'third';
    cutPlanned = lampWhen === 'third' && Math.random() < 0.3;
  } else { lampWhen = null; cutPlanned = !lit && Math.random() < 1 / 600; }   // ガセのカットイン
  SFX.lever(); phase = 'spin'; stoppedCount = 0;
  reels.forEach((r, i) => { r.final = null; r.target = null; r.stopped = false; setTimeout(() => { r.spinning = true; r.el.classList.add('blur'); }, i * 70); });
  document.querySelectorAll('.stop').forEach(b => b.classList.add('ready'));
  $('go').disabled = true;
  if (lampWhen === 'prem') premium();
  else if (lampWhen === 'lever') { lit = true; lampOn(true, true); SFX.lamp(); voice('short'); say(LINES.lamp[DUTYC]); }
  renderCounter(); save();
};
const stopReel = (ri) => {
  const r = reels[ri]; if (phase !== 'spin' || !r.spinning || r.target !== null) return;
  const p = Math.floor(mod(r.pos));
  r.target = chooseStop(ri, p); r.final = r.strip[r.target];
  SFX.stop();
  document.querySelector(`.stop[data-r="${ri}"]`).classList.remove('ready');
};
const onReelStopped = () => {
  stoppedCount++;
  if (stoppedCount < 3) return;
  phase = 'judge';
  const res = judge(lineSyms());
  const finish = () => {
    if (res === 'BIG' || res === 'REG') return enterBonus(res);
    if (res === 'R') { replay = true; say(LINES.replay[DUTYC]); }
    else if (res && PAY[res]) { flashWin(); payNow = PAY[res]; addCoins(payNow); $('pay').textContent = payNow; for (let i = 0; i < Math.min(payNow, 8); i++) SFX.coin(i); fly('+' + payNow); if (Math.random() < 0.35) say(LINES.win[DUTYC]); }
    else if (flag && flag !== 'R') say(LINES.miss[DUTYC](FRUIT[flag]));
    else if (wasCut && !lit && lampWhen !== 'third') say(LINES.gase[DUTYC]);
    if (lampWhen === 'third' && !lit) { lit = true; lampOn(true, true); SFX.lamp(); voice('short'); say(LINES.lamp[DUTYC]); }
    phase = 'idle'; $('go').disabled = false; renderCounter(); save();
  };
  const wasCut = cutPlanned; if (cutPlanned) { cutPlanned = false; cutIn(finish); } else finish();
};
const enterBonus = (t) => {
  lampOn(false); lit = false; bonus = null; st.pend = null; lampWhen = null;
  const pay = PAY[t]; addCoins(pay); flashWin();
  st.log = [{ t: t === 'BIG' ? 'B' : 'R', g: st.since }, ...(st.log || [])].slice(0, 30);
  t === 'BIG' ? st.big++ : st.reg++; st.since = 0;
  save(); renderCounter();
  $('bnImg').src = SPL; $('bnT').textContent = t === 'BIG' ? 'BIG BONUS' : 'REGULAR BONUS';
  $('bonus').classList.add('on'); SFX.fan();
  const bg = t === 'BIG' ? (BGM[DUTYC] || [BGM.home])[0] : BGM.title; Snd.playBgm(bg, 0.4);
  voice('long'); say(LINES[t === 'BIG' ? 'big' : 'reg'][DUTYC]);
  let n = 0; const tick = setInterval(() => { n = Math.min(pay, n + Math.ceil(pay / 40)); $('bnGot').textContent = '+' + n; if (n % 6 === 0) SFX.coin(); if (n >= pay) clearInterval(tick); }, 60);
  phase = 'bonus';
};
$('bonus').onclick = () => { if (phase !== 'bonus') return; $('bonus').classList.remove('on'); Snd.playBgm(BGM.home, 1); phase = 'idle'; $('go').disabled = false; };
const fly = (t) => { const r = $('credit').getBoundingClientRect(), e = document.createElement('div'); e.className = 'fly'; e.textContent = t; e.style.left = r.left + 'px'; e.style.top = r.top - 10 + 'px'; document.body.appendChild(e); setTimeout(() => e.remove(), 900); };
const cutIn = (done) => {
  const who = pick(CHAR_ORDER), lb = pick(CHARS[who].lobbies);
  $('cutImg').src = lb.poster; $('cutTx').textContent = pick(['EX!', 'CHANCE!', 'ペカる？']);
  document.documentElement.style.setProperty('--halo', CHARS[who].accent2 || CHARS[who].accent);
  const c = $('cut'); c.classList.remove('on'); void c.offsetWidth; c.classList.add('on'); SFX.cut();
  setTimeout(() => { document.documentElement.style.setProperty('--halo', CH.accent2 || CH.accent); done(); }, 1250);
};
const premium = () => {
  const lb = pick(CH.lobbies), pv = $('premV'); pv.src = lb.src; pv.currentTime = 0; pv.play().catch(() => {});
  $('prem').classList.add('on'); phase = 'prem';
  const list = (VOICES[DUTYC] || []).slice().sort((a, b) => b.d - a.d); if (list[0]) Snd.playVoice(list[0], () => {}, () => {});
  setTimeout(() => { $('prem').classList.remove('on'); pv.pause(); phase = 'spin'; lit = true; lampOn(true, true); SFX.lamp(); say(LINES.lamp[DUTYC]); }, 3200);
};

/* ---------- ループ ---------- */
let last = performance.now();
const frame = (now) => {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  for (const r of reels) {
    if (!r.spinning) continue;
    if (r.target === null || phase === 'prem') { r.pos -= SPEED * dt; draw(r); continue; }
    // 目標のコマまで回してから止める（最大4コマのすべり）
    let dist = mod(mod(r.pos) - r.target); if (dist > N - 0.5) dist = 0;
    const step = SPEED * dt;
    if (dist <= step) { r.pos = r.target; r.spinning = false; r.el.classList.remove('blur'); draw(r); r.el.animate([{ transform: 'translateY(4px)' }, { transform: 'translateY(0)' }], { duration: 120 }); onReelStopped(); if (pendingRebuild && reels.every(q => !q.spinning)) { pendingRebuild = false; buildStrips(); layout(); } }
    else { r.pos -= step; draw(r); }
  }
  requestAnimationFrame(frame);
};

/* ---------- 操作 ---------- */
$('go').onclick = startGame;
$('bet').onclick = startGame;
document.querySelectorAll('.stop').forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); stopReel(+b.dataset.r); }));
addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') startGame(); if ('jkl'.includes(e.key)) stopReel('jkl'.indexOf(e.key)); });
$('back').onclick = () => { location.href = 'index.html#game'; };
if ($('setBtn')) $('setBtn').title = '台の設定';
const renderSets = () => {
  $('sets').innerHTML = ['random', 1, 2, 3, 4, 5, 6].map(v => `<button data-s="${v}" class="${st.mode === v ? 'on' : ''}">${v === 'random' ? 'ランダム' : '設定' + v}</button>`).join('');
  $('yest').textContent = (st.past || []).length ? '答え合わせ：' + st.past.slice(0, 3).map(x => `${x.d.slice(5).replace('-', '/')} 設定${x.s}${x.mode !== 'random' ? '（固定）' : ''}`).join('　') : '答え合わせは明日から見られます';
};
$('setBtn').onclick = () => { renderSets(); $('sheet').classList.add('on'); };
$('closeSet').onclick = () => $('sheet').classList.remove('on');
$('sets').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; st.mode = b.dataset.s === 'random' ? 'random' : +b.dataset.s; if (st.mode !== 'random') st.past = st.past || []; save(); renderSets(); };
document.addEventListener('pointerdown', () => { Snd.unlock(); Snd.playBgm(BGM.home, 1.5); }, { once: true });

Promise.all(Object.values(KEYOF).map(probe)).then(ok => { if (ok.some(Boolean)) { buildStrips(); layout(); } });
probeSprite();
buildStrips(); layout(); renderCounter(); lampOn(lit); say(lit ? LINES.lamp[DUTYC] : LINES.idle[DUTYC]);
requestAnimationFrame(frame);
window.__slot = { st, setting, reels, lampOn, enterBonus };
})();
