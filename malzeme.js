

import { Bc7GpuEncoder, calcBc7VramBytes } from './bc7.js'
import { GOK_FRAG, KAPI_CAM_FRAG, bulutDokusu, gorunumTuru, pismisYama } from './gorunum.js'

const SRGB_GLSL = `
vec3 srgbToLinear(vec3 c) {
  vec3 lo = c / 12.92;
  vec3 hi = pow(max((c + 0.055) / 1.055, vec3(0.0)), vec3(2.4));
  return mix(lo, hi, step(vec3(0.04045), c));
}
vec3 linearToSrgb(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return clamp(mix(lo, hi, step(vec3(0.0031308), c)), vec3(0.0), vec3(1.0));
}
`

function buildStandardVert(hasColor, dunya = false) {
  return `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec2 aUv0;
${hasColor ? 'attribute vec4 aColor;' : ''}

uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
uniform mat3 matrix_normal;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec3 vColor;

void main(void) {
  vec4 wp = ${dunya ? '' : 'matrix_model * '}vec4(aPosition, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(${dunya ? '' : 'matrix_normal * '}aNormal);
  vUv = aUv0;
  vColor = ${hasColor ? 'aColor.rgb' : 'vec3(1.0)'};
  gl_Position = matrix_viewProjection * wp;
}
`
}

const BAKED_FRAG = `
${SRGB_GLSL}

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec3 vColor;

uniform sampler2D uBakedMap;
uniform sampler2D uDetailMap;
uniform float uHasBaked;
uniform float uBakedIsLinear;
uniform float uDetailMix;
uniform float uDetailIsLinear;
uniform vec4 uDetailRect;
uniform float uHasVertexColor;
uniform vec3 uBaseColorLin;
uniform float uShadedUnbaked;
uniform float uFloorGloss;
uniform float uMoireSoften;
uniform vec2 uBakedSize;
uniform vec3 uCamPos;

void main(void) {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorldPos);

  vec3 vcLin = vec3(1.0);
  if (uHasVertexColor > 0.5) {
    vec3 vc = vColor;
    if (max(vc.r, max(vc.g, vc.b)) > 2.0) vc *= (1.0 / 65535.0);
    vcLin = clamp(vc, vec3(0.0), vec3(1.0));
  }

  vec3 colLin = uBaseColorLin * vcLin;

  if (uHasBaked > 0.5) {
    vec3 bRaw;
    if (uMoireSoften > 0.01) {
      vec2 uvPx = vUv * uBakedSize;
      float rho = max(length(dFdx(uvPx)), length(dFdy(uvPx)));
      float bias = uMoireSoften * smoothstep(0.9, 2.4, rho);
      bRaw = texture2D(uBakedMap, vUv, bias).rgb;
    } else {
      bRaw = texture2D(uBakedMap, vUv).rgb;
    }
    vec3 bLin = uBakedIsLinear > 0.5 ? bRaw : srgbToLinear(bRaw);

    if (uDetailMix > 0.001) {
      vec2 span = max(uDetailRect.zw - uDetailRect.xy, vec2(1e-5));
      vec2 dUv = (vUv - uDetailRect.xy) / span;
      if (dUv.x >= 0.0 && dUv.x <= 1.0 && dUv.y >= 0.0 && dUv.y <= 1.0) {
        vec3 dRaw = texture2D(uDetailMap, dUv).rgb;
        vec3 dLin = uDetailIsLinear > 0.5 ? dRaw : srgbToLinear(dRaw);
        bLin = mix(bLin, dLin, uDetailMix);
      }
    }
    colLin = bLin * vcLin;
  } else if (uShadedUnbaked > 0.5) {

    float up = 0.5 + 0.5 * N.y;
    float key = max(0.0, dot(N, normalize(vec3(0.45, 0.78, 0.42))));
    float fill = max(0.0, dot(N, normalize(vec3(-0.55, 0.35, -0.75))));
    float shade = 0.68 + 0.24 * up + 0.26 * key + 0.10 * fill;
    colLin *= shade;
  }

  if (uFloorGloss > 0.001 && N.y > 0.75) {
    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float fres = pow(1.0 - ndotv, 4.0);
    vec3 R = reflect(-V, N);
    float skyBias = smoothstep(0.0, 0.55, R.y);
    vec3 envLin = mix(vec3(0.28, 0.30, 0.32), vec3(0.56, 0.62, 0.68), skyBias);
    float w = clamp(fres * uFloorGloss, 0.0, 0.13);
    colLin = mix(colLin, max(colLin, envLin), w);
  }

  gl_FragColor = vec4(linearToSrgb(colLin), 1.0);
}
`


const SADE_FRAG = BAKED_FRAG
  .replace('uniform float uHasBaked;', 'const float uHasBaked = 1.0;')
  .replace('uniform float uHasVertexColor;', 'const float uHasVertexColor = 0.0;')
  .replace('uniform float uFloorGloss;', 'const float uFloorGloss = 0.0;')
  .replace('uniform float uMoireSoften;', 'const float uMoireSoften = 0.0;')


const PERFORATED_FRAG = `
${SRGB_GLSL}

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec3 vColor;

uniform sampler2D uBakedMap;
uniform float uBakedIsLinear;
uniform vec2 uTexSize;
uniform float uHolePeriod;
uniform float uCutoff;
uniform float uAvgAlpha;
uniform vec3 uAvgColorLin;
uniform vec3 uTintLin;
uniform float uAlphaScale;
uniform float uUseA2C;

void main(void) {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;

  vec2 uvPx = vUv * uTexSize;
  float rho = max(length(dFdx(uvPx)), length(dFdy(uvPx)));
  float pixelsPerHole = uHolePeriod / max(rho, 1e-4);

  vec4 nearS = texture2D(uBakedMap, vUv);

  float fw = clamp(fwidth(nearS.a), 0.03, 0.35);
  float aNear = clamp((nearS.a - uCutoff) / fw + 0.5, 0.0, 1.0);


  float farMix = 1.0 - smoothstep(2.2, 5.0, pixelsPerHole);
  float alpha = mix(aNear * mix(1.0, uAlphaScale, 0.12), uAvgAlpha * uAlphaScale, farMix);

  if (uUseA2C < 0.5 && alpha < 0.012) discard;

  vec3 cNear = uBakedIsLinear > 0.5 ? nearS.rgb : srgbToLinear(nearS.rgb);
  float dirShade = 0.86 + 0.16 * (0.5 + 0.5 * N.y);
  vec3 colLin = mix(cNear, uAvgColorLin, farMix) * uTintLin * dirShade;

  gl_FragColor = vec4(linearToSrgb(colLin), clamp(alpha, 0.0, 1.0));
}
`

const TEXTURED_BLEND_FRAG = `
${SRGB_GLSL}

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec3 vColor;

uniform sampler2D uBakedMap;
uniform float uBakedIsLinear;
uniform vec3 uTintLin;
uniform float uOpacity;

void main(void) {
  vec4 s = texture2D(uBakedMap, vUv);
  float alpha = s.a * uOpacity;
  if (alpha < 0.004) discard;
  vec3 colLin = (uBakedIsLinear > 0.5 ? s.rgb : srgbToLinear(s.rgb)) * uTintLin;
  gl_FragColor = vec4(linearToSrgb(colLin), clamp(alpha, 0.0, 1.0));
}
`

