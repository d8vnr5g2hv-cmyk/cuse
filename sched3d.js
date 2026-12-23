// ============================================================
// cuse — 今日のスケジュールの3Dステージ
// 当番の子を1人だけ呼び出して、いまの予定に合わせた場面で過ごしてもらう
// 生徒の3D表示：ba-puppet.js（ba-motion-swap / MIT）、家具：KayKit Furniture Bits（CC0）
// ============================================================
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { preparePuppet, playOn, stepPuppet, disposePuppet, mxSharedUniforms, updateMxLightDirection, outlineUniforms } from "./ba-puppet.js";

const FS = 0.42;                 // 家具の縮尺
const R = 1.6;                   // 部屋の半分の広さ
let renderer, scene, camera, controls, hemi, sun, lamp, screenLight, world, roomG, canvasEl, clock;
let running = false, cur = null, puppet = null, holder = null, fx = [], mode = null, wander = null;
let FURN = null;
const GLB = {};
const MODEL_CACHE = "cuse-models-v1";

/* ---------- 読み込み ---------- */
async function fetchBuf(url) {
  try { const c = await caches.open(MODEL_CACHE), hit = await c.match(url); if (hit) return hit.arrayBuffer(); } catch (e) {}
  const res = await fetch(url); if (!res.ok) throw new Error(url + " " + res.status);
  try { const c = await caches.open(MODEL_CACHE); await c.put(url, res.clone()); } catch (e) {}
  return res.arrayBuffer();
}
// 画像は data: で読む（通信制限の下でも白くならないように）
const parse = (buf) => { const l = new GLTFLoader(); l.register((parser) => ({ name: "INLINE_IMAGES", beforeRoot() { const cache = {}; parser.loadImageSource = (i) => (cache[i] ||= (async () => { const d = parser.json.images[i], u8 = new Uint8Array(await parser.getDependency("bufferView", d.bufferView)); let s = ""; for (let k = 0; k < u8.length; k += 8192) s += String.fromCharCode.apply(null, u8.subarray(k, k + 8192)); const im = new Image(); await new Promise((y, n) => { im.onload = y; im.onerror = () => n(new Error("画像 " + i)); im.src = `data:${d.mimeType || "image/png"};base64,${btoa(s)}`; }); const t = new THREE.Texture(im); t.needsUpdate = true; return t; })()).then((t) => { const c = t.clone(); c.needsUpdate = true; return c; }); return null; } })); return l.parseAsync(buf, ""); };
async function loadFurniture() {
  if (FURN) return;
  const gltf = await parse(await fetchBuf("furniture.glb"));
  FURN = {}; for (const c of gltf.scene.children) FURN[c.name] = c;
}
const clipName = (p, base) => (p.clips.find((c) => c.name === base) || p.clips.find((c) => c.name.endsWith("_" + base)) || {}).name;
function inPlace(p, name) {
  const clip = p.clips.find((c) => c.name === name); if (!clip) return;
  for (const t of clip.tracks) { if (!/^(Bip001|root)\.position$/i.test(t.name)) continue; const v = t.values, n = v.length / 3; for (let i = 0; i < n; i++) { v[i * 3] = v[0]; v[i * 3 + 2] = v[2]; } }
}
async function loadPuppet(file, fallback) {
  let gltf;
  try { GLB[file] ||= fetchBuf(`bm_${file}.glb`).then(parse); gltf = await GLB[file]; }
  catch (e) { delete GLB[file]; if (!fallback || fallback === file) throw e; return loadPuppet(fallback); }
  const p = preparePuppet({ ...gltf, scene: SkeletonUtils.clone(gltf.scene), animations: gltf.animations }, { name: file });
  p.idle = clipName(p, "Cafe_Idle"); p.walk = clipName(p, "Cafe_Walk"); p.react = clipName(p, "Cafe_Reaction");
  p.kneel = clipName(p, "Kneel_Idle");
  inPlace(p, p.walk);
  return p;
}

