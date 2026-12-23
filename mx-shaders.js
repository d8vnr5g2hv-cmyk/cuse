// WebGL/GLSL reimplementation of MozziDog/BlueArchiveShaders (_MX/MX_C-*):
//   - MX_C-Body     : Half-Lambert smoothstep cel shading, warm shadow tint, Blinn-Phong specular, Fresnel rim, dither clip
//   - MX_C-Face     : MX_C-Body + soft frontal face fill light + rosy anime shadow tint + thinner warm skin outline
//   - MX_C-Hair     : MX_C-Body + Blue Archive angel-ring hair specular band + albedo-tinted hair outline with Z correction
//   - MX_C-EyeMouth : Unshaded crisp tint + alpha test/transparency + dither clip
//   - MX_C-Eyebrow  : Unlit crisp tint + front-facing Z-buffer correction to draw cleanly over hair bangs
//   - MX_C-Halo     : Double-sided unlit luminous tint + dither clip
//   - MX Outline    : Distance-adaptive vertex-normal extrusion (using vertex color alpha if present) + per-part anime ink tint

import * as THREE from "three";
import { strandTexture, hairFlow } from "./st_hair.js";

export const MX_DEFAULTS = {
  lightAzimuth: 32,       // degrees around Y
  lightElevation: 48,     // degrees above horizon
  shadowThreshold: 0.38,  // _ShadowThreshold
  lightSharpness: 0.03,   // _LightSharpness
  rimStrength: 0.55,      // _RimStrength
  rimArea: 8.0,           // _RimAreaMultiplier
  hairSpec: 0.18,         // _SpecTopLeveler
  outlineScale: 1.0,      // multiplier on per-part _OutlineWidth
  dither: 0.0,            // _DitherThreshold (0..1)
  grayBrightness: 1.0,    // _GrayBrightness
};

const srgbColor = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);

// Shared live uniforms updated across all active MX materials.
export const mxSharedUniforms = {
  uLightDir: { value: new THREE.Vector3(0.42, 0.74, 0.52).normalize() },
  uLightColor: { value: new THREE.Color(1, 1, 1) },
  uTint: { value: srgbColor(1.0, 0.992, 0.965) },
  uBodyShadowTint: { value: srgbColor(0.849, 0.765, 0.693) },
  uFaceShadowTint: { value: srgbColor(0.91, 0.72, 0.70) },
  uHairShadowTint: { value: srgbColor(0.84, 0.74, 0.73) },
  uShadowThreshold: { value: MX_DEFAULTS.shadowThreshold },
  uLightSharpness: { value: MX_DEFAULTS.lightSharpness },
  uRimArea: { value: MX_DEFAULTS.rimArea },
  uRimStrength: { value: MX_DEFAULTS.rimStrength },
  uRimColor: { value: srgbColor(0.88, 0.92, 1.0) },
  uHairSpecLeveler: { value: MX_DEFAULTS.hairSpec },
  uGrayBrightness: { value: MX_DEFAULTS.grayBrightness },
  uCodeMultiplyColor: { value: new THREE.Color(1, 1, 1) },
  uCodeAddColor: { value: new THREE.Color(0, 0, 0) },
  uCodeAddRimColor: { value: new THREE.Color(0, 0, 0) },
  uDitherThreshold: { value: MX_DEFAULTS.dither },
  uOutlineScale: { value: MX_DEFAULTS.outlineScale },
  uModelScale: { value: 1.0 },
  uDetail: { value: 1.0 },   // 髪の描き込み（重い端末では 0 に下げる）
};

// Default 1x1 white texture for meshes that don't carry a diffuse map.
const WHITE_TEX = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
WHITE_TEX.colorSpace = THREE.SRGBColorSpace;
WHITE_TEX.needsUpdate = true;

export function updateMxLightDirection(azimuthDeg, elevationDeg) {
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  const el = THREE.MathUtils.degToRad(elevationDeg);
  const cosEl = Math.cos(el);
  mxSharedUniforms.uLightDir.value
    .set(Math.sin(az) * cosEl, Math.sin(el), Math.cos(az) * cosEl)
    .normalize();
  return mxSharedUniforms.uLightDir.value;
}

