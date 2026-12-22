// cuse rhythm — デモ（ミカ）
(() => {
'use strict';
const $ = id => document.getElementById(id);
const SONG = { id: 'mika', name: 'ミカの部屋 — Night', audio: 'bgm_mika_2.mp3', chart: 'rhythm_mika.json', accent: '#ff8fc4', accent2: '#ffd1e6',
  lv: { easy: 4, normal: 8, hard: 13, expert: 20 } };
const VOICE = { S: ['voice_mika_05.mp3', '先生って、やっぱり凄いよねー！ お仕事、全然面白くないのに頑張ってて！'],
  A: ['voice_mika_06.mp3', 'こんな風に優しくされたらさ、嬉しくなっちゃうよね。'],
  B: ['voice_mika_02.mp3', '私、堂々と先生の隣に立てるよう、頑張るね！'],
  C: ['voice_mika_02.mp3', '私、堂々と先生の隣に立てるよう、頑張るね！'] };
const WIN = { P: 0.05, G: 0.1, D: 0.15 }; // PERFECT / GREAT / GOOD の判定幅（秒）
const LEAD = 2.2;                           // 曲が始まるまでの待ち時間
const KEY = 'cuse.v1.rhythm';
const save = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } })();
save.spd ??= 4; save.off ??= 0; save.diff ??= 'easy'; save.best ??= {};
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} };

// ===== 音 =====
const AC = window.AudioContext || window.webkitAudioContext;
let ctx, music, tapBuf, tapBuf2, master, musicGain, sfxGain;
const mkTap = (bright) => { // 叩いた音（合成）
  const sr = ctx.sampleRate, n = Math.floor(sr * 0.09), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) {
    const t = i / sr, env = Math.exp(-t * (bright ? 55 : 70));
    d[i] = env * (0.55 * Math.sin(2 * Math.PI * (bright ? 1760 : 1320) * t) + 0.25 * Math.sin(2 * Math.PI * (bright ? 3520 : 2640) * t) + 0.35 * (Math.random() * 2 - 1) * Math.exp(-t * 260));
  }
  return b;
};
const initAudio = async () => {
  if (ctx) return;
  ctx = new AC({ latencyHint: 'interactive' });
  master = ctx.createGain(); master.connect(ctx.destination);
  musicGain = ctx.createGain(); musicGain.gain.value = 0.9; musicGain.connect(master);
  sfxGain = ctx.createGain(); sfxGain.gain.value = 0.32; sfxGain.connect(master);
  tapBuf = mkTap(false); tapBuf2 = mkTap(true);
};
const sfx = (bright) => { const s = ctx.createBufferSource(); s.buffer = bright ? tapBuf2 : tapBuf; s.connect(sfxGain); s.start(); };

// ===== 状態 =====
let chart, notes = [], st = 'load', diff = save.diff;
let src = null, startAt = 0, pauseAt = 0, raf = 0;
let score = 0, combo = 0, maxCombo = 0, cnt, total = 0, judged = 0;
const holds = {}; // レーン → 押している長押しノーツ
const ptr = {};   // pointerId → レーン
const press = [0, 0, 0, 0], beam = [0, 0, 0, 0];
const fx = []; let jud = null, comboPop = 0, lastJ = 0;

// ===== 時間（画面の時刻 → 曲の時刻） =====
const outLat = () => (ctx.outputLatency || ctx.baseLatency || 0);
const songNow = (perf = performance.now()) => {
  if (st !== 'play') return pauseAt;
  let t;
  if (ctx.getOutputTimestamp) {
    const o = ctx.getOutputTimestamp();
    if (o.contextTime > 0 && o.performanceTime > 0) t = o.contextTime + (perf - o.performanceTime) / 1000;
  }
  if (t == null) t = ctx.currentTime - outLat();
  return t - startAt - save.off / 1000;
};