const WIRE_FRAG = `
${SRGB_GLSL}

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec3 vColor;

uniform vec3 uBaseColorLin;
uniform float uHasVertexColor;
uniform vec3 uCamPos;
uniform float uMinAlphaFar;
uniform float uFadeStart;
uniform float uFadeEnd;

void main(void) {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;

  vec3 vcLin = vec3(1.0);
  if (uHasVertexColor > 0.5) {
    vec3 vc = vColor;
    if (max(vc.r, max(vc.g, vc.b)) > 2.0) vc *= (1.0 / 65535.0);
    vcLin = clamp(vc, vec3(0.0), vec3(1.0));
  }

  float shade = 0.82 + 0.16 * (0.5 + 0.5 * N.y);
  vec3 colLin = uBaseColorLin * vcLin * shade;

  float dist = length(uCamPos - vWorldPos);
  float t = smoothstep(uFadeStart, uFadeEnd, dist);
  float alpha = mix(1.0, uMinAlphaFar, t);

  gl_FragColor = vec4(linearToSrgb(colLin), alpha);
}
`


const PERFORATED_SMOOTH_FRAG = `
${SRGB_GLSL}

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec3 vColor;

uniform sampler2D uBakedMap;
uniform float uBakedIsLinear;
uniform vec2 uTexSize;
uniform float uHolePeriod;
uniform float uAvgAlpha;
uniform float uAlfaNorm;
uniform vec3 uAvgColorLin;
uniform vec3 uTintLin;
uniform float uMetalAlpha;
uniform vec3 uCamPos;

void main(void) {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;
  vec2 px = vUv * uTexSize;
  float rho = max(length(dFdx(px)), length(dFdy(px)));
  float delikPx = uHolePeriod / max(rho, 1e-4);
  float yakin = smoothstep(2.8, 8.0, delikPx);
  vec4 s = texture2D(uBakedMap, vUv, 0.6 * (1.0 - yakin));

  float w = clamp(rho * 0.62, 0.12, 1.0);
  float a = clamp((s.a * uAlfaNorm - 0.5) / w + 0.5, 0.0, 1.0);

  a = mix(uAvgAlpha, a, yakin);

  float nv = clamp(abs(dot(N, normalize(uCamPos - vWorldPos))), 0.05, 1.0);
  a = 1.0 - (1.0 - a) * clamp(1.0 - 0.16 * sqrt(1.0 - nv * nv) / nv, 0.12, 1.0);
  a *= uMetalAlpha;
  if (a < 0.012) discard;
  vec3 c = uBakedIsLinear > 0.5 ? s.rgb : srgbToLinear(s.rgb);
  c = mix(uAvgColorLin, c, smoothstep(6.0, 14.0, delikPx));
  gl_FragColor = vec4(linearToSrgb(c * uTintLin * (0.92 + 0.08 * N.y)), a);
}
`



const LEVHA_FRAG = `
${SRGB_GLSL}

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec3 vColor;

uniform vec3 uAvgColorLin;
uniform vec3 uTintLin;
uniform vec3 uCamPos;
uniform vec4 uKafes;
uniform vec2 uAdim;
uniform vec3 uTip;
uniform vec4 uDalgaK[7];
uniform vec2 uDelik;
uniform float uAlin;

const float KALIN = 0.0020;

float enYakin(vec2 p, vec2 kay, out vec2 yon) {
  vec2 q = p + 0.5 * kay;
  float j = floor(q.y / uAdim.y), en = 1e3;
  vec2 c = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    float s = j + float(i), o = 0.5 * mod(s, 2.0);
    vec2 a = vec2((floor(q.x / uAdim.x - o + 0.5) + o) * uAdim.x, s * uAdim.y);
    float d = dot(q - a, q - a);
    if (d < en) { en = d; c = a; }
  }

  vec2 a = p - c, b = p + kay - c;
  float la = length(a), lb = length(b);
  yon = la > lb ? a / max(la, 1e-5) : b / max(lb, 1e-5);
  return max(la, lb) - uDelik.x;
}

void main(void) {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorldPos);
  float nv = clamp(dot(N, V), 0.04, 1.0);

  vec2 m = uTip.y > 0.5 ? vec2(abs(N.x) > 0.5 ? vWorldPos.z : vWorldPos.x, vWorldPos.y) : vUv * uKafes.xy;
  if (uTip.x > 0.5) m = m.yx;
  vec2 p = m - uKafes.zw;
  vec2 dx = dFdx(m), dy = dFdy(m);

  vec3 Px = dFdx(vWorldPos), Py = dFdy(vWorldPos);
  vec3 D = -(V - N * dot(N, V)) * (KALIN / nv);
  float a11 = dot(Px, Px), a12 = dot(Px, Py), a22 = dot(Py, Py), b1 = dot(Px, D), b2 = dot(Py, D);
  float det = max(a11 * a22 - a12 * a12, 1e-16);
  vec2 kay = dx * ((b1 * a22 - b2 * a12) / det) + dy * ((b2 * a11 - b1 * a12) / det);
  float s = min(length(kay) / (2.0 * uDelik.x), 1.0);
  float mercek = clamp(1.0 - 1.2732 * s + 0.2732 * s * s * s, 0.0, 1.0);

  float mj = max(length(dx), length(dy));
  float uzak = smoothstep(0.0026, 0.0044, mj);
  float T = 0.0;

  float kenar = 1.0;
  if (uTip.z > 0.0) {
    float w = max(fwidth(vUv.x), 1e-5);
    kenar = clamp((min(vUv.x, 1.0 - vUv.x) - uTip.z) / w + 0.5, 0.0, 1.0);
  }
  if (uzak < 0.999) {
    vec2 yon;
    float d = enYakin(p, kay, yon);
    float w = max(length(vec2(dot(yon, dx), dot(yon, dy))), 1e-5);
    T = clamp(0.5 - d / w, 0.0, 1.0);
  }
  if (uzak > 0.001) {
    float t = uDelik.y;
    vec2 q = p + 0.5 * kay;
    for (int i = 0; i < 7; i++) {
      vec2 k = uDalgaK[i].xy;
      vec2 f = vec2(dot(k, dx), dot(k, dy));
      float ff = dot(f, f);
      t += uDalgaK[i].z * cos(6.2831853 * dot(k, q)) * exp(-7.2 * ff) * (1.0 - smoothstep(0.10, 0.23, ff));
    }
    T = mix(T, clamp(t * mercek, 0.0, 1.0), uzak);
  }
  T *= kenar;


  float a = 1.0 - T;
  a = pow(a, 0.85);
  float koyu = uAlin * (1.0 - a) * 0.55 * (1.0 - smoothstep(-0.16, -0.05, vWorldPos.y));

  float f = pow(1.0 - nv, 5.0);
  vec3 c = uAvgColorLin * uTintLin * (1.0 + 0.10 * f);
  float son = a + koyu;
  if (son < 0.012) discard;
  gl_FragColor = vec4((linearToSrgb(c) * a + vec3(0.24, 0.23, 0.23) * koyu) / son, son);
}
`

const SURFACE_ID_FRAG = `
uniform vec3 uIdColor;
void main(void) {
  gl_FragColor = vec4(uIdColor, 1.0);
}
`

