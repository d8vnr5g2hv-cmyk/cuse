// cuse — テスト版（ホーム＋ミカの部屋＋Todo・予定）
(() => {
'use strict';
const $ = id => document.getElementById(id);
const pick = a => a[Math.floor(Math.random() * a.length)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

// ===== 保存（端末） =====
const KEY = 'cuse.v1';
const store = {
  get(k, def) { try { const v = localStorage.getItem(`${KEY}.${k}`); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
  set(k, v) { try { localStorage.setItem(`${KEY}.${k}`, JSON.stringify(v)); } catch (e) {} },
  clear() { try { Object.keys(localStorage).filter(k => k.startsWith(KEY + '.')).forEach(k => localStorage.removeItem(k)); } catch (e) {} },
};
const S = {
  chat:   store.get('chat', []),
  todos:  store.get('todos', []),
  events: store.get('events', []),
  rooms:  store.get('rooms', {}),
};
const save = k => store.set(k, S[k]);
const roomState = id => (S.rooms[id] ||= { outfit: 0, pins: DEFAULT_PINS.slice() });

let charId = 'mika';
const C = () => CHARS[charId];

// ===== 時計 =====
const tick = () => { const d = new Date(); $('homeClock').textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
tick(); setInterval(tick, 15000);
$('ver').textContent = 'VERSION ' + CUSE_VERSION;

// ===== 演出 =====
let toastT;
const toast = text => {
  const t = $('toast');
  t.innerHTML = `<i><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></i>${esc(text)}`;
  t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 1800);
};
const petals = (x, y, n = 10) => {
  const fx = $('fx');
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    const a = Math.random() * Math.PI * 2, r = 40 + Math.random() * 70;
    p.style.left = x + 'px'; p.style.top = y + 'px';
    p.style.setProperty('--dx', Math.cos(a) * r + 'px');
    p.style.setProperty('--dy', Math.sin(a) * r + 60 + 'px');
    p.style.setProperty('--r', (Math.random() * 540 - 270) + 'deg');
    if (i % 2) p.style.background = C().accent;
    fx.appendChild(p); setTimeout(() => p.remove(), 1700);
  }
};

// ===== アバター（普段⇔動作中） =====
const av = $('avatar');
const setAvatar = () => { $('avIdle').src = C().avatar.idle; $('avWork').src = C().avatar.work; $('avName').textContent = C().name; };
const setWorking = on => {
  av.classList.toggle('working', on);
  $('avIdle').classList.toggle('on', !on);
  $('avWork').classList.toggle('on', on);
  if (!on) { av.classList.remove('hop'); void av.offsetWidth; av.classList.add('hop'); }
};
setAvatar();

// ===== 日付・時刻の読み取り（テスト版の簡易版。本番はClaudeが判断） =====
const parseWhen = text => {
  let t = text, date = null, time = null;
  const now = new Date();
  const rel = [['明後日', 2], ['あさって', 2], ['明日', 1], ['あした', 1], ['今日', 0], ['きょう', 0], ['今夜', 0]];
  for (const [w, n] of rel) if (t.includes(w)) { date = ymd(addDays(now, n)); t = t.replace(w, ''); break; }
  let m = t.match(/(\d{1,2})[\/月](\d{1,2})日?/);
  if (m) {
    let d = new Date(now.getFullYear(), +m[1] - 1, +m[2]);
    if (d < addDays(now, -1)) d.setFullYear(d.getFullYear() + 1);
    date = ymd(d); t = t.replace(m[0], '');
  }
  m = t.match(/(午前|午後)?(\d{1,2})(?:[:：](\d{2})|時(?:(\d{1,2})分|半)?)/);
  if (m) {
    let h = +m[2]; const mm = m[3] ? +m[3] : m[4] ? +m[4] : /半/.test(m[0]) ? 30 : 0;
    if (m[1] === '午後' && h < 12) h += 12;
    if (h < 24 && mm < 60) { time = `${pad(h)}:${pad(mm)}`; t = t.replace(m[0], ''); }
  }
  if (time && !date) date = ymd(now);
  const title = t.replace(/^[\sにはからまで、。,.・]+|[\sにはからまで、。,.・]+$/g, '').replace(/\s{2,}/g, ' ').trim() || text.trim();
  return { date, time, title, hasWhen: !!(date || time) };
};

// ===== データ操作 =====
const addTodo = text => { S.todos.unshift({ id: uid(), text, done: false, at: Date.now() }); save('todos'); refreshRoom(); };
const addEvent = (title, date, time) => { S.events.push({ id: uid(), title, date: date || ymd(new Date()), time: time || '' }); save('events'); refreshRoom(); };
const sortedEvents = () => S.events.slice().sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));
const upcoming = () => { const today = ymd(new Date()); return sortedEvents().filter(e => e.date >= today); };
const fmtDate = s => { const [y, m, d] = s.split('-'); const w = '日月火水木金土'[new Date(+y, m - 1, +d).getDay()]; return `${+m}/${+d}（${w}）`; };

// ===== ホーム：チャット =====
const chatEl = $('chat');
const scrollDown = () => requestAnimationFrame(() => chatEl.scrollTo({ top: chatEl.scrollHeight, behavior: 'smooth' }));
const pushChat = m => { S.chat.push(m); if (S.chat.length > 200) S.chat = S.chat.slice(-200); save('chat'); };

const spaceCard = id => {
  const c = CHARS[id], lob = c.lobbies[roomState(id).outfit] || c.lobbies[0];
  const b = document.createElement('button');
  b.className = 'space';
  b.innerHTML = `<div class="thumb" style="background-image:url('${lob.poster}')"><span>${c.en}'S ROOM</span></div>
    <div class="row"><i class="ic"></i><div class="tt"><b>${esc(c.room)}</b><small>スペース</small></div><span class="dots">•••</span></div>`;
  b.onclick = () => openRoom(id);
  return b;
};
const renderMsg = m => {
  if (m.type === 'space') return spaceCard(m.char);
  const d = document.createElement('div');
  d.className = 'msg ' + (m.role === 'me' ? 'me' : 'ai');
  d.textContent = m.text;
  return d;
};
const renderChat = () => {
  chatEl.innerHTML = '';
  S.chat.forEach(m => chatEl.appendChild(renderMsg(m)));
  chatEl.scrollTop = chatEl.scrollHeight;
};
const say = text => { const m = { role: 'ai', char: charId, text, at: Date.now() }; pushChat(m); chatEl.appendChild(renderMsg(m)); scrollDown(); };

const greet = () => {
  const h = new Date().getHours();
  return pick(h >= 5 && h < 11 ? C().lines.morning : h >= 23 || h < 5 ? C().lines.night : C().lines.hello);
};
if (!S.chat.length) {
  pushChat({ role: 'ai', char: charId, text: greet(), at: Date.now() });
  pushChat({ type: 'space', char: charId, at: Date.now() });
}
renderChat();

const chipsRow = (items) => {
  const row = document.createElement('div');
  row.className = 'chips';
  items.forEach(([label, fn, main]) => {
    const b = document.createElement('button');
    b.className = 'chip' + (main ? ' main' : '');
    b.textContent = label;
    b.onclick = () => { row.querySelectorAll('button').forEach(x => x.disabled = true); setTimeout(() => row.remove(), 250); fn(); };
    row.appendChild(b);
  });
  chatEl.appendChild(row); scrollDown();
};

let busy = false;
$('composer').addEventListener('submit', e => {
  e.preventDefault();
  const text = $('msg').value.trim();
  if (!text || busy) return;
  $('msg').value = '';
  const me = { role: 'me', text, at: Date.now() };
  pushChat(me); chatEl.appendChild(renderMsg(me)); scrollDown();

  busy = true; setWorking(true);
  const typing = document.createElement('div');
  typing.className = 'msg ai typing'; typing.innerHTML = '<i></i><i></i><i></i>';
  setTimeout(() => { chatEl.appendChild(typing); scrollDown(); }, 250);

  setTimeout(() => {
    typing.remove(); setWorking(false); busy = false;
    const p = parseWhen(text);
    if (p.hasWhen) {
      say(`${p.date ? fmtDate(p.date) : ''}${p.time ? ' ' + p.time : ''}「${p.title}」だね。${pick(C().lines.askEvent)}`);
      chipsRow([
        ['予定に入れる', () => { addEvent(p.title, p.date, p.time); say(pick(C().lines.saved)); toast('予定に追加しました'); }, true],
        ['やることにする', () => { addTodo(text); say(pick(C().lines.saved)); toast('やることに追加しました'); }],
        ['そのまま', () => say(pick(C().lines.reply))],
      ]);
    } else {
      say(pick(C().lines.reply) + ' ' + pick(C().lines.askTodo));
      chipsRow([
        ['やることに入れる', () => { addTodo(text); say(pick(C().lines.saved)); toast('やることに追加しました'); }, true],
        ['予定に入れる', () => { addEvent(text, null, null); say(pick(C().lines.saved)); toast('予定に追加しました'); }],
        ['そのまま', () => {}],
      ]);
    }
  }, 1300 + Math.random() * 700);
});

// ===== 画面切替 =====
const show = id => document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id));

