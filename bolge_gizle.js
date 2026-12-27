
import { glBasla, glBitir } from './bc7.js'

const PAY = 0.25, PAY_TEL = 0.1
const HUCRE = 3.2


const UZAK_PAY = 0.15, UZAK_EN = 2.5


const UFAK = 0.0085, UFAK_BOL = 8
const SABIR = 2
const KARE_SORGU = 140
const DONUS = 0.99999

const VERT = `#version 300 es
uniform mat4 uVP;
uniform vec3 uMin, uMax;
void main() {
  int i = gl_VertexID, y = i / 6, k = i % 6;
  vec2 q = vec2(k == 1 || k == 2 || k == 4, k == 2 || k == 4 || k == 5);
  float s = float(y & 1);
  vec3 p = y < 2 ? vec3(s, q) : y < 4 ? vec3(q.x, s, q.y) : vec3(q, s);
  gl_Position = uVP * vec4(mix(uMin, uMax, p), 1.0);
}`
const FRAG = `#version 300 es
precision mediump float;
out vec4 o;
void main() { o = vec4(1.0); }`

export class Gizleme {
  constructor({ app, camera, malzeme, phone = false }) {
    this.app = app
    this.pay = phone ? PAY_TEL : PAY
    this.uzakPay = phone ? 0 : UZAK_PAY
    this.ufakAcik = phone
    this.dev = app.graphicsDevice
    this.camera = camera
    this.malzeme = malzeme
    this.kume = []
    this.bolge = []
    this.kare = 0
    this.bos = []
    this.acik = true

    app.on('prerender', () => { try { this.guncelle() } catch (e) { console.warn('[gizleme] kapatıldı:', e); this.kapat() } })

    app.scene.on('postrender:layer', (cam, katman, saydam) => {
      if (saydam || katman.id !== pc.LAYERID_WORLD || cam !== camera.camera) return
      try { this._sorgula() } catch (e) { console.warn('[gizleme] kapatıldı:', e); this.kapat() }
    })
  }

  kapat() { this.acik = false; for (const k of this.kume) this._goster(k, true) }

  
  * ekle(ad, mis) {
    const B = { ad, kume: [], a: [1e9, 1e9, 1e9], b: [-1e9, -1e9, -1e9], ekranda: true }
    const izgara = new Map()
    let n = 0
    for (const mi of mis) {
      const kutu = mi.aabb, c = kutu.center, h = kutu.halfExtents
      const buyuk = Math.max(h.x, h.y, h.z) > HUCRE

      const k = buyuk ? 'b' + n : [c.x, c.y / 1.5, c.z].map(v => Math.floor(v / HUCRE)).join()
      let g = izgara.get(k)
      if (!g) izgara.set(k, g = { mis: [], a: [1e9, 1e9, 1e9], b: [-1e9, -1e9, -1e9], gorunur: true, ekranda: true, red: 0, sorgu: null })
      g.mis.push(mi)


      mi.isVisibleFunc = cam => (!this.acik || (B.ekranda && g.ekranda)) && cam.frustum.containsAabb(kutu)
      for (const [i, e] of ['x', 'y', 'z'].entries()) { g.a[i] = Math.min(g.a[i], c[e] - h[e] - this.pay); g.b[i] = Math.max(g.b[i], c[e] + h[e] + this.pay) }
      if (this.ufakAcik) (g.ufak ??= []).push([mi, c.x, c.y, c.z, 2 * h.length()])
      if (++n % 60 === 0) yield true
    }
    for (const g of izgara.values()) {

      g.yuk = g.mis.length + g.mis.reduce((n, m) => n + m.mesh.primitive[0].count, 0) / 6000
      this.kume.push(g)
      B.kume.push(g)
      for (let i = 0; i < 3; i++) { B.a[i] = Math.min(B.a[i], g.a[i]); B.b[i] = Math.max(B.b[i], g.b[i]) }
    }


    const p = this.camera.getPosition()
    const d = Math.hypot(Math.max(0, B.a[0] - p.x, p.x - B.b[0]), Math.max(0, B.a[2] - p.z, p.z - B.b[2]))
    if (d > 12 && this.acik) for (const g of B.kume) { g.ilk = true; g.red = 0; this._goster(g, false) }
    this.bolge.push(B)
    yield true
  }