export function resetMxUniforms() {
  updateMxLightDirection(MX_DEFAULTS.lightAzimuth, MX_DEFAULTS.lightElevation);
  mxSharedUniforms.uShadowThreshold.value = MX_DEFAULTS.shadowThreshold;
  mxSharedUniforms.uLightSharpness.value = MX_DEFAULTS.lightSharpness;
  mxSharedUniforms.uRimStrength.value = MX_DEFAULTS.rimStrength;
  mxSharedUniforms.uRimArea.value = MX_DEFAULTS.rimArea;
  mxSharedUniforms.uHairSpecLeveler.value = MX_DEFAULTS.hairSpec;
  mxSharedUniforms.uOutlineScale.value = MX_DEFAULTS.outlineScale;
  mxSharedUniforms.uDitherThreshold.value = MX_DEFAULTS.dither;
  mxSharedUniforms.uGrayBrightness.value = MX_DEFAULTS.grayBrightness;
}

/**
 * Classify a Blue Archive GLB mesh into one of MozziDog's 6 _MX/MX_C-* shader roles.
 */
export function classifyMxPart(mesh, srcMat, isMouth = false, isHalo = false) {
  const tag = `${mesh.name ?? ""} ${srcMat?.name ?? ""}`;
  if (isHalo || /halo/i.test(tag)) return "halo";
  if (/eyebrow|brow/i.test(tag)) return "eyebrow";
  if (isMouth || /eyemouth|eye_mouth|(^|_)eye($|_|\d)/i.test(tag)) return "eyemouth";
  if (/face/i.test(tag)) return "face";
  if (/hair/i.test(tag)) return "hair";
  return "body";
}

// ---------- Shared GLSL building blocks ----------

const MX_VERTEX_SHADER = /* glsl */ `
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>

uniform float uZCorrection;
uniform float uModelScale;

varying vec2 vMxUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec3 vViewDirWS;
varying vec4 vScreenPos;
varying vec3 vRest;
#ifdef MX_HAIR
  attribute vec4 aFlow;
  varying vec4 vFlow;
#endif

void main() {
  #ifdef MX_HAIR
    vFlow = aFlow;
  #endif
  vMxUv = uv;
  vRest = position;   // 動く前の位置（髪の流れと前髪の影は、これを基準に描く）

  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>

  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  #include <project_vertex>

  vec4 mxWorldPos = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    mxWorldPos = instanceMatrix * mxWorldPos;
  #endif
  mxWorldPos = modelMatrix * mxWorldPos;
  vWorldPos = mxWorldPos.xyz;

  // Recover world-space normal from inverse-transpose view-space normal (safe for skinning & non-uniform scale).
  vec3 nV = normalize( transformedNormal );
  vWorldNormal = normalize( vec3(
    dot( viewMatrix[0].xyz, nV ),
    dot( viewMatrix[1].xyz, nV ),
    dot( viewMatrix[2].xyz, nV )
  ) );

  vViewDirWS = cameraPosition - vWorldPos;

  // MX_C-Eyebrow Z-buffer correction: gently pull front-facing eyebrows in front of hair bangs.
  // The pull is a fixed distance in model units (scaled to the model's size): only the depth is taken
  // from the pulled point, so the eyebrow stays where it is on screen. A fixed depth-buffer offset grew
  // with camera distance until eyebrows/lashes showed through the whole head (Ako (Dress) from behind).
  if ( uZCorrection > 0.0 ) {
    float frontFace = smoothstep( -0.05, 0.25, dot( vWorldNormal, normalize( vViewDirWS ) ) );
    vec4 pulled = projectionMatrix * vec4( mvPosition.xyz + vec3( 0.0, 0.0, uZCorrection * max( uModelScale, 0.01 ) * frontFace ), 1.0 );
    gl_Position.z = pulled.z / pulled.w * gl_Position.w;
  }

  vScreenPos = gl_Position;
}
`;

const MX_DITHER_SNIPPET = /* glsl */ `
  if ( uDitherThreshold > 0.001 ) {
    float pseudoRandom = fract( sin( vScreenPos.y / max( abs(vScreenPos.w), 1e-5 ) ) * 43758.5453 ) + 0.01;
    if ( pseudoRandom < uDitherThreshold ) discard;
  }
`;

// how far eyebrows are pulled toward the camera, in model-scale units (uModelScale = model height / 1.25)
const MX_EYEBROW_PULL = 0.15;

// Mode constants: 0 = Body, 1 = Face, 2 = Hair, 3 = EyeMouth, 4 = Eyebrow, 5 = Halo
const MX_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uMainTex;
uniform vec3 uBaseColor;
uniform float uAlphaTest;
uniform float uOpacity;
uniform int uPartMode;

uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uTint;
uniform vec3 uBodyShadowTint;
uniform vec3 uFaceShadowTint;
uniform vec3 uHairShadowTint;
uniform float uShadowThreshold;
uniform float uLightSharpness;

uniform float uRimArea;
uniform float uRimStrength;
uniform vec3 uRimColor;

uniform float uHairSpecLeveler;
uniform float uGrayBrightness;
uniform vec3 uCodeMultiplyColor;
uniform vec3 uCodeAddColor;
uniform vec3 uCodeAddRimColor;
uniform float uDitherThreshold;

varying vec2 vMxUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec3 vViewDirWS;
varying vec4 vScreenPos;
varying vec3 vRest;

uniform vec4 uHead;        // 顔の中心(xyz)と顔の半幅(w)。w = 0 のときは描き足しなし
uniform vec4 uIris;        // 瞳の中心(x,z)と半径(x,z)
uniform sampler2D uBangs;  // 前髪が顔に落とす影の型

#ifdef MX_HAIR
#define TAU 6.2831853
uniform sampler2D uStrand;
uniform float uDetail;     // 1 = 毛束まで描く / 0 = 濃淡とツヤだけ（重い端末用）
varying vec4 vFlow;        // 毛の流れ：(cos, sin, 根元からの長さ, 細かさ)

vec4 strand( vec2 p, vec2 dx, vec2 dy ) { return textureGrad( uStrand, p, dx, dy ); }

vec3 paintHair( vec3 base, vec3 N, vec3 V, float lit, out float gloss ) {
  vec3 h = ( vRest - uHead.xyz ) / uHead.w;
  float m = max( length( vFlow.xy ), 0.05 ), tip = clamp( m - 1.0, 0.0, 1.0 ), y = vFlow.z; vec2 cs = vFlow.xy / m;
  float a = atan( cs.y, cs.x ) / TAU;                       // 毛の流れに沿って変わらない値（1まわりで 1）
  vec2 cx = dFdx( vFlow.xy ) / m, cy = dFdy( vFlow.xy ) / m;
  float ax = ( cs.x * cx.y - cs.y * cx.x ) / TAU, ay = ( cs.x * cy.y - cs.y * cy.x ) / TAU, yx = dFdx( y ), yy = dFdy( y );
  float lv = clamp( vFlow.w, -2.0, 3.0 ), l0 = floor( lv ), mx = smoothstep( 0.25, 0.75, lv - l0 ), f0 = exp2( l0 );
  float ink = max( base.r, max( base.g, base.b ) );
  vec3 deep = pow( base, vec3( 1.35 ) + 0.9 * ( vec3( 1.0 ) - base ) ) * 0.95;
  vec3 c = mix( base, deep, 0.10 * smoothstep( 0.2, 3.0, y ) );

  if ( uDetail > 0.01 ) {
    a += ( strand( vec2( a, y * 0.10 + 0.3 ), vec2( ax, yx * 0.1 ), vec2( ay, yy * 0.1 ) ).r - 0.5 ) * 0.012;
    vec2 p1 = vec2( 4.0 * f0, 0.050 ), p2 = vec2( 12.0 * f0, 0.044 ), d = vec2( 0.0, 0.37 ), q = vec2( a, y ), gx = vec2( ax, yx ), gy = vec2( ay, yy ), o2 = vec2( 2.0, 1.0 );
    vec4 A = mix( strand( q * p1, gx * p1, gy * p1 ), strand( q * p1 * o2, gx * p1 * o2, gy * p1 * o2 ), mx );
    vec4 B = mix( strand( q * p2 + d, gx * p2, gy * p2 ), strand( q * p2 * o2 + d, gx * p2 * o2, gy * p2 * o2 ), mx );
    c = mix( c, deep, ( smoothstep( 0.30, 0.95, A.r ) * 0.38 + smoothstep( 0.30, 0.90, B.g ) * 0.36 ) * uDetail );
    c = mix( c, min( base * 1.05 + 0.04, vec3( 1.0 ) ), smoothstep( 0.55, 0.10, B.g ) * 0.6 * uDetail );
    c = mix( c, deep * deep * 0.85 + deep * 0.10, clamp( A.b * 0.95 + B.a * 0.62, 0.0, 0.85 ) * uDetail );
  }
  // 毛先：光が少し抜けたように明るく、色を残して薄くする
  float through = tip * tip * ( 0.55 + 0.45 * lit );
  c = mix( c, mix( min( base * 1.10 + 0.05 * ink, vec3( 1.0 ) ), uRimColor, 0.16 * ink ), through * 0.55 );

  // 天使の輪：頭の丸みに沿った帯。上下の端は毛束ごとにギザギザにし、見る向きで少しずれる
  float r = length( h.xy ), lat = atan( h.z - 0.10, r );
  gloss = 0.0;
  if ( lat > 0.2 && r < 1.75 ) {
    float az = atan( h.x, -h.y ) / TAU, e = fwidth( lat ) + 0.012; vec2 z = vec2( 0.0 );
    float jag = strand( vec2( az * 11.0, 0.21 ), z, z ).r * 0.6 + strand( vec2( az * 5.0, 0.71 ), z, z ).g * 0.4;
    float half0 = 0.035 + 0.085 * jag, dl = lat - 0.62 - V.y * 0.10 - ( jag - 0.5 ) * 0.16, face = dot( N, V );
    float ring = smoothstep( -half0 - e, -half0 + e, dl ) * ( 1.0 - smoothstep( half0 * 0.6 - e, half0 * 0.6 + e * 2.0, dl ) );
    ring *= smoothstep( 0.30, 0.62, face ) * smoothstep( 0.16, 0.40, jag );
    c = mix( c, deep, smoothstep( 0.16, 0.0, abs( dl + half0 + 0.03 ) ) * ( 1.0 - ring ) * smoothstep( 0.3, 0.7, face ) * 0.22 );
    gloss = ring * ( 0.35 + 0.65 * lit );
  }
  return c;
}
#endif

