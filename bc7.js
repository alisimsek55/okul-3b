

import { mobilBicim } from './mobil_blok.js'

const FULLSCREEN_VERT = `#version 300 es
precision highp float;
void main() {
  vec2 p = vec2((gl_VertexID & 1) << 2, (gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(p, 0.0, 1.0);
}
`

const BLIT_SRGB_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uDstSize;
uniform ivec2 uSrcSize;
uniform int uIsSrgb;
uniform int uDownsample;
out vec4 oCol;

vec3 s2l(vec3 c) {
  vec3 lo = c / 12.92;
  vec3 hi = pow(max((c + 0.055) / 1.055, vec3(0.0)), vec3(2.4));
  return mix(lo, hi, step(vec3(0.04045), c));
}
vec3 l2s(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return clamp(mix(lo, hi, step(vec3(0.0031308), c)), vec3(0.0), vec3(1.0));
}

void main() {
  if (uDownsample == 0) {
    vec2 sz = vec2(uSrcSize);
    oCol = texture(uSrc, clamp(gl_FragCoord.xy / uDstSize * sz, vec2(0.5), sz - 0.5) / vec2(textureSize(uSrc, 0)));
    return;
  }
  ivec2 srcSz = uSrcSize;
  ivec2 base = ivec2(gl_FragCoord.xy) * 2;
  ivec2 p00 = clamp(base + ivec2(0, 0), ivec2(0), srcSz - 1);
  ivec2 p10 = clamp(base + ivec2(1, 0), ivec2(0), srcSz - 1);
  ivec2 p01 = clamp(base + ivec2(0, 1), ivec2(0), srcSz - 1);
  ivec2 p11 = clamp(base + ivec2(1, 1), ivec2(0), srcSz - 1);
  vec4 c00 = texelFetch(uSrc, p00, 0);
  vec4 c10 = texelFetch(uSrc, p10, 0);
  vec4 c01 = texelFetch(uSrc, p01, 0);
  vec4 c11 = texelFetch(uSrc, p11, 0);
  float a = 0.25 * (c00.a + c10.a + c01.a + c11.a);
  if (uIsSrgb != 0) {
    vec3 lin = 0.25 * (s2l(c00.rgb) + s2l(c10.rgb) + s2l(c01.rgb) + s2l(c11.rgb));
    oCol = vec4(l2s(lin), a);
  } else {
    oCol = vec4(0.25 * (c00.rgb + c10.rgb + c01.rgb + c11.rgb), a);
  }
}
`

const BC7_MODE6_FRAG = `#version 300 es
precision highp float;
precision highp int;

uniform sampler2D uSrc;
uniform ivec2 uTexSize;
uniform int uOpaque;
uniform int uBlockYOffset;

#ifdef KOSENIN_BLOGU
flat out uvec4 oBlock;
#else
out uvec4 oBlock;
#endif


int agirlik(int k) { return (273 * k + 32) >> 6; }

int bc7Interp(int e0, int e1, int w) {
  return ((64 - w) * e0 + w * e1 + 32) >> 6;
}

uvec4 packMode6(ivec4 c0, ivec4 c1, int p0, int p1, int idx[16]) {
  if (idx[0] >= 8) {
    ivec4 tmpC = c0; c0 = c1; c1 = tmpC;
    int tmpP = p0; p0 = p1; p1 = tmpP;
    for (int i = 0; i < 16; i++) idx[i] = 15 - idx[i];
  }
  uint r0 = uint(c0.r) & 0x7Fu;
  uint r1 = uint(c1.r) & 0x7Fu;
  uint g0 = uint(c0.g) & 0x7Fu;
  uint g1 = uint(c1.g) & 0x7Fu;
  uint b0 = uint(c0.b) & 0x7Fu;
  uint b1 = uint(c1.b) & 0x7Fu;
  uint a0 = uint(c0.a) & 0x7Fu;
  uint a1 = uint(c1.a) & 0x7Fu;
  uint p0u = uint(p0) & 1u;
  uint p1u = uint(p1) & 1u;

  uint w0 = 0x40u | (r0 << 7u) | (r1 << 14u) | (g0 << 21u) | ((g1 & 0xFu) << 28u);
  uint w1 = (g1 >> 4u) | (b0 << 3u) | (b1 << 10u) | (a0 << 17u) | (a1 << 24u) | (p0u << 31u);
  uint w2 = p1u
    | ((uint(idx[0]) & 0x7u) << 1u)
    | ((uint(idx[1]) & 0xFu) << 4u)
    | ((uint(idx[2]) & 0xFu) << 8u)
    | ((uint(idx[3]) & 0xFu) << 12u)
    | ((uint(idx[4]) & 0xFu) << 16u)
    | ((uint(idx[5]) & 0xFu) << 20u)
    | ((uint(idx[6]) & 0xFu) << 24u)
    | ((uint(idx[7]) & 0xFu) << 28u);
  uint w3 = (uint(idx[8]) & 0xFu)
    | ((uint(idx[9]) & 0xFu) << 4u)
    | ((uint(idx[10]) & 0xFu) << 8u)
    | ((uint(idx[11]) & 0xFu) << 12u)
    | ((uint(idx[12]) & 0xFu) << 16u)
    | ((uint(idx[13]) & 0xFu) << 20u)
    | ((uint(idx[14]) & 0xFu) << 24u)
    | ((uint(idx[15]) & 0xFu) << 28u);
  return uvec4(w0, w1, w2, w3);
}

float evalPairFast(vec4 px[16], ivec4 c0, ivec4 c1, int p0, int p1) {
  ivec4 e0 = (c0 << 1) | ivec4(p0);
  ivec4 e1 = (c1 << 1) | ivec4(p1);
  vec4 fe0 = vec4(e0);
  vec4 dir = vec4(e1 - e0);
  float len2 = dot(dir, dir);
  float invLen2 = len2 > 1e-4 ? (1.0 / len2) : 0.0;

  float totalErr = 0.0;
  for (int i = 0; i < 16; i++) {
    vec4 p = px[i];
    int k = len2 > 1e-4 ? clamp(int(round(dot(p - fe0, dir) * invLen2 * 15.0)), 0, 15) : 0;
    int w = agirlik(k);
    vec4 rec = vec4(
      float(bc7Interp(e0.r, e1.r, w)),
      float(bc7Interp(e0.g, e1.g, w)),
      float(bc7Interp(e0.b, e1.b, w)),
      float(bc7Interp(e0.a, e1.a, w))
    );
    vec4 d = p - rec;
    totalErr += dot(d, d);
  }
  return totalErr;
}

