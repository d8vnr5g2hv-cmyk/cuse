// ba-puppet.js — 3Dモデルの読み込み・見た目・再生（ba-motion-swap の app.js から抜き出して複数体対応にしたもの）
// 元コード: https://github.com/kotonbu/ba-motion-swap (MIT License, (c) 2026 Koto) / シェーダー: mx-shaders.js 同梱
import * as THREE from "three";
import { mxSharedUniforms, updateMxLightDirection, classifyMxPart, createMxMaterial, createMxOutlineMaterial, isSharedMxTexture, readHead } from "./mx-shaders.js";
import { roundOff } from "./st_hair.js";

const $ = () => ({ value:"all", checked:true });   // 元アプリの設定UIの代わり（小物すべて表示・輪郭線あり）
let model = null, swap = null, action = null;     // 元コードの「今扱っている1体」。stepPuppet のたびに差し替える
const driver = () => model;
const scene = { remove(o) { o.parent?.remove(o); } };

const gradientMap = new THREE.DataTexture(new Uint8Array([110, 185, 255]), 3, 1, THREE.RedFormat);
gradientMap.minFilter = gradientMap.magFilter = THREE.NearestFilter;
gradientMap.needsUpdate = true;
export const outlineUniforms = { uWidth: { value: 1.6 }, uRes: { value: new THREE.Vector2(1, 1) } };
// Lambert always computes (skinned) object normals, which the outline offset needs; black base + emissive = flat colour
const outlineMaterial = new THREE.MeshLambertMaterial({ color: 0x000000, emissive: 0x2a2228, side: THREE.BackSide });
outlineMaterial.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, outlineUniforms);
  shader.vertexShader = shader.vertexShader
    .replace("void main() {", "uniform float uWidth;\nuniform vec2 uRes;\nvoid main() {")
    .replace("#include <project_vertex>", `#include <project_vertex>
      vec3 oN = normalize(normalMatrix * objectNormal);
      vec2 cN = (projectionMatrix * vec4(oN, 0.0)).xy;
      if (dot(cN, cN) > 1e-8) gl_Position.xy += normalize(cN) * (2.0 * uWidth / uRes) * gl_Position.w;`);
};


// ---------- puppets: one loaded student model, prepared for display ----------
const PROP_NAME = /weapon|prop|gun|grenade|bomb|book|cake|gamepad|mouse|bag|food|shield|wheelchair|bike|cycle|mount|cockpit|bullet|brush|health|toggle|diary|flowerpot|balloon|parchment|pike|chain|dron|calculator|instrument|tank|truck|car_|drill|turret|rocket|firework|cheer|paper|letter|leaflet|pad|item|coin|ticket|punch|fist|stamp|candy|dessert|pie|milk|hotdog|corndog|hamburger|macaron|bowl|fish|cat|rabbit|telescope|spanner|shuriken|frypan|hipflask|firecracker|gohei|hagoita|dango|tube|tapwater|haniwa|pillow|parts|platform|map_|banana|seahouse|hive|magazine|amp|bass|mike|ex\d|trail|star/i;
const BODY_NAME = /body|face|hair|eyemouth|eyebrow|^mouth_|halo|_eye|_mesh$/i;
const MOUTH = /^Mouth_(\d+(?:_Flipped)?)$/i;

function isProp(o) {
  const mats = [o.material].flat().map((m) => m?.name ?? "").join(" ");
  if (MOUTH.test(o.name) || /halo/i.test(o.name)) return false;
  if (PROP_NAME.test(o.name) && !/body|face|hair/i.test(o.name)) return true;
  return !BODY_NAME.test(o.name + " " + mats);
}

// Some meshes have triangles wound against their own vertex normals (e.g. much of Saori (Dress)'s skirt).
// The game lights by the normals alone, but three.js flips the normal of a triangle seen from its back,
// so those triangles were lit from the inside and came out dark or flat. Turn them round to match.
const rewound = new WeakSet();
function matchWindingToNormals(geo) {
  const idx = geo.index, pos = geo.attributes.position, nrm = geo.attributes.normal;
  if (!idx || !nrm || rewound.has(geo)) return;
  rewound.add(geo);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3();
  let flipped = 0;
  for (let i = 0; i + 2 < idx.count; i += 3) {
    const i0 = idx.getX(i), i1 = idx.getX(i + 1), i2 = idx.getX(i + 2);
    a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
    const face = c.sub(b).cross(a.sub(b)); // (c - b) x (a - b): three.js's front-face normal
    n.fromBufferAttribute(nrm, i0).add(t.fromBufferAttribute(nrm, i1)).add(t.fromBufferAttribute(nrm, i2));
    if (face.dot(n) < 0) { idx.setX(i + 1, i2); idx.setX(i + 2, i1); flipped++; }
  }
  if (flipped) idx.needsUpdate = true;
}

