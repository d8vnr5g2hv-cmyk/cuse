// 空・海・遠くの街。部屋の窓の外、街、浜辺で同じものを使う
import * as THREE from "three";
const C = (h) => new THREE.Color(h);
let seed = 23; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, rr = (a, b) => a + R() * (b - a), pick = (a) => a[Math.floor(R() * a.length)];
export const MODES = {
  day: { top: "#4b9fe6", mid: "#9fd4f7", low: "#e8f6fb", sun: "#fffdf0", sunDir: [0.55, 0.62, 0.3], sunI: 2.2, sunC: "#fff3dc", hemiS: "#dcefff", hemiG: "#c9b9a8", hemiI: 1.75, fog: "#cfe8f6", win: 0.1, lamp: 0, stars: 0, cloud: "#ffffff", cloudS: "#b9d6ee", sea1: "#3f9fc8", sea2: "#a9dcea", glit: 0.55, cL: "#ffffff", cT: "#fffdf8", sB: [0.86, 0.79, 0.76], line: 0.42, mir: 0.75, city: "#a9c9df" },
  dusk: { top: "#3d5a9c", mid: "#e79a8c", low: "#ffd29a", sun: "#fff0c4", sunDir: [0.93, 0.17, 0.22], sunI: 2.1, sunC: "#ffb272", hemiS: "#d9b3cf", hemiG: "#a97f82", hemiI: 1.35, fog: "#eeb49a", win: 0.8, lamp: 0.65, stars: 0.12, cloud: "#ffc9a6", cloudS: "#a8729a", sea1: "#8a6a95", sea2: "#ffc08e", glit: 1.15, cL: "#fff5ee", cT: "#fff3ec", sB: [0.82, 0.68, 0.72], line: 0.4, mir: 1, city: "#a0769a" },
  night: { top: "#0b1238", mid: "#1f2b62", low: "#50558f", sun: "#eaf0ff", sunDir: [0.75, 0.42, -0.35], sunI: 0.5, sunC: "#a9bcff", hemiS: "#6f7fc4", hemiG: "#3f3a66", hemiI: 0.95, fog: "#333c74", win: 1, lamp: 1, stars: 1, cloud: "#59639d", cloudS: "#27305f", sea1: "#17204d", sea2: "#4a5590", glit: 0.35, cL: "#fdeee0", cT: "#e9e4f4", sB: [0.68, 0.64, 0.8], line: 0.55, mir: 1, city: "#1a2350" },
};