/* ---------- 土台 ---------- */
function canvasTex(w, h, draw, rep) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); }
  return t;
}
const TEX = {};
const tex = (k) => TEX[k] ||= ({
  wood: () => canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#e9dccb"; g.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? "#e3d4c0" : "#eee3d4"; g.fillRect(0, i * 32, w, 31); g.fillStyle = "rgba(160,130,100,.18)"; g.fillRect(0, i * 32 + 31, w, 1); } }, 3),
  wall: () => canvasTex(256, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#f3f0fb"); gr.addColorStop(1, "#e6e2f3"); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = "rgba(169,139,255,.08)"; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 2, h); }),
  tile: () => canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#cfe6f5"; g.fillRect(0, 0, w, h); g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 3; for (let x = 0; x <= w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y <= h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } }, 2),
  tileFloor: () => canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#dceef8"; g.fillRect(0, 0, w, h); g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = 4; for (let x = 0; x <= w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y <= h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } }, 2),
}[k])();

export function mount(canvas) {
  if (renderer) { canvasEl = canvas; return; }
  canvasEl = canvas; clock = new THREE.Clock();
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(36, 1, 0.05, 40);
  controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, enablePan: false, minDistance: 2.4, maxDistance: 6.5, minPolarAngle: 0.7, maxPolarAngle: 1.4, minAzimuthAngle: -0.15, maxAzimuthAngle: 1.25, rotateSpeed: 0.6 });
  hemi = new THREE.HemisphereLight(0xffffff, 0xd8cfe6, 1.6); scene.add(hemi);
  sun = new THREE.DirectionalLight(0xffffff, 1.9); sun.position.set(2.5, 5, 3.5); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0005;
  Object.assign(sun.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 1, far: 14 });
  scene.add(sun, sun.target);
  lamp = new THREE.PointLight(0xffc27a, 0, 3.2, 1.6); scene.add(lamp);
  screenLight = new THREE.PointLight(0x8fd0ff, 0, 2.6, 1.5); scene.add(screenLight);
  updateMxLightDirection(32, 48);
  roomG = new THREE.Group(); scene.add(roomG);
  world = new THREE.Group(); scene.add(world);
  resetCamera();
  new ResizeObserver(resize).observe(canvas.parentElement);
  resize();
  canvas.addEventListener("pointerup", onTap);
}
function resetCamera() { camera.position.set(2.7, 2.0, 3.9); controls.target.set(0, 0.62, -0.25); controls.update(); }
function resize() {
  const el = canvasEl.parentElement, w = el.clientWidth || 1, h = el.clientHeight || 1, pr = Math.min(devicePixelRatio, 2);
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 44 : 34; camera.updateProjectionMatrix();
  outlineUniforms.uRes.value.set(w * pr, h * pr); outlineUniforms.uWidth.value = 1.2 * pr;
}

function buildRoom(kind) {
  roomG.clear();
  const bath = kind === "bath";
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2), new THREE.MeshStandardMaterial({ map: bath ? tex("tileFloor") : tex("wood"), roughness: 0.85 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; roomG.add(floor);
  const wallMat = new THREE.MeshStandardMaterial({ map: bath ? tex("tile") : tex("wall"), roughness: 0.95 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, 1.7), wallMat); back.position.set(0, 0.85, -R); back.receiveShadow = true; roomG.add(back);
  const left = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, 1.7), wallMat); left.rotation.y = Math.PI / 2; left.position.set(-R, 0.85, 0); left.receiveShadow = true; roomG.add(left);
  // 窓（夜は紺色に月）
  const night = isNight();
  const win = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.62), new THREE.MeshBasicMaterial({ map: canvasTex(128, 96, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    if (night) { gr.addColorStop(0, "#1d2350"); gr.addColorStop(1, "#3b3f7a"); } else { gr.addColorStop(0, "#bfe3ff"); gr.addColorStop(1, "#f3f8ff"); }
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    if (night) { g.fillStyle = "#fff6cf"; g.beginPath(); g.arc(92, 26, 10, 0, 7); g.fill(); g.fillStyle = "rgba(255,255,255,.8)"; for (let i = 0; i < 14; i++) g.fillRect(Math.random() * w, Math.random() * h * .7, 1.5, 1.5); }
    else { g.fillStyle = "rgba(255,255,255,.9)"; g.beginPath(); g.ellipse(36, 34, 18, 7, 0, 0, 7); g.ellipse(52, 30, 14, 8, 0, 0, 7); g.fill(); }
    g.fillStyle = "#fff"; g.fillRect(w / 2 - 2, 0, 4, h); g.fillRect(0, h / 2 - 2, w, 4); g.lineWidth = 8; g.strokeStyle = "#fff"; g.strokeRect(0, 0, w, h);
  }) }));
  win.position.set(0.5, 1.05, -R + 0.01); roomG.add(win);
}
const isNight = () => { const h = new Date().getHours(); return h >= 18 || h < 6; };