function makePuppet(gltf, entry) {
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const bones = new Map(); // name -> bone
  const rest = new Map();  // bone -> rest transforms (local + world), captured before any animation
  root.traverse((o) => {
    if (!o.isBone || bones.has(o.name)) return;
    bones.set(o.name, o);
    rest.set(o, {
      p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(),
      wp: o.getWorldPosition(new THREE.Vector3()), wq: o.getWorldQuaternion(new THREE.Quaternion()),
      w: o.matrixWorld.clone(), pw: o.parent ? o.parent.matrixWorld.clone() : new THREE.Matrix4(),
    });
  });
  const head = bones.get("Bip001_Head");
  const feet = ["Bip001_L_Foot", "Bip001_R_Foot"].map((n) => bones.get(n)).filter(Boolean);
  const floor = feet.length ? Math.min(...feet.map((f) => rest.get(f).wp.y)) : 0;
  const height = head ? Math.max(0.01, rest.get(head).wp.y - floor) : 1;

  const p = { entry, root, bones, rest, height, mixer: new THREE.AnimationMixer(root), clips: gltf.animations,
              toonables: [], outlines: [], props: [], mouths: new Map(), haloMeshes: [], haloRoots: [], optional: [],
              accessories: [],
              head, hips: bones.get("Bip001_Pelvis") };
  const meshes = [];
  const underHalo = (o) => { for (let a = o; a && a !== root; a = a.parent) if (/halo/i.test(a.name)) return true; return false; };
  root.traverse((o) => {
    if (o.isMesh) meshes.push(o);
    if (o.isMesh && !o.userData.isOutline && underHalo(o)) p.haloMeshes.push(o);
    // the top of each halo branch (usually a node hanging off the head bone)
    if (/halo/i.test(o.name) && !underHalo(o.parent) && !o.isSkinnedMesh) p.haloRoots.push({ obj: o, parent: o.parent });
  });
  for (const o of meshes) matchWindingToNormals(o.geometry);
  // alternate copies of body parts (e.g. Kisaki's Body02) stay hidden; drawing both breaks the model.
  // They still get materials and outlines, for clips that switch to them (see applyAlternates).
  p.alternates = hideAlternateParts(root, meshes);
  for (const o of [...meshes]) {
    if (MOUTH.test(o.name) || underHalo(o) || o.userData.alternate) continue;
    // props: only their equipment parts become accessories (Ui (Swimsuit)'s suitcase, not her mug)
    const fromProp = isProp(o);
    const acc = splitAccessories(o, fromProp, ACCESSORY_BONES[entry.name]);
    // equipment cut from a prop (Serina (Christmas)'s gift bag, Ui (Swimsuit)'s suitcase) is still part
    // of that prop: in a motion swap it's hidden with the model's other props (see applyOptionalProps)
    if (acc) acc.userData.fromProp = fromProp;
    if (acc === o) p.accessories.push(o); // a whole mesh of equipment
    else if (acc) { meshes.push(acc); p.accessories.push(acc); }
  }
  p.head = readHead(meshes);
  if (p.head) for (const o of meshes) { const k = classifyMxPart(o, o.material, MOUTH.test(o.name), underHalo(o)); if (k === "hair" || k === "face" || k === "body") roundOff(o, k); }
  for (const o of meshes) {
    o.castShadow = true;
    o.frustumCulled = false;
    const m = o.name.match(MOUTH);
    if (m && o.morphTargetInfluences) {
      p.mouths.set(m[1], o);
      // mouth quads lie exactly on the face, so whichever is drawn last wins; three.js orders them by
      // distance, which put Hasumi's face over her mouth. Always draw mouths after the face.
      o.renderOrder = 1;
    }
    else if (!o.userData.accessory && !o.userData.alternate && isProp(o)) p.props.push(o);
    const src = o.material;
    const isHalo = underHalo(o) || /halo/i.test(src.name + " " + o.name);
    const mxPart = classifyMxPart(o, src, Boolean(m), isHalo);
    o.userData.origMat = src;
    o.userData.toonMat = toonFor(src, isHalo);
    o.userData.mxPart = mxPart;
    o.userData.mxMat = createMxMaterial(src, mxPart, p.head);
    p.toonables.push(o);
    const faceDetail = src.alphaTest > 0 || src.transparent || /eye|mouth|brow|halo/i.test(src.name + " " + o.name);
    if (!faceDetail) p.outlines.push(addOutline(o, src, mxPart));
  }
  // Optional props (marked in the GLB extras, e.g. Hoshino's shield) only appear while the playing
  // clip animates their own bones.
  for (const o of meshes) {
    if (o.userData.alternate) continue; // shown only by applyAlternates
    let optRoot = null;
    for (let a = o; a && a !== root; a = a.parent) if (a.userData?.optional) { optRoot = a; break; }
    if (!optRoot) continue;
    const targets = new Set();
    for (let a = o; a && a !== optRoot.parent; a = a.parent) if (a.name) targets.add(a.name);
    for (const b of o.skeleton?.bones ?? []) {
      for (let a = b; a?.isBone && !isBodyBone(a); a = a.parent) targets.add(a.name);
    }
    p.optional.push({ mesh: o, targets });
  }
  p.squash = meshes.map(squashSwitch).filter(Boolean);
  p.switchParts = buildSwitchParts(root, meshes);
  p.switchDefaults = new Map();
  const groups = p.switchParts.map(({ plain, full }) => [...plain.meshes, ...full.meshes]);
  const members = groups.flat();
  for (const group of groups) {
    // Only drive morphs for an unambiguous pair. Other switches keep their existing visibility rules.
    if (group.some((m) => members.indexOf(m) !== members.lastIndexOf(m))) continue;
    for (const mesh of group) {
      if (isCollapseSwitch(mesh)) p.switchDefaults.set(mesh, mesh.morphTargetInfluences[0]);
    }
  }
  return p;
}