// ===== 部屋 =====
const V = $('lobbyV'), sheet = $('sheet'), ui = $('roomUI');
let editPins = false;

const setLobby = (i, fade) => {
  const lob = C().lobbies[i] || C().lobbies[0];
  roomState(charId).outfit = i; save('rooms');
  const go = () => {
    $('lobbySkel').classList.remove('gone');
    V.poster = lob.poster; V.src = lob.src; V.load();
    V.play().catch(() => {});
    V.classList.remove('fading');
  };
  if (fade && V.src) { V.classList.add('fading'); setTimeout(go, 350); } else go();
  [...$('outfit').children].forEach((b, k) => b.classList.toggle('on', k === i));
};
V.addEventListener('canplay', () => $('lobbySkel').classList.add('gone'));
V.addEventListener('loadeddata', () => $('lobbySkel').classList.add('gone'));

const openRoom = id => {
  charId = id;
  const c = C(), st = roomState(id);
  document.documentElement.style.setProperty('--ac', c.accent);
  document.documentElement.style.setProperty('--ac2', c.accent2);
  $('roomEn').textContent = c.en; $('roomJa').textContent = c.room;
  $('outfit').innerHTML = c.lobbies.map((l, k) => `<button data-k="${k}">${l.label}</button>`).join('');
  [...$('outfit').children].forEach(b => b.onclick = e => { e.stopPropagation(); setLobby(+b.dataset.k, true); });
  setLobby(st.outfit, false);
  editPins = false; setSnap('peek'); ui.classList.remove('hidden');
  refreshRoom();
  show('room');
  setTimeout(() => speak(greet()), 700);
};
$('backBtn').onclick = () => { show('home'); V.pause(); hideBubble(); };