/* ---------- 家具・小物 ---------- */
function put(id, x, z, r = 0, y = 0) {
  if (!FURN[id]) return null;
  const o = FURN[id].clone(true); o.scale.setScalar(FS); o.position.set(x, y, z); o.rotation.y = r;
  if (id.startsWith("rug")) { o.scale.y = FS * 0.08; o.position.y = y + 0.001; }   // ラグは薄く敷く（足が沈んで見えないように）
  o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  world.add(o); return o;
}
const box = (o) => new THREE.Box3().setFromObject(o);
const topOf = (o) => box(o).max.y;
const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
function mesh(geo, m, x, y, z) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; world.add(o); return o; }
function labelSprite(text, color = "#ffffff", size = 0.22) {
  const c = document.createElement("canvas"); c.width = 128; c.height = 128; const g = c.getContext("2d");
  g.font = "600 80px 'Inter Tight', system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = color; g.shadowColor = "rgba(80,60,140,.5)"; g.shadowBlur = 10; g.fillText(text, 64, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); s.scale.set(size, size, 1); return s;
}
const softTex = () => TEX.soft ||= canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,255,.9)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });

/* ---------- 場面 ---------- */
const SPOTS = [[-0.7, 0.25], [0.5, 0.45], [0.9, -0.3], [-0.2, 0.75], [0.15, 0.15]];
async function setupScene(kind) {
  world.clear(); fx = []; wander = null; mode = kind;
  buildRoom(kind);
  const night = isNight(), dark = kind === "sleep";
  scene.background = null;
  hemi.intensity = dark ? 0.45 : night ? 1.25 : 1.6; hemi.color.set(dark ? 0x8a92d8 : 0xffffff);
  sun.intensity = dark ? 0.35 : night ? 1.2 : 1.9; sun.color.set(dark ? 0x9fb2ff : night ? 0xffe6cc : 0xffffff);
  lamp.intensity = 0; screenLight.intensity = 0;
  if (kind === "meal") {
    const t = put("table_medium", 0, -0.15); const y = topOf(t);
    put("chair_A_wood", -0.55, -0.15, Math.PI / 2); put("chair_A_wood", 0.55, -0.15, -Math.PI / 2);
    const plate = mat(0xffffff, { roughness: 0.3 });
    [[-0.18, 0.05], [0.18, 0.05]].forEach(([x, z]) => mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.015, 24), plate, x, y + 0.008, z - 0.15));
    mesh(new THREE.SphereGeometry(0.07, 16, 10, 0, 6.3, 0, 1.6), mat(0xfff8ee), -0.18, y + 0.02, -0.1);            // ごはん
    mesh(new THREE.SphereGeometry(0.05, 12, 8), mat(0xe07b4a), 0.15, y + 0.04, -0.1);                                 // おかず
    mesh(new THREE.SphereGeometry(0.035, 12, 8), mat(0x6fbf5a), 0.22, y + 0.035, -0.08);
    mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.09, 16), mat(0xbfe3ff, { transparent: true, opacity: 0.75 }), 0.32, y + 0.045, -0.3);
    put("lamp_standing", -1.25, -1.25); put("cabinet_small_decorated", 1.15, -1.3);
    lamp.position.set(0, 1.2, 0); lamp.intensity = night ? 2.4 : 1.2;
    for (let i = 0; i < 3; i++) steam(-0.18 + i * 0.16, y + 0.12, -0.1, 0.06);
    return { at: [0, -0.62], face: 0, anim: "idle" };
  }
  if (kind === "bath") {
    const tub = new THREE.Group(); world.add(tub); tub.position.set(0, 0, -0.35);
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.44, 0.44, 48, 1, true), mat(0xffffff, { roughness: 0.25, side: THREE.DoubleSide }));
    shell.scale.set(1.55, 1, 1); shell.position.y = 0.22; shell.castShadow = true; tub.add(shell);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.035, 10, 48), mat(0xffffff, { roughness: 0.25 })); rim.rotation.x = Math.PI / 2; rim.scale.set(1.55, 1, 1); rim.position.y = 0.44; tub.add(rim);
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.49, 48), mat(0xa9dcff, { roughness: 0.1, transparent: true, opacity: 0.85 })); water.rotation.x = -Math.PI / 2; water.scale.set(1.55, 1, 1); water.position.y = 0.38; tub.add(water);
    const foamM = mat(0xffffff, { roughness: 0.9 });
    for (let i = 0; i < 46; i++) { const a = Math.random() * 6.28, r = 0.15 + Math.random() * 0.33; const b = new THREE.Mesh(new THREE.SphereGeometry(0.045 + Math.random() * 0.05, 10, 8), foamM); b.position.set(Math.cos(a) * r * 1.5, 0.4 + Math.random() * 0.03, Math.sin(a) * r); tub.add(b); }
    const duck = new THREE.Group(); duck.position.set(0.45, 0.43, 0.12); tub.add(duck);
    const dm = mat(0xffd84a, { roughness: 0.4 }); const db = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), dm); db.scale.set(1.2, 0.8, 1); duck.add(db);
    const dh = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), dm); dh.position.set(0.04, 0.06, 0); duck.add(dh);
    const bk = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.04, 8), mat(0xff8a3d)); bk.rotation.z = -Math.PI / 2; bk.position.set(0.085, 0.055, 0); duck.add(bk);
    fx.push({ t: 0, step(dt, tt) { duck.position.y = 0.43 + Math.sin(tt * 2) * 0.008; duck.rotation.y = Math.sin(tt * 0.7) * 0.4; } });
    for (let i = 0; i < 7; i++) steam(-0.5 + Math.random(), 0.5, -0.35 + Math.random() * 0.4, 0.14);
    mesh(new THREE.BoxGeometry(0.5, 0.04, 0.16), mat(0xd8b48a), -1.2, 1.0, -1.45);                              // 棚
    [[0xbfe7d9, -1.35], [0xf7c5d8, -1.2], [0xfff1b8, -1.05]].forEach(([c, x]) => mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.14, 12), mat(c), x, 1.09, -1.45));
    hemi.intensity = night ? 1.35 : 1.7;
    return { at: [0, -0.35], face: 0, anim: "idle", sink: true };
  }
  if (kind === "sleep") {
    const bed = put("bed_single_A", 0, -0.55, 0); const b = box(bed);
    const cab = put("cabinet_small", 0.78, -1.3); put("lamp_table", 0.78, -1.3, 0, topOf(cab));
    lamp.position.set(0.78, topOf(cab) + 0.3, -1.2); lamp.intensity = 1.6; lamp.color.set(0xffb070);
    // マットレスの高さを上から測る（ヘッドボードより手前の中央）
    const cx = (b.min.x + b.max.x) / 2, len = b.max.z - b.min.z;
    const ray = new THREE.Raycaster(new THREE.Vector3(cx, 3, b.min.z + len * 0.6), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObject(bed, true)[0]; const top = hit ? hit.point.y : b.min.y + (b.max.y - b.min.y) * 0.45;
    const headZ = b.min.z + len * 0.12;
    fx.push(zzz(cx + 0.15, top + 0.35, headZ + 0.1));
    return { at: [cx, headZ], y: top, face: 0, anim: "idle", lie: true, slow: 0.35, bedLen: len, blanket: { x: cx, w: (b.max.x - b.min.x) * 0.94, top, end: b.max.z - 0.03 } };
  }
  if (kind === "game") {
    put("couch_pillows", 0.2, -1.15); put("rug_rectangle_A", -0.2, -0.1);
    const cab = put("cabinet_medium", -1.3, -0.15, Math.PI / 2); const y = topOf(cab);
    const tv = new THREE.Group(); tv.position.set(-1.3, y, -0.15); tv.rotation.y = Math.PI / 2; world.add(tv);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.38, 0.04), mat(0x2a2d3a, { roughness: 0.4 })); frame.position.y = 0.24; frame.castShadow = true; tv.add(frame);
    const sc = document.createElement("canvas"); sc.width = 128; sc.height = 80; const sg = sc.getContext("2d"); const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.32), new THREE.MeshBasicMaterial({ map: st })); scr.position.set(0, 0.24, 0.021); tv.add(scr);
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.1), mat(0x2a2d3a)); stand.position.y = 0.025; tv.add(stand);
    screenLight.position.set(-0.9, y + 0.3, -0.15); screenLight.intensity = 1.8;
    fx.push({ t: 0, k: 0, step(dt, tt) {
      this.t += dt; if (this.t < 0.12) return; this.t = 0; this.k++;
      const hue = (tt * 40) % 360; sg.fillStyle = `hsl(${hue},70%,55%)`; sg.fillRect(0, 0, 128, 80);
      sg.fillStyle = "rgba(255,255,255,.85)"; for (let i = 0; i < 5; i++) sg.fillRect((this.k * 7 + i * 29) % 128, 40 + Math.sin(this.k / 3 + i) * 20, 10, 10);
      sg.fillStyle = "#fff"; sg.fillRect(10, 62, 108 * ((tt % 8) / 8), 5); st.needsUpdate = true;
      screenLight.color.setHSL(hue / 360, 0.6, 0.6);
    } });
    if (night) { lamp.position.set(1.2, 1.2, -1.2); lamp.intensity = 0.8; }
    return { at: [-0.25, 0.15], face: Math.atan2(-1.3 + 0.25, -0.15 - 0.15), anim: "kneel" };
  }
  if (kind === "study") {
    const t = put("table_medium", 0, -0.75); const y = topOf(t);
    put("chair_B_wood", 0, -0.3, Math.PI);
    put("book_set", -0.25, -0.8, 0, y); put("lamp_table", 0.3, -0.85, 0, y); put("shelf_B_large_decorated", -1.25, -1.3, Math.PI / 4);
    lamp.position.set(0.3, y + 0.35, -0.8); lamp.intensity = night ? 2.2 : 1.0;
    // ノートと鉛筆
    mesh(new THREE.BoxGeometry(0.2, 0.01, 0.14), mat(0xffffff), 0.02, y + 0.005, -0.62);
    return { at: [0, -0.28], face: Math.PI, anim: "idle" };
  }
  if (kind === "clean") {
    put("rug_oval_A", 0, 0.1); put("couch", -0.2, -1.2); put("cactus_medium_B", 1.25, -1.25); put("shelf_B_small_decorated", -1.3, -0.4, Math.PI / 2);
    for (let i = 0; i < 6; i++) fx.push(sparkle(-1 + Math.random() * 2, 0.15 + Math.random() * 0.6, -1 + Math.random() * 2));
    return { at: [0.3, 0.2], face: 0, anim: "walk" };
  }
  if (kind === "out") {
    put("rug_rectangle_stripes_A", 0, 0); put("cabinet_medium_decorated", -1.25, -1.25, Math.PI / 4);
    // ドア
    const door = mesh(new THREE.BoxGeometry(0.04, 1.15, 0.6), mat(0xc9a77c, { roughness: 0.7 }), -R + 0.03, 0.575, 0.55);
    mesh(new THREE.SphereGeometry(0.025, 10, 8), mat(0xf2d27a, { metalness: 0.6, roughness: 0.3 }), -R + 0.07, 0.56, 0.35);
    return { at: [-0.6, 0.55], face: -Math.PI / 2, anim: "walk", pace: true };
  }
  // 自由時間・準備・予定の前
  put("couch_pillows", 0, -1.15); put("rug_oval_B", 0, -0.1); put("lamp_standing", -1.25, -1.25); put("cactus_small_B", 1.2, -1.3); put("pictureframe_large_A", -0.55, -R + 0.02, 0, 0.75);
  put("table_low", -0.05, -0.5);
  if (night) { lamp.position.set(-1.2, 1.2, -1.2); lamp.intensity = 1.4; }
  return { at: [0.45, 0.4], face: -0.3, anim: "idle", wander: true };
}
function steam(x, y, z, size) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex(), transparent: true, opacity: 0, depthWrite: false })); s.position.set(x, y, z); world.add(s);
  const o = { t: Math.random() * 3, step(dt) { this.t += dt; const k = (this.t % 3) / 3; s.position.y = y + k * 0.5; s.material.opacity = Math.sin(k * Math.PI) * 0.45; const sc = size * (0.6 + k); s.scale.set(sc, sc, 1); } };
  fx.push(o);
}
function zzz(x, y, z) {
  const ss = [0, 1, 2].map(() => { const s = labelSprite("z", "#e8ecff", 0.16); world.add(s); return s; });
  return { t: 0, step(dt) { this.t += dt; ss.forEach((s, i) => { const k = ((this.t + i * 0.9) % 2.7) / 2.7; s.position.set(x + k * 0.25, y + k * 0.45, z); s.material.opacity = Math.sin(k * Math.PI); const sc = 0.1 + k * 0.12; s.scale.set(sc, sc, 1); }); } };
}
function sparkle(x, y, z) {
  const s = labelSprite("✦", "#fff6b0", 0.12); s.position.set(x, y, z); world.add(s);
  return { t: Math.random() * 2, step(dt) { this.t += dt; const k = (this.t % 1.6) / 1.6; s.material.opacity = Math.sin(k * Math.PI); s.material.rotation = this.t; } };
}

