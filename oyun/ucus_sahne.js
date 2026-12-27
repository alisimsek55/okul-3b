

import { yonBul, clamp } from './ucus_rota.js'

const DEG = 180 / Math.PI

const ACCENT_HEX = '#d48435'
const ACCENT_BRIGHT = [1.0, 0.82, 0.0]
const ACCENT_SOFT = [1.0, 0.74, 0.05]
const YON_HEX = '#ffc800'
const FINISH_HEX = '#2a8f7a'

const SRGB_GLSL = `
vec3 linearToSrgb(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return clamp(mix(lo, hi, step(vec3(0.0031308), c)), vec3(0.0), vec3(1.0));
}
`

const TAYGUN_VERT = `
attribute vec3 aPosition;
attribute vec3 aNormal;

uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
uniform mat3 matrix_normal;

uniform vec3 uPlaneOrigin;
uniform vec3 uPlaneX;
uniform vec3 uPlaneY;
uniform vec3 uPlaneZ;
uniform float uPlaneScale;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vPlanePos;

void main(void) {
  vec4 wp = matrix_model * vec4(aPosition, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(matrix_normal * aNormal);
  vec3 rel = (wp.xyz - uPlaneOrigin) / max(uPlaneScale, 0.001);
  vPlanePos = vec3(dot(rel, uPlaneX), dot(rel, uPlaneY), dot(rel, uPlaneZ));
  gl_Position = matrix_viewProjection * wp;
}
`