float evalPairRefine(vec4 px[16], ivec4 c0, ivec4 c1, int p0, int p1, out int bestIdx[16]) {
  ivec4 e0 = (c0 << 1) | ivec4(p0);
  ivec4 e1 = (c1 << 1) | ivec4(p1);
  vec4 fe0 = vec4(e0);
  vec4 dir = vec4(e1 - e0);
  float len2 = dot(dir, dir);
  float invLen2 = len2 > 1e-4 ? (1.0 / len2) : 0.0;

  float totalErr = 0.0;
  for (int i = 0; i < 16; i++) {
    vec4 p = px[i];
    int kEst = len2 > 1e-4 ? clamp(int(round(dot(p - fe0, dir) * invLen2 * 15.0)), 0, 15) : 0;
    int kLo = max(0, kEst - 1);
    int kHi = min(15, kEst + 1);
    int bk = kEst;
    float be = 1e30;
    for (int k = kLo; k <= kHi; k++) {
      int w = agirlik(k);
      vec4 rec = vec4(
        float(bc7Interp(e0.r, e1.r, w)),
        float(bc7Interp(e0.g, e1.g, w)),
        float(bc7Interp(e0.b, e1.b, w)),
        float(bc7Interp(e0.a, e1.a, w))
      );
      vec4 d = p - rec;
      float err = dot(d, d);
      if (err < be) { be = err; bk = k; }
    }
    bestIdx[i] = bk;
    totalErr += be;
  }
  return totalErr;
}

float evalFixedK(vec4 px[16], ivec4 c0, ivec4 c1, int p0, int p1, int fixedK) {
  ivec4 e0 = (c0 << 1) | ivec4(p0);
  ivec4 e1 = (c1 << 1) | ivec4(p1);
  int w = agirlik(fixedK);
  vec4 rec = vec4(
    float(bc7Interp(e0.r, e1.r, w)),
    float(bc7Interp(e0.g, e1.g, w)),
    float(bc7Interp(e0.b, e1.b, w)),
    float(bc7Interp(e0.a, e1.a, w))
  );
  float totalErr = 0.0;
  for (int i = 0; i < 16; i++) {
    vec4 d = px[i] - rec;
    totalErr += dot(d, d);
  }
  return totalErr;
}

