// st_hair.js — 髪の流れ。根元から毛先へ向かう向きをモデルの形から計算し、毛束の線をその向きに沿わせる（読み込み時に1回だけ）
import * as THREE from "three";

/* 毛束の型：横8・縦8マスで繰り返す模様。R 大きな濃淡 / G 細かい濃淡 / B 太い線 / A 細い線 */
let TEX = null;
export function strandTexture() {
  if (TEX) return TEX;
  const W = 1024, H = 256, C = 8, d = new Uint8Array(W * H * 4);
  const rnd = (i, j, k) => { let x = Math.imul((i & 7) + 1, 374761393) ^ Math.imul((j & 7) + 1, 668265263) ^ Math.imul(k + 1, 1274126177); x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
  const noise = (x, y, k) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), m = (a, b, t) => a + (b - a) * t; return m(m(rnd(i, j, k), rnd(i + 1, j, k), u), m(rnd(i, j + 1, k), rnd(i + 1, j + 1, k), u), v); };
  const line = (x, y, k, w) => { const e = 1 / 128, n = noise(x, y, k), g = Math.abs(noise(x + e, y, k) - noise(x - e, y, k)) / 2 + 1e-4, on = Math.min(1, Math.max(0, (noise(x, y + 4.5, k + 9) - 0.22) * 3)); return Math.max(0, 1 - Math.max(0, Math.abs(n - 0.5) / g - w * on) / 3) * on * Math.min(1, g * 90); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = x / W * C, v = y / H * C, o = (y * W + x) * 4; d[o] = noise(u, v, 1) * 255; d[o + 1] = noise(u, v, 2) * 255; d[o + 2] = line(u, v, 3, 2.6) * 255; d[o + 3] = line(u, v, 4, 1.6) * 255; }
  TEX = new THREE.DataTexture(d, W, H); TEX.wrapS = TEX.wrapT = THREE.RepeatWrapping; TEX.minFilter = THREE.LinearMipmapLinearFilter; TEX.magFilter = THREE.LinearFilter; TEX.generateMipmaps = true; TEX.anisotropy = 4; TEX.needsUpdate = true;
  return TEX;
}

const V = (a, i) => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.sqrt(dot(a, a));