const TAYGUN_FRAG = `
${SRGB_GLSL}

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vPlanePos;

uniform vec3 uViewPos;
uniform vec3 uBaseColor;
uniform float uMetalness;
uniform float uRoughness;
uniform float uMatKind;
uniform float uRimBoost;

uniform vec3 uRoomSky;
uniform vec3 uRoomWall;
uniform vec3 uRoomFloor;
uniform vec3 uKeyDir;
uniform float uRoomIntensity;
uniform float uBrickSide;

const float PI = 3.14159265;

float aaLine(float d, float halfW) {
  float fw = max(fwidth(d), 0.0008);
  return 1.0 - smoothstep(max(0.0, halfW - fw * 0.7), halfW + fw * 1.15, abs(d));
}

float hash31(vec3 p) {
  p = fract(p * vec3(443.8975, 397.2973, 491.1871));
  p += dot(p, p.yzx + 19.19);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}

vec3 sampleRoomEnv(vec3 dir, float rough) {
  float y = dir.y;
  vec3 col = mix(uRoomFloor, uRoomWall, smoothstep(-0.55, 0.08, y));
  col = mix(col, uRoomSky, smoothstep(0.08, 0.76, y));

  float sharp = pow(clamp(1.0 - rough, 0.0, 1.0), 2.3);
  float strip = 0.5 + 0.5 * cos(dir.x * 9.5) * cos(dir.z * 6.5);
  float ceilBand = smoothstep(0.36, 0.88, y) * smoothstep(0.55, 0.97, strip);
  col += uRoomSky * ceilBand * (0.10 + 1.35 * sharp);

  float westFace = smoothstep(0.15, 0.88, -dir.x) * (1.0 - abs(y));
  col += vec3(0.11, 0.042, 0.022) * westFace * uBrickSide * (0.35 + 0.65 * sharp);

  float sideWin = smoothstep(0.45, 0.94, abs(dir.z)) * smoothstep(-0.10, 0.55, y);
  col += uRoomSky * 0.14 * sideWin * (0.25 + 0.75 * sharp);

  return col * uRoomIntensity;
}

float ggxD(float ndoth, float a) {
  float a2 = a * a;
  float d = (ndoth * ndoth) * (a2 - 1.0) + 1.0;
  return a2 / max(PI * d * d, 1e-5);
}

float schlickG1(float ndotx, float k) {
  return ndotx / max(ndotx * (1.0 - k) + k, 1e-5);
}

vec3 evalDirLight(vec3 N, vec3 V, vec3 L, vec3 lCol, vec3 albedo, float metal, float rough) {
  float ndotl = max(dot(N, L), 0.0);
  if (ndotl <= 0.0001) return vec3(0.0);
  vec3 H = normalize(V + L);
  float ndotv = max(dot(N, V), 0.001);
  float ndoth = max(dot(N, H), 0.0);
  float vdoth = max(dot(V, H), 0.0);

  vec3 f0 = mix(vec3(0.030), albedo, metal);
  vec3 F = f0 + (1.0 - f0) * pow(1.0 - vdoth, 5.0);
  float a = max(rough * rough, 0.020);
  float D = ggxD(ndoth, a);
  float k = (rough + 1.0);
  k = (k * k) * 0.125;
  float G = schlickG1(ndotv, k) * schlickG1(ndotl, k);

  vec3 spec = (D * G * F) / max(4.0 * ndotv * ndotl, 0.001);
  vec3 kd = (1.0 - F) * (1.0 - metal);
  return (kd * albedo / PI + spec) * lCol * ndotl;
}

void main(void) {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uViewPos - vWorldPos);
  vec3 p = vPlanePos;
  float ax = abs(p.x);

  vec3 albedo = uBaseColor;
  float rough = uRoughness;
  float metal = uMetalness;

  float pxScale = max(length(dFdx(p)), length(dFdy(p)));
  float weaveFade = 1.0 - smoothstep(0.004, 0.030, pxScale);

  if (uMatKind < 1.5) {

    float u1 = (p.x + p.z) * 135.0;
    float u2 = (p.x - p.z) * 135.0 + p.y * 135.0;
    float twill = sin(u1) * sin(u2);
    float micro = noise3(p * 36.0) - 0.5;
    float macro = noise3(p * 8.5 + vec3(2.3, 1.1, 4.7)) - 0.5;
    float grain = (twill * 0.11 * weaveFade) + micro * 0.13 + macro * 0.09;
    albedo *= (1.0 + grain);
    rough = clamp(rough + micro * 0.08 - twill * 0.045 * weaveFade + macro * 0.05, 0.36, 0.88);

    float isAilPanel = smoothstep(0.388, 0.402, ax) * (1.0 - smoothstep(-0.134, -0.122, p.z)) * smoothstep(0.04, 0.06, p.y);
    float isElevPanel = smoothstep(0.05, 0.07, ax) * (1.0 - smoothstep(-0.902, -0.892, p.z)) * smoothstep(-0.97, -0.95, p.z);
    float isRudPanel = (1.0 - smoothstep(0.015, 0.032, ax)) * smoothstep(0.07, 0.09, p.y) * (1.0 - smoothstep(-0.918, -0.908, p.z));
    float isHatch = (1.0 - smoothstep(0.036, 0.044, ax)) * smoothstep(0.17, 0.19, p.z) * (1.0 - smoothstep(0.44, 0.46, p.z)) * smoothstep(0.01, 0.03, p.y);
    float panelShift = clamp(max(max(isAilPanel, isElevPanel), max(isRudPanel, isHatch)), 0.0, 1.0);
    albedo *= mix(1.0, 0.84, panelShift);
    rough = clamp(rough + panelShift * 0.06, 0.36, 0.90);
  } else if (uMatKind < 2.5) {

    float brush = (noise3(vec3(p.x * 16.0, p.y * 16.0, p.z * 95.0)) - 0.5) * 0.10 * weaveFade;
    albedo *= (1.0 + brush);
    rough = clamp(rough + brush * 0.55, 0.12, 0.44);
  } else if (uMatKind < 3.5) {

    float fiber = (noise3(p * 48.0) - 0.5) * 0.08;
    rough = clamp(rough + fiber, 0.22, 0.42);
  }

  float groove = 0.0;
  float bevel = 0.0;

  if (uMatKind < 1.5) {

    float wScale = clamp(1.0 + pxScale * 24.0, 1.0, 1.85);

    float onWing = smoothstep(0.085, 0.115, ax) * smoothstep(-0.23, -0.19, p.z) * (1.0 - smoothstep(0.15, 0.18, p.z)) * smoothstep(0.02, 0.05, p.y);
    if (onWing > 0.01) {
      float ailSpan = smoothstep(0.37, 0.40, ax);

      float gAil = aaLine(p.z + 0.130, 0.0062 * wScale) * ailSpan;
      float gAilCut = aaLine(ax - 0.396, 0.0058 * wScale) * (1.0 - smoothstep(-0.128, -0.115, p.z));

      float gSpar = aaLine(p.z - 0.018, 0.0042 * wScale) * 0.78;
      float gRib1 = aaLine(ax - 0.396, 0.0040 * wScale) * 0.72;
      float gRib2 = aaLine(ax - 0.610, 0.0038 * wScale) * 0.60;
      float gRoot = aaLine(ax - 0.098, 0.0054 * wScale) * 0.92;
      groove = max(groove, max(max(gAil, gAilCut), max(max(gSpar, gRoot), max(gRib1, gRib2))) * onWing);

      float bAil = aaLine(p.z + 0.119, 0.0052 * wScale) * ailSpan;
      float bSpar = aaLine(p.z - 0.008, 0.0036 * wScale) * 0.55;
      float bRoot = aaLine(ax - 0.108, 0.0042 * wScale) * 0.55;
      bevel = max(bevel, max(bAil, max(bSpar, bRoot)) * onWing);
    }

    float onHTail = smoothstep(0.035, 0.06, ax) * smoothstep(-0.965, -0.94, p.z) * (1.0 - smoothstep(-0.74, -0.72, p.z));
    if (onHTail > 0.01) {
      float gElev = aaLine(p.z + 0.898, 0.0060 * wScale);
      float gTailSpar = aaLine(p.z + 0.820, 0.0038 * wScale) * 0.70;
      groove = max(groove, max(gElev, gTailSpar) * onHTail);
      bevel = max(bevel, aaLine(p.z + 0.887, 0.0048 * wScale) * onHTail * 0.85);
    }

    float onVFin = (1.0 - smoothstep(0.015, 0.035, ax)) * smoothstep(0.04, 0.07, p.y) * (1.0 - smoothstep(-0.73, -0.70, p.z));
    if (onVFin > 0.01) {
      float gRud = aaLine(p.z + 0.916, 0.0060 * wScale);
      float gFinSeam = aaLine(p.y - 0.095, 0.0040 * wScale) * 0.68;
      groove = max(groove, max(gRud, gFinSeam) * onVFin);
      bevel = max(bevel, aaLine(p.z + 0.905, 0.0046 * wScale) * onVFin * 0.75);
    }

    float onFuse = (1.0 - smoothstep(0.080, 0.105, ax)) * (1.0 - smoothstep(0.072, 0.092, p.y));
    if (onFuse > 0.01) {
      float gNose = aaLine(p.z - 0.455, 0.0052 * wScale) * 0.90;
      float gBayF = aaLine(p.z - 0.175, 0.0048 * wScale) * 0.82;
      float gBayR = aaLine(p.z + 0.225, 0.0048 * wScale) * 0.82;
      float gBoom = aaLine(p.z + 0.680, 0.0048 * wScale) * 0.80;
      float inBay = smoothstep(0.16, 0.19, p.z) * (1.0 - smoothstep(0.44, 0.47, p.z)) * smoothstep(0.012, 0.032, p.y);
      float gHatch = aaLine(ax - 0.038, 0.0046 * wScale) * inBay * 0.86;
      groove = max(groove, max(max(gNose, gBoom), max(max(gBayF, gBayR), gHatch)) * onFuse);
      bevel = max(bevel, max(aaLine(p.z - 0.445, 0.0042 * wScale), aaLine(p.z + 0.670, 0.0040 * wScale)) * onFuse * 0.70);
    }

    albedo *= mix(1.0, 0.20, groove);
    rough = mix(rough, 0.92, groove);
  }

  float wingRootAO = exp(-pow((ax - 0.085) / 0.055, 2.0)) *
                     smoothstep(-0.24, -0.16, p.z) * (1.0 - smoothstep(0.14, 0.22, p.z)) *
                     smoothstep(-0.02, 0.06, p.y) * (1.0 - smoothstep(0.09, 0.14, p.y));
  float tailRootAO = exp(-pow(ax / 0.09, 2.0)) *
                     smoothstep(-0.96, -0.88, p.z) * (1.0 - smoothstep(-0.74, -0.68, p.z));
  float underAO = smoothstep(0.20, -0.85, N.y) * 0.34;
  float ao = clamp(1.0 - wingRootAO * 0.36 - tailRootAO * 0.26 - underAO - groove * 0.28, 0.32, 1.0);

  vec3 Lkey = normalize(uKeyDir);
  vec3 Lfill = normalize(vec3(-uKeyDir.x * 0.8, -0.25, -uKeyDir.z * 0.8));

  vec3 direct = evalDirLight(N, V, Lkey, uRoomSky * (0.86 * uRoomIntensity), albedo, metal, rough);
  direct += evalDirLight(N, V, Lfill, uRoomWall * (0.22 * uRoomIntensity), albedo, metal, rough);

  vec3 diffEnv = sampleRoomEnv(N, 0.95);
  vec3 kdEnv = (1.0 - metal) * albedo * diffEnv * 0.62;

  vec3 R = reflect(-V, N);
  float ndotv = clamp(dot(N, V), 0.0, 1.0);
  vec3 f0 = mix(vec3(0.024), albedo, metal);
  float maxFres = mix(mix(0.20, 0.036, rough), 1.0, metal);
  vec3 fEnv = f0 + (max(vec3(maxFres), f0) - f0) * pow(1.0 - ndotv, 4.8);
  float specScale = mix(mix(0.62, 0.16, rough), 1.40, metal);
  vec3 specEnv = sampleRoomEnv(R, rough) * fEnv * specScale;

  float bevelLit = bevel * (1.0 - groove) * (0.35 + 0.65 * max(dot(N, Lkey), 0.0));
  vec3 bevelCol = uRoomSky * bevelLit * 0.042 * uRoomIntensity;

  float fresRim = pow(1.0 - ndotv, 5.2);
  float flatTopDamp = mix(1.0, 0.24, smoothstep(0.72, 0.95, abs(N.y)));
  float rimDir = (0.28 + 0.72 * smoothstep(-0.30, 0.72, N.y)) * flatTopDamp;
  vec3 rimTint = mix(uRoomSky, vec3(0.78, 0.88, 1.0), 0.45);
  float rimStrength = (0.26 + 0.30 * uBrickSide) * uRimBoost;
  vec3 rimLight = rimTint * fresRim * rimDir * rimStrength * uRoomIntensity;

  vec3 colLin = (direct + kdEnv + specEnv + bevelCol) * ao + rimLight * (0.45 + 0.55 * ao);

  colLin = colLin / (vec3(1.0) + colLin * 0.16);

  gl_FragColor = vec4(linearToSrgb(colLin), 1.0);
}
`