// Some clips switch off part of a mesh with a morph target that squashes those triangles into one point
// (weight 1), e.g. Serika (New Year)'s Exs, Hoshino (Swimsuit)'s battle clips, Hatsune Miku's Vital_Retreat.
// Skinning then pulls the point apart again into long shards. Find those triangles once, and while their
// morph is fully on, leave them out of what's drawn (the outline shares the geometry, so it follows).
const squashed = new WeakSet();
function squashSwitch(o) {
  const geo = o.geometry, pos = geo.attributes.position, targets = geo.morphAttributes?.position, idx = geo.index;
  if (!idx || !targets?.length || !o.morphTargetInfluences || MOUTH.test(o.name) || squashed.has(geo)) return null;
  squashed.add(geo);
  const v = new THREE.Vector3(), b = new THREE.Vector3(), sets = [];
  targets.forEach((t, k) => {
    const keys = new Array(pos.count), count = new Map();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(t, i);
      b.fromBufferAttribute(pos, i);
      if (geo.morphTargetsRelative) { if (v.lengthSq() < 1e-12) continue; v.add(b); }
      else if (v.distanceToSquared(b) < 1e-12) continue; // not moved by this morph
      const key = `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`;
      keys[i] = key;
      count.set(key, (count.get(key) ?? 0) + 1);
    }
    const tris = new Set();
    for (let i = 0; i + 2 < idx.count; i += 3) {
      const key = keys[idx.getX(i)];
      if (key && key === keys[idx.getX(i + 1)] && key === keys[idx.getX(i + 2)] && count.get(key) >= 12) tris.add(i / 3);
    }
    if (tris.size >= 10) sets.push({ k, tris });
  });
  if (!sets.length) return null;
  return { mesh: o, geo, sets, full: idx.array.slice(), cache: new Map(), state: "" };
}
// every frame: rewrite the index without the triangles whose switch is on (only when that changes)
function applySquash(p) {
  for (const s of p?.squash ?? []) {
    const w = s.mesh.morphTargetInfluences;
    let state = "";
    for (const { k } of s.sets) state += w[k] > 0.999 ? "1" : "0";
    if (state === s.state) continue;
    s.state = state;
    let kept = s.cache.get(state);
    if (!kept) {
      const off = s.sets.filter((_, i) => state[i] === "1");
      if (!off.length) kept = s.full;
      else {
        const list = [];
        for (let t = 0; t * 3 < s.full.length; t++) {
          if (!off.some((x) => x.tris.has(t))) list.push(s.full[t * 3], s.full[t * 3 + 1], s.full[t * 3 + 2]);
        }
        kept = new s.full.constructor(list);
      }
      s.cache.set(state, kept);
    }
    s.geo.index.array.set(kept);
    s.geo.index.needsUpdate = true;
    s.geo.setDrawRange(0, kept === s.full ? Infinity : kept.length);
  }
}