void main() {
  vec4 albedo = texture2D( uMainTex, vMxUv );
  albedo.rgb *= uBaseColor;
  float alpha = albedo.a * uOpacity;

  if ( uAlphaTest > 0.0 && alpha < uAlphaTest ) discard;
  ${MX_DITHER_SNIPPET}

  vec3 N = normalize( vWorldNormal );
  if ( !gl_FrontFacing ) N = -N;
  vec3 V = normalize( vViewDirWS );
  vec3 L = normalize( uLightDir );

  vec3 finalRgb;

  if ( uPartMode == 5 ) {
    // MX_C-Halo: unlit vibrant tint
    vec3 tinted = albedo.rgb * uTint;
    vec3 baseColor = tinted * uCodeMultiplyColor + uCodeAddColor;
    finalRgb = baseColor * uGrayBrightness;
  } else if ( uPartMode == 4 ) {
    // MX_C-Eyebrow: crisp unlit tint
    vec3 baseColor = albedo.rgb * uTint * uCodeMultiplyColor + uCodeAddColor;
    finalRgb = baseColor * uGrayBrightness;
  } else if ( uPartMode == 3 ) {
    // 前髪とまぶたの影で、白目の上側をほんのり落とす
    if ( uHead.w > 0.0 ) { vec3 h = ( vRest - uHead.xyz ) / uHead.w; float s = texture2D( uBangs, vec2( h.x + 0.15 * h.y, h.z + 0.5 * h.y ) / 2.4 + 0.5 ).r; albedo.rgb *= mix( vec3( 1.0 ), vec3( 0.80, 0.74, 0.88 ), s * 0.5 );
      // 瞳のうるみ：上を深く、下に光をためて、小さな映り込みを1つ
      if ( uIris.z > 0.0 ) {
        float side = vRest.x < uHead.x ? -1.0 : 1.0; vec2 d = vec2( ( vRest.x - uHead.x ) - side * uIris.x, vRest.z - uIris.y ) / uIris.zw;
        float rr = length( d ), in0 = 1.0 - smoothstep( 0.86, 1.0, rr ), ink = in0 * ( 1.0 - smoothstep( 0.72, 0.92, min( albedo.r, min( albedo.g, albedo.b ) ) ) );
        albedo.rgb *= mix( 1.0, 0.80, ink * smoothstep( 0.05, 0.85, d.y ) );
        float pool = ( 1.0 - smoothstep( 0.42, 0.80, length( ( d - vec2( 0.0, -0.40 ) ) * vec2( 0.95, 1.5 ) ) ) ) * ink;
        albedo.rgb = mix( albedo.rgb, min( albedo.rgb * 1.5 + 0.10, vec3( 1.0 ) ), pool * 0.55 );
        float dotl = length( ( d - vec2( 0.42 + V.x * 0.10, -0.46 ) ) * vec2( 0.85, 1.0 ) );
        albedo.rgb = mix( albedo.rgb, vec3( 1.0 ), ( 1.0 - smoothstep( 0.11, 0.17, dotl ) ) * in0 * 0.85 );
      } }
    // MX_C-EyeMouth: unshaded by cel shadows so eyes & mouths stay bright and readable
    vec3 tinted = uLightColor * albedo.rgb * uTint;
    vec3 adjusted = tinted * uCodeMultiplyColor + uCodeAddColor;
    finalRgb = adjusted * uGrayBrightness;
  } else {
    float dotResult = dot( L, N );
    float threshold = uShadowThreshold;
    float sharpness = max( uLightSharpness, 0.002 );
    vec3 shadowTint = uBodyShadowTint;
    float rimScale = 1.0;

    if ( uPartMode == 1 ) {
      // MX_C-Face: add soft frontal face fill-light term (MozziDog _ShadowLightDir / _ShadowLightIntensity)
      // Keeps the front of the anime face bright while preserving warm rosy jaw/cheek shadows.
      vec3 faceFillDir = normalize( mix( V, L, 0.35 ) + vec3( 0.0, 0.25, 0.0 ) );
      float faceFill = max( 0.0, dot( faceFillDir, N ) ) * 0.42;
      dotResult += faceFill;
      shadowTint = uFaceShadowTint;
      sharpness = max( sharpness, 0.05 );
      rimScale = 0.45;
    } else if ( uPartMode == 2 ) {
      // MX_C-Hair
      shadowTint = uHairShadowTint;
      rimScale = 0.65;
    }

    float brightness = smoothstep( threshold, threshold + sharpness, (dotResult + 1.0) * 0.5 );
    vec3 shadeTint = brightness * uTint + abs( 1.0 - brightness ) * shadowTint;
    float gloss = 0.0;
    if ( uHead.w > 0.0 ) {
      #ifdef MX_HAIR
        albedo.rgb = paintHair( albedo.rgb, N, V, brightness, gloss );
      #endif
      if ( uPartMode == 1 ) {
        // 前髪の影：肌の色のまま、少し赤みを足して落とす
        vec3 h = ( vRest - uHead.xyz ) / uHead.w;
        float s = texture2D( uBangs, vec2( h.x + 0.15 * h.y, h.z + 0.5 * h.y ) / 2.4 + 0.5 ).r;
        shadeTint *= mix( vec3( 1.0 ), vec3( 0.94, 0.72, 0.70 ), smoothstep( 0.15, 0.85, s ) * 0.55 * step( h.y, 0.35 ) * smoothstep( -0.42, -0.02, h.z ) );
      }
    }
    vec3 tintedAlbedo = uLightColor * albedo.rgb * shadeTint;
    tintedAlbedo = mix( tintedAlbedo, uLightColor * mix( albedo.rgb, vec3( 1.0 ), mix( 0.26, 0.84, smoothstep( 0.05, 0.55, dot( albedo.rgb, vec3( 0.3, 0.6, 0.1 ) ) ) ) ), gloss * 0.80 );   // 暗い髪ではツヤも控えめに

    vec3 specContrib = vec3( 0.0 );
    if ( uPartMode == 2 && uHead.w <= 0.0 && uHairSpecLeveler > 0.001 ) {
      // MX_C-Hair angel-ring specular band (MozziDog _SpecDirMultiplier / _SpecTopArea cutout)
      vec3 specDir = normalize( vec3( L.x * 0.32, 1.25, L.z * 0.32 + 0.12 ) );
      float specRaw = pow( clamp( dot( N, specDir ), 0.0, 1.0 ), 12.0 );
      // Subtle procedural strand variation (fallback when _HairSpecTex is absent in GLB)
      float strand = 0.5 + 0.5 * sin( vMxUv.x * 90.0 + vMxUv.y * 16.0 );
      float normHairSpec = (strand * 2.0 - 1.0) * 0.28;
      float topOrBottom = specRaw * (1.0 + normHairSpec);
      float specVal = (topOrBottom > 0.48) ? (specRaw * 0.08) : (specRaw * 4.0);
      specVal *= brightness;
      specVal = min( specVal, uHairSpecLeveler );
      // Tint hair highlight softly with base hair color + warm white
      specContrib = mix( vec3( 1.0 ), albedo.rgb + vec3( 0.25 ), 0.35 ) * specVal;
    } else if ( uPartMode == 0 ) {
      // MX_C-Body: subtle Blinn-Phong sheen (reduced since GLBs have no metallic _MaskTex.r)
      vec3 H = normalize( L + V );
      float spec = pow( clamp( dot( H, N ), 0.0, 1.0 ), 14.0 ) * 0.06 * brightness;
      specContrib = uLightColor * spec;
    }

    vec3 adjustedAlbedo = (tintedAlbedo + specContrib) * uCodeMultiplyColor + uCodeAddColor;

    // Fresnel rim light
    float rimBase = pow( 1.0 - clamp( dot( N, V ), 0.0, 1.0 ), uRimArea );
    vec3 rimLight = rimBase * uRimColor * (uRimStrength * rimScale);
    rimLight *= (vec3( 1.0 ) + uCodeAddRimColor);

    finalRgb = (adjustedAlbedo + rimLight) * uGrayBrightness;
  }

  // Opaque materials must write alpha 1: many body textures keep a mask in their alpha channel (e.g.
  // Saori (Dress)'s dress is alpha 0), which would otherwise leave see-through pixels in the canvas.
  #ifdef MX_OPAQUE
    alpha = 1.0;
  #endif
  gl_FragColor = vec4( finalRgb, alpha );
  #include <colorspace_fragment>
}
`;

// ---------- MX Outline pass (distance-adaptive extrusion + per-part anime ink tint) ----------

const MX_OUTLINE_VERTEX = /* glsl */ `
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>