const GROUND_SHADOW_VERT = `
attribute vec3 aPosition;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
varying vec2 vQuad;
void main(void) {
  vQuad = aPosition.xz * 2.0;
  gl_Position = matrix_viewProjection * matrix_model * vec4(aPosition, 1.0);
}
`

const GROUND_SHADOW_FRAG = `
varying vec2 vQuad;
uniform float uSoftness;
uniform float uOpacity;
uniform float uWingScale;
uniform vec3 uShadowCol;

float sdCapsule(vec2 p, vec2 a, vec2 b, float r) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / max(k, 1e-4), 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

void main(void) {
  vec2 q = vQuad;
  float hBlur = clamp((uSoftness - 0.08) / 0.65, 0.0, 1.0);
  float ws = (0.56 - 0.08 * hBlur) * uWingScale;
  float rGrow = 0.055 * hBlur;
  float dWing = sdCapsule(q, vec2(-ws, 0.06), vec2(ws, 0.06), 0.082 + rGrow);
  float dBody = sdCapsule(q, vec2(0.0, -0.48), vec2(0.0, 0.42), 0.055 + rGrow);
  float dTail = sdCapsule(q, vec2(-0.23 * uWingScale, -0.46), vec2(0.23 * uWingScale, -0.46), 0.048 + rGrow * 0.8);

  float kBlend = 0.08 + hBlur * 0.24;
  float d = smin(dWing, dBody, kBlend);
  d = smin(d, dTail, kBlend * 0.85);

  float penumbra = uSoftness;
  float shapeA = 1.0 - smoothstep(-0.04 - 0.06 * hBlur, penumbra, d);

  float cloudA = exp(-dot(q, q) * (2.6 + (1.0 - hBlur) * 2.4));
  float softMix = mix(shapeA, mix(shapeA, cloudA, 0.52), hBlur);

  float coreW = pow(1.0 - hBlur, 2.2);
  float coreA = 1.0 - smoothstep(-0.02, penumbra * 0.38 + 0.03, d);
  float mask = mix(softMix, max(softMix, coreA * 0.88), coreW);

  float edge = 1.0 - smoothstep(0.56, 0.98, length(q));
  float alpha = clamp(mask * edge * uOpacity, 0.0, 0.84);
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(uShadowCol, alpha);
}
`

const WALL_SHADOW_VERT = `
attribute vec3 aPosition;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
varying vec2 vQuad;
void main(void) {
  vQuad = aPosition.xz * 2.0;
  gl_Position = matrix_viewProjection * matrix_model * vec4(aPosition, 1.0);
}
`

const WALL_SHADOW_FRAG = `
varying vec2 vQuad;
uniform float uOpacity;
uniform float uSoftness;
uniform vec2 uAxisStretch;
uniform vec4 uClipBounds;
uniform vec3 uShadowCol;

void main(void) {
  vec2 q = vQuad;
  vec2 e = q * uAxisStretch;
  float r = length(e);

  float spread = 0.42 + uSoftness * 0.52;
  float a = exp(-pow(r / spread, 2.15)) * (1.0 - smoothstep(0.60, 0.98, length(q)));

  float edgeFade = 0.26;
  float cu = smoothstep(uClipBounds.x, uClipBounds.x + edgeFade, q.x) *
             (1.0 - smoothstep(uClipBounds.y - edgeFade, uClipBounds.y, q.x));
  float cv = smoothstep(uClipBounds.z, uClipBounds.z + edgeFade, q.y) *
             (1.0 - smoothstep(uClipBounds.w - edgeFade, uClipBounds.w, q.y));

  float alpha = clamp(a * cu * cv * uOpacity, 0.0, 0.36);
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(uShadowCol, alpha);
}
`

function makeMat(hex, opts = {}) {
  const m = new pc.StandardMaterial()
  const lit = opts.lit ?? false
  const alpha = opts.alpha ?? 1
  m.useLighting = lit
  m.diffuse.fromString(hex)
  if (!lit) {
    m.emissive.fromString(hex)
    m.emissiveIntensity = opts.emissiveIntensity ?? 1.0
  } else {
    if (opts.emissive) {
      m.emissive.fromString(opts.emissive)
      m.emissiveIntensity = opts.emissiveIntensity ?? 0.35
    }
    m.metalness = opts.metalness ?? 0.15
    m.gloss = opts.gloss ?? 0.58
  }
  m.depthTest = true
  if (alpha < 1) {
    m.blendType = pc.BLEND_NORMAL
    m.depthWrite = false
    m.opacity = alpha
  } else {
    m.depthWrite = true
  }
  if (opts.cullNone) m.cull = pc.CULLFACE_NONE
  m.update()
  return m
}

function getTaygunMaterialSpec(name) {
  const n = (name || '').toLowerCase()

  if (n === 'karbon') {
    return { base: [0.0062, 0.0085, 0.0138], metal: 0.03, rough: 0.62, kind: 0.0, rim: 1.18 }
  }
  if (n === 'siyah') {
    return { base: [0.0028, 0.0036, 0.0055], metal: 0.03, rough: 0.68, kind: 1.0, rim: 1.08 }
  }
  if (n === 'rf_cam') {
    return { base: [0.0095, 0.0125, 0.0185], metal: 0.04, rough: 0.56, kind: 1.0, rim: 1.12 }
  }
  if (n === 'metal') {
    return { base: [0.68, 0.72, 0.78], metal: 0.95, rough: 0.15, kind: 2.0, rim: 0.88 }
  }
  if (n === 'gunmetal') {
    return { base: [0.13, 0.15, 0.19], metal: 0.88, rough: 0.23, kind: 2.0, rim: 0.95 }
  }
  if (n === 'naylon') {
    return { base: [0.0035, 0.0044, 0.0065], metal: 0.05, rough: 0.26, kind: 3.0, rim: 1.22 }
  }
  if (n === 'kubbe' || n === 'lens') {
    return { base: [0.0020, 0.0028, 0.0050], metal: 0.08, rough: 0.05, kind: 4.0, rim: 1.20 }
  }
  if (n === 'bant') {
    return { base: [0.17, 0.20, 0.24], metal: 0.02, rough: 0.48, kind: 5.0, rim: 0.42 }
  }
  if (n === 'hus') {
    return { base: [0.14, 0.082, 0.036], metal: 0.0, rough: 0.74, kind: 6.0, rim: 0.40 }
  }
  if (n === 'aramid') {
    return { base: [0.075, 0.048, 0.015], metal: 0.02, rough: 0.64, kind: 6.0, rim: 0.48 }
  }
  if (n === 'sari') {
    return { base: [0.28, 0.15, 0.018], metal: 0.04, rough: 0.44, kind: 6.0, rim: 0.50 }
  }
  return { base: [0.0072, 0.0098, 0.0152], metal: 0.03, rough: 0.62, kind: 0.0, rim: 1.12 }
}


