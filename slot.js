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
const PAY = { G: 8, C: 2, B: 14, P: 10, BIG: 240, REG: 96 };
const SET_W = [30, 20, 20, 15, 10, 5];               // ランダムのときの設定の出やすさ（％）
const randSet = () => { let r = Math.random() * 100; for (let i = 0; i < 6; i++) { if ((r -= SET_W[i]) < 0) return i + 1; } return 1; };
// 日付が変わったら：昨日の設定を記録して、今日の設定を決め、メダルを50枚
const today = ymd();
if (st.day !== today) {
  if (st.day) { (st.past ||= []).unshift({ d: st.day, s: st.setToday, mode: st.mode }); st.past = st.past.slice(0, 7); }
  Object.assign(st, { day: today, setToday: randSet(), games: 0, big: 0, reg: 0, since: 0, log: [], coins: (st.coins || 0) + 50 });
}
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
const symHTML = s => s === '7' ? '<span class="seven">7</span>' : s === 'BAR' ? '<span class="bar">BAR</span>' : `<img src="face_${FACE[s]}.png" alt="">`;
const reels = STRIPS.map((strip, i) => {
  const el = document.createElement('div'); el.className = 'reel';
  const sEl = document.createElement('div'); sEl.className = 'strip';
  sEl.innerHTML = [...strip, ...strip, ...strip].map(s => `<div class="sym">${symHTML(s)}</div>`).join('');
  el.appendChild(sEl); $('win').appendChild(el);
  return { el, sEl, strip, pos: Math.floor(Math.random() * N), spinning: false, target: null, stopped: true };
});
let SH = 60;
const layout = () => {
  const w = reels[0].el.clientWidth || 100; SH = Math.round(Math.min(w * 0.82, (innerHeight * 0.33) / 3));
  document.documentElement.style.setProperty('--sh', SH + 'px'); document.documentElement.style.setProperty('--rh', SH * 3 + 'px');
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
  lamp: { mika: 'ペカった☆ ようへい先生、7を狙って！', hoshino: 'うへ〜、光ったよ〜。7、狙ってみよ〜', hina: '……光った。落ち着いて7を狙って', mari: '光りました！ 主のお導きです、7を狙いましょう', miyako: 'ヘイロー点灯を確認。7を狙ってください', yuuka: '光りました！ 計算どおりです。7を狙って！' },
  big: { mika: 'BIGだー！ さすが先生☆', hoshino: 'BIGだね〜。おじさん、ちょっと嬉しいかも〜', hina: 'BIG。……ちゃんと取れたね', mari: 'BIGです！ 恵みに感謝を', miyako: 'BIG確保。任務完了です', yuuka: 'BIG！ 収支プラスに一歩前進です！' },
  reg: { mika: 'REGかー、でもおめでとう☆', hoshino: 'REGか〜。まあまあだね〜', hina: 'REG。次はBIGを取ろう', mari: 'REGですね。小さな恵みにも感謝を', miyako: 'REGです。引き続き警戒を', yuuka: 'REGですね。……次はBIGを引いてください' },
  idle: { mika: 'ねえねえ先生、今日の台は何設定かな☆', hoshino: 'うへ〜、のんびり回そ〜', hina: '……熱くなりすぎないようにね', mari: '先生に幸運がありますように', miyako: '台の挙動を監視中です', yuuka: 'メダルは計画的に使ってくださいね' },
  broke: { yuuka: 'もう、メダルがなくなったじゃないですか！ 明日また50枚もらえますから、今日はここまでです！' },
};
const say = t => { $('msg').textContent = t; };
const flashWin = () => { $('cab').classList.add('win'); $('win').classList.remove('hit'); void $('win').offsetWidth; $('win').classList.add('hit'); setTimeout(() => $('cab').classList.remove('win'), 900); };
const lampOn = on => { $('lamp').classList.toggle('on', on); };
document.documentElement.style.setProperty('--halo', CH.accent2 || CH.accent);
$('haloSvg').innerHTML = `<defs><linearGradient id="hg" x1="0" x2="1"><stop offset="0" stop-color="${CH.accent}"/><stop offset="1" stop-color="${CH.accent2}"/></linearGradient></defs>
  <ellipse cx="50" cy="50" rx="40" ry="16" fill="none" stroke="url(#hg)" stroke-width="7"/>
  <ellipse cx="50" cy="50" rx="26" ry="9" fill="none" stroke="url(#hg)" stroke-width="4" opacity=".8"/>
  ${[0, 60, 120, 180, 240, 300].map(a => `<circle cx="${50 + Math.cos(a * Math.PI / 180) * 40}" cy="${50 + Math.sin(a * Math.PI / 180) * 16}" r="3.5" fill="${CH.accent2}"/>`).join('')}`;
$('dutyName').textContent = `当番 ${CH.name}`;
$('artImg').src = (CH.lobbies[CH.lobbies.length - 1] || CH.lobbies[0]).poster;
$('msg').dataset.name = CH.name;
const renderCounter = () => {
  $('cG').textContent = st.since; $('cB').textContent = st.big; $('cR').textContent = st.reg; $('cT').textContent = st.games;
  $('credit').textContent = st.coins;
  $('hist').innerHTML = (st.log || []).slice(0, 12).map(x => `<span class="${x.t}">${x.g}</span>`).join('');
};

