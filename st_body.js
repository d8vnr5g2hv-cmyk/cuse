// ホシノの体：頭身の調整、骨を目標位置から計算する姿勢、表情、口
import * as THREE from "three";
import { preparePuppet, playOn, stepPuppet } from "./ba-puppet.js";
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const X = V(1), Y = V(0, 1), Z = V(0, 0, 1);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, damp = THREE.MathUtils.damp;
// 6人の身長、口の形（番号と開き具合）、目の形を取り出す場面
const M = (o) => o;
export const CAST = {
  hoshino: { h: 1.45, open: ["Cafe_Idle", 0.3], shut: ["Cafe_Idle", 1], sleep: ["Victory_Start", 0.7], wink: ["Victory_End", 1], half: ["Cafe_Reaction", 1.5], rest: "hold", mouth: M({ flat: "401", dot: "402", cat: "404", smile: "405", o: "504", wavy: "506", O: "600", sad: "602", fang: "700", big: "701", ah: "702", line: "704", talk: "705" }), hair: { L: [0.36, -1, -0.5], long: 1 } },
  mika: { h: 1.57, open: ["Cafe_Idle", 0.3], shut: ["Cafe_Reaction", 1], rest: "hold", mouth: M({ flat: "401", dot: "402", cat: "404", smile: "300", o: "402", wavy: "404", O: "605", sad: "604", fang: "405", big: "706", ah: ["705", 0.3], line: "300", talk: "405" }) },
  hina: { h: 1.42, open: ["Cafe_Idle", 0.3], shut: ["Victory_Start", 0.7], rest: "prim", mouth: M({ flat: "302", dot: "102", cat: "2", smile: "2", o: ["202", 0.62], wavy: "2", O: ["202", 0.25], sad: "101", fang: "2", big: ["202", 0.3], ah: ["202", 0.66], line: "300", talk: ["202", 0.5] }) },
  mari: { h: 1.51, open: ["Cafe_Idle", 0.3], shut: ["Cafe_Reaction", 1], half: ["Cafe_Reaction", 1.8], rest: "clasp", mouth: M({ flat: "401", dot: ["401", 0.5], cat: "300", smile: "704", o: ["705", 0.5], wavy: "604", O: "705", sad: "604", fang: "707", big: "707", ah: ["705", 0.35], line: "704", talk: "705" }) },
  miyako: { h: 1.56, open: ["Cafe_Idle", 0.3], shut: ["Victory_Start", 0.7], rest: "prim", mouth: M({ flat: "401", dot: "402", cat: "300", smile: "704", o: ["502", 0.55], wavy: "305", O: ["503", 0.3], sad: "604", fang: "704", big: ["503", 0.25], ah: ["502", 0.4], line: "704", talk: "502" }) },
  yuuka: { h: 1.56, open: ["Cafe_Idle", 0.3], shut: ["Cafe_Reaction", 1.8], rest: "hold", mouth: M({ flat: "401", dot: "402", cat: "404", smile: "704", o: "504", wavy: "404", O: "504", sad: "604", fang: "404", big: "502", ah: ["502", 0.4], line: "704", talk: ["502", 0.2] }) },
};
// 衣装：id → 元になる子・ファイル・口の形・座ったときに隠す部分
export const WEARS = {
  mika: { of: "mika", name: "制服" }, hoshino: { of: "hoshino", name: "制服" }, hina: { of: "hina", name: "制服" }, mari: { of: "mari", name: "制服" }, miyako: { of: "miyako", name: "制服" }, yuuka: { of: "yuuka", name: "制服" },
  hoshino_bt: { of: "hoshino", name: "臨戦", sleep: null, wink: null, shut: ["Cafe_Reaction", 1], half: null, mouth: { flat: "401", dot: "402", cat: "404", smile: "405", o: "407", wavy: "404", O: "206", sad: "305", fang: "405", big: "204", ah: ["407", 0.2], line: "704", talk: "407" } },
  hina_dr: { of: "hina", name: "ドレス", shut: ["Cafe_Reaction", 1], mouth: { flat: "401", dot: "402", cat: "300", smile: "300", o: ["705", 0.55], wavy: "506", O: "705", sad: "604", fang: "704", big: "705", ah: ["705", 0.4], line: "704", talk: ["705", 0.2] } },
  mari_idol: { of: "mari", name: "アイドル", shut: ["Cafe_Idle", 1.9], wink: ["Cafe_Reaction", 1.3], half: null, mouth: { flat: "401", dot: "402", cat: "300", smile: "704", o: ["705", 0.5], wavy: "506", O: "605", sad: "604", fang: "704", big: "205", ah: ["705", 0.35], line: "704", talk: "705" } },
  mari_sp: { of: "mari", name: "体操服", shut: ["Cafe_Reaction", 1.9], half: null, mouth: { flat: "401", dot: "402", cat: "300", smile: "704", o: ["705", 0.5], wavy: "604", O: "605", sad: "604", fang: "704", big: "507", ah: ["705", 0.35], line: "704", talk: "705" } },
  yuuka_sp: { of: "yuuka", name: "体操服", shut: ["Cafe_Reaction", 1.6], mouth: { flat: "401", dot: "402", cat: "404", smile: "704", o: ["502", 0.5], wavy: "506", O: "502", sad: "205", fang: "404", big: "501", ah: ["502", 0.4], line: "704", talk: ["502", 0.2] } },
};
const STRETCH = { Bip001_Head: 1.1, Bip001_Neck: 1.16, Bip001_Spine1: 1.2, L_Calf: 1.5, R_Calf: 1.5, L_Foot: 1.14, R_Foot: 1.14, L_Forearm: 1.24, R_Forearm: 1.24, L_Hand: 1.16, R_Hand: 1.16 };
const HEAD = 0.8;