void main() {
#ifdef KOSENIN_BLOGU
  gl_Position = vec4(0.0, 0.0, 0.0, 1.0);
  int blokEn = (uTexSize.x + 3) / 4;
  ivec2 blk = ivec2(gl_VertexID % blokEn, gl_VertexID / blokEn + uBlockYOffset);
#else
  ivec2 blk = ivec2(int(gl_FragCoord.x), int(gl_FragCoord.y) + uBlockYOffset);
#endif
  ivec2 base = blk * 4;
  ivec2 maxCoord = uTexSize - ivec2(1);

  vec4 px[16];
  vec4 meanC = vec4(0.0);
  vec4 minC = vec4(255.0);
  vec4 maxC = vec4(0.0);

  for (int py = 0; py < 4; py++) {
    for (int pxI = 0; pxI < 4; pxI++) {
      ivec2 tc = min(base + ivec2(pxI, py), maxCoord);
      vec4 s = texelFetch(uSrc, tc, 0) * 255.0;
      if (uOpaque != 0) s.a = 255.0;
      int idx = py * 4 + pxI;
      px[idx] = s;
      meanC += s;
      minC = min(minC, s);
      maxC = max(maxC, s);
    }
  }
  meanC *= (1.0 / 16.0);

  vec4 span = maxC - minC;
  float maxSpan = max(max(span.r, span.g), max(span.b, span.a));

  if (maxSpan <= 1.2) {
    ivec4 iv = clamp(ivec4(round(meanC)), ivec4(0), ivec4(255));
    ivec4 e0A = ivec4(
      (iv.r & 1) != 0 ? iv.r : min(255, iv.r + 1),
      (iv.g & 1) != 0 ? iv.g : min(255, iv.g + 1),
      (iv.b & 1) != 0 ? iv.b : min(255, iv.b + 1),
      (iv.a & 1) != 0 ? iv.a : min(255, iv.a + 1)
    );
    ivec4 e1A = ivec4(
      (iv.r & 1) != 0 ? max(0, iv.r - 1) : max(0, iv.r - 2),
      (iv.g & 1) != 0 ? max(0, iv.g - 1) : max(0, iv.g - 2),
      (iv.b & 1) != 0 ? max(0, iv.b - 1) : max(0, iv.b - 2),
      (iv.a & 1) != 0 ? max(0, iv.a - 1) : max(0, iv.a - 2)
    );
    ivec4 c0 = e0A >> 1;
    ivec4 c1 = e1A >> 1;
    int p0 = 1, p1 = 0;
    float errA = evalFixedK(px, c0, c1, 1, 0, 7);
    if (errA > 0.25) {
      ivec4 e0B = ivec4(
        (iv.r & 1) == 0 ? iv.r : max(0, iv.r - 1),
        (iv.g & 1) == 0 ? iv.g : max(0, iv.g - 1),
        (iv.b & 1) == 0 ? iv.b : max(0, iv.b - 1),
        (iv.a & 1) == 0 ? iv.a : max(0, iv.a - 1)
      );
      ivec4 e1B = ivec4(
        (iv.r & 1) == 0 ? min(255, iv.r + 1) : min(255, iv.r + 2),
        (iv.g & 1) == 0 ? min(255, iv.g + 1) : min(255, iv.g + 2),
        (iv.b & 1) == 0 ? min(255, iv.b + 1) : min(255, iv.b + 2),
        (iv.a & 1) == 0 ? min(255, iv.a + 1) : min(255, iv.a + 2)
      );
      float errB = evalFixedK(px, e0B >> 1, e1B >> 1, 0, 1, 7);
      if (errB < errA) { c0 = e0B >> 1; c1 = e1B >> 1; p0 = 0; p1 = 1; }
    }
    int fIdx[16] = int[16](7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7);
    oBlock = packMode6(c0, c1, p0, p1, fIdx);
    return;
  }

  vec4 cov0 = vec4(0.0), cov1 = vec4(0.0), cov2 = vec4(0.0), cov3 = vec4(0.0);
  for (int i = 0; i < 16; i++) {
    vec4 d = px[i] - meanC;
    cov0 += d * d.x;
    cov1 += d * d.y;
    cov2 += d * d.z;
    cov3 += d * d.w;
  }

  vec4 axis = normalize(span);
  for (int it = 0; it < 4; it++) {
    vec4 nxt = vec4(dot(cov0, axis), dot(cov1, axis), dot(cov2, axis), dot(cov3, axis));
    float nl = length(nxt);
    if (nl > 1e-5) axis = nxt / nl;
    else break;
  }

  float tMin = 1e30;
  float tMax = -1e30;
  for (int i = 0; i < 16; i++) {
    float t = dot(px[i] - meanC, axis);
    tMin = min(tMin, t);
    tMax = max(tMax, t);
  }

  vec4 ep0 = clamp(meanC + axis * tMin, vec4(0.0), vec4(255.0));
  vec4 ep1 = clamp(meanC + axis * tMax, vec4(0.0), vec4(255.0));
  if (uOpaque != 0) { ep0.a = 255.0; ep1.a = 255.0; }

  vec4 dLs = ep1 - ep0;
  float dl2 = dot(dLs, dLs);
  if (dl2 > 1e-4) {
    float invDl2 = 1.0 / dl2;
    float a00 = 0.0, a01 = 0.0, a11 = 0.0;
    vec4 b0 = vec4(0.0), b1 = vec4(0.0);
    for (int i = 0; i < 16; i++) {
      int k = clamp(int(round(dot(px[i] - ep0, dLs) * invDl2 * 15.0)), 0, 15);
      float w = float(agirlik(k)) * (1.0 / 64.0);
      float omw = 1.0 - w;
      a00 += omw * omw;
      a01 += omw * w;
      a11 += w * w;
      b0 += omw * px[i];
      b1 += w * px[i];
    }
    float det = a00 * a11 - a01 * a01;
    if (det > 1e-3) {
      float invDet = 1.0 / det;
      ep0 = clamp((a11 * b0 - a01 * b1) * invDet, vec4(0.0), vec4(255.0));
      ep1 = clamp((a00 * b1 - a01 * b0) * invDet, vec4(0.0), vec4(255.0));
      if (uOpaque != 0) { ep0.a = 255.0; ep1.a = 255.0; }
    }
  }

  ivec4 bestC0 = ivec4(0), bestC1 = ivec4(0);
  int bestP0 = 0, bestP1 = 0;
  float bestErr = 1e30;
  for (int pMask = 0; pMask < 4; pMask++) {
    int p0 = pMask & 1;
    int p1 = (pMask >> 1) & 1;
    ivec4 c0 = clamp(ivec4(round((ep0 - float(p0)) * 0.5)), ivec4(0), ivec4(127));
    ivec4 c1 = clamp(ivec4(round((ep1 - float(p1)) * 0.5)), ivec4(0), ivec4(127));
    float err = evalPairFast(px, c0, c1, p0, p1);
    if (err < bestErr) {
      bestErr = err; bestC0 = c0; bestC1 = c1; bestP0 = p0; bestP1 = p1;
    }
  }

  int bestIdx[16];
  evalPairRefine(px, bestC0, bestC1, bestP0, bestP1, bestIdx);
  oBlock = packMode6(bestC0, bestC1, bestP0, bestP1, bestIdx);
}
`


function startProgram(gl, vSrc, fSrc, blok = false) {
  const pr = gl.createProgram()
  for (const [tur, src] of [[gl.VERTEX_SHADER, vSrc], [gl.FRAGMENT_SHADER, fSrc]]) {
    const sh = gl.createShader(tur)
    gl.shaderSource(sh, src)
    gl.compileShader(sh)
    gl.attachShader(pr, sh)
  }
  if (blok) gl.transformFeedbackVaryings(pr, ['oBlock'], gl.INTERLEAVED_ATTRIBS)
  gl.linkProgram(pr)
  return pr
}

function checkProgram(gl, pr) {
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(pr) + gl.getAttachedShaders(pr).map(sh => gl.getShaderInfoLog(sh)).join(' ')
    gl.deleteProgram(pr)
    throw new Error('BC7 program bağlama hatası: ' + log)
  }
  return pr
}

export function alignDim4(n, maxDim = 4096) {
  const clamped = Math.min(maxDim, Math.max(4, Math.round(n)))
  return Math.max(4, Math.round(clamped / 4) * 4)
}

export function calcMipCount(w, h) {
  return Math.floor(Math.log2(Math.max(w, h))) + 1
}


export function calcBc7VramBytes(w, h, mipmaps = true) {
  if (w <= 0 || h <= 0) return 0
  let total = 0
  let lw = w
  let lh = h
  const levels = mipmaps ? calcMipCount(w, h) : 1
  for (let i = 0; i < levels; i++) {
    const bw = Math.ceil(lw / 4)
    const bh = Math.ceil(lh / 4)
    total += bw * bh * 16
    lw = Math.max(1, lw >> 1)
    lh = Math.max(1, lh >> 1)
  }
  return total
}


export function glBasla(dev, vao = null, flipY = false) {
  const gl = dev.gl
  gl.disable(gl.SCISSOR_TEST)
  gl.disable(gl.BLEND)
  gl.disable(gl.DEPTH_TEST)
  gl.disable(gl.CULL_FACE)
  gl.disable(gl.STENCIL_TEST)
  gl.colorMask(true, true, true, true)
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
  gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipY ? 1 : 0)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0)
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  gl.pixelStorei(gl.PACK_ALIGNMENT, 1)
  gl.bindVertexArray(vao)
  gl.activeTexture(gl.TEXTURE0)
}


export function glBitir(dev) {
  const gl = dev.gl
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
  gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  gl.bindVertexArray(null)
  gl.useProgram(null)
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, null)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0)
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
  gl.pixelStorei(gl.PACK_ALIGNMENT, 4)
  gl.colorMask(true, true, true, true)
  gl.disable(gl.SCISSOR_TEST)

  if (dev) {
    if (typeof dev.activeFramebuffer !== 'function' && 'activeFramebuffer' in dev) dev.activeFramebuffer = null
    if (typeof dev.boundVao !== 'function' && 'boundVao' in dev) dev.boundVao = null

    dev.shader = null
    dev.shaderValid = undefined
    if (typeof dev.textureUnit === 'number') dev.textureUnit = 0
    if (typeof dev.unpackFlipY === 'boolean') dev.unpackFlipY = false
    if (typeof dev.unpackPremultiplyAlpha === 'boolean') dev.unpackPremultiplyAlpha = false
    if (typeof dev.unpackAlignment === 'number') dev.unpackAlignment = 4
    if (dev.textureUnits) {
      const u0 = dev.textureUnits[0]
      if (u0) { for (let i = 0; i < u0.length; i++) u0[i] = null }
    }

    dev.vx = -1; dev.vy = -1; dev.vw = -1; dev.vh = -1
    dev.cullMode = -1
    dev.setBlendState(pc.BlendState.ALPHABLEND)
    dev.setBlendState(pc.BlendState.NOBLEND)
    dev.setDepthState(pc.DepthState.NODEPTH)
    dev.setDepthState(pc.DepthState.DEFAULT)
    dev.setCullMode(pc.CULLFACE_BACK)
    dev.setViewport(0, 0, dev.width || gl.drawingBufferWidth, dev.height || gl.drawingBufferHeight)
  }
}

export class Bc7GpuEncoder {
  constructor(device, phone = false) {
    this.device = device
    this.gl = device?.gl || null
    this.ext = null
    this.supported = false
    this.usePbo = true
    this.stats = {
      encodedCount: 0,
      totalMs: 0,
      maxMs: 0,
      lastMs: 0,
      totalSrcBytesEst: 0,
      totalBc7Bytes: 0,
      pboFailed: false
    }

    if (!this.gl || typeof WebGL2RenderingContext === 'undefined' || !(this.gl instanceof WebGL2RenderingContext)) {
      return
    }
    this.ext = device.extTextureCompressionBPTC || this.gl.getExtension('EXT_texture_compression_bptc')
    this.phone = phone
    if (!this.ext && phone) this.mobile = mobilBicim(this.gl)
    if (!this.ext && !this.mobile) return

    try {
      this._initGl()
      this.supported = true
    } catch (err) {
      console.warn('BC7 GPU kodlayıcı başlatılamadı, eski yola düşülüyor:', err)
      this.supported = false
    }
  }

  _initGl() {
    const gl = this.gl
    this._paralel = gl.getExtension('KHR_parallel_shader_compile')
    this.progBlit = startProgram(gl, FULLSCREEN_VERT, BLIT_SRGB_FRAG)
    this.progBc7 = startProgram(gl, FULLSCREEN_VERT, this.mobile?.frag ?? BC7_MODE6_FRAG)
    if (!this.phone && !this.mobile) {

      const v = BC7_MODE6_FRAG.replace('#version 300 es', '#version 300 es\n#define KOSENIN_BLOGU')
      this.progBlok = startProgram(gl, v, `#version 300 es