  _goster(k, v) {
    if (k.gorunur === v) return
    k.gorunur = v
    for (const mi of k.mis) mi.visible = v && !mi._ufak
  }

  
  _ufaklar(p) {
    const sinir = UFAK * Math.tan(this.camera.camera.fov * Math.PI / 360) / 0.7
    for (let i = this.ufakSira = ((this.ufakSira ?? -1) + 1) % UFAK_BOL; i < this.kume.length; i += UFAK_BOL) {
      const k = this.kume[i]
      if (k.gorunur) for (const [mi, x, y, z, boy] of k.ufak) {
        const u = boy / Math.max(0.1, Math.hypot(x - p.x, y - p.y, z - p.z) - boy / 2) < sinir * (mi._ufak ? 1.15 : 1)
        if (u !== !!mi._ufak) { mi._ufak = u; mi.visible = !u }
      }
    }
  }

  
  guncelle() {
    if (!this.acik) return
    const gl = this.dev.gl, p = this.camera.getPosition()
    const kapali = this.malzeme._surfaceIdActive
    if (this.ufakAcik) this._ufaklar(p)
    else if (!kapali && !document.hidden) {


      const t = performance.now(), dt = t - (this.zaman ?? t)
      this.zaman = t
      if (dt > 0 && dt < 200) {
        this.sure = (this.sure ?? 16) * 0.96 + Math.min(dt, 60) * 0.04
        this.esik = Math.min(12, Math.max(0, (this.esik ?? 0) + (this.sure > 29 ? 0.25 : this.sure < 21 ? -0.15 : 0)))
      }
    }

    const c = this.camera.camera
    this.vp ??= new pc.Mat4()
    this.vp.mul2(c.projectionMatrix, c.viewMatrix)
    const f = this.f ??= new pc.Frustum()
    f.setFromMat4(this.vp)
    this.yon = this._yon()

    const o = this.son ??= p.clone()
    if (p.distance(o) > 1.5) for (const k of this.kume) {
      k.yer = null; k.red = 0; if (k.sorgu) k.gecersiz = true
      if (Math.hypot(Math.max(0, k.a[0] - p.x, p.x - k.b[0]), Math.max(0, k.a[2] - p.z, p.z - k.b[2])) < 12) { k.ilk = false; this._goster(k, true) }
    }
    o.copy(p)
    for (const B of this.bolge) {
      const once = B.ekranda
      B.ekranda = kapali || this._ekranda(f, B)
      if (B.ekranda || once) this._bolge(B, gl, p, f, kapali)
    }
  }

  _bolge(B, gl, p, f, kapali) {
    for (const k of B.kume) {
      if (k.sorgu && gl.getQueryParameter(k.sorgu, gl.QUERY_RESULT_AVAILABLE)) {
        const g = gl.getQueryParameter(k.sorgu, gl.QUERY_RESULT)
        this.bos.push(k.sorgu)
        k.sorgu = null
        if (k.gecersiz) k.gecersiz = false
        else if (!g && !k.soruTam && this._dondu(k.soruYon)) k.red = 0
        else {
          k.yer = k.soruYer
          k.tam = k.soruTam
          k.yon = k.soruYon
          k.ilk = false
          if (g) { k.red = 0; this._goster(k, true) } else if (++k.red >= SABIR) this._goster(k, false)
        }
      }
      const a = k.a, b = k.b
      k.icinde = p.x > a[0] - 0.2 && p.x < b[0] + 0.2 && p.y > a[1] - 0.2 && p.y < b[1] + 0.2 && p.z > a[2] - 0.2 && p.z < b[2] + 0.2
      k.ekranda = this._ekranda(f, k)
      k.yakin = p.x > a[0] - 9 && p.x < b[0] + 9 && p.z > a[2] - 9 && p.z < b[2] + 9
      if (k.yuk < this.esik) k.icinde = true
      if (kapali || k.icinde) { k.red = 0; k.yer = null; k.ilk = false; if (k.sorgu) k.gecersiz = true; this._goster(k, true) } else if (!k.ekranda) {
        if (k.sorgu) k.gecersiz = true
        k.disarida = true
      } else if (k.disarida) {
        k.disarida = false
        const y = k.yer


        k.ilk = false
        if (!y || Math.hypot(p.x - y[0], p.y - y[1], p.z - y[2]) > this.pay) {
          k.yer = null
          k.red = 0
          this._goster(k, true)
        }
      }
      if (!k.gorunur && k.ekranda && (k.ilk ? k.yakin : !k.tam && this._dondu(k.yon))) { k.ilk = false; k.yer = null; k.red = 0; if (k.sorgu) k.gecersiz = true; this._goster(k, true) }
    }
  }

  
  _yon() {
    const m = this.camera.getWorldTransform().data
    return [m[8], m[9], m[10], m[4], m[5], m[6]]
  }