// 吹き出し
let bubT;
const speak = text => {
  const b = $('bubble'), lob = C().lobbies[roomState(charId).outfit], z = lob.zone;
  b.innerHTML = `<span class="who">${C().en}</span><span class="tx"></span>`;
  const W = innerWidth, H = innerHeight;
  const cx = (z[0] + z[2]) / 2 * W, top = z[1] * H;
  b.style.left = '0px'; b.style.top = '0px'; b.classList.add('on');
  const tx = b.querySelector('.tx');
  tx.textContent = text;
  const bw = b.offsetWidth, bh = b.offsetHeight;
  b.style.left = Math.max(12, Math.min(W - bw - 12, cx - bw / 2)) + 'px';
  b.style.top = Math.max(innerHeight * 0.12, top - bh - 8) + 'px';
  // タイピング風に1文字ずつ
  tx.textContent = ''; let i = 0;
  clearInterval(b._ti); b._ti = setInterval(() => { tx.textContent = text.slice(0, ++i); if (i >= text.length) clearInterval(b._ti); }, 38);
  clearTimeout(bubT); bubT = setTimeout(hideBubble, 3200 + text.length * 60);
};
const hideBubble = () => $('bubble').classList.remove('on');

// メモロビのタップ：シートが開いていれば閉じる → キャラなら話す → それ以外はUIを消す／戻す
$('lobby').addEventListener('click', e => {
  if (ui.classList.contains('hidden')) { ui.classList.remove('hidden'); return; }
  if (sheet.dataset.snap !== 'peek') { setSnap('peek'); return; }
  const z = C().lobbies[roomState(charId).outfit].zone;
  const x = e.clientX / innerWidth, y = e.clientY / innerHeight;
  if (x >= z[0] && x <= z[2] && y >= z[1] && y <= z[3]) speak(pick(C().lines.tap));
  else { hideBubble(); ui.classList.add('hidden'); }
});

