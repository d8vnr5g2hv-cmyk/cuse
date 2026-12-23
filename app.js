// cuse v0.2 — ホーム（6人）・部屋・生活機能・日記・Claude連携
(() => {
'use strict';
const $ = id => document.getElementById(id);
const pick = a => a[Math.floor(Math.random() * a.length)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const today = () => ymd(new Date());
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const WD = '日月火水木金土';
const fmtDate = s => { const d = parseYmd(s); return `${d.getMonth() + 1}/${d.getDate()}（${WD[d.getDay()]}）`; };
const yen = n => '¥' + Math.round(n).toLocaleString('ja-JP');

// ===== 保存（端末） =====
const KEY = 'cuse.v1';
const store = {
  get(k, def) { try { const v = localStorage.getItem(`${KEY}.${k}`); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
  set(k, v) { try { localStorage.setItem(`${KEY}.${k}`, JSON.stringify(v)); } catch (e) {} },
  clear() { try { Object.keys(localStorage).filter(k => k.startsWith(KEY + '.')).forEach(k => localStorage.removeItem(k)); } catch (e) {} },
};
const S = {
  threads:  store.get('threads', {}),
  todos:    store.get('todos', []),
  events:   store.get('events', []),
  logs:     store.get('logs', []),
  money:    store.get('money', []),
  diary:    store.get('diary', []),
  rooms:    store.get('rooms', {}),
  settings: store.get('settings', { gasUrl: '', token: '' }),
  meta:     store.get('meta', {}),
  weather:  store.get('weather', null),
};
// v0.1 からの引っ越し
(() => {
  const old = store.get('chat', null);
  if (old && !S.threads.mika) { S.threads.mika = old.filter(m => m.type !== 'space'); store.set('threads', S.threads); }
  S.todos.forEach(t => { if (!('due' in t)) t.due = null; });
})();
const save = k => store.set(k, S[k]);
const roomState = id => {
  const st = (S.rooms[id] ||= { outfit: 0, pins: CHARS[id].pins.slice() });
  if (!st.m4) { st.m4 = 1; CHARS[id].pins.forEach(k => { if (!st.pins.includes(k)) st.pins.push(k); }); } // v0.4：給料の使い道などの新しい機能を追加
  if (!st.m7) { st.m7 = 1; if (!st.pins.includes('weather')) st.pins.unshift('weather'); }                   // v0.7：天気カード
  if (!st.m11) { st.m11 = 1; st.pins = st.pins.filter(k => k !== 'plan' && k !== 'money'); if (id === 'yuuka' && st.pins.length < 3) ['events', 'todo', 'record'].forEach(k => { if (!st.pins.includes(k)) st.pins.push(k); }); } // v0.11：お金は MONEY へ
  return st;
};

// ===== 当番・給料日 =====
const dutyFor = (d = new Date()) => {
  const c = DUTY[d.getDay()]; if (c) return c;
  const seed = d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate();
  return CHAR_ORDER[seed % CHAR_ORDER.length];
};
const paydayOf = (y, m) => { const d = new Date(y, m, 15); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1); return d; };
const daysToPayday = () => {
  const now = new Date(); const t0 = parseYmd(today());
  let p = paydayOf(now.getFullYear(), now.getMonth());
  if (p < t0) p = paydayOf(now.getFullYear(), now.getMonth() + 1);
  return Math.round((p - t0) / 864e5);
};

// ===== 演出 =====
let toastT;
const toast = (text, ok = true) => {
  const t = $('toast');
  t.innerHTML = `${ok ? '<i><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></i>' : ''}${esc(text)}`;
  t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2000);
};
const petals = (x, y, n = 10, col) => {
  const fx = $('fx');
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    const a = Math.random() * Math.PI * 2, r = 40 + Math.random() * 70;
    p.style.left = x + 'px'; p.style.top = y + 'px';
    p.style.setProperty('--dx', Math.cos(a) * r + 'px');
    p.style.setProperty('--dy', Math.sin(a) * r + 60 + 'px');
    p.style.setProperty('--r', (Math.random() * 540 - 270) + 'deg');
    if (col) p.style.background = col; else if (i % 2) p.style.background = 'var(--ac)';
    fx.appendChild(p); setTimeout(() => p.remove(), 1700);
  }
};
const setAccent = id => {
  document.documentElement.style.setProperty('--ac', CHARS[id].accent);
  document.documentElement.style.setProperty('--ac2', CHARS[id].accent2);
};
const avatarSrc = (id, st = 'idle') => `avatar_${id}_${st}.webp`;

// ===== 天気（Open-Meteo） =====
const WX = c => c === 0 ? ['☀', '晴れ'] : c <= 2 ? ['⛅', '晴れ時々くもり'] : c === 3 ? ['☁', 'くもり'] : c <= 48 ? ['🌫', '霧'] :
  c <= 57 ? ['☂', '霧雨'] : c <= 67 ? ['☂', '雨'] : c <= 77 ? ['❄', '雪'] : c <= 82 ? ['☂', 'にわか雨'] : c <= 86 ? ['❄', 'にわか雪'] : ['⚡', '雷雨'];
const wxText = () => {
  const w = S.weather; if (!w || w.date !== today()) return '';
  return `${WX(w.code)[1]} ${Math.round(w.max)}°/${Math.round(w.min)}°`;
};
const loadWeather = async (force) => {
  const w = S.weather;
  if (!force && w && w.date === today() && w.hourly && Date.now() - w.at < 1800e3) return;
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${WEATHER_POS.lat}&longitude=${WEATHER_POS.lon}`
      + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code'
      + '&hourly=temperature_2m,precipitation_probability,weather_code'
      + '&daily=weather_code,temperature_2m_max,temperature_2m_min,uv_index_max,precipitation_probability_max'
      + '&timezone=Asia%2FTokyo&forecast_days=3';
    const r = await fetch(u); const j = await r.json();
    const D = j.daily, H = j.hourly;
    S.weather = { date: today(), at: Date.now(), code: D.weather_code[0], max: D.temperature_2m_max[0], min: D.temperature_2m_min[0],
      cur: j.current, hourly: H.time.map((t, i) => ({ t, temp: H.temperature_2m[i], pp: H.precipitation_probability[i], code: H.weather_code[i] })),
      days: D.time.map((t, i) => ({ t, code: D.weather_code[i], max: D.temperature_2m_max[i], min: D.temperature_2m_min[i], uv: D.uv_index_max[i], pp: D.precipitation_probability_max[i] })) };
    save('weather'); renderStatus(); if ($('wxSheet').classList.contains('on')) renderWx(); if (sheet.dataset.snap !== 'peek') renderBody();
  } catch (e) {}
};
// 天気のアイコン（線画のSVG。絵文字だと端末ごとに見た目がばらつくので）
const WXI = c => c === 0 ? 'sun' : c <= 2 ? 'psun' : c === 3 ? 'cloud' : c <= 48 ? 'fog' : c <= 67 || (c >= 80 && c <= 82) ? 'rain' : c <= 77 || c <= 86 ? 'snow' : 'thunder';
const wxIcon = (c, cls = '') => {
  const k = WXI(c), cloud = '<path d="M7.5 18.5h9.2a3.8 3.8 0 0 0 .6-7.55A5.5 5.5 0 0 0 6.7 12.3 3.1 3.1 0 0 0 7.5 18.5z"/>';
  const g = {
    sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.1M12 19.1v2.1M2.8 12h2.1M19.1 12h2.1M5.5 5.5 7 7M17 17l1.5 1.5M5.5 18.5 7 17M17 7l1.5-1.5"/>',
    psun: '<circle cx="9" cy="8.5" r="3.2"/><path d="M9 2.6v1.3M3.1 8.5h1.3M4.8 4.3l.9.9M13.2 4.3l-.9.9"/><path d="M9.5 19.5h8a3.3 3.3 0 0 0 .4-6.57 4.8 4.8 0 0 0-9.1 1.17 2.7 2.7 0 0 0 .7 5.4z" class="f"/>',
    cloud, fog: '<path d="M4 9.5h16M6 13h12M4 16.5h16M8 20h8"/>',
    rain: '<path d="M7.5 15h9.2a3.8 3.8 0 0 0 .6-7.55A5.5 5.5 0 0 0 6.7 8.8 3.1 3.1 0 0 0 7.5 15z"/><path d="M8.5 18l-1 2.4M12.5 18l-1 2.4M16.5 18l-1 2.4"/>',
    snow: '<path d="M7.5 15h9.2a3.8 3.8 0 0 0 .6-7.55A5.5 5.5 0 0 0 6.7 8.8 3.1 3.1 0 0 0 7.5 15z"/><path d="M8.5 19h.01M12 20.5h.01M15.5 19h.01" stroke-width="2.6"/>',
    thunder: '<path d="M7.5 15h9.2a3.8 3.8 0 0 0 .6-7.55A5.5 5.5 0 0 0 6.7 8.8 3.1 3.1 0 0 0 7.5 15z"/><path d="M12.5 15.5l-2 3.2h3l-2 3"/>',
  }[k];
  return `<svg class="wxi wx-${k} ${cls}" viewBox="0 0 24 24">${g}</svg>`;
};
let wxDay = 0;
const wxCard = (inSheet) => {
  const w = S.weather;
  if (!w || !w.hourly) return `<div class="wxc"><div class="empty">天気を読み込んでいます…</div></div>`;
  const d = w.days[wxDay] || w.days[0], dt = d.t, now = new Date(), hr = now.getHours();
  // 時間ごと：今日は今の時刻から24時間、明日は0時から24時間（3時間おき）
  const start = wxDay === 0 ? w.hourly.findIndex(h => h.t.startsWith(dt) && +h.t.slice(11, 13) >= hr) : w.hourly.findIndex(h => h.t.startsWith(dt));
  const pts = []; for (let i = Math.max(0, start); i < w.hourly.length && pts.length < 9; i += 3) pts.push(w.hourly[i]);
  const temps = pts.map(p => p.temp), tmax = Math.max(...temps), tmin = Math.min(...temps), span = Math.max(1, tmax - tmin);
  const cw = 44, W = pts.length * cw, top = 30, hgt = 54;
  const xy = pts.map((p, i) => [i * cw + cw / 2, top + (1 - (p.temp - tmin) / span) * hgt]);
  const path = xy.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' ');
  const area = path + ` L${xy[xy.length - 1][0]} ${top + hgt + 14} L${xy[0][0]} ${top + hgt + 14} Z`;
  const iMax = temps.indexOf(tmax), iMin = temps.indexOf(tmin);
  const chart = `<div class="wx-scroll"><svg class="wx-chart" viewBox="0 0 ${W} ${top + hgt + 16}" width="${W}" height="${top + hgt + 16}">
    <defs><linearGradient id="wxg${inSheet ? 's' : 'w'}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fb4ff" stop-opacity=".28"/><stop offset="1" stop-color="#8fb4ff" stop-opacity="0"/></linearGradient></defs>
    <path d="${area}" fill="url(#wxg${inSheet ? 's' : 'w'})"/><path d="${path}" class="ln"/>
    ${xy.map((q, i) => `<circle cx="${q[0]}" cy="${q[1]}" r="${i === iMax || i === iMin ? 4 : 2.6}" class="${i === iMax ? 'hi' : i === iMin ? 'lo' : ''}"/><text x="${q[0]}" y="${q[1] - 9}" class="${i === iMax ? 'hi' : i === iMin ? 'lo' : ''}">${Math.round(temps[i])}°</text>`).join('')}
  </svg>
  <div class="wx-hours" style="width:${W}px">${pts.map(p => `<div><span class="en">${+p.t.slice(11, 13)}時</span>${wxIcon(p.code, 'sm')}<b class="en${p.pp >= 50 ? ' wet' : ''}">${p.pp ?? 0}%</b></div>`).join('')}</div></div>`;
  const c = w.cur || {}, today0 = wxDay === 0;
  const tiles = today0
    ? [['風速', `${Math.round(c.wind_speed_10m ?? 0)}<small>km/h</small>`], ['湿度', `${Math.round(c.relative_humidity_2m ?? 0)}<small>%</small>`], ['体感', `${Math.round(c.apparent_temperature ?? 0)}°`], ['UV', `${Math.round(d.uv ?? 0)}`]]
    : [['降水', `${d.pp ?? 0}<small>%</small>`], ['UV', `${Math.round(d.uv ?? 0)}`], ['最高', `${Math.round(d.max)}°`], ['最低', `${Math.round(d.min)}°`]];
  const big = today0 && c.temperature_2m != null ? c.temperature_2m : d.max;
  return `<div class="wxc">
    <div class="seg2 wx-tab"><button data-wxd="0" class="${wxDay === 0 ? 'on' : ''}">今日</button><button data-wxd="1" class="${wxDay === 1 ? 'on' : ''}">明日</button></div>
    <div class="wx-top">
      <div class="wx-now">${wxIcon(today0 && c.weather_code != null ? c.weather_code : d.code, 'lg')}<div><b class="en">${Math.round(big)}<i>°</i></b><span>${WX(today0 && c.weather_code != null ? c.weather_code : d.code)[1]}</span><small>最高 <em class="hi">${Math.round(d.max)}°</em> ／ 最低 <em class="lo">${Math.round(d.min)}°</em></small></div></div>
      <div class="wx-tiles">${tiles.map(([k, v]) => `<div><small>${k}</small><b class="en">${v}</b></div>`).join('')}</div>
    </div>
    <div class="wx-sub">時間ごとの気温と降水確率</div>${chart}
    <div class="wx-foot en">大阪 ・ ${hm(new Date(w.at))} 更新</div>
  </div>`;
};
const renderWx = () => { $('wxBody').innerHTML = wxCard(true); };
const openWx = () => { wxDay = 0; renderWx(); $('wxSheet').classList.add('on'); $('scrim').classList.add('on', 'wx'); loadWeather(); };
const closeWx = () => { $('wxSheet').classList.remove('on'); $('scrim').classList.remove('on', 'wx'); };
document.addEventListener('click', e => {
  const b = e.target.closest('[data-wxd]'); if (!b) return;
  wxDay = +b.dataset.wxd; if ($('wxSheet').classList.contains('on')) renderWx(); if (sheet.dataset.snap !== 'peek') renderBody();
});

// ===== 文の読み取り（GASがないとき・ひとこと記録の下ごしらえ） =====
const DOWS = { '日': 0, '月': 1, '火': 2, '水': 3, '木': 4, '金': 5, '土': 6 };
const nextDow = (dw, from = new Date()) => { const d = new Date(from); const diff = (dw - d.getDay() + 7) % 7; return addDays(d, diff); };
const parseWhen = text => {
  let t = text, date = null, time = null; const now = new Date();
  const rel = [['明後日', 2], ['あさって', 2], ['明日', 1], ['あした', 1], ['今日', 0], ['きょう', 0], ['今夜', 0]];
  for (const [w, n] of rel) if (t.includes(w)) { date = ymd(addDays(now, n)); t = t.replace(w, ''); break; }
  let m = t.match(/(\d{1,2})[\/月](\d{1,2})日?/);
  if (m) { let d = new Date(now.getFullYear(), +m[1] - 1, +m[2]); if (d < addDays(now, -1)) d.setFullYear(d.getFullYear() + 1); date = ymd(d); t = t.replace(m[0], ''); }
  m = !date && t.match(/(来週)?([日月火水木金土])曜日?/);
  if (m) { let d = nextDow(DOWS[m[2]]); if (m[1]) d = addDays(d, 7); date = ymd(d); t = t.replace(m[0], ''); }
  m = t.match(/(午前|午後)?(\d{1,2})(?:[:：](\d{2})|時(?:(\d{1,2})分|半)?)/);
  if (m) {
    let h = +m[2]; const mm = m[3] ? +m[3] : m[4] ? +m[4] : /半/.test(m[0]) ? 30 : 0;
    if (m[1] === '午後' && h < 12) h += 12;
    if (h < 24 && mm < 60) { time = `${pad(h)}:${pad(mm)}`; t = t.replace(m[0], ''); }
  }
  const title = t.replace(/^[\sにはからまで、。,.・]+|[\sにはからまで、。,.・]+$/g, '').replace(/\s{2,}/g, ' ').trim();
  return { date, time, title };
};
const guessCat = s => {
  const R = [
    ['外食', /マック|マクド|ドミノ|ピザ|出前|ウーバー|uber|ランチ|カフェ|スタバ|ラーメン|居酒屋|すき家|吉野家|松屋|定食|寿司|焼肉|外食/i],
    ['食費', /スーパー|コンビニ|ローソン|セブン|ファミマ|食材|米|パン|弁当|飲み物|酒|お茶/],
    ['日用品', /洗剤|ティッシュ|ドラッグ|薬局|日用品|シャンプー|トイレ|電池/],
    ['交通', /電車|バス|タクシー|icoca|交通|定期|新幹線|ガソリン/i],
    ['娯楽', /ゲーム|課金|漫画|マンガ|映画|本|ガチャ|アニメ|グッズ|カラオケ/],
    ['交際', /飲み会|プレゼント|交際|飲み|デート|ご祝儀/],
    ['固定費', /家賃|電気|ガス|水道|スマホ|携帯|通信|サブスク|netflix|ネトフリ|保険/i],
  ];
  for (const [c, re] of R) if (re.test(s)) return c;
  return 'その他';
};
const guessMeal = s => /出前|ウーバー|uber|デリバリー|ドミノ|ピザ/i.test(s) ? '出前'
  : /マック|マクド|店|外食|ランチ|カフェ|スタバ|ラーメン屋|定食|居酒屋|すき家|吉野家|松屋|寿司|焼肉/.test(s) ? '外食'
  : /作った|自炊|手作り|料理した/.test(s) ? '自炊' : '';
const parseRepeat = s => {
  let m;
  if (/毎日/.test(s)) return { r: { days: 1 }, s: s.replace(/毎日/, '') };
  if ((m = s.match(/毎週([日月火水木金土])曜?日?/))) return { r: { weekly: DOWS[m[1]] }, s: s.replace(m[0], '') };
  if ((m = s.match(/(\d+)日(?:に1回|に一回|ごと|おき)/))) return { r: { days: /おき/.test(m[0]) ? +m[1] + 1 : +m[1] }, s: s.replace(m[0], '') };
  if (/毎週/.test(s)) return { r: { days: 7 }, s: s.replace(/毎週/, '') };
  return { r: null, s };
};
const parseDue = s => {
  let m;
  if ((m = s.match(/(今日|明日|明後日)(?:中|まで)に?/))) return { due: ymd(addDays(new Date(), { '今日': 0, '明日': 1, '明後日': 2 }[m[1]])), s: s.replace(m[0], '') };
  if ((m = s.match(/(来週)?([日月火水木金土])曜日?まで(?:に)?/))) { let d = nextDow(DOWS[m[2]]); if (m[1]) d = addDays(d, 7); return { due: ymd(d), s: s.replace(m[0], '') }; }
  if ((m = s.match(/(\d{1,2})[\/月](\d{1,2})日?まで(?:に)?/))) { const now = new Date(); let d = new Date(now.getFullYear(), +m[1] - 1, +m[2]); if (d < addDays(now, -1)) d.setFullYear(d.getFullYear() + 1); return { due: ymd(d), s: s.replace(m[0], '') }; }
  return { due: null, s };
};
const clean = s => s.replace(/^[\sにはをからまで、。,.・]+|[\sにはをからまで、。,.・]+$/g, '').trim();

// ひとことを操作に変換（なければ null）
const localActions = raw => {
  const text = raw.trim(); if (!text) return null;
  let m = text.match(/^(.*?[^\d\/:：時分日月])\s*[¥￥]?\s*(\d{1,3}(?:,\d{3})+|\d{2,7})\s*円?$/);
  if (m && !/時|分/.test(m[1].slice(-1))) {
    const item = clean(m[1]); const amount = +m[2].replace(/,/g, '');
    return [{ type: 'money_add', text: item, amount, cat: guessCat(item) }];
  }
  const w = parseWhen(text);
  const timeOf = () => w.time || hm(new Date());
  if (/^(起きた|おはよう|起床)/.test(text)) return [{ type: 'log_add', kind: 'wake', text: '起床', time: timeOf() }];
  if (/(おやすみ|寝る|寝た|就寝)/.test(text)) return [{ type: 'log_add', kind: 'sleep', text: '就寝', time: timeOf() }];
  if (/(食べた|ご飯|ごはん|ランチ|朝食|昼食|夕食|夕飯|晩飯)/.test(text)) return [{ type: 'log_add', kind: 'meal', text: clean(w.title || text).replace(/食べた$/, '').trim() || 'ご飯', time: timeOf(), meal: guessMeal(text) }];
  if (/(した|行った|終わった|帰った|帰宅|出勤)$/.test(text) && text.length <= 20) return [{ type: 'log_add', kind: 'act', text: clean(w.title || text), time: timeOf() }];
  const rp = parseRepeat(text), du = parseDue(rp.s);
  if (rp.r || du.due) return [{ type: 'todo_add', text: clean(du.s) || text, due: du.due || (rp.r ? today() : null), repeat: rp.r }];
  if (!w.time && /(疲|つか|つら|しんど|だる|眠|ねむ|嬉|うれし|楽し|たのし|むかつ|悲し|寂し|さみし|嫌|いや|最悪|最高|暑|寒|ひま|暇)/.test(text)) return null;   // 気持ちの話は予定にしない
  if (w.date || w.time) return [{ type: 'event_add', title: w.title || text, date: w.date || today(), time: w.time || '' }];
  return null;
};

// ===== 操作の実行（取り消しつき） =====
const undoMap = new Map();
const tsFrom = (date, time) => { const d = date ? parseYmd(date) : new Date(); if (time) { const [h, mm] = time.split(':').map(Number); d.setHours(h, mm, 0, 0); } else { const n = new Date(); d.setHours(n.getHours(), n.getMinutes(), 0, 0); } return d.getTime(); };
const applyAction = a => {
  const id = uid();
  if (a.type === 'todo_add' && a.text) {
    S.todos.unshift({ id, text: a.text, due: a.due || (a.repeat ? today() : null), repeat: a.repeat || null, done: false, at: Date.now() }); save('todos');
    undoMap.set(id, () => { S.todos = S.todos.filter(t => t.id !== id); save('todos'); });
    return { id, k: 'TODO', label: `${a.text}${a.due ? '（' + fmtDate(a.due) + 'まで）' : ''}${a.repeat ? ' ↻' : ''}` };
  }
  if (a.type === 'event_add' && a.title) {
    S.events.push({ id, title: a.title, date: a.date || today(), time: a.time || '' }); save('events');
    undoMap.set(id, () => { S.events = S.events.filter(e => e.id !== id); save('events'); });
    return { id, k: 'EVENT', label: `${fmtDate(a.date || today())} ${a.time || ''} ${a.title}`.replace(/\s+/g, ' ') };
  }
  if (a.type === 'log_add' && a.kind) {
    S.logs.push({ id, ts: tsFrom(a.date, a.time), kind: a.kind, text: a.text || '', meal: a.meal || '' }); save('logs');
    undoMap.set(id, () => { S.logs = S.logs.filter(l => l.id !== id); save('logs'); });
    return { id, k: 'RECORD', label: `${a.time || hm(new Date())} ${a.text || ''}${a.meal ? '（' + a.meal + '）' : ''}` };
  }
  if (a.type === 'money_add' && a.amount > 0) {
    const cat = MONEY_CATS.includes(a.cat) ? a.cat : guessCat(a.text || '');
    S.money.push({ id, date: a.date || today(), amount: Math.round(a.amount), cat, text: a.text || cat, at: Date.now(), acct: window.Money ? Money.defAcct() : undefined }); save('money');
    undoMap.set(id, () => { S.money = S.money.filter(x => x.id !== id); save('money'); });
    setTimeout(scoldCheck, 600);
    return { id, k: 'MONEY', n: Math.round(a.amount), label: `${a.text || cat} ${yen(a.amount)}（${cat}）` };
  }
  if (a.type === 'todo_done' && a.match) {
    const t = S.todos.find(x => !x.done && x.text.includes(a.match)); if (!t) return null;
    completeTodo(t);
    return { id, k: 'DONE', label: t.text };
  }
  return null;
};
const completeTodo = t => {
  t.done = true; t.doneAt = Date.now();
  if (t.repeat) {
    const base = t.due ? parseYmd(t.due) : parseYmd(today());
    const next = t.repeat.weekly != null ? nextDow(t.repeat.weekly, addDays(base, 1)) : addDays(base, t.repeat.days || 1);
    S.todos.unshift({ id: uid(), text: t.text, due: ymd(next), repeat: t.repeat, done: false, at: Date.now() });
  }
  save('todos');
};

// ===== GAS（Claude） =====
const gasOn = () => !!S.settings.gasUrl;
const callGas = async payload => {
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 45000);
  try {
    const body = JSON.stringify({ ...payload, token: S.settings.token });
    // 金庫（パスワード等）の中身が混ざっていたら、送らずに止める
    if (window.Vault && Vault.leaks(body)) throw new Error('金庫の中身が含まれていたので、送信を止めました');
    const r = await fetch(S.settings.gasUrl, { method: 'POST', body, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: ctl.signal, redirect: 'follow' });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'error');
    return j;
  } finally { clearTimeout(tm); }
};
const contextText = () => {
  const now = new Date(), t = today();
  const open = S.todos.filter(x => !x.done).slice(0, 12).map(x => `・${x.text}${x.due ? `（期限 ${fmtDate(x.due)}）` : ''}`).join('\n') || 'なし';
  const ev = S.events.filter(e => e.date >= t && e.date <= ymd(addDays(now, 7))).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).map(e => `・${fmtDate(e.date)} ${e.time} ${e.title}`).join('\n') || 'なし';
  const lg = S.logs.filter(l => ymd(new Date(l.ts)) === t).sort((a, b) => a.ts - b.ts).map(l => `・${hm(new Date(l.ts))} ${l.text}`).join('\n') || 'なし';
  const mt = monthItems(t.slice(0, 7)).reduce((s, x) => s + x.amount, 0);
  const last = S.diary.slice(-1)[0];
  return `今: ${fmtDate(t)} ${hm(now)}\n天気（大阪）: ${wxText() || '不明'}\n今日の当番: ${CHARS[dutyFor()].name}\n給料日まで: ${daysToPayday()}日\nいまの過ごし方: ${(() => { const c = curBlock(); return c.cur ? `${c.cur.name}（${fmtM(c.cur.m % 1440)}〜${fmtM((c.cur.m + c.cur.min) % 1440)}）` : 'なし'; })()}\n\n[やること]\n${open}\n\n[1週間の予定]\n${ev}\n\n[今日の記録]\n${lg}\n\n[今月の支出合計] ${yen(mt)}\n[最新の日記] ${last ? `${fmtDate(last.date)} 気分:${moodLabel(last.mood)} ${last.text.slice(0, 120)}` : 'なし'}`;
};
const moodLabel = k => (MOODS.find(m => m.k === k) || MOODS[2]).label;

// ===== ホーム =====
let homeChar = S.meta.partner && CHARS[S.meta.partner] ? S.meta.partner : dutyFor();
const thread = id => (S.threads[id] ||= []);
const pushMsg = (id, m) => { const th = thread(id); th.push(m); if (th.length > 300) S.threads[id] = th.slice(-300); save('threads'); };

const av = $('avatar');
const setAvatar = () => {
  $('avIdle').src = avatarSrc(homeChar, 'idle'); $('avWork').src = avatarSrc(homeChar, 'work');
  $('avName').textContent = CHARS[homeChar].name; setAccent(homeChar);
};
const setWorking = on => {
  av.classList.toggle('working', on); $('avIdle').classList.toggle('on', !on); $('avWork').classList.toggle('on', on);
  if (!on) { av.classList.remove('hop'); void av.offsetWidth; av.classList.add('hop'); }
};
const renderStatus = () => {
  const d = new Date(), t = today();
  const evN = S.events.filter(e => e.date === t).length;
  const w = S.weather && S.weather.date === t ? `<span class="sep"></span><button class="w" data-wx>${wxIcon(S.weather.code, 'xs')}${Math.round(S.weather.max)}°<i>/</i>${Math.round(S.weather.min)}°</button>` : '';
  const mb = window.Money && Money.statusText();
  $('status').innerHTML = `<span class="d">${d.getMonth() + 1}/${d.getDate()} ${['SUN','MON','TUE','WED','THU','FRI','SAT'][d.getDay()]}</span>${w}<span class="sep"></span><span class="duty">当番 <b>${CHARS[dutyFor()].name}</b></span>${mb ? `<span class="sep"></span><button class="yen" data-money>${mb.label} <b class="${mb.neg ? 'neg' : ''}">${mb.value}</b></button>` : ''}`;
};

// 話し相手の切り替え
const renderPicker = () => {
  const duty = dutyFor();
  $('picker').innerHTML = CHAR_ORDER.map(id => `<button class="pk${id === homeChar ? ' on' : ''}" data-id="${id}"><span class="dt">${id === duty ? 'TODAY' : ''}</span><img src="${avatarSrc(id)}" alt=""><span>${CHARS[id].name}</span></button>`).join('') + `<button class="pkroom" data-pkroom>${CHARS[homeChar].room}（メモロビ）へ ›</button>`;
};
$('avBtn').onclick = e => { e.stopPropagation(); renderPicker(); $('picker').classList.toggle('on'); };
$('avName').parentElement.addEventListener('click', e => { if (!document.body.classList.contains('s3on')) return; e.stopPropagation(); renderPicker(); $('picker').classList.toggle('on'); });
$('picker').addEventListener('click', e => {
  if (e.target.closest('[data-pkroom]')) { $('picker').classList.remove('on'); openRoom(homeChar); return; }
  const b = e.target.closest('.pk'); if (!b) return;
  switchPartner(b.dataset.id); $('picker').classList.remove('on');
});
document.addEventListener('click', e => { if (!e.target.closest('#picker') && !e.target.closest('#avBtn')) $('picker').classList.remove('on'); });
const switchPartner = id => {
  homeChar = id; S.meta.partner = id; save('meta');
  setAvatar(); ensureThread(id); renderChat(); s3('partner', { id });
};

// チャット
const chatEl = $('chat');
const scrollDown = () => requestAnimationFrame(() => chatEl.scrollTo({ top: chatEl.scrollHeight, behavior: 'smooth' }));
const spaceCard = id => {
  const c = CHARS[id], lob = c.lobbies[roomState(id).outfit] || c.lobbies[0];
  const b = document.createElement('button');
  b.className = 'space';
  b.innerHTML = `<div class="thumb" style="background-image:url('${lob.poster}')"><span>${c.en}'S ROOM</span></div>
    <div class="row"><i class="ic" style="background:url(${avatarSrc(id)}) center/cover;box-shadow:0 0 0 2px #fff,0 0 0 3.5px ${c.accent}"></i><div class="tt"><b>${esc(c.room)}</b><small>タップで部屋へ</small></div><span class="go-arrow"></span></div>`;
  b.onclick = () => openRoom(id);
  return b;
};
const actsEl = acts => {
  const box = document.createElement('div'); box.className = 'acts';
  acts.forEach(a => {
    const d = document.createElement('div'); d.className = 'act';
    d.innerHTML = `<i><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></i><span class="k">${a.k}</span><span>${esc(a.label)}</span>${undoMap.has(a.id) ? '<button class="undo">取り消し</button>' : ''}`;
    d.querySelector('.undo')?.addEventListener('click', () => { undoMap.get(a.id)?.(); undoMap.delete(a.id); d.classList.add('undone'); d.querySelector('.undo').remove(); toast('取り消しました', false); refreshAll(); });
    box.appendChild(d);
  });
  return box;
};
const renderMsg = m => {
  if (m.type === 'space') return spaceCard(m.char);
  if (m.type === 'acts') return actsEl(m.acts);
  const d = document.createElement('div');
  d.className = 'msg ' + (m.role === 'me' ? 'me' : 'ai') + (m.morning ? ' morning' : '');
  d.textContent = m.text;
  return d;
};
const renderChat = () => {
  chatEl.innerHTML = '';
  thread(homeChar).forEach(m => chatEl.appendChild(renderMsg(m)));
  chatEl.scrollTop = chatEl.scrollHeight;
};
const addMsg = (id, m) => { pushMsg(id, m); if (id === homeChar && $('home').classList.contains('on')) { chatEl.appendChild(renderMsg(m)); scrollDown(); } };
const greet = id => pick(CHARS[id].lines.hello);
const ensureThread = id => {
  if (!thread(id).length) {
    pushMsg(id, { role: 'ai', text: greet(id), at: Date.now() });
    pushMsg(id, { type: 'space', char: id, at: Date.now() });
  }
};

// 朝のひとこと（その日最初に開いたとき、当番の子から）
const morningCheck = () => {
  const t = today(), h = new Date().getHours();
  if (S.meta.morning === t || h < 4) return;
  S.meta.morning = t; const duty = dutyFor(); S.meta.partner = duty; save('meta');
  homeChar = duty; setAvatar(); ensureThread(duty);
  const c = CHARS[duty];
  const ev = S.events.filter(e => e.date === t).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
  const due = S.todos.filter(x => !x.done && x.due && x.due <= t);
  const lines = [c.lines.morning];
  if (wxText()) lines.push(`今日の大阪は ${wxText()}。`);
  lines.push(ev.length ? `今日の予定：${ev.map(e => `${e.time ? e.time + ' ' : ''}${e.title}`).join('、')}` : '今日の予定はなし。');
  if (due.length) lines.push(`期限のやること：${due.map(x => x.text).join('、')}`);
  const p = daysToPayday(); lines.push(p === 0 ? '今日は給料日！' : `給料日まであと${p}日。`);
  pushMsg(duty, { role: 'ai', text: lines.join('\n'), morning: true, at: Date.now() });
};

// 3D（st3d.js）への知らせ。読み込めていないときは何もしない
const s3 = (t, d) => { try { window.S3D && S3D.ev(t, d); } catch (e) { console.warn(e); } };
const CRISIS = /死にたい|消えたい|自殺|死のう|リスカ|自傷/, CRISIS_REPLY = '……先生。話してくれて、ありがとう。それは、ひとりで抱えないでほしい。いま危ないと感じるなら、119番か、近くの人にすぐ連絡して。信頼できる人や相談窓口にも、どうか話してみて。私はちゃんと聞いてるから。';

// 送信
let busy = false;
$('composer').addEventListener('submit', async e => {
  e.preventDefault();
  const text = $('msg').value.trim(); if (!text || busy) return;
  $('msg').value = ''; const id = homeChar;
  addMsg(id, { role: 'me', text, at: Date.now() }); s3('me', { text });
  busy = true; setWorking(true);
  const typing = document.createElement('div'); typing.className = 'msg ai typing'; typing.innerHTML = '<i></i><i></i><i></i>';
  setTimeout(() => { if (busy) { chatEl.appendChild(typing); scrollDown(); } }, 250);
  let reply = '', acts = [], emo = '', local = false;
  try {
    if (gasOn()) {
      const hist = thread(id).filter(m => m.text && !m.type).slice(-13, -1).map(m => ({ role: m.role === 'me' ? 'user' : 'assistant', text: m.text }));
      const r = await callGas({ mode: 'chat', char: id, name: CHARS[id].name, persona: CHARS[id].persona, profile: USER_PROFILE, context: contextText(), history: hist, text });
      reply = r.reply || ''; emo = r.emo || ''; acts = (r.actions || []).map(applyAction).filter(Boolean);
    } else {
      await new Promise(r => setTimeout(r, 900 + Math.random() * 600));
      const la = localActions(text); local = true;
      if (CRISIS.test(text)) { reply = CRISIS_REPLY; emo = 'worry'; }
      else if (la) { acts = la.map(applyAction).filter(Boolean); reply = pick(CHARS[id].lines.saved); }
      else reply = pick(CHARS[id].lines.reply);
    }
  } catch (err) {
    const la = CRISIS.test(text) ? null : localActions(text); local = true;
    if (la) acts = la.map(applyAction).filter(Boolean);
    reply = CRISIS.test(text) ? CRISIS_REPLY : acts.length ? pick(CHARS[id].lines.saved) : pick(CHARS[id].lines.reply); if (CRISIS.test(text)) emo = 'worry';
    toast('Claudeにつながらなかったので簡易モードで返事しました', false);
  }
  typing.remove(); setWorking(false); busy = false;
  const buy = local && acts.find(a => a.k === 'MONEY'); if (buy && window.S3D && S3D.on) reply = S3D.moneyLine(id, buy.n);
  if (id === homeChar) s3('reply', { text: reply || '……', emo, acts, me: text });
  if (reply) addMsg(id, { role: 'ai', text: reply, at: Date.now() });
  if (acts.length) { addMsg(id, { type: 'acts', acts, at: Date.now() }); refreshAll(); }
});

// ===== 画面切替 =====
const show = id => {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id));
  if (id === 'home') { setAccent(homeChar); renderStatus(); renderChat(); s3('show', { id }); if (!(window.S3D && S3D.on && S3D.homeBgm())) Snd.playBgm(BGM.home, 1.2); }
  else s3('show', { id });
  if (id === 'diary') Snd.playBgm(BGM.home, 1.2);
  if (id !== 'room') { $('lobbyV').pause(); hideBubble(); Snd.stopVoice(); }
  if (id !== 'sched' && typeof S3 !== 'undefined' && S3) S3.stop();
  if (id !== 'radio' && typeof rdStop === 'function') rdStop();
};

// ===== 部屋 =====
const V = $('lobbyV'), sheet = $('sheet'), ui = $('roomUI');
let roomChar = 'mika', editPins = false, moneyMonth = today().slice(0, 7), moneyDay = null;
const setLobby = (i, fade) => {
  const lobs = CHARS[roomChar].lobbies, lob = lobs[i] || lobs[0];
  roomState(roomChar).outfit = lobs[i] ? i : 0; save('rooms');
  const go = () => { $('lobbySkel').classList.remove('gone'); V.poster = lob.poster; V.src = lob.src; V.load(); V.play().catch(() => {}); V.classList.remove('fading'); };
  if (fade && V.src) { V.classList.add('fading'); setTimeout(go, 350); } else go();
  [...$('outfit').children].forEach((b, k) => b.classList.toggle('on', k === roomState(roomChar).outfit));
  $('liveBtn').hidden = !lob.live; $('liveBtn').dataset.href = lob.live || '';
  const bg = BGM[roomChar]; if (bg) Snd.playBgm(bg[roomState(roomChar).outfit] || bg[0], 1.2);
};
V.addEventListener('loadeddata', () => $('lobbySkel').classList.add('gone'));
const openRoom = id => {
  roomChar = id; const c = CHARS[id], st = roomState(id);
  setAccent(id);
  $('roomEn').textContent = c.en; $('roomJa').textContent = c.room;
  $('outfit').innerHTML = c.lobbies.length > 1 ? c.lobbies.map((l, k) => `<button data-k="${k}">${l.label}</button>`).join('') : `<button class="on">${c.lobbies[0].label}</button>`;
  $('outfit').style.visibility = 'visible';
  if (c.lobbies.length > 1) [...$('outfit').children].forEach(b => b.onclick = e => { e.stopPropagation(); setLobby(+b.dataset.k, true); });
  setLobby(st.outfit, false);
  editPins = false; setSnap('peek'); ui.classList.remove('hidden');
  show('room');
  setTimeout(() => talk('greet'), 700);
};
$('backBtn').onclick = () => show('home');
// 触れるメモロビ（コードで動く版）へ
$('liveBtn').onclick = e => { e.stopPropagation(); Snd.stopVoice(); location.href = $('liveBtn').dataset.href; };

let bubT;
const speak = (text, hold) => {
  const b = $('bubble'), lob = CHARS[roomChar].lobbies[roomState(roomChar).outfit] || CHARS[roomChar].lobbies[0], z = lob.zone;
  b.innerHTML = `<span class="who">${CHARS[roomChar].en}</span><span class="tx"></span>`;
  const W = innerWidth, H = innerHeight, cx = (z[0] + z[2]) / 2 * W, top = z[1] * H;
  b.style.left = '0px'; b.style.top = '0px'; b.classList.add('on');
  const tx = b.querySelector('.tx'); tx.textContent = text;
  const bw = b.offsetWidth, bh = b.offsetHeight;
  b.style.left = Math.max(12, Math.min(W - bw - 12, cx - bw / 2)) + 'px';
  b.style.top = Math.max(H * 0.12, Math.min(H * 0.6, top - bh - 8)) + 'px';
  tx.textContent = ''; let i = 0;
  clearInterval(b._ti); b._ti = setInterval(() => { tx.textContent = text.slice(0, ++i); if (i >= text.length) clearInterval(b._ti); }, 38);
  clearTimeout(bubT); if (!hold) bubT = setTimeout(hideBubble, 3200 + text.length * 60);
};
const hideBubble = () => { const b = $('bubble'); b.classList.remove('on'); clearInterval(b._ti); clearTimeout(bubT); };
// ボイスつきで話す（ボイスがオフ・未準備なら文字だけ）。吹き出しは声に合わせて切り替わる
const talk = async kind => {
  const id = roomChar, list = VOICES[id] || [];
  let v = null;
  if (kind === 'greet') { const g = VOICE_GREET[id] || []; if (g.length) v = list[pick(g) - 1]; }
  else { const pool = list.filter(x => x.d <= 20); v = Math.random() < 0.06 ? pick(list) : pick(pool.length ? pool : list); }
  if (v && Snd.ready && Snd.cfg.voice) {
    const ok = await Snd.playVoice(v, (i, t) => { if (roomChar === id && $('room').classList.contains('on')) speak(t, true); }, () => { clearTimeout(bubT); bubT = setTimeout(hideBubble, 1600); });
    if (ok) return;
  }
  speak(kind === 'greet' ? greet(id) : pick(CHARS[id].lines.tap));
};
const react = kind => { // 出来事への反応
  const id = $('room').classList.contains('on') ? roomChar : homeChar;
  const line = pick(CHARS[id].lines[kind] || CHARS[id].lines.saved);
  if ($('room').classList.contains('on')) speak(line); else toast(`${CHARS[id].name}「${line}」`, false);
};

$('lobby').addEventListener('click', e => {
  if (ui.classList.contains('hidden')) { ui.classList.remove('hidden'); return; }
  if (sheet.dataset.snap !== 'peek') { setSnap('peek'); return; }
  const lob = CHARS[roomChar].lobbies[roomState(roomChar).outfit] || CHARS[roomChar].lobbies[0], z = lob.zone;
  const x = e.clientX / innerWidth, y = e.clientY / innerHeight;
  if (x >= z[0] && x <= z[2] && y >= z[1] && y <= z[3]) talk('tap');
  else { hideBubble(); ui.classList.add('hidden'); }
});

// ===== ボトムシート =====
const setSnap = s => { sheet.dataset.snap = s; renderBody(); };
const snapY = () => {
  const H = sheet.offsetHeight, peek = 74 + (parseFloat(getComputedStyle(sheet).paddingBottom) || 0);
  return { peek: H - peek, half: H - innerHeight * 0.5, full: 0 };
};
(() => {
  let startY = 0, startT = 0, base = 0, moved = false, active = false, lastY = 0, lastT = 0;
  const down = e => { active = true; moved = false; startY = lastY = e.clientY; startT = lastT = performance.now(); base = snapY()[sheet.dataset.snap]; sheet.classList.add('dragging'); e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = e => { if (!active) return; const dy = e.clientY - startY; if (Math.abs(dy) > 4) moved = true; sheet.style.transform = `translateY(${Math.max(-10, Math.min(snapY().peek + 20, base + dy))}px)`; lastY = e.clientY; lastT = performance.now(); };
  const up = e => {
    if (!active) return; active = false; sheet.classList.remove('dragging'); sheet.style.transform = '';
    if (!moved) { setSnap(sheet.dataset.snap === 'peek' ? 'half' : 'peek'); return; }
    const pts = snapY(), cur = base + (e.clientY - startY);
    const v = (e.clientY - lastY) / Math.max(1, performance.now() - lastT) || (e.clientY - startY) / Math.max(1, performance.now() - startT);
    let target;
    if (v > 0.5) target = sheet.dataset.snap === 'full' ? 'half' : 'peek';
    else if (v < -0.5) target = sheet.dataset.snap === 'peek' ? 'half' : 'full';
    else target = Object.entries(pts).sort((a, b) => Math.abs(a[1] - cur) - Math.abs(b[1] - cur))[0][0];
    setSnap(target);
  };
  [$('grab'), $('peek')].forEach(el => { el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); });
})();

const renderPeek = () => {
  const t = today(), open = S.todos.filter(x => !x.done).length;
  const nx = S.events.filter(e => e.date >= t).sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')))[0];
  const spent = monthItems(t.slice(0, 7)).filter(x => x.date === t).reduce((s, x) => s + x.amount, 0);
  const nxText = nx ? `${nx.date === t ? '' : fmtDate(nx.date) + ' '}${nx.time || ''} ${esc(nx.title)}`.trim() : '予定なし';
  $('peek').innerHTML = `<span class="k">TODO</span><span class="v">${open}</span><span class="sep"></span><span class="k">TODAY</span><span class="v">${yen(spent)}</span><span class="sep"></span><span class="k">NEXT</span><span>${nxText}</span>`;
};

// --- 各機能 ---
const monthItems = ym => S.money.filter(x => x.date.slice(0, 7) === ym);
const sleepByWake = () => { // 起床ごとの睡眠時間（分）
  const L = S.logs.slice().sort((a, b) => a.ts - b.ts); const out = {};
  L.forEach((l, i) => {
    if (l.kind !== 'wake') return;
    for (let j = i - 1; j >= 0; j--) { if (L[j].kind === 'sleep') { const m = (l.ts - L[j].ts) / 6e4; if (m > 60 && m < 16 * 60) out[ymd(new Date(l.ts))] = Math.round(m); break; } if (L[j].kind === 'wake') break; }
  });
  return out;
};
const dueLabel = d => { if (!d) return ''; const t = today(); if (d < t) return `<span class="due over">期限切れ ${fmtDate(d)}</span>`; if (d === t) return '<span class="due over">今日まで</span>'; if (d === ymd(addDays(new Date(), 1))) return '<span class="due">明日まで</span>'; return `<span class="due">${fmtDate(d)}まで</span>`; };
const repLabel = r => !r ? '' : r.weekly != null ? `毎週${WD[r.weekly]}` : r.days === 1 ? '毎日' : r.days === 7 ? '毎週' : `${r.days}日ごと`;

// ===== 給料の使い道（ユウカ） =====
S.plans = store.get('plans', {}); // キー：その期間の給料日（YYYY-MM-DD）
const cycleOf = (d = new Date()) => { // [給料日, 次の給料日)
  const t0 = parseYmd(ymd(d)); let st = paydayOf(t0.getFullYear(), t0.getMonth());
  if (st > t0) st = paydayOf(t0.getFullYear(), t0.getMonth() - 1);
  const en = paydayOf(st.getFullYear(), st.getMonth() + 1);
  return { start: ymd(st), end: ymd(en) };
};
const planOf = key => { const P = (S.plans[key] ||= { take: 0, pays: [], adj: null }); P.wants ||= []; return P; };
let planView = 'now', planEdit = null, planDay = null, lastScold = 0;
// 計算のしかた
// ・使えるお金（基準額）＝ 手取り − 支払い − 買う予定（絶対・買ったもの）。残高を合わせたら、その時点の残高から出し直す
// ・1日の基本額 ＝ 基準額 ÷ 基準日から次の給料日までの日数（期間中は固定）
// ・繰り越し ＝ 基準日から昨日までの「基本額 − その日使った額」の合計（使わなかった分は翌日に足される）
// ・今日使える ＝ 基本額 ＋ 繰り越し − 今日使った額
// ・買う予定の「絶対」は先に取っておき、買ったらそこから出す（毎日の分は減らない）。「できたら」を買ったら、その日の支出になる
const planCalc = key => {
  const cyc = cycleOf(), start = key || cyc.start;
  const endD = start === cyc.start ? cyc.end : ymd(paydayOf(parseYmd(start).getFullYear(), parseYmd(start).getMonth() + 1));
  const P = planOf(start), t = today(), isNow = start === cyc.start;
  const pays = P.pays.filter(x => x.date >= start && x.date < endD).sort((a, b) => a.date.localeCompare(b.date));
  const payTotal = pays.reduce((s, x) => s + x.amount, 0);
  const wants = P.wants.slice().sort((a, b) => (b.must - a.must) || (a.date || '9').localeCompare(b.date || '9'));
  const reserve = wants.filter(w => w.must).reduce((s, w) => s + w.amount, 0);
  const daily = S.money.filter(x => !x.wid && !x.fx && x.date >= start && x.date < endD);
  const adj = isNow && P.adj && P.adj.at >= parseYmd(start).getTime() ? P.adj : null;
  const anchor = adj ? ymd(new Date(adj.at)) : start;
  const spentOn = d => daily.filter(x => x.date === d && (!adj || d !== anchor || (x.at || 0) >= adj.at)).reduce((s, x) => s + x.amount, 0);
  const unpaidAfter = d => pays.filter(x => x.date > d).reduce((s, x) => s + x.amount, 0);
  // 残高合わせのあとに買った予定の分は残高から引かれていないので、取っておく額は「合わせた後に買ったもの＋まだのもの」
  const reserveAdj = adj ? wants.filter(w => w.must && !w.bought || (w.bought && (w.boughtAt || 0) >= adj.at)).reduce((s, w) => s + w.amount, 0) : reserve;
  const amount = adj ? adj.b - unpaidAfter(anchor) - reserveAdj : P.take - payTotal - reserve;
  const days = Math.max(1, Math.round((parseYmd(endD) - parseYmd(anchor)) / 864e5));
  const base = Math.floor(amount / days);
  let carry = 0, spentAll = 0;
  if (isNow) for (let d = anchor; d < t; d = ymd(addDays(parseYmd(d), 1))) { const s = spentOn(d); carry += base - s; spentAll += s; }
  const spentToday = isNow ? spentOn(t) : 0; spentAll += spentToday;
  const todayAllow = base + carry, todayLeft = todayAllow - spentToday;
  const free = amount - spentAll;
  const unpaid = isNow ? unpaidAfter(t) : payTotal;
  const mustLeft = wants.filter(w => w.must && !w.bought).reduce((s, w) => s + w.amount, 0);
  const daysLeft = isNow ? Math.max(1, Math.round((parseYmd(endD) - parseYmd(t)) / 864e5)) : days;
  return { start, end: endD, P, pays, payTotal, wants, reserve, mustLeft, free, bal: free + unpaid + mustLeft, daysLeft, base, carry, perDay: base, todayAllow, todayLeft, spentToday, isNow, set: P.take > 0 || !!adj };
};
const savePlans = () => store.set('plans', S.plans);
// 使いすぎたらユウカに怒られる（3時間に1回まで）。ボイス8番
const scoldCheck = () => {
  const c = planCalc(); if (!c.set || !c.isNow) return;
  if ((c.todayLeft >= 0 && c.free >= 0) || Date.now() - lastScold < 3 * 3600e3) return;
  lastScold = Date.now();
  const v = VOICES.yuuka[7], inYuuka = $('room').classList.contains('on') && roomChar === 'yuuka';
  const line = c.free < 0 ? '先生！ 今月の使える分、もうマイナスです！' : '先生！ 今日の分、もう使いすぎです！';
  if (Snd.ready && Snd.cfg.voice) Snd.playVoice(v, (i, t) => { if (inYuuka) speak(t, true); }, () => { if (inYuuka) { clearTimeout(bubT); bubT = setTimeout(hideBubble, 1600); } });
  toast(`ユウカ「${line}」`, false);
};

const W = {
  weather() { return `<div class="card wcard" data-w="weather"><div class="card-h"><div><span class="lbl">WEATHER</span><b>大阪の天気</b></div></div>${wxCard(false)}</div>`; },
  record(full) {
    const t = today(), L = S.logs.filter(l => ymd(new Date(l.ts)) === t).sort((a, b) => a.ts - b.ts);
    const sl = sleepByWake(), lastN = sl[t];
    const days = [...Array(7)].map((_, i) => ymd(addDays(new Date(), i - 6)));
    const mx = Math.max(480, ...days.map(d => sl[d] || 0));
    return `<div class="card" data-w="record"><div class="card-h"><div><span class="lbl">RECORD</span><b>今日の記録</b></div></div>
      ${L.length ? `<div class="tl">${L.map(l => `<div class="tli ${l.kind}"><span class="tm">${hm(new Date(l.ts))}</span><span class="t">${esc(l.text)}${l.meal ? `<span class="tag">${l.meal}</span>` : ''}</span>${full ? `<button class="x" data-act="delLog" data-id="${l.id}">×</button>` : ''}</div>`).join('')}</div>` : '<div class="empty">「起きた」「ラーメン食べた」と送ると、ここに並ぶよ</div>'}
      <div class="sleepbox"><div><span class="lbl">SLEEP</span><div class="big">${lastN ? `${Math.floor(lastN / 60)}<small>h</small>${pad(lastN % 60)}<small>m</small>` : '--'}</div></div>
        <div class="bars">${days.map(d => `<div><i style="height:${sl[d] ? Math.max(4, sl[d] / mx * 40) : 2}px;${sl[d] ? '' : 'opacity:.25'}"></i><span>${WD[parseYmd(d).getDay()]}</span></div>`).join('')}</div></div>
    </div>`;
  },
  todo(full) {
    const open = S.todos.filter(t => !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
    const done = S.todos.filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
    const list = full ? [...open, ...done.slice(0, 15)] : open.slice(0, 4), rest = full ? 0 : open.length - list.length;
    return `<div class="card" data-w="todo" style="--pat:url(${PATTERN[roomChar] || PATTERN.mika})"><div class="card-h"><div><span class="lbl">TODO</span><b>やること</b></div>${!full && S.todos.length ? '<button class="more" data-act="full">MORE ›</button>' : ''}</div>
      ${list.length ? list.map(t => `<div class="item${t.done ? ' done' : ''}" data-id="${t.id}">
        <button class="ck" data-act="toggle"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>
        <span class="t">${esc(t.text)}${t.repeat ? `<span class="rep">↻ ${repLabel(t.repeat)}</span>` : ''}</span>${t.done ? '' : dueLabel(t.due)}${full ? '<button class="x" data-act="delTodo">×</button>' : ''}</div>`).join('') : '<div class="empty">やることはないよ</div>'}
      ${rest > 0 ? `<div class="empty">ほか ${rest} 件</div>` : ''}
    </div>`;
  },
  events(full) {
    const t = today(), tmr = ymd(addDays(new Date(), 1));
    const up = S.events.filter(e => e.date >= t).sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));
    const list = full ? up : up.slice(0, 4);
    const groups = [['TODAY', list.filter(e => e.date === t)], ['TOMORROW', list.filter(e => e.date === tmr)], ['LATER', list.filter(e => e.date > tmr)]];
    const row = e => `<div class="item" data-id="${e.id}"><span class="tm">${e.time || '--:--'}</span><span class="t">${esc(e.title)}${e.date > tmr ? `<br><small class="en" style="color:var(--sub);font-size:11px">${fmtDate(e.date)}</small>` : ''}</span>${full ? '<button class="x" data-act="delEvent">×</button>' : ''}</div>`;
    return `<div class="card" data-w="events"><div class="card-h"><div><span class="lbl">EVENTS</span><b>予定</b></div>${!full && up.length ? '<button class="more" data-act="full">MORE ›</button>' : ''}</div>
      ${list.length ? groups.filter(g => g[1].length).map(g => `<div class="grp">${g[0]}</div>${g[1].map(row).join('')}`).join('') : '<div class="empty">予定はまだないよ</div>'}
    </div>`;
  },
  money(full) {
    const items = monthItems(moneyMonth), total = items.reduce((s, x) => s + x.amount, 0);
    const byCat = MONEY_CATS.map(c => [c, items.filter(x => x.cat === c)]).filter(([, a]) => a.length).map(([c, a]) => [c, a.length, a.reduce((s, x) => s + x.amount, 0)]).sort((a, b) => b[2] - a[2]);
    const mx = byCat[0]?.[2] || 1;
    const [y, m] = moneyMonth.split('-').map(Number);
    const first = new Date(y, m - 1, 1), nd = new Date(y, m, 0).getDate();
    const perDay = {}; items.forEach(x => perDay[x.date] = (perDay[x.date] || 0) + x.amount);
    const dmx = Math.max(1, ...Object.values(perDay));
    const cells = [...Array(first.getDay())].map(() => '<div class="c blank"></div>').join('') + [...Array(nd)].map((_, i) => {
      const ds = `${moneyMonth}-${pad(i + 1)}`, v = perDay[ds] || 0, a = v ? 0.12 + v / dmx * 0.6 : 0;
      return `<button class="c${ds === today() ? ' today' : ''}${ds === moneyDay ? ' sel' : ''}" data-act="mday" data-d="${ds}" style="${v ? `background:color-mix(in srgb,var(--ac) ${Math.round(a * 100)}%,transparent)` : ''}">${i + 1}${v ? `<small>${v >= 10000 ? Math.round(v / 1000) + 'k' : v}</small>` : ''}</button>`;
    }).join('');
    const dayList = moneyDay ? items.filter(x => x.date === moneyDay) : [];
    return `<div class="card" data-w="money"><div class="card-h"><div><span class="lbl">MONEY</span><b>家計簿</b></div>${!full ? '<button class="more" data-act="full">MORE ›</button>' : ''}</div>
      <div class="mtotal"><div class="big">${yen(total)}</div><div class="mnav">${full ? '<button data-act="mprev">‹</button>' : ''}<span>${y}.${pad(m)}</span>${full ? '<button data-act="mnext">›</button>' : ''}</div></div>
      ${(full ? byCat : byCat.slice(0, 3)).map(([c, n, v]) => `<div class="cat"><div class="r"><span>${c} <small style="color:var(--sub)">${n}件</small></span><span>${yen(v)}</span></div><div class="bar"><i style="width:${v / mx * 100}%"></i></div></div>`).join('') || '<div class="empty">「マック 800」のように送ると記録されるよ</div>'}
      ${full ? `<div class="heat">${[...WD].map(w => `<div class="h">${w}</div>`).join('')}${cells}</div>
        ${moneyDay ? `<div class="dayl"><div class="grp">${fmtDate(moneyDay)}</div>${dayList.length ? dayList.map(x => `<div class="item" data-id="${x.id}"><span class="t">${esc(x.text)} <small style="color:var(--sub)">${x.cat}</small></span><span class="tm" style="min-width:0">${yen(x.amount)}</span><button class="x" data-act="delMoney">×</button></div>`).join('') : '<div class="empty">この日の支出はなし</div>'}</div>` : ''}` : ''}
    </div>`;
  },
  plan(full) {
    const cyc = cycleOf(), key = planView === 'now' ? cyc.start : cyc.end, c = planCalc(key), t = today();
    const lastD = ymd(addDays(parseYmd(c.end), -1));
    const head = `<div class="seg2"><button class="${planView === 'now' ? 'on' : ''}" data-act="pv" data-v="now">今の期間</button><button class="${planView === 'next' ? 'on' : ''}" data-act="pv" data-v="next">次の給料日から</button></div>
      <div class="pdates en">${fmtDate(c.start)} 〜 ${fmtDate(lastD)}</div>`;
    const sgn = v => (v >= 0 ? '＋' : '−') + yen(Math.abs(v));
    const nums = !c.set ? '<div class="empty">手取りと支払いを入れると、使えるお金が出るよ</div>'
      : c.isNow ? `<div class="mtoday"><span class="lbl">TODAY</span><div class="big${c.todayLeft < 0 ? ' neg' : ''}">${yen(c.todayLeft)}</div><small>今日好きに使える</small>
          <div class="mrow"><span>基本 ${yen(c.base)}</span><span class="${c.carry < 0 ? 'neg' : 'pos'}">繰り越し ${sgn(c.carry)}</span>${c.spentToday ? `<span>今日使った ${yen(c.spentToday)}</span>` : ''}</div></div>
        <div class="psub"><div class="mfree"><b class="${c.free < 0 ? 'neg' : ''}">${yen(c.free)}</b><small>期間の残り</small></div><div class="mbal"><b>${yen(c.bal)}</b><small>口座残高（推定）</small></div><div><b>${c.daysLeft}日</b><small>次の給料日まで</small></div><div><b>${yen(c.mustLeft)}</b><small>取っておく額</small></div></div>`
      : `<div class="mtoday"><span class="lbl">PER DAY</span><div class="big${c.base < 0 ? ' neg' : ''}">${yen(c.base)}</div><small>1日に使える基本額</small></div>
        <div class="psub"><div class="mfree"><b class="${c.free < 0 ? 'neg' : ''}">${yen(c.free)}</b><small>自由に使える額</small></div><div><b>${yen(c.payTotal)}</b><small>支払いの合計</small></div></div>`;
    const form = planEdit === 'take' ? `<form class="addrow" data-f="take"><input name="v" inputmode="numeric" placeholder="手取り（円）" value="${c.P.take || ''}"><button class="btn">決定</button></form>`
      : planEdit === 'pay' ? `<form class="pform" data-f="pay"><input name="n" placeholder="支払いの名前（例：カード）"><div class="addrow"><input name="v" inputmode="numeric" placeholder="金額"><input name="d" type="date" value="${c.isNow && t >= c.start ? t : c.start}" min="${c.start}" max="${lastD}"><button class="btn">追加</button></div></form>`
      : planEdit === 'want' ? `<form class="pform" data-f="want"><input name="n" placeholder="買いたいもの（例：推しグッズ）"><div class="addrow"><input name="v" inputmode="numeric" placeholder="金額"><input name="d" type="date" min="${c.start}" max="${lastD}"><button class="btn">追加</button></div>
          <div class="must"><label><input type="radio" name="m" value="1" checked><span class="tg must1">絶対ほしい</span></label><label><input type="radio" name="m" value="0"><span class="tg must0">できたら</span></label></div></form>`
      : planEdit === 'adj' ? `<form class="addrow" data-f="adj"><input name="v" inputmode="numeric" placeholder="今の口座残高（円）"><button class="btn">合わせる</button></form>` : '';
    const btns = `<div class="pbtns"><button class="btn ghost" data-act="pe" data-v="take">手取り ${c.P.take ? yen(c.P.take) : '未入力'}</button><button class="btn ghost" data-act="pe" data-v="pay">＋ 支払い</button><button class="btn ghost" data-act="pe" data-v="want">＋ 買う予定</button>${c.isNow ? '<button class="btn ghost" data-act="pe" data-v="adj">残高を合わせる</button>' : ''}</div>`;
    const wantList = c.wants.length ? c.wants.map(w => {
      const can = c.isNow && !w.must && !w.bought ? (c.todayLeft >= w.amount ? '<em class="okc">今日の分で買える</em>' : c.free - c.mustLeft >= w.amount ? `<em>今日の分にあと${yen(w.amount - Math.max(0, c.todayLeft))}</em>` : '<em class="ngc">今はきびしい</em>') : '';
      return `<div class="item want${w.bought ? ' done' : ''}" data-id="${w.id}"><span class="tg must${w.must ? 1 : 0}">${w.must ? '絶対' : 'できたら'}</span><span class="t">${esc(w.name)}<small>${w.date ? fmtDate(w.date) : ''}${w.bought ? ' 買った' : ''}</small>${can}</span><span class="tm" style="min-width:0">${yen(w.amount)}</span>${!w.bought && c.isNow ? '<button class="buy" data-act="buyWant">買った</button>' : ''}${full ? '<button class="x" data-act="delWant">×</button>' : ''}</div>`;
    }).join('') : '<div class="empty">買う予定はまだないよ</div>';
    const payList = c.pays.length ? c.pays.map(x => `<div class="item${c.isNow && x.date <= t ? ' done' : ''}" data-id="${x.id}"><span class="tm">${fmtDate(x.date)}</span><span class="t">${esc(x.name)}</span><span class="tm" style="min-width:0">${yen(x.amount)}</span>${full ? '<button class="x" data-act="delPay">×</button>' : ''}</div>`).join('') : '<div class="empty">支払いはまだないよ</div>';
    let cal = '';
    if (full) {
      const s0 = parseYmd(c.start), days = Math.round((parseYmd(c.end) - s0) / 864e5);
      const payBy = {}; c.pays.forEach(x => (payBy[x.date] ||= []).push(x));
      const wantBy = {}; c.wants.forEach(w => w.date && (wantBy[w.date] ||= []).push(w));
      const k = v => v >= 10000 ? Math.round(v / 1000) + 'k' : (v / 1000).toFixed(1) + 'k';
      const spent = d => S.money.filter(x => !x.wid && x.date === d).reduce((s, x) => s + x.amount, 0);
      cal = `<div class="grp">CALENDAR</div><div class="heat pcal">${[...WD].map(w => `<div class="h">${w}</div>`).join('')}${[...Array(s0.getDay())].map(() => '<div class="c blank"></div>').join('')}${[...Array(days)].map((_, i) => {
        const ds = ymd(addDays(s0, i)), past = c.isNow && ds < t, pd = payBy[ds], ps = pd ? pd.reduce((s, x) => s + x.amount, 0) : 0, sp = past ? spent(ds) : 0;
        const sub = pd ? `<small class="r">-${k(ps)}</small>` : past ? `<small class="${sp > c.base ? 'r' : 'g'}">${sp > c.base ? '使いすぎ' : '◯'}</small>` : c.set ? `<small>${k(Math.max(0, c.base))}</small>` : '';
        return `<button class="c${past ? ' past' : ''}${ds === t ? ' today' : ''}${ds === planDay ? ' sel' : ''}${pd ? ' pay' : ''}${wantBy[ds] ? ' wnt' : ''}" data-act="pday" data-d="${ds}"><span>${i === 0 ? '★' : parseYmd(ds).getDate()}</span>${sub}</button>`;
      }).join('')}</div>`;
      if (planDay) {
        const pd = c.pays.filter(x => x.date === planDay), wd = c.wants.filter(w => w.date === planDay), sp = S.money.filter(x => x.date === planDay), ev = S.events.filter(e => e.date === planDay);
        cal += `<div class="dayl"><div class="grp">${fmtDate(planDay)}</div>${[...pd.map(x => `<div class="item"><span class="t">支払い：${esc(x.name)}</span><span class="tm" style="min-width:0">${yen(x.amount)}</span></div>`), ...wd.map(w => `<div class="item"><span class="tg must${w.must ? 1 : 0}">${w.must ? '絶対' : 'できたら'}</span><span class="t">${esc(w.name)}</span><span class="tm" style="min-width:0">${yen(w.amount)}</span></div>`), ...sp.map(x => `<div class="item"><span class="t">${esc(x.text)} <small style="color:var(--sub)">${x.cat}</small></span><span class="tm" style="min-width:0">${yen(x.amount)}</span></div>`), ...ev.map(e => `<div class="item"><span class="tm">${e.time || '--:--'}</span><span class="t">${esc(e.title)}</span></div>`)].join('') || '<div class="empty">この日はなにもないよ</div>'}</div>`;
      }
    }
    return `<div class="card mcard" data-w="plan"><div class="card-h"><div><span class="lbl">PAYDAY</span><b>給料の使い道</b></div>${!full ? '<button class="more" data-act="full">CALENDAR ›</button>' : ''}</div>
      ${head}${nums}${btns}${form}<div class="grp">WANTS</div>${wantList}<div class="grp">PAYMENTS</div>${payList}${cal}</div>`;
  },
  diary(full) {
    const last = S.diary.slice(-1)[0];
    const vis = last ? last.replies.filter(r => r.due <= Date.now()) : [];
    return `<div class="card dmini" data-w="diary"><div class="card-h"><div><span class="lbl">DIARY</span><b>日記</b></div><button class="more" data-act="openDiary">OPEN ›</button></div>
      ${last ? `<div class="meta">${fmtDate(last.date)} ・ 気分 ${moodLabel(last.mood)} ・ 返事 ${vis.length}</div><div class="body">${esc(last.text)}</div>` : '<div class="empty">今日のことを書くと、みんなから返事が届くよ</div>'}
      <button class="btn ghost" data-act="openDiary" style="width:100%;margin-top:10px">日記を書く</button>
    </div>`;
  },
};

const renderBody = () => {
  renderPeek();
  const body = $('sheetBody'), snap = sheet.dataset.snap;
  if (snap === 'peek') { body.innerHTML = ''; return; }
  const full = snap === 'full', st = roomState(roomChar);
  const okW = k => W[k] && (!WIDGETS[k].only || WIDGETS[k].only === roomChar);
  st.pins = st.pins.filter(okW);
  if (editPins) {
    const all = Object.keys(WIDGETS).filter(okW), order = [...st.pins, ...all.filter(k => !st.pins.includes(k))];
    body.innerHTML = `<div class="card pins"><div class="card-h"><div><span class="lbl">LAYOUT</span><b>この部屋に置く機能</b></div><button class="more" data-act="pinsDone">DONE</button></div>
      ${order.map(k => `<div class="item" data-k="${k}"><span class="t">${WIDGETS[k].ja}<small>${WIDGETS[k].en}</small></span>
        <button class="mv" data-act="up">▲</button><button class="mv" data-act="down">▼</button><button class="sw${st.pins.includes(k) ? ' on' : ''}" data-act="pin"></button></div>`).join('')}</div>`;
    return;
  }
  body.innerHTML = (st.pins.length ? st.pins.map(k => W[k](full)).join('') : '<div class="card"><div class="empty">機能が置かれていません</div></div>')
    + `<button class="btn ghost" data-act="pins" style="width:100%;margin-top:4px">並べ替え・表示する機能を選ぶ</button>`;
};
const refreshAll = () => { renderPeek(); if (sheet.dataset.snap !== 'peek') renderBody(); renderStatus(); };

$('sheetBody').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, item = b.closest('.item'), id = b.dataset.id || item?.dataset.id;
  const st = roomState(roomChar);
  if (act === 'full') setSnap('full');
  else if (act === 'pins') { editPins = true; renderBody(); }
  else if (act === 'pinsDone') { editPins = false; renderBody(); }
  else if (act === 'pin' || act === 'up' || act === 'down') {
    const k = item.dataset.k;
    if (act === 'pin') st.pins = st.pins.includes(k) ? st.pins.filter(x => x !== k) : [...st.pins, k];
    else { const i = st.pins.indexOf(k); if (i < 0) return; const j = act === 'up' ? i - 1 : i + 1; if (j < 0 || j >= st.pins.length) return; [st.pins[i], st.pins[j]] = [st.pins[j], st.pins[i]]; }
    save('rooms'); renderBody();
  }
  else if (act === 'toggle') {
    const t = S.todos.find(x => x.id === id); if (!t) return;
    if (t.done) { t.done = false; save('todos'); renderBody(); return; }
    completeTodo(t); item.classList.add('done', 'justdone');
    const r = b.getBoundingClientRect(); petals(r.left + r.width / 2, r.top + r.height / 2, 12);
    toast('おつかれさま！'); setTimeout(() => react('done'), 350); setTimeout(refreshAll, 900);
  }
  else if (act === 'delTodo') { S.todos = S.todos.filter(x => x.id !== id); save('todos'); refreshAll(); }
  else if (act === 'delEvent') { S.events = S.events.filter(x => x.id !== id); save('events'); refreshAll(); }
  else if (act === 'delLog') { S.logs = S.logs.filter(x => x.id !== id); save('logs'); refreshAll(); }
  else if (act === 'delMoney') { S.money = S.money.filter(x => x.id !== id); save('money'); refreshAll(); }
  else if (act === 'mday') { moneyDay = moneyDay === b.dataset.d ? null : b.dataset.d; renderBody(); }
  else if (act === 'mprev' || act === 'mnext') { const [y, m] = moneyMonth.split('-').map(Number); const d = new Date(y, m - 1 + (act === 'mnext' ? 1 : -1), 1); moneyMonth = ymd(d).slice(0, 7); moneyDay = null; renderBody(); }
  else if (act === 'openDiary') openDiary();
  else if (act === 'pv') { planView = b.dataset.v; planEdit = null; planDay = null; renderBody(); }
  else if (act === 'pe') { planEdit = planEdit === b.dataset.v ? null : b.dataset.v; renderBody(); setTimeout(() => $('sheetBody').querySelector('[data-w="plan"] form input')?.focus(), 50); }
  else if (act === 'pday') { planDay = planDay === b.dataset.d ? null : b.dataset.d; renderBody(); }
  else if (act === 'buyWant' || act === 'delWant') {
    const c = cycleOf(), key = planView === 'now' ? c.start : c.end, P = planOf(key), w = P.wants.find(x => x.id === id); if (!w) return;
    if (act === 'delWant') { P.wants = P.wants.filter(x => x !== w); S.money = S.money.filter(x => x.wid !== w.id); save('money'); }
    else {
      w.bought = true; w.boughtAt = Date.now();
      // 絶対のものは取っておいた分から出す（毎日の分は減らない）。できたらは今日の分から使う
      S.money.push({ id: uid(), date: today(), amount: w.amount, cat: guessCat(w.name), text: w.name, at: Date.now(), ...(w.must ? { wid: w.id } : {}) }); save('money');
      if (!w.must) w.bought = 'daily';
      toast(`${w.name}を買いました`);
      setTimeout(scoldCheck, 500);
    }
    savePlans(); refreshAll();
  }
  else if (act === 'delPay') { const c = cycleOf(), key = planView === 'now' ? c.start : c.end, P = planOf(key); P.pays = P.pays.filter(x => x.id !== id); savePlans(); refreshAll(); }
});

// 給料の使い道のフォーム
$('sheetBody').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target, kind = f.dataset.f;
  if (kind !== 'take' && kind !== 'pay' && kind !== 'adj' && kind !== 'want') return;
  const c = cycleOf(), key = planView === 'now' ? c.start : c.end, P = planOf(key);
  const num = v => Math.round(+String(v || '').replace(/[^\d]/g, ''));
  if (kind === 'take') { const v = num(f.v.value); if (!v) return; P.take = v; toast('手取りを決めました'); }
  if (kind === 'pay') { const v = num(f.v.value), n = f.n.value.trim(); if (!v || !n) return; P.pays.push({ id: uid(), name: n, amount: v, date: f.d.value || key }); toast('支払いを追加しました'); }
  if (kind === 'want') { const v = num(f.v.value), n = f.n.value.trim(); if (!v || !n) return; P.wants.push({ id: uid(), name: n, amount: v, date: f.d.value || '', must: f.m.value === '1', bought: false }); toast('買う予定に入れました'); }
  if (kind === 'adj') { if (!f.v.value.trim()) return; P.adj = { b: num(f.v.value), at: Date.now() }; toast('残高を合わせました'); if (roomChar === 'yuuka') speak(pick(CHARS.yuuka.lines.saved)); }
  savePlans(); planEdit = kind === 'pay' || kind === 'want' ? kind : null; refreshAll(); setTimeout(scoldCheck, 400);
});

// 部屋のひとこと記録
$('quick').addEventListener('submit', async e => {
  e.preventDefault();
  const inp = e.target.q, text = inp.value.trim(); if (!text) return;
  inp.value = '';
  let acts = [];
  const la = localActions(text);
  if (la) acts = la.map(applyAction).filter(Boolean);
  else if (gasOn()) {
    try {
      const r = await callGas({ mode: 'chat', char: roomChar, name: CHARS[roomChar].name, persona: CHARS[roomChar].persona, profile: USER_PROFILE, context: contextText(), history: [], text, quick: true });
      acts = (r.actions || []).map(applyAction).filter(Boolean);
      if (r.reply) speak(r.reply);
    } catch (err) {}
  }
  if (!acts.length) acts = [applyAction({ type: 'todo_add', text })].filter(Boolean);
  toast(acts.map(a => a.label).join(' / '));
  if (!gasOn() || la) speak(pick(CHARS[roomChar].lines.saved));
  const r = e.target.getBoundingClientRect(); petals(r.left + r.width / 2, r.top, 8);
  refreshAll();
});

// ===== 日記 =====
let diarySel = null, mood = 3;
const openDiary = () => { show('diary'); setAccent(homeChar); renderDiary(); markSeen(); };

// ===== 今日のスケジュール =====
const schedInit = () => {
  const mk = list => list.map(x => ({ id: uid(), ...x }));
  const v = store.get('sched', null) || { weekday: mk(SCHED_DEFAULT.weekday), holiday: mk(SCHED_DEFAULT.holiday), over: {}, kind: {}, done: {} };
  v.over ||= {}; v.kind ||= {}; v.done ||= {};
  return v;
};
S.sched = schedInit();
const saveSched = () => store.set('sched', S.sched);
const schedNow = (d = new Date()) => { // 深夜4時までは前の日の続きとして扱う
  let date = new Date(d), mins = d.getHours() * 60 + d.getMinutes();
  if (d.getHours() < 4) { date = addDays(d, -1); mins += 1440; }
  return { date: ymd(date), mins };
};
const dayKind = date => S.sched.kind[date] || ([0, 6].includes(parseYmd(date).getDay()) ? 'holiday' : 'weekday');
const listFor = date => (S.sched.over[date] || S.sched[dayKind(date)]).slice().sort((a, b) => a.m - b.m);
const catOf = name => (SCHED_CATS.find(([, re]) => re.test(name || '')) || ['free'])[0];
const fmtM = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const curBlock = (d = new Date()) => {
  const { date, mins } = schedNow(d), list = listFor(date);
  const cur = list.find(x => x.m <= mins && mins < x.m + x.min) || null;
  const next = list.find(x => x.m > mins) || null;
  return { date, mins, list, cur, next, cat: cur ? catOf(cur.name) : list.length && mins < list[0].m ? 'none' : 'free' };
};
const schedLine = (ch, cat) => pick((SCHED_LINES[ch] || SCHED_LINES.mika)[cat === 'none' ? 'free' : cat] || SCHED_LINES[ch].free);

let scTab = 'today', scEdit = null, S3 = null, scShown = null, scTimer = 0;
const scBubble = (text, hold) => {
  const b = $('scBubble'), ch = dutyFor();
  $('scWho').textContent = CHARS[ch].name; $('scWhoImg').src = `face_${ch}.png`; $('scSay').textContent = text;
  b.style.setProperty('--acc', CHARS[ch].accent); b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
  clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('on'), hold ? 9000 : 5200);
};
const renderSchedHead = () => {
  const c = curBlock(), d = new Date();
  $('scClock').textContent = hm(d);
  $('scNow').textContent = c.cur ? c.cur.name : SCHED_LABEL[c.cat];
  $('scNowSub').textContent = c.cur ? `${fmtM(c.cur.m % 1440)}〜${fmtM((c.cur.m + c.cur.min) % 1440)}${c.next ? ` ・ つぎ ${fmtM(c.next.m % 1440)} ${c.next.name}` : ''}` : c.next ? `つぎ ${fmtM(c.next.m % 1440)} ${c.next.name}` : 'きょうの予定はおしまい';
  const left = c.cur ? c.cur.m + c.cur.min - c.mins : c.next ? c.next.m - c.mins : 0, rate = c.cur ? (c.mins - c.cur.m) / c.cur.min : 0;
  $('scLeft').textContent = left > 99 ? Math.round(left / 60) + 'h' : left;
  $('scLeft').nextElementSibling.textContent = left > 99 ? 'くらい' : '分';
  $('scRing').style.strokeDashoffset = (1 - Math.min(1, Math.max(0, rate))) * 169.6;
  $('scNowBox').style.setProperty('--cc', `var(--c-${c.cat === 'none' ? 'free' : c.cat})`);
  $('sched').dataset.cat = c.cat;
};
const renderSchedList = () => {
  const c = curBlock(), date = c.date;
  [...$('scTabs').children].forEach(b => b.classList.toggle('on', b.dataset.t === scTab));
  const isToday = scTab === 'today';
  const list = isToday ? c.list : S.sched[scTab].slice().sort((a, b) => a.m - b.m);
  const kind = dayKind(date);
  $('scKind').innerHTML = isToday
    ? `<span>今日は<b>${kind === 'holiday' ? '休日' : '平日'}</b>の過ごし方${S.sched.over[date] ? '（今日だけ変更中）' : ''}</span><button class="mini" data-sa="flip">${kind === 'holiday' ? '平日にする' : '休日にする'}</button>${S.sched.over[date] ? '<button class="mini" data-sa="reset">いつもに戻す</button>' : ''}`
    : `<span>${scTab === 'weekday' ? '平日の夜（月〜金）' : '休日（土日）'}のいつもの過ごし方</span>`;
  const done = S.sched.done[date] || [];
  const row = x => {
    if (scEdit === x.id) return editRow(x);
    const now = isToday && c.cur && c.cur.id === x.id, past = isToday && x.m + x.min <= c.mins, ck = isToday && done.includes(x.id);
    return `<div class="sc-item${now ? ' now' : ''}${past ? ' past' : ''}${ck ? ' done' : ''}" data-id="${x.id}">
      <span class="tm en">${fmtM(x.m % 1440)}</span><i class="dot c-${catOf(x.name)}"></i>
      <button class="body" data-sa="edit"><b>${esc(x.name)}</b>${now ? '<em>いま</em>' : ''}<small class="en">${fmtM(x.m % 1440)}〜${fmtM((x.m + x.min) % 1440)} · ${x.min}分</small></button>
      ${isToday ? `<button class="ck" data-sa="check" aria-label="済み"></button>` : ''}</div>`;
  };
  const editRow = x => `<form class="sc-edit" data-id="${x ? x.id : ''}"><input name="t" type="time" value="${x ? fmtM(x.m % 1440) : '19:00'}" required><input name="n" placeholder="なにをする？" value="${x ? esc(x.name) : ''}" required><input name="d" inputmode="numeric" placeholder="分" value="${x ? x.min : 30}"><div class="sc-eb"><button class="btn">${x ? '保存' : '追加'}</button>${x ? '<button type="button" class="btn ghost" data-sa="del">削除</button>' : ''}<button type="button" class="btn ghost" data-sa="cancel">やめる</button></div></form>`;
  $('scList').innerHTML = list.map(row).join('') + (scEdit === 'new' ? editRow(null) : '<button class="sc-add" data-sa="new">＋ 予定を足す</button>');
};
// 編集は「今日」なら今日だけの予定、タブなら“いつもの”を書き換える
const scTarget = () => {
  if (scTab !== 'today') return S.sched[scTab];
  const { date } = schedNow();
  if (!S.sched.over[date]) S.sched.over[date] = S.sched[dayKind(date)].map(x => ({ ...x }));
  return S.sched.over[date];
};
$('scTabs').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; scTab = b.dataset.t; scEdit = null; renderSchedList(); };
$('scList').addEventListener('click', e => {
  const b = e.target.closest('[data-sa]'); if (!b) return;
  const a = b.dataset.sa, id = b.closest('[data-id]')?.dataset.id, { date } = schedNow();
  if (a === 'edit') { scEdit = id; }
  else if (a === 'new') scEdit = 'new';
  else if (a === 'cancel') scEdit = null;
  else if (a === 'check') { const d = (S.sched.done[date] ||= []); const i = d.indexOf(id); i < 0 ? d.push(id) : d.splice(i, 1); if (i < 0) { petals(); scBubble(pick(SCHED_DONE[dutyFor()] || SCHED_DONE.mika)); S3?.react(); } }
  else if (a === 'del') { const L = scTarget(), x = L.find(v => v.id === id) || L.find(v => v.name === (listFor(date).find(z => z.id === id) || {}).name); if (x) L.splice(L.indexOf(x), 1); scEdit = null; }
  saveSched(); renderSchedList(); renderSchedHead(); syncScene();
});
$('scKind').addEventListener('click', e => {
  const b = e.target.closest('[data-sa]'); if (!b) return; const { date } = schedNow();
  if (b.dataset.sa === 'flip') { S.sched.kind[date] = dayKind(date) === 'holiday' ? 'weekday' : 'holiday'; delete S.sched.over[date]; }
  if (b.dataset.sa === 'reset') delete S.sched.over[date];
  saveSched(); renderSchedList(); renderSchedHead(); syncScene();
});
$('scList').addEventListener('submit', e => {
  e.preventDefault(); const f = e.target;
  const [h, mi] = f.t.value.split(':').map(Number); let m = h * 60 + mi; if (h < 4) m += 1440;
  const name = f.n.value.trim(), min = Math.max(5, Math.min(720, Math.round(+f.d.value || 30))); if (!name) return;
  let L = scTarget(); const id = f.dataset.id;
  if (id) { let x = L.find(v => v.id === id); if (!x && scTab === 'today') { const orig = curBlock().list.find(z => z.id === id); x = orig && L.find(v => v.m === orig.m && v.name === orig.name); } if (x) Object.assign(x, { m, name, min }); }
  else L.push({ id: uid(), m, name, min });
  scEdit = null; saveSched(); renderSchedList(); renderSchedHead(); syncScene();
});
// 3D：いまの予定の場面を出す（変わったときだけ作り直す）
const syncScene = async (force) => {
  if (!S3 || !$('sched').classList.contains('on')) return;
  const c = curBlock(), duty = dutyFor(), outfit = (SCHED_OUTFIT[c.cat] || {})[duty];
  const key = `${c.cat}|${duty}|${outfit || ''}`;
  if (!force && key === scShown) return;
  scShown = key; $('scLoad').classList.add('on');
  const ok = await S3.show(c.cat === 'none' || c.cat === 'prep' ? 'free' : c.cat, duty, outfit);
  $('scLoad').classList.remove('on');
  if (ok) scBubble(schedLine(duty, c.cat));
  else $('scLoad').textContent = '3Dを読み込めませんでした';
};
const openSched = async () => {
  show('sched'); scTab = 'today'; scEdit = null;
  renderSchedHead(); renderSchedList();
  const duty = dutyFor(), bg = BGM[duty]; if (bg) Snd.playBgm(bg[0], 1.2);
  clearInterval(scTimer); scTimer = setInterval(() => { if (!$('sched').classList.contains('on')) return clearInterval(scTimer); renderSchedHead(); const before = scShown; syncScene(); if (scShown !== before) renderSchedList(); }, 20000);
  if (!S3) {
    $('scLoad').classList.add('on'); $('scLoad').textContent = 'LOADING';
    try { S3 = await import('./sched3d.js?v=0.8.0'); S3.mount($('schedCv')); S3.onTapChar(() => scBubble(schedLine(dutyFor(), curBlock().cat))); }
    catch (err) { console.error(err); $('scLoad').textContent = '3Dを読み込めませんでした'; return; }
  }
  S3.start(); scShown = null; syncScene(true);
  setTimeout(() => { const n = $('scList').querySelector('.now'), p = n && n.closest('.sc-panel'); if (n) p.scrollTo({ top: Math.max(0, n.offsetTop - 170), behavior: 'smooth' }); }, 300);
};

// ===== シャーレラジオ =====
S.radio = store.get('radio', []);            // [{date, host, guest, title, topics, lines}]
S.radioLetter = store.get('radioLetter', '');
let rdEp = null, rdIdx = 0, rdTimer = 0, rdPlaying = false;
const saveRadio = () => { store.set('radio', S.radio.slice(0, 14)); store.set('radioLetter', S.radioLetter); };
const fallbackEpisode = (host, guest) => {
  const H = CHARS[host].name, w = S.weather && S.weather.date === today() ? `今日の大阪は${WX(S.weather.code)[1]}、最高${Math.round(S.weather.max)}度、最低${Math.round(S.weather.min)}度だって。` : '今日の天気はまだ分からないみたい。';
  return { title: 'のんびり回', topics: [], lines: [
    { who: 'host', text: `シャーレラジオ、はじまりました。パーソナリティの${H}です。` },
    { who: 'host', text: w },
    { who: 'host', text: '今日はトレンドを読み込めなかったので、のんびりおしゃべりの回です。' },
    ...(guest ? [{ who: 'guest', text: `ゲストの${CHARS[guest].name}です。よろしくお願いします。` }] : []),
    { who: 'host', text: schedLine(host, 'free') },
    { who: 'host', text: 'それでは、また次の放送で。おやすみなさい、先生。' },
  ] };
};
const makeEpisode = async () => {
  const today_ = today(), host = dutyFor();
  const guest = Math.random() < 0.5 ? pick(CHAR_ORDER.filter(c => c !== host)) : null;
  let ep;
  if (gasOn()) {
    try {
      const r = await callGas({ mode: 'radio', context: contextText(), letter: S.radioLetter,
        host: { name: CHARS[host].name, persona: CHARS[host].persona }, guest: guest ? { name: CHARS[guest].name, persona: CHARS[guest].persona } : null });
      if (r.lines && r.lines.length) ep = { title: r.title, topics: r.topics || [], lines: r.lines };
    } catch (e) {}
  }
  if (!ep) ep = fallbackEpisode(host, guest);
  ep = { id: uid(), date: today_, host, guest, letter: S.radioLetter || '', ...ep };
  if (S.radioLetter && gasOn()) S.radioLetter = '';
  S.radio = [ep, ...S.radio.filter(x => x.date !== today_ || x.id === ep.id)];
  saveRadio(); return ep;
};
const rdShow = ep => {
  rdEp = ep; rdIdx = 0; rdStop();
  $('rdHost').src = avatarSrc(ep.host); $('rdGuest').style.display = ep.guest ? '' : 'none'; if (ep.guest) $('rdGuest').src = avatarSrc(ep.guest);
  $('rdTitle').textContent = ep.title; $('rdSub').textContent = `${fmtDate(ep.date)}　パーソナリティ ${CHARS[ep.host].name}${ep.guest ? `／ゲスト ${CHARS[ep.guest].name}` : ''}${ep.topics && ep.topics.length ? `\n話題：${ep.topics.join('・')}` : ''}`;
  $('rdLine').innerHTML = '<span class="hint">▶ を押すと放送が始まります</span>'; $('rdProg').style.width = '0%';
  renderRadioList();
};
const rdStop = () => { rdPlaying = false; clearTimeout(rdTimer); $('rdPlay') && ($('rdPlay').textContent = '▶ 聞く'); $('rdOn').classList.remove('on'); };
const jingle = (end) => { const c = Snd.ctx; if (!c) return; (end ? [784, 659, 523, 1046] : [523, 659, 784, 1046, 1318]).forEach((f, i) => { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.12; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35); o.connect(g); g.connect(Snd.out); o.start(t); o.stop(t + 0.4); }); };
const rdStep = () => {
  if (!rdPlaying || !rdEp) return;
  const L = rdEp.lines;
  if (rdIdx >= L.length) { rdStop(); jingle(true); $('rdLine').innerHTML = '<span class="hint">放送はここまで。また明日。</span>'; $('rdProg').style.width = '100%'; const bg = BGM[dutyFor()]; Snd.playBgm(bg ? bg[0] : BGM.home, 1.5); return; }
  const ln = L[rdIdx], who = ln.who === 'guest' && rdEp.guest ? rdEp.guest : rdEp.host;
  $('rdLine').innerHTML = `<img src="${avatarSrc(who)}" alt=""><div><b>${CHARS[who].name}</b><p>${esc(ln.text)}</p></div>`;
  $('rdProg').style.width = `${(rdIdx + 1) / L.length * 100}%`;
  // 最初と最後のあいさつだけ、本人のボイス
  if ((rdIdx === 0 || rdIdx === L.length - 1) && Snd.cfg.voice) { const g = (VOICE_GREET[who] || [])[0], v = g && (VOICES[who] || [])[g - 1]; if (v) Snd.playVoice(v, () => {}, () => {}); }
  rdIdx++;
  rdTimer = setTimeout(rdStep, Math.max(2600, [...ln.text].length * 150));
};
const rdPlay = () => {
  if (!rdEp) return; Snd.unlock();
  if (rdPlaying) { rdStop(); return; }
  rdPlaying = true; $('rdPlay').textContent = '❚❚ 止める'; $('rdOn').classList.add('on');
  const bg = BGM[rdEp.host]; Snd.playBgm(bg ? bg[bg.length - 1] : BGM.home, 1);
  if (rdIdx === 0) { jingle(); rdTimer = setTimeout(rdStep, 1100); } else rdStep();
};
const renderRadioList = () => {
  $('rdList').innerHTML = S.radio.map(ep => `<button class="rd-item${rdEp && rdEp.id === ep.id ? ' on' : ''}" data-ep="${ep.id}"><img src="${avatarSrc(ep.host)}" alt=""><span><b>${esc(ep.title)}</b><small>${fmtDate(ep.date)}　${CHARS[ep.host].name}${ep.guest ? '・' + CHARS[ep.guest].name : ''}</small></span></button>`).join('') || '<div class="empty">まだ放送はないよ</div>';
  $('rdPending').textContent = S.radioLetter ? `次の回で読まれるおたより：「${S.radioLetter}」` : '';
};
const openRadio = async () => {
  show('radio'); renderRadioList();
  let ep = S.radio.find(x => x.date === today());
  if (!ep) { $('rdTitle').textContent = '収録中…'; $('rdSub').textContent = '今日の放送を準備しています'; $('rdLine').innerHTML = ''; ep = await makeEpisode(); }
  rdShow(ep);
};
$('radioBack').onclick = () => { rdStop(); show('home'); };
$('rdPlay').onclick = rdPlay;
$('rdRe').onclick = () => { rdStop(); rdIdx = 0; rdPlay(); };
$('rdList').addEventListener('click', e => { const b = e.target.closest('[data-ep]'); if (!b) return; const ep = S.radio.find(x => x.id === b.dataset.ep); if (ep) rdShow(ep); });
$('rdLetter').addEventListener('submit', e => { e.preventDefault(); const t = e.target.t.value.trim(); if (!t) return; S.radioLetter = t; e.target.t.value = ''; saveRadio(); renderRadioList(); toast('おたよりを送りました。次の回で読まれます'); });


// ===== キッチン =====
// レシピは必ずレシピサイトから検索して取ってくる（GAS経由のClaudeのウェブ検索）。アプリが自分でレシピを作ることはしない
const STAPLES_DEFAULT = ['米', '卵', '醤油', '砂糖', '塩', 'こしょう', 'みりん', '料理酒', 'サラダ油', 'ごま油', 'マヨネーズ', 'ケチャップ', '味噌', 'めんつゆ', '鶏がらスープの素', 'にんにくチューブ', 'しょうがチューブ', 'バター'];
S.kit = store.get('kit', null) || { likes: '', dislikes: '', staples: STAPLES_DEFAULT.map(n => ({ id: uid(), name: n, lv: 2 })), left: [], days: {}, cooked: [] };
const saveKit = () => store.set('kit', S.kit);
const kDay = () => (S.kit.days[today()] ||= { meals: 1, hint: '', cands: [], chosen: [], bought: [], spent: 0, made: [] });
let ktBusy = false, ktErr = '';
const LV = ['ない', '少ない', 'ある'];
const inStock = name => S.kit.staples.some(x => x.lv === 2 && (name.includes(x.name) || x.name.includes(name.replace(/\s|（.*?）|\(.*?\)/g, ''))));
const shopList = () => {
  const d = kDay(), map = new Map();
  d.chosen.forEach(r => (r.ingredients || []).forEach(i => {
    const n = String(i.name || '').trim(); if (!n || inStock(n)) return;
    if (S.kit.left.some(l => n.includes(l.name) || l.name.includes(n))) return;
    const k = n.replace(/\s/g, ''); const cur = map.get(k);
    map.set(k, { name: n, qty: cur ? `${cur.qty}＋${i.qty || ''}` : (i.qty || ''), from: r.name });
  }));
  S.kit.staples.filter(x => x.lv < 2).forEach(x => { if (!map.has(x.name)) map.set(x.name, { name: x.name, qty: x.lv === 0 ? 'なくなった' : '少なくなってる', from: '常備品' }); });
  return [...map.values()];
};
const renderKitchen = () => {
  const d = kDay(), duty = 'mika', ch = CHARS[duty];
  // いまどこまで進んだか：決める → 買う → 作る
  const list0 = shopList(), allMade = d.chosen.length && d.chosen.every(r => d.made.includes(r.url));
  const stage = !d.chosen.length ? 0 : allMade ? 3 : list0.some(x => !d.bought.includes(x.name)) ? 1 : 2;
  $('ktHero').innerHTML = `<div class="kh-top"><img src="face_${duty}.png" alt=""><div><span class="lbl">KITCHEN ・ 当番 ${ch.name}</span><p>${esc((KIT_LINES[duty] || KIT_LINES.mika)[stage])}</p></div></div>
    <div class="kh-steps">${['決める', '買う', '作る'].map((t, i) => `<div class="${i < stage ? 'done' : i === stage ? 'cur' : ''}"><i>${i < stage ? '' : i + 1}</i><span>${t}</span></div>`).join('<b></b>')}</div>`;
  $('ktHero').style.setProperty('--acc', ch.accent);
  // 今日のごはん
  const cands = d.cands.map((r, i) => {
    const on = d.chosen.some(c => c.url === r.url);
    return `<div class="kt-rc${on ? ' on' : ''}"><div class="kt-rh"><b>${esc(r.name)}</b><small>${esc(r.site || '')}${r.time ? '・' + esc(r.time) : ''}</small></div>
      ${r.why ? `<p class="kt-why">${esc(r.why)}</p>` : ''}
      <p class="kt-ing">${(r.ingredients || []).map(x => `${esc(x.name)}${x.qty ? ' ' + esc(x.qty) : ''}`).join('、')}</p>
      <div class="kt-rb"><a class="btn ghost" href="${esc(r.url)}" target="_blank" rel="noopener">レシピを見る ↗</a><button class="btn${on ? '' : ' ghost'}" data-k="pick" data-i="${i}">${on ? '作る！' : 'これにする'}</button></div></div>`;
  }).join('');
  const made = d.chosen.map((r, i) => `<div class="kt-made${d.made.includes(r.url) ? ' done' : ''}"><span>${esc(r.name)}</span>${d.made.includes(r.url) ? '<em>作った</em>' : `<button class="btn" data-k="made" data-i="${i}">作った</button>`}</div>`).join('');
  $('ktToday').innerHTML = `<div class="card-h"><div><span class="lbl">TODAY</span><b>今日のごはん</b></div></div>
    <div class="seg2"><button class="${d.meals === 1 ? 'on' : ''}" data-k="meals" data-v="1">1食分</button><button class="${d.meals === 2 ? 'on' : ''}" data-k="meals" data-v="2">2食分</button></div>
    <form class="addrow" id="ktAsk"><input name="h" placeholder="今日の気分（例：あっさり、がっつり肉）" value="${esc(d.hint)}"><button class="btn"${ktBusy ? ' disabled' : ''}>${ktBusy ? 'さがし中…' : d.cands.length ? 'ほかの案' : '提案して'}</button></form>
    ${!gasOn() ? '<p class="kt-note">レシピはClaudeがレシピサイトから探してきます。メニューの設定でClaude連携をオンにしてください。</p>' : ''}
    ${ktErr ? `<p class="kt-note neg">${esc(ktErr)}</p>` : ''}
    ${cands || (ktBusy ? '<p class="kt-note">クックパッドやクラシルなどから探しています…</p>' : '')}
    ${made ? `<div class="grp">COOK</div>${made}` : ''}`;
  // 今日の買い物
  const list = shopList(), bought = d.bought;
  const nb = list.filter(x => bought.includes(x.name)).length;
  $('ktShop').innerHTML = `<div class="card-h"><div><span class="lbl">SHOPPING</span><b>今日の買い物</b></div>${list.length ? `<span class="kt-count en">${nb}<i>/</i>${list.length}</span>` : ''}</div>
    ${list.length ? `<div class="kt-prog"><i style="width:${nb / list.length * 100}%"></i></div>` : ''}
    ${list.length ? list.map(x => `<label class="kt-shop${bought.includes(x.name) ? ' ck' : ''}"><input type="checkbox" data-k="buy" data-n="${esc(x.name)}"${bought.includes(x.name) ? ' checked' : ''}><span><b>${esc(x.name)}</b><small>${esc(x.qty)}${x.from ? '　' + esc(x.from) : ''}</small></span></label>`).join('') : '<div class="empty">買うものはないよ。料理を決めると、足りない材料が出るよ</div>'}
    <form class="addrow" id="ktSpent" style="margin-top:8px"><input name="v" inputmode="numeric" placeholder="スーパーの合計（円）"><button class="btn">記録</button></form>
    ${d.spent ? `<p class="kt-note">今日の買い物 ${yen(d.spent)} を記録したよ</p>` : ''}`;
  // 家にあるもの
  $('ktHome').innerHTML = `<div class="card-h"><div><span class="lbl">AT HOME</span><b>家にあるもの</b></div></div>
    <p class="kt-note">タップで「ある → 少ない → ない」と切り替わります。少ない・ないものは、買い物リストに自動で入ります。</p>
    <div class="kt-chips">${S.kit.staples.map(x => `<button class="kt-chip lv${x.lv}" data-k="lv" data-id="${x.id}"><span class="lvd">${[0, 1, 2].map(n => `<i class="${n < [0, 1, 3][x.lv] ? 'on' : ''}"></i>`).join('')}</span>${esc(x.name)}</button>`).join('')}</div>
    <form class="addrow" id="ktAddSt"><input name="n" placeholder="調味料・常備品を足す"><button class="btn">追加</button></form>
    <div class="grp">LEFTOVERS</div>
    <div class="kt-chips">${S.kit.left.map(x => `<button class="kt-chip left" data-k="delLeft" data-id="${x.id}">${esc(x.name)}<small>×</small></button>`).join('') || '<span class="kt-note">余っている食材はなし</span>'}</div>
    <form class="addrow" id="ktAddLeft"><input name="n" placeholder="余った食材（例：キャベツ半分）"><button class="btn">追加</button></form>`;
  // 好き嫌い
  $('ktPref').innerHTML = `<div class="card-h"><div><span class="lbl">TASTE</span><b>好きなもの・苦手なもの</b></div></div>
    <form id="ktPrefF"><label class="field"><span>好きなもの</span><input name="l" value="${esc(S.kit.likes)}" placeholder="例：鶏肉、チーズ、辛いもの"></label>
    <label class="field"><span>苦手なもの（使わない）</span><input name="d" value="${esc(S.kit.dislikes)}" placeholder="例：パクチー、セロリ"></label>
    <button class="btn" style="width:100%">保存</button></form>`;
  if (window.Food) Food.refresh();
};
const askRecipe = async () => {
  const d = kDay(); if (ktBusy) return;
  if (!gasOn()) { ktErr = 'Claude連携がオフなので、レシピを探せません'; renderKitchen(); return; }
  ktBusy = true; ktErr = ''; renderKitchen();
  try {
    const recent = S.kit.cooked.slice(-10).map(x => x.name).join('、');
    const r = await callGas({ mode: 'recipe', meals: d.meals, hint: d.hint, likes: S.kit.likes, dislikes: S.kit.dislikes,
      staples: S.kit.staples.filter(x => x.lv > 0).map(x => x.name).join('、'), leftovers: S.kit.left.map(x => x.name).join('、'), avoid: recent });
    const rs = (r.recipes || []).filter(x => x.url);
    if (!rs.length) ktErr = 'レシピサイトで見つかりませんでした。気分を変えてもう一度試してください';
    else d.cands = rs;
  } catch (e) { ktErr = 'レシピを探せませんでした：' + (e.message || e); }
  ktBusy = false; saveKit(); renderKitchen();
};
$('kitchen').addEventListener('click', e => {
  const b = e.target.closest('[data-k]'); if (!b || b.tagName === 'INPUT') return;
  const d = kDay(), k = b.dataset.k;
  if (k === 'meals') { d.meals = +b.dataset.v; d.chosen = d.chosen.slice(0, d.meals); }
  if (k === 'pick') {
    const r = d.cands[+b.dataset.i], i = d.chosen.findIndex(c => c.url === r.url);
    if (i >= 0) d.chosen.splice(i, 1); else { d.chosen.push(r); if (d.chosen.length > d.meals) d.chosen.shift(); toast(`${r.name}に決めました`); }
  }
  if (k === 'made') kitMade(+b.dataset.i, b);
  if (k === 'lv') { const x = S.kit.staples.find(v => v.id === b.dataset.id); if (x) x.lv = (x.lv + 2) % 3; }
  if (k === 'delLeft') S.kit.left = S.kit.left.filter(v => v.id !== b.dataset.id);
  saveKit(); renderKitchen();
});
$('kitchen').addEventListener('change', e => {
  const c = e.target.closest('[data-k="buy"]'); if (!c) return;
  const d = kDay(), n = c.dataset.n, i = d.bought.indexOf(n);
  if (c.checked && i < 0) { d.bought.push(n); const st = S.kit.staples.find(x => x.name === n); if (st) st.lv = 2; }
  if (!c.checked && i >= 0) d.bought.splice(i, 1);
  saveKit(); renderKitchen();
});
$('kitchen').addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, d = kDay();
  if (f.id === 'ktAsk') { d.hint = f.h.value.trim(); saveKit(); askRecipe(); return; }
  if (f.id === 'ktAddSt') { const n = f.n.value.trim(); if (n) S.kit.staples.push({ id: uid(), name: n, lv: 2 }); }
  if (f.id === 'ktAddLeft') { const n = f.n.value.trim(); if (n) S.kit.left.push({ id: uid(), name: n }); }
  if (f.id === 'ktPrefF') { S.kit.likes = f.l.value.trim(); S.kit.dislikes = f.d.value.trim(); toast('好き嫌いを保存しました'); }
  if (f.id === 'ktSpent') { const v = Math.round(+String(f.v.value).replace(/[^\d]/g, '')); if (!v) return; d.spent += v; applyAction({ type: 'money_add', text: 'スーパー', amount: v, cat: '食費' }); }
  saveKit(); renderKitchen();
});
// 「作った」：キッチンの記録・FOOD の作った記録・CuLink への投稿
const kitMade = (i, el) => {
  const d = kDay(), r = d.chosen[i]; if (!r || d.made.includes(r.url)) return;
  d.made.push(r.url); S.kit.cooked.push({ date: today(), name: r.name, url: r.url }); S.kit.cooked = S.kit.cooked.slice(-60);
  if (window.Food) Food.logCooked(r);
  postDiary(`今日は「${r.name}」を作った！`, 4, el || $('kitchen'));
  petals(); toast('CuLinkに投稿しました。みんなから反応が来るよ');
  saveKit(); renderKitchen();
};
const openKitchen = () => { if (window.Food) Food.open(); else { show('kitchen'); renderKitchen(); } };
$('kitBack').onclick = () => show('home');
// お昼（11:30〜14:00）に1回、当番の子が今日の買い物を教えてくれる
const lunchCheck = () => {
  const n = new Date(), m = n.getHours() * 60 + n.getMinutes();
  if (m < 690 || m > 840 || S.meta.lunchTold === today()) return;
  S.meta.lunchTold = today(); save('meta');
  const duty = dutyFor(), nm = CHARS[duty].name, d = kDay(), list = shopList();
  if (!d.chosen.length) toast(`${nm}「先生、今日のごはんは何にしますか？ キッチンで決めましょう」`, false);
  else if (list.length) toast(`${nm}「今日の買い物は、${list.slice(0, 5).map(x => x.name).join('、')}${list.length > 5 ? ' ほか' : ''}です」`, false);
  else toast(`${nm}「今日は買い足すものはなさそうです」`, false);
};

$('schedBack').onclick = () => show('home');
$('status').addEventListener('click', e => { if (e.target.closest('[data-sched]')) openSched(); if (e.target.closest('[data-wx]')) openWx(); if (e.target.closest('[data-money]')) Money.open(); });
$('wxClose').onclick = closeWx;
// 寝る時間を過ぎても開いていたら、当番の子に言われる（1晩に1回）
const bedtimeCheck = () => {
  const c = curBlock(); if (c.cat !== 'sleep' || S.meta.bedNag === c.date) return;
  S.meta.bedNag = c.date; save('meta');
  toast(`${CHARS[dutyFor()].name}「${schedLine(dutyFor(), 'sleep')}」`, false);
};
$('diaryBtn').onclick = openDiary;
$('diaryBack').onclick = () => show('home');
$('moods').innerHTML = MOODS.map(m => `<button type="button" class="mood${m.k === 3 ? ' on' : ''}" data-k="${m.k}">${m.em} ${m.label}</button>`).join('');
$('moods').addEventListener('click', e => { const b = e.target.closest('.mood'); if (!b) return; mood = +b.dataset.k; [...$('moods').children].forEach(x => x.classList.toggle('on', x === b)); });

// CuLink のタイムライン
let flTab = 'tl';
S.feed = store.get('feed', []);
const ago = ms => { const d = Math.max(0, Date.now() - ms) / 1000; return d < 60 ? `${Math.floor(d)}秒前` : d < 3600 ? `${Math.floor(d / 60)}分前` : d < 86400 ? `${Math.floor(d / 3600)}時間前` : `${Math.floor(d / 86400)}日前`; };
const ICO_RT = '<svg viewBox="0 0 24 24"><path d="M4 10V8a3 3 0 0 1 3-3h11l-3-3M20 14v2a3 3 0 0 1-3 3H6l3 3"/></svg>';
const ICO_LK = '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-9.2-8.6C1.3 8.4 3 5 6.4 5c2 0 3.6 1.2 4.6 2.7C12 6.2 13.6 5 15.6 5 19 5 20.7 8.4 19.2 11.4 17 15.6 12 20 12 20z"/></svg>';
const renderCal = () => {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth();
  const has = new Set(S.diary.map(d => d.date)), first = new Date(y, m, 1), nd = new Date(y, m + 1, 0).getDate();
  $('dcal').classList.toggle('on', flTab === 'me');
  $('dcal').innerHTML = `<div class="card-h"><div><span class="lbl">${y}.${pad(m + 1)}</span><b>ふりかえり</b></div>${diarySel ? '<button class="more" data-act="all">ALL</button>' : ''}</div>
    <div class="cal">${[...WD].map(w => `<div class="c" style="font-size:9px;color:var(--sub)">${w}</div>`).join('')}${[...Array(first.getDay())].map(() => '<div></div>').join('')}${[...Array(nd)].map((_, i) => { const ds = ymd(new Date(y, m, i + 1)); return `<button class="c${has.has(ds) ? ' has' : ''}${ds === diarySel ? ' sel' : ''}${ds === today() ? ' today' : ''}" data-d="${ds}">${i + 1}</button>`; }).join('')}</div>`;
};
const diaryCard = d => {
  const nowMs = Date.now(), vis = d.replies.filter(r => r.due <= nowMs), pend = d.replies.length - vis.length;
  const lk = (d.likes || []).filter(l => l.due <= nowMs);
  return `<article class="flc" data-did="${d.id}"><span class="av me">Y</span><div class="main">
    <div class="hd"><b>よーへい先生</b><span class="ago">${ago(d.ts)}</span></div><div class="hn">@yohei_sensei</div>
    <div class="tx">${esc(d.text)}</div><span class="md">気分：${moodLabel(d.mood)}</span>
    <div class="ft"><button>${ICO_RT}<span>${vis.length}</span></button><button class="lk${lk.length ? ' on' : ''}">${ICO_LK}<span>${lk.length}</span></button></div>
    ${lk.length ? `<div class="likes">${lk.map(l => `<img src="${avatarSrc(l.char)}" alt="">`).join('')}<span>${lk.map(l => CHARS[l.char].name).join('・')}がいいねしました</span></div>` : ''}
    ${vis.length || pend ? `<div class="reps">${vis.map(r => `<div class="rep2${r.fresh ? ' new' : ''}"><img src="${avatarSrc(r.char)}" alt=""><div class="rb"><b>${CHARS[r.char].name}</b><small>@${HANDLES[r.char]}・${ago(r.due)}</small><p>${esc(r.text)}</p></div></div>`).join('')}
      ${pend ? `<div class="waiting"><i></i><i></i><i></i>${pend}人が返事を書いています</div>` : ''}</div>` : ''}
  </div></article>`;
};
const postCard = p => {
  const c = p.char && CHARS[p.char];
  const g = !c && p.guest && GUESTS[p.guest];
  const av = c ? `<img class="av" src="${avatarSrc(p.char)}" alt="">` : g ? `<span class="av gst" style="background:${g.col}">${g.name[0]}</span>` : '<span class="av npc"><i></i></span>';
  return `<article class="flc" data-pid="${p.id}">${av}<div class="main">
    <div class="hd"><b>${esc(c ? c.name : p.name)}</b><span class="ago">${ago(p.due)}</span></div><div class="hn">@${esc(c ? HANDLES[p.char] : p.handle)}</div>
    ${p.to ? `<div class="re">${esc(p.to)}さんへの返信</div>` : ''}<div class="tx">${esc(p.text)}</div>${p.img ? `<div class="pic" style="background-image:url('${p.img}')"></div>` : ''}${p.selfie ? `<div class="pic sf${SELFIE.mem[p.id] ? '' : ' wait'}" data-sf="${p.id}" style="${SELFIE.mem[p.id] ? `background-image:url('${SELFIE.mem[p.id]}')` : ''}"><span class="sftag">${SELFIE_TAG[p.selfie] || ''}</span></div>` : ''}
    <div class="ft"><button>${ICO_RT}<span>${p.rt}</span></button><button class="lk${p.liked ? ' on' : ''}" data-act="like">${ICO_LK}<span>${p.likes + (p.liked ? 1 : 0)}</span></button></div>
  </div></article>`;
};
// ===== 自撮り（3Dで撮った写真を投稿に付ける） =====
const SELFIE_TAG = { meal: '#ごはん', bath: '#お風呂', sleep: '#おやすみ', game: '#ゲーム中', study: '#集中', clean: '#おそうじ', out: '#おでかけ', free: '#ひとやすみ' };
const selfieCat = ts => { const c = curBlock(new Date(ts)).cat; return c === 'none' || c === 'prep' || c === 'bath' ? 'free' : c; };
const SELFIE = { mem: {}, busy: false, db: null };
const idb = () => SELFIE.db ||= new Promise((res, rej) => { try { const r = indexedDB.open('cuse-selfie2', 1)   /* 0.15：白く写っていた写真を撮り直す */; r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } });
const idbGet = async k => { try { const db = await idb(); return await new Promise(r => { const q = db.transaction('s').objectStore('s').get(k); q.onsuccess = () => r(q.result || null); q.onerror = () => r(null); }); } catch (e) { return null; } };
const idbSet = async (k, v) => { try { const db = await idb(); db.transaction('s', 'readwrite').objectStore('s').put(v, k); } catch (e) {} };
const fillSelfies = async () => {
  if (SELFIE.busy) return; SELFIE.busy = true;
  try {
    const els = [...document.querySelectorAll('#feed [data-sf].wait')];
    for (const el of els.slice(0, 6)) {
      const id = el.dataset.sf, p = S.feed.find(x => x.id === id); if (!p) continue;
      let url = await idbGet(id);
      if (!url) {
        if ($('sched').classList.contains('on')) break;
        if (!S3) { try { S3 = await import('./sched3d.js?v=0.8.0'); S3.mount($('schedCv')); S3.onTapChar(() => scBubble(schedLine(dutyFor(), curBlock().cat))); } catch (e) { break; } }
        url = await S3.snapshot(p.selfie === 'bath' ? 'free' : p.selfie, p.char, p.selfie === 'bath' ? undefined : (SCHED_OUTFIT[p.selfie] || {})[p.char], (parseInt(id.slice(-4), 36) % 1000) / 1000);
        if (!url) break;
        scShown = null; idbSet(id, url);
      }
      SELFIE.mem[id] = url;
      const cur = document.querySelector(`#feed [data-sf="${id}"]`);
      if (cur) { cur.style.backgroundImage = `url('${url}')`; cur.classList.remove('wait'); }
    }
  } finally { SELFIE.busy = false; }
};
const renderDiary = () => {
  renderCal();
  const now = Date.now();
  let items;
  if (flTab === 'me') items = S.diary.filter(d => !diarySel || d.date === diarySel).map(d => ({ t: d.ts, h: diaryCard(d) }));
  else items = [...S.diary.map(d => ({ t: d.ts, h: diaryCard(d) })), ...S.feed.filter(p => p.due <= now).map(p => ({ t: p.due, h: postCard(p) }))];
  items.sort((a, b) => b.t - a.t);
  $('feed').innerHTML = items.slice(0, 80).map(x => x.h).join('') || '<div class="empty" style="padding:20px 6px">まだ投稿はないよ。今日のことを書いてみよう</div>';
  S.diary.forEach(d => d.replies.forEach(r => { if (r.fresh && r.due <= now) r.fresh = false; }));
  fillSelfies();
};
$('flTabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; flTab = b.dataset.t; diarySel = null; [...$('flTabs').children].forEach(x => x.classList.toggle('on', x === b)); renderDiary(); });
$('feed').addEventListener('click', e => {
  const b = e.target.closest('[data-act="like"]'); if (!b) return;
  const p = S.feed.find(x => x.id === b.closest('[data-pid]').dataset.pid); if (!p) return;
  p.liked = !p.liked; store.set('feed', S.feed);
  b.classList.toggle('on', p.liked); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
  b.querySelector('span').textContent = p.likes + (p.liked ? 1 : 0);
  if (p.liked) { const r = b.getBoundingClientRect(); petals(r.left + 10, r.top + 8, 8, '#ff5d7a'); }
});
$('dcal').addEventListener('click', e => {
  const b = e.target.closest('[data-d],[data-act]'); if (!b) return;
  if (b.dataset.act === 'all') diarySel = null; else diarySel = diarySel === b.dataset.d ? null : b.dataset.d;
  renderDiary();
});
// 1日3回（朝・昼・夜）、6人・ゲストの生徒・住人の投稿を作る（GASがあればClaude、なければ定型文）
const FEED_SLOTS = [[7, '朝'], [12, '昼'], [19, '夜']];
const pickWeighted = (ids, n) => { // 投稿頻度にあわせて n 人選ぶ
  const pool = ids.slice(), out = [];
  while (out.length < n && pool.length) {
    const sum = pool.reduce((s, id) => s + (POST_FREQ[id] || .5), 0); let r = Math.random() * sum;
    const i = pool.findIndex(id => (r -= (POST_FREQ[id] || .5)) <= 0); out.push(pool.splice(i < 0 ? 0 : i, 1)[0]);
  }
  return out;
};
const shuffle = a => a.slice().sort(() => Math.random() - 0.5);
let feedBusy = false;
const genFeed = async () => {
  if (feedBusy) return; feedBusy = true;
  try {
    S.meta.feedDone ||= {};
    const now = Date.now(), t = today(), y = ymd(addDays(new Date(), -1));
    // 前日の夜の分（深夜に開いたとき用）＋今日の朝・昼・夜
    for (const [d, h, label] of [[y, 19, '夜'], ...FEED_SLOTS.map(([h, l]) => [t, h, l])]) {
      const at = parseYmd(d).getTime() + h * 3600e3, key = `${d}_${h}`;
      if (S.meta.feedDone[key] || now < at) continue;
      S.meta.feedDone[key] = 1; save('meta');
      await genBatch(label, at);
    }
    Object.keys(S.meta.feedDone).forEach(k => { if (k.slice(0, 10) < ymd(addDays(new Date(), -3))) delete S.meta.feedDone[k]; }); save('meta');
  } finally { feedBusy = false; }
};
const genBatch = async (label, base) => {
  const chars = pickWeighted(CHAR_ORDER, 3 + (Math.random() < .5 ? 1 : 0));
  const guests = shuffle(Object.keys(GUESTS)).slice(0, 2 + (Math.random() < .5 ? 1 : 0));
  let posts = null;
  if (gasOn()) {
    try {
      const r = await callGas({ mode: 'feed', when: label, context: contextText(),
        chars: chars.map(id => ({ id, name: CHARS[id].name, persona: CHARS[id].persona, handle: HANDLES[id] })),
        guests: guests.map(id => ({ id, name: GUESTS[id].name, hint: GUESTS[id].hint, handle: GUESTS[id].handle })), npc: 3 });
      posts = (r.posts || []).filter(p => p.text);
    } catch (err) {}
  }
  if (!posts || !posts.length) {
    const used = new Set(S.feed.map(p => p.text));
    const fresh = list => { const f = list.filter(x => !used.has(x)); return pick(f.length ? f : list); };
    posts = [...chars.map(id => ({ char: id, text: fresh(CHAR_POSTS[id]) })), ...guests.map(id => ({ guest: id, text: fresh(GUESTS[id].posts) })),
      ...shuffle(NPC_POSTS).filter(x => !used.has(x[2])).slice(0, 3).map(([name, handle, text]) => ({ name, handle, text }))];
    // ときどき投稿どうしで返信しあう
    if (Math.random() < .6) {
      const tgt = posts.find(p => p.char), from = tgt && pick([...CHAR_ORDER.filter(x => x !== tgt.char), ...guests]);
      if (from) posts.push({ ...(CHARS[from] ? { char: from } : { guest: from }), to: CHARS[tgt.char].name, text: pick(['それ、わかります。', 'ふふ、またですか？', '今度いっしょに行きましょう。', '先生にも見せてあげたいですね。', 'ちゃんと休んでくださいね。']) });
    }
  }
  const nowTs = Date.now(), span = 4.5 * 3600e3;
  const order = shuffle(posts.filter(p => !p.to)).concat(posts.filter(p => p.to));
  order.forEach((p, i) => {
    let due = base + Math.random() * span;
    if (p.to) due = Math.max(...S.feed.slice(-order.length).map(x => x.due), base) + (5 + Math.random() * 40) * 60e3;
    if (due < nowTs - 3 * 3600e3 && base + span < nowTs) due = nowTs - Math.random() * 3 * 3600e3; // あとから開いても古くなりすぎないように
    const c = p.char && CHARS[p.char], g = !c && p.guest && GUESTS[p.guest];
    S.feed.push({ id: uid(), char: c ? p.char : null, guest: g ? p.guest : null, to: p.to || null,
      name: c ? '' : g ? g.name : (p.name || '名無しの生徒'), handle: c ? '' : g ? g.handle : (p.handle || 'kivotos_' + Math.floor(Math.random() * 9000 + 1000)), text: p.text,
      img: null, due,
      selfie: c && !p.to && Math.random() < 0.38 ? selfieCat(due) : null,
      rt: Math.floor(Math.random() * (c ? 400 : g ? 200 : 40)), likes: Math.floor(Math.random() * (c ? 900 : g ? 500 : 90)), liked: false });
  });
  S.feed = S.feed.filter(p => nowTs - p.due < 14 * 864e5).slice(-300); store.set('feed', S.feed);
  if ($('diary').classList.contains('on')) renderDiary();
};
const cannedReply = (id, md) => {
  const c = CHARS[id].lines;
  return md >= 4 ? pick(c.done) : md <= 2 ? pick([...c.reply, ...c.tap].filter(x => !/[？?]$/.test(x)).slice(0, 3)) + ' ' + (id === 'hina' ? '……無理はしないで' : id === 'yuuka' ? 'ちゃんと休むのよ' : id === 'hoshino' ? 'おじさんと一緒に休も〜' : id === 'mari' ? '先生のために祈っていますね' : id === 'miyako' ? '休息を優先してください' : '先生、よしよし☆') : pick(c.reply);
};
$('dpost').addEventListener('submit', e => {
  e.preventDefault();
  const text = e.target.t.value.trim(); if (!text) return;
  e.target.t.value = '';
  postDiary(text, mood, e.submitter);
});
// 日記を投稿して、2〜3人から返事をもらう（キッチンの「作った」からも使う）
const postDiary = async (text, md, btn) => {
  const mood = md || 3;
  const duty = dutyFor(), others = CHAR_ORDER.filter(x => x !== duty).sort(() => Math.random() - 0.5);
  const responders = [duty, ...others.slice(0, Math.random() < 0.5 ? 1 : 2)];
  const likers = [...new Set([...responders, ...others.slice(2, 2 + Math.floor(Math.random() * 3))])];
  const ts = Date.now();
  const entry = { id: uid(), ts, date: today(), text, mood, replies: [], likes: [] };
  let t0 = ts;
  entry.likes = likers.map(c => ({ char: c, due: ts + 15e3 + Math.random() * 120e3 }));
  S.diary.push(entry); save('diary');
  $('dhint').textContent = 'みんなに届けたよ';
  setTimeout(() => $('dhint').textContent = '2〜3人から返事が届くよ', 2500);
  const b = btn?.getBoundingClientRect?.(); if (b) petals(b.left + b.width / 2, b.top, 12);
  let texts = null;
  if (gasOn()) {
    try {
      const r = await callGas({ mode: 'diary', text, mood: moodLabel(mood), profile: USER_PROFILE, context: contextText(), chars: responders.map(id => ({ id, name: CHARS[id].name, persona: CHARS[id].persona })) });
      texts = r.replies;
    } catch (err) {}
  }
  entry.replies = responders.map((id, i) => {
    t0 += (i === 0 ? 60e3 : 90e3) + Math.random() * 240e3; // 1〜数分ずつ時間差
    const tx = texts?.find(x => x.char === id)?.text || cannedReply(id, mood);
    return { char: id, text: tx, due: t0, fresh: true };
  });
  save('diary'); if ($('diary').classList.contains('on')) renderDiary();
};

// 返事が届いたかの確認
const seenKey = () => S.meta.diarySeen || 0;
const markSeen = () => { S.meta.diarySeen = Date.now(); save('meta'); $('diaryBadge').classList.remove('on'); };
const checkReplies = () => {
  const now = Date.now(), seen = seenKey(); let newest = null;
  S.diary.forEach(d => d.replies.forEach(r => { if (r.due <= now && r.due > seen && (!newest || r.due > newest.due)) newest = r; }));
  if (!newest) return;
  if ($('diary').classList.contains('on')) { renderDiary(); markSeen(); return; }
  if (!$('diaryBadge').classList.contains('on')) {
    $('diaryBadge').classList.add('on');
    toast(`${CHARS[newest.char].name}が日記に返事したよ`, false);
  }
};
setInterval(checkReplies, 10000);

// ===== メニュー =====
const drawer = on => { if (on) renderTiles(); $('drawer').classList.toggle('on', on); $('scrim').classList.toggle('on', on); };
$('menuBtn').onclick = () => { $('gasUrl').value = S.settings.gasUrl || ''; $('gasToken').value = S.settings.token || ''; $('gasState').textContent = gasOn() ? 'Claude連携：オン' : 'Claude連携：オフ（簡易モード）'; drawer(true); };
$('scrim').onclick = () => { drawer(false); closeWx(); };
$('roomlist').innerHTML = CHAR_ORDER.map(id => `<button data-room="${id}"><img src="${avatarSrc(id)}" alt=""><span>${CHARS[id].name}</span></button>`).join('');
// ===== メニューのタイル（アイコンは自分の画像に差し替えできる） =====
const TILES = [
  { act: 'money', ja: 'MONEY', en: 'お金・家計簿', wide: 1, g: ['#ffe29a', '#ffb3c8'], svg: '<rect x="3" y="6" width="18" height="13" rx="3.5"/><path d="M3 10.5h18"/><circle cx="16" cy="14.8" r="1.6"/><path d="M6.5 15h4"/>' },
  { act: 'service', ja: 'SERVICE', en: 'サービス・サブスク', wide: 1, g: ['#ffb3d1', '#c9b8ff'], svg: '<rect x="3.5" y="5" width="17" height="14" rx="3"/><path d="M3.5 9.5h17M7.5 14h4"/><circle cx="16.5" cy="14.5" r="2"/>' },
  { act: 'security', ja: 'SECURITY', en: 'パスワード・アカウント', wide: 1, g: ['#c9b8ff', '#8fc3ff'], svg: '<path d="M12 3l7.5 2.6v5.6c0 4.9-3.3 8.1-7.5 9.8-4.2-1.7-7.5-4.9-7.5-9.8V5.6z"/><rect x="9" y="10.5" width="6" height="5" rx="1.2"/><path d="M10.3 10.5V9a1.7 1.7 0 0 1 3.4 0v1.5"/>' },
  { act: 'kitchen', ja: 'FOOD', en: 'ごはん・お店・好きなもの', wide: 1, g: ['#ffb8d2', '#ffe29a'], svg: '<path d="M5 11h14v4.5a4.5 4.5 0 0 1-4.5 4.5h-5A4.5 4.5 0 0 1 5 15.5z"/><path d="M3 11h18M9.5 8c0-1.6 1.2-1.6 1.2-3.2M13.5 8c0-1.6 1.2-1.6 1.2-3.2"/>' },
  { act: 'game', ja: 'GAME', en: 'スロット・リズム', wide: 1, g: ['#9ec8ff', '#b79bff'], svg: '<rect x="3.5" y="8" width="17" height="9" rx="4.5"/><path d="M8 11v3M6.5 12.5h3M15.5 12h.01M17.5 13.5h.01"/>' },
  { act: 'diary', ja: 'CuLink', en: 'SNS・日記', g: ['#9cc0ff', '#6f8ff0'], svg: '<path d="M5.5 5h13A2.5 2.5 0 0 1 21 7.5v7a2.5 2.5 0 0 1-2.5 2.5H12l-4.5 3v-3h-2A2.5 2.5 0 0 1 3 14.5v-7A2.5 2.5 0 0 1 5.5 5z"/><path d="M12 13.6l-2.4-2.3a1.45 1.45 0 0 1 2.4-1.6 1.45 1.45 0 0 1 2.4 1.6z"/>' },
  { act: 'radio', ja: 'RADIO', en: 'シャーレラジオ', g: ['#ffb877', '#ff8fbf'], svg: '<rect x="3" y="8.5" width="18" height="11.5" rx="3"/><path d="M7 8.5l9.5-4.5M6.8 12.6h4M6.8 15.8h4"/><circle cx="15.6" cy="14.2" r="2.5"/>' },
];
S.icons = store.get('icons', {});
const tileIcon = t => S.icons[t.act] ? `<i class="pi img" style="background-image:url(${S.icons[t.act]})"></i>`
  : `<i class="pi" style="--g1:${t.g[0]};--g2:${t.g[1]}"><svg viewBox="0 0 24 24">${t.svg}</svg></i>`;
const tileSub = act => {
  if (act === 'sched') { const c = curBlock(); const L = c.cur ? c.cur.m + c.cur.min - c.mins : 0; return c.cur ? `いま ${esc(c.cur.name)} ・ あと${L >= 90 ? Math.round(L / 60) + '時間' : L + '分'}` : c.next ? `つぎ ${fmtM(c.next.m % 1440)} ${esc(c.next.name)}` : 'きょうの予定はおしまい'; }
  if (act === 'money') return window.Money ? esc(Money.tileText()) : '';
  if (act === 'security') return window.Security ? esc(Security.tileText()) : '';
  if (act === 'service') return window.Service ? esc(Service.tileText()) : '';
  if (act === 'kitchen') return window.Food ? esc(Food.tileText()) : '今日のごはんは未定';
  if (act === 'game') return window.Game ? esc(Game.tileText()) : '';
  return '';
};
const renderTiles = () => {
  $('playTiles').innerHTML = TILES.map(t => `<button class="ptile${t.wide ? ' wide' : ''}" data-act="${t.act}">${tileIcon(t)}<span class="pt-tx"><b class="en">${t.ja}</b><small>${t.en}</small>${t.wide ? `<em>${tileSub(t.act)}</em>` : ''}</span>${t.wide ? '<i class="chev"></i>' : ''}</button>`).join('');
  $('icSet').innerHTML = TILES.map(t => `<button data-ic="${t.act}">${tileIcon(t)}<small>${t.ja}</small>${S.icons[t.act] ? '<u data-icr="' + t.act + '">戻す</u>' : ''}</button>`).join('');
};
let icTarget = null;
$('icSet').addEventListener('click', e => {
  const r = e.target.closest('[data-icr]'); if (r) { e.stopPropagation(); delete S.icons[r.dataset.icr]; store.set('icons', S.icons); renderTiles(); return; }
  const b = e.target.closest('[data-ic]'); if (!b) return; icTarget = b.dataset.ic; $('icFile').value = ''; $('icFile').click();
});
$('icFile').onchange = () => {
  const f = $('icFile').files[0]; if (!f || !icTarget) return;
  const img = new Image(); img.onload = () => {
    const c = document.createElement('canvas'), n = 160; c.width = c.height = n; const g = c.getContext('2d');
    const s = Math.min(img.width, img.height); g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, n, n);   // 真ん中を正方形に切り抜く
    S.icons[icTarget] = c.toDataURL('image/png'); store.set('icons', S.icons); URL.revokeObjectURL(img.src); renderTiles(); toast('アイコンを変えました');
  };
  img.src = URL.createObjectURL(f);
};
renderTiles();