export class Body {
  constructor(gltf, id = "hoshino") {
    const w0 = WEARS[id], cfg = this.cfg = { ...CAST[w0.of], ...w0 }; this.id = id; this.of = w0.of; const p = this.p = preparePuppet(gltf, { name: id });
    this.g = new THREE.Group(); this.g.add(p.root);
    for (const c of p.clips) if (c.name === "Cafe_Walk") for (const t of c.tracks) if (/^Bip001\.position$/.test(t.name)) { // 前後の移動だけ消す（3次補間：接線・値・接線の並び）
      const v = t.values, K = t.times.length, cub = v.length === K * 9, st = cub ? 9 : 3, o = cub ? 3 : 0, x0 = v[o], z0 = v[o + 2]; this.stride = Math.abs(v[(K - 1) * st + o + 2] - z0) / c.duration;
      for (let i = 0; i < K; i++) { if (cub) for (const q of [0, 2, 6, 8]) v[i * 9 + q] = 0; v[i * st + o] = x0; v[i * st + o + 2] = z0; } }
    p.root.traverse((o) => { if (/weapon|shield/i.test(o.name)) o.userData.switchHidden = true; });
    this.gear = []; p.root.traverse((o) => { if (o.isMesh && /weapon|shield/i.test(o.name + (o.material?.name || ""))) this.gear.push(o); });
    this.b = (n) => p.bones.get(n) || p.bones.get("Bip001_" + n);
    this.faceBones = [...p.bones.values()].filter((b) => /eye/i.test(b.name));
    this.chains = this.findHair(); this.all = [...p.bones.values()]; this.keep = null; this.findLower();
    const G = (k) => cfg[k] && this.grab(...cfg[k]), open = G("open"), shut = G("shut"), mix = (A, B, f) => A.map((a, i) => { const w = f(this.faceBones[i].name); return { p: a.p.clone().lerp(B[i].p, w), q: a.q.clone().slerp(B[i].q, w), s: a.s.clone().lerp(B[i].s, w) }; }), brow = (n) => /eyeblow/i.test(n);
    // 目：閉じる・半目・片目つむりは「開いた目」と「閉じた目」から作る
    this.faces = { open, happy: shut, yawn: G("sleep") || shut, wink: G("wink") || mix(open, shut, (n) => (/_L|L\d?$/.test(n) ? 1 : 0)), half: G("half") || mix(open, shut, (n) => (brow(n) ? 0.6 : this.of === "hina" ? 0.16 : 0.32)) };
    this.st = Object.fromEntries(Object.entries(STRETCH).map(([k, v]) => [k.startsWith("Bip") ? k : "Bip001_" + k, v]));
    this.staticPos = new Map(Object.keys(this.st).map((n) => [n, null]));
    playOn(p, "Cafe_Idle", { fade: 0 });
    this.t = 0; this.face = "open"; this.mouth = "cat"; this.blinkAt = 2; this.blink = 0; this.sit = 0; this.sitTo = 0;
    this.fcur = this.faces.open.map((f) => ({ p: f.p.clone(), q: f.q.clone(), s: f.s.clone() }));
    this.look = { yaw: 0, pitch: 0, on: 0, onTo: 0, target: V() };
    this.pose = { ...POSES.sit }; this.poseTo = "sit"; this.speed = 3;
    this.bench = null; // 髪が当たる面：{ y, back }
    this.swing = 0; this.clipName = "Cafe_Idle"; this.breath = 1; this.nod = 0;
    // 実寸に合わせる（頭のてっぺんまで145cm）
    this.g.scale.setScalar(1); this.step(0.001, true);
    const h = this.b("Head").getWorldPosition(V()).y, f = this.b("L_Foot").getWorldPosition(V()).y, crown = h + 0.30 * HEAD, sole = f - 0.052;
    this.k = cfg.h / (crown - sole); this.lift = -sole; this.g.scale.setScalar(this.k);
    p.root.position.y += this.lift; this.rootY = p.root.position.y;
  }
  grab(clip, t) {
    const p = this.p; p.action?.stop(); p.action = null; playOn(p, clip, { fade: 0 }); stepPuppet(p, t);
    const r = this.faceBones.map((b) => ({ p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone() }));
    p.action.stop(); p.action = null; return r;
  }
  clip(name, fade = 0.35) { if (this.clipName === name) return; this.clipName = name; playOn(this.p, name, { fade }); }
  setPose(name, speed = 3) { this.poseTo = name; this.speed = speed; }
  // 骨 b から子 c への向きを、世界の向き dir にそろえる
  aim(b, c, dir, w = 1) {
    const a = b.getWorldPosition(V()), cur = c.getWorldPosition(V()).sub(a).normalize();
    const d = Q().setFromUnitVectors(cur, dir.clone().normalize()); if (w < 1) d.slerp(Q(), 1 - w);
    this.turn(b, d);
  }
  turn(b, d) { const w = b.getWorldQuaternion(Q()).premultiply(d); b.quaternion.copy(b.parent.getWorldQuaternion(Q()).invert().multiply(w)); b.updateMatrixWorld(true); }
  // 2本の骨で手先・足先を目標へ届かせる
  reach(a, b, c, target, pole) {
    const A = a.getWorldPosition(V()), l1 = b.getWorldPosition(V()).distanceTo(A), l2 = c.getWorldPosition(V()).distanceTo(b.getWorldPosition(V()));
    const to = target.clone().sub(A), d = clamp(to.length(), Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.998); to.normalize();
    const n = pole.clone().addScaledVector(to, -pole.dot(to)).normalize(), x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const e = A.clone().addScaledVector(to, x).addScaledVector(n, y), end = A.clone().addScaledVector(to, d);
    this.aim(a, b, e.clone().sub(A)); this.aim(b, c, end.sub(b.getWorldPosition(V())));
  }
  // 隠す三角形：low＝ひざ掛けの下（スカートと脚）、up＝コートを着たときの元の上着
  findLower() {
    this.mask = []; this.lowOn = this.upOn = false; const under = (b, re) => { for (let x = b; x?.isBone; x = x.parent) if (re.test(x.name)) return true; return false; };
    const top = (b) => /jacket|pocket|magazine/i.test(b.name) || (/ribb?on/i.test(b.name) && !under(b, /Bip001_Head/)) || (under(b, /^Bip001_Spine$/) && !under(b, /Bip001_Head|_Hand$|wing/i) && !/Bip001_Neck$/.test(b.name) && !/hair|tail/i.test(b.name)), low = (b) => /skirt|cloth_[FBLR]|Frill|Thigh|Calf|Foot|Toe/i.test(b.name);
    this.p.root.traverse((m) => { if (!m.isSkinnedMesh || m.userData.isOutline || /mouth|halo/i.test(m.name) || /eye|brow/i.test(m.material.name)) return; const g = m.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight; if (!g.index || !si) return;
      const hl = m.skeleton.bones.map(low), hu = m.skeleton.bones.map(top), n = si.count, L = new Uint8Array(n), U = new Uint8Array(n); for (let i = 0; i < n; i++) { let w = 0, mx = 0, mb = 0; for (let k = 0; k < 4; k++) { const b = si.getComponent(i, k), x = sw.getComponent(i, k); if (hl[b]) w += x; if (x > mx) { mx = x; mb = b; } } L[i] = w > 0.5 ? 1 : 0; U[i] = hu[mb] ? 1 : 0; }
      this.mask.push({ g, full: g.index, L, U, m }); });
  }
  hide(low, up) {
    if (low === this.lowOn && up === this.upOn) return; this.lowOn = low; this.upOn = up;
    for (const { g, full, L, U } of this.mask) { if (!low && !up) { g.setIndex(full); continue; } const a = full.array, keep = []; for (let i = 0; i < a.length; i += 3) { const x = a[i], y = a[i + 1], z = a[i + 2]; if ((low && L[x] + L[y] + L[z] >= 2) || (up && U[x] + U[y] + U[z] >= 1)) continue; keep.push(x, y, z); } g.setIndex(new THREE.BufferAttribute(new a.constructor(keep), 1)); }
  }
  step(dt, init) {
    const p = this.p; this.t += dt;
    // 前のコマで動かした骨を、アニメが置いた姿勢へ戻してから進める（スカートなどが曲がったまま残らない）
    if (this.keep) this.all.forEach((b, i) => { const k = this.keep[i]; b.quaternion.copy(k.q); b.position.copy(k.p); b.scale.copy(k.s); });
    stepPuppet(p, dt); this.keep ||= this.all.map(() => ({ q: Q(), p: V(), s: V() })); this.all.forEach((b, i) => { const k = this.keep[i]; k.q.copy(b.quaternion); k.p.copy(b.position); k.s.copy(b.scale); }); for (const o of this.gear) o.visible = false;
    for (const [n, f] of Object.entries(this.st)) {   // 頭身：アニメが毎回上書きしない骨は基準値から計算
      const b = this.b(n), animated = /Spine1|Head|Neck/.test(n);
      if (animated) { const r = p.rest.get(b).p; b.position.set(r.x * f + (b.position.x - r.x) * (Math.abs(b.position.x) > Math.abs(r.x) * 1.05 ? 0 : 1), b.position.y, b.position.z); }
      else b.position.copy(p.rest.get(b).p).multiplyScalar(f);
    }
    this.b("Head").scale.setScalar(HEAD);
    // 表情（まばたき込み）
    if (this.t > this.blinkAt) { this.blink = 1; if (this.t > this.blinkAt + 0.11) { this.blink = 0; this.blinkAt = this.t + (Math.random() < 0.18 ? 0.16 : 2 + Math.random() * 3.4); } }
    const f = this.faces[this.face === "open" && this.blink ? "happy" : this.face] || this.faces.open, k = 1 - Math.exp(-dt * (this.blink ? 60 : 22));
    this.faceBones.forEach((b, i) => { const c = this.fcur[i], brow = /eyeblow/i.test(b.name) && this.blink; if (!brow) { c.p.lerp(f[i].p, k); c.q.slerp(f[i].q, k); c.s.lerp(f[i].s, k); } b.position.copy(c.p); b.quaternion.copy(c.q); b.scale.copy(c.s); });
    const me = this.cfg.mouth[this.mouth] || this.cfg.mouth.line, mk = Array.isArray(me) ? me[0] : me, mv = Array.isArray(me) ? me[1] : 0; for (const [n, m] of p.mouths) m.morphTargetInfluences[0] = n === mk ? mv : 1;
    this.g.updateMatrixWorld(true); if (init) return;
    this.sit = damp(this.sit, this.sitTo, 3.2, dt); if (Math.abs(this.sit - this.sitTo) < 0.002) this.sit = this.sitTo;
    const P = POSES[this.poseTo], q = this.pose, a = 1 - Math.exp(-dt * this.speed);
    for (const key in P) q[key] = Array.isArray(P[key]) ? P[key].map((v, i) => lerp(q[key]?.[i] ?? v, v, a)) : lerp(q[key] ?? P[key], P[key], a);
    if (this.sit > 0) this.seated(this.sit); else p.root.position.y = this.rootY;
    this.gaze(dt); this.gesture(dt); this.quirk(dt); this.tails(dt);
  }
  // 耳・羽・体のゆれ
  quirk(dt) { const T = this.t; if (!this.qk) { const f = (re) => this.all.filter((b) => re.test(b.name)); this.qk = { eL: f(/ear_L_01|L_ear_01|Ribbon_l$/i), eR: f(/ear_R_01|R_ear_01|Ribbon_r$/i), wL: f(/Wing_L_?0?[12]$/i), wR: f(/Wing_R_?0?[12]$/i) }; }
    const q = this.qk, gq = this.g.getWorldQuaternion(Q()), fw = V(0, 0, 1).applyQuaternion(gq), up = V(0, 1, 0).applyQuaternion(gq); this.ear = damp(this.ear || 0, this.earTo || 0, 9, dt); const tw = (this.twitch || 0) > 0 ? Math.sin((this.twitch -= dt) * 38) * 0.22 : 0;
    for (const b of q.eL) this.turn(b, Q().setFromAxisAngle(fw, -this.ear + tw)); for (const b of q.eR) this.turn(b, Q().setFromAxisAngle(fw, this.ear + tw * 0.4)); this.flap = damp(this.flap || 0, this.flapTo || 0, 5, dt); const fl = Math.sin(T * 1.3) * 0.05 + this.flap * (0.24 + 0.2 * Math.sin(T * 9)); for (const b of q.wL) this.turn(b, Q().setFromAxisAngle(up, -fl)); for (const b of q.wR) this.turn(b, Q().setFromAxisAngle(up, fl));
    if (this.sway) { const s = Math.sin(T * this.sway * 6.283) * 0.055; this.turn(this.b("Spine"), Q().setFromAxisAngle(fw, s)); this.turn(this.b("Head"), Q().setFromAxisAngle(fw, s * 0.8)); } }
  act(type, dur = 1) { this.ges = { type, t: 0, dur }; }
  gesture(dt) {
    const g = this.ges; if (!g) return; g.t += dt; if (g.t > g.dur) { this.ges = null; return; }
    const k = g.t / g.dur, env = Math.sin(Math.PI * k), gq = this.g.getWorldQuaternion(Q()), hd = this.b("Head"), f = V(0, 0, 1).applyQuaternion(this.faceQ()); f.y = 0; f.normalize(); const rt = V(0, 1, 0).cross(f);
    if (g.type === "nod") this.turn(hd, Q().setFromAxisAngle(rt, Math.sin(k * Math.PI * 2 * Math.max(1, Math.round(g.dur / 0.55))) * 0.13 * env + 0.07 * env));
    if (g.type === "shake") this.turn(hd, Q().setFromAxisAngle(V(0, 1, 0), Math.sin(k * Math.PI * 4) * 0.2 * env));
    if (g.type === "tilt") this.turn(hd, Q().setFromAxisAngle(f, 0.24 * Math.min(1, env * 1.6)));
    if (g.type === "laugh") { this.turn(this.b("Spine1"), Q().setFromAxisAngle(rt, Math.sin(k * Math.PI * 10) * 0.025 * env + 0.05 * env)); this.turn(hd, Q().setFromAxisAngle(rt, 0.1 * env)); }
    if (g.type === "away") { this.turn(hd, Q().setFromAxisAngle(V(0, 1, 0), -0.5 * Math.min(1, env * 1.5))); this.turn(hd, Q().setFromAxisAngle(rt, 0.12 * env)); }
  }
  seated(w) {
    const p = this.p, q = this.pose, g = this.g, k = this.k, bones = [...p.bones.values()].filter((b) => !/eye|tail|hair|halo|wing/i.test(b.name));
    const keep = w < 1 ? bones.map((b) => b.quaternion.clone()) : null;
    const gq = g.getWorldQuaternion(Q()), D = (x, y, z) => V(x, y, z).applyQuaternion(gq), rs = this.cfg.h / 1.45, P = (x, y, z) => g.localToWorld(V(x * rs / k, (0.53 + (y - 0.53) * rs) / k, z * rs / k));
    const br = Math.sin(this.t * 1.7), side = this.t;
    // 腰を座面へ
    const pel = this.b("Pelvis"); p.root.position.y = this.rootY; g.updateMatrixWorld(true); const y0 = g.worldToLocal(pel.getWorldPosition(V())).y * k; this.hip0 = y0;
    p.root.position.y = this.rootY + (q.hip - y0) / k * w; g.updateMatrixWorld(true);
    // 背中：起こしてから前傾とねじり
    const sp = this.b("Spine"), s1 = this.b("Spine1"), nk = this.b("Neck"), hd = this.b("Head");
    this.aim(sp, s1, D(q.roll * 0.5, 1, q.lean)); this.aim(s1, nk, D(q.roll, 1, q.lean * 1.15 + br * 0.012)); 
    this.turn(sp, Q().setFromAxisAngle(D(0, 1, 0), q.twist));
    // 頭
    this.aim(nk, hd, D(q.roll * 0.6, 1, q.lean * 0.6 + 0.06));
    // 顔の正面を体の正面にそろえてから、うつむき・かしげ
    const fw = V(0, 0, 1).applyQuaternion(this.faceQ()), yaw = Math.atan2(fw.dot(D(1, 0, 0)), fw.dot(D(0, 0, 1)));
    this.turn(hd, Q().setFromAxisAngle(D(0, 1, 0), -yaw * 0.9 + q.twist));
    const nod = q.nod * (0.5 + 0.5 * Math.sin(this.t * 0.9)) ** 3;
    this.turn(hd, Q().setFromAxisAngle(D(1, 0, 0), q.hp + nod)); this.turn(hd, Q().setFromAxisAngle(D(0, 0, 1), q.hr));
    // 脚：太ももは前、すねは下。ぶらぶら
    const sw = [Math.sin(this.t * 2.1), Math.sin(this.t * 2.1 + 2.4)];
    ["L", "R"].forEach((s, i) => {
      const sx = i ? -1 : 1, th = this.b(s + "_Thigh"), ca = this.b(s + "_Calf"), fo = this.b(s + "_Foot"), toe = this.b(s + "_Toe0");
      const td = D(-sx * 0.02, -0.12, 1), cd = D(sx * 0.0, -1, 0.1 + q.kick * sw[i] * 0.5 + q.legs);
      this.aim(th, ca, td); this.aim(ca, fo, cd); if (toe) this.aim(fo, toe, D(sx * 0.12, -0.42 + q.kick * sw[i] * 0.2, 1));
    });
    // スカート：前は太ももに沿わせ、後ろは座面へ
    for (const [n, dir] of SKIRT) { const S = (i) => this.b(`bone_skirt${n}_0${i}`) || this.b(`bone_skirt${n}0${i}`) || this.b(`bone_skirt_${n}_0${i}`); for (let i = 0; i < 4; i++) { const a = S(i), c = S(i + 1); if (a && c) this.aim(a, c, D(...(dir[i] || [0, -1, 0.12]))); } }
    // 腕
    const sw2 = br * 0.004;
    this.reach(this.b("L_UpperArm"), this.b("L_Forearm"), this.b("L_Hand"), P(q.lh[0], q.lh[1] + sw2, q.lh[2]), D(q.lp[0], q.lp[1], q.lp[2]));
    this.reach(this.b("R_UpperArm"), this.b("R_Forearm"), this.b("R_Hand"), P(q.rh[0], q.rh[1] + sw2, q.rh[2]), D(q.rp[0], q.rp[1], q.rp[2]));
    for (const s of ["L", "R"]) { const h = this.b(s + "_Hand"), f = this.b(s + "_Finger1"), d = q[s === "L" ? "lf" : "rf"]; if (f) this.aim(h, f, D(d[0], d[1], d[2])); }
    if (keep) { bones.forEach((b, i) => b.quaternion.copy(keep[i].slerp(b.quaternion, w))); g.updateMatrixWorld(true); }
  }
  faceQ() { // 顔の向き（基準姿勢では +Z）
    const h = this.b("Head"), r = this.p.rest.get(h).wq; return h.getWorldQuaternion(Q()).multiply(r.clone().invert());
  }
  headPos(v = V()) { const h = this.b("Head"); return h.getWorldPosition(v).addScaledVector(Y, 0.115 * this.k); }
  gaze(dt) { // 見つめる：首から上を相手の方へ、残りは胴体
    const L = this.look; L.on = damp(L.on, L.onTo, 4, dt); if (L.on < 0.004) { return; }
    const gq = this.g.getWorldQuaternion(Q()), inv = gq.clone().invert(), to = L.target.clone().sub(this.headPos()).applyQuaternion(inv);
    const f = V(0, 0, 1).applyQuaternion(this.faceQ()).applyQuaternion(inv);
    let yaw = Math.atan2(to.x, to.z), pit = -Math.atan2(to.y, Math.hypot(to.x, to.z)); const lim = this.sit > 0.5 ? 1.12 : 1.62; yaw = clamp(yaw, -lim, lim); pit = clamp(pit, -0.5, 0.45);
    L.yaw = damp(L.yaw, yaw, 6, dt); L.pitch = damp(L.pitch, pit, 6, dt);
    const fy = Math.atan2(f.x, f.z), fp = -Math.asin(clamp(f.y, -1, 1));
    const up = V(0, 1, 0).applyQuaternion(gq), dy = (L.yaw - fy) * L.on, sp = dy * 0.3;
    this.turn(this.b("Spine1"), Q().setFromAxisAngle(up, sp));
    const rt = V(1, 0, 0).applyAxisAngle(Y, L.yaw).applyQuaternion(gq);
    this.turn(this.b("Head"), Q().setFromAxisAngle(up, dy - sp)); this.turn(this.b("Head"), Q().setFromAxisAngle(rt, (L.pitch - fp) * L.on));
  }
  findHair() {
    const p = this.p, isH = (b) => /hair|bone_tail|bone_ribon|bone_cape_b$/i.test(b.name) && !/skirt|dango|acc/i.test(b.name), out = [];
    for (const b of p.bones.values()) { if (!isH(b) || (b.parent && isH(b.parent))) continue; const c = [b]; let n = b; while ((n = n.children.find((x) => x.isBone && isH(x)))) c.push(n); if (c.length < 2) continue; const R = c.map((x) => p.rest.get(x)), len = R[0].wp.distanceTo(R.at(-1).wp); out.push({ c, len, dirs: c.slice(1).map((_, i) => R[i + 1].wp.clone().sub(R[i].wp).normalize()), s: c.slice(1).map((_, i) => ({ d: R[i + 1].wp.clone().sub(R[i].wp).normalize(), v: V() })), front: R[0].wp.z > 0.06, ph: Math.random() * 6 }); }
    return out;
  }
  tails(dt) {
    dt = Math.min(dt, 0.033); const gq = this.g.getWorldQuaternion(Q()), inv = gq.clone().invert(), hq = this.faceQ(), k = this.g.scale.x, org = this.g.getWorldPosition(V()), T = this.t, bench = this.sit > 0.5 ? this.bench : null;
    for (const h of this.chains) {
      const long = h.len > 0.2, w1 = Math.sin(T * 0.9 + h.ph) * 0.045 + Math.sin(T * 2.3 + h.ph * 2) * 0.018;
      for (let j = 0; j < h.c.length - 1; j++) {
        const s = h.s[j], u = (j + 1) / h.c.length, a = h.dirs[j].clone().applyQuaternion(hq), b = h.dirs[j].clone().applyQuaternion(gq), goal = a.lerp(b, 0.35 + 0.4 * u);
        goal.y -= (long ? 0.5 : 0.15) * u; const ex = this.cfg.hair; if (ex && long && /tail/.test(h.c[0].name)) { const sx = /_L_/.test(h.c[0].name) ? 1 : -1, H = [[0.36, -1, -0.5], [0.22, -1, -0.52], [0.1, -1, -0.38]][j] || [0.1, -1, -0.3]; goal.set(sx * H[0], H[1], H[2] * lerp(0.55, 1, this.sit)).normalize().applyQuaternion(gq); }
        goal.addScaledVector(V(1, 0, 0.6).applyQuaternion(gq), w1 * (0.3 + u)).normalize();
        s.v.addScaledVector(goal.clone().sub(s.d), dt * 46).multiplyScalar(Math.exp(-dt * 5)); s.d.addScaledVector(s.v, dt).normalize(); let d = s.d.clone();
        if (bench && !h.front) { // 座面で折れて後ろへ流れ、壁の手前で止まる
          const st = h.c[j].getWorldPosition(V()).sub(org).applyQuaternion(inv), l = h.c[j].getWorldPosition(V()).distanceTo(h.c[j + 1].getWorldPosition(V())), dl = d.clone().applyQuaternion(inv); let end = st.clone().addScaledVector(dl, l);
          if (end.y < bench.y + 0.03) { const dy = clamp((bench.y + 0.03 - st.y) / l, -0.98, 0.5), hz = Math.sqrt(1 - dy * dy), sx = Math.sign(dl.x || 1) * Math.min(0.55, Math.abs(dl.x) + 0.18); const f = V(sx, 0, -1).normalize().multiplyScalar(hz); dl.set(f.x, dy, f.z); end = st.clone().addScaledVector(dl, l); }
          if (end.z < -bench.back) { dl.z = (-bench.back - st.z) / l; dl.x += Math.sign(dl.x || 1) * 0.5; dl.normalize(); }
          d = dl.applyQuaternion(gq);
        }
        this.aim(h.c[j], h.c[j + 1], d, h.front && !long ? 0.45 : 0.9);
      }
    }
  }
}
// 向き：付け根・中・先。前は太ももに沿って膝の手前で落ちる、横と後ろは座面へ下ろす
const SKIRT = [["F", [[0, -0.3, 1], [0, -0.42, 1], [0, -1.5, 1]]], ["F_L", [[0.16, -0.4, 1], [0.05, -0.55, 1], [0, -1.6, 1]]], ["F_R", [[-0.16, -0.4, 1], [-0.05, -0.55, 1], [0, -1.6, 1]]],
  ["L", [[0.6, -1, 0.35], [0.22, -1, 0.5], [0.1, -1, 0.7]]], ["R", [[-0.6, -1, 0.35], [-0.22, -1, 0.5], [-0.1, -1, 0.7]]], ["B_L", [[0.3, -1, -0.25], [0.1, -0.2, 1], [0, -0.1, 1]]], ["B_R", [[-0.3, -1, -0.25], [-0.1, -0.2, 1], [0, -0.1, 1]]], ["B", [[0, -1, -0.25], [0, -0.2, 1], [0, -0.1, 1]]]];