const GLASS_FRAG = `
${SRGB_GLSL}

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;

uniform sampler2D uBakedMap;
uniform float uHasBaked;
uniform float uBakedIsLinear;
uniform vec3 uTintLin;
uniform float uBaseAlpha;
uniform float uReflStrength;
uniform vec3 uCamPos;

void main(void) {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorldPos);
  float ndotv = clamp(dot(N, V), 0.0, 1.0);

  float fres = 0.04 + 0.96 * pow(1.0 - ndotv, 5.0);
  vec3 R = reflect(-V, N);
  float up = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 envLin = mix(vec3(0.24, 0.24, 0.24), vec3(0.68, 0.68, 0.68), smoothstep(0.32, 0.90, up));

  vec3 tint = uTintLin;
  if (uHasBaked > 0.5) {
    vec3 b = texture2D(uBakedMap, vUv).rgb;
    tint = uBakedIsLinear > 0.5 ? b : srgbToLinear(b);
  }

  float reflW = clamp(fres * uReflStrength, 0.005, 0.14);
  vec3 colLin = mix(tint, envLin, smoothstep(0.05, 0.40, fres) * 0.55);
  float alpha = clamp(uBaseAlpha + reflW * 0.35, 0.02, 0.20);

  gl_FragColor = vec4(linearToSrgb(colLin), alpha);
}
`

function srgbToLinVal(c) {
  const v = Math.max(0, Math.min(1, Number.isFinite(c) ? c : 0))
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
}

function makeFallbackWhite(device) {
  const tex = new pc.Texture(device, {
    name: 'yedek_beyaz',
    width: 2,
    height: 2,
    format: pc.PIXELFORMAT_RGBA8,
    mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
    magFilter: pc.FILTER_LINEAR,
    flipY: false
  })
  const px = tex.lock()
  px.fill(255)
  tex.unlock()
  return tex
}

export function tuneTextureQuality(tex, device) {
  if (!tex) return
  const maxA = device.maxAnisotropy || 8
  tex.mipmaps = true
  tex.minFilter = pc.FILTER_LINEAR_MIPMAP_LINEAR
  tex.magFilter = pc.FILTER_LINEAR
  tex.anisotropy = Math.min(maxA, Math.max(8, Math.min(16, maxA)))
}

export function estimateTextureVramBytes(tex) {
  if (!tex) return 0
  const w = tex.width || 0
  const h = tex.height || 0
  if (w <= 0 || h <= 0) return 0
  if (tex.format === pc.PIXELFORMAT_BC7 || tex.format === pc.PIXELFORMAT_BC7_SRGBA ||
      [pc.PIXELFORMAT_ASTC_4x4, pc.PIXELFORMAT_ASTC_4x4_SRGB, pc.PIXELFORMAT_ETC2_RGBA, pc.PIXELFORMAT_ETC2_SRGBA].includes(tex.format)) {
    return calcBc7VramBytes(w, h, tex.mipmaps !== false)
  }
  const mipMul = tex.mipmaps ? 1.334 : 1.0
  return Math.round(w * h * 4 * mipMul)
}

function canDrawSource(src) {
  if (!src) return false
  return (
    src instanceof HTMLImageElement ||
    src instanceof HTMLCanvasElement ||
    (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap)
  )
}

function downscaleTextureIfNeeded(device, srcTex, maxDim) {
  if (!srcTex || !maxDim || maxDim <= 0) return srcTex
  const w = srcTex.width || 0
  const h = srcTex.height || 0
  const mx = Math.max(w, h)
  if (mx <= maxDim) return srcTex
  const src = srcTex._levels?.[0]
  if (!canDrawSource(src)) return srcTex

  const scale = maxDim / mx
  const nw = Math.max(2, Math.round(w * scale))
  const nh = Math.max(2, Math.round(h * scale))
  try {
    const cv = document.createElement('canvas')
    cv.width = nw
    cv.height = nh
    const ctx = cv.getContext('2d')
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(src, 0, 0, nw, nh)

    const isSrgb = !!(srcTex.srgb || srcTex.format === pc.PIXELFORMAT_SRGBA8 || srcTex.format === pc.PIXELFORMAT_SRGB8)
    const out = new pc.Texture(device, {
      name: (srcTex.name || 'doku') + `_s${maxDim}`,
      width: nw,
      height: nh,
      format: isSrgb ? pc.PIXELFORMAT_SRGBA8 : pc.PIXELFORMAT_RGBA8,
      mipmaps: true,
      minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
      magFilter: pc.FILTER_LINEAR,
      addressU: srcTex.addressU ?? pc.ADDRESS_CLAMP_TO_EDGE,
      addressV: srcTex.addressV ?? pc.ADDRESS_CLAMP_TO_EDGE,
      flipY: srcTex.flipY ?? false
    })
    out.setSource(cv)
    tuneTextureQuality(out, device)
    return out
  } catch {
    return srcTex
  }
}


