// cuse vault.js — 端末の中だけで完結する金庫と、暗号化バックアップ
// ・中身は AES-GCM(256bit) で暗号化して保存する。鍵（DEK）は保存しない
// ・DEK は「マスターパスワード（PBKDF2 60万回）」か「パスキー（WebAuthn PRF）」で包んで保存する
// ・開いている間だけメモリに平文を持ち、90秒さわらない／画面から離れると自動で閉じる
// ・中身を外部（GAS・Claude）へ送らないよう、送信前に Vault.leaks() で検査する
(() => {
'use strict';
const META = 'cuse.vault.meta', DATA = 'cuse.vault.data', FAIL = 'cuse.vault.fail';
const ITER = 600000, IDLE_MS = 90 * 1000;
const enc = new TextEncoder(), dec = new TextDecoder();
const C = crypto.subtle;

// ---- 小道具 ----
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
const b64 = u => { u = new Uint8Array(u); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64url = u => b64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const readJ = k => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } };
const writeJ = (k, v) => localStorage.setItem(k, JSON.stringify(v));

const pwKey = async (pw, salt, iter = ITER) => {
  const base = await C.importKey('raw', enc.encode(pw.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return C.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
};
const prfKey = async (secret, salt) => {
  const base = await C.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return C.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('cuse-vault-kek') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
};
const seal = async (key, bytes, aad) => { const iv = rnd(12); const ct = await C.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, bytes); return { iv: b64(iv), ct: b64(ct) }; };
const open = async (key, box, aad) => new Uint8Array(await C.decrypt({ name: 'AES-GCM', iv: unb64(box.iv), additionalData: aad }, key, unb64(box.ct)));
const AAD_WRAP = enc.encode('cuse.vault.dek.v1'), AAD_DATA = enc.encode('cuse.vault.data.v1');

// ---- 状態（クロージャの中だけ） ----
let dekRaw = null, dek = null, plain = null, idleT = 0, lastT = 0;
const lockFns = new Set();
const EMPTY = () => ({ v: 1, items: [], codes: [], emails: [] });

const setDek = async raw => { dekRaw = raw; dek = await C.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']); };
const loadData = async () => { const box = readJ(DATA); plain = box ? JSON.parse(dec.decode(await open(dek, box, AAD_DATA))) : EMPTY(); };
const saveData = async () => { writeJ(DATA, await seal(dek, enc.encode(JSON.stringify(plain)), AAD_DATA)); };
const touch = () => { clearTimeout(idleT); lastT = Date.now(); if (dek) idleT = setTimeout(() => lock('idle'), IDLE_MS); };
const lock = (why = 'manual') => {
  clearTimeout(idleT);
  if (dekRaw) dekRaw.fill(0);
  const was = !!dek; dekRaw = null; dek = null; plain = null;
  if (was) lockFns.forEach(f => { try { f(why); } catch (e) {} });
};
// 画面から離れたら即ロック
document.addEventListener('visibilitychange', () => { if (document.hidden) lock('hidden'); });
addEventListener('pagehide', () => lock('hidden'));
['pointerdown', 'keydown', 'input'].forEach(t => addEventListener(t, () => { if (dek) touch(); }, { passive: true, capture: true }));

// ---- 失敗回数による待ち時間（5回目から 30秒→1分→2分…） ----
const failWait = () => { const f = readJ(FAIL) || { n: 0, until: 0 }; return Math.max(0, f.until - Date.now()); };
const failHit = () => { const f = readJ(FAIL) || { n: 0, until: 0 }; f.n++; if (f.n >= 5) f.until = Date.now() + 30000 * 2 ** Math.min(6, f.n - 5); writeJ(FAIL, f); };
const failReset = () => localStorage.removeItem(FAIL);

const pkSupported = () => !!(window.PublicKeyCredential && navigator.credentials && window.isSecureContext);
const prfOf = cred => { const r = cred.getClientExtensionResults ? cred.getClientExtensionResults() : {}; return r.prf || {}; };
const pkGetSecret = async meta => {
  const cred = await navigator.credentials.get({ publicKey: {
    challenge: rnd(32), rpId: location.hostname, userVerification: 'required', timeout: 60000,
    allowCredentials: [{ type: 'public-key', id: unb64(meta.pk.credId) }],
    extensions: { prf: { eval: { first: unb64(meta.pk.prfSalt) } } }
  } });
  const first = prfOf(cred).results?.first;
  if (!first) throw new Error('この端末のパスキーは鍵の取り出し（PRF）に対応していません');
  return new Uint8Array(first);
};

const Vault = {
  // 'none'（未作成）| 'locked' | 'open'
  state: () => dek ? 'open' : (readJ(META) ? 'locked' : 'none'),
  hasPasskey: () => !!readJ(META)?.pk,
  pkSupported,
  waitMs: failWait,
  onLock: f => { lockFns.add(f); return () => lockFns.delete(f); },
  lock: () => lock('manual'),
  touch,
  idleLeft: () => dek ? Math.max(0, IDLE_MS - (Date.now() - lastT)) : 0,

  async setup(pw) {
    if (readJ(META)) throw new Error('金庫はもう作られています');
    if (!pw || pw.length < 10) throw new Error('マスターパスワードは10文字以上にしてください');
    const raw = rnd(32), salt = rnd(16);
    const wrapPw = await seal(await pwKey(pw, salt), raw, AAD_WRAP);
    writeJ(META, { v: 1, kdf: { salt: b64(salt), iter: ITER }, wrapPw, pk: null, created: Date.now() });
    await setDek(raw); plain = EMPTY(); await saveData(); touch();
  },
  async unlockPw(pw) {
    const meta = readJ(META); if (!meta) throw new Error('金庫がありません');
    const w = failWait(); if (w) throw new Error(`入力ミスが続いたので、${Math.ceil(w / 1000)}秒待ってください`);
    try {
      const raw = await open(await pwKey(pw, unb64(meta.kdf.salt), meta.kdf.iter), meta.wrapPw, AAD_WRAP);
      await setDek(raw); await loadData(); failReset(); touch();
    } catch (e) { lock('fail'); failHit(); throw new Error('パスワードが違います'); }
  },
  async unlockPasskey() {
    const meta = readJ(META); if (!meta?.pk) throw new Error('パスキーが登録されていません');
    const secret = await pkGetSecret(meta);
    const raw = await open(await prfKey(secret, unb64(meta.pk.prfSalt)), meta.pk.wrap, AAD_WRAP);
    secret.fill(0); await setDek(raw); await loadData(); failReset(); touch();
  },
  // 開いている状態でパスキーを追加（Face ID で開けるようにする）
  async addPasskey() {
    if (!dek) throw new Error('先に金庫を開いてください');
    if (!pkSupported()) throw new Error('この環境はパスキーに対応していません');
    const meta = readJ(META), prfSalt = rnd(32);
    const cred = await navigator.credentials.create({ publicKey: {
      challenge: rnd(32), rp: { name: 'cuse', id: location.hostname },
      user: { id: rnd(16), name: 'cuse-vault', displayName: 'cuse 金庫' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      timeout: 60000, extensions: { prf: { eval: { first: prfSalt } } }
    } });
    const p = prfOf(cred);
    if (p.enabled === false) throw new Error('このパスキーは鍵の取り出し（PRF）に対応していません。パスワードで使ってください');
    meta.pk = { credId: b64(cred.rawId), prfSalt: b64(prfSalt), wrap: null };
    let secret = p.results?.first ? new Uint8Array(p.results.first) : await pkGetSecret(meta);
    meta.pk.wrap = await seal(await prfKey(secret, prfSalt), dekRaw, AAD_WRAP);
    secret.fill(0); writeJ(META, meta); touch();
  },
  removePasskey() { const meta = readJ(META); if (meta) { meta.pk = null; writeJ(META, meta); } },
  async changePassword(oldPw, newPw) {
    if (!newPw || newPw.length < 10) throw new Error('新しいパスワードは10文字以上にしてください');
    const meta = readJ(META);
    const raw = await open(await pwKey(oldPw, unb64(meta.kdf.salt), meta.kdf.iter), meta.wrapPw, AAD_WRAP).catch(() => { throw new Error('今のパスワードが違います'); });
    const salt = rnd(16);
    meta.kdf = { salt: b64(salt), iter: ITER }; meta.wrapPw = await seal(await pwKey(newPw, salt), raw, AAD_WRAP);
    raw.fill(0); writeJ(META, meta);
  },
  // 中身を読む（コピーを渡す）／書き換える
  read() { if (!plain) throw new Error('金庫が閉じています'); touch(); return JSON.parse(JSON.stringify(plain)); },
  async write(mut) { if (!plain) throw new Error('金庫が閉じています'); const next = JSON.parse(JSON.stringify(plain)); mut(next); plain = next; await saveData(); touch(); },
  // 金庫を丸ごと消す（SECURITY の「金庫をリセット」から）
  destroy() { lock('reset'); [META, DATA, FAIL].forEach(k => localStorage.removeItem(k)); },
  // 外部へ送る文字列に、金庫の秘密が混ざっていないか調べる（開いているときだけ中身と照合）
  leaks(str) {
    if (typeof str !== 'string') str = JSON.stringify(str);
    if (str.includes('cuse.vault') || str.includes('"wrapPw"')) return true;
    if (!plain) return false;
    const secrets = [];
    plain.items.forEach(x => { if (x.pw) secrets.push(x.pw); if (x.totp) secrets.push(x.totp); if (x.note) secrets.push(x.note); });
    plain.codes.forEach(x => (x.list || []).forEach(c => secrets.push(c)));
    return secrets.some(s => typeof s === 'string' && s.length >= 4 && str.includes(s));
  },
  // HIBP（k-匿名）：SHA-1 の先頭5文字だけを送り、何回漏れたかを返す
  async pwnedCount(pw) {
    const h = [...new Uint8Array(await C.digest('SHA-1', enc.encode(pw)))].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    const r = await fetch('https://api.pwnedpasswords.com/range/' + h.slice(0, 5), { headers: { 'Add-Padding': 'true' }, cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error('漏洩チェックにつながりませんでした');
    const line = (await r.text()).split('\n').find(l => l.startsWith(h.slice(5)));
    return line ? parseInt(line.split(':')[1], 10) || 0 : 0;
  },
  // 強いパスワードを作る（記号あり・紛らわしい文字なし）
  generate(len = 20) {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789', S = '!#$%&*+-=?@_';
    const all = A + S; let out;
    do { out = [...rnd(len)].map(b => all[b % all.length]).join(''); } while (!/[A-Z]/.test(out) || !/[a-z]/.test(out) || !/\d/.test(out) || !/[!#$%&*+\-=?@_]/.test(out));
    return out;
  }
};

// ---- 暗号化バックアップ（cuse のデータを全部） ----
// providers: IndexedDB の画像など、あとから増える保存先をここに足す（{ name, dump(), restore(data) }）
const providers = [];
const Backup = {
  addProvider: p => providers.push(p),
  async export(pw) {
    if (!pw || pw.length < 10) throw new Error('バックアップのパスワードは10文字以上にしてください');
    const ls = {};
    Object.keys(localStorage).filter(k => k.startsWith('cuse.') && k !== FAIL).forEach(k => { ls[k] = localStorage.getItem(k); });
    const extra = {};
    for (const p of providers) extra[p.name] = await p.dump();
    const body = enc.encode(JSON.stringify({ app: 'cuse', ver: typeof CUSE_VERSION !== 'undefined' ? CUSE_VERSION : '', at: Date.now(), ls, extra }));
    const salt = rnd(16), key = await pwKey(pw, salt), box = await seal(key, body, enc.encode('cuse.backup.v1'));
    const d = new Date(), stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const file = new File([JSON.stringify({ cusebak: 1, kdf: { salt: b64(salt), iter: ITER }, ...box })], `cuse-backup-${stamp}.json`, { type: 'application/json' });
    localStorage.setItem('cuse.v1.lastBackup', JSON.stringify(Date.now()));
    return file;
  },
  // 共有シート（ファイルに保存）→ だめならダウンロード
  async save(file) {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'cuse バックアップ' }); return 'share'; }
      catch (e) { if (e.name === 'AbortError') throw new Error('保存をやめました'); }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); return 'download';
  },
  async peek(file, pw) {
    let j; try { j = JSON.parse(await file.text()); } catch (e) { throw new Error('cuse のバックアップファイルではありません'); }
    if (!j || j.cusebak !== 1) throw new Error('cuse のバックアップファイルではありません');
    let body;
    try { body = await open(await pwKey(pw, unb64(j.kdf.salt), j.kdf.iter), j, enc.encode('cuse.backup.v1')); }
    catch (e) { throw new Error('パスワードが違うか、ファイルが壊れています'); }
    const data = JSON.parse(dec.decode(body));
    if (data.app !== 'cuse') throw new Error('cuse のバックアップファイルではありません');
    return data;
  },
  async restore(data) {
    lock('restore');
    Object.keys(localStorage).filter(k => k.startsWith('cuse.')).forEach(k => localStorage.removeItem(k));
    Object.entries(data.ls || {}).forEach(([k, v]) => { if (k.startsWith('cuse.')) localStorage.setItem(k, v); });
    for (const p of providers) if (data.extra && p.name in data.extra) await p.restore(data.extra[p.name]);
  }
};

Object.defineProperty(window, 'Vault', { value: Object.freeze(Vault), writable: false, configurable: false });
Object.defineProperty(window, 'Backup', { value: Object.freeze(Backup), writable: false, configurable: false });
})();