export function buildSky() {
  const T = {};
  // ---- 空・海・遠くの街 ----
  const U = T.sky = { uTop: { value: C("#fff") }, uMid: { value: C("#fff") }, uLow: { value: C("#fff") }, uSun: { value: C("#fff") }, uDir: { value: new THREE.Vector3(1, 0.2, 0) }, uStar: { value: 0 }, uC: { value: C("#fff") }, uCS: { value: C("#fff") }, uT: { value: 0 }, uNight: { value: 0 } };
  const skyFn = `uniform vec3 uTop,uMid,uLow,uSun,uDir,uC,uCS;uniform float uStar,uT,uNight;
    float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
    float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+7.1;a*=.5;}return s;}
    vec3 sky(vec3 d){float y=abs(d.y);vec3 c=mix(uLow,uMid,smoothstep(0.,.2,y));c=mix(c,uTop,smoothstep(.12,.75,y));
      float sd=max(0.,dot(normalize(d),normalize(uDir)));c+=uSun*(pow(sd,8.)*.22*(1.-uNight*.7)+pow(sd,90.)*.35);float dk=smoothstep(.9988,.9993,sd);if(uNight>.5)dk*=1.-smoothstep(.9987,.9992,dot(normalize(d),normalize(normalize(uDir)+vec3(-.02,.014,.02))));c=mix(c,uSun,dk);
      vec2 cp=vec2(atan(d.z,d.x)*2.6+uT*.0035,y*7.);float n=fb(cp*vec2(1.,1.25)+vec2(0.,3.));float m=smoothstep(.5,.62,n)*smoothstep(.03,.12,y)*(1.-smoothstep(.45,.8,y));
      float lit=smoothstep(.0,.16,n-fb(cp*vec2(1.,1.25)+vec2(-.12*sign(uDir.x),3.22)));c=mix(c,mix(uCS,uC,lit),m*.86);
      vec2 g=vec2(atan(d.z,d.x)*60.,d.y*70.);float s=h2(floor(g));vec2 q=fract(g)-.5;c+=vec3(.9,.95,1.)*uStar*(1.-m)*step(.965,s)*smoothstep(.16,.02,length(q))*(.55+.45*sin(uT*2.+s*900.))*smoothstep(.08,.3,y);
      vec3 dn=normalize(d);dn.y=abs(dn.y);float ra=acos(dot(dn,normalize(vec3(.28,.62,-1.))));float ri=smoothstep(.006,.0,abs(ra-.36))+.55*smoothstep(.012,.0,abs(ra-.31))+.7*smoothstep(.004,.0,abs(ra-.42));c+=mix(vec3(1.),uSun,.4)*ri*mix(.2,.3,uNight)*(1.-m*.8)*smoothstep(.1,.4,y);
      return c;}`;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: U, vertexShader: "varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: `varying vec3 vD;${skyFn}void main(){gl_FragColor=vec4(sky(normalize(vD)),1.);\n#include <colorspace_fragment>\n}` })); dome.renderOrder = -10; dome.frustumCulled = false; T.dome = dome;
  const SU = { ...U, uS1: { value: C("#fff") }, uS2: { value: C("#fff") }, uG: { value: 1 } }; T.sea = SU;
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(150, 260, 1, 1), new THREE.ShaderMaterial({ uniforms: SU, vertexShader: "varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}", fragmentShader: `varying vec3 vW;uniform vec3 uS1,uS2;uniform float uG;${skyFn.split("vec3 sky(")[0]}
    void main(){vec3 v=normalize(vW-cameraPosition);float far=smoothstep(4.,90.,vW.x);vec2 p=vW.xz;float w=vn(p*vec2(1.6,.7)+uT*vec2(-.5,.12))+.6*vn(p*vec2(3.6,1.5)+uT*vec2(-.7,-.25));vec3 c=mix(uS1,uS2,clamp(far*.9+(w-.8)*.28,0.,1.));
      vec3 r=reflect(v,normalize(vec3((w-.8)*.22,1.,(vn(p*2.1-uT*.4)-.5)*.2)));float s=pow(max(0.,dot(r,normalize(uDir))),34.);c+=uSun*s*uG*.7;float gl=step(.86,vn(p*vec2(5.,2.2)+uT*vec2(-1.,.6)))*pow(max(0.,dot(normalize(vec3(r.x,0.,r.z)),normalize(vec3(uDir.x,0.,uDir.z)))),40.);c+=uSun*gl*uG*.6;
      gl_FragColor=vec4(c,1.);\n#include <colorspace_fragment>\n}` })); sea.rotation.x = -Math.PI / 2; sea.position.set(80.9, -1.35, -20);
  // 遠くの街：3列に重ね、屋上の段・塔屋・アンテナ・丸屋根で変化をつける（R 明るさ / A 形）。もう1枚は夜の窓明かり
  const cityC = [document.createElement("canvas"), document.createElement("canvas")]; cityC.forEach((c) => { c.width = 4096; c.height = 512; });
  { const a = cityC[0].getContext("2d"), b = cityC[1].getContext("2d"); a.scale(2, 2); b.fillStyle = "#000"; b.fillRect(0, 0, 4096, 512); b.scale(2, 2);
    const box = (x, y, w, h, c) => { a.fillStyle = c; a.fillRect(x, y, w, h); b.fillStyle = "#000"; b.fillRect(x, y, w, h); }, tone = ["#c4c4c4", "#dedede", "#ffffff"], dark = ["#bababa", "#d0d0d0", "#ebebeb"], tall = [186, 128, 74], lit = [0.26, 0.36, 0.34];
    const wheel = () => { for (const g of [a, b]) { g.strokeStyle = g === a ? "#d2d2d2" : "#6fe0dd"; g.lineWidth = 2.4; g.beginPath(); g.arc(860, 160, 66, 0, 7); g.stroke(); g.lineWidth = 1; g.beginPath(); g.arc(860, 160, 60, 0, 7); g.stroke(); for (let i = 0; i < 16; i++) { const x = 860 + Math.cos(i * 0.3927) * 66, y = 160 + Math.sin(i * 0.3927) * 66; g.lineWidth = 0.8; g.beginPath(); g.moveTo(860, 160); g.lineTo(x, y); g.stroke(); g.fillStyle = g === a ? "#d2d2d2" : "#ffd68c"; g.beginPath(); g.arc(x, y + 3, 3.4, 0, 7); g.fill(); } } a.strokeStyle = "#d2d2d2"; a.lineWidth = 4; a.beginPath(); a.moveTo(828, 256); a.lineTo(860, 160); a.lineTo(892, 256); a.stroke(); };
    for (let l = 0; l < 3; l++) { if (l === 1) wheel(); for (let x = -20; x < 2048;) {
      const w = rr(15, 46), h = rr(24, tall[l]) * (0.5 + 0.5 * Math.sin(x * 0.004 + 1 + l * 0.8) ** 2), y = 256 - h, k = R(); box(x, y, w, h, tone[l]); a.fillStyle = dark[l]; a.fillRect(x + w * 0.72, y, w * 0.28, h);
      if (k < 0.24) { box(x + w * 0.18, y - 7, w * 0.5, 7, tone[l]); box(x + w * 0.3, y - 11, w * 0.2, 4, dark[l]); } else if (k < 0.4) { box(x + w * 0.22, y - h * 0.16, w * 0.56, h * 0.16, tone[l]); box(x + w * 0.49, y - h * 0.16 - 18, 1.3, 18, dark[l]); b.fillStyle = "#ff5a5a"; b.fillRect(x + w * 0.49 - 0.6, y - h * 0.16 - 19, 2.4, 2.4); } else if (k < 0.47) { a.fillStyle = tone[l]; a.beginPath(); a.ellipse(x + w / 2, y, w / 2, w * 0.3, 0, Math.PI, 0); a.fill(); } else if (k < 0.56) { a.fillStyle = tone[l]; a.beginPath(); a.moveTo(x, y); a.lineTo(x + w, y - w * 0.35); a.lineTo(x + w, y); a.fill(); }
      const band = R() < 0.35; for (let v = y + 5; v < 252; v += 5.2) { if (band) { a.fillStyle = dark[l]; a.fillRect(x + 2.5, v, w * 0.66, 1.8); } for (let u = x + 3; u < x + w - 4; u += 4.2) { if (!band && u < x + w * 0.7) { a.fillStyle = dark[l]; a.fillRect(u, v, 2, 2.6); } if (R() < lit[l]) { b.fillStyle = pick(["#ffd68c", "#ffe9bd", "#bfe0ff", "#ffb26b"]); b.fillRect(u, v, 2, 2.4); } } }
      x += w + rr(-7, l === 2 ? 14 : 5); } } }
  const ct = cityC.map((c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }); T.cityMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { a: { value: ct[0] }, b: { value: ct[1] }, c: { value: C("#fff") }, l: { value: C("#fff") }, w: { value: 0 } }, vertexShader: "varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: "varying vec2 u;uniform sampler2D a,b;uniform vec3 c,l;uniform float w;void main(){vec4 t=texture2D(a,u);float e=fwidth(t.a)*.7+.02,al=smoothstep(.5-e,.5+e,t.a);if(al<.01)discard;t.r/=max(t.a,.05);vec3 k=mix(l,c*(.55+.55*t.r),smoothstep(0.,.45,u.y)*.75+.25);gl_FragColor=vec4(k+texture2D(b,u).rgb*w,al);\n#include <colorspace_fragment>\n}" });
  const city = new THREE.Mesh(new THREE.CylinderGeometry(130, 130, 26, 40, 1, true, Math.PI * 0.12, Math.PI * 0.82), T.cityMat); T.cityMat.side = THREE.BackSide; city.position.set(0, 10.6, 0); city.renderOrder = -5;
  const setMode = (name) => { const m = MODES[name]; U.uTop.value.set(m.top); U.uMid.value.set(m.mid); U.uLow.value.set(m.low); U.uSun.value.set(m.sun); U.uDir.value.set(...m.sunDir).normalize(); U.uStar.value = m.stars; U.uC.value.set(m.cloud); U.uCS.value.set(m.cloudS); U.uNight.value = name === "night" ? 1 : 0; SU.uS1.value.set(m.sea1); SU.uS2.value.set(m.sea2); SU.uG.value = m.glit; T.cityMat.uniforms.c.value.set(m.city); T.cityMat.uniforms.l.value.set(m.low); T.cityMat.uniforms.w.value = name === "day" ? 0 : name === "dusk" ? 0.5 : 0.85; };
  return { U, SU, dome, sea, city, cityMat: T.cityMat, setMode, skyFn };
}