  _dondu(o) {
    const y = this.yon
    return !o || o[0] * y[0] + o[1] * y[1] + o[2] * y[2] < DONUS || o[3] * y[3] + o[4] * y[4] + o[5] * y[5] < DONUS
  }

  
  _tamEkranda(k) {
    const m = this.vp.data
    for (let i = 0; i < 8; i++) {
      const x = i & 1 ? k.b[0] : k.a[0], y = i & 2 ? k.b[1] : k.a[1], z = i & 4 ? k.b[2] : k.a[2]
      const w = m[3] * x + m[7] * y + m[11] * z + m[15]
      if (w < 0.05 || Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12]) > w || Math.abs(m[1] * x + m[5] * y + m[9] * z + m[13]) > w) return false
    }
    return true
  }

  _ekranda(f, k) {


    const d = f.planeData, a = k.a, b = k.b
    for (let i = 0; i < 24; i += 4) {
      const x = d[i], y = d[i + 1], z = d[i + 2]
      if (x * (x > 0 ? b[0] : a[0]) + y * (y > 0 ? b[1] : a[1]) + z * (z > 0 ? b[2] : a[2]) + d[i + 3] < 0) return false
    }
    return true
  }

  _kur() {
    const gl = this.dev.gl, pr = this.pr = gl.createProgram()
    for (const [t, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(pr, h) }
    gl.linkProgram(pr)
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr))
    this.uVP = gl.getUniformLocation(pr, 'uVP')
    this.uMin = gl.getUniformLocation(pr, 'uMin')
    this.uMax = gl.getUniformLocation(pr, 'uMax')
    this.vao = gl.createVertexArray()
  }

  
  _sorgula() {
    this.kare++
    if (!this.acik || !this.kume.length || this.malzeme._surfaceIdActive) return
    const L = []
    let i = 0
    for (const B of this.bolge) if (B.ekranda) for (const k of B.kume) {
      i++
      if (!k.sorgu && k.ekranda && !k.icinde && (!k.yer || k.red || (i + this.kare) % (k.gorunur ? 6 : 1) === 0)) L.push(k)
    }
    if (!L.length) return
    if (!this.pr) this._kur()
    const gl = this.dev.gl, dev = this.dev

    if (L.length > KARE_SORGU) L.sort((a, b) => (a.sorulan || 0) - (b.sorulan || 0) - 3 * (a.yakin - b.yakin)).length = KARE_SORGU
    const hedef = dev.activeFramebuffer, vp = [dev.vx, dev.vy, dev.vw, dev.vh]
    glBasla(dev, this.vao)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.depthMask(false)
    gl.colorMask(false, false, false, false)
    gl.useProgram(this.pr)
    const c = this.camera.camera
    this.vp ??= new pc.Mat4()
    this.vp.mul2(c.projectionMatrix, c.viewMatrix)
    gl.uniformMatrix4fv(this.uVP, false, this.vp.data)
    const p = this.camera.getPosition(), yer = [p.x, p.y, p.z], yon = this._yon()
    for (const k of L) {
      k.sorulan = this.kare
      k.soruYer = yer
      k.soruYon = yon
      k.soruTam = this._tamEkranda(k)
      k.sorgu = this.bos.pop() ?? gl.createQuery()
      const u = Math.min(UZAK_EN, this.uzakPay * Math.hypot(Math.max(0, k.a[0] - p.x, p.x - k.b[0]), Math.max(0, k.a[2] - p.z, p.z - k.b[2])))
      gl.uniform3f(this.uMin, k.a[0] - u, k.a[1], k.a[2] - u)
      gl.uniform3f(this.uMax, k.b[0] + u, k.b[1], k.b[2] + u)
      gl.beginQuery(gl.ANY_SAMPLES_PASSED, k.sorgu)
      gl.drawArrays(gl.TRIANGLES, 0, 36)
      gl.endQuery(gl.ANY_SAMPLES_PASSED)
    }
    gl.depthMask(true)
    glBitir(dev)
    gl.bindFramebuffer(gl.FRAMEBUFFER, hedef)
    dev.activeFramebuffer = hedef
    dev.setViewport(...vp)
  }

  durum() { return { kume: this.kume.length, gizli: this.kume.filter(k => !k.gorunur).length, gizliParca: this.kume.reduce((s, k) => s + (k.gorunur ? 0 : k.mis.length), 0) } }
}
