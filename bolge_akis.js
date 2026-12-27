
import { tuneTextureQuality, estimateTextureVramBytes } from './malzeme.js'
import { calcBc7VramBytes, alignDim4 } from './bc7.js'
import { BolgeGorunum } from './bolge_gorunum.js'
import { Gizleme } from './bolge_gizle.js'

const simdi = () => performance.now()
const MB = 1048576
const HAFIF = 96

export const BUTCE = { bc7: 340 * MB, ham: 900 * MB, telefon: 170 * MB }
const KARO_PAYI = { bc7: 150 * MB, ham: 260 * MB, telefon: 35 * MB }

export const kutuUzak = (p, k) => Math.hypot(Math.max(0, k[0] - p[0], p[0] - k[3]), Math.max(0, k[1] - p[1], p[1] - k[4]), Math.max(0, k[2] - p[2], p[2] - k[5]))


export function bolgeUzak(b, x, z) {
  const u = (x0, x1, y0, y1) => Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, y0 + z, -z - y1))
  if (b.alanlar?.length) return Math.min(...b.alanlar.map(a => u(a.x[0], a.x[1], a.y[0], a.y[1])))
  return b.kutu ? u(b.kutu[0][0], b.kutu[1][0], -b.kutu[1][2], -b.kutu[0][2]) : Infinity
}


export function bolgeleriKur(config, bolgeRaw, paket) {
  const out = []
  for (const b of config?.bolgeler ?? []) {
    if (!b?.ad || b.acik === false || !Array.isArray(b.glb)) continue
    const yurume = b.yurume ?? bolgeRaw?.bolgeler?.[b.ad] ?? null
    const p = paket?.bolgeler?.[b.ad] ?? null
    if (!yurume) console.warn(`[bölge] ${b.ad}: yürüme alanı yok (bolge.json ya da "yurume"), görünür ama yürünmez`)
    out.push({ ad: b.ad, glb: b.glb, yurume, alanlar: yurume?.alanlar_kat, kutu: p?.kutu ?? null, paket: p })
  }
  return out
}

export function yurumeAyari(bolgeler) {
  const L = bolgeler.filter(b => b.yurume)
  return { surum: 1, etkin_bolgeler: L.map(b => b.ad), bolgeler: Object.fromEntries(L.map(b => [b.ad, b.yurume])) }
}


export class Isci {
  constructor({ yerel = false } = {}) {
    this.no = 0
    this.bekleyen = new Map()
    this.bayt = 0
    if (yerel) { this._yerel(); return }
    try {
      this.w = new Worker(new URL('./bolge_isci.js', import.meta.url), { type: 'module' })
      this.w.onmessage = e => {
        const m = e.data
        if (m.t === 'hazir') { this.canli = true; if (!m.yeterli) this._yerel(); return }
        const i = this.bekleyen.get(m.no)
        if (!i) { m.bm?.close?.(); return }
        if (m.bayt) this.bayt = m.bayt
        this.bekleyen.delete(m.no)
        i.al(m)
      }
      this.w.onerror = e => { e.preventDefault?.(); if (!this.canli) this._yerel() }
    } catch { this._yerel() }
  }

  async _yerel() {
    if (this.yerel) return
    this.yerel = true
    this.w?.terminate()
    this.w = null
    this.coz = import('./bolge_coz.js')
    for (const [no, i] of this.bekleyen) this._yerelIs(no, i)
  }

  async _yerelIs(no, { d, al, dilim }) {
    let C
    const kes = new AbortController()
    const i = this.bekleyen.get(no)
    if (!i) return
    i.kes = kes
    try {
      C = await this.coz
      if (d.t === 'bolge') {
        const ham = await C.indir(d.url, { boy: d.boy, deneme: 5, sinyal: kes.signal, ilerleme: n => dilim({ data: { t: 'ilerleme', n } }) })
        await C.paketCoz(await C.gzipAc(ham), d, m => dilim({ data: m }))
      } else al({ t: 'doku', bm: await C.dokuGetir(d.kok, d.yer, d.en, kes.signal) })
    } catch (e) {
      const m = { t: 'hata', hata: String(e?.message || e), kalici: !!e?.kalici }
      dilim ? dilim({ data: m }) : al(m)
    } finally { this.bekleyen.delete(no) }
  }

  
  bolge(d, dilim) {
    const no = ++this.no
    d = { ...d, t: 'bolge', no }
    this.bekleyen.set(no, { d, dilim })
    if (this.yerel) { this._yerelIs(no, this.bekleyen.get(no)); return no }
    const k = new MessageChannel()
    k.port1.onmessage = dilim
    this.w.postMessage({ ...d, kapi: k.port2 }, [k.port2])
    return no
  }