function preprocessPerforatedTexture(device, srcTex, maxDim = 4096, { widenHoles = false, targetSolidRatio = 0.48, bc7 = null } = {}) {
  const fallback = {
    tex: srcTex,
    avgAlpha: 0.50,
    avgColorSrgb: [0.85, 0.85, 0.85],
    isPureWhite: true,
    holePeriod: 24.0,
    width: srcTex?.width || 512,
    height: srcTex?.height || 512
  }
  if (!srcTex) return fallback
  try {
    const src = srcTex._levels?.[0]
    if (!canDrawSource(src)) return fallback
    const rawW = src.width || srcTex.width || 0
    const rawH = src.height || srcTex.height || 0
    if (rawW < 2 || rawH < 2) return fallback

    const scale = Math.max(rawW, rawH) > maxDim ? (maxDim / Math.max(rawW, rawH)) : 1.0
    const w = Math.max(4, Math.round((rawW * scale) / 4) * 4)
    const h = Math.max(4, Math.round((rawH * scale) / 4) * 4)

    const cv = document.createElement('canvas')
    cv.width = w
    cv.height = h
    const ctx = cv.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(src, 0, 0, w, h)
    const img = ctx.getImageData(0, 0, w, h)
    const d = img.data

    let sumA = 0
    let sumR = 0, sumG = 0, sumB = 0, solidCount = 0, sumSolidA = 0
    const totalPx = w * h
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3]
      sumA += a
      if (a >= 160) {
        sumR += d[i]
        sumG += d[i + 1]
        sumB += d[i + 2]
        sumSolidA += a
        solidCount++
      }
    }
    let avgAlpha = sumA / (totalPx * 255)

    let metalAlpha = solidCount > 0 ? sumSolidA / (solidCount * 255) : 1
    const meanR = solidCount > 0 ? Math.round(sumR / solidCount) : 210
    const meanG = solidCount > 0 ? Math.round(sumG / solidCount) : 210
    const meanB = solidCount > 0 ? Math.round(sumB / solidCount) : 208
    const avgColorSrgb = [meanR / 255, meanG / 255, meanB / 255]
    const isPureWhite = meanR >= 240 && meanG >= 240 && meanB >= 240

    let maxRowTrans = 0
    const rowStep = Math.max(1, Math.floor(h / 64))
    for (let y = 0; y < h; y += rowStep) {
      let trans = 0
      let prev = d[(y * w) * 4 + 3] >= 128 ? 1 : 0
      const base = y * w * 4
      for (let x = 1; x < w; x++) {
        const cur = d[base + x * 4 + 3] >= 128 ? 1 : 0
        if (cur !== prev) { trans++; prev = cur }
      }
      if (trans > maxRowTrans) maxRowTrans = trans
    }
    let maxColTrans = 0
    const colStep = Math.max(1, Math.floor(w / 64))
    for (let x = 0; x < w; x += colStep) {
      let trans = 0
      let prev = d[x * 4 + 3] >= 128 ? 1 : 0
      for (let y = 1; y < h; y++) {
        const cur = d[(y * w + x) * 4 + 3] >= 128 ? 1 : 0
        if (cur !== prev) { trans++; prev = cur }
      }
      if (trans > maxColTrans) maxColTrans = trans
    }
    const perX = maxRowTrans >= 4 ? (w / (maxRowTrans * 0.5)) : w
    const perY = maxColTrans >= 4 ? (h / (maxColTrans * 0.5)) : h
    const holePeriod = Math.max(3.5, Math.min(perX, perY))


    if (widenHoles && avgAlpha > targetSolidRatio + 0.08 && solidCount < totalPx * 0.99) {
      const INF = 1e6
      const dist = new Float32Array(totalPx)
      for (let p = 0; p < totalPx; p++) {
        dist[p] = d[p * 4 + 3] < 128 ? 0 : INF
      }

      for (let y = 0; y < h; y++) {
        const row = y * w
        const prevRow = (y - 1) * w
        for (let x = 0; x < w; x++) {
          let v = dist[row + x]
          if (v === 0) continue
          if (x > 0) { const c = dist[row + x - 1] + 1.0; if (c < v) v = c }
          if (y > 0) {
            const c = dist[prevRow + x] + 1.0; if (c < v) v = c
            if (x > 0) { const c2 = dist[prevRow + x - 1] + 1.414; if (c2 < v) v = c2 }
            if (x + 1 < w) { const c3 = dist[prevRow + x + 1] + 1.414; if (c3 < v) v = c3 }
          }
          dist[row + x] = v
        }
      }

      let maxD = 0
      for (let y = h - 1; y >= 0; y--) {
        const row = y * w
        const nextRow = (y + 1) * w
        for (let x = w - 1; x >= 0; x--) {
          let v = dist[row + x]
          if (v > 0) {
            if (x + 1 < w) { const c = dist[row + x + 1] + 1.0; if (c < v) v = c }
            if (y + 1 < h) {
              const c = dist[nextRow + x] + 1.0; if (c < v) v = c
              if (x > 0) { const c2 = dist[nextRow + x - 1] + 1.414; if (c2 < v) v = c2 }
              if (x + 1 < w) { const c3 = dist[nextRow + x + 1] + 1.414; if (c3 < v) v = c3 }
            }
            dist[row + x] = v
          }
          if (v < INF * 0.5 && v > maxD) maxD = v
        }
      }

      const bins = 256
      const hist = new Uint32Array(bins)
      const invMax = maxD > 1e-3 ? ((bins - 1) / maxD) : 1.0
      for (let p = 0; p < totalPx; p++) {
        const b = Math.min(bins - 1, Math.floor(dist[p] * invMax))
        hist[b]++
      }
      const targetHoles = Math.round(totalPx * (1.0 - targetSolidRatio))
      let acc = 0
      let threshBin = 1
      for (let b = 0; b < bins; b++) {
        acc += hist[b]
        if (acc >= targetHoles) { threshBin = b; break }
      }

      const maxGrow = Math.max(1.0, Math.min(maxD * 0.62, holePeriod * 0.22))
      const T = Math.min(maxGrow, (threshBin + 0.5) / invMax)
      const feather = Math.max(1.2, Math.min(3.0, holePeriod * 0.045))

      let newSumA = 0
      for (let p = 0; p < totalPx; p++) {
        const dv = dist[p]
        let aF = (dv - T) / feather + 0.5
        if (aF < 0) aF = 0
        else if (aF > 1) aF = 1
        const aByte = Math.round(aF * 255)
        d[p * 4 + 3] = aByte
        newSumA += aByte
      }
      avgAlpha = newSumA / (totalPx * 255)
      metalAlpha = 1
    }

    avgAlpha = Math.max(0.18, Math.min(0.88, avgAlpha))

    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) {
        d[i] = meanR
        d[i + 1] = meanG
        d[i + 2] = meanB
      }
    }
    ctx.putImageData(img, 0, 0)

    let outTex = null
    if (bc7?.supported) {
      outTex = bc7.encodeSourceToTexture(cv, {
        name: (srcTex.name || 'delikli') + '_bc7',
        maxDim,
        isSrgb: true,
        opaque: false,
        flipY: false,
        addressU: srcTex.addressU ?? pc.ADDRESS_REPEAT,
        addressV: srcTex.addressV ?? pc.ADDRESS_REPEAT
      })
    }
    if (!outTex) {
      outTex = new pc.Texture(device, {
        name: (srcTex.name || 'delikli') + '_temiz',
        width: w,
        height: h,
        format: pc.PIXELFORMAT_SRGBA8,
        mipmaps: true,
        minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
        magFilter: pc.FILTER_LINEAR,
        addressU: srcTex.addressU ?? pc.ADDRESS_REPEAT,
        addressV: srcTex.addressV ?? pc.ADDRESS_REPEAT,
        flipY: false
      })
      outTex.setSource(cv)
      tuneTextureQuality(outTex, device)
    }
    return { tex: outTex, metalAlpha, avgAlpha, avgColorSrgb, isPureWhite, holePeriod, width: outTex.width, height: outTex.height }
  } catch {
    return fallback
  }
}


export const LEVHA_RENK = Object.fromEntries(Object.entries({
  levha_n1: [184, 179, 180], levha_n4: [173, 168, 169], levha_n5: [180, 175, 175], levha_n7: [180, 171, 166],
  levha_n6: [122, 122, 125], levha_n2: [140, 135, 134], levha_n0: [158, 155, 157], levha_n3: [198, 187, 179],
  levha_d0: [158, 155, 157], levha_d3: [198, 187, 179], levha_d4: [173, 168, 169], levha_d5: [180, 175, 175], levha_d7: [180, 171, 166]
}).map(([k, v]) => [k, v.map(x => x / 255)]))

const PASLANMAZ_ESIK = [[/_(kutu|yan)$/i, 0.09], [/_harf$/i, 0.16], [/_(donus|ust|sol|sag|kutu_dis)$/i, 9], [/./, 0.3], [/^$/, 0.3]]


function kafesDalgalari(sx, sy, r) {
  const J1 = x => { let t = x / 2, s = t; for (let m = 1; m < 14; m++) { t *= -(x * x / 4) / (m * (m + 1)); s += t } return s }
  const L = []
  for (let a = 0; a < 5; a++) {
    for (let b = -5; b <= 5; b++) {
      if (a === 0 && b <= 0) continue
      const kx = a / sx, ky = (b - a / 2) / sy, k = Math.hypot(kx, ky)
      L.push([kx, ky, 2 * r * J1(2 * Math.PI * r * k) / k / (sx * sy), 0])
    }
  }
  L.sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1]))
  return new Float32Array(L.slice(0, 7).flat())
}