// ---------- per-animation body variants ----------
// Arisu (Battle) carries two whole bodies, both tagged "switchN": a plain one (CH0334_Body) and one with her
// battle gear (CH0334_Arms_Body). The game shows the plain body in cafe clips and the geared one in battle
// clips; drawn together they poke through each other. The files don't say which clip uses which, so:
// a switch part with no bones of its own that mostly sits on another switch part is the "plain" variant,
// shown alone in Cafe_* clips, hidden in battle clips (Normal_, Formation_, Exs…), and both are drawn in
// any other clip (e.g. the Carrier clips).
function buildSwitchParts(root, meshes) {
  const isSwitch = (o) => Object.keys(o.userData ?? {}).some((k) => /^switch\d+$/.test(k));
  const parts = [];
  root.traverse((node) => {
    if (!isSwitch(node)) return;
    const own = [];
    node.traverse((o) => { if (o.isSkinnedMesh && !o.userData.isOutline && !o.userData.alternate && !MOUTH.test(o.name)) own.push(o); });
    if (own.length) parts.push({ node, own, meshes: meshes.filter((m) => own.includes(m) || own.includes(m.userData.source)) });
  });
  // only whole-body alternates count: the geared partner must span most of the model's height (Arisu's
  // geared body does; Ibuki's two faces, also switch-marked, don't)
  const heightOf = (list) => {
    const box = new THREE.Box3(), v = new THREE.Vector3();
    for (const m of list) {
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
    }
    return box.isEmpty() ? 0 : box.max.y - box.min.y;
  };
  const modelHeight = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3()).y;
  const pairs = [];
  for (const plain of parts) {
    const mine = new Set(plain.own.flatMap(bonesUsedBy));
    for (const full of parts) {
      if (full === plain) continue;
      if (heightOf(full.own) < 0.6 * modelHeight) continue;
      const theirs = new Set(full.own.flatMap(bonesUsedBy));
      if ([...mine].some((b) => !theirs.has(b))) continue; // plain must use only bones the full one uses
      if (overlapShare(plain.own, full.own) >= 0.6) pairs.push({ plain, full });
    }
  }
  return pairs;
}
// share of a group's vertices (sampled) lying within 3 mm of another group's vertices, in rest pose
function overlapShare(group, others) {
  const CELL = 0.003, v = new THREE.Vector3(), grid = new Map();
  const key = (x, y, z) => `${x},${y},${z}`;
  for (const m of others) {
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      const k = key(Math.round(v.x / CELL), Math.round(v.y / CELL), Math.round(v.z / CELL));
      let list = grid.get(k);
      if (!list) grid.set(k, (list = []));
      list.push(v.x, v.y, v.z);
    }
  }
  let total = 0, near = 0;
  for (const m of group) {
    const pos = m.geometry.attributes.position;
    const stride = Math.max(1, Math.floor(pos.count / 300));
    for (let i = 0; i < pos.count; i += stride) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      total++;
      const cx = Math.round(v.x / CELL), cy = Math.round(v.y / CELL), cz = Math.round(v.z / CELL);
      let hit = false;
      for (let dx = -1; dx <= 1 && !hit; dx++) for (let dy = -1; dy <= 1 && !hit; dy++) for (let dz = -1; dz <= 1 && !hit; dz++) {
        const list = grid.get(key(cx + dx, cy + dy, cz + dz));
        if (!list) continue;
        for (let q = 0; q < list.length; q += 3) {
          const ex = list[q] - v.x, ey = list[q + 1] - v.y, ez = list[q + 2] - v.z;
          if (ex * ex + ey * ey + ez * ez < CELL * CELL) { hit = true; break; }
        }
      }
      if (hit) near++;
    }
  }
  return total ? near / total : 0;
}
// A hidden alternate is shown while the playing clip drives its morph-target switch (weight 1 = collapsed),
// e.g. Tsukuyo's Victory_*_Random clips, which swap her body for her tree disguise. Outside those clips the
// game never shows it, and its unswitched morph would draw it on top of the model.
function applyAlternates() {
  const alts = model?.alternates ?? [];
  if (!alts.length) return;
  const driven = new Set();
  // with a motion swap the clip drives the other student's meshes, not these
  for (const t of (!swap && action?.getClip().tracks) || []) {
    const { nodeName, propertyName } = THREE.PropertyBinding.parseTrackName(t.name);
    if (propertyName === "morphTargetInfluences") driven.add(nodeName);
  }
  for (const m of alts) m.userData.altDriven = driven.has(m.name);
  updateAlternates();
}
// every frame: a driven alternate is drawn only while its switch is on. Collapsed (weight 1), its vertices
// meet in the rest pose but skinning pulls them apart again into shards, so don't draw it at all.
function updateAlternates() {
  for (const m of model?.alternates ?? []) {
    const k = m.userData.collapseMorph ??= collapsingMorph(m.geometry);
    m.visible = !!m.userData.altDriven && !(k >= 0 && m.morphTargetInfluences?.[k] > 0.999);
  }
}
// A single position morph can be a visibility switch: at weight 1 every vertex coincides.
// Leave expression and shape morphs under their normal animation controls.
function isCollapseSwitch(mesh) {
  const g = mesh.geometry, pos = g.attributes.position, targets = g.morphAttributes.position;
  if (mesh.morphTargetInfluences?.length !== 1 || targets?.length !== 1 || !pos ||
      pos.count < 3 || targets[0].count !== pos.count) return false;
  const span = new THREE.Box3().setFromBufferAttribute(pos).getSize(new THREE.Vector3()).length();
  if (!Number.isFinite(span) || span < 1e-5) return false;
  const limit = 1e-6 * Math.max(1, span);
  const box = new THREE.Box3(), v = new THREE.Vector3(), base = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(targets[0], i);
    if (g.morphTargetsRelative) v.add(base.fromBufferAttribute(pos, i));
    box.expandByPoint(v);
  }
  return box.getSize(v).length() <= limit;
}