// ===== ボトムシート（ピル／半分／全開） =====
const setSnap = s => { sheet.dataset.snap = s; renderBody(); };
const snapY = () => {
  const H = sheet.offsetHeight, peek = 74 + (parseFloat(getComputedStyle(sheet).paddingBottom) || 0);
  return { peek: H - peek, half: H - innerHeight * 0.46, full: 0 };
};
(() => {
  let startY = 0, startT = 0, base = 0, moved = false, active = false, lastY = 0, lastT = 0;
  const down = e => {
    active = true; moved = false;
    startY = lastY = e.clientY; startT = lastT = performance.now();
    base = snapY()[sheet.dataset.snap];
    sheet.classList.add('dragging');
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const move = e => {
    if (!active) return;
    const dy = e.clientY - startY;
    if (Math.abs(dy) > 4) moved = true;
    const y = Math.max(-10, Math.min(snapY().peek + 20, base + dy));
    sheet.style.transform = `translateY(${y}px)`;
    lastY = e.clientY; lastT = performance.now();
  };
  const up = e => {
    if (!active) return; active = false;
    sheet.classList.remove('dragging'); sheet.style.transform = '';
    if (!moved) { setSnap(sheet.dataset.snap === 'peek' ? 'half' : 'peek'); return; }
    const pts = snapY(), cur = base + (e.clientY - startY);
    const v = (e.clientY - lastY) / Math.max(1, performance.now() - lastT) || (e.clientY - startY) / Math.max(1, performance.now() - startT);
    let target;
    if (v > 0.5) target = sheet.dataset.snap === 'full' ? 'half' : 'peek';
    else if (v < -0.5) target = sheet.dataset.snap === 'peek' ? 'half' : 'full';
    else target = Object.entries(pts).sort((a, b) => Math.abs(a[1] - cur) - Math.abs(b[1] - cur))[0][0];
    setSnap(target);
  };
  [$('grab'), $('peek')].forEach(el => {
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  });
})();

// ピル（1行の要約）
const renderPeek = () => {
  const open = S.todos.filter(t => !t.done).length;
  const nx = upcoming()[0];
  const today = ymd(new Date());
  const nxText = nx ? `${nx.date === today ? '' : fmtDate(nx.date) + ' '}${nx.time || ''} ${esc(nx.title)}`.trim() : '予定なし';
  $('peek').innerHTML = `<span class="k">TODO</span><span class="v">${open}</span><span class="sep"></span><span class="k">NEXT</span><span>${nxText}</span>`;
};

// 中身
const W = {
  quick(full) {
    return `<div class="card" data-w="quick">
      <div class="card-h"><div><span class="lbl">QUICK</span><b>ひとこと記録</b></div></div>
      <form class="addrow" data-f="quick"><input name="q" placeholder="例：明日19時 歯医者／洗剤買う" enterkeyhint="done"><button class="btn">記録</button></form>
    </div>`;
  },
  todo(full) {
    const open = S.todos.filter(t => !t.done), done = S.todos.filter(t => t.done);
    const list = full ? [...open, ...done.slice(0, 20)] : open.slice(0, 3);
    const rest = full ? 0 : open.length - list.length;
    return `<div class="card" data-w="todo">
      <div class="card-h"><div><span class="lbl">TODO</span><b>やること</b></div>${!full && S.todos.length ? '<button class="more" data-act="full">MORE ›</button>' : ''}</div>
      ${list.length ? list.map(t => `<div class="item${t.done ? ' done' : ''}" data-id="${t.id}">
          <button class="ck" data-act="toggle"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>
          <span class="t">${esc(t.text)}</span>${full ? '<button class="x" data-act="delTodo">×</button>' : ''}</div>`).join('')
        : '<div class="empty">やることはないよ☆</div>'}
      ${rest > 0 ? `<div class="empty">ほか ${rest} 件</div>` : ''}
      <form class="addrow" data-f="todo"><input name="t" placeholder="やることを追加" enterkeyhint="done"><button class="btn">追加</button></form>
    </div>`;
  },
  events(full) {
    const today = ymd(new Date()), tmr = ymd(addDays(new Date(), 1));
    const up = upcoming(), list = full ? up : up.slice(0, 3);
    const groups = [['TODAY', list.filter(e => e.date === today)], ['TOMORROW', list.filter(e => e.date === tmr)], ['LATER', list.filter(e => e.date > tmr)]];
    const row = e => `<div class="item" data-id="${e.id}"><span class="tm">${e.time || '--:--'}</span><span class="t">${esc(e.title)}${e.date > tmr ? `<br><small class="en" style="color:var(--sub);font-size:11px">${fmtDate(e.date)}</small>` : ''}</span>${full ? '<button class="x" data-act="delEvent">×</button>' : ''}</div>`;
    return `<div class="card" data-w="events">
      <div class="card-h"><div><span class="lbl">EVENTS</span><b>予定</b></div>${!full && up.length ? '<button class="more" data-act="full">MORE ›</button>' : ''}</div>
      ${list.length ? groups.filter(g => g[1].length).map(g => `<div class="grp">${g[0]}</div>${g[1].map(row).join('')}`).join('') : '<div class="empty">予定はまだないよ</div>'}
      ${full ? `<form class="addrow" data-f="event"><input name="t" placeholder="予定のタイトル"></form>
        <form class="addrow" data-f="event2"><input type="date" name="d" value="${today}"><input type="time" name="tm"><button class="btn" type="button" data-act="addEvent">追加</button></form>` : ''}
    </div>`;
  },
};

const renderBody = () => {
  renderPeek();
  const body = $('sheetBody'), snap = sheet.dataset.snap;
  if (snap === 'peek') { body.innerHTML = ''; return; }
  const full = snap === 'full';
  if (editPins) {
    const pins = roomState(charId).pins, all = Object.keys(WIDGETS);
    const order = [...pins, ...all.filter(k => !pins.includes(k))];
    body.innerHTML = `<div class="card pins"><div class="card-h"><div><span class="lbl">LAYOUT</span><b>この部屋に置く機能</b></div><button class="more" data-act="pinsDone">DONE</button></div>
      ${order.map(k => `<div class="item" data-k="${k}"><span class="t">${WIDGETS[k].ja}<small>${WIDGETS[k].en}</small></span>
        <button class="mv" data-act="up">▲</button><button class="mv" data-act="down">▼</button>
        <button class="sw${pins.includes(k) ? ' on' : ''}" data-act="pin"></button></div>`).join('')}</div>`;
    return;
  }
  const pins = roomState(charId).pins;
  body.innerHTML = (pins.length ? pins.map(k => W[k](full)).join('') : '<div class="card"><div class="empty">機能が置かれていません</div></div>')
    + `<button class="btn ghost" data-act="pins" style="width:100%;margin-top:4px">並べ替え・表示する機能を選ぶ</button>`;
};
const refreshRoom = () => { if ($('room').classList.contains('on') || sheet) renderBody(); };

// シート内の操作
$('sheetBody').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, item = b.closest('.item'), id = item?.dataset.id;
  if (act === 'full') setSnap('full');
  else if (act === 'pins') { editPins = true; if (sheet.dataset.snap === 'peek') setSnap('half'); else renderBody(); }
  else if (act === 'pinsDone') { editPins = false; renderBody(); }
  else if (act === 'pin' || act === 'up' || act === 'down') {
    const st = roomState(charId), k = item.dataset.k;
    if (act === 'pin') st.pins = st.pins.includes(k) ? st.pins.filter(x => x !== k) : [...st.pins, k];
    else {
      const i = st.pins.indexOf(k); if (i < 0) return;
      const j = act === 'up' ? i - 1 : i + 1; if (j < 0 || j >= st.pins.length) return;
      [st.pins[i], st.pins[j]] = [st.pins[j], st.pins[i]];
    }
    save('rooms'); renderBody();
  }
  else if (act === 'toggle') {
    const t = S.todos.find(x => x.id === id); if (!t) return;
    t.done = !t.done; t.doneAt = Date.now(); save('todos');
    item.classList.toggle('done', t.done); item.classList.add('justdone');
    if (t.done) {
      const r = b.getBoundingClientRect(); petals(r.left + r.width / 2, r.top + r.height / 2, 12);
      toast('おつかれさま！'); setTimeout(() => speak(pick(C().lines.todoDone)), 350);
    }
    setTimeout(renderBody, 900);
  }
  else if (act === 'delTodo') { S.todos = S.todos.filter(x => x.id !== id); save('todos'); renderBody(); }
  else if (act === 'delEvent') { S.events = S.events.filter(x => x.id !== id); save('events'); renderBody(); }
  else if (act === 'addEvent') {
    const body = $('sheetBody');
    const t = body.querySelector('[data-f="event"] input[name=t]').value.trim();
    const d = body.querySelector('[data-f="event2"] input[name=d]').value;
    const tm = body.querySelector('[data-f="event2"] input[name=tm]').value;
    if (!t) return;
    addEvent(t, d, tm); toast('予定に追加しました'); speak(pick(C().lines.saved));
  }
});
$('sheetBody').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target, kind = f.dataset.f;
  if (kind === 'todo') {
    const v = f.t.value.trim(); if (!v) return;
    addTodo(v); toast('やることに追加しました');
  } else if (kind === 'quick') {
    const v = f.q.value.trim(); if (!v) return;
    const p = parseWhen(v);
    if (p.hasWhen) { addEvent(p.title, p.date, p.time); toast(`予定に追加：${p.time || ''} ${p.title}`.trim()); }
    else { addTodo(v); toast('やることに追加しました'); }
    speak(pick(C().lines.saved));
    const r = f.getBoundingClientRect(); petals(r.left + r.width / 2, r.top, 8);
  } else if (kind === 'event') {
    $('sheetBody').querySelector('[data-act="addEvent"]')?.click();
  }
});

// ===== メニュー =====
const drawer = (on) => { $('drawer').classList.toggle('on', on); $('scrim').classList.toggle('on', on); };
$('menuBtn').onclick = () => drawer(true);
$('scrim').onclick = () => drawer(false);
$('drawer').addEventListener('click', e => {
  const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
  if (act === 'room') { drawer(false); openRoom('mika'); }
  if (act === 'clearChat') { S.chat = []; pushChat({ role: 'ai', char: charId, text: greet(), at: Date.now() }); pushChat({ type: 'space', char: charId, at: Date.now() }); renderChat(); drawer(false); toast('会話をリセットしました'); }
  if (act === 'clearAll') { if (confirm('すべてのデータを消しますか？')) { store.clear(); location.reload(); } }
});

// 画面の向き・サイズ変更でシート位置を整える
addEventListener('resize', () => renderPeek());
})();