  doku(d, al) {
    const no = ++this.no
    d = { ...d, t: 'doku', no }
    this.bekleyen.set(no, { d, al })
    if (this.yerel) this._yerelIs(no, this.bekleyen.get(no))
    else this.w.postMessage(d)
    return no
  }

  iptal(no) {
    const i = this.bekleyen.get(no)
    if (!i) return
    this.bekleyen.delete(no)
    if (this.yerel) i.kes?.abort(new Error('iptal'))
    else this.w.postMessage({ iptal: no })
  }
}


export function bolgeIste(isci, b, baseUrl, { bc1Var, phone }) {
  const kok = new URL(`${baseUrl}/paket/`, location.href).href
  b.kuyruk = []
  b.bc1 = bc1Var
  b.isNo = isci.bolge({ url: kok + b.paket.dosya, boy: b.paket.bayt, bc1Var, hafifEn: phone ? 48 : HAFIF }, e => { b.kuyruk.push(e); b.uyan?.() })
  return b
}

export class BolgeAkis {
  constructor({ kit, bolgeler, isci, baseUrl, karoAkis, gorunum, sayac = 0, hamYukle }) {
    this.kit = kit
    this.device = kit.app.graphicsDevice
    this.malzeme = kit.malzeme
    this.karo = karoAkis
    this.bolgeler = bolgeler
    this.isci = isci
    this.baseUrl = baseUrl
    this.hamYukle = hamYukle
    this.phone = kit.phone
    this.tutumlu = !!kit.tutumlu
    this.sayac = sayac
    this.gorunum = gorunum ? new BolgeGorunum({ app: kit.app, camera: kit.camera, malzeme: kit.malzeme, phone: kit.phone }) : null
    this.gizle = kit.q.get('gizle') === '0' ? null : new Gizleme({ app: kit.app, camera: kit.camera, malzeme: kit.malzeme, phone: kit.phone })
    this.bc1Var = !!this.device.extCompressedTextureS3TC_SRGB && !this.phone
    this.doku = new DokuAkis(this)
    this.dinleyen = []
    this.gecici = new pc.StandardMaterial()
    this.hata = []
    this.sure = { adim: 0, neden: '' }
    this.bicim = new Map()
    this.kat = new Promise(r => { this._katBitti = r })
    const kendisi = this
    Object.defineProperty(this.malzeme, 'baseVramBytes', { get() { let n = kendisi.doku.bayt; for (const t of this.baseTextures) n += estimateTextureVramBytes(t); return n } })
    karoAkis.vramLimit = this.doku.butce
    karoAkis.detailLimit = this.doku.karoPayi
    karoAkis.hizli = true
  }

  get isciBayt() { return this.isci.bayt }
  get hazirAdlar() { return this.bolgeler.filter(b => b.hazir).map(b => b.ad) }
  get katHazir() { return this.bolgeler.every(b => b.hazir) }

  
  olunca(f) { this.dinleyen.push(f); for (const b of this.bolgeler) if (b.hazir) f(b) }

  enYakin(x, z, L = this.bolgeler) {
    return L.reduce((a, b) => bolgeUzak(b, x, z) < bolgeUzak(a, x, z) ? b : a)
  }

  
  async ilk(b, ilerle) {
    if (!b.paket) { await this._ham(b); return b }
    if (!b.kuyruk || (b.bc1 && !this.bc1Var)) { if (b.isNo) this.isci.iptal(b.isNo); bolgeIste(this.isci, b, this.baseUrl, this) }
    const g = this._kur(b)
    for (;;) {
      const t = simdi()
      let s
      do s = g.next(); while (!s.done && s.value && simdi() - t < 24)
      if (s.done) break
      ilerle?.(b)
      await new Promise(r => {
        if (s.value) { const k = new MessageChannel(); k.port1.onmessage = r; k.port2.postMessage(0) } else b.uyan = r
      })
    }
    if (!b.hazir && this.phone) throw new Error('Bölge yüklenemedi. Lütfen tekrar deneyin.')
    if (!b.hazir) await this._ham(b)
    return b
  }

  async _ham(b) {
    b.ham = true
    const { surfaceEntries: K, gorunumMalzemeleri: G } = this.malzeme, k = K.length
    try {
      await this.hamYukle(b)
      if (this.gorunum) for (const _ of this.gorunum.bolgeEkle(K.slice(k), G)) await null

      this.karo.vramLimit = this.doku.butce + this.malzeme.baseVramBytes - this.doku.bayt
      this._bitti(b)
    } catch (e) {
      console.warn(`[bölge] ${b.ad} açılamadı, yeniden denenecek:`, e)
      this.hata.push(b.ad + ': ' + (e?.message || e))
      b.tekrar = simdi() + 10000
    } finally { b.ham = false }
  }