// ===== 画面 =====
const cv = $('cv'), g = cv.getContext('2d');
let W, H, dpr, judgeY, horizon, laneW;
const resize = () => {
  dpr = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
  judgeY = H * 0.83; laneW = Math.min(W * 0.94, 470);
  const yTop = H * 0.12, sFar = 0.26; horizon = (yTop - sFar * judgeY) / (1 - sFar);
};
addEventListener('resize', resize); resize();
const K = 2.85; // 奥行きの強さ
const appr = () => 1.9 - (save.spd - 1) * 0.13; // ノーツが降りてくる時間（秒）
const sc = d => 1 / (1 + Math.max(d, -0.2) * K);      // 奥行き → 拡大率
const yAt = d => horizon + (judgeY - horizon) * sc(d);
const xAt = (lane, d) => W / 2 + (lane - 2) * (laneW / 4) * sc(d); // レーンの左端
const fadeIn = d => Math.min(1, Math.max(0, (1 - d) / 0.12));

const quad = (x1, y1, x2, y2, x3, y3, x4, y4) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.lineTo(x4, y4); g.closePath(); };

const drawLanes = (t) => {
  const dF = 1, yT = yAt(dF), yB = H;
  const dB = -0.2;
  // レーン全体
  const lg = g.createLinearGradient(0, yT, 0, judgeY);
  lg.addColorStop(0, 'rgba(20,12,30,0)'); lg.addColorStop(0.35, 'rgba(20,12,30,.38)'); lg.addColorStop(1, 'rgba(20,12,30,.55)');
  g.fillStyle = lg;
  quad(xAt(0, dF), yT, xAt(4, dF), yT, xAt(4, dB), yAt(dB), xAt(0, dB), yAt(dB)); g.fill();
  // 押しているレーン・光の柱
  for (let l = 0; l < 4; l++) {
    const a = Math.max(press[l] ? 0.22 : 0, beam[l]);
    if (a <= 0.01) continue;
    const bg = g.createLinearGradient(0, judgeY, 0, yAt(0.75));
    bg.addColorStop(0, `rgba(255,190,224,${a})`); bg.addColorStop(1, 'rgba(255,190,224,0)');
    g.fillStyle = bg;
    quad(xAt(l, 0.75), yAt(0.75), xAt(l + 1, 0.75), yAt(0.75), xAt(l + 1, 0), judgeY, xAt(l, 0), judgeY); g.fill();
  }
  // 区切り線
  for (let l = 0; l <= 4; l++) {
    const edge = l === 0 || l === 4;
    const lg2 = g.createLinearGradient(0, yT, 0, judgeY);
    lg2.addColorStop(0, 'rgba(255,255,255,0)'); lg2.addColorStop(1, `rgba(255,255,255,${edge ? .55 : .22})`);
    g.strokeStyle = lg2; g.lineWidth = edge ? 1.5 : 1;
    g.beginPath(); g.moveTo(xAt(l, dF), yT); g.lineTo(xAt(l, dB), yAt(dB)); g.stroke();
  }
  // 拍のライン
  const beat = 60 / chart.bpm, A = appr();
  const b0 = Math.ceil((t - chart.offset) / beat);
  for (let b = b0; ; b++) {
    const bt = chart.offset + b * beat, d = (bt - t) / A; if (d > 1) break; if (d < 0) continue;
    const bar = (b - (chart.down || 0)) % 4 === 0;
    g.strokeStyle = `rgba(255,255,255,${(bar ? .18 : .07) * fadeIn(d)})`; g.lineWidth = 1;
    g.beginPath(); g.moveTo(xAt(0, d), yAt(d)); g.lineTo(xAt(4, d), yAt(d)); g.stroke();
  }
  // 判定ライン
  const pulse = 0.5 + 0.5 * Math.cos(((t - chart.offset) / beat) * Math.PI * 2);
  g.save();
  g.shadowColor = SONG.accent; g.shadowBlur = 14 + pulse * 10;
  g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(xAt(0, 0) - 6, judgeY); g.lineTo(xAt(4, 0) + 6, judgeY); g.stroke();
  g.restore();
  g.fillStyle = 'rgba(255,255,255,.06)';
  for (let l = 0; l < 4; l++) { const x = xAt(l, 0); g.fillRect(x + 3, judgeY + 4, laneW / 4 - 6, H - judgeY); }
};