/* ---------- ゲーム ---------- */
let phase = 'idle', flag = null, bonus = st.pend || null, replay = false, lit = !!st.pend, cutPlanned = false, lampWhen = null, stoppedCount = 0, payNow = 0;
const draw1 = (n) => Math.random() < 1 / n;
const lottery = () => {
  const s = setting() - 1;
  if (!bonus) {
    const r = Math.random(), pb = 1 / P.BIG[s], pr = 1 / P.REG[s];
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
    if (st.coins < 3) { say(LINES.broke.yuuka); const v = (VOICES.yuuka || [])[7]; if (v) Snd.playVoice(v, () => {}, () => {}); return; }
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
  reels.forEach((r, i) => { r.final = null; r.target = null; r.stopped = false; setTimeout(() => (r.spinning = true), i * 70); });
  document.querySelectorAll('.stop').forEach(b => b.classList.add('ready'));
  $('go').disabled = true;
  if (lampWhen === 'prem') premium();
  else if (lampWhen === 'lever') { lit = true; lampOn(true); SFX.lamp(); voice('short'); say(LINES.lamp[DUTYC]); }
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
    if (res === 'R') { replay = true; say('リプレイ。もう一回！'); }
    else if (res && PAY[res]) { flashWin(); payNow = PAY[res]; st.coins += payNow; $('pay').textContent = payNow; for (let i = 0; i < Math.min(payNow, 8); i++) SFX.coin(i); fly('+' + payNow); }
    else if (flag && flag !== 'R') say(`${flag === 'G' ? 'ブドウ' : flag === 'C' ? 'チェリー' : flag === 'B' ? 'ベル' : 'ピエロ'}こぼしちゃったね`);
    if (lampWhen === 'third' && !lit) { lit = true; lampOn(true); SFX.lamp(); voice('short'); say(LINES.lamp[DUTYC]); }
    phase = 'idle'; $('go').disabled = false; renderCounter(); save();
  };
  if (cutPlanned) { cutPlanned = false; cutIn(finish); } else finish();
};
const enterBonus = (t) => {
  lampOn(false); lit = false; bonus = null; st.pend = null; lampWhen = null;
  const pay = PAY[t]; st.coins += pay; flashWin();
  st.log = [{ t: t === 'BIG' ? 'B' : 'R', g: st.since }, ...(st.log || [])].slice(0, 30);
  t === 'BIG' ? st.big++ : st.reg++; st.since = 0;
  save(); renderCounter();
  $('bnImg').src = `face_${DUTYC}.png`; $('bnT').textContent = t === 'BIG' ? 'BIG BONUS' : 'REGULAR BONUS';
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
  setTimeout(() => { $('prem').classList.remove('on'); pv.pause(); phase = 'spin'; lit = true; lampOn(true); SFX.lamp(); say(LINES.lamp[DUTYC]); }, 3200);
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
    if (dist <= step) { r.pos = r.target; r.spinning = false; draw(r); r.el.animate([{ transform: 'translateY(4px)' }, { transform: 'translateY(0)' }], { duration: 120 }); onReelStopped(); }
    else { r.pos -= step; draw(r); }
  }
  requestAnimationFrame(frame);
};

/* ---------- 操作 ---------- */
$('go').onclick = startGame;
$('bet').onclick = startGame;
document.querySelectorAll('.stop').forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); stopReel(+b.dataset.r); }));
addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') startGame(); if ('jkl'.includes(e.key)) stopReel('jkl'.indexOf(e.key)); });
$('back').onclick = () => { location.href = 'index.html'; };
const renderSets = () => {
  $('sets').innerHTML = ['random', 1, 2, 3, 4, 5, 6].map(v => `<button data-s="${v}" class="${st.mode === v ? 'on' : ''}">${v === 'random' ? 'ランダム' : '設定' + v}</button>`).join('');
  $('yest').textContent = (st.past || []).length ? '答え合わせ：' + st.past.slice(0, 3).map(x => `${x.d.slice(5).replace('-', '/')} 設定${x.s}${x.mode !== 'random' ? '（固定）' : ''}`).join('　') : '答え合わせは明日から見られます';
};
$('setBtn').onclick = () => { renderSets(); $('sheet').classList.add('on'); };
$('closeSet').onclick = () => $('sheet').classList.remove('on');
$('sets').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; st.mode = b.dataset.s === 'random' ? 'random' : +b.dataset.s; if (st.mode !== 'random') st.past = st.past || []; save(); renderSets(); };
document.addEventListener('pointerdown', () => { Snd.unlock(); Snd.playBgm(BGM.home, 1.5); }, { once: true });

layout(); renderCounter(); lampOn(lit); say(lit ? LINES.lamp[DUTYC] : LINES.idle[DUTYC]);
requestAnimationFrame(frame);
window.__slot = { st, setting, reels };
})();
