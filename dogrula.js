

const N = 16
const REF = 256
const ARA = 32

const GOZE_ESIK = 28
const ORT_ESIK = 8
const MIP_ESIK = 18
const SURUCU_MIP_ESIK = 40

const VERT = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID & 1) << 2, (gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(p, 0.0, 1.0);
}`

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
out vec4 oCol;
vec3 l2s(vec3 c) {
  vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  return clamp(mix(c * 12.92, hi, step(vec3(0.0031308), c)), vec3(0.0), vec3(1.0));
}
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  float lod = float(px.y / ${N});
  vec2 cell = vec2(px.x, px.y % ${N});

  ivec2 n = clamp((textureSize(uTex, int(lod)) + ivec2(${N * 2 - 1})) / ${N * 2}, ivec2(1), ivec2(64));
  vec3 s = vec3(0.0);
  float a = 1.0;
  for (int y = 0; y < n.y; y++) {
    for (int x = 0; x < n.x; x++) {
      vec4 c = textureLod(uTex, (cell + (vec2(x, y) + 0.5) / vec2(n)) / float(${N}), lod);
      s += c.rgb;
      a = min(a, c.a);
    }
  }
  oCol = vec4(l2s(s / float(n.x * n.y)), a);
}`

const S2L = new Float32Array(256)
for (let i = 0; i < 256; i++) {
  const c = i / 255
  S2L[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
const l2s = c => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)


export function referansKur(px) {
  const ara = new Float32Array(ARA * ARA * 3)
  const k = REF / ARA
  for (let y = 0, i = 0; y < REF; y++) {
    const gy = ((y / k) | 0) * ARA
    for (let x = 0; x < REF; x++, i += 4) {
      const g = (gy + ((x / k) | 0)) * 3
      ara[g] += S2L[px[i]]
      ara[g + 1] += S2L[px[i + 1]]
      ara[g + 2] += S2L[px[i + 2]]
    }
  }
  for (let i = 0; i < ara.length; i++) ara[i] /= k * k
  const goze = new Float32Array(N * N * 3)
  const m = ARA / N
  for (let y = 0; y < ARA; y++) {
    for (let x = 0; x < ARA; x++) {
      for (let j = 0; j < 3; j++) goze[(((y / m) | 0) * N + ((x / m) | 0)) * 3 + j] += ara[(y * ARA + x) * 3 + j] / (m * m)
    }
  }
  return { goze: goze.map(l2s), ara }
}


function parcaOrtalama(ara, fx, fy) {
  const s = [0, 0, 0]
  let t = 0
  for (let y = 0; y < ARA; y++) {
    const wy = Math.min(1, Math.max(0, fy * ARA - y))
    for (let x = 0; x < ARA; x++) {
      const w = wy * Math.min(1, Math.max(0, fx * ARA - x))
      if (!w) continue
      const i = (y * ARA + x) * 3
      s[0] += w * ara[i]; s[1] += w * ara[i + 1]; s[2] += w * ara[i + 2]
      t += w
    }
  }
  return s.map(v => l2s(v / t))
}


export function gozeKiyasla(px, ref, seviye, w, h, surucuMip = false) {
  const r = { tamam: true, neden: null, goze: 0, ort: 0, mip: 0 }

  let fx = 1, fy = 1
  for (let l = 0; l < seviye; l++) {
    const ort = [0, 0, 0]
    let fark = 0
    for (let g = 0; g < N * N; g++) {
      const i = (l * N * N + g) * 4
      if (px[i + 3] < 250) return { ...r, tamam: false, neden: `mip ${l} eksik` }
      for (let j = 0; j < 3; j++) {
        ort[j] += S2L[px[i + j]] / (N * N)
        if (l > 1) continue
        const d = Math.abs(px[i + j] - ref.goze[g * 3 + j])
        fark += d / (N * N * 3)
        if (d > r.goze) r.goze = d
      }
    }
    if (l < 2) {
      r.ort = Math.max(r.ort, fark)
    } else if (!surucuMip || Math.min(w, h) >= 16) {
      const p = parcaOrtalama(ref.ara, fx, fy)
      const t = surucuMip ? parcaOrtalama(ref.ara, 1, 1) : p
      for (let j = 0; j < 3; j++) r.mip = Math.max(r.mip, Math.min(Math.abs(l2s(ort[j]) - p[j]), Math.abs(l2s(ort[j]) - t[j])))
    }
    if (w > 1) { fx *= (w >> 1) * 2 / w; w >>= 1 }
    if (h > 1) { fy *= (h >> 1) * 2 / h; h >>= 1 }
  }
  if (r.goze > GOZE_ESIK) r.neden = `goze farki ${r.goze.toFixed(0)}`
  else if (r.ort > ORT_ESIK) r.neden = `ortalama fark ${r.ort.toFixed(0)}`
  else if (r.mip > (surucuMip ? SURUCU_MIP_ESIK : MIP_ESIK)) r.neden = `mip farki ${r.mip.toFixed(0)}`
  r.tamam = !r.neden
  return r
}


export async function referansIzgara(blob) {
  const bm = await createImageBitmap(blob, { resizeWidth: REF, resizeHeight: REF, resizeQuality: 'low' })
  return bitmapIzgara(bm)
}

let refCtx = null
export function bitmapIzgara(src, kapat = true) {
  if (!refCtx) {
    const cv = document.createElement('canvas')
    cv.width = cv.height = REF
    refCtx = cv.getContext('2d', { willReadFrequently: true })
    refCtx.imageSmoothingQuality = 'medium'
  }
  refCtx.drawImage(src, 0, 0, REF, REF)
  if (kapat) src.close?.()
  return referansKur(refCtx.getImageData(0, 0, REF, REF).data)
}

export class KaroDogrulayici {
  
  constructor(gl, glDurum) {
    this.gl = gl
    this.glDurum = glDurum
    const prog = gl.createProgram()
    for (const [tip, kod] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const sh = gl.createShader(tip)
      gl.shaderSource(sh, kod)
      gl.compileShader(sh)
      gl.attachShader(prog, sh)
      gl.deleteShader(sh)
    }
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('Karo doğrulayıcı: ' + gl.getProgramInfoLog(prog))
    this.prog = prog
    this.uTex = gl.getUniformLocation(prog, 'uTex')
    this.fbo = gl.createFramebuffer()
    this.vao = gl.createVertexArray()
    this.hedef = null
    this.bosPbo = []
  }

  
  baslat(glTex, seviye, w, h, surucuMip = false) {
    const gl = this.gl
    const boy = N * N * 4 * seviye
    this.glDurum.basla(this.vao)
    if (!this.hedef) {
      this.hedef = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, this.hedef)
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, N, N * 14)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.hedef, 0)
    gl.viewport(0, 0, N, N * seviye)
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0])
    gl.useProgram(this.prog)
    gl.uniform1i(this.uTex, 0)
    gl.bindTexture(gl.TEXTURE_2D, glTex)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    let pbo = this.bosPbo.pop()
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo ?? (pbo = gl.createBuffer()))
    gl.bufferData(gl.PIXEL_PACK_BUFFER, boy, gl.STREAM_READ)
    gl.readPixels(0, 0, N, N * seviye, gl.RGBA, gl.UNSIGNED_BYTE, 0)
    const cit = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    this.glDurum.bitir()
    gl.flush()
    return { pbo, cit, boy, seviye, w, h, surucuMip }
  }

  
  bak(is, ref) {
    const gl = this.gl
    if (!is.cit) return { tamam: false, neden: 'ekran karti yanit vermedi' }
    if (gl.getSyncParameter(is.cit, gl.SYNC_STATUS) !== gl.SIGNALED) return null
    const px = new Uint8Array(is.boy)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, is.pbo)
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    this.birak(is)
    return gozeKiyasla(px, ref, is.seviye, is.w, is.h, is.surucuMip)
  }

  birak(is) {
    this.gl.deleteSync(is.cit)
    this.bosPbo.push(is.pbo)
  }
}