export class MalzemeYoneticisi {
  constructor(device, { floorGloss = 0.0, perforatedMode = 'blend', phone = false, useBc7 = true, gorunum = false } = {}) {
    this.device = device
    this.floorGloss = floorGloss
    this.perforatedMode = perforatedMode
    this.phone = phone
    this.gorunum = gorunum
    this.gorunumMalzemeleri = []
    this.bc7 = useBc7 ? new Bc7GpuEncoder(device, phone) : null
    this.vramSoftCap = phone ? (280 * 1024 * 1024) : (1150 * 1024 * 1024)
    this.maxTexDim = phone ? (this.bc7?.supported ? 1024 : 640) : 4096

    this.fallbackWhite = makeFallbackWhite(device)
    this.materials = []
    this.partRecords = new Map()
    this.materialRecords = new Map()
    this.perforatedCache = new WeakMap()
    this.budgetTexCache = new WeakMap()
    this.baseTextures = new Set()
    this._cachedVramBytes = 0

    this.surfaceEntries = []
    this.surfaceIdByKey = new Map()
    this.surfaceMetaById = new Map()
    this._idMatCache = new Map()
    this._surfaceIdActive = false

    this._camArr = new Float32Array(3)
    this._uCamPos = device.scope.resolve('uCamPos')
    this.sync({ x: 0, y: 1.65, z: 0 })
  }

  get baseVramBytes() {
    let total = 0
    for (const tex of this.baseTextures) total += estimateTextureVramBytes(tex)
    return total
  }

  _prepareBaseTexture(srcTex, { opaque = true, forceSrgb = true } = {}) {
    if (!srcTex) return null
    if (this.budgetTexCache.has(srcTex)) return this.budgetTexCache.get(srcTex)

    let targetMax = this.maxTexDim
    if (!this.bc7?.supported) {
      if (!this.phone && this._cachedVramBytes > this.vramSoftCap * 0.85) targetMax = 2048
      else if (this.phone && this._cachedVramBytes > this.vramSoftCap * 0.80) targetMax = 512
    } else if (this.phone && this._cachedVramBytes > this.vramSoftCap * 0.85) {
      targetMax = 768
    }

    let out = null
    const src = srcTex._levels?.[0]
    const sw = src?.width || srcTex.width || 0
    const sh = src?.height || srcTex.height || 0
    if (this.bc7?.supported && canDrawSource(src) && Math.max(sw, sh) >= 16) {
      const isSrgb = forceSrgb || this._isTextureLinearOnSample(srcTex)
      out = this.bc7.encodeSourceToTexture(src, {
        name: (srcTex.name || 'doku') + '_bc7',
        maxDim: targetMax,
        isSrgb,
        opaque,
        flipY: srcTex.flipY ?? false,
        addressU: srcTex.addressU ?? pc.ADDRESS_CLAMP_TO_EDGE,
        addressV: srcTex.addressV ?? pc.ADDRESS_CLAMP_TO_EDGE
      })
    }
    if (!out) {
      out = downscaleTextureIfNeeded(this.device, srcTex, targetMax)
      tuneTextureQuality(out, this.device)
    }

    this.budgetTexCache.set(srcTex, out)
    if (!this.baseTextures.has(out)) {
      this.baseTextures.add(out)
      this._cachedVramBytes += estimateTextureVramBytes(out)
    }
    if (out !== srcTex) {
      try { srcTex.destroy() } catch {  }
    }
    return out
  }

  
  isTexturedBlend(origMat, partInfo = {}) {
    if (!origMat || origMat.blendType !== pc.BLEND_NORMAL) return false
    const hasTex = !!(origMat.diffuseMap || origMat.emissiveMap)
    if (!hasTex) return false
    const ad = (partInfo.ad || '').toLowerCase()
    const mad = (origMat.name || '').toLowerCase()
    if (partInfo.tur === 'cam' && !ad.includes('golge') && !mad.includes('golge')) return false
    return true
  }

  isTransparentGlass(origMat, partInfo = {}) {
    if (this.isTexturedBlend(origMat, partInfo)) return false
    if (origMat && origMat.blendType === pc.BLEND_NORMAL) return true
    if (partInfo.tur === 'cam' && (!origMat || (!origMat.diffuseMap && !origMat.emissiveMap && (origMat.opacity ?? 1) < 0.95))) {
      return true
    }
    return false
  }

  isPerforatedMask(origMat) {
    return !!(origMat && origMat.alphaTest > 0.01)
  }

  isThinWire(origMat, partInfo = {}) {
    const pad = (partInfo.ad || '').toLowerCase()
    const mad = (origMat?.name || '').toLowerCase()
    if (origMat?.diffuseMap || origMat?.emissiveMap) return false
    if (pad.includes('tel sepet') || pad.includes('atriyum_teller')) {
      return mad === 'tel' || mad === 'çinko' || mad === 'cinko' || mad === 'toz boya' || mad.includes('tel')
    }
    return false
  }

  isHighFreqPerforatedBaked(partInfo = {}, origMat = null) {
    const pad = (partInfo.ad || '').toLowerCase()
    const mad = (origMat?.name || '').toLowerCase()
    return pad.includes('delikli') || pad.includes('guney_cephe') || mad.includes('delikli')
  }

  _extractLinearBaseColor(origMat, hasVertexColor) {
    let colSrgb = [1.0, 1.0, 1.0]
    if (!origMat) return colSrgb
    const isUnlit = !origMat.useLighting
    let src = (isUnlit && origMat.emissive) ? origMat.emissive : origMat.diffuse
    if (src) colSrgb = [src.r, src.g, src.b]
    if (!hasVertexColor && colSrgb[0] + colSrgb[1] + colSrgb[2] < 0.004 && origMat.diffuse) {
      colSrgb = [origMat.diffuse.r, origMat.diffuse.g, origMat.diffuse.b]
    }
    return colSrgb.map(srgbToLinVal)
  }

  _isTextureLinearOnSample(tex) {
    if (!tex) return false
    return !!(
      tex.srgb ||
      tex.format === pc.PIXELFORMAT_SRGBA8 ||
      tex.format === pc.PIXELFORMAT_SRGB8 ||
      tex.format === pc.PIXELFORMAT_BC7_SRGBA
    )
  }

  _registerSurface(meshInstance, mat, partInfo, origMat) {
    if (!meshInstance) return
    const ad = String(partInfo?.ad || meshInstance.node?.name || 'bilinmeyen')
    const tur = String(partInfo?.tur || 'duvar')
    const malAd = String(origMat?.name || '')
    const key = `${ad}|${malAd}`
    let id = this.surfaceIdByKey.get(key)
    if (!id) {
      id = this.surfaceIdByKey.size + 1
      this.surfaceIdByKey.set(key, id)
      this.surfaceMetaById.set(id, { id, ad, tur, malAd })
    }
    this.surfaceEntries.push({ meshInstance, origMat: mat, id, ad, tur, malAd })
  }

  setSurfaceIdMode(enabled) {
    const want = !!enabled
    if (want === this._surfaceIdActive) return Array.from(this.surfaceMetaById.values())
    this._surfaceIdActive = want
    if (want) {
      for (const e of this.surfaceEntries) {
        let idMat = this._idMatCache.get(e.id)
        if (!idMat) {
          idMat = new pc.ShaderMaterial({
            uniqueName: 'yuzey_id_harita',
            attributes: {
              aPosition: pc.SEMANTIC_POSITION,
              aNormal: pc.SEMANTIC_NORMAL,
              aUv0: pc.SEMANTIC_TEXCOORD0
            },
            vertexGLSL: buildStandardVert(false),
            fragmentGLSL: SURFACE_ID_FRAG
          })
          idMat.cull = pc.CULLFACE_NONE
          idMat.depthTest = true
          idMat.depthWrite = true
          idMat.blendType = pc.BLEND_NONE
          const r = (e.id & 0xFF) / 255.0
          const g = ((e.id >> 8) & 0xFF) / 255.0
          const b = ((e.id >> 16) & 0xFF) / 255.0
          idMat.setParameter('uIdColor', new Float32Array([r, g, b]))
          idMat.update()
          this._idMatCache.set(e.id, idMat)
        }
        e.meshInstance.material = idMat
      }
    } else {
      for (const e of this.surfaceEntries) {
        e.meshInstance.material = e.origMat
      }
    }
    return Array.from(this.surfaceMetaById.values())
  }