// 雪：カメラのまわりだけに降らせる
export function buildSnow(n = 700, box = [16, 9, 16]) {
  const p = new Float32Array(n * 3), s = new Float32Array(n); for (let i = 0; i < n; i++) { p.set([Math.random(), Math.random(), Math.random()], i * 3); s[i] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("aS", new THREE.BufferAttribute(s, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uB: { value: new THREE.Vector3(...box) }, uC: { value: new THREE.Vector3() }, uH: { value: 800 }, uA: { value: 0.9 } },
    vertexShader: "attribute float aS;uniform float uT,uH;uniform vec3 uB,uC;varying float vA;void main(){vec3 q=position*uB;q.y-=uT*(.55+aS*.5);q.x+=sin(uT*.6+aS*40.)*.35;q.z+=cos(uT*.5+aS*70.)*.3;q=mod(q-uC,uB)-uB*.5+uC;vec4 v=viewMatrix*vec4(q,1.);float d=-v.z;vA=smoothstep(.35,1.2,d)*(1.-smoothstep(uB.x*.36,uB.x*.5,d));gl_PointSize=clamp(uH*(.012+aS*.012)/max(d,.3),1.,16.);gl_Position=projectionMatrix*v;}",
    fragmentShader: "varying float vA;uniform float uA;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(1.,1.,1.,vA*uA*smoothstep(.5,.12,r));}" });
  const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 6; o.tick = (t, c, h, off) => { m.uniforms.uT.value = t; m.uniforms.uC.value.copy(c); if (off) m.uniforms.uC.value.add(off); m.uniforms.uH.value = h; }; return o;
}