  _bitti(b) {
    b.hazir = true
    b.kuyruk = null
    for (const f of this.dinleyen) { try { f(b) } catch (e) { console.warn('[bölge]', e) } }
    if (this.katHazir) { this.katMs = Math.round(simdi()); this._katBitti(this) }
  }

  _format(uv, renk) {
    const k = `${uv ? 1 : 0}${renk}`
    let f = this.bicim.get(k)
    if (!f) {
      const d = [{ semantic: pc.SEMANTIC_POSITION, components: 3, type: pc.TYPE_FLOAT32 }, { semantic: pc.SEMANTIC_NORMAL, components: 3, type: pc.TYPE_FLOAT32 }]
      if (uv) d.push({ semantic: pc.SEMANTIC_TEXCOORD0, components: 2, type: pc.TYPE_FLOAT32 })
      if (renk) d.push({ semantic: pc.SEMANTIC_COLOR, components: renk, type: pc.TYPE_FLOAT32 })
      this.bicim.set(k, f = new pc.VertexFormat(this.device, d))
    }
    return f
  }

  _ag(buf, g) {
    const m = new pc.Mesh(this.device)
    m.vertexBuffer = new pc.VertexBuffer(this.device, this._format(g.uv, g.renk), g.n, { data: buf.slice(g.vb, g.vb + g.vbn) })
    m.indexBuffer[0] = new pc.IndexBuffer(this.device, g.u32 ? pc.INDEXFORMAT_UINT32 : pc.INDEXFORMAT_UINT16, g.i, pc.BUFFER_STATIC, buf.slice(g.ib, g.ib + g.i * (g.u32 ? 4 : 2)))
    Object.assign(m.primitive[0], { type: pc.PRIMITIVE_TRIANGLES, base: 0, count: g.i, indexed: true })
    const [a, b, c, d, e, f] = g.k
    m.aabb = new pc.BoundingBox(new pc.Vec3((a + d) / 2, (b + e) / 2, (c + f) / 2), new pc.Vec3((d - a) / 2, (e - b) / 2, (f - c) / 2))
    return m
  }

  
  _isit(mi, mat) {
    const tur = `${mat.shaderDesc?.uniqueName}|${mi.mesh.vertexBuffer.format.batchingHash}|${mat.blendType}`
    this.isinan ??= new Set()
    if (this.isinan.has(tur)) return
    this.isinan.add(tur)
    mi.cull = false
    let n = 0
    const f = () => { if (++n > 3) { mi.cull = true; this.kit.app.off('postrender', f) } }
    this.kit.app.on('postrender', f)
  }

  
  async kodlayiciIsit(sinir = 600) {
    const enc = this.malzeme.bc7
    if (!enc?.supported) return
    for (const t0 = simdi(); !enc.hazirMi() && simdi() - t0 < sinir;) await new Promise(r => setTimeout(r, 10))
    if (!enc.hazirMi()) return
    const c = Object.assign(document.createElement('canvas'), { width: 16, height: 16 })
    c.getContext('2d').fillRect(0, 0, 16, 16)
    enc.kareBasi(1e6, 1e6)
    const j = enc.createTileJob(c)
    for (let i = 0; i < 60 && j; i++) {
      const s = enc.stepTileJob(j)
      if (s.done) { s.tex?.destroy(); return }
      await new Promise(r => setTimeout(r, 4))
    }
    enc.abortTileJob(j)
  }

  
  * _kur(b) {
    const { malzeme, device, kit } = this
    const ag = new Map(), mal = new Map(), doku = new Map()
    let kok = null, karo = [], ilkKayit = 0, ilkGor = 0
    const mat4 = new pc.Mat4(), v3 = new pc.Vec3(), q4 = new pc.Quat()
    for (;;) {
      if (!b.kuyruk.length) { yield false; continue }
      const m = b.kuyruk.shift().data
      b.asama = m.t
      if (m.t === 'ilerleme') { b.inen = m.n; continue }
      if (m.t === 'hata') {
        if (true) {
          b.tekrar = Infinity
          b.kuyruk = null
          this.kit.showError('Bölge indirilemedi. Bağlantınızı kontrol edip tekrar deneyin.')
          return
        }
        this.hata.push(b.ad + ': ' + m.hata)
        console.warn(`[bölge] ${b.ad} paketi açılamadı (${m.hata}); ham GLB deneniyor`)
        kok?.destroy()
        b.paket = null
        return
      }
      if (m.t === 'bas') {
        karo = m.karo
        b.kutu ??= m.kutu
        kok = b.kok = new pc.Entity('Bolge_' + b.ad)
        kit.ag.addChild(kok)
        ilkKayit = malzeme.surfaceEntries.length
        ilkGor = malzeme.gorunumMalzemeleri.length
        b.parca = 0
        yield true
        continue
      }
      if (m.t === 'dilim') {
        yield true
        for (const [i, g] of m.ag) { ag.set(i, this._ag(m.buf, g)); yield true }
        for (const [i, k] of m.doku) { doku.set(i, this.doku.ekle(b, k, m.buf)); yield true }
        for (const [i, k] of m.mal) mal.set(i, k)
        for (const d of m.dugum) {
          const e = new pc.Entity(d.ad)
          if (d.m) {
            mat4.data.set(d.m)
            e.setLocalPosition(mat4.getTranslation(v3))
            e.setLocalRotation(q4.setFromMat4(mat4))
            mat4.getScale(v3)
            v3.x *= mat4.scaleSign
            e.setLocalScale(v3)
          }
          if (d.q) e.setLocalRotation(...d.q)
          if (d.t) e.setLocalPosition(...d.t)
          if (d.s) e.setLocalScale(...d.s)
          kok.addChild(e)
          const dunya = e.getWorldTransform().isIdentity()
          const mis = []
          for (const [a, no] of d.p) {
            const k = mal.get(no), t = k.d === undefined ? null : doku.get(k.d)
            const [r, g, bb, al] = k.renk, renk = new pc.Color(r, g, bb).gamma()

            const asil = {
              name: k.ad, dunya, useLighting: !k.isiksiz, emissive: k.isiksiz ? renk : new pc.Color(0, 0, 0), diffuse: k.isiksiz ? new pc.Color(1, 1, 1) : renk,
              opacity: al, diffuseMap: t?.hafif ?? null, emissiveMap: k.isiksiz ? t?.hafif ?? null : null,
              alphaTest: k.kip === 'MASK' ? k.kesim : 0, blendType: k.kip === 'BLEND' ? pc.BLEND_NORMAL : pc.BLEND_NONE
            }
            const mi = new pc.MeshInstance(ag.get(a), this.gecici, e)
            mi.castShadow = false
            const ab = mi.aabb, lo = ab.getMin(), hi = ab.getMax()
            const kutu = d.bilgi.bbox_web ?? [[lo.x, lo.y, lo.z], [hi.x, hi.y, hi.z]]
            const mt = mi.material = malzeme.createMaterial(asil, d.bilgi, mi, kutu)
            if (t) {
              const rec = malzeme.materialRecords.get(k.ad)?.at(-1)
              t.hedef.push({ mat: mt, rec: rec?.mat === mt ? rec : null, cift: malzeme.gorunum && malzeme.perforatedMode !== 'a2c' })
              if (t.tam) this.doku.bagla(t, t.tam)
            }
            mis.push(mi)
            this._isit(mi, mt)
            b.parca++
            yield true
          }
          e.addComponent('render', { meshInstances: mis, castShadows: false, receiveShadows: false })
          if (d.bilgi.tur === 'kolon') kit._kolon?.(d.bilgi.ad, mis)
          yield true
        }
        continue
      }
      if (m.t === 'son') {
        b.cozMs = m.cozMs
        if (m.bayt) this.isci.bayt = m.bayt
        yield true
        b.asama = 'carpisma'
        yield* kit.carpisma.parcaEkle(m.carpisma, this.phone)
        b.asama = 'karo'
        for (let i = 0; i < karo.length; i += 120) { this.karo.registerRegionMeta({ karo_kok: '', karolar: karo.slice(i, i + 120) }, b.ad); yield true }
        b.asama = 'gorunum'
        if (this.gorunum) yield* this.gorunum.bolgeEkle(malzeme.surfaceEntries.slice(ilkKayit), malzeme.gorunumMalzemeleri.slice(ilkGor))
        b.asama = 'gizle'
        if (this.gizle) yield* this.gizle.ekle(b.ad, malzeme.surfaceEntries.slice(ilkKayit).map(k => k.meshInstance))
        this.isci.bekleyen.delete(b.isNo)
        this._bitti(b)
        return
      }
    }
  }

  
  update(butce = 0) {
    const t0 = simdi()
    const p = this.kit.camera.getPosition()
    const s = this.son ??= { x: p.x, z: p.z, t: t0, hiz: 0 }
    if (t0 - s.t > 100) {
      const f = this.kit.camera.forward, sn = (t0 - s.t) / 1000
      s.hiz = Math.hypot(p.x - s.x, p.z - s.z) / sn
      s.donus = s.f ? Math.hypot(f.x - s.f[0], f.y - s.f[1], f.z - s.f[2]) / sn : 0
      Object.assign(s, { x: p.x, z: p.z, t: t0, f: [f.x, f.y, f.z] })

      if (s.hiz > 0.4 || s.donus > 0.12) this.sonHareket = t0
    }
    this.kosu = t0 - (this.sonHareket ?? -1e9) < 250
    butce ||= this.kosu ? 2.2 : 4

    const kalan = this.bolgeler.filter(b => !b.hazir && !b.ham && !(b.tekrar > t0))
    if (kalan.length) {

      const aktif = this.phone && kalan.find(b => b.kuyruk)
      if (aktif) kalan.splice(0, kalan.length, aktif)
      kalan.sort((a, b) => bolgeUzak(a, p.x, p.z) - bolgeUzak(b, p.x, p.z))
      for (const b of kalan.slice(0, this.phone ? 1 : 2)) {
        if (b.paket && !b.kuyruk) bolgeIste(this.isci, b, this.baseUrl, this)
        else if (!b.paket && b === kalan[0] && !this.bolgeler.some(x => x.ham)) this._ham(b)
      }
      const b = kalan.find(x => x.uret || x.kuyruk?.length)
      if (b) {
        b.uret ??= this._kur(b)
        const pay = bolgeUzak(b, p.x, p.z) < 0.5 ? butce * 1.5 : butce * 0.7
        let r
        let t1 = simdi()
        do {
          r = b.uret.next()
          const t2 = simdi()
          if (t2 - t1 > this.sure.adim) { this.sure.adim = t2 - t1; this.sure.neden = b.asama }
          t1 = t2
        } while (!r.done && r.value && t1 - t0 < pay)
        if (r.done) b.uret = null
      }
    }
    this._pay(t0, this.kosu)
    this.doku.guncelle(t0, butce)
  }

  
  _pay(t, kosu) {
    const bc7 = this.malzeme.bc7
    const dt = t - (this.oncekiT ?? t)
    this.oncekiT = t
    if (dt > 0 && dt < 250) this.ortDt = (this.ortDt ?? 10) * 0.98 + dt * 0.02
    const [alt, ust] = kosu ? [0.1, 0.2] : [0.5, 1.5]
    this.is_ = dt > Math.max(13, (this.ortDt ?? 10) * 1.6) ? (this.is_ ?? alt) * 0.6 : (this.is_ ?? alt) * 1.04
    this.is_ = Math.max(alt, Math.min(ust, this.is_))
    bc7?.kareBasi?.(this.is_ * 1e6, kosu ? 1.05e6 : Math.max(1.5e6, this.is_ * 6e6))
  }

  
  bekleniyor(p = this.kit.camera.getPosition()) {
    return this.bolgeler.find(b => !b.hazir && bolgeUzak(b, p.x, p.z) < 0.3) && !this.bolgeler.some(b => b.hazir && bolgeUzak(b, p.x, p.z) < 0.3)
  }

