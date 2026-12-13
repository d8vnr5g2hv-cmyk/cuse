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
const loadWeather = async () => {
  const w = S.weather;
  if (w && w.date === today() && Date.now() - w.at < 3600e3) return;
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${WEATHER_POS.lat}&longitude=${WEATHER_POS.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=Asia%2FTokyo&forecast_days=1`;
    const r = await fetch(u); const j = await r.json();
    S.weather = { date: today(), at: Date.now(), code: j.daily.weather_code[0], max: j.daily.temperature_2m_max[0], min: j.daily.temperature_2m_min[0] };
    save('weather'); renderStatus();
  } catch (e) {}
};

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
    S.money.push({ id, date: a.date || today(), amount: Math.round(a.amount), cat, text: a.text || cat, at: Date.now() }); save('money');
    undoMap.set(id, () => { S.money = S.money.filter(x => x.id !== id); save('money'); });
    setTimeout(scoldCheck, 600);
    return { id, k: 'MONEY', label: `${a.text || cat} ${yen(a.amount)}（${cat}）` };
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
    const r = await fetch(S.settings.gasUrl, { method: 'POST', body: JSON.stringify({ ...payload, token: S.settings.token }), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: ctl.signal, redirect: 'follow' });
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
  return `今: ${fmtDate(t)} ${hm(now)}\n天気（大阪）: ${wxText() || '不明'}\n今日の当番: ${CHARS[dutyFor()].name}\n給料日まで: ${daysToPayday()}日\n\n[やること]\n${open}\n\n[1週間の予定]\n${ev}\n\n[今日の記録]\n${lg}\n\n[今月の支出合計] ${yen(mt)}\n[最新の日記] ${last ? `${fmtDate(last.date)} 気分:${moodLabel(last.mood)} ${last.text.slice(0, 120)}` : 'なし'}`;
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
  const w = S.weather && S.weather.date === t ? `<span class="sep"></span><span class="w">${WX(S.weather.code)[0]} ${Math.round(S.weather.max)}°/${Math.round(S.weather.min)}°</span>` : '';
  $('status').innerHTML = `<span class="d">${d.getMonth() + 1}/${d.getDate()} ${['SUN','MON','TUE','WED','THU','FRI','SAT'][d.getDay()]}</span>${w}<span class="sep"></span><span class="duty">当番 <b>${CHARS[dutyFor()].name}</b></span><span class="sep"></span><span>予定 ${evN}</span>${(() => { const c = planCalc(); return c.set ? `<span class="sep"></span><span>今日 <b class="${c.todayLeft < 0 ? 'neg' : ''}">${yen(c.todayLeft)}</b></span>` : ''; })()}`;
};

// 話し相手の切り替え
const renderPicker = () => {
  const duty = dutyFor();
  $('picker').innerHTML = CHAR_ORDER.map(id => `<button class="pk${id === homeChar ? ' on' : ''}" data-id="${id}"><span class="dt">${id === duty ? 'TODAY' : ''}</span><img src="${avatarSrc(id)}" alt=""><span>${CHARS[id].name}</span></button>`).join('');
};
$('avBtn').onclick = e => { e.stopPropagation(); renderPicker(); $('picker').classList.toggle('on'); };
$('picker').addEventListener('click', e => {
  const b = e.target.closest('.pk'); if (!b) return;
  switchPartner(b.dataset.id); $('picker').classList.remove('on');
});
document.addEventListener('click', e => { if (!e.target.closest('#picker') && !e.target.closest('#avBtn')) $('picker').classList.remove('on'); });
const switchPartner = id => {
  homeChar = id; S.meta.partner = id; save('meta');
  setAvatar(); ensureThread(id); renderChat();
};

// チャット
const chatEl = $('chat');
const scrollDown = () => requestAnimationFrame(() => chatEl.scrollTo({ top: chatEl.scrollHeight, behavior: 'smooth' }));
const spaceCard = id => {
  const c = CHARS[id], lob = c.lobbies[roomState(id).outfit] || c.lobbies[0];
  const b = document.createElement('button');
  b.className = 'space';
  b.innerHTML = `<div class="thumb" style="background-image:url('${lob.poster}')"><span>${c.en}'S ROOM</span></div>
    <div class="row"><i class="ic" style="background:linear-gradient(135deg,${c.accent},${c.accent2})"></i><div class="tt"><b>${esc(c.room)}</b><small>スペース</small></div><span class="dots">•••</span></div>`;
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

// 送信
let busy = false;
$('composer').addEventListener('submit', async e => {
  e.preventDefault();
  const text = $('msg').value.trim(); if (!text || busy) return;
  $('msg').value = ''; const id = homeChar;
  addMsg(id, { role: 'me', text, at: Date.now() });
  busy = true; setWorking(true);
  const typing = document.createElement('div'); typing.className = 'msg ai typing'; typing.innerHTML = '<i></i><i></i><i></i>';
  setTimeout(() => { if (busy) { chatEl.appendChild(typing); scrollDown(); } }, 250);
  let reply = '', acts = [];
  try {
    if (gasOn()) {
      const hist = thread(id).filter(m => m.text && !m.type).slice(-13, -1).map(m => ({ role: m.role === 'me' ? 'user' : 'assistant', text: m.text }));
      const r = await callGas({ mode: 'chat', char: id, name: CHARS[id].name, persona: CHARS[id].persona, profile: USER_PROFILE, context: contextText(), history: hist, text });
      reply = r.reply || ''; acts = (r.actions || []).map(applyAction).filter(Boolean);
    } else {
      await new Promise(r => setTimeout(r, 900 + Math.random() * 600));
      const la = localActions(text);
      if (la) { acts = la.map(applyAction).filter(Boolean); reply = pick(CHARS[id].lines.saved); }
      else reply = pick(CHARS[id].lines.reply);
    }
  } catch (err) {
    const la = localActions(text);
    if (la) acts = la.map(applyAction).filter(Boolean);
    reply = acts.length ? pick(CHARS[id].lines.saved) : pick(CHARS[id].lines.reply);
    toast('Claudeにつながらなかったので簡易モードで返事しました', false);
  }
  typing.remove(); setWorking(false); busy = false;
  if (reply) addMsg(id, { role: 'ai', text: reply, at: Date.now() });
  if (acts.length) { addMsg(id, { type: 'acts', acts, at: Date.now() }); refreshAll(); }
});

// ===== 画面切替 =====
const show = id => {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id));
  if (id === 'home') { setAccent(homeChar); renderStatus(); renderChat(); Snd.playBgm(BGM.home, 1.2); }
  if (id === 'diary') Snd.playBgm(BGM.home, 1.2);
  if (id !== 'room') { $('lobbyV').pause(); hideBubble(); Snd.stopVoice(); }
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
const planOf = key => (S.plans[key] ||= { take: 0, pays: [], adj: null });
let planView = 'now', planEdit = null, planDay = null, lastScold = 0;
const planCalc = key => {
  const cyc = cycleOf(), start = key || cyc.start;
  const endD = start === cyc.start ? cyc.end : ymd(paydayOf(parseYmd(start).getFullYear(), parseYmd(start).getMonth() + 1));
  const P = planOf(start), t = today(), isNow = start === cyc.start;
  const pays = P.pays.filter(x => x.date >= start && x.date < endD).sort((a, b) => a.date.localeCompare(b.date));
  const payTotal = pays.reduce((s, x) => s + x.amount, 0);
  const startTs = parseYmd(start).getTime();
  const spendsSince = ts => S.money.filter(x => (x.at || parseYmd(x.date).getTime()) >= ts && x.date >= start && x.date < endD).reduce((s, x) => s + x.amount, 0);
  let free;
  if (isNow && P.adj && P.adj.at >= startTs) { const ad = ymd(new Date(P.adj.at)); free = P.adj.b - pays.filter(x => x.date > ad).reduce((s, x) => s + x.amount, 0) - spendsSince(P.adj.at); }
  else free = P.take - payTotal - (isNow ? spendsSince(startTs) : 0);
  const unpaid = pays.filter(x => !isNow || x.date > t).reduce((s, x) => s + x.amount, 0);
  const daysLeft = isNow ? Math.max(1, Math.round((parseYmd(endD) - parseYmd(t)) / 864e5)) : Math.round((parseYmd(endD) - parseYmd(start)) / 864e5);
  const spentToday = isNow ? S.money.filter(x => x.date === t).reduce((s, x) => s + x.amount, 0) : 0;
  const perDay = Math.floor((free + spentToday) / daysLeft);
  return { start, end: endD, P, pays, payTotal, free, bal: free + unpaid, daysLeft, perDay, todayLeft: perDay - spentToday, spentToday, isNow, set: P.take > 0 || !!P.adj };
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
    return `<div class="card" data-w="todo"><div class="card-h"><div><span class="lbl">TODO</span><b>やること</b></div>${!full && S.todos.length ? '<button class="more" data-act="full">MORE ›</button>' : ''}</div>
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
    const head = `<div class="seg2"><button class="${planView === 'now' ? 'on' : ''}" data-act="pv" data-v="now">今の期間</button><button class="${planView === 'next' ? 'on' : ''}" data-act="pv" data-v="next">次の給料日から</button></div>
      <div class="pdates en">${fmtDate(c.start)} 〜 ${fmtDate(ymd(addDays(parseYmd(c.end), -1)))}</div>`;
    const nums = c.set ? `<div class="pnum"><div><span class="lbl">${c.isNow ? 'LEFT' : 'FREE'}</span><div class="big${c.free < 0 ? ' neg' : ''}">${yen(c.free)}</div><small>${c.isNow ? '使える残り' : '自由に使える額'}</small></div>
        <div class="psub"><div><b>${yen(c.perDay)}</b><small>1日あたり</small></div>${c.isNow ? `<div><b class="${c.todayLeft < 0 ? 'neg' : ''}">${yen(c.todayLeft)}</b><small>今日使える</small></div><div><b>${yen(c.bal)}</b><small>口座残高（推定）</small></div><div><b>${c.daysLeft}日</b><small>次の給料日まで</small></div>` : `<div><b>${yen(c.payTotal)}</b><small>支払いの合計</small></div>`}</div></div>`
      : '<div class="empty">手取りと支払いを入れると、使える残りが出るよ</div>';
    const lastD = ymd(addDays(parseYmd(c.end), -1));
    const form = planEdit === 'take' ? `<form class="addrow" data-f="take"><input name="v" inputmode="numeric" placeholder="手取り（円）" value="${c.P.take || ''}"><button class="btn">決定</button></form>`
      : planEdit === 'pay' ? `<form class="pform" data-f="pay"><input name="n" placeholder="支払いの名前（例：カード）"><div class="addrow"><input name="v" inputmode="numeric" placeholder="金額"><input name="d" type="date" value="${c.isNow && t >= c.start ? t : c.start}" min="${c.start}" max="${lastD}"><button class="btn">追加</button></div></form>`
      : planEdit === 'adj' ? `<form class="addrow" data-f="adj"><input name="v" inputmode="numeric" placeholder="今の口座残高（円）"><button class="btn">合わせる</button></form>` : '';
    const btns = `<div class="pbtns"><button class="btn ghost" data-act="pe" data-v="take">手取り ${c.P.take ? yen(c.P.take) : '未入力'}</button><button class="btn ghost" data-act="pe" data-v="pay">＋ 支払い</button>${c.isNow ? '<button class="btn ghost" data-act="pe" data-v="adj">残高を合わせる</button>' : ''}</div>`;
    const payList = c.pays.length ? c.pays.map(x => `<div class="item${c.isNow && x.date <= t ? ' done' : ''}" data-id="${x.id}"><span class="tm">${fmtDate(x.date)}</span><span class="t">${esc(x.name)}</span><span class="tm" style="min-width:0">${yen(x.amount)}</span>${full ? '<button class="x" data-act="delPay">×</button>' : ''}</div>`).join('') : '<div class="empty">支払いはまだないよ</div>';
    let cal = '';
    if (full) {
      const s0 = parseYmd(c.start), days = Math.round((parseYmd(c.end) - s0) / 864e5);
      const payBy = {}; c.pays.forEach(x => (payBy[x.date] ||= []).push(x));
      const k = v => v >= 10000 ? Math.round(v / 1000) + 'k' : (v / 1000).toFixed(1) + 'k';
      cal = `<div class="grp">CALENDAR</div><div class="heat pcal">${[...WD].map(w => `<div class="h">${w}</div>`).join('')}${[...Array(s0.getDay())].map(() => '<div class="c blank"></div>').join('')}${[...Array(days)].map((_, i) => {
        const ds = ymd(addDays(s0, i)), past = c.isNow && ds < t, pd = payBy[ds], ps = pd ? pd.reduce((s, x) => s + x.amount, 0) : 0;
        return `<button class="c${past ? ' past' : ''}${ds === t ? ' today' : ''}${ds === planDay ? ' sel' : ''}${pd ? ' pay' : ''}" data-act="pday" data-d="${ds}"><span>${i === 0 ? '★' : parseYmd(ds).getDate()}</span>${pd ? `<small class="r">-${k(ps)}</small>` : !past && c.set ? `<small>${k(Math.max(0, c.perDay))}</small>` : ''}</button>`;
      }).join('')}</div>`;
      if (planDay) {
        const pd = c.pays.filter(x => x.date === planDay), sp = S.money.filter(x => x.date === planDay), ev = S.events.filter(e => e.date === planDay);
        cal += `<div class="dayl"><div class="grp">${fmtDate(planDay)}</div>${[...pd.map(x => `<div class="item"><span class="t">支払い：${esc(x.name)}</span><span class="tm" style="min-width:0">${yen(x.amount)}</span></div>`), ...sp.map(x => `<div class="item"><span class="t">${esc(x.text)} <small style="color:var(--sub)">${x.cat}</small></span><span class="tm" style="min-width:0">${yen(x.amount)}</span></div>`), ...ev.map(e => `<div class="item"><span class="tm">${e.time || '--:--'}</span><span class="t">${esc(e.title)}</span></div>`)].join('') || '<div class="empty">この日はなにもないよ</div>'}</div>`;
      }
    }
    return `<div class="card" data-w="plan"><div class="card-h"><div><span class="lbl">PAYDAY</span><b>給料の使い道</b></div>${!full ? '<button class="more" data-act="full">CALENDAR ›</button>' : ''}</div>
      ${head}${nums}${btns}${form}<div class="grp">PAYMENTS</div>${payList}${cal}</div>`;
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
  else if (act === 'delPay') { const c = cycleOf(), key = planView === 'now' ? c.start : c.end, P = planOf(key); P.pays = P.pays.filter(x => x.id !== id); savePlans(); refreshAll(); }
});