precision mediump float;
out vec4 o;
void main() { o = vec4(0.0); }`, true)
    }
    this._derlendi = false
    this.vao = gl.createVertexArray()
    this.fboBlit = gl.createFramebuffer()
    this.fboBc7 = gl.createFramebuffer()
    this._alanlar = []
  }

  
  hazirMi() {
    if (this._derlendi || !this.supported) return true
    const gl = this.gl, k = this._paralel?.COMPLETION_STATUS_KHR
    if (k && (!gl.getProgramParameter(this.progBlit, k) || !gl.getProgramParameter(this.progBc7, k) ||
        (this.progBlok && !gl.getProgramParameter(this.progBlok, k)))) return false
    return this._derle()
  }

  _derle() {
    if (this._derlendi) return true
    const gl = this.gl
    this._derlendi = true
    try {
      checkProgram(gl, this.progBlit)
      checkProgram(gl, this.progBc7)
    } catch (err) {
      console.warn('BC7 GPU kodlayıcı başlatılamadı, eski yola düşülüyor:', err)
      this.supported = false
      return true
    }
    if (this.progBlok) {
      try {
        const pr = checkProgram(gl, this.progBlok)
        this.blokBoy = gl.getUniformLocation(pr, 'uTexSize')
        this.blokOpak = gl.getUniformLocation(pr, 'uOpaque')
        this.blokY = gl.getUniformLocation(pr, 'uBlockYOffset')
      } catch { this.progBlok = null }
    }
    this.uBlitSrc = gl.getUniformLocation(this.progBlit, 'uSrc')
    this.uBlitDstSize = gl.getUniformLocation(this.progBlit, 'uDstSize')
    this.uBlitSrcSize = gl.getUniformLocation(this.progBlit, 'uSrcSize')
    this.uBlitIsSrgb = gl.getUniformLocation(this.progBlit, 'uIsSrgb')
    this.uBlitDownsample = gl.getUniformLocation(this.progBlit, 'uDownsample')

    this.uBc7Src = gl.getUniformLocation(this.progBc7, 'uSrc')
    this.uBc7TexSize = gl.getUniformLocation(this.progBc7, 'uTexSize')
    this.uBc7Opaque = gl.getUniformLocation(this.progBc7, 'uOpaque')
    this.uBc7BlockYOffset = gl.getUniformLocation(this.progBc7, 'uBlockYOffset')
    if (this.mobile && !this._sina()) {
      console.warn(this.mobile.ad + ' öz sınaması tutmadı, dokular sıkıştırılmadan açılacak')
      this.supported = false
    }
    return true
  }

  
  _sina() {
    const gl = this.gl, n = 16, px = new Uint8Array(n * n * 4), oku = new Uint8Array(n * n * 4)
    for (let i = 0; i < n * n; i++) px.set([40 + 12 * (i % n), 220 - 10 * (i >> 4), 90 + 4 * (i % n) + 4 * (i >> 4), 255], i * 4)
    let prog = null, fbo = null, hedef = null, dst = null, a = null
    this._beginGl()
    try {
      while (gl.getError()) {  }
      a = this._alanAl()
      gl.bindTexture(gl.TEXTURE_2D, a.texSrcRaw)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, px)
      dst = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, dst)
      gl.texStorage2D(gl.TEXTURE_2D, 1, this.mobile.srgb, n, n)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
      const boy = this._drawAndPackBand(a, a.texSrcRaw, n, n, n / 4, n / 4, 0, true, 0)
      this._uploadBandFromPbo(a, dst, 0, 0, n, n, this.mobile.srgb, boy, 0, n / 4, n / 4)
      prog = checkProgram(gl, startProgram(gl, FULLSCREEN_VERT, `#version 300 es