  async bekle(sinir = 15000) {
    const son = simdi() + sinir
    let bos = 0
    while (simdi() < son && bos < 3) {
      this.update(14)
      bos = this.katHazir && this.doku.bitti ? bos + 1 : 0
      await new Promise(r => setTimeout(r, 4))
    }
  }

  durum() {
    return {
      hazir: this.hazirAdlar, katMs: this.katMs, hata: this.hata.slice(-5), yerel: !!this.isci.yerel, enUzunAdim: [+this.sure.adim.toFixed(1), this.sure.neden],
      cozMs: this.bolgeler.map(b => b.cozMs), ...this.doku.durum(), ...this.gizle?.durum()
    }
  }
}

class DokuAkis {
  constructor(akis) {
    this.a = akis
    this.device = akis.device
    this.bc7 = akis.malzeme.bc7?.supported ? akis.malzeme.bc7 : null
    const t = akis.phone ? 'telefon' : this.bc7 ? 'bc7' : 'ham'
    this.butce = akis.phone && this.bc7 ? 170 * MB : BUTCE[t]
    this.karoPayi = akis.phone && this.bc7 ? 30 * MB : KARO_PAYI[t]
    if (akis.tutumlu) { this.butce *= 0.48; this.karoPayi *= 0.46 }
    this.enCok = akis.phone ? 1024 : 4096
    this.L = []
    this.grup = new Map()
    this.yakin = []
    this.sira = []
    this.isler = []
    this.yolda = 0
    this.yolBoy = akis.phone ? 4 : 24
    this.yolPiksel = akis.phone ? 3e6 : 14e6
    this.yolPx = 0
    this.hafifBayt = 0
    this.tamBayt = 0
    this.egim = 0
    this.tarama = 0
    this.yuklenen = 0
    this.kok = new URL(`${akis.baseUrl}/paket/d/`, location.href).href
  }