// 給料の使い道のフォーム
$('sheetBody').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target, kind = f.dataset.f;
  if (kind !== 'take' && kind !== 'pay' && kind !== 'adj') return;
  const c = cycleOf(), key = planView === 'now' ? c.start : c.end, P = planOf(key);
  const num = v => Math.round(+String(v || '').replace(/[^\d]/g, ''));
  if (kind === 'take') { const v = num(f.v.value); if (!v) return; P.take = v; toast('手取りを決めました'); }
  if (kind === 'pay') { const v = num(f.v.value), n = f.n.value.trim(); if (!v || !n) return; P.pays.push({ id: uid(), name: n, amount: v, date: f.d.value || key }); toast('支払いを追加しました'); }
  if (kind === 'adj') { if (!f.v.value.trim()) return; P.adj = { b: num(f.v.value), at: Date.now() }; toast('残高を合わせました'); if (roomChar === 'yuuka') speak(pick(CHARS.yuuka.lines.saved)); }
  savePlans(); planEdit = kind === 'pay' ? 'pay' : null; refreshAll(); setTimeout(scoldCheck, 400);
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
    ${p.to ? `<div class="re">${esc(p.to)}さんへの返信</div>` : ''}<div class="tx">${esc(p.text)}</div>${p.img ? `<div class="pic" style="background-image:url('${p.img}')"></div>` : ''}
    <div class="ft"><button>${ICO_RT}<span>${p.rt}</span></button><button class="lk${p.liked ? ' on' : ''}" data-act="like">${ICO_LK}<span>${p.likes + (p.liked ? 1 : 0)}</span></button></div>
  </div></article>`;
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
      img: c && !p.to && Math.random() < 0.3 ? pick(c.lobbies).poster : null, due,
      rt: Math.floor(Math.random() * (c ? 400 : g ? 200 : 40)), likes: Math.floor(Math.random() * (c ? 900 : g ? 500 : 90)), liked: false });
  });
  S.feed = S.feed.filter(p => nowTs - p.due < 14 * 864e5).slice(-300); store.set('feed', S.feed);
  if ($('diary').classList.contains('on')) renderDiary();
};
const cannedReply = (id, md) => {
  const c = CHARS[id].lines;
  return md >= 4 ? pick(c.done) : md <= 2 ? pick([...c.reply, ...c.tap].filter(x => !/[？?]$/.test(x)).slice(0, 3)) + ' ' + (id === 'hina' ? '……無理はしないで' : id === 'yuuka' ? 'ちゃんと休むのよ' : id === 'hoshino' ? 'おじさんと一緒に休も〜' : id === 'mari' ? '先生のために祈っていますね' : id === 'miyako' ? '休息を優先してください' : '先生、よしよし☆') : pick(c.reply);
};
$('dpost').addEventListener('submit', async e => {
  e.preventDefault();
  const text = e.target.t.value.trim(); if (!text) return;
  e.target.t.value = '';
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
  const b = e.submitter?.getBoundingClientRect?.(); if (b) petals(b.left + b.width / 2, b.top, 12);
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
  save('diary'); renderDiary();
});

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
const drawer = on => { $('drawer').classList.toggle('on', on); $('scrim').classList.toggle('on', on); };
$('menuBtn').onclick = () => { $('gasUrl').value = S.settings.gasUrl || ''; $('gasToken').value = S.settings.token || ''; $('gasState').textContent = gasOn() ? 'Claude連携：オン' : 'Claude連携：オフ（簡易モード）'; drawer(true); };
$('scrim').onclick = () => drawer(false);
$('roomlist').innerHTML = CHAR_ORDER.map(id => `<button data-room="${id}"><img src="${avatarSrc(id)}" alt=""><span>${CHARS[id].name}</span></button>`).join('');
$('drawer').addEventListener('click', async e => {
  const rb = e.target.closest('[data-room]'); if (rb) { drawer(false); openRoom(rb.dataset.room); return; }
  const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
  if (act === 'diary') { drawer(false); openDiary(); }
  if (act === 'saveGas') { S.settings.gasUrl = $('gasUrl').value.trim(); S.settings.token = $('gasToken').value.trim(); save('settings'); $('gasState').textContent = gasOn() ? '保存しました（Claude連携：オン）' : '保存しました（簡易モード）'; }
  if (act === 'testGas') {
    S.settings.gasUrl = $('gasUrl').value.trim(); S.settings.token = $('gasToken').value.trim(); save('settings');
    $('gasState').textContent = '接続中…';
    try { const r = await callGas({ mode: 'ping' }); $('gasState').textContent = `つながりました。今月の利用額 約${Math.round(r.usedYen || 0)}円 / 上限${r.capYen}円`; }
    catch (err) { $('gasState').textContent = 'つながりませんでした：' + (err.message || '') + '（URL・合言葉・デプロイ設定を確認）'; }
  }
  if (act === 'clearAll') { if (confirm('すべてのデータを消しますか？')) { store.clear(); location.reload(); } }
});
$('ver').textContent = 'VERSION ' + CUSE_VERSION;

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
    setAccent(homeChar);
  };
  $('splash').addEventListener('click', go, { once: true });
})();

// ===== 起動 =====
ensureThread(homeChar);
setAvatar(); renderStatus(); renderChat(); checkReplies();
// 天気を少しだけ待ってから朝のひとこと（つながらなくても2.5秒で進む）
Promise.race([loadWeather(), new Promise(r => setTimeout(r, 2500))]).then(() => {
  const before = S.meta.morning; morningCheck(); genFeed();
  if (S.meta.morning !== before) { setAvatar(); renderChat(); }
  renderStatus();
});
setInterval(renderStatus, 60000);
setInterval(() => { if (!document.hidden) genFeed(); }, 10 * 60e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { morningCheck(); genFeed(); loadWeather(); checkReplies(); if ($('home').classList.contains('on')) { setAvatar(); renderStatus(); renderChat(); } } });
addEventListener('resize', renderPeek);
})();
