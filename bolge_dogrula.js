
import { KaroDogrulayici } from './dogrula.js'

export const ESIK = { GOZE_ESIK: 28, ORT_ESIK: 8, MIP_ESIK: 18, SURUCU_MIP_ESIK: 40 }
const N = 16, ARA = 32, SEV = 14

const VERT = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID & 1) << 2, (gl_VertexID & 2) << 1) - 1.0, 0.0, 1.0); }`
const FRAG = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uOlcu;
uniform sampler2D uRef;
uniform int uSeviye;
uniform vec4 uBek[${SEV}];
uniform vec3 uTam;
uniform float uMipEsik;
uniform int uSurucu;
out vec4 oCol;
vec3 s2l(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
vec3 l2s(vec3 c) { return 255.0 * mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
void main() {
  for (int l = 0; l < uSeviye; l++) {
    vec3 ort = vec3(0.0);
    float fark = 0.0;
    for (int g = 0; g < 256; g++) {
      ivec2 p = ivec2(g & 15, g >> 4);
      vec4 c = texelFetch(uOlcu, ivec2(p.x, p.y + l * 16), 0);
      if (c.a * 255.0 < 249.5) discard;
      ort += s2l(c.rgb) / 256.0;
      if (l > 1) continue;
      vec3 d = abs(c.rgb * 255.0 - texelFetch(uRef, p, 0).rgb);
      if (max(d.r, max(d.g, d.b)) > ${ESIK.GOZE_ESIK}.0) discard;
      fark += (d.r + d.g + d.b) / 768.0;
    }
    if (l < 2) { if (fark > ${ESIK.ORT_ESIK}.0) discard; continue; }
    if (uBek[l].w < 0.5) continue;
    vec3 o = l2s(ort), d = abs(o - uBek[l].rgb);
    if (uSurucu == 1) d = min(d, abs(o - uTam));
    if (max(d.r, max(d.g, d.b)) > uMipEsik) discard;
  }
  oCol = vec4(1.0);
}`

const l2s = c => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)

function parca(ara, fx, fy) {
  let r = 0, g = 0, b = 0, t = 0
  for (let y = 0; y < ARA; y++) {
    const wy = Math.min(1, Math.max(0, fy * ARA - y))
    if (!wy) break
    for (let x = 0; x < ARA; x++) {
      const w = wy * Math.min(1, Math.max(0, fx * ARA - x))
      if (!w) break
      const i = (y * ARA + x) * 3
      r += w * ara[i]; g += w * ara[i + 1]; b += w * ara[i + 2]; t += w
    }
  }
  return [l2s(r / t), l2s(g / t), l2s(b / t)]
}

export function beklenenler(ref, seviye, w, h, surucuMip) {
  const out = new Float32Array(SEV * 4)
  let fx = 1, fy = 1
  for (let l = 0; l < seviye; l++) {
    if (l > 1 && (!surucuMip || Math.min(w, h) >= 16)) out.set([...parca(ref.ara, fx, fy), 1], l * 4)
    if (w > 1) { fx *= (w >> 1) * 2 / w; w >>= 1 }
    if (h > 1) { fy *= (h >> 1) * 2 / h; h >>= 1 }
  }
  return out
}

export class SorguDogrulayici extends KaroDogrulayici {
  constructor(gl, glDurum) {
    super(gl, glDurum)
    const pr = gl.createProgram()
    for (const [t, k] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(t)
      gl.shaderSource(s, k)
      gl.compileShader(s)
      gl.attachShader(pr, s)
      gl.deleteShader(s)
    }
    gl.linkProgram(pr)
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('Sorgulu doğrulayıcı: ' + gl.getProgramInfoLog(pr))
    this.prK = pr
    this.u = Object.fromEntries(['uOlcu', 'uRef', 'uSeviye', 'uBek[0]', 'uTam', 'uMipEsik', 'uSurucu'].map(a => [a, gl.getUniformLocation(pr, a)]))
    this.bosSorgu = []
  }

  baslat(glTex, seviye, w, h, surucuMip = false, ref = null) {
    const gl = this.gl
    this.glDurum.basla(this.vao)
    const doku = (fmt, en, boy) => {
      const t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, en, boy)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
      return t
    }
    if (!this.refTex) {
      this.hedef = doku(gl.RGBA8, N, N * SEV)
      this.refTex = doku(gl.RGBA32F, N, N)
      this.tekTex = doku(gl.RGBA8, 1, 1)
      this.tekFbo = gl.createFramebuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.tekFbo)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tekTex, 0)
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.hedef, 0)
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo)
    gl.viewport(0, 0, N, N * seviye)
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0])
    gl.useProgram(this.prog)
    gl.uniform1i(this.uTex, 0)
    gl.bindTexture(gl.TEXTURE_2D, glTex)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    const px = new Float32Array(N * N * 4)
    for (let i = 0; i < N * N; i++) { px[i * 4] = ref.goze[i * 3]; px[i * 4 + 1] = ref.goze[i * 3 + 1]; px[i * 4 + 2] = ref.goze[i * 3 + 2] }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.tekFbo)
    gl.viewport(0, 0, 1, 1)
    gl.useProgram(this.prK)
    gl.activeTexture(gl.TEXTURE1)
    const onceki = gl.TEXTURE1
    gl.bindTexture(gl.TEXTURE_2D, this.refTex)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.FLOAT, px)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.hedef)
    const u = this.u
    gl.uniform1i(u.uOlcu, 0)
    gl.uniform1i(u.uRef, 1)
    gl.uniform1i(u.uSeviye, seviye)
    gl.uniform4fv(u['uBek[0]'], beklenenler(ref, seviye, w, h, surucuMip))
    gl.uniform3fv(u.uTam, parca(ref.ara, 1, 1))
    gl.uniform1f(u.uMipEsik, surucuMip ? ESIK.SURUCU_MIP_ESIK : ESIK.MIP_ESIK)
    gl.uniform1i(u.uSurucu, surucuMip ? 1 : 0)
    const sorgu = this.bosSorgu.pop() ?? gl.createQuery()
    if (!sorgu) { this.glDurum.bitir(); throw new Error('Sorgu oluşturulamadı') }
    gl.beginQuery(gl.ANY_SAMPLES_PASSED, sorgu)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.endQuery(gl.ANY_SAMPLES_PASSED)
    gl.activeTexture(onceki)
    gl.bindTexture(gl.TEXTURE_2D, null)
    gl.activeTexture(gl.TEXTURE0)
    this.glDurum.bitir()
    return { sorgu }
  }

  birak(is) { if (is.sorgu) this.gl.deleteQuery(is.sorgu) }

  destroy() {
    const gl = this.gl
    for (const q of this.bosSorgu.splice(0)) gl.deleteQuery(q)
    for (const t of [this.hedef, this.refTex, this.tekTex]) if (t) gl.deleteTexture(t)
    for (const f of [this.fbo, this.tekFbo]) if (f) gl.deleteFramebuffer(f)
    for (const p of [this.prog, this.prK]) gl.deleteProgram(p)
    gl.deleteVertexArray(this.vao)
  }

  bak(is) {
    const gl = this.gl
    if (!gl.getQueryParameter(is.sorgu, gl.QUERY_RESULT_AVAILABLE)) return null
    const tamam = !!gl.getQueryParameter(is.sorgu, gl.QUERY_RESULT)
    this.bosSorgu.push(is.sorgu)
    return { tamam, neden: tamam ? null : 'kaynakla tutmuyor', goze: 0, ort: 0, mip: 0 }
  }
}