  get bayt() { return this.hafifBayt + this.tamBayt }
  get bitti() { return !this.yolda && !this.sira.length && !this.isler.length && !this.istek?.length && this.tarandi }

  _boy(t, lv) {
    if (t.boy[lv] !== undefined) return t.boy[lv]
    const w = Math.max(4, t.w >> lv), h = Math.max(4, t.h >> lv)
    const bayt = this.bc7 ? calcBc7VramBytes(w, h, true) : w * h * 5.34
    t.boy[lv] = bayt
    return bayt
  }

  ekle(b, k, buf) {
    const ad = b.ad + '_' + k.no
    const opt = { name: ad, width: k.hw, height: k.hh, mipmaps: true, flipY: false, addressU: k.tu ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE, addressV: k.tv ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE }
    let bayt = 0
    if (k.bc) {
      opt.levels = []
      for (let w = k.hw, h = k.hh; ; w = Math.max(1, w >> 1), h = Math.max(1, h >> 1)) {
        const n = Math.ceil(w / 4) * Math.ceil(h / 4) * 8
        opt.levels.push(new Uint8Array(buf.slice(k.veri + bayt, k.veri + bayt + n)))
        bayt += n
        if (w === 1 && h === 1) break
      }
      opt.format = pc.PIXELFORMAT_DXT1_SRGB
    } else {
      opt.format = pc.PIXELFORMAT_SRGBA8
      opt.levels = [new Uint8Array(buf.slice(k.veri, k.veri + k.veriBoy))]
      bayt = k.veriBoy * 1.334
    }
    opt.anisotropy = Math.min(this.device.maxAnisotropy || 8, 16)
    const tex = new pc.Texture(this.device, opt)
    this.hafifBayt += bayt
    const m = this.a.malzeme
    m.budgetTexCache.set(tex, tex)
    const t = { b, ad, k, hafif: tex, tam: null, lv: 99, hedef: [], opt: { name: ad, addressU: opt.addressU, addressV: opt.addressV, opaque: !k.alfa, isSrgb: true, flipY: false, maxDim: this.enCok } }
    if (k.sac) m.perforatedCache.set(tex, { ...k.sac, tex, width: k.hw, height: k.hh, holePeriod: k.sac.holePeriod * k.hw / k.w })
    if (k.tam) {
      const o = Math.min(1, this.enCok / Math.max(k.w, k.h))
      t.w = this.bc7 ? alignDim4(k.w * o, this.enCok) : Math.round(k.w * o)
      t.h = this.bc7 ? alignDim4(k.h * o, this.enCok) : Math.round(k.h * o)
      t.mm = k.mm / o
      t.n = Math.max(1, Math.ceil(Math.log2(Math.max(t.w, t.h) / HAFIF) - 0.05))
      t.is = t.n
      t.orta = Math.max(0, Math.ceil(Math.log2(Math.max(t.w, t.h) / 1024) - 0.05))
      const L = k.kutu.length ? k.kutu : [[0, 0, 0, 0, 0, 0]]
      t.zarf = [0, 1, 2].map(i => Math.min(...L.map(q => q[i]))).concat([3, 4, 5].map(i => Math.max(...L.map(q => q[i]))))
      const z = t.zarf
      t.boy = []
      t.merkez = [(z[0] + z[3]) / 2, (z[1] + z[4]) / 2, (z[2] + z[5]) / 2]
      t.yaricap = Math.hypot(z[3] - z[0], z[4] - z[1], z[5] - z[2]) / 2
      this.L.push(t)
      let g = this.grup.get(b)
      if (!g) this.grup.set(b, g = { L: [], z: [...t.zarf] })
      g.L.push(t)
      for (let i = 0; i < 3; i++) { g.z[i] = Math.min(g.z[i], t.zarf[i]); g.z[i + 3] = Math.max(g.z[i + 3], t.zarf[i + 3]) }
    }
    return t
  }

  
  bagla(t, tex) {
    const { sac } = t.k
    const boy = new Float32Array([tex.width, tex.height])
    for (const { mat, rec, cift } of t.hedef) {
      mat.setParameter('uBakedMap', tex)
      if (rec) {
        rec.baseTex = tex
        mat.setParameter('uBakedSize', boy)
      }
      if (sac) {
        mat.setParameter('uTexSize', boy)
        mat.setParameter('uHolePeriod', sac.holePeriod * tex.width / t.k.w)
      }
    }
  }