  createMaterial(origMat, partInfo = {}, meshInstance = null, bbox = null) {
    let mat
    if (this.isTexturedBlend(origMat, partInfo)) {
      mat = this.createTexturedBlendMaterial(origMat, partInfo)
    } else if (this.isTransparentGlass(origMat, partInfo)) {
      mat = this.gorunum && gorunumTuru(partInfo, origMat) === 'kapi_cam' ? this.createKapiCamMaterial(partInfo, meshInstance) : this.createGlassMaterial(origMat, partInfo)
    } else if (this.isPerforatedMask(origMat)) {
      mat = this.createPerforatedMaterial(origMat, partInfo)
    } else if (this.isThinWire(origMat, partInfo)) {
      mat = this.createWireMaterial(origMat, partInfo, meshInstance)
    } else {
      mat = this.createBakedMaterial(origMat, partInfo, meshInstance, bbox)
    }
    this._registerSurface(meshInstance, mat, partInfo, origMat)
    return mat
  }

  createTexturedBlendMaterial(origMat, partInfo = {}) {
    const rawTex = origMat?.emissiveMap || origMat?.diffuseMap || null
    const tex = this._prepareBaseTexture(rawTex, { opaque: false, forceSrgb: true })
    const isLinear = this._isTextureLinearOnSample(tex) ? 1.0 : 0.0
    const opacity = Number.isFinite(origMat?.opacity) ? origMat.opacity : 1.0

    const mat = new pc.ShaderMaterial({
      uniqueName: 'dokulu_saydam',
      attributes: {
        aPosition: pc.SEMANTIC_POSITION,
        aNormal: pc.SEMANTIC_NORMAL,
        aUv0: pc.SEMANTIC_TEXCOORD0
      },
      vertexGLSL: buildStandardVert(false),
      fragmentGLSL: TEXTURED_BLEND_FRAG
    })

    mat.blendType = pc.BLEND_NORMAL
    mat.depthTest = true
    mat.depthWrite = false
    mat.cull = pc.CULLFACE_NONE

    const ad = (partInfo.ad || '').toLowerCase()
    const mad = (origMat?.name || '').toLowerCase()
    if (ad.includes('golge') || mad.includes('golge')) {
      mat.depthBias = -1.5
      mat.slopeDepthBias = -1.0
    }

    mat.setParameter('uBakedMap', tex || this.fallbackWhite)
    mat.setParameter('uBakedIsLinear', isLinear)
    mat.setParameter('uTintLin', new Float32Array([1.0, 1.0, 1.0]))
    mat.setParameter('uOpacity', opacity)
    mat.update()

    this.materials.push(mat)
    return mat
  }

  createBakedMaterial(origMat, partInfo = {}, meshInstance = null, bbox = null) {
    const rawTex = origMat?.diffuseMap || origMat?.emissiveMap || null
    const bakedTex = this._prepareBaseTexture(rawTex)
    const vbElements = meshInstance?.mesh?.vertexBuffer?.getFormat?.()?.elements || []
    const hasVertexColor = vbElements.some(e => e.name === pc.SEMANTIC_COLOR)

    let bakedIsLinear = 0.0
    let texW = 512
    let texH = 512
    if (bakedTex) {
      bakedIsLinear = this._isTextureLinearOnSample(bakedTex) ? 1.0 : 0.0
      texW = bakedTex.width || 512
      texH = bakedTex.height || 512
    }

    const baseColorLin = bakedTex ? [1.0, 1.0, 1.0] : this._extractLinearBaseColor(origMat, hasVertexColor)
    const shadedUnbaked = (!bakedTex && origMat?.useLighting) ? 1.0 : 0.0
    const isFloor = partInfo.tur === 'zemin' && !(partInfo.ad || '').includes('galeri') && !(partInfo.ad || '').includes('gal_taban')
    const floorGloss = isFloor ? this.floorGloss : 0.0
    const moireSoften = (bakedTex && this.isHighFreqPerforatedBaked(partInfo, origMat)) ? 0.55 : 0.0

    const attrs = {
      aPosition: pc.SEMANTIC_POSITION,
      aNormal: pc.SEMANTIC_NORMAL,
      aUv0: pc.SEMANTIC_TEXCOORD0
    }
    if (hasVertexColor) attrs.aColor = pc.SEMANTIC_COLOR

    let gor = this.gorunum ? gorunumTuru(partInfo, origMat) : null
    if (this.phone && gor !== 'gok' && gor !== 'paslanmaz') gor = null


    const dunya = !!origMat?.dunya
    const sade = bakedTex && !hasVertexColor && !isFloor && !gor && !moireSoften
    const ofset = /tabela|exit|pano|cikartma/i.test(partInfo.ad || '')


    const ortak = dunya && !bakedTex && !isFloor && !gor
      ? [hasVertexColor, shadedUnbaked, ofset, ...baseColorLin].join() : null
    if (ortak) {
      const eski = this.dokusuz?.get(ortak)
      if (eski) return this._pismisKaydet(eski, origMat, partInfo, meshInstance, bbox, null, 0)
    }
    const mat = new pc.ShaderMaterial({
      uniqueName: `pismis_yuzey_${hasVertexColor ? 'vc' : 'no'}${gor ? '_' + gor : ''}${dunya ? '_dunya' : ''}${sade ? '_sade' : ''}`,
      attributes: attrs,
      vertexGLSL: buildStandardVert(hasVertexColor, dunya),
      fragmentGLSL: sade ? SADE_FRAG : gor === 'gok' ? GOK_FRAG(SRGB_GLSL) : pismisYama(BAKED_FRAG, gor, this.phone)
    })

    mat.cull = pc.CULLFACE_NONE
    mat.depthWrite = true
    mat.depthTest = true
    mat.blendType = pc.BLEND_NONE

    if (ofset) {
      mat.depthBias = -1.5
      mat.slopeDepthBias = -1.0
    }

    mat.setParameter('uBakedMap', bakedTex || this.fallbackWhite)
    mat.setParameter('uDetailMap', this.fallbackWhite)
    mat.setParameter('uBakedIsLinear', bakedIsLinear)
    mat.setParameter('uDetailMix', 0.0)
    mat.setParameter('uDetailIsLinear', bakedIsLinear)
    mat.setParameter('uDetailRect', new Float32Array([0, 0, 1, 1]))
    if (!sade) {
      mat.setParameter('uHasBaked', bakedTex ? 1.0 : 0.0)
      mat.setParameter('uHasVertexColor', hasVertexColor ? 1.0 : 0.0)
      mat.setParameter('uBaseColorLin', new Float32Array(baseColorLin))
      mat.setParameter('uShadedUnbaked', shadedUnbaked)
      mat.setParameter('uFloorGloss', floorGloss)
      mat.setParameter('uMoireSoften', moireSoften)
    }
    mat.setParameter('uBakedSize', new Float32Array([texW, texH]))
    if (gor === 'paslanmaz') {
      const k = /_(kapi|kanat)$/i.test(partInfo.ad || '') && bbox
      const e = k && bbox[1][2] - bbox[0][2] > bbox[1][0] - bbox[0][0] ? 2 : 0
      mat.setParameter('uKapak', new Float32Array(k ? [bbox[0][e], bbox[1][e], bbox[1][1], e / 2] : [0, 0, PASLANMAZ_ESIK.find(([r]) => r.test(partInfo.ad || ''))[1], -1]))

      const o = k ? { a: 0.517, b: 0.480, c: 0.495 }[/^asansor_([abc])_kapi$/i.exec(partInfo.ad)?.[1]?.toLowerCase()] : undefined
      mat.setParameter('uKapakOrta', o ? bbox[0][e] + o * (bbox[1][e] - bbox[0][e]) : /^k_kd_lift_kanat$/i.test(partInfo.ad || '') ? -52.105 : 1e6)
    }
    if (gor === 'gok') {
      this.bulut ??= bulutDokusu(this.device)
      mat.setParameter('uBulut', this.bulut)
    }
    mat.update()
    if (gor && !this.phone) this.gorunumMalzemeleri.push({ tur: gor, ad: (partInfo.ad || '').toLowerCase(), mat, meshInstance })

    this.materials.push(mat)
    if (ortak) (this.dokusuz ??= new Map()).set(ortak, mat)
    return this._pismisKaydet(mat, origMat, partInfo, meshInstance, bbox, bakedTex, bakedIsLinear)
  }