/* 各点に (cos, sin, 根元からの長さ, 線の細かさ) を付ける。(cos, sin) の長さは 1〜2 で、2 に近いほど毛先 */
export function hairFlow(mesh, head) {
  const g = mesh.geometry, p = g.attributes.position, ix = g.index, w = head.w, map = new Map(), of = new Map(), P = [], tri = [];
  for (let i = 0; i < ix.count; i++) {
    const v = ix.getX(i); if (of.has(v)) continue; const q = [(p.getX(v) - head.x) / w, (p.getY(v) - head.y) / w, (p.getZ(v) - head.z) / w], k = q.map((x) => Math.round(x * 800)).join();
    if (!map.has(k)) { map.set(k, P.length / 3); P.push(...q); } of.set(v, map.get(k));
  }
  const n = P.length / 3, nb = Array.from({ length: n }, () => new Map());
  for (let i = 0; i < ix.count; i += 3) { const t = [0, 1, 2].map((k) => of.get(ix.getX(i + k))); if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue; tri.push(t); for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const l = len(sub(V(P, t[a]), V(P, t[b]))); nb[t[a]].set(t[b], l); nb[t[b]].set(t[a], l); } }
  // つながった房ごとに分ける
  const comp = new Int32Array(n).fill(-1), comps = []; for (let i = 0; i < n; i++) { if (comp[i] >= 0) continue; const s = [i], c = []; comp[i] = comps.length; while (s.length) { const a = s.pop(); c.push(a); for (const b of nb[a].keys()) if (comp[b] < 0) { comp[b] = comps.length; s.push(b); } } comps.push(c); }
  const crown = [0, 0.25, 1.45], near = (i) => { const q = V(P, i); return Math.hypot(q[0], q[1] - 0.1, (q[2] - 0.2) * 0.92); }, walk = (from) => { const D = new Float64Array(n).fill(1e9), Q = []; for (const [i, d] of from) { D[i] = d; Q.push(i); } let h = 0; const inq = new Uint8Array(n); while (h < Q.length) { const a = Q[h++]; inq[a] = 0; for (const [b, l] of nb[a]) if (D[a] + l < D[b] - 1e-9) { D[b] = D[a] + l; if (!inq[b]) { inq[b] = 1; Q.push(b); } } } return D; };
  const seed = [], pin = new Float64Array(n), tc = new Float64Array(n), ts = new Float64Array(n);
  for (const c of comps) {
    const onHead = c.filter((i) => near(i) < 1.42 && P[i * 3 + 2] > -0.75), cap = onHead.length > 0.35 * c.length && c.length > 60 || onHead.length > 90;
    const by = (f) => c.reduce((a, b) => (f(b) < f(a) ? b : a)), dc = (i) => len(sub(V(P, i), crown)), root = cap ? by(dc) : by((i) => near(i) - 0.15 * P[i * 3 + 2]), r0 = V(P, root);
    // 頭：つむじからの距離。結んだ髪など：頭にいちばん近いところが根元
    const R = cap ? 0.35 : 0.22, from = c.filter((i) => len(sub(V(P, i), r0)) < R); for (const i of from) seed.push([i, cap ? len(sub(V(P, i), r0)) : 1.2 + len(sub(V(P, i), r0)) * 0.3]);
    if (cap || onHead.length > 0.8 * c.length) for (const i of onHead) { const a = Math.atan2(P[i * 3], -P[i * 3 + 1]); pin[i] = 1; tc[i] = Math.cos(a); ts[i] = Math.sin(a); }
    else {
      // 房の中心線のまわりの角度を、根元の輪だけに与える
      const m = [0, 0, 0]; for (const i of c) for (let k = 0; k < 3; k++) m[k] += P[i * 3 + k] / c.length; let ax = sub(m, r0); const L = len(ax) || 1; ax = ax.map((x) => x / L);
      const far = Math.max(...c.map((i) => dot(sub(V(P, i), r0), ax))), lim = far * 0.3, ring = c.filter((i) => dot(sub(V(P, i), r0), ax) < lim), o = [0, 0, 0]; for (const i of ring) for (let k = 0; k < 3; k++) o[k] += P[i * 3 + k] / ring.length;
      let e1 = cross(ax, Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]); const l1 = len(e1); e1 = e1.map((x) => x / l1); const e2 = cross(ax, e1); let s1 = 1e-6, s2 = 1e-6; for (const i of ring) { const q = sub(V(P, i), o); s1 += dot(q, e1) ** 2; s2 += dot(q, e2) ** 2; } s1 = Math.sqrt(s1); s2 = Math.sqrt(s2);
      for (const i of ring) { const q = sub(V(P, i), o), a = Math.atan2(dot(q, e1) / s1, -dot(q, e2) / s2); pin[i] = 0.6; tc[i] = Math.cos(a); ts[i] = Math.sin(a); }
    }
  }
  const D = walk(seed), tips = []; for (let i = 0; i < n; i++) if (D[i] > 1.3 && D[i] < 1e8 && [...nb[i].keys()].every((b) => D[b] <= D[i] + 1e-6)) tips.push([i, 0]); const E = walk(tips);
  // 面ごとに「毛先へ向かう向き」を出して、まわりとならす
  const T = tri.map((t) => { const a = V(P, t[0]), b = V(P, t[1]), c = V(P, t[2]), N = cross(sub(b, a), sub(c, a)), A2 = len(N) || 1e-9, u = N.map((x) => x / A2), g3 = [cross(u, sub(c, b)), cross(u, sub(a, c)), cross(u, sub(b, a))].map((e) => e.map((x) => x / A2)); const f = [0, 1, 2].map((k) => g3[0][k] * D[t[0]] + g3[1][k] * D[t[1]] + g3[2][k] * D[t[2]]), l = len(f) || 1; return { t, u, A: A2 / 2, g: g3, f: f.map((x) => x / l) }; }).filter((x) => x.A > 1e-7);
  for (let k = 0; k < 6; k++) { const S = new Float64Array(n * 3); for (const x of T) for (const i of x.t) for (let q = 0; q < 3; q++) S[i * 3 + q] += x.f[q] * x.A; for (const x of T) { let f = [0, 1, 2].map((q) => S[x.t[0] * 3 + q] + S[x.t[1] * 3 + q] + S[x.t[2] * 3 + q]); const d = dot(f, x.u); f = f.map((v, q) => v - d * x.u[q]); const l = len(f); if (l > 1e-9) x.f = f.map((v) => v / l); } }
  // 「流れに沿って変わらない」値を求める（最小二乗）
  const K = Array.from({ length: n }, () => new Map()), add = (i, j, v) => K[i].set(j, (K[i].get(j) || 0) + v), B = [new Float64Array(n), new Float64Array(n)];
  for (const x of T) { const d = x.g.map((q) => dot(q, x.f)); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) add(x.t[i], x.t[j], x.A * (d[i] * d[j] + 0.006 * dot(x.g[i], x.g[j]))); const m = x.A / 3 * 30; for (const i of x.t) if (pin[i]) { add(i, i, m * pin[i]); B[0][i] += m * pin[i] * tc[i]; B[1][i] += m * pin[i] * ts[i]; } }
  for (let i = 0; i < n; i++) add(i, i, 1e-7); const rows = K.map((m) => [Int32Array.from(m.keys()), Float64Array.from(m.values())]), dg = K.map((m, i) => m.get(i));
  const solve = (b, x) => { const r = new Float64Array(n), z = new Float64Array(n), d = new Float64Array(n), q = new Float64Array(n), mul = (v, o) => { for (let i = 0; i < n; i++) { const [c, a] = rows[i]; let s = 0; for (let k = 0; k < c.length; k++) s += a[k] * v[c[k]]; o[i] = s; } }; mul(x, q); let rz = 0; for (let i = 0; i < n; i++) { r[i] = b[i] - q[i]; z[i] = r[i] / dg[i]; d[i] = z[i]; rz += r[i] * z[i]; } const end = rz * 1e-10 + 1e-18; for (let it = 0; it < 500 && rz > end; it++) { mul(d, q); let dq = 0; for (let i = 0; i < n; i++) dq += d[i] * q[i]; const al = rz / dq; let nz = 0; for (let i = 0; i < n; i++) { x[i] += al * d[i]; r[i] -= al * q[i]; z[i] = r[i] / dg[i]; nz += r[i] * z[i]; } const be = nz / rz; rz = nz; for (let i = 0; i < n; i++) d[i] = z[i] + be * d[i]; } return x; };
  const c = solve(B[0], tc.slice()), s = solve(B[1], ts.slice()); for (let i = 0; i < n; i++) { const l = Math.hypot(c[i], s[i]); if (l < 1e-5) { c[i] = 1; s[i] = 0; } else { c[i] /= l; s[i] /= l; } }
  // 1まわりぶんの線が広がりすぎる所は細かく、詰まる所は粗くする
  let G = new Float64Array(n), M = new Float64Array(n); for (const x of T) { const d = [0, 1, 2].map((q) => x.g[0][q] * c[x.t[0]] + x.g[1][q] * c[x.t[1]] + x.g[2][q] * c[x.t[2]]), e = [0, 1, 2].map((q) => x.g[0][q] * s[x.t[0]] + x.g[1][q] * s[x.t[1]] + x.g[2][q] * s[x.t[2]]), v = Math.log2(1 / Math.max(0.02, Math.hypot(len(d), len(e)))); for (const i of x.t) { G[i] += v * x.A; M[i] += x.A; } }
  for (let i = 0; i < n; i++) G[i] = M[i] ? G[i] / M[i] : 0; for (let k = 0; k < 5; k++) { const O = G.slice(); for (let i = 0; i < n; i++) { let a = O[i] * 2, m = 2; for (const b of nb[i].keys()) { a += O[b]; m++; } G[i] = a / m; } }
  const out = new Float32Array(p.count * 4); for (const [v, i] of of) { const m = 1 + Math.max(0, 1 - E[i] / 0.9); out[v * 4] = c[i] * m; out[v * 4 + 1] = s[i] * m; out[v * 4 + 2] = Math.min(D[i], 30); out[v * 4 + 3] = Math.min(3.5, Math.max(-2, G[i])); }
  g.setAttribute("aFlow", new THREE.BufferAttribute(out, 4));
}