  _tamKoy(t, tex, lv) {
    const eski = t.tam
    if (eski) this.tamBayt -= this._boy(t, t.lv)
    t.tam = tex
    t.lv = tex ? lv : 99
    if (tex) this.tamBayt += this._boy(t, lv)
    this.bagla(t, tex ?? t.hafif)
    eski?.destroy()
  }

  
  _tara(p, f) {
    const { a } = this, cam = a.kit.camera.camera
    const yuk = Math.max(400, a.kit.canvas.height || 900)
    const aci = 2 * Math.tan(cam.fov * Math.PI / 360) / yuk * 1000
    const en = a.kit.canvas.width / yuk
    const yari = Math.atan(Math.tan(cam.fov * Math.PI / 360) * Math.hypot(1, en))
    const cos = Math.cos(yari), sin = Math.sin(yari)
    const disEk = a.phone || a.kosu ? 2 : 1

    this.yakin.length = 0
    for (const g of this.grup.values()) {
      const uzak = kutuUzak(p, g.z) > 65
      if (uzak && g.bos) continue
      g.bos = uzak && !g.L.some(t => t.tam || t.istek)
      if (g.bos) for (const t of g.L) t.is = t.n
      else for (const t of g.L) this.yakin.push(t)
    }
    for (const t of this.yakin) {
      const z = t.zarf
      let d = kutuUzak(p, z)
      if (t.k.kutu.length > 1 && d < 25) { d = 1e9; for (const q of t.k.kutu) d = Math.min(d, kutuUzak(p, q)) }
      const c = t.merkez, r = t.yaricap
      const x = c[0] - p[0], y = c[1] - p[1], w = c[2] - p[2]
      const l2 = x * x + y * y + w * w
      t.d = d

      t.ic = l2 < (r + 0.5) ** 2 || x * f[0] + y * f[1] + w * f[2] > cos * Math.sqrt(l2 - r * r) - sin * r
      t.ham = Math.log2(Math.max(d, 0.3) * aci * 0.6 / t.mm) + (t.ic ? 0 : disEk)
    }
    const pay = this.butce - this.karoPayi - this.hafifBayt
    let eg = this.a.phone ? -0.5 : 0, top

    for (let ince = !a.kosu && !a.phone; ; ince ? (ince = false) : (eg += 0.5)) {
      top = 0
      for (const t of this.yakin) {
        t.is = Math.max(0, Math.min(t.n, Math.floor(t.ham + eg)))
        if (a.kosu && t.k.orta) t.is = Math.max(t.is, t.orta)
        t.yuk = Math.max(0, t.is - (ince && t.is < t.n ? 1 : 0))
        if (t.is < t.n) top += this._boy(t, Math.min(t.yuk, t.lv))
      }
      if (top <= pay || eg > 8) break
    }
    this.egim = eg
    this.gereken = top
    this.pay = pay

    this.istek = this.yakin.filter(t => t.is < t.n && (t.is < t.lv || (t.kaba && !a.kosu)) && !t.istek && !(t.tekrar > this.t))
    this.istek.sort((q, s) => (q.ic ? 0 : 1000) + q.d - 1.5 * (Math.min(q.lv, q.n) - q.is) - (s.ic ? 0 : 1000) - s.d + 1.5 * (Math.min(s.lv, s.n) - s.is))

    for (const t of this.yakin) if (t.istek && !t.sirada && t.is >= t.n && t.d > 12) { this.a.isci.iptal(t.istek); t.istek = 0; this.yolda--; this.yolPx -= t.px }
    this.tarandi = true
  }

  
  _bosalt(gerek) {
    if (this.tamBayt + gerek <= this.pay) return true

    const L = this.yakin.filter(t => t.tam && (t.lv < t.is - 1 || (this.a.phone && t.is >= t.n))).sort((q, s) => (s.is >= s.n) - (q.is >= q.n) || s.d - q.d)
    for (const t of L) {
      if (this.tamBayt + gerek <= this.pay) break

      if (t.is >= t.n || t.d > 6 || (this.a.phone && !t.ic)) this._tamKoy(t, null)
    }
    return this.tamBayt + gerek <= this.pay
  }