  _pismisKaydet(mat, origMat, partInfo, meshInstance, bbox, bakedTex, bakedIsLinear) {
    const rec = {
      ad: partInfo.ad || '',
      malAd: origMat?.name || '',
      mat,
      baseTex: bakedTex,
      baseIsLinear: bakedIsLinear,
      meshInstance,
      bbox,
      tur: partInfo.tur
    }
    if (partInfo.ad) {
      let arr = this.partRecords.get(partInfo.ad)
      if (!arr) { arr = []; this.partRecords.set(partInfo.ad, arr) }
      arr.push(rec)
    }
    if (origMat?.name) {
      let marr = this.materialRecords.get(origMat.name)
      if (!marr) { marr = []; this.materialRecords.set(origMat.name, marr) }
      marr.push(rec)
    }
    return mat
  }

  
  createLevhaMaterial(origMat, partInfo, proc) {
    const mad = (origMat?.name || '').toLowerCase()
    const alt = !mad.startsWith('levha_')
    const dik = mad.startsWith('levha_d')
    const [sx, sy] = dik ? [0.02276, 0.0197] : [0.02363, 0.0237]
    const r = 0.0065
    const mat = new pc.ShaderMaterial({
      uniqueName: 'delikli_levha',
      attributes: { aPosition: pc.SEMANTIC_POSITION, aNormal: pc.SEMANTIC_NORMAL, aUv0: pc.SEMANTIC_TEXCOORD0 },
      vertexGLSL: buildStandardVert(false),
      fragmentGLSL: LEVHA_FRAG
    })
    mat.cull = alt ? pc.CULLFACE_NONE : pc.CULLFACE_BACK
    mat.depthTest = true
    mat.depthWrite = false
    mat.blendType = pc.BLEND_NORMAL
    const renk = LEVHA_RENK[mad] ?? proc.avgColorSrgb
    mat.setParameter('uAvgColorLin', new Float32Array(renk.map(srgbToLinVal)))
    mat.setParameter('uTintLin', new Float32Array([1, 1, 1]))
    mat.setParameter('uKafes', new Float32Array(alt ? [1, 1, 0, 0] : dik ? [0.1575, 2.06, 0.0103, 0.0098] : [1.0995, 0.0948, 0.0199, 0.01185]))
    mat.setParameter('uAdim', new Float32Array([sx, sy]))
    mat.setParameter('uTip', new Float32Array([dik ? 1 : 0, alt ? 1 : 0, dik ? 0 : 0.0135]))
    mat.setParameter('uDalgaK[0]', kafesDalgalari(sx, sy, r))
    mat.setParameter('uAlin', alt || /merdiven/i.test(partInfo.ad || '') ? 0 : 1)
    mat.setParameter('uDelik', new Float32Array([r, Math.PI * r * r / (sx * sy)]))
    mat.update()
    this.materials.push(mat)
    return mat
  }

  createPerforatedMaterial(origMat, partInfo = {}) {
    const srcTex = origMat?.emissiveMap || origMat?.diffuseMap || origMat?.opacityMap || null
    const adLower = (partInfo.ad || '').toLowerCase()
    const matLower = (origMat?.name || '').toLowerCase()
    const isRailing = adLower.includes('korkuluk') || matLower.includes('delikli_n') || matLower.includes('delikli_d') || matLower.includes('delikli_alt') || matLower.includes('m_sac')

    const isPairedSheet = this.gorunum && (adLower.startsWith('galeri_sac') || matLower.startsWith('levha_'))
    const smooth = this.gorunum && this.perforatedMode !== 'a2c'
    const isLowerRailing = matLower.includes('delikli_alt') || matLower.includes('m_sac') || adLower.includes('alt_korkuluk') || adLower.includes('alt_merdiven')

    let proc = srcTex ? this.perforatedCache.get(srcTex) : null
    if (!proc) {
      proc = preprocessPerforatedTexture(this.device, srcTex, this.phone ? 1024 : 4096, {
        widenHoles: isRailing || isPairedSheet,
        targetSolidRatio: isPairedSheet ? 0.75 : (isLowerRailing ? 0.44 : 0.48),
        bc7: this.bc7
      })
      if (srcTex) this.perforatedCache.set(srcTex, proc)
      if (proc.tex && !this.baseTextures.has(proc.tex)) {
        this.baseTextures.add(proc.tex)
        this._cachedVramBytes += estimateTextureVramBytes(proc.tex)
      }
      if (srcTex && proc.tex !== srcTex) {
        try { srcTex.destroy() } catch {  }
      }
    }

    if (smooth && /^levha_|galeri_alt_(kol_)?levha/.test(matLower)) return this.createLevhaMaterial(origMat, partInfo, proc)

    const useA2C = this.perforatedMode === 'a2c'
    const isLinear = this._isTextureLinearOnSample(proc.tex) ? 1.0 : 0.0
    const mat = new pc.ShaderMaterial({
      uniqueName: `delikli_yuzey_${smooth ? 'tul' : useA2C ? 'a2c' : 'blend'}`,
      attributes: {
        aPosition: pc.SEMANTIC_POSITION,
        aNormal: pc.SEMANTIC_NORMAL,
        aUv0: pc.SEMANTIC_TEXCOORD0
      },
      vertexGLSL: buildStandardVert(false),
      fragmentGLSL: smooth ? PERFORATED_SMOOTH_FRAG : PERFORATED_FRAG
    })

    let tintSrgb = isPairedSheet ? [1.0, 0.965, 0.94] : [0.92, 0.92, 0.91]
    if (isRailing) {
      if (proc.isPureWhite) tintSrgb = [0.52, 0.50, 0.48]
      else if (proc.avgColorSrgb[0] > 0.72) tintSrgb = [0.56, 0.54, 0.52]
      else tintSrgb = [0.76, 0.75, 0.74]
    }
    const tintLin = tintSrgb.map(srgbToLinVal)
    const avgColorLin = proc.avgColorSrgb.map(srgbToLinVal)
    const alphaScale = isRailing ? (isLowerRailing ? 0.66 : 0.70) : 1.0

    mat.cull = isPairedSheet ? pc.CULLFACE_BACK : pc.CULLFACE_NONE
    mat.depthTest = true
    if (useA2C) {
      mat.blendType = pc.BLEND_NONE
      mat.depthWrite = true
      mat.alphaToCoverage = true
    } else {
      mat.blendType = pc.BLEND_NORMAL
      mat.depthWrite = false
      mat.alphaToCoverage = false
    }

    mat.setParameter('uBakedMap', proc.tex || this.fallbackWhite)
    mat.setParameter('uBakedIsLinear', isLinear)
    mat.setParameter('uTexSize', new Float32Array([proc.width, proc.height]))
    mat.setParameter('uHolePeriod', proc.holePeriod)
    mat.setParameter('uCutoff', origMat.alphaTest > 0 ? origMat.alphaTest : 0.48)
    const metalA = smooth ? Math.max(0.5, proc.metalAlpha ?? 1) : 1
    mat.setParameter('uAvgAlpha', Math.min(0.95, proc.avgAlpha / metalA))
    mat.setParameter('uAlfaNorm', 1 / metalA)
    mat.setParameter('uAvgColorLin', new Float32Array(avgColorLin))
    mat.setParameter('uTintLin', new Float32Array(tintLin))
    mat.setParameter('uAlphaScale', alphaScale)
    mat.setParameter('uUseA2C', useA2C ? 1.0 : 0.0)
    mat.setParameter('uMetalAlpha', isRailing && !isPairedSheet ? 0.92 : 1.0)
    mat.update()

    this.materials.push(mat)
    return mat
  }