// 手の位置は体の正面を +z、左手側を +x とした実寸（m）
const base = { hip: 0.53, lean: 0.03, twist: 0, roll: 0, hp: 0, hr: 0, nod: 0, kick: 0, legs: 0, lh: [0.1, 0.715, 0.17], rh: [-0.1, 0.715, 0.17], lp: [1, -0.5, -0.6], rp: [-1, -0.5, -0.6], lf: [-0.35, -0.35, 1], rf: [0.35, -0.35, 1] };
export const POSES = {
  sit: { ...base, kick: 0.25 },
  sleep: { ...base, lean: 0.16, roll: 0.05, hp: 0.36, hr: -0.1, nod: 0.2, lh: [0.045, 0.72, 0.18], rh: [-0.045, 0.72, 0.18] },
  wake: { ...base, lean: -0.02, hp: -0.08 },
  stretch: { ...base, lean: -0.16, hp: -0.32, legs: 0.35, lh: [0.3, 1.36, 0.02], rh: [-0.26, 1.42, 0], lp: [1, 0.1, -0.2], rp: [-1, 0.1, -0.2], lf: [0.2, 1, 0], rf: [-0.2, 1, 0] },
  pat1: { ...base, kick: 0.15, roll: 0.03, lh: [0.36, 0.62, 0.03], lp: [1, 0.2, -0.6], lf: [0.5, 0, 0.9] },
  pat2: { ...base, kick: 0.15, roll: 0.05, lh: [0.38, 0.5, 0.05], lp: [1, 0.2, -0.6], lf: [0.5, -0.2, 0.9] },
  hold: { ...base, kick: 0.3, twist: 0.22, rh: [-0.05, 0.75, 0.24], lh: [0.08, 0.75, 0.23], rf: [0.8, 0.1, 0.7], lf: [-0.8, 0.1, 0.7] },
  sip: { ...base, lean: -0.05, hp: -0.2, twist: 0.12, kick: 0.1, rh: [-0.05, 0.94, 0.25], lh: [0.09, 0.9, 0.24], rf: [0.7, 0.5, 0.4], lf: [-0.7, 0.5, 0.4] },
  glad: { ...base, lean: 0.02, hr: 0.14, roll: 0.05, kick: 0.6, twist: 0.2, rh: [-0.05, 0.78, 0.24], lh: [0.08, 0.78, 0.23], rf: [0.8, 0.1, 0.7], lf: [-0.8, 0.1, 0.7] },
  cheek: { ...base, hr: 0.12, hp: 0.05, kick: 0.5, lh: [0.128, 0.925, 0.125], lp: [1, -0.7, 0], lf: [-0.12, 1, 0.12], rh: [-0.128, 0.925, 0.125], rp: [-1, -0.7, 0], rf: [0.12, 1, 0.12] },
  show: { ...base, lean: 0.06, kick: 0.2, lh: [0.115, 0.86, 0.27], rh: [-0.115, 0.86, 0.27], lf: [-0.5, 0.5, 0.6], rf: [0.5, 0.5, 0.6] },
  care: { ...base, lean: 0.14, hr: -0.1, lh: [0.08, 0.74, 0.22], rh: [-0.08, 0.74, 0.22] },
  window: { ...base, twist: -0.35, kick: 0.2, lh: [0.1, 0.72, 0.16], rh: [-0.22, 0.6, 0.02], rp: [-1, 0.2, -0.6] },
  prim: { ...base, lean: 0.02, lh: [0.075, 0.725, 0.22], rh: [-0.075, 0.725, 0.22], lf: [-0.1, -0.3, 1], rf: [0.1, -0.3, 1] },
  clasp: { ...base, lean: 0.03, hr: 0.04, lh: [0.045, 0.84, 0.2], rh: [-0.045, 0.835, 0.2], lf: [-0.55, 0.75, 0.2], rf: [0.55, 0.75, 0.2], lp: [1, -0.8, -0.2], rp: [-1, -0.8, -0.2] },
  cross: { ...base, lean: -0.02, lh: [-0.085, 0.865, 0.19], rh: [0.085, 0.83, 0.225], lp: [1, -0.9, 0.1], rp: [-1, -0.9, 0.1], lf: [-1, 0.15, 0], rf: [1, 0.1, 0] },
  chin: { ...base, lean: 0.04, hr: -0.08, lh: [0.055, 0.985, 0.17], lp: [0.9, -1, 0.1], lf: [-0.35, 0.95, 0.1], rh: [0.06, 0.8, 0.2], rp: [-1, -0.7, 0], rf: [1, 0.1, 0.1] },
  wave: { ...base, roll: 0.05, lean: 0.03, lh: [0.36, 1.2, 0.12], lp: [1, -0.6, -0.3], lf: [0, 1, 0.1], kick: 0.4 },
  salute: { ...base, lean: -0.02, rh: [-0.135, 1.135, 0.12], rp: [-1, 0.1, 0.1], rf: [0.75, 0.62, 0.1], lh: [0.1, 0.72, 0.18] },
  scan: { ...base, lean: 0.03, hp: -0.05, lh: [0.09, 0.73, 0.2], rh: [-0.09, 0.73, 0.2] },
  calc: { ...base, lean: 0.07, hp: 0.16, lh: [0.05, 0.8, 0.25], lf: [-0.5, 0.45, 0.7], rh: [-0.055, 0.82, 0.255], rf: [0.5, -0.1, 0.8], rp: [-1, -0.7, -0.2], lp: [1, -0.7, -0.2] },
  write: { ...base, lean: 0.14, hp: 0.2, twist: -0.1, lh: [0.1, 0.715, 0.23], rh: [-0.05, 0.755, 0.27], rf: [0.35, -0.6, 0.7] },
  petcat: { ...base, twist: 0.3, roll: -0.05, lh: [0.36, 0.58, -0.06], lp: [1, 0.1, -0.5], lf: [0.5, -0.05, -0.8] },
  point: { ...base, lean: 0.06, rh: [-0.13, 0.99, 0.2], rf: [0.05, 1, 0.25], rp: [-1, -0.7, 0], lh: [0.09, 0.73, 0.17] },
  pray: { ...base, lean: 0.06, hp: 0.2, lh: [0.03, 0.87, 0.19], rh: [-0.03, 0.865, 0.19], lf: [-0.25, 1, 0.12], rf: [0.25, 1, 0.12], lp: [1, -0.8, -0.2], rp: [-1, -0.8, -0.2] },
  nibble: { ...base, hp: 0.04, kick: 0.2, lh: [0.03, 0.89, 0.215], rh: [-0.035, 0.885, 0.215], lf: [-0.4, 0.85, 0.2], rf: [0.4, 0.85, 0.2], lp: [1, -0.8, 0], rp: [-1, -0.8, 0] },
  hair: { ...base, hr: 0.1, roll: 0.03, lh: [0.185, 0.93, 0.1], lp: [1, -0.5, -0.2], lf: [-0.4, 0.9, 0.1], rh: [-0.06, 0.73, 0.19] },
  peek: { ...base, lean: 0.24, hp: -0.1, hr: 0.14, kick: 0.4, lh: [0.14, 0.7, 0.24], rh: [-0.14, 0.7, 0.24] },
  hug: { ...base, lean: 0.05, hp: 0.12, lh: [-0.02, 0.83, 0.23], rh: [0.02, 0.8, 0.25], lf: [-1, 0.1, 0.2], rf: [1, 0.1, 0.2], lp: [1, -0.6, 0.1], rp: [-1, -0.6, 0.1] },
  moon: { ...base, twist: -0.4, hp: -0.16, roll: 0.04, lh: [0.08, 0.73, 0.17], rh: [-0.2, 0.6, 0.02], rp: [-1, 0.2, -0.6] },
  sing: { ...base, lean: -0.03, hp: -0.06, lh: [0.05, 0.85, 0.2], rh: [-0.05, 0.845, 0.2], lf: [-0.5, 0.8, 0.2], rf: [0.5, 0.8, 0.2], lp: [1, -0.8, -0.2], rp: [-1, -0.8, -0.2] },
  hide: { ...base, lean: 0.07, hr: 0.1, kick: 0.5, lh: [0.09, 0.62, -0.13], rh: [-0.09, 0.62, -0.13], lp: [1, -0.1, -0.5], rp: [-1, -0.1, -0.5], lf: [-0.8, -0.2, -0.4], rf: [0.8, -0.2, -0.4] },
  offer: { ...base, lean: 0.15, hr: 0.05, lh: [0.105, 0.86, 0.33], rh: [-0.105, 0.86, 0.33], lf: [-0.35, 0.35, 0.9], rf: [0.35, 0.35, 0.9] },
  gift: { ...base, lean: 0.12, hr: 0.08, lh: [0.085, 0.82, 0.3], rh: [-0.085, 0.82, 0.3], lf: [-0.4, 0.1, 0.9], rf: [0.4, 0.1, 0.9] },
  sulk: { ...base, lean: -0.03, hr: -0.08, twist: -0.2, lh: [-0.085, 0.865, 0.19], rh: [0.085, 0.83, 0.225], lp: [1, -0.9, 0.1], rp: [-1, -0.9, 0.1], lf: [-1, 0.15, 0], rf: [1, 0.1, 0] },
  think: { ...base, hr: -0.16, hp: -0.06, kick: 0.15, twist: 0.1, lh: [0.05, 0.84, 0.2], lp: [0.8, -0.8, 0], lf: [-0.3, 1, 0.2] },
};