const openTile = act => { if (act === 'kitchen') openKitchen(); if (act === 'money') Money.open(); if (act === 'service') Service.open(); };
$('drawer').addEventListener('click', async e => {
  const rb = e.target.closest('[data-room]'); if (rb) { drawer(false); openRoom(rb.dataset.room); return; }
  const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
  if (act === 'diary') { drawer(false); openDiary(); }
  if (act === 'sched') { drawer(false); openSched(); }
  if (act === 'rhythm') { drawer(false); location.href = 'rhythm.html'; }
  if (act === 'slot') { drawer(false); location.href = 'slot.html'; }
  if (act === 'radio') { drawer(false); openRadio(); }
  if (act === 'kitchen') { drawer(false); openKitchen(); }
  if (act === 'game') { drawer(false); Game.open(); }
  if (act === 'money') { drawer(false); Money.open(); }
  if (act === 'security') { drawer(false); Security.open(); }
  if (act === 'service') { drawer(false); Service.open(); }
  if (act === 'saveGas') { S.settings.gasUrl = $('gasUrl').value.trim(); S.settings.token = $('gasToken').value.trim(); save('settings'); $('gasState').textContent = gasOn() ? '保存しました（Claude連携：オン）' : '保存しました（簡易モード）'; }
  if (act === 'testGas') {
    S.settings.gasUrl = $('gasUrl').value.trim(); S.settings.token = $('gasToken').value.trim(); save('settings');
    $('gasState').textContent = '接続中…';
    try { const r = await callGas({ mode: 'ping' }); $('gasState').textContent = `つながりました。今月の利用額 約${Math.round(r.usedYen || 0)}円 / 上限${r.capYen}円`; }
    catch (err) { $('gasState').textContent = 'つながりませんでした：' + (err.message || '') + '（URL・合言葉・デプロイ設定を確認）'; }
  }
  if (act === 'clearAll') { if (confirm('すべてのデータを消しますか？（パスワードの金庫は残ります）')) { store.clear(); location.reload(); } }
});
$('ver').textContent = 'VERSION ' + CUSE_VERSION;