function applySwitchParts() {
  const pairs = model?.switchParts ?? [];
  if (!pairs.length) return;
  const setHidden = (part, hide, selected) => {
    for (const m of part.meshes) {
      let hidden = hide;
      if (swap && model.switchDefaults.has(m)) {
        // The borrowed clip drives the donor. Use the source mesh's authored default for
        // unclassified clips, including on accessory geometry split from that mesh.
        const rest = model.switchDefaults.get(m.userData.source ?? m);
        if (rest !== undefined) {
          const weight = selected ? 0 : rest;
          m.morphTargetInfluences[0] = weight;
          hidden ||= Math.abs(weight - 1) < 1e-6;
        }
      }
      m.userData.switchHidden = hidden;
      m.visible = !hidden;
    }
  };
  // cafe clips: plain body only; battle clips: geared body only; anything else (e.g. the Carrier clips):
  // both, as their own file draws them
  const name = action ? action.getClip().name : "";
  const cafe = /^Cafe/i.test(name);
  const battle = /^(Normal|Kneel|Stand|Move|Formation|Exs|Victory|Vital|Tactical)/i.test(name);
  for (const { plain, full } of pairs) { setHidden(plain, battle, cafe); setHidden(full, cafe, battle); }
  step(0);
}
const isBodyBone = (b) => /^Bip001/i.test(b.name) && !/weapon/i.test(b.name);

// Some models carry alternate copies of a body part (Kisaki's Body02 vs Body01, Niko's Hand02 vs Hand01, …).
// The game shows one or the other; the files only mark them with a "switchN" extra and don't say when.
// A switch-marked part that uses no bones of its own and sits on top of another part (>= 80% of its
// vertices within 3 mm of it) is such an alternate, so it's hidden. Returns the hidden meshes.
// "CH0139_Body02" and "CH0139_Body_3" (the loader's de-duplicated primitive) both -> "CH0139_Body"
function stemOf(o) {
  const n = (o.isMesh && o.parent && !o.parent.isBone && o.parent.type === "Group" && o.parent.name ? o.parent.name : o.name);
  return n.replace(/_\d+$/, "").replace(/\d+(?=(?:_Mesh|_Outline)?$)/i, "");
}
function partNumber(o) {
  const n = (o.isMesh && o.parent?.type === "Group" && o.parent.name && !o.parent.isBone ? o.parent.name : o.name).replace(/_\d+$/, "");
  const m = n.match(/(\d+)(?:_Mesh|_Outline)?$/i);
  return m ? Number(m[1]) : 0;
}
function hideAlternateParts(root, meshes) {
  const isSwitch = (o) => Object.keys(o.userData ?? {}).some((k) => /^switch\d+$/.test(k));
  const nodes = [];
  root.traverse((o) => { if (isSwitch(o)) nodes.push(o); });
  const hidden = [];
  const v = new THREE.Vector3();
  const usedBones = (ms) => {
    const set = new Set();
    for (const m of ms) {
      if (!m.isSkinnedMesh) continue;
      const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
      for (let i = 0; i < si.count; i++) {
        for (let c = 0; c < si.itemSize; c++) if (sw.getComponent(i, c) > 0.01) set.add(m.skeleton.bones[si.getComponent(i, c)]);
      }
    }
    return set;
  };
  const CELL = 0.003;
  const key = (x, y, z) => `${Math.round(x / CELL)},${Math.round(y / CELL)},${Math.round(z / CELL)}`;
  for (const node of nodes) {
    const group = [];
    node.traverse((o) => { if (o.isMesh && !MOUTH.test(o.name)) group.push(o); });
    if (!group.length) continue;
    const others = meshes.filter((m) => !group.includes(m) && !MOUTH.test(m.name));
    const mine = usedBones(group), theirs = usedBones(others);
    if ([...mine].some((b) => !theirs.has(b))) continue; // has bones of its own: a real part
    // its twin: same name apart from the number (Body02 ~ Body01, Hand02_Mesh ~ Hand01_Mesh, Face01_Outline ~ Face_Outline)
    // the alternate is the higher-numbered twin (Body02 over Body01, Face01_Outline over Face_Outline)
    const twins = others.filter((m) => stemOf(m) === stemOf(node));
    if (!twins.length || partNumber(node) <= Math.min(...twins.map(partNumber))) continue;
    // spatial hash of the other parts' vertices (cell = 3 mm), to measure real distances below
    const grid = new Map();
    for (const m of twins) {
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        const k = key(v.x, v.y, v.z);
        let list = grid.get(k);
        if (!list) grid.set(k, (list = []));
        list.push(v.x, v.y, v.z);
      }
    }
    let total = 0, near = 0;
    for (const m of group) {
      const pos = m.geometry.attributes.position;
      const stride = Math.max(1, Math.floor(pos.count / 300));
      for (let i = 0; i < pos.count; i += stride) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        total++;
        const cx = Math.round(v.x / CELL), cy = Math.round(v.y / CELL), cz = Math.round(v.z / CELL);
        let hit = false;
        for (let dx = -1; dx <= 1 && !hit; dx++) for (let dy = -1; dy <= 1 && !hit; dy++) for (let dz = -1; dz <= 1 && !hit; dz++) {
          const list = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
          if (!list) continue;
          for (let q = 0; q < list.length; q += 3) {
            const ex = list[q] - v.x, ey = list[q + 1] - v.y, ez = list[q + 2] - v.z;
            if (ex * ex + ey * ey + ez * ez < CELL * CELL) { hit = true; break; }
          }
        }
        if (hit) near++;
      }
    }
    if (total && near / total >= 0.8) {
      for (const m of group) { m.visible = false; m.userData.alternate = true; hidden.push(m); }
    }
  }
  // A few models contain a whole second body (Shigure (Hot Spring)'s cut-in body, Tsukuyo's tree disguise).
  // If more than one part carries a face plus hair/body, keep the plain "…_Body" one and hide the rest.
  const partOf = (m) => (m.parent?.type === "Group" && m.parent.name && !m.parent.isBone ? m.parent : m);
  const bodies = new Map();
  for (const m of meshes) {
    if (hidden.includes(m) || MOUTH.test(m.name)) continue;
    const part = partOf(m);
    const list = bodies.get(part) ?? [];
    list.push(m);
    bodies.set(part, list);
  }
  const vertsOf = (ms) => ms.reduce((n, m) => n + m.geometry.attributes.position.count, 0);
  let full = [...bodies].filter(([, ms]) => {
    const mats = ms.map((m) => m.material?.name ?? "");
    return mats.some((n) => /_Face\d*$/i.test(n)) && mats.some((n) => /_(Hair|Body)\d*$/i.test(n));
  });
  // a second *body* is big and spans head to feet; face/hair pieces (e.g. Ibuki's face mesh) are ordinary parts
  const spansBody = (ms) => {
    const names = [...usedBones(ms)].map((b) => b.name);
    return names.some((n) => /head/i.test(n)) && names.some((n) => /foot/i.test(n));
  };
  const biggest = Math.max(0, ...full.map(([, ms]) => vertsOf(ms)));
  full = full.filter(([, ms]) => vertsOf(ms) >= biggest * 0.3 && spansBody(ms));
  if (full.length > 1) {
    const plain = (part) => /_Body$/i.test(stemOf(part)) && !/cut-?in/i.test(part.name);
    const keep = full.find(([part]) => plain(part)) ?? full[0];
    for (const [part, ms] of full) {
      if (part === keep[0]) continue;
      for (const m of ms) { m.visible = false; m.userData.alternate = true; hidden.push(m); }
    }
  }
  return hidden;
}