// ひざ掛け（座っている間ずっと掛けている）
export function makeBlanket(k, rs = 1, col = ["#2f8f96", "rgba(13,60,78,.35)", "#f6e9d2"]) {
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  g.fillStyle = col[0]; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4; i++) { g.fillStyle = "rgba(255,255,255,.16)"; g.fillRect(i * 64 + 8, 0, 22, 256); g.fillRect(0, i * 64 + 8, 256, 22); g.fillStyle = col[1]; g.fillRect(i * 64 + 40, 0, 6, 256); g.fillRect(0, i * 64 + 40, 256, 6); }
  g.fillStyle = col[2]; g.fillRect(0, 0, 256, 9); g.fillRect(0, 247, 256, 9);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1.4, 1); t.anisotropy = 4;
  const path = [[-0.2, 0.6], [-0.15, 0.672], [-0.06, 0.685], [0.05, 0.675], [0.14, 0.66], [0.23, 0.638], [0.32, 0.608], [0.4, 0.545], [0.43, 0.45], [0.435, 0.28], [0.43, 0.02]], U = 28, pos = [], uv = [], idx = [];
  path.forEach(([z, y], j) => { for (let i = 0; i <= U; i++) { const u = i / U * 2 - 1, a = Math.abs(u), front = clamp((j - 6) / 4, 0, 1), W = lerp(0.262, 0.215, j / 10);
    const x = W * Math.sin(Math.min(1, a * 1.25) * Math.PI / 2) * Math.sign(u) + (a > 0.8 ? Math.sign(u) * (a - 0.8) * 0.12 : 0), drop = (y - 0.432) * Math.pow(a, 3.2) * (1 - front), rip = Math.sin(u * 17 + j) * 0.007 * (0.3 + a) ;
    const yy = Math.max(y - drop, front ? 0 : 0.43) - (1 - front) * 0.02 * (1 - Math.min(1, a * 3)) * 0.8 + rip * 0.5; pos.push(x * (0.5 + 0.5 * rs) / k, (0.44 + (yy - 0.44) * rs) / k, (z + rip * (0.4 + front * 1.6)) * rs / k); uv.push(i / U, j / 10); } });
  for (let j = 0; j < path.length - 1; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + U + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.22 }));
  const h = geo.clone(), P = h.attributes.position, N = h.attributes.normal; for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i) + N.getX(i) * 0.004, P.getY(i) + N.getY(i) * 0.004, P.getZ(i) + N.getZ(i) * 0.004);
  m.add(new THREE.Mesh(h, new THREE.MeshBasicMaterial({ color: 0x123f49, side: THREE.BackSide }))); m.frustumCulled = false; return m;
}