export class UcusSes {
  constructor(muted = false) {
    this.muted = muted
    this.ctx = null

    this.unlock()
  }

  unlock() {
    if (this.muted) return
    try {
      this.ctx ??= new (window.AudioContext || window.webkitAudioContext)()
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
    } catch {  }
  }

  setMuted(v) {
    this.muted = !!v
  }

  ring(isFinish = false) {
    if (this.muted || !this.ctx) return
    try {
      const now = this.ctx.currentTime
      const notes = isFinish ? [587.33, 880.0, 1174.66] : [659.25, 987.77]
      notes.forEach((f, i) => {
        const osc = this.ctx.createOscillator()
        const gain = this.ctx.createGain()
        osc.type = i === 0 ? 'triangle' : 'sine'
        const t0 = now + i * 0.065
        osc.frequency.setValueAtTime(f, t0)
        osc.frequency.exponentialRampToValueAtTime(f * 1.03, t0 + 0.14)
        gain.gain.setValueAtTime(0.0001, t0)
        gain.gain.linearRampToValueAtTime(isFinish ? 0.075 : 0.065, t0 + 0.012)
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + (isFinish ? 0.42 : 0.24))
        osc.connect(gain).connect(this.ctx.destination)
        osc.start(t0)
        osc.stop(t0 + (isFinish ? 0.44 : 0.26))
      })
    } catch {  }
  }

  bump(intensity = 0.5) {
    if (this.muted || !this.ctx) return
    try {
      const now = this.ctx.currentTime
      const osc = this.ctx.createOscillator()
      const gain = this.ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(165, now)
      osc.frequency.exponentialRampToValueAtTime(72, now + 0.11)
      const amp = clamp(0.03 + intensity * 0.04, 0.02, 0.07)
      gain.gain.setValueAtTime(amp, now)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12)
      osc.connect(gain).connect(this.ctx.destination)
      osc.start(now)
      osc.stop(now + 0.13)
    } catch {  }
  }
}


