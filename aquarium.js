// cuse aquarium.js — 触れるメモロビ（水族館）
// 絵は「水だけの背景」「キャラ」「目」の3枚。水・光・魚・ジンベエザメ・くらげはすべてコードで描く
// 層の順番：背景 → 3Dの生き物 → 光の筋と波紋 → 窓枠と床 → 手前のキャラ → 手前の光の粒
import * as THREE from './three.module.js';
const $ = id => document.getElementById(id);
const A = window.AQ_ASSETS || {};
const src = n => A[n] || n;
const IMG = 1170 / 2534, T0 = 0.5;               // T0: 画像の縦いっぱい＝距離dで高さd
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const stage = $('stage'), cv = $('cv');
const R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
R.outputColorSpace = THREE.LinearSRGBColorSpace; R.autoClear = false;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, 1, 1, 90);
const world = new THREE.Group(); scene.add(world);

const load = n => new Promise((ok, ng) => new THREE.TextureLoader().load(src(n), t => { t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; ok(t); }, undefined, () => ng(new Error(n))));
const [tPlate, tChar, tEyes, tMap, tWt] = await Promise.all(['aq_plate.webp', 'aq_char.webp', 'aq_eyes.webp', 'aq_map.png', 'aq_wt.png'].map(load));
[tPlate, tMap].forEach(t => { t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; });