// Accessories baked into a body mesh (e.g. Shokuhou Misaki's bag): triangles skinned only to bones that
// hang off the model's root instead of the body skeleton. They're split into their own mesh so they can be
// hidden. Returns the new mesh, or null if the mesh has none.
// equipmentOnly (for props): only parts on equipment bones are taken, so a prop that shares a mesh with
// equipment keeps the rest (Ui (Swimsuit)'s mug stays a prop, her suitcase becomes an accessory)
// Extra bones that belong to a student's accessory though their names don't say so: Serina (Christmas)'s
// bell sits in her gift bag but hangs off its own bone_bell, beside bone_gift_bag.
const ACCESSORY_BONES = {
  "Serina (Christmas)": /^bone_bell/i,
};
function splitAccessories(o, equipmentOnly = false, extra = null) {
  if (!o.isSkinnedMesh) return null;
  // clothing can also hang off the root (dress panels, coats, scarves, shoes): never treat it as an accessory
  const CLOTHING = /dress|coat|scarf|shoe|skirt|cloth|cape|ribbon|tail|sleeve|hair|hood|collar|tie/i;
  // equipment worn on the body: bags/backpacks, a back rig like Arisu (Battle)'s gear (wings, cannons),
  // or Himari's wheelchair (bone_wheelchair, bone_wheel_L/R)
  const EQUIPMENT = /gearbody|backpack|bag|jetpack|wheel/i;
  const equipmentBone = (n) => EQUIPMENT.test(n) || !!extra?.test(n);
  const isEquipment = (b) => { for (let a = b; a?.isBone; a = a.parent) if (equipmentBone(a.name)) return true; return false; };
  const detached = o.skeleton.bones.map((b) => {
    if (equipmentOnly) return isEquipment(b);
    for (let a = b; a?.isBone; a = a.parent) {
      if (equipmentBone(a.name)) return true; // first: "wheelchair" contains "hair"
      if (CLOTHING.test(a.name) || /weapon/i.test(a.name)) return false;
      if (/^Bip001/i.test(a.name)) return false;
    }
    return true;
  });
  if (!detached.some(Boolean)) return null;
  const g = o.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const onDetached = new Uint8Array(si.count);
  for (let i = 0; i < si.count; i++) {
    let w = 0;
    for (let c = 0; c < si.itemSize; c++) if (detached[si.getComponent(i, c)]) w += sw.getComponent(i, c);
    onDetached[i] = w > 0.999 ? 1 : 0;
  }
  const index = g.index ? Array.from(g.index.array) : Array.from({ length: si.count }, (_, i) => i);
  const keep = [], take = [];
  for (let t = 0; t + 2 < index.length; t += 3) {
    const tri = [index[t], index[t + 1], index[t + 2]];
    (tri.every((v) => onDetached[v]) ? take : keep).push(...tri);
  }
  if (!take.length) return null; // nothing to split
  if (!keep.length) {
    // the whole mesh is detached: a separate piece of equipment (Himari (Battle)'s wheelchair) becomes an
    // accessory as it is; anything else (weapons, props on their own bones) stays as it was
    const used = new Set();
    for (let i = 0; i < si.count; i++) for (let c = 0; c < si.itemSize; c++) if (sw.getComponent(i, c) > 0) used.add(si.getComponent(i, c));
    if (![...used].some((j) => isEquipment(o.skeleton.bones[j]))) return null;
    o.userData.accessory = true;
    return o;
  }
  const part = new THREE.BufferGeometry();
  for (const [k, v] of Object.entries(g.attributes)) part.setAttribute(k, v);
  part.morphAttributes = g.morphAttributes;
  part.morphTargetsRelative = g.morphTargetsRelative;
  part.setIndex(take);
  g.setIndex(keep);
  const mesh = new THREE.SkinnedMesh(part, o.material);
  mesh.name = o.name + "_accessory";
  mesh.bind(o.skeleton, o.bindMatrix);
  mesh.bindMode = o.bindMode;
  mesh.position.copy(o.position); mesh.quaternion.copy(o.quaternion); mesh.scale.copy(o.scale);
  // share the morph weights, so clips that switch the source mesh off (weight 1 = collapsed) switch this too
  if (o.morphTargetInfluences) { mesh.morphTargetInfluences = o.morphTargetInfluences; mesh.morphTargetDictionary = o.morphTargetDictionary; }
  mesh.userData.accessory = true;
  mesh.userData.source = o;
  o.parent.add(mesh);
  return mesh;
}
const clipNodes = new WeakMap();
function nodesOf(clip) {
  let set = clipNodes.get(clip);
  if (!set) {
    set = new Set(clip.tracks.map((t) => THREE.PropertyBinding.parseTrackName(t.name).nodeName));
    clipNodes.set(clip, set);
  }
  return set;
}
// Props option: "all", "noacc" (hide accessories like bags), "none" (also hide weapons/held props).
function applyOptionalProps() {
  const d = driver();
  if (!d) return;
  const mode = $("props").value;
  const nodes = action ? nodesOf(action.getClip()) : new Set();
  const optional = new Set(d.optional.map((x) => x.mesh));
  for (const o of d.props) if (!optional.has(o)) o.visible = mode !== "none" && !o.userData.switchHidden;
  for (const { mesh, targets } of d.optional) {
    const allowed = (!swap || d.props.includes(mesh)) && !(mode === "none" && d.props.includes(mesh));
    let hit = false;
    for (const n of targets) if (nodes.has(n)) { hit = true; break; }
    mesh.visible = allowed && hit && !mesh.userData.switchHidden;
  }
  // the other student's motion can't hold the model's props, so prop-made accessories go with them;
  // the motion student's own prop-made accessories (Serina (Christmas)'s gift bag) come with its props
  for (const o of model.accessories) o.visible = mode === "all" && !o.userData.switchHidden && !(swap && o.userData.fromProp);
  if (swap) for (const o of swap.donor.accessories) o.visible = mode === "all" && !!o.userData.fromProp && !o.userData.switchHidden;
}