/* ---------- キャラを置く ---------- */
function placeChar(p, spot) {
  holder = new THREE.Group(); holder.add(p.root); world.add(holder);
  mxSharedUniforms.uModelScale.value = Math.max(0.01, p.height / 1.25);
  holder.position.set(spot.at[0], spot.y || 0, spot.at[1]);
  holder.rotation.y = spot.face || 0;
  if (spot.sink) holder.position.y = 0.44 - p.height * 0.68;              // 湯船から肩より上だけ
  if (spot.lie) {                                                         // ベッドに寝かせる（頭が奥、顔は上）
    holder.rotation.set(-Math.PI / 2, 0, 0);
    holder.position.set(spot.at[0], spot.y + 0.07, spot.at[1] + p.height);
    const bl = spot.blanket, z0 = spot.at[1] + p.height * 0.33, z1 = bl.end;
    const blanket = new THREE.Mesh(new THREE.BoxGeometry(bl.w, 0.1, z1 - z0), mat(0xbfd3ff, { roughness: 0.95 }));
    blanket.position.set(bl.x, bl.top + 0.09, (z0 + z1) / 2); blanket.castShadow = blanket.receiveShadow = true; world.add(blanket);
    const fold = new THREE.Mesh(new THREE.BoxGeometry(bl.w * 1.01, 0.11, 0.08), mat(0xffffff, { roughness: 0.9 })); fold.position.set(bl.x, bl.top + 0.095, z0 + 0.04); world.add(fold);
  }
  const a = spot.anim === "kneel" ? (p.kneel || p.idle) : spot.anim === "walk" ? p.walk : p.idle;
  playOn(p, a, { fade: 0 });
  if (p.action) p.action.timeScale = spot.slow || 1;
  if (spot.wander) wander = { state: "idle", timer: 3 + Math.random() * 3, target: null };
  if (spot.anim === "walk") wander = { state: "walk", timer: 0, target: null, pace: !!spot.pace, always: true };
}
function stepWander(dt) {
  if (!wander || !puppet || reacting) return;
  const w = wander, pos = holder.position;
  if (w.state === "idle") { w.timer -= dt; if (w.timer <= 0) { w.target = SPOTS[Math.floor(Math.random() * SPOTS.length)]; w.state = "walk"; playOn(puppet, puppet.walk, { fade: 0.25 }); } return; }
  if (!w.target) w.target = w.pace ? (pos.z > 0.3 ? [-0.6, -0.4] : [-0.6, 0.9]) : SPOTS[Math.floor(Math.random() * SPOTS.length)];
  const dx = w.target[0] - pos.x, dz = w.target[1] - pos.z, d = Math.hypot(dx, dz);
  const want = Math.atan2(dx, dz); let diff = want - holder.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  holder.rotation.y += diff * Math.min(1, dt * 6);
  if (d < 0.05) { w.target = null; if (!w.always) { w.state = "idle"; w.timer = 4 + Math.random() * 5; playOn(puppet, puppet.idle, { fade: 0.3 }); } return; }
  const sp = puppet.height * 0.55 * dt; pos.x += dx / d * Math.min(sp, d); pos.z += dz / d * Math.min(sp, d);
}