// ---- 共通の値 ----
const U = {
  t: { value: 0 }, plate: { value: tPlate }, map: { value: tMap },
  frac: { value: new THREE.Vector2(1, 1) }, res: { value: new THREE.Vector2(1, 1) },
  par: { value: new THREE.Vector2() },            // 傾き・ドラッグによる視差
  night: { value: 0 }, dusk: { value: 0 },
  rip: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, -99, 0)) },
};
const GL = `
precision highp float;
uniform float t, night, dusk; uniform sampler2D plate, map; uniform vec2 frac, res, par; uniform vec4 rip[6];
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
// 水面の網目の光
float caus(vec2 p,float tt){mat2 m=mat2(-.667,-.333,.667,-.667);float a=1.;vec2 q=p;for(int i=0;i<3;i++){q=m*q+vec2(tt*.13,tt*.09)*(i==1?-1.:1.);vec2 f=fract(q+.18*vec2(sin(q.y*2.1+tt*.5),cos(q.x*1.9-tt*.4)))-.5;a=min(a,length(f));q*=1.32;}return pow(clamp(1.-a*1.55,0.,1.),7.)*3.2;}
vec3 grade(vec3 c){float l=dot(c,vec3(.3,.55,.15));
  vec3 d=l<.42?mix(vec3(.075,.07,.23),vec3(.60,.33,.56),smoothstep(0.,.42,l)):mix(vec3(.60,.33,.56),vec3(1.,.74,.66),smoothstep(.42,.9,l));d=mix(d,c*vec3(1.,.72,.95),.10);
  vec3 n=mix(vec3(l),c,.75)*vec3(.12,.24,.46)+vec3(.0,.008,.035);
  c=mix(c,d,dusk);return mix(c,n,night);}
vec2 imgUV(vec2 s,float depth){return .5+(s-.5)*frac*.955+par*depth;}
`;
const FSQ = new THREE.PlaneGeometry(2, 2);
const quad = (order, frag, extra = {}, opt = {}) => {
  const m = new THREE.Mesh(FSQ, new THREE.ShaderMaterial({
    uniforms: { ...U, ...extra }, depthTest: false, depthWrite: false, transparent: true, ...opt,
    vertexShader: 'varying vec2 s;void main(){s=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: GL + 'varying vec2 s;' + frag }));
  m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m;
};

// 背景（ガラスの向こうは水でゆらぐ・床の光は動く）
const plateFn = `
vec3 bgCol(vec2 uv){
  vec3 m=texture2D(map,uv).rgb; float y=1.-uv.y;
  vec2 w=vec2(ns(uv*vec2(9.,20.)+t*.35)-.5,ns(uv*vec2(8.,24.)-t*.3+7.)-.5);
  float sf=smoothstep(.17,.0,y);
  vec2 q=uv+w*m.r*(.0035+.022*sf)+vec2(0.,.004*sf*sin(uv.x*40.+t*1.3));
  q+=w*m.g*.013;
  vec3 c=texture2D(plate,q).rgb;
  float lum=dot(c,vec3(.3,.6,.1));
  vec2 fp=vec2(uv.x*1.1+y*.35,(y-uv.x*.25)*3.)*4.6;
  c+=vec3(.25,.75,1.)*caus(fp,t*1.5)*m.g*(.10+.32*lum);
  c+=vec3(.2,.7,1.)*caus(vec2(uv.x*7.,y*13.),t*1.7)*m.b*(.05+.28*lum);
  c+=vec3(.6,.9,1.)*sf*m.r*pow(ns(uv*vec2(26.,60.)+vec2(t*.5,t*.2)),4.)*.5;
  return c;}
`;
quad(0, plateFn + 'void main(){gl_FragColor=vec4(grade(bgCol(imgUV(s,.35))),1.);}');

// ---- 3Dの生き物 ----
const FOG = GL + `
vec3 water(){vec2 uv=imgUV(gl_FragCoord.xy/res,.35);return texture2D(plate,vec2(uv.x,max(uv.y,.47))).rgb;}
vec3 inWater(vec3 c,float d,float k){float f=exp(-max(d-19.,0.)*k);vec3 g=grade(mix(water(),c,f));return g+night*f*(c*vec3(.16,.34,.42)+vec3(.0,.03,.05));}
`;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const geoFrom = (pos, idx, attrs) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); for (const k in attrs) g.setAttribute(k, new THREE.Float32BufferAttribute(attrs[k][0], attrs[k][1])); g.setIndex(idx); g.computeVertexNormals(); return g; };
const lerpT = (T, s) => { for (let i = 1; i < T.length; i++) if (s <= T[i][0]) { let k = (s - T[i - 1][0]) / (T[i][0] - T[i - 1][0]); k = k * k * (3 - 2 * k); return T[i - 1].slice(1).map((v, j) => v + (T[i][j + 1] - v) * k); } return T[T.length - 1].slice(1); };
// 体＝断面を連ねる、ひれ＝輪郭から作る板。s=0が鼻先、1が尾のつけ根
function creature({ len, rings, segs, prof, fins, flat = 2 }) {
  const P = [], I = [], B = [];                   // B: s, 体の周り(-1下〜1上), 種類(0体 1ひれ)
  for (let i = 0; i <= rings; i++) { const s = i / rings, [w, h, cy] = lerpT(prof, s);
    for (let j = 0; j <= segs; j++) { const a = j / segs * Math.PI * 2, c = Math.cos(a), n = Math.sin(a), e = 2 / flat;
      P.push((.5 - s) * len, cy + Math.sign(n) * Math.abs(n) ** e * h, Math.sign(c) * Math.abs(c) ** e * w); B.push(s, n, 0); } }
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) { const a = i * (segs + 1) + j, b = a + segs + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const cap = P.length / 3; P.push(.5 * len, prof[0][3], 0); B.push(0, 0, 0); for (let j = 0; j < segs; j++) I.push(cap, j + 1, j);
  fins.forEach(f => { // f.pts: 輪郭[x,y]（閉じた形）。f.map で3Dへ
    const base = P.length / 3; const sh = new THREE.Shape(f.pts.map(p => new THREE.Vector2(p[0], p[1]))); if (f.curve) { sh.curves = []; const sp = new THREE.SplineCurve(f.pts.concat([f.pts[0]]).map(p => new THREE.Vector2(...p))); sh.setFromPoints(sp.getPoints(f.pts.length * 6)); }
    const g = new THREE.ShapeGeometry(sh, 6), q = g.attributes.position;
    for (let i = 0; i < q.count; i++) { const v = f.map(q.getX(i), q.getY(i)); P.push(v[0], v[1], v[2]); B.push(.5 - v[0] / len, f.up ?? .4, 1); }
    for (const k of g.index.array) I.push(base + k); });
  return geoFrom(P, I, { b: [B, 3] });
}
// ジンベエザメ
const SL = 13.5, SX = s => (.5 - s) * SL;
const sharkGeo = creature({ len: SL, rings: 60, segs: 30, flat: 2.35,
  prof: [[0, .55, .2, -.05], [.012, .82, .36, -.04], [.05, 1.12, .58, .02], [.12, 1.3, .82, .08], [.24, 1.34, 1.06, .1], [.38, 1.2, 1.08, .08], [.55, .84, .8, .06], [.72, .46, .48, .1], [.88, .2, .27, .16], [1, .1, .2, .22]],
  fins: [
    { curve: 0, up: .8, pts: [[SX(.47), .8], [SX(.53), 1.55], [SX(.585), 2.35], [SX(.605), 2.5], [SX(.612), 2.3], [SX(.6), 1.5], [SX(.615), .72]], map: (x, y) => [x, y, 0] },
    { up: .8, pts: [[SX(.75), .45], [SX(.79), .95], [SX(.815), 1.1], [SX(.81), .8], [SX(.82), .4]], map: (x, y) => [x, y, 0] },
    { up: .1, pts: [[SX(.76), -.25], [SX(.8), -.7], [SX(.825), -.78], [SX(.82), -.25]], map: (x, y) => [x, y, 0] },
    ...[1, -1].map(k => ({ up: .5, pts: [[SX(.215), .9], [SX(.27), 2.2], [SX(.335), 3.5], [SX(.375), 4.05], [SX(.385), 3.8], [SX(.365), 2.6], [SX(.335), 1.6], [SX(.325), .9]], map: (x, y) => [x, -.35 - (y - .9) * .42, k * y] })),
    ...[1, -1].map(k => ({ up: .3, pts: [[SX(.6), .5], [SX(.64), 1.15], [SX(.665), 1.25], [SX(.665), .4]], map: (x, y) => [x, -.35 - (y - .5) * .5, k * y] })),
    { up: .7, pts: [[SX(.965), .22], [SX(1.0), .75], [SX(1.06), 1.6], [SX(1.12), 2.35], [SX(1.145), 2.5], [SX(1.14), 2.15], [SX(1.11), 1.35], [SX(1.085), .75], [SX(1.08), .25], [SX(1.1), -.35], [SX(1.125), -1.2], [SX(1.12), -1.45], [SX(1.075), -1.05], [SX(1.02), -.3], [SX(.965), .05]], map: (x, y) => [x, y, 0] },
  ] });
const bendV = `
vec3 bend(vec3 p,vec3 b,float amp,float ph,float turn){float s=b.x;float k=s*s*1.05+.03;
  p.z+=amp*k*sin(ph-s*4.2)+turn*s*s; return p;}`;
const sharkU = { ph: { value: 0 }, turn: { value: 0 } };
const shark = new THREE.Mesh(sharkGeo, new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, uniforms: { ...U, ...sharkU },
  vertexShader: `attribute vec3 b;uniform float ph,turn;varying vec3 vb,vn,wp,op;varying float d;${bendV}
  void main(){vb=b;op=position;vec3 p=bend(position,b,1.15,ph,turn);float dz=1.15*2.1*b.x*sin(ph-b.x*4.2)/13.5;vec3 n=normal;n.x+=n.z*dz;
  vn=normalize(mat3(modelMatrix)*n);vec4 w=modelMatrix*vec4(p,1.);wp=w.xyz;vec4 v=viewMatrix*w;d=-v.z;gl_Position=projectionMatrix*v;}`,
  fragmentShader: FOG + `varying vec3 vb,vn,wp,op;varying float d;
  void main(){vec3 n=normalize(vn);if(!gl_FrontFacing)n=-n;float fin=vb.z,up=fin>.5?.5:n.y;
   float belly=fin>.5?0.:smoothstep(-.12,-.5,vb.y);
   vec3 c=mix(vec3(.035,.24,.52),vec3(.10,.46,.76),smoothstep(-.6,.95,up));
   // 水玉模様（列になった点＋淡い縦線）
   vec2 q=fin>.5?vec2(op.x*3.3,(abs(op.z)+op.y)*3.3):vec2(vb.x*31.,(atan(op.y,abs(op.z))+1.6)*4.6);
   vec2 id=floor(q),f=fract(q)-.5;float r=h21(id);float hd=smoothstep(.2,.02,vb.x);
   if(hd>.3&&fin<.5){q*=1.7;id=floor(q);f=fract(q)-.5;r=h21(id+3.);}
   f+=(vec2(r,h21(id+9.))-.5)*.3;float dot_=smoothstep(.2+.12*r,.11+.1*r,length(f*vec2(1.,1.05)))*step(.12,r);
   float ln=fin>.5?0.:smoothstep(.12,.03,abs(fract(vb.x*15.5)-.5))*.3*smoothstep(.12,.25,vb.x)*smoothstep(1.,.7,vb.x);
   c=mix(c,vec3(.62,.93,1.),(dot_*.85+ln)*(1.-belly)*(fin>.5?.6:1.)*smoothstep(-.1,.25,vb.y));
   c=mix(c,vec3(.50,.84,.96),belly*.85);
   // えら・目・口
   if(fin<.5){float g=smoothstep(.0035,.0012,abs(mod(vb.x-.185,.016)-.008))*step(.185,vb.x)*step(vb.x,.265)*smoothstep(.55,.35,abs(vb.y-.05));c*=1.-.5*g;
    float e=length(vec2((vb.x-.052)*13.5,(op.y-.0)));c=mix(c,vec3(.01,.05,.13),smoothstep(.10,.07,e));c+=smoothstep(.035,.02,length(vec2((vb.x-.049)*13.5,op.y-.03)))*.8;
    float mo=smoothstep(.03,.01,abs(op.y+.13+vb.x*1.2))*smoothstep(.055,.03,vb.x);c*=1.-.55*mo;}
   c+=vec3(.35,.8,1.)*caus(wp.xz*.42+wp.y*.1,t*1.6)*max(up,0.)*.42;
   float rim=pow(1.-abs(dot(n,normalize(vec3(0.,.0,1.)))),2.5);c+=vec3(.12,.42,.6)*rim*max(.25,up);
   gl_FragColor=vec4(inWater(c,d,.05),1.);}` }));