export async function buildFlightScene(kit, cfg, course, carpisma) {
  const { app, camera, load } = kit
  const planeAsset = await load(cfg.ucak.url, 'container')
  const root = new pc.Entity('UcusSahne')
  app.root.addChild(root)

  const planeRoot = new pc.Entity('TAYGUN')
  root.addChild(planeRoot)
  const bobNode = new pc.Entity('Suzulme')
  planeRoot.addChild(bobNode)
  const tiltNode = new pc.Entity('Yatis')
  bobNode.addChild(tiltNode)

  const model = planeAsset.resource.instantiateRenderEntity()
  tiltNode.addChild(model)
  const sc = cfg.ucak.olcek || 0.225
  model.setLocalScale(sc, sc, sc)

  const prop = model.findByName('pervane')
  const ailL = model.findByName('kanatcik_sol')
  const ailR = model.findByName('kanatcik_sag')
  const elevL = model.findByName('irtifa_sol')
  const elevR = model.findByName('irtifa_sag')
  const rudder = model.findByName('dumen')

  const uViewPosArr = new Float32Array(3)
  const uPlaneOriginArr = new Float32Array(3)
  const uPlaneXArr = new Float32Array([1, 0, 0])
  const uPlaneYArr = new Float32Array([0, 1, 0])
  const uPlaneZArr = new Float32Array([0, 0, 1])
  const uRoomSkyArr = new Float32Array([0.78, 0.88, 1.0])
  const uRoomWallArr = new Float32Array([0.48, 0.50, 0.54])
  const uRoomFloorArr = new Float32Array([0.24, 0.25, 0.28])
  const uKeyDirArr = new Float32Array([0.28, 0.88, 0.36])

  const taygunMats = []
  const matCache = new Map()
  for (const r of model.findComponents('render')) {
    r.castShadows = false
    r.receiveShadows = false
    for (const mi of r.meshInstances) {
      const orig = mi.material
      const mName = (orig?.name || 'karbon').toLowerCase()
      let sm = matCache.get(mName)
      if (!sm) {
        const spec = getTaygunMaterialSpec(mName)
        sm = new pc.ShaderMaterial({
          uniqueName: `taygun_pbr_${mName}`,
          attributes: {
            aPosition: pc.SEMANTIC_POSITION,
            aNormal: pc.SEMANTIC_NORMAL
          },
          vertexGLSL: TAYGUN_VERT,
          fragmentGLSL: TAYGUN_FRAG
        })
        sm.depthTest = true
        sm.depthWrite = true
        sm.blendType = pc.BLEND_NONE
        sm.cull = pc.CULLFACE_NONE

        sm.setParameter('uBaseColor', new Float32Array(spec.base))
        sm.setParameter('uMetalness', spec.metal)
        sm.setParameter('uRoughness', spec.rough)
        sm.setParameter('uMatKind', spec.kind)
        sm.setParameter('uRimBoost', spec.rim)
        sm.setParameter('uPlaneScale', sc)
        sm.setParameter('uViewPos', uViewPosArr)
        sm.setParameter('uPlaneOrigin', uPlaneOriginArr)
        sm.setParameter('uPlaneX', uPlaneXArr)
        sm.setParameter('uPlaneY', uPlaneYArr)
        sm.setParameter('uPlaneZ', uPlaneZArr)
        sm.setParameter('uRoomSky', uRoomSkyArr)
        sm.setParameter('uRoomWall', uRoomWallArr)
        sm.setParameter('uRoomFloor', uRoomFloorArr)
        sm.setParameter('uKeyDir', uKeyDirArr)
        sm.setParameter('uRoomIntensity', 1.15)
        sm.setParameter('uBrickSide', 0.0)
        sm.update()

        matCache.set(mName, sm)
        taygunMats.push(sm)
      }
      mi.material = sm
    }
  }

  let propDiscMat = null
  if (prop) {
    const disc = new pc.Entity('PervaneDisk')
    prop.addChild(disc)
    const dCanvas = document.createElement('canvas')
    dCanvas.width = dCanvas.height = 128
    const dc = dCanvas.getContext('2d')
    dc.clearRect(0, 0, 128, 128)

    const dg = dc.createRadialGradient(64, 64, 12, 64, 64, 60)
    dg.addColorStop(0.00, 'rgba(10,12,16,0.0)')
    dg.addColorStop(0.24, 'rgba(10,13,18,0.44)')
    dg.addColorStop(0.76, 'rgba(12,16,22,0.34)')
    dg.addColorStop(0.91, 'rgba(145,158,175,0.22)')
    dg.addColorStop(1.00, 'rgba(12,15,20,0.0)')
    dc.fillStyle = dg
    dc.beginPath(); dc.arc(64, 64, 60, 0, Math.PI * 2); dc.fill()

    dc.save()
    dc.translate(64, 64)
    for (let k = 0; k < 2; k++) {
      dc.rotate(Math.PI)
      const bg = dc.createLinearGradient(0, -10, 56, 10)
      bg.addColorStop(0, 'rgba(8,10,14,0.0)')
      bg.addColorStop(0.45, 'rgba(8,10,14,0.52)')
      bg.addColorStop(0.92, 'rgba(145,160,178,0.16)')
      bg.addColorStop(1, 'rgba(8,10,14,0.0)')
      dc.fillStyle = bg
      dc.beginPath()
      dc.moveTo(10, 0)
      dc.arc(0, 0, 56, -0.30, 0.30)
      dc.closePath()
      dc.fill()
    }
    dc.restore()

    const discTex = new pc.Texture(app.graphicsDevice, {
      width: 128,
      height: 128,
      format: pc.PIXELFORMAT_RGBA8,
      mipmaps: false,
      minFilter: pc.FILTER_LINEAR,
      magFilter: pc.FILTER_LINEAR
    })
    discTex.setSource(dCanvas)
    discTex.upload()
    propDiscMat = makeMat('#ffffff', { lit: false, alpha: 0.45, cullNone: true })
    propDiscMat.diffuseMap = discTex
    propDiscMat.emissiveMap = discTex
    propDiscMat.opacityMap = discTex
    propDiscMat.opacityMapChannel = 'a'
    propDiscMat.update()
    disc.addComponent('render', { type: 'plane', material: propDiscMat, castShadows: false })
    disc.setLocalEulerAngles(90, 0, 0)
    disc.setLocalScale(0.28, 1, 0.28)
  }

  const shadow = new pc.Entity('UcakGolge')
  root.addChild(shadow)
  const uGroundShadowCol = new Float32Array([0.025, 0.030, 0.042])
  const groundShadowMat = new pc.ShaderMaterial({
    uniqueName: 'taygun_zemin_golge',
    attributes: { aPosition: pc.SEMANTIC_POSITION },
    vertexGLSL: GROUND_SHADOW_VERT,
    fragmentGLSL: GROUND_SHADOW_FRAG
  })
  groundShadowMat.blendType = pc.BLEND_NORMAL
  groundShadowMat.depthTest = true
  groundShadowMat.depthWrite = false
  groundShadowMat.cull = pc.CULLFACE_NONE
  groundShadowMat.depthBias = -1.8
  groundShadowMat.slopeDepthBias = -1.2
  groundShadowMat.setParameter('uSoftness', 0.22)
  groundShadowMat.setParameter('uOpacity', 0.55)
  groundShadowMat.setParameter('uWingScale', 1.0)
  groundShadowMat.setParameter('uShadowCol', uGroundShadowCol)
  groundShadowMat.update()
  shadow.addComponent('render', { type: 'plane', material: groundShadowMat, castShadows: false })
  shadow.enabled = false

  const wallShadows = [0, 1].map(idx => {
    const e = new pc.Entity(`DuvarGolge_${idx}`)
    root.addChild(e)
    const clipArr = new Float32Array([-1, 1, -1, 1])
    const stretchArr = new Float32Array([0.92, 1.38])
    const colArr = new Float32Array([0.03, 0.035, 0.045])
    const mat = new pc.ShaderMaterial({
      uniqueName: `taygun_duvar_golge_${idx}`,
      attributes: { aPosition: pc.SEMANTIC_POSITION },
      vertexGLSL: WALL_SHADOW_VERT,
      fragmentGLSL: WALL_SHADOW_FRAG
    })
    mat.blendType = pc.BLEND_NORMAL
    mat.depthTest = true
    mat.depthWrite = false
    mat.cull = pc.CULLFACE_NONE
    mat.depthBias = -1.8
    mat.slopeDepthBias = -1.2
    mat.setParameter('uOpacity', 0.0)
    mat.setParameter('uSoftness', 0.35)
    mat.setParameter('uAxisStretch', stretchArr)
    mat.setParameter('uClipBounds', clipArr)
    mat.setParameter('uShadowCol', colArr)
    mat.update()
    e.addComponent('render', { type: 'plane', material: mat, castShadows: false })
    e.enabled = false
    return { entity: e, mat, clipArr, stretchArr, colArr, quat: new pc.Quat(), mat4: new pc.Mat4() }
  })

  const ringsRoot = new pc.Entity('Halkalar')
  root.addChild(ringsRoot)
  const gateMeshes = course.halkalar.map(h => {
    const base = new pc.Entity(`Halka_${h.no}`)
    ringsRoot.addChild(base)
    base.setPosition(h.p[0], h.p[1], h.p[2])
    base.setEulerAngles(0, h.yaw * DEG, 0)

    const isFinish = h.tur === 'bitis'
    const baseHex = isFinish ? FINISH_HEX : ACCENT_HEX
    const ringMat = makeMat(baseHex, { lit: true, emissive: baseHex, emissiveIntensity: 0.9, metalness: 0, gloss: 0.4 })

    const geom = new pc.TorusGeometry({
      ringRadius: h.r,
      tubeRadius: 0.032,
      segments: 72,
      sides: 12
    })
    const mesh = pc.Mesh.fromGeometry(app.graphicsDevice, geom)
    const torus = new pc.Entity('Cember')
    base.addChild(torus)
    torus.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, ringMat)], castShadows: false })
    torus.setLocalEulerAngles(90, 0, 0)

    const innerGeom = new pc.TorusGeometry({
      ringRadius: h.r * 0.97,
      tubeRadius: 0.0045,
      segments: 64,
      sides: 8
    })
    const innerMat = makeMat('#ffb000', { lit: false, alpha: 1.0 })
    const inner = new pc.Entity('IcCember')
    base.addChild(inner)
    inner.addComponent('render', { meshInstances: [new pc.MeshInstance(pc.Mesh.fromGeometry(app.graphicsDevice, innerGeom), innerMat)], castShadows: false })
    inner.setLocalEulerAngles(90, 0, 0)

    const dotsGroup = new pc.Entity('Noktalar')
    base.addChild(dotsGroup)
    const dotMat = makeMat('#ffd21f', { lit: false, alpha: 1.0 })
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2
      const dot = new pc.Entity()
      dotsGroup.addChild(dot)
      dot.addComponent('render', { type: 'sphere', material: dotMat, castShadows: false })
      dot.setLocalPosition(Math.cos(a) * h.r, Math.sin(a) * h.r, 0)
      dot.setLocalScale(0.09, 0.09, 0.09)
    }

    base.enabled = false
    return { base, torus, inner, dotsGroup, ringMat, innerMat, ring: h, isFinish, passAge: -1 }
  })

  const sparksRoot = new pc.Entity('Pariltilar')
  root.addChild(sparksRoot)
  const sparks = Array.from({ length: 10 }, (_, i) => {
    const e = new pc.Entity()
    sparksRoot.addChild(e)
    e.addComponent('render', { type: 'sphere', material: makeMat(i % 2 === 0 ? '#ffd21f' : '#ff8a00', { lit: false }), castShadows: false })
    e.enabled = false
    return e
  })
  let lastPassRing = null
  let lastPassAge = 99

  const trailRoot = new pc.Entity('ZeminIzi')
  root.addChild(trailRoot)
  const trailMat = makeMat(YON_HEX, { lit: false, alpha: 0.3 })
  const trailSamples = []
  const rawTrail = course.curve.sampleEvery(0.75)
  for (let i = 0; i < rawTrail.length; i++) {
    const p = rawTrail[i]
    const s = i * 0.75
    const gy = carpisma?.surfaceBelow?.(p[0], Math.max(p[1], 1.2), p[2], 2.2)
    if (gy === null || gy === undefined || gy > 0.25 || gy < -0.25) continue
    const next = rawTrail[Math.min(i + 1, rawTrail.length - 1)]
    const yaw = Math.atan2(next[0] - p[0], next[2] - p[2])
    const e = new pc.Entity()
    trailRoot.addChild(e)
    e.addComponent('render', { type: 'plane', material: trailMat, castShadows: false })
    e.setPosition(p[0], gy + 0.015, p[2])
    e.setEulerAngles(0, yaw * DEG, 0)
    e.setLocalScale(0.08, 1, 0.28)
    e.enabled = false
    trailSamples.push({ s, e })
  }

  const okKok = new pc.Entity('YonOklari')
  root.addChild(okKok)
  const okMesh = new pc.Mesh(app.graphicsDevice)
  okMesh.setPositions([0, 0.5, 0, 0.5, 0, 0, 0.5, -0.46, 0, 0, 0.04, 0, -0.5, -0.46, 0, -0.5, 0, 0])
  okMesh.setNormals([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1])
  okMesh.setIndices([0, 2, 1, 0, 3, 2, 0, 4, 3, 0, 5, 4])
  okMesh.update()
  const okMat = makeMat(YON_HEX, { lit: false, alpha: 0.7, cullNone: true })
  const oklar = Array.from({ length: 3 }, () => {
    const e = new pc.Entity('Ok')
    okKok.addChild(e)
    const mi = new pc.MeshInstance(okMesh, okMat)
    e.addComponent('render', { meshInstances: [mi], castShadows: false })
    e.enabled = false
    return { e, mi }
  })
  const okYon = new pc.Vec3(), okBak = new pc.Vec3(), okSag = new pc.Vec3(), okDik = new pc.Vec3()
  const okMat4 = new pc.Mat4(), okQuat = new pc.Quat()
  let okFaz = 0, okGuc = 0, okTaze = true

  function oklariGuncelle(fizik, dt) {
    const y = fizik.done ? null : yonBul(course, fizik.x, fizik.y, fizik.z, fizik.ringIdx)

    const istenen = y ? clamp((y.mesafe - 0.9) / 0.7, 0, 1) : 0
    okGuc += (istenen - okGuc) * clamp(dt * 8, 0, 1)
    if (!y || okGuc < 0.02) { for (const o of oklar) o.e.enabled = false; if (!y) okTaze = true; return }
    okBak.set(y.hedef[0] - fizik.x, y.hedef[1] - fizik.y, y.hedef[2] - fizik.z).normalize()
    if (okTaze || okYon.dot(okBak) < -0.9) { okYon.copy(okBak); okTaze = false }
    else okYon.lerp(okYon, okBak, clamp(dt * 9, 0, 1)).normalize()

    const c = camera.getPosition()
    okDik.set(c.x - fizik.x, c.y - fizik.y + 0.9, c.z - fizik.z)
    okDik.sub(okBak.copy(okYon).mulScalar(okDik.dot(okYon))).normalize()
    okSag.cross(okYon, okDik).normalize()
    const d = okMat4.data
    d.set([okSag.x, okSag.y, okSag.z, 0, okYon.x, okYon.y, okYon.z, 0, okDik.x, okDik.y, okDik.z, 0, 0, 0, 0, 1])
    okQuat.setFromMat4(okMat4)
    okFaz = (okFaz + dt * 1.1) % 1
    for (let i = 0; i < oklar.length; i++) {
      const t = (i + okFaz) / oklar.length, u = 0.38 + t * 0.72, o = oklar[i]
      o.e.enabled = true
      o.e.setPosition(fizik.x + okYon.x * u, fizik.y + 0.03 + okYon.y * u, fizik.z + okYon.z * u)
      o.e.setRotation(okQuat)
      const b = 0.19 + t * 0.05
      o.e.setLocalScale(b, b, b)
      o.mi.setParameter('material_opacity', 0.85 * okGuc * Math.sin(Math.PI * t))
    }
  }

  const lightZones = cfg.isikBolgeleri || []
  const curSky = [0.76, 0.89, 1.0]
  const curWall = [0.46, 0.56, 0.68]
  let curIntensity = 1.24
  let curBrickSide = 0.0
  let shadowActive = false
  let smoothGroundY = 0.0

  function sampleZoneLight(webX, webZ) {
    const kx = webX
    const ky = -webZ
    for (const z of lightZones) {
      if (kx >= z.x[0] && kx <= z.x[1] && ky >= z.y[0] && ky <= z.y[1]) {
        return z
      }
    }
    return lightZones[lightZones.length - 1] || { ad: 'koridor', renk: [1, 0.86, 0.68], ortam: [0.60, 0.50, 0.38], siddet: 1.12 }
  }

  function triggerRingPass(ring) {
    const gm = gateMeshes[ring.index]
    if (gm) gm.passAge = 0
    lastPassRing = ring
    lastPassAge = 0
  }

  function update(fizik, dt) {
    const safeDt = Math.min(dt, 0.05)

    planeRoot.setPosition(fizik.x, fizik.y, fizik.z)
    planeRoot.setEulerAngles(0, fizik.yaw * DEG, 0)
    const bobAmp = fizik.onTable ? 0 : (cfg.fizik.suzulmeSalinim || 0.018) * (1 - clamp(fizik.speed / 3.5, 0, 0.7))
    bobNode.setLocalPosition(0, Math.sin(fizik.bobPhase) * bobAmp, 0)
    tiltNode.setLocalEulerAngles(-fizik.pitch * DEG, 0, fizik.bank * DEG)

    if (prop) prop.setLocalEulerAngles(0, 0, fizik.propAngle)
    if (propDiscMat) {
      const targetOp = fizik.onTable ? 0.14 : clamp(0.24 + (fizik.speed / 4.2) * 0.34, 0.22, 0.58)
      if (Math.abs(propDiscMat.opacity - targetOp) > 0.02) {
        propDiscMat.opacity = targetOp
        propDiscMat.update()
      }
    }
    if (ailL) ailL.setLocalEulerAngles(fizik.aileron * 18, 0, 0)
    if (ailR) ailR.setLocalEulerAngles(-fizik.aileron * 18, 0, 0)
    if (elevL) elevL.setLocalEulerAngles(-fizik.elevator * 16, 0, 0)
    if (elevR) elevR.setLocalEulerAngles(-fizik.elevator * 16, 0, 0)
    if (rudder) rudder.setLocalEulerAngles(0, fizik.rudder * 14, 0)

    planeRoot.syncHierarchy()
    const tm = tiltNode.getWorldTransform().data
    uPlaneXArr[0] = tm[0]; uPlaneXArr[1] = tm[1]; uPlaneXArr[2] = tm[2]
    uPlaneYArr[0] = tm[4]; uPlaneYArr[1] = tm[5]; uPlaneYArr[2] = tm[6]
    uPlaneZArr[0] = tm[8]; uPlaneZArr[1] = tm[9]; uPlaneZArr[2] = tm[10]
    uPlaneOriginArr[0] = tm[12]; uPlaneOriginArr[1] = tm[13]; uPlaneOriginArr[2] = tm[14]

    const cp = camera.getPosition()
    uViewPosArr[0] = cp.x; uViewPosArr[1] = cp.y; uViewPosArr[2] = cp.z

    const zl = sampleZoneLight(fizik.x, fizik.z)
    const kL = 1 - Math.exp(-4.2 * safeDt)
    for (let c = 0; c < 3; c++) {
      curSky[c] += (zl.renk[c] - curSky[c]) * kL
      curWall[c] += (zl.ortam[c] - curWall[c]) * kL
    }
    curIntensity += ((zl.siddet || 1.15) - curIntensity) * kL

    const nearBrick = (fizik.x < 19.2 && -fizik.z < 52.0)
      ? clamp(1.0 - (fizik.x - 13.0) / 6.2, 0.15, 1.0)
      : 0.0
    curBrickSide += (nearBrick - curBrickSide) * kL

    uRoomSkyArr[0] = curSky[0] * 0.92
    uRoomSkyArr[1] = curSky[1] * 0.94
    uRoomSkyArr[2] = curSky[2] * 0.98
    uRoomWallArr[0] = curWall[0] * 0.72
    uRoomWallArr[1] = curWall[1] * 0.72
    uRoomWallArr[2] = curWall[2] * 0.74
    uRoomFloorArr[0] = curWall[0] * 0.42
    uRoomFloorArr[1] = curWall[1] * 0.40
    uRoomFloorArr[2] = curWall[2] * 0.38

    const isAtrium = zl.ad === 'hol' || zl.ad === 'galeri'
    uKeyDirArr[0] = isAtrium ? 0.22 : 0.16
    uKeyDirArr[1] = isAtrium ? 0.91 : 0.95
    uKeyDirArr[2] = isAtrium ? 0.34 : 0.24

    for (let i = 0; i < taygunMats.length; i++) {
      const sm = taygunMats[i]
      sm.setParameter('uRoomIntensity', curIntensity)
      sm.setParameter('uBrickSide', curBrickSide)
    }

    const inGal = carpisma?.inGalleryVoid?.(fizik.x, fizik.z) ?? false
    const groundY = inGal ? null : carpisma?.surfaceBelow?.(fizik.x, fizik.y, fizik.z, 3.6)
    if (groundY !== null && groundY !== undefined && groundY > -0.35) {
      if (!shadowActive || Math.abs(groundY - smoothGroundY) > 0.35) {
        smoothGroundY = groundY
      } else {
        smoothGroundY += (groundY - smoothGroundY) * Math.min(1, safeDt * 24)
      }
      shadowActive = true
      const gap = Math.max(0.02, fizik.y - smoothGroundY)
      const hNorm = clamp((gap - 0.06) / 2.1, 0, 1)
      const softness = 0.075 + hNorm * 0.66
      const opacity = clamp(0.78 / (1.0 + gap * 0.82), 0.16, 0.78)
      const wingScale = clamp(Math.cos(fizik.bank * 0.75), 0.55, 1.0)
      const span = 0.56 + gap * 0.44
      const len = 0.52 + gap * 0.38

      shadow.enabled = true
      shadow.setPosition(fizik.x, smoothGroundY + 0.015, fizik.z)
      shadow.setEulerAngles(0, fizik.yaw * DEG, 0)
      shadow.setLocalScale(span, 1, len)
      uGroundShadowCol[0] = isAtrium ? 0.018 : 0.028
      uGroundShadowCol[1] = isAtrium ? 0.024 : 0.026
      uGroundShadowCol[2] = isAtrium ? 0.036 : 0.024
      groundShadowMat.setParameter('uSoftness', softness)
      groundShadowMat.setParameter('uOpacity', opacity)
      groundShadowMat.setParameter('uWingScale', wingScale)
    } else {
      shadowActive = false
      shadow.enabled = false
    }

    const walls = carpisma?.nearestWalls?.(fizik.x, fizik.y, fizik.z, 1.05) || []
    for (let i = 0; i < wallShadows.length; i++) {
      const ws = wallShadows[i]
      const hit = walls[i]
      if (!hit) {
        ws.entity.enabled = false
        continue
      }
      const d = hit.t
      const prox = clamp(1.0 - (d - 0.16) / 0.89, 0, 1)
      const opacity = prox * prox * 0.32
      if (opacity < 0.012) {
        ws.entity.enabled = false
        continue
      }
      const nx = hit.normal[0], ny = hit.normal[1], nz = hit.normal[2]

      let tx = -nz, ty = 0, tz = nx
      const tLen = Math.hypot(tx, tz)
      if (tLen > 1e-4) { tx /= tLen; tz /= tLen } else { tx = 1; tz = 0 }
      const ux = ty * nz - tz * ny
      const uy = tz * nx - tx * nz
      const uz = tx * ny - ty * nx

      const m = ws.mat4.data
      m[0] = tx; m[1] = ty; m[2] = tz; m[3] = 0
      m[4] = nx; m[5] = ny; m[6] = nz; m[7] = 0
      m[8] = ux; m[9] = uy; m[10] = uz; m[11] = 0
      m[12] = 0; m[13] = 0; m[14] = 0; m[15] = 1
      ws.quat.setFromMat4(ws.mat4)

      const fProj = Math.abs(Math.sin(fizik.yaw) * tx + Math.cos(fizik.yaw) * tz)
      const wProj = Math.abs(-Math.cos(fizik.yaw) * tx + Math.sin(fizik.yaw) * tz)
      const horizSpan = 0.36 + (0.20 * wProj + 0.18 * fProj) + d * 0.42
      const vertSpan = 0.28 + Math.abs(Math.sin(fizik.bank)) * 0.16 + d * 0.34
      ws.stretchArr[0] = 0.94
      ws.stretchArr[1] = 1.18

      ws.entity.enabled = true
      ws.entity.setPosition(
        hit.point[0] + nx * 0.016,
        hit.point[1] + ny * 0.016,
        hit.point[2] + nz * 0.016
      )
      ws.entity.setRotation(ws.quat)
      ws.entity.setLocalScale(horizSpan, 1, vertSpan)

      ws.clipArr[0] = hit.clip ? hit.clip[0] : -1
      ws.clipArr[1] = hit.clip ? hit.clip[1] : 1
      ws.clipArr[2] = hit.clip ? hit.clip[2] : -1
      ws.clipArr[3] = hit.clip ? hit.clip[3] : 1
      ws.colArr[0] = isAtrium ? 0.022 : 0.032
      ws.colArr[1] = isAtrium ? 0.026 : 0.030
      ws.colArr[2] = isAtrium ? 0.036 : 0.026
      ws.mat.setParameter('uOpacity', opacity)
      ws.mat.setParameter('uSoftness', clamp(d / 1.05, 0.14, 0.95))
    }

    const tNow = fizik.elapsed
    for (let i = 0; i < gateMeshes.length; i++) {
      const g = gateMeshes[i]
      if (g.passAge >= 0) {
        g.passAge += safeDt
        if (g.passAge >= 0.30) {
          g.passAge = -1
          g.base.enabled = false
          continue
        }
        const f = 1 - g.passAge / 0.30
        g.base.enabled = true
        g.inner.enabled = false
        g.dotsGroup.enabled = false
        const grow = 1 + g.passAge * 0.55
        g.base.setLocalScale(grow, grow, grow)
        g.torus.setLocalScale(1, Math.max(0.05, f * f), 1)
        g.ringMat.emissive.set(1, 0.82, 0.18)
        g.ringMat.diffuse.set(0.3, 0.24, 0.05)
        g.ringMat.update()
        continue
      }

      const isCurrent = i === fizik.ringIdx
      const isNext = i === fizik.ringIdx + 1
      g.base.enabled = !fizik.done && (isCurrent || isNext)
      if (!g.base.enabled) continue

      if (isCurrent) {
        const pulse = 1 + Math.sin(tNow * 4.2) * 0.018
        g.base.setLocalScale(pulse, pulse, pulse)
        g.torus.setLocalScale(1, 1, 1)
        g.inner.enabled = true
        g.dotsGroup.enabled = true
        g.dotsGroup.setLocalEulerAngles(0, 0, tNow * 55)
        if (g.isFinish) {
          g.ringMat.diffuse.set(0.04, 0.24, 0.14)
          g.ringMat.emissive.set(0.05, 0.85, 0.45)
        } else {
          g.ringMat.diffuse.set(0.25, 0.17, 0)
          g.ringMat.emissive.set(ACCENT_BRIGHT[0], ACCENT_BRIGHT[1], ACCENT_BRIGHT[2])
        }
        g.ringMat.update()
      } else {
        g.base.setLocalScale(0.95, 0.95, 0.95)
        g.torus.setLocalScale(1, 0.62, 1)
        g.inner.enabled = false
        g.dotsGroup.enabled = false
        g.ringMat.diffuse.set(0.2, 0.1, 0.01)
        g.ringMat.emissive.set(ACCENT_SOFT[0] * 0.8, ACCENT_SOFT[1] * 0.8, ACCENT_SOFT[2] * 0.8)
        g.ringMat.update()
      }
    }

    if (lastPassRing && lastPassAge < 0.34) {
      lastPassAge += safeDt
      const frac = clamp(1 - lastPassAge / 0.34, 0, 1)
      for (let i = 0; i < sparks.length; i++) {
        const sp = sparks[i]
        sp.enabled = frac > 0.02
        if (!sp.enabled) continue
        const a = (i / sparks.length) * Math.PI * 2 + lastPassAge * 1.4
        const rad = lastPassRing.r + lastPassAge * (0.55 + (i % 3) * 0.16)
        const side = Math.cos(a) * rad
        const up = Math.sin(a) * rad
        const fwd = lastPassAge * 0.45
        sp.setPosition(
          lastPassRing.p[0] - side * lastPassRing.nz + fwd * lastPassRing.nx,
          lastPassRing.p[1] + up,
          lastPassRing.p[2] + side * lastPassRing.nx + fwd * lastPassRing.nz
        )
        const s = 0.018 * frac
        sp.setLocalScale(s, s, s)
      }
    } else {
      for (let i = 0; i < sparks.length; i++) sparks[i].enabled = false
    }

    const curRing = course.halkalar[fizik.ringIdx]
    const prevS = fizik.ringIdx > 0 ? course.halkalar[fizik.ringIdx - 1].s : 0
    const nextS = curRing ? curRing.s + 2.5 : 0
    for (let i = 0; i < trailSamples.length; i++) {
      const ts = trailSamples[i]
      ts.e.enabled = !fizik.done && ts.s >= prevS - 0.5 && ts.s <= nextS
    }
    oklariGuncelle(fizik, safeDt)
  }

  function clearEffects() {
    for (let i = 0; i < gateMeshes.length; i++) {
      gateMeshes[i].passAge = -1
      gateMeshes[i].base.enabled = false
    }
    for (let i = 0; i < sparks.length; i++) sparks[i].enabled = false
    for (let i = 0; i < trailSamples.length; i++) trailSamples[i].e.enabled = false
    for (const o of oklar) o.e.enabled = false
    okGuc = 0
    okTaze = true
    lastPassRing = null
    lastPassAge = 99
  }

  function destroy() {
    const materials = new Set(root.findComponents('render').flatMap(c => c.meshInstances.map(mi => mi.material)))
    const disc = propDiscMat?.diffuseMap
    root.destroy()
    for (const m of materials) if (m && m !== app.scene.defaultMaterial) m.destroy()
    disc?.destroy()
    planeAsset.unload()
    app.assets.remove(planeAsset)
  }

  return {
    root,
    planeRoot,
    triggerRingPass,
    clearEffects,
    update,
    destroy,
    
    async isit() {
      root.enabled = true
      const kapali = root.find(e => !e.enabled), mis = root.findComponents('render').flatMap(r => r.meshInstances)
      const cull = mis.map(m => m.cull)
      for (const e of kapali) e.enabled = true
      for (const m of mis) m.cull = false
      root.setLocalScale(1e-4, 1e-4, 1e-4)
      await new Promise(r => app.once('frameend', r))
      for (const e of kapali) e.enabled = false
      root.enabled = false
      root.setLocalScale(1, 1, 1)
      mis.forEach((m, i) => { m.cull = cull[i] })
    }
  }
}