// ===== パスワード入力ダイアログ（バックアップなどで使う） =====
// validate(pw) が例外を投げたら、閉じずにその文を表示する
const pwAsk = ({ lbl = 'SECURITY', ttl, msg = '', twice = false, label = 'パスワード', min = 10, validate }) => new Promise(res => {
  const d = $('pwDlg'), i1 = $('pwIn1'), i2 = $('pwIn2'), er = $('pwErr'), ok = $('pwOk'), no = $('pwNo');
  $('pwLbl').textContent = lbl; $('pwTtl').textContent = ttl; $('pwMsg').textContent = msg; $('pwL1').textContent = label;
  $('pwF2').hidden = !twice; i1.value = i2.value = ''; er.textContent = ''; ok.disabled = false;
  d.classList.add('on'); $('scrim').classList.add('on', 'top'); setTimeout(() => i1.focus(), 250);
  const done = v => { d.classList.remove('on'); $('scrim').classList.remove('top'); if (!$('drawer').classList.contains('on')) $('scrim').classList.remove('on'); i1.value = i2.value = ''; ok.onclick = no.onclick = i1.onkeydown = i2.onkeydown = null; res(v); };
  ok.onclick = async () => {
    const v = i1.value; er.textContent = '';
    if (v.length < min) { er.textContent = `${min}文字以上にしてください`; return; }
    if (twice && v !== i2.value) { er.textContent = '2回の入力が一致しません'; return; }
    if (validate) { ok.disabled = true; ok.textContent = '確認中…'; try { await validate(v); } catch (e) { er.textContent = e.message || 'うまくいきませんでした'; ok.disabled = false; ok.textContent = 'OK'; return; } ok.textContent = 'OK'; }
    done(v);
  };
  no.onclick = () => done(null);
  i1.onkeydown = i2.onkeydown = e => { if (e.key === 'Enter') ok.onclick(); };
});