  createWireMaterial(origMat, partInfo = {}, meshInstance = null) {
    const vbElements = meshInstance?.mesh?.vertexBuffer?.getFormat?.()?.elements || []
    const hasVertexColor = vbElements.some(e => e.name === pc.SEMANTIC_COLOR)
    const baseColorLin = this._extractLinearBaseColor(origMat, hasVertexColor)

    const attrs = {
      aPosition: pc.SEMANTIC_POSITION,
      aNormal: pc.SEMANTIC_NORMAL,
      aUv0: pc.SEMANTIC_TEXCOORD0
    }
    if (hasVertexColor) attrs.aColor = pc.SEMANTIC_COLOR

    const mat = new pc.ShaderMaterial({
      uniqueName: `ince_tel_${hasVertexColor ? 'vc' : 'no'}`,
      attributes: attrs,
      vertexGLSL: buildStandardVert(hasVertexColor),
      fragmentGLSL: WIRE_FRAG
    })

    const isAtriumWire = (partInfo.ad || '').toLowerCase().includes('atriyum_teller')
    mat.cull = pc.CULLFACE_NONE
    mat.depthTest = true
    mat.depthWrite = true
    mat.alphaToCoverage = true
    mat.blendType = pc.BLEND_NONE

    mat.setParameter('uBaseColorLin', new Float32Array(baseColorLin))
    mat.setParameter('uHasVertexColor', hasVertexColor ? 1.0 : 0.0)
    mat.setParameter('uMinAlphaFar', isAtriumWire ? 0.45 : 0.62)
    mat.setParameter('uFadeStart', isAtriumWire ? 4.5 : 3.2)
    mat.setParameter('uFadeEnd', isAtriumWire ? 16.0 : 10.5)
    mat.update()

    this.materials.push(mat)
    return mat
  }

  createKapiCamMaterial(partInfo, meshInstance) {
    const mat = new pc.ShaderMaterial({
      uniqueName: this.phone ? 'kapi_cami_t' : 'kapi_cami',
      attributes: { aPosition: pc.SEMANTIC_POSITION, aNormal: pc.SEMANTIC_NORMAL, aUv0: pc.SEMANTIC_TEXCOORD0 },
      vertexGLSL: buildStandardVert(false),
      fragmentGLSL: KAPI_CAM_FRAG(SRGB_GLSL, !this.phone)
    })
    mat.blendType = pc.BLEND_NORMAL
    mat.depthTest = true
    mat.depthWrite = false
    mat.cull = pc.CULLFACE_NONE
    mat.update()
    if (!this.phone) this.gorunumMalzemeleri.push({ tur: 'kapi_cam', ad: (partInfo.ad || '').toLowerCase(), mat, meshInstance })
    this.materials.push(mat)
    return mat
  }

  createGlassMaterial(origMat, partInfo = {}) {
    const rawTex = origMat?.emissiveMap || origMat?.diffuseMap || null
    const bakedTex = this._prepareBaseTexture(rawTex, { opaque: false, forceSrgb: true })
    let isLinear = 0.0
    if (bakedTex) {
      isLinear = this._isTextureLinearOnSample(bakedTex) ? 1.0 : 0.0
    }

    const adLower = (partInfo?.ad || '').toLowerCase()
    const matLower = (origMat?.name || '').toLowerCase()
    const isSkylight = adLower.includes('cati_cam') || matLower.includes('cati_cam')

    let tintLin = [0.22, 0.22, 0.22]
    if (!isSkylight) {
      const src = (origMat?.diffuse && (origMat.diffuse.r + origMat.diffuse.g + origMat.diffuse.b) > 0.06)
        ? origMat.diffuse
        : (origMat?.emissive && (origMat.emissive.r + origMat.emissive.g + origMat.emissive.b) > 0.06 ? origMat.emissive : null)
      if (src) {
        const lum = 0.299 * src.r + 0.587 * src.g + 0.114 * src.b
        const v = srgbToLinVal(lum)
        tintLin = [v, v, v]
      }
    }
    const baseAlpha = isSkylight
      ? 0.025
      : ((origMat && origMat.opacity < 0.95) ? Math.max(0.03, Math.min(0.10, origMat.opacity * 0.45)) : 0.05)
    const reflStrength = isSkylight ? 0.08 : 0.18

    const mat = new pc.ShaderMaterial({
      uniqueName: 'ince_cam',
      attributes: {
        aPosition: pc.SEMANTIC_POSITION,
        aNormal: pc.SEMANTIC_NORMAL,
        aUv0: pc.SEMANTIC_TEXCOORD0
      },
      vertexGLSL: buildStandardVert(false),
      fragmentGLSL: GLASS_FRAG
    })

    mat.blendType = pc.BLEND_NORMAL
    mat.depthTest = true
    mat.depthWrite = false
    mat.cull = pc.CULLFACE_NONE

    mat.setParameter('uBakedMap', bakedTex || this.fallbackWhite)
    mat.setParameter('uHasBaked', bakedTex ? 1.0 : 0.0)
    mat.setParameter('uBakedIsLinear', isLinear)
    mat.setParameter('uTintLin', new Float32Array(tintLin))
    mat.setParameter('uBaseAlpha', baseAlpha)
    mat.setParameter('uReflStrength', reflStrength)
    mat.update()

    this.materials.push(mat)
    return mat
  }

  setFloorGloss(val) {
    this.floorGloss = Math.max(0, Math.min(0.25, Number(val) || 0))
    for (const recs of this.partRecords.values()) {
      for (const r of recs) {
        if (r.tur === 'zemin' && !(r.ad || '').includes('galeri') && !(r.ad || '').includes('gal_taban')) {
          r.mat.setParameter('uFloorGloss', this.floorGloss)
        }
      }
    }
  }

  sync(camPos) {
    this._camArr[0] = camPos.x
    this._camArr[1] = camPos.y
    this._camArr[2] = camPos.z
    this._uCamPos.setValue(this._camArr)
  }
}