/* 輪郭のカクカクを取る：面を4つに割り、点の向きに合わせて少しふくらませる。角（向きが大きく変わる所）はそのまま */
export function roundOff(mesh, part, amount = 0.8) {
  const g = mesh.geometry, ix = g.index, p = g.attributes.position, nr = g.attributes.normal; if (!ix || !nr || Object.keys(g.morphAttributes).length || ix.count > 60000) return;
  const ears = part === "body" && /miyako/i.test(mesh.name + mesh.material.name) ? 0.9 : 0;   // ミヤコの耳は、内側の桃色が薄い板で重なっているので動かさない
  const S = new Map(), key = (v) => `${Math.round(p.getX(v) * 1e4)},${Math.round(p.getY(v) * 1e4)},${Math.round(p.getZ(v) * 1e4)}`, used = new Map(), old = [];
  for (let i = 0; i < ix.count; i++) { const v = ix.getX(i); if (used.has(v)) continue; used.set(v, old.length); old.push(v); const k = key(v), n = [nr.getX(v), nr.getY(v), nr.getZ(v)], s = S.get(k); if (s) { s.n[0] += n[0]; s.n[1] += n[1]; s.n[2] += n[2]; s.all.push(n); } else S.set(k, { n: n.slice(), all: [n], z: p.getZ(v) }); }
  for (const s of S.values()) { const l = len(s.n) || 1; s.n = s.n.map((x) => x / l); s.k = l > 1e-3 && s.all.every((n) => dot(n, s.n) > 0.80) ? 1 : 0; if (ears && s.z > ears) s.k = 0; if (part === "face") s.k *= 1 - Math.min(1, Math.max(0, (-s.n[1] - 0.35) / 0.4)); }   // 顔の正面は、目と口がのるので動かさない
  const names = Object.keys(g.attributes), src = names.map((n) => g.attributes[n]), size = src.map((a) => a.itemSize), get = ["getX", "getY", "getZ", "getW"], out = names.map(() => []);
  old.forEach((v) => src.forEach((a, k) => { for (let c = 0; c < size[k]; c++) out[k].push(a[get[c]](v)); }));
  const ji = names.indexOf("skinIndex"), wi = names.indexOf("skinWeight"), pi = names.indexOf("position"), ni = names.indexOf("normal"), mids = new Map(); let count = old.length; const info = old.map((v) => S.get(key(v)));
  const mid = (a, b) => {
    const k = a < b ? a * 1e6 + b : b * 1e6 + a, h = mids.get(k); if (h !== undefined) return h;
    names.forEach((_, q) => { if (q === ji || q === wi) return; const s = size[q], o = out[q], m = []; for (let c = 0; c < s; c++) m.push((o[a * s + c] + o[b * s + c]) / 2);
      if (q === ni) { const l = len(m) || 1; for (let c = 0; c < 3; c++) m[c] /= l; }
      if (q === pi) { const A = info[a], B = info[b], e = sub(V(o, b), V(o, a)), da = dot(e, A.n) * A.k, db = -dot(e, B.n) * B.k, lim = len(e) * 0.16; let d = [0, 1, 2].map((c) => -amount * 0.25 * (da * A.n[c] + db * B.n[c])); const l = len(d); if (l > lim) d = d.map((x) => x * lim / l); for (let c = 0; c < 3; c++) m[c] += d[c]; }
      o.push(...m); });
    if (ji >= 0) { const J = out[ji], W = out[wi], t = new Map(); for (const v of [a, b]) for (let c = 0; c < 4; c++) { const w = W[v * 4 + c]; if (w > 0) t.set(J[v * 4 + c], (t.get(J[v * 4 + c]) || 0) + w); } const top = [...t].sort((x, y) => y[1] - x[1]).slice(0, 4), sum = top.reduce((x, y) => x + y[1], 0) || 1; for (let c = 0; c < 4; c++) { J.push(top[c]?.[0] || 0); W.push((top[c]?.[1] || 0) / sum); } }
    mids.set(k, count); return count++;
  };
  const idx = []; for (let i = 0; i < ix.count; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => used.get(ix.getX(i + k))), d = mid(a, b), e = mid(b, c), f = mid(c, a); idx.push(a, d, f, d, b, e, f, e, c, d, e, f); }
  const ng = new THREE.BufferGeometry(); names.forEach((n, k) => ng.setAttribute(n, k === ji ? new THREE.BufferAttribute(Uint16Array.from(out[k]), 4) : new THREE.BufferAttribute(Float32Array.from(out[k]), size[k])));
  ng.setIndex(count > 65535 ? new THREE.BufferAttribute(Uint32Array.from(idx), 1) : new THREE.BufferAttribute(Uint16Array.from(idx), 1)); ng.name = g.name; ng.userData = g.userData; mesh.geometry = ng; g.dispose();
}