uniform float uOutlineWidth;
uniform float uOutlineScale;
uniform float uModelScale;
uniform float uOutlineZCorrection;

varying vec2 vMxUv;
varying vec4 vScreenPos;

void main() {
  vMxUv = uv;

  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>

  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>

  vec4 wp = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
  #endif
  wp = modelMatrix * wp;

  // Distance-adaptive extrusion matching MozziDog's outline pass, normalized by model scale.
  float scale = max( uModelScale, 0.01 );
  float camDist = length( cameraPosition - wp.xyz ) / scale;
  #ifdef USE_COLOR_ALPHA
    float vWeight = color.a;
  #else
    float vWeight = 1.0;
  #endif
  float maxW = uOutlineWidth * uOutlineScale * 0.1 * scale;
  float outlineOffset = min( vWeight * maxW * camDist * camDist * 0.25, maxW );

  vec3 nObj = length( objectNormal ) > 1e-6 ? normalize( objectNormal ) : vec3( 0.0, 1.0, 0.0 );
  transformed += nObj * outlineOffset;

  #include <project_vertex>
  gl_Position.z += uOutlineZCorrection * gl_Position.w;
  vScreenPos = gl_Position;
}
`;

const MX_OUTLINE_FRAGMENT = /* glsl */ `
uniform sampler2D uMainTex;
uniform vec3 uOutlineColor;
uniform float uAlbedoTintMix;
uniform float uDitherThreshold;