// ===== アプリの更新（Service Worker：オフラインで動かし、更新は自分で押したときだけ） =====
const UPD = { reg: null, ver: null, noticed: '' };
const swVer = w => new Promise(res => { const ch = new MessageChannel(); const t = setTimeout(() => res(null), 1500); ch.port1.onmessage = e => { clearTimeout(t); res(e.data.version); }; w.postMessage({ type: 'ver' }, [ch.port2]); });
const renderUpd = async () => {
  const tx = $('updTx'), b = $('updBtn');
  if (!UPD.reg) { tx.textContent = 'この環境ではオフライン機能を使えません'; b.hidden = true; return; }
  const w = UPD.reg.waiting;
  if (w) {
    UPD.ver = UPD.ver || await swVer(w) || '新しい版';
    tx.textContent = `新しい版 ${UPD.ver} があります（今は ${CUSE_VERSION}）`; b.textContent = '更新する'; b.classList.remove('ghost'); $('updRow').classList.add('has');
    $('menuBtn').classList.add('dot');
    if (UPD.noticed !== UPD.ver) { UPD.noticed = UPD.ver; toast(`新しい版 ${UPD.ver} があります。メニューから更新できます`); }
  } else if (UPD.reg.installing && navigator.serviceWorker.controller) {
    tx.textContent = '新しい版を取り込んでいます…（1〜2分かかることがあります）'; b.textContent = '確認'; b.classList.add('ghost');
  } else if (UPD.failed) {
    tx.textContent = '新しい版を取り込めませんでした。通信か、GitHubに入れたファイルの不足が考えられます'; b.textContent = 'もう一度'; b.classList.add('ghost');
  } else {
    tx.textContent = `最新です（${CUSE_VERSION}・オフラインでも動きます）`; b.textContent = '確認'; b.classList.add('ghost'); $('updRow').classList.remove('has');
    $('menuBtn').classList.remove('dot');
  }
};
const checkUpd = async () => { if (!UPD.reg) return; try { await UPD.reg.update(); } catch (e) {} setTimeout(renderUpd, 400); };
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    UPD.reg = reg; renderUpd();
    reg.addEventListener('updatefound', () => { const w = reg.installing; UPD.failed = false; renderUpd(); w && w.addEventListener('statechange', () => { if (w.state === 'installed') { UPD.ver = null; renderUpd(); } if (w.state === 'redundant' && !UPD.reg.waiting && !UPD.applying) { UPD.failed = true; renderUpd(); } }); });
  }).catch(() => renderUpd());
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (UPD.applying && !reloading) { reloading = true; location.reload(); } });
  let lastChk = 0;
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastChk > 30 * 60e3) { lastChk = Date.now(); checkUpd(); } });
} else renderUpd();