  guncelle(t0, butce) {
    this.t = t0
    if (t0 - this.tarama > (this.a.kosu ? 160 : 90)) {
      this.tarama = t0
      const p = this.a.kit.camera.getPosition(), f = this.a.kit.camera.forward
      this._tara([p.x, p.y, p.z], [f.x, f.y, f.z])
    }
    while (this.istek?.length && this.yolda + this.sira.length + this.isler.length < (this.a.katHazir || this.a.phone ? this.yolBoy : 6) && (this.yolPx < this.yolPiksel)) {
      const t = this.istek[0]
      if (t.istek || t.is >= t.n) { this.istek.shift(); continue }
      if (!this._bosalt(this._boy(t, t.yuk))) break
      this.istek.shift()
      this._iste(t, t.yuk)
    }
    if (!this.bc7) {
      for (let n = 0; this.sira.length && (!n || simdi() - t0 < butce); n++) this._hamKoy(this.sira.shift())
      return
    }
    if (!this.bc7.hazirMi()) return
    if (!this.bc7.supported) {

      this.bc7 = null
      for (const t of this.L) t.boy.length = 0
      this.tarama = -Infinity
      return
    }

    while (this.sira.length && this.isler.length < 32) {
      const { t, lv, bm, kaba } = this.sira.shift()
      const en = Math.max(bm.width, bm.height)
      const atla = Math.max(0, Math.round(Math.log2(Math.min(en, this.enCok) / (Math.max(t.w, t.h) >> lv))))
      const j = this.bc7.createTileJob(bm, { ...t.opt, name: t.ad, atla, bandBlocksY: 32 })
      if (j) this.isler.push({ t, lv, bm, j, kaba })
      else { bm.close?.(); this._son(t, null, lv) }
    }
    let cizen = 0
    for (let i = 0; i < this.isler.length; i++) {
      const o = this.isler[i]
      if (o.j.phase !== 'bekle' && o.j.phase !== 'koy' && ++cizen > 1 && this.bc7.pay.piksel <= 0) break
      const s = this.bc7.stepTileJob(o.j)
      if (!s.done) { if (simdi() - t0 > butce) break; continue }
      o.bm.close?.()
      this.isler.splice(i--, 1)
      this._son(o.t, s.tex, o.lv, o.kaba)
      if (simdi() - t0 > butce) break
    }
    if (!this.isler.length && !this.sira.length && this.genis && !this.yolda) { this.genis = false; this.bc7.shrinkScratch() }
  }