world.add(shark);

// 魚の群れ
const fishGeo = creature({ len: 1, rings: 9, segs: 8, prof: [[0, .012, .03, 0], [.1, .05, .13, .0], [.3, .085, .23, .005], [.5, .07, .215, 0], [.75, .035, .1, 0], [1, .01, .05, 0]],
  fins: [
    { up: .5, pts: [[-.43, .03], [-.6, .2], [-.72, .25], [-.62, .0], [-.72, -.25], [-.6, -.2], [-.43, -.03]], map: (x, y) => [x, y, 0] },
    { up: .7, pts: [[.22, .19], [.1, .33], [-.12, .3], [-.3, .16], [-.25, .08], [0, .18]], map: (x, y) => [x, y, 0] },
    { up: .2, pts: [[.0, -.18], [-.1, -.32], [-.2, -.28], [-.28, -.09]], map: (x, y) => [x, y, 0] }] });
const SCH = [ // 数・大きさ・縞・速さ・深さ
  { n: 70, sz: .62, k: 0, v: 3.1, d: 33 }, { n: 44, sz: .95, k: .5, v: 2.4, d: 27 }, { n: 16, sz: 1.55, k: 1, v: 1.7, d: 22.5 }, { n: 60, sz: .5, k: 0, v: 3.4, d: 40 }];
const N = SCH.reduce((a, s) => a + s.n, 0);
const fish = [], inst = new THREE.InstancedMesh(fishGeo, new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, uniforms: U,
  vertexShader: `attribute vec3 b;attribute vec4 fi;varying vec3 vb,vn,wp;varying float d;varying vec4 vi;
  void main(){vb=b;vi=fi;vec3 p=position;p.z+=.20*(b.x*b.x+.04)*sin(fi.x-b.x*3.6);mat4 m=modelMatrix*instanceMatrix;vn=normalize(mat3(m)*normal);vec4 w=m*vec4(p,1.);wp=w.xyz;vec4 v=viewMatrix*w;d=-v.z;gl_Position=projectionMatrix*v;}`,
  fragmentShader: FOG + `varying vec3 vb,vn,wp;varying float d;varying vec4 vi;
  void main(){vec3 n=normalize(vn);if(!gl_FrontFacing)n=-n;float k=vi.y;
   vec3 dk=mix(vec3(.02,.20,.50),vec3(.12,.50,.78),k),lt=mix(vec3(.10,.46,.80),vec3(.72,.95,.98),k);
   vec3 c=mix(dk,lt,smoothstep(-.7,.8,n.y*.6+vb.y*.5*(k>.8?-.3:1.)));
   if(k>.8){float st=smoothstep(.25,.5,abs(fract(vb.y*3.2+.2)-.5));c=mix(c,vec3(.25,.62,.82),(1.-st)*.45*(1.-vb.z));c=mix(c,vec3(.42,.80,.90),vb.z*.62);}
   float e=length(vec2((vb.x-.1)*1.,(vb.y-.3)*.11));if(vb.z<.5)c=mix(c,vec3(.01,.05,.14),smoothstep(.029,.020,e));
   c+=vec3(.3,.7,.9)*caus(wp.xz*.7,t*1.7)*max(n.y,0.)*.4;
   c+=vi.z*vec3(.5,.7,.6);
   gl_FragColor=vec4(inWater(c,d,.05+.02*(1.-k)),1.);}` }), N);
inst.frustumCulled = false; const fi = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); fishGeo.setAttribute('fi', fi); world.add(inst);

// 画像の位置(u,v 上が0)と距離 → 3Dの位置
const at = (u, v, d) => V((u - .5) * d * IMG * 1.0, (.5 - v) * d, -d);
const rnd = (a, b) => a + Math.random() * (b - a);
SCH.forEach((s, si) => { s.c = at(rnd(.2, .8), rnd(.2, .5), s.d); s.seed = si * 17.3;
  for (let i = 0; i < s.n; i++) fish.push({ s, si, p: s.c.clone().add(V(rnd(-3, 3), rnd(-2, 2), rnd(-2, 2))), v: V(rnd(-1, 1), 0, rnd(-.3, .3)).setLength(s.v), ph: rnd(0, 6), sz: s.sz * rnd(.8, 1.2), glow: 0, bold: Math.random() }); });