// ===== 暗号化バックアップ =====
const renderBk = () => {
  const t = store.get('lastBackup', 0), tx = $('bkTx');
  if (!t) { tx.textContent = 'まだ一度も取っていません'; tx.classList.add('warn'); return; }
  const days = Math.floor((Date.now() - t) / 864e5), d = new Date(t);
  tx.textContent = `最後 ${d.getMonth() + 1}/${d.getDate()}（${days ? days + '日前' : '今日'}）`; tx.classList.toggle('warn', days >= 30);
};
renderBk();
const bkOut = async () => {
  let file = null;
  const pw = await pwAsk({ lbl: 'BACKUP', ttl: 'バックアップを書き出す', msg: '全部のデータをこのパスワードで暗号化して1つのファイルにします。戻すときにこのパスワードが要ります。', twice: true,
    validate: async v => { file = await Backup.export(v); } });
  if (!pw || !file) return;
  try { const how = await Backup.save(file); toast(how === 'share' ? 'バックアップを保存しました' : 'バックアップをダウンロードしました'); }
  catch (e) { toast(e.message, false); }
  renderBk();
};
const bkIn = async file => {
  let data = null;
  const pw = await pwAsk({ lbl: 'RESTORE', ttl: 'バックアップから戻す', msg: `${file.name} を開きます。書き出したときのパスワードを入れてください。`, min: 1,
    validate: async v => { data = await Backup.peek(file, v); } });
  if (!pw || !data) return;
  const d = new Date(data.at);
  if (!confirm(`${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())} のバックアップ（版 ${data.ver || '不明'}）で、今のデータを全部置き換えます。よろしいですか？`)) return;
  await Backup.restore(data); location.reload();
};
$('bkFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) bkIn(f); };
$('drawer').addEventListener('click', e => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'upd') { if (UPD.reg?.waiting) { UPD.applying = true; UPD.reg.waiting.postMessage({ type: 'skip' }); $('updTx').textContent = '切り替えています…'; } else { $('updTx').textContent = '確認しています…'; checkUpd(); } }
  if (act === 'bkOut') bkOut();
  if (act === 'bkIn') $('bkFile').click();
});