// Eye bones (eyelids, eye shapes): their movement is mapped through head space and scaled by eye size.
const EYE_BONE = /^(?:bip001)?(?:eye[lr][12]?|boneeyed[lr](?:01|02)?)$/;
const normName = (n) => n.toLowerCase().replace(/[^a-z0-9]/g, "");
function eyeSize(p, side) {
  const inv = p.rest.get(p.head).w.clone().invert();
  const box = new THREE.Box3();
  for (const [name, b] of p.bones) {
    const n = normName(name);
    if (EYE_BONE.test(n) && new RegExp(`eyed?${side}`).test(n)) box.expandByPoint(p.rest.get(b).wp.clone().applyMatrix4(inv));
  }
  return box.isEmpty() ? null : box.getSize(new THREE.Vector3());
}

function toonFor(src, unlit) {
  const t = new (unlit ? THREE.MeshBasicMaterial : THREE.MeshToonMaterial)({
    map: src.map ?? null,
    color: src.color?.clone() ?? new THREE.Color(1, 1, 1),
    ...(unlit ? {} : { gradientMap }),
    side: src.side, transparent: src.transparent, alphaTest: src.alphaTest, depthWrite: src.depthWrite,
  });
  t.name = src.name;
  return t;
}

// Bones that actually move a skinned mesh's vertices.
function bonesUsedBy(m) {
  const set = new Set();
  const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
  if (!si || !sw) return [];
  for (let i = 0; i < si.count; i++) {
    for (let c = 0; c < si.itemSize; c++) if (sw.getComponent(i, c) > 0.01) set.add(m.skeleton.bones[si.getComponent(i, c)]);
  }
  return [...set];
}

// The game "hides" props in some clips by shrinking their bones to ~0 (e.g. Saten Ruiko's bat, phone and
// bread in her cafe animations). The mesh collapses to a point, but our outlines are pushed out by a fixed
// number of screen pixels, so a collapsed part still drew a small dark ring. Hide those outlines.
function hideCollapsedOutlines(p) {
  const show = $("outline").checked;
  for (const l of p.outlines) {
    const bones = l.userData.bones;
    if (!bones?.length) continue;
    let collapsed = bones.every((b) => b.matrixWorld.getMaxScaleOnAxis() < 0.05 * (b.userData.restScale || 1));
    const k = l.userData.collapseMorph;
    if (k >= 0 && l.morphTargetInfluences?.[k] > 0.999) collapsed = true;
    l.visible = show && !collapsed;
  }
}