/* ---------- 公開 ---------- */
let token = 0, reacting = false, onTapCb = null;
export async function show(kind, charId, outfit) {
  const my = ++token;
  await loadFurniture();
  let p;
  try { p = await loadPuppet(outfit || charId, charId); } catch (e) { console.error(e); return false; }
  if (my !== token) { disposePuppet(p); return false; }
  if (puppet) { holder?.parent?.remove(holder); disposePuppet(puppet); puppet = null; }
  const spot = await setupScene(kind);
  puppet = p; placeChar(p, spot); cur = { kind, charId };
  resetCamera();
  return true;
}
export function onTapChar(cb) { onTapCb = cb; }
let downAt = 0;
function onTap(e) {
  if (!puppet) return;
  const r = canvasEl.getBoundingClientRect(), v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  const ray = new THREE.Raycaster(); ray.setFromCamera(v, camera);
  const b = new THREE.Box3().setFromObject(holder).expandByScalar(0.05);
  if (!ray.ray.intersectsBox(b)) return;
  react(); onTapCb && onTapCb();
}
export function react() {
  if (!puppet || !puppet.react || reacting || mode === "sleep") return;
  reacting = true;
  const back = mode === "game" ? (puppet.kneel || puppet.idle) : wander && wander.state === "walk" ? puppet.walk : puppet.idle;
  playOn(puppet, puppet.react, { once: true, fade: 0.2, onEnd: () => { reacting = false; playOn(puppet, back, { fade: 0.3 }); } });
}
export function start() {
  if (running) return; running = true; clock.getDelta();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(0.05, clock.getDelta()), tt = clock.elapsedTime;
    controls.update();
    stepWander(dt);
    if (puppet) stepPuppet(puppet, dt);
    for (const f of fx) f.step(dt, tt);
    renderer.render(scene, camera);
  });
}
export function stop() { running = false; renderer && renderer.setAnimationLoop(null); }
export const current = () => cur;