const food = [], scare = { p: V(), t: 0 }, lure = { p: V(), on: 0 };
const HAND = [.405, .468];                        // ホシノの手のひら（ガラスに触れている所）
const tmp = V(), des = V(), m4 = new THREE.Matrix4(), qx = V(), qy = V(), qz = V(), UP = V(0, 1, 0);
const stepFish = (dt, t) => {
  SCH.forEach(s => { const a = t * .16 * (s.v / 2.4) + s.seed; const vis = Math.sin(a * .37 + s.seed);
    s.c.copy(at(.5 + .62 * Math.sin(a), .33 + .13 * Math.sin(a * 1.7 + s.seed) , s.d + 4 * Math.cos(a * .8))); if (vis > .55 && s.k > .9) s.c.copy(at(HAND[0] - .06, HAND[1] - .02, 21.3)); });
  for (let i = 0; i < N; i++) { const f = fish[i], s = f.s, p = f.p, v = f.v;
    des.copy(s.c).sub(p); const dc = des.length(); des.multiplyScalar(.35 / Math.max(1, dc) * Math.min(1, dc / 2.5));
    let vx = 0, vy = 0, vz = 0, nn = 0; const sep = f.sz * 1.35;
    for (let j = (i + (frame & 1)) % 2; j < N; j += 2) { if (j === i) continue; const g = fish[j]; if (g.si !== f.si) continue; const dx = p.x - g.p.x, dy = p.y - g.p.y, dz = p.z - g.p.z, d2 = dx * dx + dy * dy + dz * dz; if (d2 < 9) { nn++; vx += g.v.x; vy += g.v.y; vz += g.v.z; if (d2 < sep * sep) { const k = (sep - Math.sqrt(d2)) / sep * 1.6; des.x += dx * k; des.y += dy * k * 1.3; des.z += dz * k; } } }
    if (nn) { tmp.set(vx / nn, vy / nn, vz / nn).sub(v).multiplyScalar(.12); des.add(tmp); }
    let boost = 1;
    if (food.length && f.bold > .15) { let bf = null, bd = 260; for (const c of food) { const d2 = p.distanceToSquared(c.p); if (d2 < bd) { bd = d2; bf = c; } } if (bf) { des.multiplyScalar(.4).add(tmp.copy(bf.p).sub(p).setLength(1.5)); boost = 1.7; if (bd < .5) { bf.life = 0; f.glow = 1; } } }
    if (lure.on > .02) { tmp.copy(lure.p).sub(p); const d = tmp.length(); if (d < 16 && f.bold > .25) { des.add(tmp.setLength(1.25 * lure.on * (d < 1.6 ? -.6 : 1))); boost = Math.max(boost, 1.35); } }
    if (scare.t > 0) { tmp.copy(p).sub(scare.p); const d = tmp.length(); if (d < 7.5) { des.add(tmp.setLength((1 - d / 7.5) * 9 * scare.t)); boost = 1 + 2.4 * scare.t; } }
    tmp.copy(p).sub(shark.position); const ds = tmp.length(); if (ds < 6) des.add(tmp.setLength((6 - ds) * .8));
    const top = -p.z * .36, bot = p.z * .16; if (p.y > top) des.y -= (p.y - top) * .6; if (p.y < bot) des.y += (bot - p.y) * .7;
    if (p.z > -20.6) des.z -= (p.z + 20.6) * 3; if (p.z < -46) des.z += .8;
    v.addScaledVector(des, dt * 3.2 * boost); v.y *= 1 - .5 * dt; const sp = v.length(), want = s.v * boost; v.multiplyScalar(1 + (want - sp) / Math.max(sp, .01) * Math.min(1, dt * 2.2));
    const ml = Math.hypot(v.x, v.z); if (Math.abs(v.y) > ml * .6) v.y = Math.sign(v.y) * ml * .6;
    p.addScaledVector(v, dt); f.ph += dt * (3.5 + v.length() * 2.7) / Math.sqrt(f.sz); f.glow = Math.max(0, f.glow - dt * 1.6);
    qx.copy(v).normalize(); qz.crossVectors(qx, UP).normalize(); qy.crossVectors(qz, qx); m4.makeBasis(qx, qy, qz); m4.scale(tmp.setScalar(f.sz)); m4.setPosition(p); inst.setMatrixAt(i, m4);
    fi.setXYZW(i, f.ph, s.k, f.glow + 0, 0); }
  inst.instanceMatrix.needsUpdate = true; fi.needsUpdate = true; scare.t = Math.max(0, scare.t - dt * 1.3);
};

// ジンベエザメの回遊（呼ぶとガラスの近くまで来る）
const sp0 = { a: -1.2, call: 0, yaw: 0, prev: V() };
const sharkPos = (a, call, o) => { const d = 33 - 7.5 * call + 6.5 * Math.cos(a) * (1 - .7 * call); return o.copy(at(.5 + 1.25 * Math.sin(a) * (1 - .06 * call), .215 + .07 * call + .05 * Math.sin(a * 2), d)); };
const stepShark = (dt, t) => { sp0.call += ((sp0.want || 0) - sp0.call) * dt * .5; let spd = .13 + .02 * sp0.call; const sa = Math.sin(sp0.a), far = Math.cos(sp0.a) > 0;
  if (Math.abs(sa) > .86) spd *= 2.4;                  // 窓の外にいる間は早回し
  if (sp0.want && !sp0.near) { if (Math.abs(sa) < .8) { if (far) spd *= 3.4; else sp0.near = 1; } else { sp0.a = Math.floor(sp0.a / 6.28319) * 6.28319 + 2.2; sp0.near = 1; } }
  sp0.a += dt * spd;
  sharkPos(sp0.a, sp0.call, shark.position); sharkPos(sp0.a + .06, sp0.call, tmp); qx.copy(tmp).sub(shark.position).normalize(); qx.y *= .55; qx.normalize(); qz.crossVectors(qx, UP).normalize(); qy.crossVectors(qz, qx);
  const roll = .1 * Math.sin(t * .3); qy.addScaledVector(qz, roll).normalize(); qz.crossVectors(qx, qy); m4.makeBasis(qx, qy, qz); shark.quaternion.setFromRotationMatrix(m4); sharkU.ph.value += dt * (1.25 + .4 * sp0.call); sharkU.turn.value = -.7 * Math.sin(sp0.a) ** 3; };

// くらげ（夜だけ）
const jelGeo = (() => { const P = [], I = [], B = []; const n = 18, m = 9; for (let i = 0; i <= m; i++) for (let j = 0; j <= n; j++) { const s = i / m, a = j / n * 6.2832, r = Math.sin(s * 1.75) * 1.0; P.push(Math.cos(a) * r, Math.cos(s * 1.75) * .8, Math.sin(a) * r); B.push(s, a, 0); }
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, b = a + n + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
  for (let k = 0; k < 9; k++) { const a = k / 9 * 6.2832, inner = k % 3 === 0, r = inner ? .3 : .85, w = inner ? .16 : .035, L = inner ? 2.6 : 4.2, b0 = P.length / 3; for (let i = 0; i <= 14; i++) { const s = i / 14; for (const e of [-1, 1]) { P.push(Math.cos(a) * r - Math.sin(a) * w * e * (1 - s * .7), -.1 - s * L, Math.sin(a) * r + Math.cos(a) * w * e * (1 - s * .7)); B.push(s, a, 1); } if (i < 14) { const q = b0 + i * 2; I.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); } } }
  return geoFrom(P, I, { b: [B, 3] }); })();