// index of a morph target that squashes the whole mesh to a point (a show/hide switch), or -1
function collapsingMorph(geo) {
  const pos = geo.attributes.position, targets = geo.morphAttributes?.position;
  if (!targets) return -1;
  const box = new THREE.Box3(), v = new THREE.Vector3(), d = new THREE.Vector3();
  for (let k = 0; k < targets.length; k++) {
    box.makeEmpty();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(targets[k], i);
      if (geo.morphTargetsRelative) v.add(d.fromBufferAttribute(pos, i));
      box.expandByPoint(v);
    }
    if (box.getSize(v).length() < 0.002) return k;
  }
  return -1;
}

function addOutline(o, src, mxPart) {
  let line;
  if (o.isSkinnedMesh) {
    line = new THREE.SkinnedMesh(o.geometry, outlineMaterial);
    line.bind(o.skeleton, o.bindMatrix);
    line.bindMode = o.bindMode;
  } else {
    line = new THREE.Mesh(o.geometry, outlineMaterial);
  }
  if (o.morphTargetInfluences) line.morphTargetInfluences = o.morphTargetInfluences;
  line.userData.isOutline = true;
  // bones this part is skinned to, with their rest scale (see hideCollapsedOutlines)
  line.userData.bones = o.isSkinnedMesh ? bonesUsedBy(o) : [];
  for (const b of line.userData.bones) b.userData.restScale ??= b.matrixWorld.getMaxScaleOnAxis();
  line.userData.collapseMorph = collapsingMorph(o.geometry);
  line.userData.stdMat = outlineMaterial;
  line.userData.mxMat = createMxOutlineMaterial(o, src, mxPart);
  line.frustumCulled = false;
  o.add(line);
  return line;
}

function disposePuppet(p) {
  if (!p) return;
  p.mixer.stopAllAction();
  p.mixer.uncacheRoot(p.root);
  p.root.removeFromParent();
  const mats = new Set(), texs = new Set();
  p.root.traverse((o) => {
    if (o.geometry && !o.userData.isOutline && !o.userData.borrowed) o.geometry.dispose();
    for (const m of [o.material, o.userData.origMat, o.userData.toonMat, o.userData.mxMat].flat()) {
      if (!m || m === outlineMaterial) continue;
      mats.add(m);
      if (!o.userData.borrowed) for (const v of Object.values(m)) if (v?.isTexture) texs.add(v);
    }
  });
  mats.forEach((m) => m.dispose());
  p.head?.bangs.dispose();
  texs.forEach((t) => t !== gradientMap && !isSharedMxTexture(t) && t.dispose());
}

// ---------- motion swap: the donor plays its own animation; its pose is copied onto the model ----------
// Rotations are transferred in world space relative to each skeleton's rest pose, so differing bone
// orientations and proportions both work. The donor's props (weapons etc.) are shown in place of the

/* ---------- ここからカフェ用に追加 ---------- */
export { mxSharedUniforms, updateMxLightDirection };
export function preparePuppet(gltf, entry) {
  const p = makePuppet(gltf, entry);
  for (const o of p.toonables) if (o.userData.mxMat) o.material = o.userData.mxMat;
  for (const l of p.outlines) { l.visible = true; if (l.userData.mxMat) l.material = l.userData.mxMat; }
  for (const h of p.haloMeshes) h.visible = true;
  p.actions = new Map(); p.action = null;
  return p;
}
function use(p) { model = p; swap = null; action = p.action; }
// クリップを再生（fade 秒でなめらかに切り替え）。once=true なら1回で止まる
export function playOn(p, name, { once = false, fade = 0.25, onEnd = null } = {}) {
  const clip = p.clips.find((c) => c.name === name);
  if (!clip) return false;
  const next = p.mixer.clipAction(clip);
  next.reset(); next.enabled = true; next.setEffectiveWeight(1);
  next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
  next.clampWhenFinished = once;
  if (p.action && p.action !== next && fade > 0) next.crossFadeFrom(p.action, fade, false);
  else if (p.action && p.action !== next) p.action.stop();
  next.play();
  p.action = next;
  p.onEnd = once ? onEnd : null;
  if (!p.finishedHook) {
    p.finishedHook = (e) => { if (e.action === p.action && p.onEnd) { const f = p.onEnd; p.onEnd = null; f(); } };
    p.mixer.addEventListener("finished", p.finishedHook);
  }
  use(p); applySwitchParts(); applyAlternates();
  return true;
}
export function stepPuppet(p, dt) {
  use(p);
  p.mixer.update(dt);
  applyOptionalProps();
  updateAlternates();
  applySquash(p);
  p.root.updateMatrixWorld(true);
  hideCollapsedOutlines(p);
}
export { disposePuppet };