/* ---------- 自撮り（CuLinkの投稿用） ---------- */
// その子をその場面に置いて、スマホで撮ったような1枚を作る。スケジュール画面を見ている間は作らない
export async function snapshot(kind, charId, outfit, seed = Math.random()) {
  if (running || !renderer) return null;
  const my = ++token;
  await loadFurniture();
  let p;
  try { p = await loadPuppet(outfit || charId, charId); } catch (e) { return null; }
  if (my !== token || running) { disposePuppet(p); return null; }
  if (puppet) { holder?.parent?.remove(holder); disposePuppet(puppet); puppet = null; }
  const spot = await setupScene(kind);
  puppet = p; placeChar(p, spot); wander = null;
  const h = p.height, rnd = (a, b) => a + ((seed * 9301 + 49297) % 233280) / 233280 * (b - a);
  // ポーズ：タッチ反応の途中か、待機のどこか
  const usePose = kind !== "sleep" && p.react && seed > 0.45 ? p.react : p.idle;
  playOn(p, usePose, { fade: 0 });
  const clip = p.clips.find((c) => c.name === usePose);
  stepPuppet(p, (clip ? clip.duration : 2) * rnd(0.25, 0.7));
  const pos = holder.position.clone();
  if (spot.lie) {                                   // 寝顔：上から
    const head = new THREE.Vector3(spot.at[0], spot.y + 0.08, spot.at[1] + 0.12);
    camera.position.set(head.x + 0.18, head.y + 0.62, head.z + 0.42); camera.lookAt(head.x, head.y, head.z + 0.12);
  } else {
    if (kind !== "bath") holder.rotation.y = Math.atan2(2.7 - pos.x, 3.9 - pos.z);        // カメラの方を向く
    holder.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(holder), top = b.max.y, H = Math.max(0.5, top - holder.position.y); // ヘイロー込みの高さ
    const head = new THREE.Vector3(pos.x, top - H * 0.24, pos.z);
    const dir = new THREE.Vector3(Math.sin(holder.rotation.y), 0, Math.cos(holder.rotation.y));
    const side = new THREE.Vector3(dir.z, 0, -dir.x).multiplyScalar(H * rnd(-0.18, 0.18));
    const dist = kind === "bath" ? 0.75 * H : 0.9 * H;
    camera.position.copy(head).addScaledVector(dir, dist).add(side); camera.position.y = head.y + H * 0.06;
    camera.lookAt(head.x, head.y - H * 0.16, head.z);
  }
  const W = 720, H = 900, pr = 1;
  renderer.setPixelRatio(pr); renderer.setSize(W, H, false);
  camera.aspect = W / H; camera.fov = 42; camera.updateProjectionMatrix();
  outlineUniforms.uRes.value.set(W, H); outlineUniforms.uWidth.value = 1.3;
  for (const f of fx) f.step(0.5, 3);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL("image/jpeg", 0.82);
  // 後片付け（次にスケジュールを開いたら作り直す）
  holder?.parent?.remove(holder); disposePuppet(puppet); puppet = null; cur = null;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); resize(); resetCamera();
  return url;
}
