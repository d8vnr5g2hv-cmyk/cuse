// cuse sw.js — オフラインで動かすための Service Worker
// ・アプリ本体（HTML/JS/CSS）は版ごとのキャッシュから出す。ネットが落ちても GitHub が止まっても開ける
// ・新しい版を見つけても勝手には切り替えない。設定の「更新する」を押したときだけ切り替える
//   （GitHub に変なものが置かれても、自分が押すまで読み込まれない）
// ・画像・音・3Dモデルは版をまたいで使い回す（取り直しは設定から）
// ・GAS・天気・漏洩チェックなど外への通信はキャッシュしない（外部のスクリプトは1つも使わない）
const VERSION = '0.13.0';
const CORE = 'cuse-core-' + VERSION;
const MEDIA = 'cuse-media';
const CORE_FILES = [
  './', 'index.html', 'slot.html', 'rhythm.html',
  'style.css', 'app.js', 'data.js', 'voices.js', 'audio.js', 'vault.js', 'kit.js', 'ledger.js', 'security.js', 'service.js', 'money.js', 'food.js', 'game.js', 'slot.js', 'rhythm.js',
  'sched3d.js', 'ba-puppet.js', 'mx-shaders.js', 'rhythm_mika.json', 'manifest.json', 'fonts.css',
  'it_200.woff2', 'it_300.woff2', 'it_400.woff2', 'it_500.woff2', 'it_600.woff2',
  'icon_180.png', 'icon_192.png', 'icon_512.png', 'slot_syms.png',
  'face_hina.png', 'face_hoshino.png', 'face_mari.png', 'face_mika.png', 'face_miyako.png', 'face_yuuka.png',
  'pat_blue.jpg', 'pat_hoshino.jpg', 'pat_mika.jpg', 'chibi_hina.webp', 'chibi_hoshino.webp', 'chibi_yuuka.webp', 'chibi_mika.webp', 'chibi_miyako.webp',
  'three.module.js', 'three.core.js', 'GLTFLoader.js', 'BufferGeometryUtils.js', 'OrbitControls.js', 'SkeletonUtils.js'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CORE);
    // 本体は必ずネットから取り直す（ブラウザのキャッシュを使わない）
    await Promise.all(CORE_FILES.map(async f => {
      const r = await fetch(new Request(f, { cache: 'reload' }));
      if (!r.ok) throw new Error('取得できませんでした: ' + f);
      await c.put(f, r);
    }));
    // 初めて入れたときだけ、すぐ有効にする
    if (!self.registration.active) await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('cuse-core-') && k !== CORE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => {
  const d = e.data || {};
  if (d.type === 'skip') self.skipWaiting();
  if (d.type === 'ver' && e.ports[0]) e.ports[0].postMessage({ version: VERSION });
  if (d.type === 'clearMedia') e.waitUntil(caches.delete(MEDIA).then(() => e.ports[0] && e.ports[0].postMessage({ ok: true })));
});

const isMedia = p => /\.(mp3|mp4|webp|jpg|jpeg|png|glb|json)$/i.test(p);

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;                 // GAS への POST などは素通し
  if (req.headers.has('range')) return;              // 動画の部分読み込みは素通し（iPhone の再生のため）
  const url = new URL(req.url);

  // 外部（GAS・天気・漏洩チェック）はキャッシュせず素通し
  if (url.origin !== location.origin) return;

  // ページを開く：この版の index.html などを出す
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(CORE);
      const name = url.pathname.split('/').pop() || 'index.html';
      return (await c.match(name, { ignoreSearch: true })) || (await c.match('index.html')) || fetch(req);
    })());
    return;
  }

  const name = url.pathname.split('/').pop();
  e.respondWith((async () => {
    const core = await caches.open(CORE);
    const hit = await core.match(name, { ignoreSearch: true });
    if (hit) return hit;
    if (!isMedia(name)) return fetch(req);           // ここに来るのは想定外のファイル。保存はしない
    const media = await caches.open(MEDIA);
    const m = await media.match(name, { ignoreSearch: true });
    if (m) return m;
    const r = await fetch(req);
    if (r.ok && r.status === 200) media.put(name, r.clone());
    return r;
  })());
});
