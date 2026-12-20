// cuse ledger.js — サービス台帳（SERVICE・SECURITY・MONEY が共通で見る）
// ・DICT   : 候補の辞書（予測変換の元。自分の台帳ではない）
// ・台帳   : 実際に使っているサービス。localStorage の cuse.v1.services（秘密は入れない。GASにも送らない）
// ・アイコン: 自分で入れた画像だけ。IndexedDB に小さく圧縮して保存し、バックアップにも入る
// ・pick() : どの画面からでも開く「サービスを選ぶ」シート
(() => {
'use strict';
const KEY = 'cuse.v1.services', DKEY = 'cuse.v1.svcDict';
const { esc, mono } = Kit;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

// ---- カテゴリ ----
const CATS = [
  { k: 'video', label: '動画', c: '#c0466e', bg: '#ffe6ee', svg: '<rect x="3" y="5" width="18" height="13" rx="3"/><path d="M10 9.2l4.6 2.3L10 13.8z"/>' },
  { k: 'music', label: '音楽', c: '#8a5fd6', bg: '#efe8ff', svg: '<path d="M9 17.5V6.5l10-2v11"/><circle cx="6.6" cy="17.6" r="2.4"/><circle cx="16.6" cy="15.6" r="2.4"/>' },
  { k: 'game', label: 'ゲーム', c: '#6a52c8', bg: '#ece8ff', svg: '<rect x="3.5" y="8" width="17" height="9" rx="4.5"/><path d="M8 11v3M6.5 12.5h3M15.5 12h.01M17.5 13.5h.01"/>' },
  { k: 'shop', label: '買い物', c: '#2f8a58', bg: '#e4f5ea', svg: '<path d="M5 8h14l-1.5 11h-11zM9 8a3 3 0 0 1 6 0"/>' },
  { k: 'money', label: 'お金・決済', c: '#b8861c', bg: '#fff3d6', svg: '<rect x="3" y="6" width="18" height="12" rx="3"/><path d="M3 10h18M7 14.5h3"/>' },
  { k: 'ai', label: 'AI・ツール', c: '#3a64b8', bg: '#e8f1ff', svg: '<path d="M12 3l1.8 4.6L18.5 9l-4.7 1.6L12 15l-1.8-4.4L5.5 9l4.7-1.4z"/><path d="M18 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>' },
  { k: 'work', label: '仕事・学び', c: '#2a7a8a', bg: '#e2f4f6', svg: '<path d="M4 6.5l8-3 8 3-8 3z"/><path d="M7 8v5c0 1.6 2.2 3 5 3s5-1.4 5-3V8"/>' },
  { k: 'cloud', label: '通信・クラウド', c: '#4a7ad8', bg: '#eaf1ff', svg: '<path d="M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 11a3.5 3.5 0 0 0 1 7z"/>' },
  { k: 'life', label: '生活', c: '#d0783a', bg: '#fff0e2', svg: '<path d="M4 11l8-6.5 8 6.5v8.5h-5v-5.5h-6v5.5H4z"/>' },
  { k: 'sns', label: 'SNS・連絡', c: '#d0608f', bg: '#ffe9f2', svg: '<path d="M5.5 5h13A2.5 2.5 0 0 1 21 7.5v7a2.5 2.5 0 0 1-2.5 2.5H12l-4.5 3v-3h-2A2.5 2.5 0 0 1 3 14.5v-7A2.5 2.5 0 0 1 5.5 5z"/>' },
  { k: 'other', label: 'その他', c: '#6b7290', bg: '#eef0f6', svg: '<circle cx="6.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="17.5" cy="12" r="1.6"/>' },
];
const cat = k => CATS.find(c => c.k === k) || CATS[CATS.length - 1];
const catIcon = (k, size = 16) => { const c = cat(k); return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${c.c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${c.svg}</svg>`; };

// ---- 候補の辞書（名前｜よみ｜カテゴリ｜種類） 種類: s=サブスク f=無料 o=買い切り ----
const DICT0 = `Netflix|ねっとふりっくす|video|s
Amazon プライム|あまぞんぷらいむ|shop|s
Amazon|あまぞん|shop|f
Prime Video|ぷらいむびでお|video|s
YouTube Premium|ゆーちゅーぶぷれみあむ|video|s
YouTube|ゆーちゅーぶ|video|f
Disney+|でぃずにーぷらす|video|s
U-NEXT|ゆーねくすと|video|s
Hulu|ふーる|video|s
ABEMA|あべま|video|s
DMM TV|でぃーえむえむてぃーびー|video|s
dアニメストア|でぃーあにめすとあ|video|s
Lemino|れみの|video|s
TVer|てぃーばー|video|f
ニコニコ|にこにこ|video|s
Spotify|すぽてぃふぁい|music|s
Apple Music|あっぷるみゅーじっく|music|s
Amazon Music|あまぞんみゅーじっく|music|s
LINE MUSIC|らいんみゅーじっく|music|s
YouTube Music|ゆーちゅーぶみゅーじっく|music|s
AWA|あわ|music|s
PlayStation Plus|ぷれいすてーしょんぷらす|game|s
Nintendo Switch Online|にんてんどーすいっちおんらいん|game|s
Xbox Game Pass|えっくすぼっくすげーむぱす|game|s
Steam|すちーむ|game|f
ブルーアーカイブ|ぶるーあーかいぶ|game|f
ブロスタ|ぶろすた|game|f
鳴潮|めいちょう|game|f
楽天市場|らくてんいちば|shop|f
楽天プレミアム|らくてんぷれみあむ|shop|s
Yahoo!ショッピング|やふーしょっぴんぐ|shop|f
メルカリ|めるかり|shop|f
ZOZOTOWN|ぞぞたうん|shop|f
Uber Eats|うーばーいーつ|life|f
出前館|でまえかん|life|f
Wolt|うぉると|life|f
PayPay|ぺいぺい|money|f
楽天ペイ|らくてんぺい|money|f
d払い|でぃーばらい|money|f
au PAY|えーゆーぺい|money|f
メルペイ|めるぺい|money|f
Suica|すいか|money|f
ICOCA|いこか|money|f
楽天銀行|らくてんぎんこう|money|f
住信SBIネット銀行|すみしんえすびーあいねっとぎんこう|money|f
PayPay銀行|ぺいぺいぎんこう|money|f
ゆうちょ銀行|ゆうちょぎんこう|money|f
三井住友銀行|みついすみともぎんこう|money|f
三菱UFJ銀行|みつびしゆーえふじぇいぎんこう|money|f
みずほ銀行|みずほぎんこう|money|f
りそな銀行|りそなぎんこう|money|f
SBI証券|えすびーあいしょうけん|money|f
楽天証券|らくてんしょうけん|money|f
マネーフォワード|まねーふぉわーど|money|s
ChatGPT Plus|ちゃっとじーぴーてぃーぷらす|ai|s
Claude|くろーど|ai|s
Gemini|じぇみに|ai|s
Midjourney|みっどじゃーにー|ai|s
Canva|きゃんば|ai|s
Notion|のーしょん|ai|s
Adobe Creative Cloud|あどびくりえいてぃぶくらうど|ai|s
Microsoft 365|まいくろそふとさんろくご|work|s
Google Workspace|ぐーぐるわーくすぺーす|work|s
Duolingo|でゅおりんご|work|s
Udemy|ゆーでみー|work|o
Kindle Unlimited|きんどるあんりみてっど|work|s
Audible|おーでぃぶる|work|s
GitHub|ぎっとはぶ|work|f
GitHub Copilot|ぎっとはぶこぱいろっと|ai|s
iCloud+|あいくらうどぷらす|cloud|s
Google One|ぐーぐるわん|cloud|s
Dropbox|どろっぷぼっくす|cloud|s
Apple ID|あっぷるあいでぃー|cloud|f
Google（Gmail）|ぐーぐるじーめーる|cloud|f
Yahoo! JAPAN|やふーじゃぱん|cloud|f
LYPプレミアム|えるわいぴーぷれみあむ|cloud|s
docomo|どこも|cloud|s
au|えーゆー|cloud|s
SoftBank|そふとばんく|cloud|s
楽天モバイル|らくてんもばいる|cloud|s
ahamo|あはも|cloud|s
povo|ぽゔぉ|cloud|s
LINEMO|らいんも|cloud|s
光回線|ひかりかいせん|cloud|s
電気|でんき|life|s
ガス|がす|life|s
水道|すいどう|life|s
家賃|やちん|life|s
NHK|えぬえいちけー|life|s
ジム|じむ|life|s
chocoZAP|ちょこざっぷ|life|s
Amazon Kindle|あまぞんきんどる|work|o
ピッコマ|ぴっこま|work|f
少年ジャンプ+|しょうねんじゃんぷぷらす|work|s
LINE|らいん|sns|f
X（Twitter）|えっくすついったー|sns|f
Instagram|いんすたぐらむ|sns|f
TikTok|てぃっくとっく|sns|f
Discord|でぃすこーど|sns|f
Discord Nitro|でぃすこーどないとろ|sns|s
Threads|すれっず|sns|f`;
const KIND = { s: 'sub', f: 'free', o: 'once' };
const DICT = DICT0.split('\n').map(l => { const [name, yomi, c, k] = l.split('|'); return { name, yomi, cat: c, kind: KIND[k] }; });

// ---- 予測変換のための正規化（カタカナ→ひらがな・小文字・空白なし） ----
const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[\u30a1-\u30f6]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60)).replace(/[\s・\-_.!！()（）+＋]/g, '');
const hit = (e, q) => { const n = norm(q); if (!n) return 0; const a = norm(e.name), b = norm(e.yomi); if (a === n || b === n) return 3; if (a.startsWith(n) || b.startsWith(n)) return 2; if (a.includes(n) || b.includes(n)) return 1; return 0; };

// ---- 台帳 ----
let LIST = null;
const load = () => { if (!LIST) { try { LIST = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { LIST = []; } } return LIST; };
const subs = new Set();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(LIST)); } catch (e) {} subs.forEach(f => { try { f(); } catch (e) {} }); };
const myDict = () => { try { return JSON.parse(localStorage.getItem(DKEY) || '[]'); } catch (e) { return []; } };
const learn = e => { const d = myDict(); if (!d.some(x => norm(x.name) === norm(e.name)) && !DICT.some(x => norm(x.name) === norm(e.name))) { d.push({ name: e.name, yomi: e.yomi || '', cat: e.cat, kind: e.kind }); localStorage.setItem(DKEY, JSON.stringify(d)); } };

const PER_MONTH = { month: 1, year: 1 / 12, week: 52 / 12 };
const monthly = s => s.kind === 'sub' && s.price ? Math.round(s.price * (PER_MONTH[s.cycle || 'month'] || 1)) : 0;
const addCycle = (d, cyc) => { const x = new Date(d); if (cyc === 'year') x.setFullYear(x.getFullYear() + 1); else if (cyc === 'week') x.setDate(x.getDate() + 7); else { const day = x.getDate(); x.setMonth(x.getMonth() + 1); if (x.getDate() !== day) x.setDate(0); } return x; };
// 次の更新日を今日以降に進める
const rollNext = s => {
  if (!s.next || s.kind !== 'sub') return s.next || '';
  let d = parse(s.next); const t = parse(ymd(new Date()));
  let n = 0; while (d < t && n++ < 600) d = addCycle(d, s.cycle);
  return ymd(d);
};
// 解約してから浮いたお金（解約した時点で1回分）
const saved = s => {
  if (s.status !== 'cancelled' || !s.cancelMonthly) return 0;
  const days = Math.max(0, (Date.now() - (s.cancelledAt || Date.now())) / 864e5);
  if (s.cancelCycle === 'year') return Math.round(s.cancelMonthly * 12) * (Math.floor(days / 365) + 1);
  return s.cancelMonthly * (Math.floor(days / 30.44) + 1);
};

const Ledger = {
  CATS, cat, catIcon, DICT, norm, monthly, saved, rollNext,
  all: () => load().slice(),
  active: () => load().filter(s => s.status !== 'cancelled'),
  get: id => load().find(s => s.id === id) || null,
  byName: name => load().find(s => norm(s.name) === norm(name)) || null,
  onChange: f => { subs.add(f); return () => subs.delete(f); },
  create(p) {
    const s = { id: uid(), name: p.name.trim(), yomi: p.yomi || '', cat: p.cat || 'other', kind: p.kind || 'free', price: p.price || 0, cycle: p.cycle || 'month', next: p.next || '', pay: p.pay || '', url: p.url || '', cancelUrl: p.cancelUrl || '', note: '', freq: p.freq || '', checks: {}, status: 'active', created: Date.now(), picked: Date.now(), icon: 0, hasLogin: false };
    load().push(s); save(); learn(s); return s;
  },
  // 名前で探し、なければ辞書を見て作る（SECURITY の既存データの移行用）
  ensure(name) {
    const have = Ledger.byName(name); if (have) return have;
    const d = DICT.find(x => norm(x.name) === norm(name)) || myDict().find(x => norm(x.name) === norm(name));
    return Ledger.create(d ? { name: d.name, yomi: d.yomi, cat: d.cat, kind: d.kind } : { name });
  },
  update(id, patch) { const s = Ledger.get(id); if (!s) return null; Object.assign(s, patch); if (s.kind === 'sub') s.next = rollNext(s); save(); return s; },
  touch(id) { const s = Ledger.get(id); if (s) { s.picked = Date.now(); save(); } },
  cancel(id) { const s = Ledger.get(id); if (!s) return; s.cancelMonthly = monthly(s); s.cancelCycle = s.cycle; s.status = 'cancelled'; s.cancelledAt = Date.now(); save(); },
  restore(id) { const s = Ledger.get(id); if (!s) return; s.status = 'active'; delete s.cancelledAt; delete s.cancelMonthly; save(); },
  remove(id) { LIST = load().filter(s => s.id !== id); save(); delImg('svc:' + id); },
  totalSaved: () => load().reduce((a, s) => a + saved(s), 0),
  // MONEY 用：今あるサブスク
  subs: () => Ledger.active().filter(s => s.kind === 'sub').map(s => ({ ...s, next: rollNext(s), monthly: monthly(s) })),
  search(q) {
    const mine = load().map(s => ({ s, h: hit(s, q) })).filter(x => x.h).sort((a, b) => b.h - a.h || (b.s.picked || 0) - (a.s.picked || 0)).map(x => x.s);
    const have = new Set(load().map(s => norm(s.name)));
    const dict = [...myDict(), ...DICT].filter(e => !have.has(norm(e.name))).map(e => ({ e, h: hit(e, q) })).filter(x => x.h).sort((a, b) => b.h - a.h || a.e.name.length - b.e.name.length).slice(0, 8).map(x => x.e);
    return { mine, dict };
  },
};

// ---- アイコン画像（IndexedDB） ----
let dbP = null;
const db = () => dbP || (dbP = new Promise((res, rej) => { const r = indexedDB.open('cuse-img', 1); r.onupgradeneeded = () => r.result.createObjectStore('img'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('img', mode), st = t.objectStore('img'); const out = fn(st); t.oncomplete = () => res(out && out.result); t.onerror = () => rej(t.error); }); };
const putImg = (k, blob) => tx('readwrite', st => st.put(blob, k));
const getImg = k => tx('readonly', st => st.get(k));
const delImg = k => tx('readwrite', st => st.delete(k)).catch(() => {});
const urls = new Map();
const iconURL = async s => {
  if (!s.icon) return null;
  const k = s.id + ':' + s.icon; if (urls.has(k)) return urls.get(k);
  const b = await getImg('svc:' + s.id).catch(() => null); if (!b) return null;
  const u = URL.createObjectURL(b); urls.set(k, u); return u;
};
// 画像を正方形に切り抜いて 160px の webp にする（sx,sy,sw は元画像の中の範囲）
const toIcon = async (src, crop) => {
  const bmp = src instanceof ImageBitmap ? src : await createImageBitmap(src);
  const n = 160, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  const s = crop ? crop.s : Math.min(bmp.width, bmp.height), x = crop ? crop.x : (bmp.width - s) / 2, y = crop ? crop.y : (bmp.height - s) / 2;
  g.drawImage(bmp, x, y, s, s, 0, 0, n, n);
  return new Promise(r => c.toBlob(r, 'image/webp', 0.86));
};
Ledger.setIcon = async (id, blob) => { await putImg('svc:' + id, blob); Ledger.update(id, { icon: Date.now() }); };
Ledger.clearIcon = async id => { await delImg('svc:' + id); Ledger.update(id, { icon: 0 }); };
Ledger.toIcon = toIcon;
// 画像がなければ「頭文字＋カテゴリの色」。あとから hydrate() で画像に差し替える
Ledger.iconHTML = (s, size = 40) => {
  if (!s) return `<i class="lg-ic" style="--sz:${size}px;background:#cfd3e2">?</i>`;
  const m = mono(s.name), c = cat(s.cat);
  return `<i class="lg-ic" data-lg="${s.id}" data-v="${s.icon || 0}" style="--sz:${size}px;background:linear-gradient(145deg,${c.c},${m.color})">${esc(m.ch)}</i>`;
};
Ledger.hydrate = root => {
  (root || document).querySelectorAll('.lg-ic[data-lg]').forEach(async el => {
    if (el.dataset.v === '0' || el.dataset.done === el.dataset.v) return;
    const s = Ledger.get(el.dataset.lg); if (!s) return;
    const u = await iconURL(s); if (u) { el.style.background = `center/cover url(${u})`; el.textContent = ''; el.classList.add('img'); el.dataset.done = el.dataset.v; }
  });
};
// バックアップに画像も入れる
Backup.addProvider({
  name: 'img',
  async dump() {
    const out = {}; const d = await db();
    await new Promise((res, rej) => { const t = d.transaction('img', 'readonly'); const r = t.objectStore('img').openCursor(); r.onsuccess = async () => { const c = r.result; if (!c) return; out[c.key] = c.value; c.continue(); }; t.oncomplete = res; t.onerror = () => rej(t.error); });
    const res = {};
    for (const [k, b] of Object.entries(out)) res[k] = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
    return res;
  },
  async restore(data) {
    await tx('readwrite', st => st.clear());
    for (const [k, u] of Object.entries(data || {})) { const b = await (await fetch(u)).blob(); await putImg(k, b); }
  }
});

const fileOnce = () => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => res(i.files[0] || null); i.click(); });
// ---- 写真（FOOD など）：長い辺を maxW に縮めて webp で保存。キーは ph:xxxx ----
const toPhoto = async (file, maxW = 720) => {
  const bmp = await createImageBitmap(file), k = Math.min(1, maxW / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/webp', 0.82));
};
const purls = new Map();
Ledger.putPhoto = async (file, maxW) => { const key = 'ph:' + uid(); await putImg(key, await toPhoto(file, maxW)); return key; };
Ledger.delPhoto = key => { if (key) { delImg(key); const u = purls.get(key); if (u) { URL.revokeObjectURL(u); purls.delete(key); } } };
Ledger.photoURL = async key => { if (!key) return null; if (purls.has(key)) return purls.get(key); const b = await getImg(key).catch(() => null); if (!b) return null; const u = URL.createObjectURL(b); purls.set(key, u); return u; };
Ledger.pickPhoto = async maxW => { const f = await fileOnce(); return f ? Ledger.putPhoto(f, maxW) : null; };
// <i data-ph="ph:xxx"> を画像に差し替える
Ledger.hydratePhotos = root => (root || document).querySelectorAll('[data-ph]').forEach(async el => { const k = el.dataset.ph; if (!k || el.dataset.phd === k) return; const u = await Ledger.photoURL(k); if (u) { el.style.backgroundImage = `url(${u})`; el.classList.add('has'); el.dataset.phd = k; } });

// ---- アイコンを選ぶ（写真から／スクショからタップで切り抜く） ----
Ledger.pickIconPhoto = async id => { const f = await fileOnce(); if (!f) return false; await Ledger.setIcon(id, await toIcon(f)); return true; };
// スクショ1枚で何個も：アイコンをタップ → 切り抜き → 次のサービスへ
Ledger.iconFromShot = async (ids, onDone) => {
  const f = await fileOnce(); if (!f) return;
  const bmp = await createImageBitmap(f), url = URL.createObjectURL(f);
  let i = 0, size = 0.155;
  const sh = Kit.sheet(`<div class="es-h"><span class="lbl en">ICONS</span><b id="isT"></b></div>
    <p class="sc-note" id="isN"></p>
    <div class="is-wrap" id="isW"><img src="${url}" alt="スクリーンショット" id="isImg"><i class="is-box" id="isBox" hidden></i></div>
    <div class="field"><span>切り抜く大きさ</span><input type="range" id="isR" min="8" max="30" value="15.5"></div>
    <div class="row2"><button class="btn ghost" id="isSkip">このサービスは飛ばす</button><button class="btn" id="isOk" disabled>これにする</button></div>`, { cls: 'tall', onClose: () => { URL.revokeObjectURL(url); onDone && onDone(); } });
  const q = s => sh.el.querySelector(s); let pt = null;
  const head = () => { const s = Ledger.get(ids[i]); q('#isT').innerHTML = `${esc(s.name)} のアイコン（${i + 1}/${ids.length}）`; q('#isN').textContent = 'スクショの中の、このサービスのアイコンをタップしてください'; pt = null; q('#isBox').hidden = true; q('#isOk').disabled = true; };
  const box = () => { if (!pt) return; const im = q('#isImg'), k = im.clientWidth / bmp.width, s = bmp.width * size; const b = q('#isBox'); b.hidden = false; b.style.width = b.style.height = s * k + 'px'; b.style.left = (pt.x - s / 2) * k + 'px'; b.style.top = (pt.y - s / 2) * k + 'px'; };
  q('#isImg').onclick = e => { const r = e.target.getBoundingClientRect(), k = bmp.width / r.width; pt = { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }; box(); q('#isOk').disabled = false; };
  q('#isR').oninput = e => { size = e.target.value / 100; box(); };
  const next = () => { i++; if (i >= ids.length) { toastIt('アイコンを入れ終わりました'); sh.close(); } else head(); };
  q('#isSkip').onclick = next;
  q('#isOk').onclick = async () => { const s = bmp.width * size; await Ledger.setIcon(ids[i], await toIcon(bmp, { x: Math.max(0, pt.x - s / 2), y: Math.max(0, pt.y - s / 2), s })); Kit.success(); next(); };
  head();
};
const toastIt = t => window.CUSE && CUSE.toast(t);

// ---- サービスを選ぶシート ----
Ledger.pick = ({ title = 'サービスを選ぶ', only } = {}) => new Promise(res => {
  let done = false, q = '';
  const sh = Kit.sheet(`<div class="es-h"><span class="lbl en">SERVICE</span><b>${esc(title)}</b></div>
    <input class="sx-q pk-q" id="pkQ" type="search" placeholder="名前やよみで探す（例：ね → Netflix）" autocomplete="off" autocapitalize="off" spellcheck="false">
    <div id="pkBody"></div>`, { cls: 'tall', onClose: () => { if (!done) res(null); } });
  const body = sh.el.querySelector('#pkBody');
  const tile = s => `<button class="pk-t" data-id="${s.id}">${Ledger.iconHTML(s, 48)}<small>${esc(s.name)}</small></button>`;
  const draw = () => {
    const act = Ledger.active().filter(s => !only || only(s));
    if (!q.trim()) {
      const recent = act.slice().sort((a, b) => (b.picked || 0) - (a.picked || 0)).slice(0, 8);
      body.innerHTML = (act.length ? `<div class="pk-h">最近使ったもの</div><div class="pk-g">${recent.map(tile).join('')}</div>
        ${CATS.map(c => { const l = act.filter(s => s.cat === c.k); return l.length ? `<div class="pk-h">${catIcon(c.k, 14)}${c.label}</div><div class="pk-g">${l.map(tile).join('')}</div>` : ''; }).join('')}`
        : '<p class="sx-empty">まだ自分の台帳にサービスがありません。上で名前を入れると候補が出ます</p>');
    } else {
      const r = Ledger.search(q), mine = r.mine.filter(s => s.status !== 'cancelled' && (!only || only(s)));
      body.innerHTML = `${mine.length ? `<div class="pk-h">自分の台帳</div><div class="pk-g">${mine.map(tile).join('')}</div>` : ''}
        ${r.dict.length ? `<div class="pk-h">候補</div>${r.dict.map((e, i) => `<button class="pk-d" data-d="${i}"><span class="pk-dc" style="background:${cat(e.cat).bg}">${catIcon(e.cat, 18)}</span><span class="t"><b>${esc(e.name)}</b><small>${cat(e.cat).label} ・ ${{ sub: 'サブスク', free: '無料', once: '買い切り' }[e.kind]}</small></span><em>追加</em></button>`).join('')}` : ''}
        <button class="pk-new" data-new="1">＋「${esc(q.trim())}」を新しく作る</button>`;
      body._dict = r.dict;
    }
    Ledger.hydrate(body);
  };
  const choose = s => { done = true; Ledger.touch(s.id); res(s); sh.close(); };
  body.onclick = e => {
    const t = e.target.closest('.pk-t'); if (t) return choose(Ledger.get(t.dataset.id));
    const d = e.target.closest('.pk-d'); if (d) { const x = body._dict[+d.dataset.d]; return choose(Ledger.byName(x.name) || Ledger.create({ name: x.name, yomi: x.yomi, cat: x.cat, kind: x.kind })); }
    if (e.target.closest('.pk-new')) { const name = q.trim(); if (name) choose(Ledger.byName(name) || Ledger.create({ name })); }
  };
  const inp = sh.el.querySelector('#pkQ');
  inp.oninput = () => { q = inp.value; draw(); };
  inp.onkeydown = e => { if (e.key === 'Enter') { const f = body.querySelector('.pk-t,.pk-d,.pk-new'); f && f.click(); } };
  draw(); setTimeout(() => inp.focus(), 380);
});

window.Ledger = Ledger;
})();