  _iste(t, lv) {
    const { k } = t, hedefEn = Math.max(t.w, t.h) >> lv

    const kaba = !!k.orta && (this.a.phone || (this.a.kosu && lv >= t.orta))
    const yer = kaba ? k.orta : k.tam
    this.yolda++
    t.px = kaba ? 1e6 : k.w * k.h
    this.yolPx += t.px
    const no = t.istek = this.a.isci.doku({ kok: this.kok, yer, en: this.bc7 ? (this.a.phone ? this.enCok : 0) : hedefEn }, m => {
      if (t.istek !== no) { m.bm?.close?.(); return }
      this.yolda--
      if (m.t === 'hata') {
        t.istek = 0
        this.yolPx -= t.px
        t.hata = (t.hata || 0) + 1
        t.tekrar = simdi() + Math.min(60000, 4000 * 2 ** t.hata)
        return
      }
      t.sirada = true
      this.genis = true
      this.sira.push({ t, lv, bm: m.bm, kaba: kaba && !this.a.phone })
    })
  }

  _hamKoy({ t, lv, bm }) {
    const tex = new pc.Texture(this.device, { ...t.opt, width: bm.width, height: bm.height, format: pc.PIXELFORMAT_SRGBA8, mipmaps: true })
    tuneTextureQuality(tex, this.device)
    tex.setReleaseSourceAfterUpload?.()
    tex.setSource(bm)
    this.device.setTexture(tex, 0)
    bm.close?.()
    this._son(t, tex, lv)
  }

  _son(t, tex, lv, kaba = false) {
    t.istek = 0
    this.yolPx -= t.px
    t.sirada = false
    if (!tex) { t.tekrar = simdi() + 30000; return }
    this.yuklenen++
    t.kaba = kaba
    this._tamKoy(t, tex, lv)
  }

  durum() {
    return {
      doku: this.L.length, tam: this.L.filter(t => t.tam).length, eksik: this.L.filter(t => t.is < t.n && t.is < t.lv).length, egim: this.egim,
      hafifMB: +(this.hafifBayt / MB).toFixed(1), tamMB: +(this.tamBayt / MB).toFixed(1), gerekenMB: +((this.gereken || 0) / MB).toFixed(1), payMB: +((this.pay || 0) / MB).toFixed(0), yolda: this.yolda, yuklenen: this.yuklenen
    }
  }
}