const jels = Array.from({ length: 7 }, (_, i) => { const u = { ph: { value: i * 1.7 }, hue: { value: i % 3 / 2 } };
  const m = new THREE.Mesh(jelGeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...U, ...u },
    vertexShader: `attribute vec3 b;uniform float ph,t;varying vec3 vb,vn;void main(){vb=b;vec3 p=position;float q=sin(ph*1.0);if(b.z<.5){float k=1.+.16*q*b.x;p.xz*=k;p.y-=.1*q*b.x;}else{p.x+=.32*b.x*sin(ph*.8-b.x*4.+b.y);p.z+=.32*b.x*cos(ph*.7-b.x*3.6+b.y);p.y+=.12*q;}vn=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `precision highp float;uniform float night,hue,ph;varying vec3 vb,vn;void main(){float r=pow(1.-abs(vn.z),1.6);vec3 c=mix(vec3(.35,.85,1.),vec3(1.,.55,.9),hue);float a=vb.z<.5?(.12+.75*r+.35*smoothstep(.85,1.,vb.x)+.25*pow(abs(cos(vb.y*4.)),12.)*(1.-vb.x)):(1.-vb.x)*.38;gl_FragColor=vec4(c*a*night*(.8+.2*sin(ph)),1.);}` }));
  world.add(m); return { m, u, x: rnd(.06, .8), y: rnd(.12, .5), d: rnd(23, 34), s: rnd(.7, 1.3), k: rnd(0, 6) }; });
const stepJel = (dt, t) => jels.forEach(j => { j.m.visible = U.night.value > .02; if (!j.m.visible) return; j.u.ph.value += dt * 1.9 / j.s; const y = ((j.y - t * .006 / j.s - .05 * Math.max(0, Math.sin(j.u.ph.value)) * 0 + 10) % .72) - .08; j.m.position.copy(at(j.x + .04 * Math.sin(t * .11 + j.k), y + .02, j.d)); j.m.position.y += .18 * Math.sin(j.u.ph.value - .8); j.m.scale.setScalar(j.s); j.m.rotation.z = .16 * Math.sin(t * .23 + j.k); });

// 泡・えさ・プランクトン（点で描く）
const PN = 260, pp = new Float32Array(PN * 3), pa = new Float32Array(PN * 4), ptG = new THREE.BufferGeometry(); ptG.setAttribute('position', new THREE.BufferAttribute(pp, 3)); ptG.setAttribute('a', new THREE.BufferAttribute(pa, 4));
const parts = Array.from({ length: PN }, (_, i) => ({ k: i < 90 ? 0 : i < 220 ? 1 : 2, col: i % 4, s: Math.random(), t: rnd(0, 14), on: i < 220 }));
const pts = new THREE.Points(ptG, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U,
  vertexShader: `attribute vec4 a;varying vec4 v;uniform vec2 res;void main(){v=a;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=max(1.5,a.y*res.y/-p.z);}`,
  fragmentShader: `precision highp float;varying vec4 v;uniform float night;void main(){vec2 q=gl_PointCoord-.5;float r=length(q);if(r>.5)discard;
   if(v.x<.5){float rim=smoothstep(.30,.46,r)*smoothstep(.5,.46,r);float hl=smoothstep(.13,.04,length(q-vec2(-.17,-.19)));gl_FragColor=vec4(vec3(.8,.97,1.),(rim*.75+hl*.95+.07)*v.z);}
   else if(v.x<1.5){float g=exp(-r*r*18.);gl_FragColor=vec4(mix(vec3(.75,.95,1.),vec3(.3,1.,.85),night),g*v.z*(1.+night*.9));}
   else gl_FragColor=vec4(vec3(1.,.80,.45),smoothstep(.5,.3,r)*v.z);}` })); pts.frustumCulled = false; pts.renderOrder = 1; scene.add(pts);
const COLS = [[.1, 24], [.07, 30], [.72, 27], [.9, 25]]; let burst = [];
const stepParts = (dt, t) => { let fk = 0; parts.forEach((q, i) => { let P, sz, al;
  if (q.k === 0) { if (i < 30) { const b = burst[i]; if (b && b.l > 0) { b.l -= dt; b.p.y += dt * (1.6 + q.s * 2); b.p.x += dt * Math.sin(t * 5 + i) * .4; P = b.p; sz = .05 + q.s * .16; al = Math.min(1, b.l) * .9; } else { P = tmp.set(0, 0, 50); sz = 0; al = 0; } }
      else { q.t += dt * (.8 + q.s * .5); const c = COLS[q.col], h = (q.t % 14) / 14; P = at(c[0] + .012 * Math.sin(q.t * 3 + i) + q.s * .02, .62 - h * .6, c[1]); sz = .06 + q.s * .2 * (.5 + h * .7); al = Math.min(1, h * 6, (1 - h) * 8) * .75; } }
  else if (q.k === 1) { q.t += dt; P = at((q.s * 7.13 % 1) + .03 * Math.sin(q.t * .2 + i), ((q.s * 31.7 % 1) * .66 + .02 * Math.sin(q.t * .3 + i * 2)), 20.5 + (q.s * 91.3 % 1) * 16); sz = .06 + .1 * (q.s * 57 % 1); al = .25 + .45 * (0.5 + .5 * Math.sin(q.t * 1.2 + i)) ; }
  else { const c = food[fk++]; if (c) { P = c.p; sz = .17; al = Math.min(1, c.life); } else { P = tmp.set(0, 0, 50); sz = 0; al = 0; } }
  pp[i * 3] = P.x; pp[i * 3 + 1] = P.y; pp[i * 3 + 2] = P.z; pa[i * 4] = q.k; pa[i * 4 + 1] = sz; pa[i * 4 + 2] = al; });
  ptG.attributes.position.needsUpdate = ptG.attributes.a.needsUpdate = true;
  for (let i = food.length - 1; i >= 0; i--) { const c = food[i]; c.life -= dt * .11; c.p.y -= dt * .75; c.p.x += dt * .3 * Math.sin(t * 2 + i); if (c.life <= 0) food.splice(i, 1); } };

// 光の筋・波紋・ガラスの映り込み
quad(2, `void main(){vec2 uv=imgUV(s,.35);float g=texture2D(map,imgUV(s,.55)).r;float y=1.-uv.y;
  vec2 o=vec2(uv.x*.46+y*.16,y);float a=o.x/(o.y+.55);
  float r=ns(vec2(a*17.+t*.09,t*.16))*.6+ns(vec2(a*39.-t*.13,t*.21+4.))*.4;r=smoothstep(.46,.92,r)*smoothstep(.72,.0,y)*(1.-night*.72);
  vec3 c=mix(vec3(.55,.95,1.),vec3(1.,.62,.55),dusk)*r*mix(.42,.34,dusk); float al=0.;
  vec2 as=vec2(.4617,1.);float rg=0.;
  for(int i=0;i<6;i++){float e=t-rip[i].z;if(e<0.||e>2.2)continue;float d=length((uv-rip[i].xy)*as);for(int k=0;k<3;k++){float q=e*.22-float(k)*.035;if(q>0.)rg+=smoothstep(.0065,.0,abs(d-q))*exp(-e*1.9)*(1.-float(k)*.28);}}
  c+=vec3(.75,.97,1.)*rg*.9;
  // 斜めの映り込み
  float sh=smoothstep(.035,.0,abs(fract((uv.x+y*.33+par.x*2.2)*1.35)-.5)-.06)*.05;c+=sh*vec3(.7,.9,1.)*(1.-night*.6);
  gl_FragColor=vec4(c*g,1.);}`, {}, { blending: THREE.AdditiveBlending });
// 窓枠と床（生き物の手前）
quad(3, plateFn + `void main(){vec2 uv=imgUV(s,.55);float g=texture2D(map,uv).r;if(g>.995)discard;
  vec3 c=grade(bgCol(uv));float y=1.-uv.y;
  gl_FragColor=vec4(c,1.-g);}`);

// ---- キャラ ----
const CU = { ch: { value: tChar }, eyes: { value: tEyes }, wt: { value: tWt }, eye: { value: 0 }, look: { value: new THREE.Vector2() }, pat: { value: 0 }, sway: { value: 0 }, wind: { value: 0 } };
const charWarp = `
uniform sampler2D ch,eyes,wt;uniform float eye,pat,sway,wind;uniform vec2 look;
const vec4 CB=vec4(${(430 / 1170).toFixed(6)},${(1 - 2470 / 2534).toFixed(6)},${(740 / 1170).toFixed(6)},${(1770 / 2534).toFixed(6)});
const vec4 EB=vec4(${(530 / 1170).toFixed(6)},${(1 - 1200 / 2534).toFixed(6)},${(350 / 1170).toFixed(6)},${(190 / 2534).toFixed(6)});
vec2 warp(vec2 uv){vec2 as=vec2(.4617,1.);vec3 w=texture2D(wt,uv).rgb;float br=sin(t*1.35);
  // 頭：首を軸に傾ける
  vec2 pv=vec2(.592,.530);float an=(look.x*.05+.011*sin(t*.62)+pat*.035*sin(sway))*w.g;vec2 d=(uv-pv)*as;float c=cos(an),s_=sin(an);d=mat2(c,-s_,s_,c)*d;vec2 q=pv+d/as;
  q.y+=(look.y*.004+pat*.0035)*w.g; q.y-=.0011*br*w.g;
  // 呼吸
  float ch_=smoothstep(.34,.50,uv.y)*(1.-w.g);q.y-=.0011*br*ch_;q.x+=(uv.x-.6)*.004*br*smoothstep(.09,.0,abs(uv.y-.46));
  // 髪
  float ph=t*1.05-uv.y*7.+uv.x*3.;q.x+=w.r*(.016*sin(ph)+.008*sin(ph*1.9+1.)+wind*.05-look.x*.012);q.y+=w.r*.005*sin(ph*.8+2.);
  // 輪っかは少し遅れてふわふわ
  q.y+=w.b*(.0030*sin(t*1.1+.8)); q.x+=w.b*.0026*sin(t*.8);
  return q;}
vec4 smp(vec2 q){vec2 c=(q-CB.xy)/CB.zw;if(c.x<0.||c.x>1.||c.y<0.||c.y>1.)return vec4(0.);return texture2D(ch,c);}
`;
quad(4, charWarp + `void main(){vec2 uv=imgUV(s,1.);vec2 q=warp(uv);vec4 c=smp(q);
  vec2 e=(q-EB.xy)/EB.zw;if(eye>.02&&e.x>0.&&e.x<1.&&e.y>0.&&e.y<1.){vec4 h=texture2D(eyes,vec2(e.x,.5+e.y*.5)),k=texture2D(eyes,vec2(e.x,e.y*.5));
    float a=smoothstep(.0,.5,eye),b=smoothstep(.5,.95,eye);c.rgb=mix(c.rgb,h.rgb,h.a*a);c.rgb=mix(c.rgb,k.rgb,k.a*b);}
  float y=1.-q.y;
  // ほほの赤み（なでたとき）
  float bl=exp(-dot((q-vec2(.612,.533))*vec2(30.,52.),(q-vec2(.612,.533))*vec2(30.,52.)))+.6*exp(-dot((q-vec2(.523,.536))*vec2(40.,56.),(q-vec2(.523,.536))*vec2(40.,56.)));c.rgb=mix(c.rgb,vec3(1.,.55,.62),bl*pat*.42);
  // 水の光が体にゆれる・輪っかの光
  float ca=caus(vec2(q.x*5.,y*10.),t*1.3);c.rgb+=vec3(.25,.6,.8)*ca*.10*(1.-night*.3);
  float hl=smoothstep(.366,.35,y)*step(.27,y);
  vec3 col=mix(c.rgb,c.rgb*vec3(.98,.86,.90)+vec3(.035,.012,.02),dusk);
  float lu=dot(c.rgb,vec3(.3,.55,.15));vec3 nt=c.rgb*vec3(.30,.40,.66)+vec3(.0,.02,.06);
  vec2 dx=vec2(.0032,0.);float ed=clamp(c.a*2.-smp(q-dx).a-smp(q-dx*2.2).a,0.,2.)*.5;nt+=vec3(.10,.42,.68)*ed*.7;
  col=mix(col,nt,night);col=mix(col,c.rgb*vec3(.97,.80,.96)*(.92+.08*sin(t*1.6)),hl*night);
  gl_FragColor=vec4(col,c.a);}`, CU);
// 手前の光の粒と輪っかのにじみ
quad(5, `void main(){vec2 uv=imgUV(s,1.);float y=1.-uv.y;float a=0.;
  vec2 h=(uv-vec2(.665,.678))*vec2(1.,2.17)*vec2(4.6,7.);float gl=exp(-dot(h,h))*(.10+.30*night)*(1.+.15*sin(t*1.6));
  vec3 c=vec3(1.,.62,.95)*gl;
  for(int i=0;i<9;i++){float f=float(i);vec2 p=vec2(fract(f*.381+.05*sin(t*.13+f)),fract(f*.617-t*.008*(1.+f*.1)));p=p+par*(1.6+f*.12);vec2 d=(uv-p)*vec2(.4617,1.);float r=.010+.013*fract(f*.73);float b=smoothstep(r,r*.55,length(d));c+=mix(vec3(.5,.85,1.),vec3(1.,.7,.6),dusk)*b*.075*(.6+.4*sin(t*.7+f*2.));}
  float vg=smoothstep(1.25,.45,length((s-.5)*vec2(1.1,1.2)));
  gl_FragColor=vec4(c,0.);}`, {}, { blending: THREE.AdditiveBlending });

// ---- 大きさ ----
let W = 1, H = 1;
const fit = () => { const r = stage.getBoundingClientRect(); W = r.width; H = r.height; const pr = Math.min(devicePixelRatio || 1, quality); R.setPixelRatio(pr); R.setSize(W, H, false); const as = W / H;
  U.frac.value.set(as > IMG ? 1 : as / IMG, as > IMG ? IMG / as : 1); U.res.value.set(W * pr, H * pr); cam.aspect = as; cam.fov = 2 * Math.atan(T0 * U.frac.value.y * .955) * 180 / Math.PI; cam.updateProjectionMatrix(); };
let quality = 2; addEventListener('resize', fit);

// ---- 触る ----
const uvOf = e => { const r = cv.getBoundingClientRect(), sx = (e.clientX - r.left) / r.width, sy = 1 - (e.clientY - r.top) / r.height, k = d => ({ u: .5 + (sx - .5) * U.frac.value.x * .955 + U.par.value.x * d, v: 1 - (.5 + (sy - .5) * U.frac.value.y * .955 + U.par.value.y * d) }); return { bg: k(.35), ch: k(1), sx, sy }; };
const mc = document.createElement('canvas'); mc.width = 234; mc.height = 507; const mg = mc.getContext('2d', { willReadFrequently: true }); mg.drawImage(tMap.image, 0, 0, 234, 507); const gd = mg.getImageData(0, 0, 234, 507).data;
mg.clearRect(0, 0, 234, 507); mg.drawImage(tChar.image, 430 / 5, 700 / 5 * (507 / 506.8), 148, 354); const cd = mg.getImageData(0, 0, 234, 507).data;
const px = (D, u, v, k) => { const x = Math.floor(u * 234), y = Math.floor(v * 507); return x < 0 || y < 0 || x > 233 || y > 506 ? 0 : D[(y * 234 + x) * 4 + k]; };
const hitWhat = p => { if (px(cd, p.ch.u, p.ch.v, 3) > 90 && p.ch.v > .33) return p.ch.v < .475 && p.ch.u > .45 ? 'head' : 'body'; return px(gd, p.bg.u, p.bg.v, 0) > 120 ? 'glass' : 'floor'; };
let ptr = null, patV = 0, patting = 0, ripN = 0, lookT = new THREE.Vector2(), par = new THREE.Vector2(), parT = new THREE.Vector2(), tilt = new THREE.Vector2();
const ripple = p => { U.rip.value[ripN++ % 6].set(p.bg.u, 1 - p.bg.v, U.t.value, 1); };
const pop3 = (p, n) => { for (let i = 0; i < n; i++) burst[i] = { p: at(p.bg.u + rnd(-.02, .02), p.bg.v + rnd(-.01, .01), 20.5), l: rnd(1, 2.6) }; };
cv.addEventListener('pointerdown', e => { snd(); try { cv.setPointerCapture(e.pointerId); } catch (er) {} const p = uvOf(e), w = hitWhat(p); ptr = { w, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), p, mv: 0, p0: parT.clone() }; if (w === 'glass') { ripple(p); } });
cv.addEventListener('pointermove', e => { if (!ptr) return; const p = uvOf(e), dx = e.clientX - ptr.x, dy = e.clientY - ptr.y; ptr.mv += Math.hypot(dx, dy); ptr.x = e.clientX; ptr.y = e.clientY; ptr.p = p;
  if (ptr.w === 'head') patV = Math.min(1, patV + Math.hypot(dx, dy) / 160); else if (ptr.w !== 'glass' || !lure.hold) parT.set(ptr.p0.x - (e.clientX - ptr.x0) / W * .05, ptr.p0.y + (e.clientY - ptr.y0) / H * .035).clampScalar(-.02, .02); });
const up = e => { if (!ptr) return; const dt = performance.now() - ptr.t;
  if (ptr.w === 'glass' && !lure.hold && ptr.mv < 14 && dt < 420) { const p = ptr.p; scare.p.copy(at(p.bg.u, p.bg.v, 22)); scare.t = 1; pop3(p, 14); tone('tap'); say('tap'); }
  if (ptr.w === 'head' && ptr.mv < 14) { patV = Math.max(patV, .55); }
  if (ptr.w === 'body' && ptr.mv < 14) { say('body'); blink(); }
  lure.hold = 0; ptr = null; };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

// ---- ことば（話しかけすぎない） ----
const LINES = {
  hello: ['うへ〜、いらっしゃ〜い。ここ、落ち着くよね〜', 'お、先生も来た〜。一緒に見てこ〜'],
  tap: ['あはは、びっくりしてる〜', 'やさしくね〜。みんな驚いちゃうから〜'],
  lure: ['おお〜、寄ってきた寄ってきた', '先生、お魚に好かれてるねぇ〜'],
  feed: ['ごはんの時間だ〜。おじさんもお腹すいたな〜', 'いっぱい食べて大きくなるんだよ〜'],
  whale: ['来た来た〜！ やっぱり大きいねぇ〜', 'うへ〜……ずっと見てられるよ〜'],
  pat: ['うへ〜……このまま寝ちゃいそう〜', 'ん〜……もうちょっとだけ〜', 'えへへ、くすぐったいよ〜'],
  body: ['ん〜？ どうしたの、先生', 'おじさんより、お魚見なよ〜'],
  night: ['くらげ、きれいだねぇ……', '夜の水族館もいいね〜。静かで'],
  dusk: ['夕方の色だ〜。なんか眠くなるね〜'], day: ['ん、朝の色〜。まぶしい〜'],
};
let sayT = 0, lastSay = 0; const last = {};
const say = (k, force) => { const now = performance.now(); if (!force && now - lastSay < 4200) return; lastSay = now; const L = LINES[k]; let i = Math.floor(Math.random() * L.length); if (L.length > 1 && i === last[k]) i = (i + 1) % L.length; last[k] = i; const b = $('say'); b.textContent = L[i]; b.classList.add('on'); clearTimeout(sayT); sayT = setTimeout(() => b.classList.remove('on'), 3400); };

// ---- 音（すべてその場で合成） ----
let bgm = null; const cfg = (() => { try { return JSON.parse(localStorage.getItem('cuse.v1.sound')) || {}; } catch (e) { return {}; } })();
let AC = null, master = null, muted = false;
const snd = () => { if (AC) { if (AC.state === 'suspended') AC.resume(); return; } try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; } master = AC.createGain(); master.gain.value = muted ? 0 : .5; master.connect(AC.destination);
  const n = AC.createBuffer(1, AC.sampleRate * 4, AC.sampleRate), d = n.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = (b + .02 * (Math.random() * 2 - 1)) / 1.02; d[i] = b * 3.2; } for (let i = 0; i < 4000; i++) d[i] = d[i] * i / 4000 + d[d.length - 4000 + i] * (1 - i / 4000);
  const s = AC.createBufferSource(); s.buffer = n; s.loop = true; s.loopEnd = 4 - 4000 / AC.sampleRate; const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; const g = AC.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(.32, AC.currentTime + 3); s.connect(f).connect(g).connect(master); s.start();
  // BGM（cuse の設定でオフなら流さない）
  if (cfg.bgm !== false && !window.AQ_ASSETS) fetch('bgm_hoshino_2.mp3').then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(b => AC.decodeAudioData(b)).then(buf => { bgm = AC.createBufferSource(); const q = AC.createGain(); q.gain.value = 0; q.gain.linearRampToValueAtTime(.7, AC.currentTime + 2.5); bgm.buffer = buf; bgm.loop = true; bgm.connect(q).connect(master); bgm.start(); }).catch(() => {}); };
const note = (f0, f1, dur, v, type = 'sine', at_ = 0) => { if (!AC) return; const t = AC.currentTime + at_, o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g).connect(master); o.start(t); o.stop(t + dur + .05); };
const tone = k => { if (k === 'tap') { note(210, 120, .16, .3); for (let i = 0; i < 5; i++) note(500 + Math.random() * 500, 1100 + Math.random() * 700, .07, .05, 'sine', .08 + i * .07); } if (k === 'feed') for (let i = 0; i < 6; i++) note(900 + Math.random() * 600, 500, .06, .06, 'sine', i * .06); if (k === 'whale') { note(92, 70, 2.6, .28); note(138, 118, 2.2, .1, 'sine', .5); } if (k === 'pat') note(660, 880, .3, .04); if (k === 'mode') { note(523, 523, .7, .05); note(784, 784, .9, .04, 'sine', .12); } };

// ---- まばたき ----
let blT = 2.5, blV = 0; const blink = () => { blT = 0; };

// ---- ボタン ----
const MODES = ['day', 'dusk', 'night'], ML = { day: '昼', dusk: '夕', night: '夜' }; let mode = new Date().getHours() >= 18 || new Date().getHours() < 5 ? 2 : new Date().getHours() >= 16 ? 1 : 0;
const setMode = (i, quiet) => { mode = i; $('bMode').querySelector('small').textContent = ML[MODES[i]]; $('bMode').dataset.m = MODES[i]; if (!quiet) { say(MODES[i], 1); tone('mode'); } };
$('bMode').onclick = () => { snd(); setMode((mode + 1) % 3); };
$('bFeed').onclick = () => { snd(); tone('feed'); const u = rnd(.2, .42); for (let i = 0; i < 14; i++) if (food.length < 40) food.push({ p: at(u + rnd(-.09, .09), .1 + rnd(0, .04), rnd(21.5, 25)), life: rnd(1, 1.4) }); say('feed', 1); };
$('bWhale').onclick = () => { snd(); tone('whale'); if (sp0.want) { say('whale'); return; } sp0.want = 1; sp0.near = 0; setTimeout(() => say('whale', 1), 4200); setTimeout(() => { sp0.want = 0; }, 17000); };
$('bTilt').onclick = async () => { snd(); try { if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) { const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted') throw 0; } let b0 = null; addEventListener('deviceorientation', e => { if (e.gamma == null) return; if (!b0) b0 = [e.gamma, e.beta]; b0[0] += (e.gamma - b0[0]) * .004; b0[1] += (e.beta - b0[1]) * .004; tilt.set((e.gamma - b0[0]) / 30 * .02, (e.beta - b0[1]) / 34 * -.014).clampScalar(-.02, .02); }); $('bTilt').classList.add('on'); } catch (e) { $('bTilt').hidden = true; } };
if (!window.DeviceOrientationEvent || !matchMedia('(pointer: coarse)').matches) $('bTilt').hidden = true;
$('bSnd').onclick = () => { snd(); muted = !muted; if (master) master.gain.linearRampToValueAtTime(muted ? 0 : .5, AC.currentTime + .2); $('bSnd').classList.toggle('off', muted); };
$('bHide').onclick = () => stage.classList.add('clean'); stage.addEventListener('click', e => { if (stage.classList.contains('clean') && e.target === cv && ptrTap) stage.classList.remove('clean'); });
let ptrTap = true; if ($('back')) $('back').onclick = () => { location.href = 'index.html#room-hoshino'; };
document.addEventListener('visibilitychange', () => { if (AC) document.hidden ? AC.suspend() : AC.resume(); });

// ---- 毎フレーム ----
let frame = 0, lastT = 0, slow = 0, eye = 0, patK = 0, swayP = 0, wind = 0, saidPat = 0, saidLure = 0;
const step = dt => { const t = U.t.value += dt; frame++;
  const mt = MODES[mode]; U.night.value += ((mt === 'night') - U.night.value) * Math.min(1, dt * 1.6); U.dusk.value += ((mt === 'dusk') - U.dusk.value) * Math.min(1, dt * 1.6);
  // 視差
  if (!ptr) parT.multiplyScalar(1 - Math.min(1, dt * .8)); par.lerp(tmp2.copy(parT).add(tilt).clampScalar(-.021, .021), Math.min(1, dt * 5)); U.par.value.copy(par); if (!RM) { U.par.value.x += .0016 * Math.sin(t * .23); U.par.value.y += .001 * Math.sin(t * .31); }
  cam.position.set(U.par.value.x * 9, U.par.value.y * 20, 0);
  // 長押しで魚が寄る
  if (ptr && ptr.w === 'glass' && ptr.mv < 60 && performance.now() - ptr.t > 420 && !lure.hold) { lure.hold = 1; saidLure = 0; }
  if (lure.hold && ptr) { lure.p.copy(at(ptr.p.bg.u, ptr.p.bg.v, 21.2)); saidLure += dt; if (saidLure > 1.8 && saidLure - dt <= 1.8) say('lure'); }
  lure.on += ((lure.hold ? 1 : 0) - lure.on) * Math.min(1, dt * 3);
  // なでる
  patV = Math.max(0, patV - dt * (ptr && ptr.w === 'head' ? .28 : .5)); patK += ((patV > .3 ? 1 : 0) - patK) * Math.min(1, dt * 5); swayP += dt * 4.2 * patK; if (patK > .75 && t - saidPat > 7) { saidPat = t; say('pat', 1); tone('pat'); }
  CU.pat.value = patK; CU.sway.value = swayP;
  // まばたき
  blT -= dt; if (blT < 0) { blV += dt / .26; if (blV >= 1) { blV = 0; blT = Math.random() < .16 ? .12 : rnd(2.4, 6); } } const bl = blV > 0 ? Math.sin(Math.min(1, blV) * Math.PI) * 1.25 : 0; eye += (Math.max(bl, patK * 1.0) - eye) * Math.min(1, dt * 40); CU.eye.value = Math.min(1, eye);
  // 視線（頭のかたむき）
  let lx = 0, ly = 0; if (sp0.call > .3) { lx = -.5; ly = .8; } if (lure.on > .3) { lx = (lure.p.x > 0 ? .2 : -.7); } if (food.length) { lx = -.35; ly = .5; } lookT.set(lx, ly); CU.look.value.lerp(lookT, Math.min(1, dt * 1.6));
  wind += ((Math.max(0, Math.sin(t * .21)) ** 6) * .35 - wind) * dt; CU.wind.value = wind;
  stepShark(dt, t); stepFish(dt, t); stepJel(dt, t); stepParts(dt, t); };
const tmp2 = new THREE.Vector2();
const draw = () => { R.clear(); R.render(scene, cam); };
const loop = now => { requestAnimationFrame(loop); if (document.hidden || window.AQ_STOP) { lastT = now; return; } const raw = (now - lastT) / 1000; lastT = now; const dt = Math.min(.05, raw); if (dt <= 0) return; step(dt); draw();
  // 重い端末では解像度を下げる
  if (raw < .2) { slow = slow * .97 + (raw > .024 ? 1 : 0) * .03; if (slow > .7 && quality > 1 && frame > 90) { quality -= .25; slow = 0; fit(); } } };
world.rotation.z = 0; [shark, inst].forEach(o => { o.renderOrder = 1; }); jels.forEach(j => { j.m.renderOrder = 1; });
fit(); setMode(mode, 1); U.night.value = mode === 2 ? 1 : 0; U.dusk.value = mode === 1 ? 1 : 0;
for (let i = 0; i < 90; i++) step(.05);
window.__aq = { step, draw, sp0, setMode, U, CU, patOn: v => { patV = v; }, lure, food, scare, fish, shark, at };
draw(); document.body.classList.add('ready'); setTimeout(() => say('hello', 1), 1500); requestAnimationFrame(t => { lastT = t; loop(t); });