const noteShape = (l, d, hh) => { // 奥行き d のノーツ（台形）
  const s = sc(d), y = yAt(d), pad = 5 * s, h = hh * s;
  const xl = xAt(l, d) + pad, xr = xAt(l + 1, d) - pad;
  return { xl, xr, y, h };
};
const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); };

const drawNote = (n, t, A) => {
  const d = (n.t - t) / A;
  if (n.d) { // 長押し
    if (n.tailDone && !n.miss) return;
    const holding = n.held && !n.tailDone;
    const dh = holding ? 0 : d, de = (n.t + n.d - t) / A;
    if (de < -0.25 || dh > 1.02) return;
    const d0 = Math.max(dh, -0.2), d1 = Math.min(de, 1);
    if (d1 > d0) {
      const a = n.miss ? 0.25 : 1, far = de > 1 ? 0.15 : 1; // 奥（まだ見えない終わり側）は少しだけ薄く
      const p0 = noteShape(n.l, d0, 0), p1 = noteShape(n.l, d1, 0);
      const gr = g.createLinearGradient(0, p1.y, 0, p0.y);
      gr.addColorStop(0, `rgba(120,205,255,${0.55 * a * far})`); gr.addColorStop(Math.min(1, 0.12 / Math.max(0.01, d1 - d0)), `rgba(120,205,255,${0.55 * a})`); gr.addColorStop(1, `rgba(120,205,255,${(holding ? 0.85 : 0.65) * a})`);
      g.fillStyle = gr;
      const inset = 0.1;
      const L1 = p1.xl + (p1.xr - p1.xl) * inset, R1 = p1.xr - (p1.xr - p1.xl) * inset, L0 = p0.xl + (p0.xr - p0.xl) * inset, R0 = p0.xr - (p0.xr - p0.xl) * inset;
      quad(L1, p1.y, R1, p1.y, R0, p0.y, L0, p0.y); g.fill();
      g.strokeStyle = `rgba(255,255,255,${0.75 * a})`; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(L1, p1.y); g.lineTo(L0, p0.y); g.moveTo(R1, p1.y); g.lineTo(R0, p0.y); g.stroke();
      if (holding) { // 中心の光
        g.strokeStyle = `rgba(255,255,255,${0.6 + 0.3 * Math.sin(t * 30)})`; g.lineWidth = 2;
        g.beginPath(); g.moveTo((p1.xl + p1.xr) / 2, p1.y); g.lineTo((p0.xl + p0.xr) / 2, p0.y); g.stroke();
      }
      if (de <= 1) drawHead(n.l, de, a * fadeIn(de), true, false, false, true);
    }
    if (!n.headDone || holding) drawHead(n.l, holding ? 0 : d, (n.miss ? 0.3 : 1) * fadeIn(d), false, holding, false, true);
    return;
  }
  if (d > 1.02 || d < -0.25 || (n.headDone && !n.miss)) return;
  drawHead(n.l, d, fadeIn(d) * (n.miss ? 0.3 : 1), false, false, n.chord);
};
const drawHead = (l, d, a, tail, glow, chord, hold) => {
  if (a <= 0) return;
  const p = noteShape(l, d, tail ? 11 : hold ? 20 : 17);
  g.save(); g.globalAlpha = a;
  g.shadowColor = chord ? '#ffe08a' : hold ? '#7fcfff' : SONG.accent; g.shadowBlur = glow ? 26 : 14 * sc(d);
  const gr = g.createLinearGradient(0, p.y - p.h / 2, 0, p.y + p.h / 2);
  if (chord) { gr.addColorStop(0, '#fff6d6'); gr.addColorStop(1, '#ffc95c'); }
  else if (hold) { gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#6cc6ff'); }
  else { gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, tail ? '#ffc0dd' : '#ff9fcd'); }
  g.fillStyle = gr; rr(p.xl, p.y - p.h / 2, p.xr - p.xl, p.h, Math.min(8, p.h / 2)); g.fill();
  g.shadowBlur = 0;
  g.fillStyle = 'rgba(255,255,255,.9)'; rr(p.xl + (p.xr - p.xl) * 0.2, p.y - p.h * 0.18, (p.xr - p.xl) * 0.6, Math.max(1.5, p.h * 0.18), 2); g.fill();
  if (hold && !tail) { // 長押しの印：両はしの矢じり
    const w = p.h * 0.45, cy = p.y; g.fillStyle = '#2a7fc2';
    g.beginPath(); g.moveTo(p.xl + w * 0.5, cy - w * 0.5); g.lineTo(p.xl + w * 1.2, cy); g.lineTo(p.xl + w * 0.5, cy + w * 0.5); g.fill();
    g.beginPath(); g.moveTo(p.xr - w * 0.5, cy - w * 0.5); g.lineTo(p.xr - w * 1.2, cy); g.lineTo(p.xr - w * 0.5, cy + w * 0.5); g.fill();
  }
  g.restore();
};