// ===== サウンド設定 =====
const syncSw = () => { $('swBgm').classList.toggle('on', Snd.cfg.bgm); $('swVoice').classList.toggle('on', Snd.cfg.voice); };
$('swBgm').onclick = () => { Snd.set('bgm', !Snd.cfg.bgm); syncSw(); };
$('swVoice').onclick = () => { Snd.set('voice', !Snd.cfg.voice); syncSw(); };
syncSw();
setInterval(() => { if ($('diary').classList.contains('on')) renderDiary(); }, 30000);

// ===== スプラッシュ（横長の画像3枚を斜めの帯に重ねる） =====
(() => {
  const duty = dutyFor(), id = SPLASH_SETS.includes(duty) ? duty : pick(SPLASH_SETS), c = CHARS[id];
  document.documentElement.style.setProperty('--ac', c.accent); document.documentElement.style.setProperty('--ac2', c.accent2);
  $('spDuty').textContent = `TODAY — ${CHARS[duty].en}`;
  const set = Math.random() < 0.5 ? 0 : 3; // 2種類からランダム
  $('spCards').innerHTML = [1, 2, 3].map(i => { const f = `splash_${id}_${set + i}.webp`; return `<div class="band"><img src="${f}" style="object-position:${SPLASH_POS[f] || 'center 35%'}" alt=""></div>`; }).join('');
  Snd.playBgm(BGM.home); // タップ後に流れる
  const go = () => {
    Snd.unlock();
    $('splash').classList.add('go'); setTimeout(() => { $('splash').style.display = 'none'; }, 800);
    setAccent(homeChar); s3('start');
  };
  // ゲームから戻ってきたときは、スプラッシュを出さずに GAME を開く
  if (location.hash === '#game') {
    history.replaceState(null, '', location.pathname);
    $('splash').style.display = 'none'; setAccent(homeChar);
    document.addEventListener('pointerdown', () => Snd.unlock(), { once: true, capture: true });
    document.addEventListener('DOMContentLoaded', () => window.Game && Game.open());
    return;
  }
  // 触れるメモロビから戻ったら、その生徒の部屋へ
  const rm = location.hash.match(/^#room-(\w+)$/);
  if (rm && CHARS[rm[1]]) {
    history.replaceState(null, '', location.pathname); $('splash').style.display = 'none';
    document.addEventListener('pointerdown', () => Snd.unlock(), { once: true, capture: true });
    document.addEventListener('DOMContentLoaded', () => openRoom(rm[1]));
    return;
  }
  $('splash').addEventListener('click', go, { once: true });
})();

// ===== 起動 =====
ensureThread(homeChar);
setAvatar(); renderStatus(); renderChat(); checkReplies();
// 天気を少しだけ待ってから朝のひとこと（つながらなくても2.5秒で進む）
Promise.race([loadWeather(), new Promise(r => setTimeout(r, 2500))]).then(() => {
  const before = S.meta.morning; morningCheck(); genFeed(); bedtimeCheck(); setTimeout(lunchCheck, 3000);
  if (S.meta.morning !== before) { setAvatar(); renderChat(); s3('partner', { id: homeChar }); }
  renderStatus();
});
setInterval(renderStatus, 60000);
setInterval(() => { if (!document.hidden) genFeed(); }, 10 * 60e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { lunchCheck(); bedtimeCheck(); morningCheck(); genFeed(); loadWeather(); checkReplies(); if ($('home').classList.contains('on')) { setAvatar(); renderStatus(); renderChat(); } } });
addEventListener('resize', renderPeek);
// 管理画面（security.js など）から使う道具
const lastBackupText = () => { const t = store.get('lastBackup', 0); if (!t) return 'まだ取っていません'; const d = Math.floor((Date.now() - t) / 864e5); return d ? `${d}日前` : '今日'; };
// 3Dとチラシから使う道具（パスワードの金庫には触れない）
const S3API = {
  partner: () => homeChar, chars: () => CHARS, petals, actsEl, openTile, unlockWait: f => setTimeout(f, 450),
  events: () => S.events, todos: () => S.todos, refresh: () => { renderStatus(); renderPeek(); if ($('home').classList.contains('on')) renderChat(); },
  todoDone: id => { const t = S.todos.find(x => x.id === id); if (t && !t.done) completeTodo(t); },
  todoMove: id => { const t = S.todos.find(x => x.id === id); if (t) { t.due = ymd(addDays(new Date(), 1)); save('todos'); } },
  shop: () => { const d = kDay(); return shopList().map(x => ({ name: x.name, qty: x.qty, from: x.from, on: d.bought.includes(x.name) })); },
  buy: (name, on) => { const d = kDay(), i = d.bought.indexOf(name), st = S.kit.staples.find(x => x.name === name); if (on && i < 0) { d.bought.push(name); if (st) { st.was = st.lv; st.lv = 2; } } if (!on && i >= 0) { d.bought.splice(i, 1); if (st && st.was != null) { st.lv = st.was; delete st.was; } } saveKit(); },
};
window.CUSE = Object.freeze({ ...S3API, kit: () => S.kit, kitShopList: () => shopList(), renderKitchen: () => renderKitchen(), kitMade: i => kitMade(i), toast, show, pwAsk, bkOut, lastBackupText, moneyList: () => S.money, saveMoney: () => { save('money'); renderPeek(); }, renderStatus, guessCat });
window.BGM = BGM; window.VOICES = VOICES;
window.__cuse = { setSnap: s => setSnap(s), show: id => show(id), S, pwAsk, UPD };
})();