precision highp float;
uniform sampler2D uSrc;
out vec4 oCol;
void main() { oCol = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0); }`))
      hedef = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, hedef)
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.SRGB8_ALPHA8, n, n)
      fbo = gl.createFramebuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, hedef, 0)
      gl.viewport(0, 0, n, n)
      gl.useProgram(prog)
      gl.bindTexture(gl.TEXTURE_2D, dst)
      gl.bindSampler(0, null)
      gl.uniform1i(gl.getUniformLocation(prog, 'uSrc'), 0)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, oku)
      let fark = 0
      for (let i = 0; i < px.length; i++) fark += Math.abs(px[i] - oku[i])
      this.sinama = +(fark / px.length).toFixed(2)
      return !gl.getError() && this.sinama < 8
    } catch (err) {
      console.warn('Kodlayıcı öz sınaması:', err)
      return false
    } finally {
      this._alanBirak(a)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      if (prog) for (const sh of gl.getAttachedShaders(prog)) gl.deleteShader(sh)
      gl.deleteProgram(prog)
      gl.deleteFramebuffer(fbo)
      gl.deleteTexture(hedef)
      gl.deleteTexture(dst)
      this._endGl()
    }
  }

  
  _alanAl(boy = 0) {


    const sinif = !boy ? 0 : boy <= 256 ? 256 : boy <= 1024 ? 1024 : -1
    let a = this._alanlar.find(x => !x.dolu && x.sinif === sinif)
    if (!a && sinif && this._alanlar.filter(x => x.sinif === sinif).length >= (this.phone ? 1 : sinif === 256 ? 6 : sinif === 1024 ? 3 : 1)) return null
    if (!a && sinif > 0) {
      const gl = this.gl
      const doku = (fmt, n, filtre) => {
        const t = gl.createTexture()
        gl.bindTexture(gl.TEXTURE_2D, t)
        gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, n, n)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filtre)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filtre)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        return t
      }
      a = {
        sinif, dolu: false, kucult: false, pbos: [], pboCaps: [], texMipSizes: [[0, 0], [0, 0]],
        texSrcRaw: doku(gl.RGBA8, sinif, gl.LINEAR),
        texMip: [doku(gl.RGBA8, sinif, gl.LINEAR), doku(gl.RGBA8, sinif, gl.LINEAR)],
        texOutUi: doku(gl.RGBA32UI, sinif / 4, gl.NEAREST),
        texOutSize: [sinif / 4, sinif / 4]
      }
      this._alanlar.push(a)
    }
    if (!a) {
      const gl = this.gl
      const doku = filtre => {
        const t = gl.createTexture()
        gl.bindTexture(gl.TEXTURE_2D, t)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filtre)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filtre)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        return t
      }
      a = {
        sinif,
        dolu: false,
        kucult: false,
        texSrcRaw: doku(gl.LINEAR),
        texMip: [doku(gl.LINEAR), doku(gl.LINEAR)],
        texMipSizes: [[0, 0], [0, 0]],
        texOutUi: doku(gl.NEAREST),
        texOutSize: [0, 0],
        pbos: [gl.createBuffer(), gl.createBuffer()],
        pboCaps: [0, 0]
      }
      this._alanlar.push(a)
    }
    a.dolu = true
    return a
  }

  _alanBirak(a) {
    if (!a) return
    a.dolu = false
    if (a.kucult) this._alanSil(a)
  }

  _alanSil(a) {
    const gl = this.gl

    for (const f of [this.fboBlit, this.fboBc7]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    this.device.activeFramebuffer = null
    for (const t of [a.texSrcRaw, ...a.texMip, a.texOutUi]) gl.deleteTexture(t)
    for (const b of a.pbos) gl.deleteBuffer(b)
    this._alanlar.splice(this._alanlar.indexOf(a), 1)
  }

  _ensureMipTex(a, slot, w, h) {
    const gl = this.gl
    if (a.sinif > 0 || a.texMipSizes[slot][0] === w && a.texMipSizes[slot][1] === h) return
    gl.bindTexture(gl.TEXTURE_2D, a.texMip[slot])
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    a.texMipSizes[slot] = [w, h]
  }

  _ensureOutUi(a, bw, bh) {
    const gl = this.gl
    if (a.texOutSize[0] >= bw && a.texOutSize[1] >= bh) return
    const nw = Math.max(bw, a.texOutSize[0])
    const nh = Math.max(bh, a.texOutSize[1])
    gl.bindTexture(gl.TEXTURE_2D, a.texOutUi)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, nw, nh, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, null)
    a.texOutSize = [nw, nh]
  }

  _ensurePbo(a, slot, byteLen) {
    const gl = this.gl
    if (a.pboCaps[slot] >= byteLen) return
    a.pboCaps[slot] = Math.max(byteLen, a.pboCaps[slot] * 2, 1024 * 1024)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, a.pbos[slot])
    gl.bufferData(gl.PIXEL_PACK_BUFFER, a.pboCaps[slot], gl.STREAM_COPY)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
  }

  _beginGl(flipY = false) { glBasla(this.device, this.vao, flipY) }
  _endGl() { glBitir(this.device) }

  _wrapPcTexture(dstGlTex, dstW, dstH, numLevels, internalFmt, { name, isSrgb, addressU, addressV, anisotropy }) {
    const gl = this.gl
    const maxA = this.device.maxAnisotropy || 8
    const aniso = anisotropy ?? Math.min(maxA, Math.max(8, Math.min(16, maxA)))
    gl.bindTexture(gl.TEXTURE_2D, dstGlTex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    const wrapU = addressU === pc.ADDRESS_REPEAT ? gl.REPEAT : gl.CLAMP_TO_EDGE
    const wrapV = addressV === pc.ADDRESS_REPEAT ? gl.REPEAT : gl.CLAMP_TO_EDGE
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapU)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapV)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, 0)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, numLevels - 1)
    if (this.device.extTextureFilterAnisotropic) {
      gl.texParameterf(gl.TEXTURE_2D, this.device.extTextureFilterAnisotropic.TEXTURE_MAX_ANISOTROPY_EXT, aniso)
    }

    const pcFmt = this.mobile ? (isSrgb ? this.mobile.pcSrgb : this.mobile.pcRgba) : isSrgb ? pc.PIXELFORMAT_BC7_SRGBA : pc.PIXELFORMAT_BC7
    const pcTex = new pc.Texture(this.device, {
      name,
      width: dstW,
      height: dstH,
      format: pcFmt,
      mipmaps: true,
      minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
      magFilter: pc.FILTER_LINEAR,
      addressU,
      addressV,
      anisotropy: aniso,
      flipY: false
    })
    pcTex.impl._glTexture = dstGlTex
    pcTex.impl._glTarget = gl.TEXTURE_2D
    pcTex.impl._glFormat = gl.RGBA
    pcTex.impl._glInternalFormat = internalFmt
    pcTex.impl._glCreated = true
    pcTex.impl.dirtyParameterFlags = 0
    pcTex._needsUpload = false
    pcTex._needsMipmapsUpload = false
    pcTex._mipmapsUploaded = true

    const bc7Bytes = calcBc7VramBytes(dstW, dstH, true)
    pcTex._gpuSize = bc7Bytes
    if (this.device?._vram) {
      this.device._vram.tex = (this.device._vram.tex || 0) + bc7Bytes
    }
    return { pcTex, bc7Bytes }
  }

  _drawAndPackBand(a, srcTex, texW, texH, bw, bh, blockYOff, opaque, pboSlot) {
    const gl = this.gl
    const byteLen = bw * bh * 16
    this._ensureOutUi(a, bw, bh)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboBc7)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, a.texOutUi, 0)
    gl.viewport(0, 0, bw, bh)
    gl.useProgram(this.progBc7)
    gl.bindTexture(gl.TEXTURE_2D, srcTex)
    gl.uniform1i(this.uBc7Src, 0)
    gl.uniform2i(this.uBc7TexSize, texW, texH)
    gl.uniform1i(this.uBc7Opaque, opaque ? 1 : 0)
    gl.uniform1i(this.uBc7BlockYOffset, blockYOff)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    if (this.usePbo) {
      this._ensurePbo(a, pboSlot, byteLen)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, a.pbos[pboSlot])
      gl.readPixels(0, 0, bw, bh, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    }
    return byteLen
  }

  _uploadBandFromPbo(a, dstGlTex, level, yOffPx, wPx, hPx, internalFmt, byteLen, pboSlot, bw, bh) {
    const gl = this.gl
    if (this.usePbo) {
      gl.bindTexture(gl.TEXTURE_2D, dstGlTex)
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, a.pbos[pboSlot])
      gl.compressedTexSubImage2D(gl.TEXTURE_2D, level, 0, yOffPx, wPx, hPx, internalFmt, byteLen, 0)
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null)
      if (this.stats.encodedCount === 0 && level === 0 && yOffPx === 0) {
        const err = gl.getError()
        if (err !== gl.NO_ERROR) {
          this.usePbo = false
          this.stats.pboFailed = true
        } else {
          return
        }
      } else {
        return
      }
    }
    const u32Len = bw * bh * 4
    if (!this._cpuFallbackBuf || this._cpuFallbackBuf.length < u32Len) {
      this._cpuFallbackBuf = new Uint32Array(u32Len)
    }
    const view32 = this._cpuFallbackBuf.subarray(0, u32Len)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboBc7)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, a.texOutUi, 0)
    gl.readPixels(0, 0, bw, bh, gl.RGBA_INTEGER, gl.UNSIGNED_INT, view32)
    const view8 = new Uint8Array(view32.buffer, view32.byteOffset, byteLen)
    gl.bindTexture(gl.TEXTURE_2D, dstGlTex)
    gl.compressedTexSubImage2D(gl.TEXTURE_2D, level, 0, yOffPx, wPx, hPx, internalFmt, view8)
  }

  
  _downsampleInto(a, srcTex, sw, sh, dstSlot, nw, nh, isSrgb, tam = true) {
    const gl = this.gl
    this._ensureMipTex(a, dstSlot, nw, nh)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboBlit)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, a.texMip[dstSlot], 0)
    gl.viewport(0, 0, nw, nh)
    gl.useProgram(this.progBlit)
    gl.bindTexture(gl.TEXTURE_2D, srcTex)
    gl.uniform1i(this.uBlitSrc, 0)
    gl.uniform2f(this.uBlitDstSize, nw, nh)
    gl.uniform2i(this.uBlitSrcSize, sw, sh)
    gl.uniform1i(this.uBlitIsSrgb, isSrgb ? 1 : 0)
    gl.uniform1i(this.uBlitDownsample, tam ? 1 : 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  
  encodeSourceToTexture(source, {
    name = 'bc7_doku',
    maxDim = 4096,
    isSrgb = true,
    opaque = true,
    flipY = false,
    addressU = pc.ADDRESS_CLAMP_TO_EDGE,
    addressV = pc.ADDRESS_CLAMP_TO_EDGE,
    anisotropy = null
  } = {}) {
    if (!this.supported || !source) return null
    this._derle()
    if (!this.supported) return null
    const srcW = source.width || source.naturalWidth || 0
    const srcH = source.height || source.naturalHeight || 0
    if (srcW < 2 || srcH < 2) return null

    const t0 = performance.now()
    const gl = this.gl
    const scale = Math.max(srcW, srcH) > maxDim ? (maxDim / Math.max(srcW, srcH)) : 1.0
    const dstW = alignDim4(srcW * scale, maxDim)
    const dstH = alignDim4(srcH * scale, maxDim)
    const numLevels = calcMipCount(dstW, dstH)
    const internalFmt = this.mobile ? (isSrgb ? this.mobile.srgb : this.mobile.rgba) : isSrgb
      ? this.ext.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT
      : this.ext.COMPRESSED_RGBA_BPTC_UNORM_EXT

    let dstGlTex = null
    let a = null
    this._beginGl(flipY)
    try {
      a = this._alanAl()
      let level0Tex = a.texSrcRaw
      gl.bindTexture(gl.TEXTURE_2D, a.texSrcRaw)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source)

      let curSlot = -1
      if (srcW !== dstW || srcH !== dstH) {
        curSlot = 0
        this._ensureMipTex(a, 0, dstW, dstH)
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboBlit)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, a.texMip[0], 0)
        gl.viewport(0, 0, dstW, dstH)
        gl.useProgram(this.progBlit)
        gl.bindTexture(gl.TEXTURE_2D, a.texSrcRaw)
        gl.uniform1i(this.uBlitSrc, 0)
        gl.uniform2f(this.uBlitDstSize, dstW, dstH)
        gl.uniform2i(this.uBlitSrcSize, srcW, srcH)
        gl.uniform1i(this.uBlitIsSrgb, isSrgb ? 1 : 0)
        gl.uniform1i(this.uBlitDownsample, 0)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        level0Tex = a.texMip[0]
      }

      dstGlTex = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, dstGlTex)
      gl.texStorage2D(gl.TEXTURE_2D, numLevels, internalFmt, dstW, dstH)

      let curTex = level0Tex
      let lw = dstW
      let lh = dstH
      let nextSlot = curSlot === 0 ? 1 : 0

      for (let level = 0; level < numLevels; level++) {
        const bw = Math.ceil(lw / 4)
        const bh = Math.ceil(lh / 4)
        const pboSlot = level & 1
        const byteLen = this._drawAndPackBand(a, curTex, lw, lh, bw, bh, 0, opaque, pboSlot)
        this._uploadBandFromPbo(a, dstGlTex, level, 0, lw, lh, internalFmt, byteLen, pboSlot, bw, bh)

        if (level + 1 < numLevels) {
          const nw = Math.max(1, lw >> 1)
          const nh = Math.max(1, lh >> 1)
          this._downsampleInto(a, curTex, lw, lh, nextSlot, nw, nh, isSrgb)
          curTex = a.texMip[nextSlot]
          nextSlot = 1 - nextSlot
          lw = nw
          lh = nh
        }
      }

      const wrapped = this._wrapPcTexture(dstGlTex, dstW, dstH, numLevels, internalFmt, {
        name, isSrgb, addressU, addressV, anisotropy
      })
      this._endGl()

      const elapsed = performance.now() - t0
      this.stats.encodedCount++
      this.stats.lastMs = elapsed
      this.stats.totalMs += elapsed
      if (elapsed > this.stats.maxMs) this.stats.maxMs = elapsed
      this.stats.totalSrcBytesEst += Math.round(dstW * dstH * 4 * 1.334)
      this.stats.totalBc7Bytes += wrapped.bc7Bytes
      return wrapped.pcTex
    } catch (err) {
      if (dstGlTex) gl.deleteTexture(dstGlTex)
      this._endGl()
      console.warn('BC7 kodlama hatası, eski yola düşülüyor:', err)
      return null
    } finally {
      this._alanBirak(a)
    }
  }

  
  kareBasi(piksel, bayt) { this.pay = { piksel, bayt } }

  
  createTileJob(source, {
    name = 'bc7_karo',
    maxDim = 2048,
    isSrgb = true,
    opaque = true,
    flipY = false,
    addressU = pc.ADDRESS_CLAMP_TO_EDGE,
    addressV = pc.ADDRESS_CLAMP_TO_EDGE,
    anisotropy = null,
    atla = 0,
    bandBlocksY = 64
  } = {}) {
    if (!this.supported || !source) return null
    this._derle()
    if (!this.supported) return null
    const srcW = source.width || source.naturalWidth || 0
    const srcH = source.height || source.naturalHeight || 0
    if (srcW < 2 || srcH < 2) return null

    const scale = Math.max(srcW, srcH) > maxDim ? (maxDim / Math.max(srcW, srcH)) : 1.0
    const tabanW = alignDim4(srcW * scale, maxDim)
    const tabanH = alignDim4(srcH * scale, maxDim)
    const dstW = atla ? alignDim4(tabanW / 2 ** atla) : tabanW
    const dstH = atla ? alignDim4(tabanH / 2 ** atla) : tabanH
    return {
      source, srcW, srcH, tabanW, tabanH, atla, dstW, dstH,
      numLevels: calcMipCount(dstW, dstH),
      internalFmt: this.mobile ? (isSrgb ? this.mobile.srgb : this.mobile.rgba) : isSrgb ? this.ext.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT : this.ext.COMPRESSED_RGBA_BPTC_UNORM_EXT,
      name, isSrgb, opaque, flipY, addressU, addressV, anisotropy,
      bandBlocksY: Math.max(16, bandBlocksY),
      phase: 'init',
      alan: null,
      pbo: null,
      dstGlTex: null, tex: null, slot: -1, lw: dstW, lh: dstH, level: 0, bandY: 0,
      bant: [],
      off: 0, totalCpuMs: 0, steps: 0
    }
  }

  _pboAl(boy) {
    const gl = this.gl
    this._pbolar ??= []
    let en = null
    for (const p of this._pbolar) if (!p.dolu && p.boy >= boy && (!en || p.boy < en.boy)) en = p
    if (!en) {
      en = { b: gl.createBuffer(), boy: Math.max(boy, 131072) }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, en.b)
      gl.bufferData(gl.PIXEL_PACK_BUFFER, en.boy, gl.STREAM_COPY)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
      this._pbolar.push(en)
    }
    en.dolu = true
    return en
  }

  _pboBirak(p) {
    if (!p) return
    p.dolu = false
    const bos = this._pbolar.filter(x => !x.dolu)
    if (bos.length > (this.phone ? 2 : 24) || p.boy > 3e6) { this.gl.deleteBuffer(p.b); this._pbolar.splice(this._pbolar.indexOf(p), 1) }
  }

  
  _hazirla(job) {
    const gl = this.gl
    job.tex = job.alan.texSrcRaw
    if (job.srcW !== job.tabanW || job.srcH !== job.tabanH) {
      job.slot = 0
      this._downsampleInto(job.alan, job.tex, job.srcW, job.srcH, 0, job.tabanW, job.tabanH, job.isSrgb, false)
      job.tex = job.alan.texMip[0]
    }
    for (let k = 1, w = job.tabanW, h = job.tabanH; k <= job.atla; k++) {
      const slot = job.slot === 0 ? 1 : 0
      const nw = k === job.atla ? job.dstW : Math.max(1, w >> 1)
      const nh = k === job.atla ? job.dstH : Math.max(1, h >> 1)
      this._downsampleInto(job.alan, job.tex, w, h, slot, nw, nh, job.isSrgb, nw === w >> 1 && nh === h >> 1)
      job.tex = job.alan.texMip[slot]
      job.slot = slot
      w = nw
      h = nh
    }
    if (job.alan.sinif < 0 && job.tex !== job.alan.texSrcRaw) {
      gl.bindTexture(gl.TEXTURE_2D, job.alan.texSrcRaw)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    }
    job.dstGlTex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, job.dstGlTex)
    gl.texStorage2D(gl.TEXTURE_2D, job.numLevels, job.internalFmt, job.dstW, job.dstH)
    if (this.usePbo) job.pbo = this._pboAl(calcBc7VramBytes(job.dstW, job.dstH, true))
    job.phase = 'ciz'
  }

  
  _bantCiz(job) {
    const gl = this.gl
    const bw = Math.ceil(job.lw / 4), top = Math.ceil(job.lh / 4)
    const bh = Math.min(job.bandBlocksY, top - job.bandY)
    const len = bw * bh * 16
    const dogrudan = this.progBlok && this.usePbo
    if (dogrudan) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.useProgram(this.progBlok)
      gl.bindTexture(gl.TEXTURE_2D, job.tex)
      gl.uniform2i(this.blokBoy, job.lw, job.lh)
      gl.uniform1i(this.blokOpak, job.opaque ? 1 : 0)
      gl.uniform1i(this.blokY, job.bandY)
      gl.bindBufferRange(gl.TRANSFORM_FEEDBACK_BUFFER, 0, job.pbo.b, job.off, len)
      gl.enable(gl.RASTERIZER_DISCARD)
      gl.beginTransformFeedback(gl.POINTS)
      try {
        gl.drawArrays(gl.POINTS, 0, bw * bh)
      } finally {
        gl.endTransformFeedback()
        gl.disable(gl.RASTERIZER_DISCARD)
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null)
      }
    } else {
      this._ensureOutUi(job.alan, bw, bh)
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboBc7)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, job.alan.texOutUi, 0)
      gl.viewport(0, 0, bw, bh)
      gl.useProgram(this.progBc7)
      gl.bindTexture(gl.TEXTURE_2D, job.tex)
      gl.uniform1i(this.uBc7Src, 0)
      gl.uniform2i(this.uBc7TexSize, job.lw, job.lh)
      gl.uniform1i(this.uBc7Opaque, job.opaque ? 1 : 0)
      gl.uniform1i(this.uBc7BlockYOffset, job.bandY)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const s = { level: job.level, y: job.bandY * 4, w: job.lw, h: Math.min(bh * 4, job.lh - job.bandY * 4), off: job.off, len }
    if (this.usePbo) {
      if (!dogrudan) {
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, job.pbo.b)
        gl.readPixels(0, 0, bw, bh, gl.RGBA_INTEGER, gl.UNSIGNED_INT, job.off)
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
      }
      const son = job.bant.at(-1)
      if (son?.level === s.level) { son.h += s.h; son.len += len } else job.bant.push(s)
      job.off += len
    } else {
      const px = new Uint32Array(len / 4)
      gl.readPixels(0, 0, bw, bh, gl.RGBA_INTEGER, gl.UNSIGNED_INT, px)
      gl.bindTexture(gl.TEXTURE_2D, job.dstGlTex)
      gl.compressedTexSubImage2D(gl.TEXTURE_2D, s.level, 0, s.y, s.w, s.h, job.internalFmt, new Uint8Array(px.buffer))
    }
    job.bandY += bh
    if (job.bandY >= top) {
      job.bandY = 0
      if (++job.level < job.numLevels) {
        const slot = job.slot === 0 ? 1 : 0
        const w = job.lw, h = job.lh
        job.lw = Math.max(1, w >> 1)
        job.lh = Math.max(1, h >> 1)
        this._downsampleInto(job.alan, job.tex, w, h, slot, job.lw, job.lh, job.isSrgb)
        job.tex = job.alan.texMip[slot]
        job.slot = slot
      }
    }
    return bw * bh * 16
  }

  
  stepTileJob(job) {
    if (!job || job.phase === 'done' || job.phase === 'aborted') return { done: true, tex: null, stepMs: 0 }
    const gl = this.gl
    const pay = this.pay ?? { piksel: 262144, bayt: 4194304 }
    const t0 = performance.now()
    if (job.phase === 'bekle') {
      const st = job.cit ? gl.clientWaitSync(job.cit, 0, 0) : gl.WAIT_FAILED
      if (st === gl.TIMEOUT_EXPIRED && t0 - job.citMs < 4000) return { done: false, tex: null, stepMs: 0, bekler: true }
      if (st === gl.WAIT_FAILED || st === gl.TIMEOUT_EXPIRED) {
        this.abortTileJob(job)
        return { done: true, tex: null, stepMs: 0 }
      }
      gl.deleteSync(job.cit)
      job.cit = null
      job.phase = 'koy'
    }
    if (job.phase === 'ciz' ? pay.piksel <= 0 : pay.bayt <= 0) return { done: false, tex: null, stepMs: 0, bekler: true }
    if (job.phase === 'init') {
      this._beginGl(job.flipY)
      job.alan = this._alanAl(Math.max(job.srcW, job.srcH, job.tabanW, job.tabanH))
      if (!job.alan) { this._endGl(); return { done: false, tex: null, stepMs: 0, bekler: true } }
    }

    this._beginGl(job.flipY)
    try {
      if (job.phase === 'init') {
        gl.bindTexture(gl.TEXTURE_2D, job.alan.texSrcRaw)
        if (job.alan.sinif > 0 && !job.source.pixels) {
          job.row = 0
          job.phase = 'serit'
        } else if (job.source.pixels instanceof ArrayBuffer) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, job.srcW, job.srcH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
          job.row = 0
          job.phase = 'rows'
        } else {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, job.source)
          pay.bayt -= job.srcW * job.srcH * 4
          job.phase = 'uploaded'
        }
      }
      if (job.phase === 'serit') {
        gl.bindTexture(gl.TEXTURE_2D, job.alan.texSrcRaw)
        const n = Math.max(32, Math.floor(1048576 / (job.srcW * 4)))
        while (job.row < job.srcH && pay.bayt > 0) {
          const rows = Math.min(n, job.srcH - job.row)
          gl.pixelStorei(gl.UNPACK_SKIP_ROWS, job.row)
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, job.row, job.srcW, rows, gl.RGBA, gl.UNSIGNED_BYTE, job.source)
          job.row += rows
          pay.bayt -= rows * job.srcW * 4
        }
        gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0)
        if (job.row >= job.srcH) job.phase = 'uploaded'
      }
      if (job.phase === 'rows') {
        const stride = job.srcW * 4
        gl.bindTexture(gl.TEXTURE_2D, job.alan.texSrcRaw)
        while (job.row < job.srcH && pay.bayt > 0) {
          const rows = Math.min(job.srcH - job.row, Math.max(1, Math.floor(1048576 / stride)))
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, job.row, job.srcW, rows, gl.RGBA, gl.UNSIGNED_BYTE,
            new Uint8Array(job.source.pixels, job.row * stride, rows * stride))
          job.row += rows
          pay.bayt -= rows * stride
        }
        if (job.row === job.srcH) { job.phase = 'uploaded'; job.source.pixels = null }
      }
      if (job.phase === 'uploaded' && pay.piksel > 0) {
        this._hazirla(job)
        pay.piksel -= job.srcW * job.srcH * 0.1
      }
      if (job.phase === 'ciz') {
        while (job.level < job.numLevels && pay.piksel > 0) pay.piksel -= this._bantCiz(job)
        if (job.level >= job.numLevels) {
          if (job.alan.sinif < 0) job.alan.kucult = true
          this._isAlaniBirak(job)
          if (this.usePbo) {
            job.cit = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
            job.citMs = t0
            job.phase = 'bekle'
          } else job.phase = 'finish'
        }
      } else if (job.phase === 'koy') {
        gl.bindTexture(gl.TEXTURE_2D, job.dstGlTex)
        gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, job.pbo.b)
        while (job.bant.length && pay.bayt > 0) {
          const s = job.bant.shift()
          gl.compressedTexSubImage2D(gl.TEXTURE_2D, s.level, 0, s.y, s.w, s.h, job.internalFmt, s.len, s.off)
          pay.bayt -= s.len
        }
        gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null)
        if (!this._pboSinandi) {
          this._pboSinandi = true
          if (gl.getError() !== gl.NO_ERROR) {
            this.usePbo = false
            this.stats.pboFailed = true
            throw new Error('PBO aktarımı desteklenmiyor')
          }
        }
        if (!job.bant.length) { this._pboBirak(job.pbo); job.pbo = null; job.phase = 'finish' }
      }

      const bitti = job.phase === 'finish'
      const wrapped = bitti ? this._wrapPcTexture(job.dstGlTex, job.dstW, job.dstH, job.numLevels, job.internalFmt, job) : null
      this._endGl()
      const stepMs = performance.now() - t0
      job.totalCpuMs += stepMs
      job.steps++
      if (!bitti) return { done: false, tex: null, stepMs }
      job.phase = 'done'
      this.stats.encodedCount++
      this.stats.lastMs = stepMs
      this.stats.totalMs += job.totalCpuMs
      if (stepMs > this.stats.maxMs) this.stats.maxMs = stepMs
      this.stats.totalSrcBytesEst += Math.round(job.dstW * job.dstH * 4 * 1.334)
      this.stats.totalBc7Bytes += wrapped.bc7Bytes
      return { done: true, tex: wrapped.pcTex, stepMs, totalCpuMs: job.totalCpuMs, steps: job.steps }
    } catch (err) {
      this.abortTileJob(job)
      this._endGl()
      console.warn('Aşamalı BC7 kodlama hatası:', err)
      return { done: true, tex: null, stepMs: performance.now() - t0, error: err }
    }
  }

  abortTileJob(job) {
    if (!job || job.phase === 'done' || job.phase === 'aborted') return
    if (job.cit) { this.gl.deleteSync(job.cit); job.cit = null }
    if (job.dstGlTex) {
      try { this.gl.deleteTexture(job.dstGlTex) } catch {  }
      job.dstGlTex = null
    }
    if (job.pbo) { this._pboBirak(job.pbo); job.pbo = null }
    job.phase = 'aborted'
    this._isAlaniBirak(job)
  }

  _isAlaniBirak(job) {
    this._alanBirak(job.alan)
    job.alan = null
  }

  
  shrinkScratch() {
    if (!this.supported) return
    for (const a of [...this._alanlar]) {
      if (a.dolu) a.kucult = true
      else this._alanSil(a)
    }
    for (const p of (this._pbolar ?? []).filter(x => !x.dolu)) { this.gl.deleteBuffer(p.b); this._pbolar.splice(this._pbolar.indexOf(p), 1) }
  }

  
}