const spawnHit = (l, kind) => {
  const x = xAt(l, 0) + laneW / 8, col = kind === 'P' ? '255,190,224' : kind === 'G' ? '170,210,255' : '190,240,200';
  fx.push({ type: 'ring', x, y: judgeY, t: 0, col });
  const n = kind === 'P' ? 14 : 8;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1, v = 160 + Math.random() * 320;
    fx.push({ type: 'spark', x, y: judgeY, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.35 + Math.random() * 0.3, col, r: 1.2 + Math.random() * 2 });
  }
  beam[l] = kind === 'P' ? 0.75 : 0.5;
};
const drawFx = (dt) => {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]; f.t += dt;
    if (f.type === 'ring') {
      const k = f.t / 0.32; if (k >= 1) { fx.splice(i, 1); continue; }
      const e = 1 - Math.pow(1 - k, 3);
      g.strokeStyle = `rgba(${f.col},${1 - k})`; g.lineWidth = 3 * (1 - k) + 0.5;
      g.beginPath(); g.ellipse(f.x, f.y, 20 + e * 46, 7 + e * 16, 0, 0, Math.PI * 2); g.stroke();
      g.fillStyle = `rgba(255,255,255,${0.5 * (1 - k)})`;
      g.beginPath(); g.ellipse(f.x, f.y, 34 * (1 - k * 0.5), 5, 0, 0, Math.PI * 2); g.fill();
    } else {
      if (f.t >= f.life) { fx.splice(i, 1); continue; }
      f.vy += 900 * dt; f.x += f.vx * dt; f.y += f.vy * dt;
      g.fillStyle = `rgba(${f.col},${1 - f.t / f.life})`;
      g.beginPath(); g.arc(f.x, f.y, f.r, 0, Math.PI * 2); g.fill();
    }
  }
};
const JTXT = { P: ['PERFECT', ['#ffffff', '#ffb3d6']], G: ['GREAT', ['#ffffff', '#9fcbff']], D: ['GOOD', ['#ffffff', '#a9e8b8']], M: ['MISS', ['#c9c3d4', '#8d859a']] };
const drawJudge = (now) => {
  if (!jud) return;
  const k = (now - jud.at) / 0.55; if (k >= 1) { jud = null; return; }
  const pop = k < 0.12 ? 0.85 + (k / 0.12) * 0.25 : 1.1 - Math.min(1, (k - 0.12) / 0.15) * 0.1;
  const [txt, [c1, c2]] = JTXT[jud.k], y = judgeY - H * 0.17;
  g.save(); g.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
  g.translate(W / 2, y); g.scale(pop, pop);
  g.font = `600 ${jud.k === 'P' ? 30 : 26}px "Inter Tight", system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (g.letterSpacing !== undefined) g.letterSpacing = '6px';
  const gr = g.createLinearGradient(0, -16, 0, 16); gr.addColorStop(0, c1); gr.addColorStop(1, c2);
  g.shadowColor = jud.k === 'M' ? 'transparent' : 'rgba(255,143,196,.7)'; g.shadowBlur = 16;
  g.fillStyle = gr; g.fillText(txt, 0, 0);
  if (jud.k !== 'M' && jud.k !== 'P' && jud.late != null) {
    g.font = '600 10px "Inter Tight", system-ui'; g.shadowBlur = 0; g.fillStyle = jud.late ? '#ffb38a' : '#8ac8ff';
    if (g.letterSpacing !== undefined) g.letterSpacing = '3px';
    g.fillText(jud.late ? 'LATE' : 'FAST', 0, 24);
  }
  g.restore();
};
const drawCombo = (now) => {
  if (combo < 3) return;
  const k = Math.min(1, (now - comboPop) / 0.18), s = 1.12 - 0.12 * k;
  g.save(); g.translate(W / 2, H * 0.36); g.scale(s, s);
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.font = '200 64px "Inter Tight", system-ui'; if (g.letterSpacing !== undefined) g.letterSpacing = '2px';
  g.fillStyle = 'rgba(255,255,255,.92)'; g.shadowColor = 'rgba(255,143,196,.55)'; g.shadowBlur = 18;
  g.fillText(combo, 0, 0);
  g.font = '600 10px "Inter Tight", system-ui'; if (g.letterSpacing !== undefined) g.letterSpacing = '7px';
  g.shadowBlur = 0; g.fillStyle = 'rgba(255,214,234,.9)'; g.fillText('COMBO', 0, 20);
  g.restore();
};
let banner = null;
const drawBanner = (now) => {
  if (!banner) return;
  const k = (now - banner.at) / 2.4; if (k >= 1) return;
  const a = k < 0.15 ? k / 0.15 : k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
  g.save(); g.globalAlpha = a; g.translate(W / 2, H * 0.45);
  const w = W * (0.6 + 0.4 * Math.min(1, k / 0.2));
  const gr = g.createLinearGradient(-w / 2, 0, w / 2, 0);
  gr.addColorStop(0, 'rgba(255,143,196,0)'); gr.addColorStop(0.5, 'rgba(255,143,196,.55)'); gr.addColorStop(1, 'rgba(255,143,196,0)');
  g.fillStyle = gr; g.fillRect(-w / 2, -30, w, 60);
  g.font = '600 26px "Inter Tight", system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (g.letterSpacing !== undefined) g.letterSpacing = '8px';
  g.fillStyle = '#fff'; g.shadowColor = '#ff8fc4'; g.shadowBlur = 20; g.fillText(banner.txt, 0, 0);
  g.restore();
};

// ===== 判定 =====
const addJudge = (k, n, dt, lane) => {
  cnt[k]++; judged++;
  if (k === 'M') { combo = 0; } else { combo++; comboPop = performance.now() / 1000; maxCombo = Math.max(maxCombo, combo); }
  score = Math.round(1e6 * (cnt.P + cnt.G * 0.8 + cnt.D * 0.5) / total);
  $('score').textContent = score.toLocaleString();
  jud = { k, at: performance.now() / 1000, late: dt == null ? null : dt > 0 };
  if (k !== 'M' && lane != null) spawnHit(lane, k);
  if (k !== 'M' && navigator.vibrate) { try { navigator.vibrate(k === 'P' ? 6 : 4); } catch (e) {} }
};
const judgeOf = a => a <= WIN.P ? 'P' : a <= WIN.G ? 'G' : 'D';
const onPress = (lane, t) => {
  press[lane]++;
  let best = null;
  for (const n of notes) {
    if (n.l !== lane || n.headDone) continue;
    const dt = t - n.t;
    if (dt < -WIN.D) break;
    if (dt <= WIN.D) { best = n; break; }
  }
  if (!best) return;
  const dt = t - best.t, k = judgeOf(Math.abs(dt));
  best.headDone = true; sfx(k === 'P');
  addJudge(k, best, Math.abs(dt) > WIN.P ? dt : null, lane);
  if (best.d) { best.held = true; holds[lane] = best; }
};
const onRelease = (lane, t) => {
  press[lane] = Math.max(0, press[lane] - 1);
  if (press[lane]) return;
  const n = holds[lane]; if (!n) return;
  delete holds[lane];
  if (n.tailDone) return;
  n.tailDone = true; n.held = false;
  const left = n.t + n.d - t;
  if (left <= 0.14) { addJudge(left <= 0.07 ? 'P' : 'G', n, null, lane); sfx(true); }
  else { n.miss = true; addJudge('M', n, null, null); }
};
const AUTO = /auto/.test(location.search);
const update = (t) => {
  if (AUTO) for (const n of notes) { if (n.t > t) break; if (!n.headDone) { onPress(n.l, n.t + (Math.random() - .5) * 0.06); if (!n.d) onRelease(n.l, n.t); } if (n.d && n.held && t >= n.t + n.d - 0.02) onRelease(n.l, t); }
  for (const n of notes) {
    if (n.t - t > 0.3) break;
    if (!n.headDone && t - n.t > WIN.D) { n.headDone = true; n.miss = true; addJudge('M', n); if (n.d) { n.tailDone = true; addJudge('M', n); } }
    if (n.d && n.held && !n.tailDone && t >= n.t + n.d) { n.tailDone = true; n.held = false; delete holds[n.l]; addJudge('P', n, null, n.l); sfx(true); }
  }
};

// ===== 入力 =====
const laneOf = x => { const l = Math.floor((x - (W - laneW) / 2) / (laneW / 4)); return Math.max(0, Math.min(3, l)); };
cv.addEventListener('pointerdown', e => {
  if (st !== 'play') return; e.preventDefault();
  const l = laneOf(e.clientX); ptr[e.pointerId] = l;
  try { cv.setPointerCapture(e.pointerId); } catch (er) {}
  onPress(l, songNow(e.timeStamp || performance.now()));
});
const up = e => {
  const l = ptr[e.pointerId]; if (l == null) return; delete ptr[e.pointerId];
  if (st === 'play') onRelease(l, songNow(e.timeStamp || performance.now()));
  else press[l] = 0;
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
// レーンをなぞって移動したとき（長押し以外）
cv.addEventListener('pointermove', e => {
  const l0 = ptr[e.pointerId]; if (l0 == null || st !== 'play') return;
  const l = laneOf(e.clientX); if (l === l0 || holds[l0]) return;
  press[l0] = Math.max(0, press[l0] - 1); ptr[e.pointerId] = l; press[l]++;
});
// PCのキー（D F J K）
const KEYS = { d: 0, f: 1, j: 2, k: 3 }, keyDown = {};
addEventListener('keydown', e => { const l = KEYS[e.key]; if (l == null || keyDown[l] || st !== 'play') return; keyDown[l] = 1; onPress(l, songNow()); });
addEventListener('keyup', e => { const l = KEYS[e.key]; if (l == null) return; keyDown[l] = 0; if (st === 'play') onRelease(l, songNow()); });

// ===== ループ =====
let lastF = performance.now();
const frame = () => {
  raf = requestAnimationFrame(frame);
  const nowP = performance.now(), dt = Math.min(0.05, (nowP - lastF) / 1000); lastF = nowP;
  g.clearRect(0, 0, W, H);
  if (!chart || st === 'menu' || st === 'load' || st === 'result') return;
  const t = songNow(nowP), A = appr();
  if (st === 'play') update(t);
  drawLanes(t);
  drawCombo(nowP / 1000);
  for (let i = notes.length - 1; i >= 0; i--) { const n = notes[i]; if (n.t - t > A * 1.05) continue; drawNote(n, t, A); }
  for (let l = 0; l < 4; l++) beam[l] = Math.max(0, beam[l] - dt * 2.6);
  drawFx(dt); drawJudge(nowP / 1000); drawBanner(nowP / 1000);
  // カウント
  if (t < 0 && st === 'play') {
    const c = Math.ceil(-t / (60 / chart.bpm));
    if (c <= 4 && c >= 1) { g.save(); g.font = '200 54px "Inter Tight", system-ui'; g.textAlign = 'center'; g.fillStyle = `rgba(255,255,255,${0.35 + 0.5 * ((-t / (60 / chart.bpm)) % 1)})`; g.fillText(c, W / 2, H * 0.45); g.restore(); }
  }
  $('prog').style.width = Math.max(0, Math.min(100, t / endT * 100)) + '%';
  if (st === 'play' && judged >= total && !banner && total) {
    banner = { txt: cnt.G + cnt.D + cnt.M === 0 ? 'ALL PERFECT' : cnt.M === 0 ? 'FULL COMBO' : 'CLEAR', at: nowP / 1000 };
  }
  if (st === 'play' && t > endT) finish();
};
let endT = 0;

// ===== 流れ =====
const show = id => ['menu', 'res', 'pauseOv'].forEach(x => $(x).classList.toggle('on', x === id));
const renderMenu = () => {
  $('songName').textContent = SONG.name;
  $('songMeta').textContent = `BPM ${chart.bpm}  ·  ${Math.floor(music.duration / 60)}:${String(Math.round(music.duration % 60)).padStart(2, '0')}`;
  $('diffs').innerHTML = ['easy', 'normal', 'hard', 'expert'].map(d => {
    const b = save.best[`${SONG.id}_${d}`];
    return `<button class="diff${d === diff ? ' on' : ''}" data-d="${d}"><b>${d.toUpperCase()}</b><span>${SONG.lv[d]}</span><small>${chart[d].length} NOTES${b ? ` · BEST ${b.score.toLocaleString()} ${b.rank}` : ''}</small></button>`;
  }).join('');
  $('spdV').textContent = save.spd.toFixed(1).replace('.0', '');
  $('offV').textContent = (save.off > 0 ? '+' : '') + save.off + 'ms';
};
$('diffs').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (!b) return; diff = save.diff = b.dataset.d; persist(); renderMenu(); });
document.querySelector('.opts').addEventListener('click', e => {
  const b = e.target.closest('[data-o]'); if (!b) return; const d = +b.dataset.d;
  if (b.dataset.o === 'spd') save.spd = Math.max(1, Math.min(12, save.spd + d * 0.5));
  else save.off = Math.max(-200, Math.min(200, save.off + d * 10));
  persist(); renderMenu();
});

const start = async () => {
  await initAudio(); if (ctx.state !== 'running') await ctx.resume();
  stopMusic();
  notes = chart[diff].map(n => ({ ...n }));
  const times = {}; notes.forEach(n => (times[n.t] = (times[n.t] || 0) + 1)); notes.forEach(n => { if (times[n.t] > 1) n.chord = true; });
  notes.sort((a, b) => a.t - b.t);
  total = notes.length + notes.filter(n => n.d).length;
  cnt = { P: 0, G: 0, D: 0, M: 0 }; score = 0; combo = 0; maxCombo = 0; judged = 0; jud = null; banner = null; fx.length = 0;
  Object.keys(holds).forEach(k => delete holds[k]); press.fill(0);
  $('score').textContent = '0';
  endT = Math.max(music.duration, notes[notes.length - 1].t + (notes[notes.length - 1].d || 0)) + 1.2;
  const seek = +(new URLSearchParams(location.search).get('seek') || 0); // 確認用
  if (seek) notes.forEach(n => { if (n.t < seek) { n.headDone = n.tailDone = true; cnt.P += n.d ? 2 : 1; judged += n.d ? 2 : 1; combo++; } });
  playFrom(seek ? seek - LEAD : -LEAD);
  st = 'play'; document.body.classList.add('play'); show(null);
};
const playFrom = (pos) => { // pos：曲の位置（マイナスは待ち時間）
  src = ctx.createBufferSource(); src.buffer = music; src.connect(musicGain);
  const now = ctx.currentTime + 0.06;
  startAt = now - pos;
  musicGain.gain.cancelScheduledValues(now); musicGain.gain.setValueAtTime(0.9, now);
  if (pos < 0) src.start(now - pos); else src.start(now, pos);
  // 曲の最後は少しフェード
  const endAbs = startAt + music.duration;
  musicGain.gain.setValueAtTime(0.9, Math.max(now, endAbs - 3)); musicGain.gain.linearRampToValueAtTime(0, endAbs);
};
const stopMusic = () => { if (src) { try { src.stop(); } catch (e) {} src.disconnect(); src = null; } };
const pause = () => {
  if (st !== 'play') return;
  pauseAt = songNow(); st = 'pause'; stopMusic(); show('pauseOv');
};
const resume = () => {
  if (st !== 'pause') return;
  // 3拍前から再開
  const back = Math.min(60 / chart.bpm * 3, pauseAt + LEAD);
  Object.values(holds).forEach(n => { n.tailDone = true; n.held = false; addJudge('M', n); }); Object.keys(holds).forEach(k => delete holds[k]);
  press.fill(0);
  playFrom(pauseAt - back); st = 'play'; show(null);
};
const quitToMenu = () => { stopMusic(); st = 'menu'; document.body.classList.remove('play'); renderMenu(); show('menu'); };
const finish = () => {
  st = 'result'; stopMusic(); document.body.classList.remove('play');
  const rank = score >= 950000 ? 'S' : score >= 880000 ? 'A' : score >= 780000 ? 'B' : 'C';
  const key = `${SONG.id}_${diff}`, prev = save.best[key], isNew = !prev || score > prev.score;
  if (isNew) save.best[key] = { score, rank, combo: maxCombo, fc: cnt.M === 0 };
  persist();
  $('rRank').textContent = rank;
  $('rScore').textContent = score.toLocaleString();
  $('rBadge').innerHTML = (cnt.M === 0 ? `<span class="badge">${cnt.G + cnt.D === 0 ? 'ALL PERFECT' : 'FULL COMBO'}</span>` : '') + (isNew ? '<span class="badge new">NEW BEST</span>' : '');
  $('rCnt').innerHTML = [['PERFECT', cnt.P], ['GREAT', cnt.G], ['GOOD', cnt.D], ['MISS', cnt.M], ['COMBO', maxCombo]].map(([a, b]) => `<div><b>${b}</b><small>${a}</small></div>`).join('');
  const [vf, line] = VOICE[rank];
  $('rTalk').textContent = '';
  show('res');
  setTimeout(() => {
    $('rTalk').textContent = line;
    const v = new Audio(vf); v.volume = 1; v.play().catch(() => {});
  }, 700);
};
$('start').onclick = start; $('retry').onclick = start; $('pRetry').onclick = start;
$('toMenu').onclick = quitToMenu; $('pQuit').onclick = quitToMenu;
$('resume').onclick = resume; $('pauseBtn').onclick = pause;
$('back').onclick = () => { location.href = 'index.html#game'; };
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

// ===== 読み込み =====
(async () => {
  $('hudTitle').textContent = SONG.name;
  try {
    const [c, a] = await Promise.all([fetch(SONG.chart).then(r => r.json()), fetch(SONG.audio).then(r => r.arrayBuffer())]);
    chart = c;
    const tmp = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 44100, 44100);
    music = await new Promise((res, rej) => tmp.decodeAudioData(a, res, rej));
    $('load').style.opacity = 0;
    st = 'menu'; renderMenu(); show('menu');
  } catch (err) { $('load').textContent = 'LOAD ERROR'; console.error(err); }
  frame();
})();
window.__rh = { get st() { return st; }, songNow: () => songNow(), get cnt() { return cnt; } };
})();