varying vec2 vMxUv;
varying vec4 vScreenPos;

void main() {
  ${MX_DITHER_SNIPPET}
  vec3 albedo = texture2D( uMainTex, vMxUv ).rgb;
  // Blend base outline ink with a darkened, slightly warmed version of the surface albedo
  // so every student's hair/clothes get natural anime-colored ink lines.
  // 同じ色みのまま濃くする（灰色の太線に見えないように）
  float top = max( max( albedo.r, albedo.g ), max( albedo.b, 0.02 ) );
  vec3 hue = pow( albedo / top, vec3( 2.6 ) );
  vec3 inkFromAlbedo = hue * mix( 0.05, 0.36, top ) * vec3( 0.98, 0.74, 0.80 );
  vec3 outColor = mix( uOutlineColor, inkFromAlbedo, uAlbedoTintMix );
  gl_FragColor = vec4( outColor, 1.0 );
  #include <colorspace_fragment>
}
`;

const PART_MODE_ID = {
  body: 0,
  face: 1,
  hair: 2,
  eyemouth: 3,
  eyebrow: 4,
  halo: 5,
};

/**
 * Create a Three.js ShaderMaterial implementing MozziDog's _MX/MX_C-* shader
 * for the classified mesh part.
 */
export function createMxMaterial(srcMat, part, head = null) {
  const mode = PART_MODE_ID[part] ?? 0;
  const isHalo = part === "halo";
  const isEyebrow = part === "eyebrow";
  const isTransparent = Boolean(srcMat.transparent);
  const alphaTest = srcMat.alphaTest ?? 0;

  const mat = new THREE.ShaderMaterial({
    name: `MX_${part}_${srcMat.name || "mat"}`,
    vertexShader: MX_VERTEX_SHADER,
    fragmentShader: MX_FRAGMENT_SHADER,
    defines: { ...(isTransparent ? {} : { MX_OPAQUE: "" }), ...(head && part === "hair" ? { MX_HAIR: "" } : {}) },
    uniforms: {
      uMainTex: { value: srcMat.map ?? WHITE_TEX },
      uBaseColor: { value: srcMat.color?.clone() ?? new THREE.Color(1, 1, 1) },
      uAlphaTest: { value: alphaTest },
      uOpacity: { value: srcMat.opacity ?? 1.0 },
      uPartMode: { value: mode },
      uStrand: { value: head && part === "hair" ? strandTexture() : null },
      uDetail: mxSharedUniforms.uDetail,
      uHead: { value: head ? head.at : new THREE.Vector4() },
      uIris: { value: head ? head.iris : new THREE.Vector4() },
      uBangs: { value: head ? head.bangs : WHITE_TEX },
      uZCorrection: { value: isEyebrow ? MX_EYEBROW_PULL : 0.0 },
      uModelScale: mxSharedUniforms.uModelScale,

      uLightDir: mxSharedUniforms.uLightDir,
      uLightColor: mxSharedUniforms.uLightColor,
      uTint: mxSharedUniforms.uTint,
      uBodyShadowTint: mxSharedUniforms.uBodyShadowTint,
      uFaceShadowTint: mxSharedUniforms.uFaceShadowTint,
      uHairShadowTint: mxSharedUniforms.uHairShadowTint,
      uShadowThreshold: mxSharedUniforms.uShadowThreshold,
      uLightSharpness: mxSharedUniforms.uLightSharpness,
      uRimArea: mxSharedUniforms.uRimArea,
      uRimStrength: mxSharedUniforms.uRimStrength,
      uRimColor: mxSharedUniforms.uRimColor,
      uHairSpecLeveler: mxSharedUniforms.uHairSpecLeveler,
      uGrayBrightness: mxSharedUniforms.uGrayBrightness,
      uCodeMultiplyColor: mxSharedUniforms.uCodeMultiplyColor,
      uCodeAddColor: mxSharedUniforms.uCodeAddColor,
      uCodeAddRimColor: mxSharedUniforms.uCodeAddRimColor,
      uDitherThreshold: mxSharedUniforms.uDitherThreshold,
    },
    side: isHalo ? THREE.DoubleSide : srcMat.side ?? THREE.FrontSide,
    transparent: isTransparent,
    depthWrite: isTransparent ? Boolean(srcMat.depthWrite) : true,
  });

  mat.userData.isMx = true;
  mat.userData.mxPart = part;
  return mat;
}

/**
 * Create a per-part MX outline material matching MozziDog's Body / Face / Hair outline passes.
 */
export function createMxOutlineMaterial(mesh, srcMat, part) {
  const colorAttr = mesh.geometry?.attributes?.color;
  const hasVColorAlpha = Boolean(colorAttr && colorAttr.itemSize >= 4);

  const presets = {
    face: {
      width: 0.022,
      color: srgbColor(0.72, 0.46, 0.40),
      albedoMix: 0.2,
      zCorr: 0.0002,
    },
    hair: {
      width: 0.030,
      color: srgbColor(0.28, 0.22, 0.25),
      albedoMix: 0.94,
      zCorr: 0.00035,
    },
    body: {
      width: 0.030,
      color: srgbColor(0.40, 0.29, 0.34),
      albedoMix: 0.7,
      zCorr: 0.00015,
    },
  };
  const cfg = presets[part] ?? presets.body;

  const mat = new THREE.ShaderMaterial({
    name: `MX_Outline_${part}`,
    vertexShader: MX_OUTLINE_VERTEX,
    fragmentShader: MX_OUTLINE_FRAGMENT,
    uniforms: {
      uMainTex: { value: srcMat.map ?? WHITE_TEX },
      uOutlineWidth: { value: cfg.width },
      uOutlineScale: mxSharedUniforms.uOutlineScale,
      uModelScale: mxSharedUniforms.uModelScale,
      uOutlineZCorrection: { value: cfg.zCorr },
      uOutlineColor: { value: cfg.color },
      uAlbedoTintMix: { value: cfg.albedoMix },
      uDitherThreshold: mxSharedUniforms.uDitherThreshold,
    },
    vertexColors: hasVColorAlpha,
    side: THREE.BackSide,
  });

  mat.userData.isMxOutline = true;
  return mat;
}

/**
 * 頭の位置と、前髪が顔に落とす影の型を作る（モデルを読むときに1回だけ）。
 * どのモデルも、動く前は z が上・-y が正面。
 */
export function readHead(meshes) {
  const of = (part) => meshes.filter((m) => m.geometry?.index && classifyMxPart(m, m.material) === part);
  const faces = of("face"), hairs = of("hair"); if (!faces.length || !hairs.length) return null;
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const m of faces) { const p = m.geometry.attributes.position, ix = m.geometry.index; for (let i = 0; i < ix.count; i++) { const v = ix.getX(i), q = [p.getX(v), p.getY(v), p.getZ(v)]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); } } }
  const w = (hi[0] - lo[0]) / 2, c = [(lo[0] + hi[0]) / 2, lo[1] + w * 1.1, (lo[2] + hi[2]) / 2], S = 256;
  let a = new Float32Array(S * S);
  const at = (p, v) => { const x = (p.getX(v) - c[0]) / w, y = (p.getY(v) - c[1]) / w, z = (p.getZ(v) - c[2]) / w; return [((x + 0.15 * y) / 2.4 + 0.5) * S, ((z + 0.5 * y) / 2.4 + 0.5) * S, y]; };
  for (const m of hairs) {
    const p = m.geometry.attributes.position, ix = m.geometry.index;
    for (let i = 0; i < ix.count; i += 3) {
      const A = at(p, ix.getX(i)), B = at(p, ix.getX(i + 1)), C = at(p, ix.getX(i + 2)); if (A[2] + B[2] + C[2] > -1.2) continue;
      const D = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (Math.abs(D) < 1e-6) continue;
      const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(S - 1, Math.ceil(Math.max(A[0], B[0], C[0]))), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), y1 = Math.min(S - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const u = ((x + 0.5 - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (y + 0.5 - A[1])) / D, v = ((B[0] - A[0]) * (y + 0.5 - A[1]) - (x + 0.5 - A[0]) * (B[1] - A[1])) / D; if (u >= -0.01 && v >= -0.01 && u + v <= 1.01) a[y * S + x] = 1; }
    }
  }
  for (let n = 0; n < 2; n++) for (const d of [1, S]) { const b = new Float32Array(S * S); for (let i = 2 * d; i < S * S - 2 * d; i++) b[i] = (a[i - 2 * d] + a[i - d] + a[i] + a[i + d] + a[i + 2 * d]) / 5; a = b; }
  const bangs = new THREE.DataTexture(Uint8Array.from(a, (v) => v * 255), S, S, THREE.RedFormat); bangs.minFilter = bangs.magFilter = THREE.LinearFilter; bangs.needsUpdate = true;
  // 瞳：絵が大きく貼られている面だけを拾う（白目やまつ毛は1色なので外れる）
  const e = [1e9, 1e9, -1e9, -1e9];
  for (const m of of("eyemouth")) {
    if (/^mouth/i.test(m.name) || /mouth_\d/i.test(m.material.name)) continue; const p = m.geometry.attributes.position, uv = m.geometry.attributes.uv, ix = m.geometry.index;
    for (let i = 0; i < ix.count; i += 3) {
      const v = [0, 1, 2].map((k) => ix.getX(i + k)), us = v.map((k) => uv.getX(k)), vs = v.map((k) => uv.getY(k));
      if (Math.max(...us) - Math.min(...us) + Math.max(...vs) - Math.min(...vs) < 0.2) continue;
      for (const k of v) { const x = p.getX(k) - c[0], z = p.getZ(k); if (x <= 0) continue; e[0] = Math.min(e[0], x); e[1] = Math.min(e[1], z); e[2] = Math.max(e[2], x); e[3] = Math.max(e[3], z); }
    }
  }
  const iris = e[2] > e[0] && e[2] - e[0] < w * 0.6 ? new THREE.Vector4((e[0] + e[2]) / 2, (e[1] + e[3]) / 2, (e[2] - e[0]) / 2, (e[3] - e[1]) / 2) : new THREE.Vector4();
  const head = new THREE.Vector4(c[0], c[1], c[2], w); for (const m of hairs) hairFlow(m, head);
  return { at: head, bangs, iris };
}

export function isSharedMxTexture(tex) {
  return tex === WHITE_TEX;
}
