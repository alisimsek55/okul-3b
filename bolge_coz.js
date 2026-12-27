
import { CollisionWorld } from './carpisma.js'

export const PAKET_SURUM = 3
const bekle = (ms, sinyal) => new Promise((ok, ret) => {

  const bitir = f => () => { clearTimeout(t); globalThis.removeEventListener?.('online', ac); sinyal?.removeEventListener('abort', kes); f() }
  const ac = bitir(ok)
  const kes = bitir(() => ret(sinyal.reason ?? new Error('iptal')))
  const t = setTimeout(ac, ms)
  globalThis.addEventListener?.('online', ac)
  sinyal?.addEventListener('abort', kes)
})


export async function indir(url, { boy = 0, sinyal, ilerleme, deneme = 8, sessizMs = 15000 } = {}) {
  let parca = [], alinan = 0, tur = 0
  for (let hata = 0; ;) {
    const kes = new AbortController()
    const disari = () => kes.abort(sinyal.reason)
    if (sinyal?.aborted) throw sinyal.reason ?? new Error('iptal')
    sinyal?.addEventListener('abort', disari)
    let sayac
    const canli = () => { clearTimeout(sayac); sayac = setTimeout(() => kes.abort(new Error('ağ sessiz')), sessizMs) }
    const once = alinan
    try {
      canli()

      const r = await fetch(url, { headers: alinan ? { Range: `bytes=${alinan}-` } : {}, signal: kes.signal, ...(tur++ ? { cache: 'no-store' } : {}) })
      if (!r.ok) r.body?.cancel?.().catch?.(() => {})
      if (r.status === 404 || r.status === 410) throw Object.assign(new Error(`${r.status} ${url}`), { kalici: true })
      if (!r.ok) throw new Error(`${r.status} ${url}`)
      if (alinan && r.status !== 206) { parca = []; alinan = 0 }
      if (r.body?.getReader) {
        const o = r.body.getReader()
        for (;;) {
          const { done, value } = await o.read()
          if (done) break
          canli()
          parca.push(value)
          alinan += value.byteLength
          ilerleme?.(alinan)
        }
      } else {
        const b = new Uint8Array(await r.arrayBuffer())
        parca.push(b)
        alinan += b.byteLength
      }
      if (boy && alinan < boy) throw new Error('yarım indi')
      if (boy && alinan > boy) { parca = []; alinan = 0; throw new Error('boy tutmuyor') }
      const out = new Uint8Array(alinan)
      let o = 0
      for (const p of parca) { out.set(p, o); o += p.byteLength }
      return out
    } catch (e) {
      if (sinyal?.aborted || e.kalici) throw e
      hata = alinan > once ? 1 : hata + 1
      if (hata >= deneme) throw e
      clearTimeout(sayac)
      await bekle(Math.min(8000, 300 * 2 ** hata), sinyal)
    } finally {
      clearTimeout(sayac)
      sinyal?.removeEventListener('abort', disari)
    }
  }
}



export async function gzipAc(u8) {
  if (typeof DecompressionStream !== 'undefined') {
    return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  }
  return gzipYerli(u8)
}

export function gzipYerli(s) {
  let p = 10, bit = 0, say = 0
  const bay = s[3]
  if (bay & 4) p += 2 + s[p] + s[p + 1] * 256
  for (const f of [8, 16]) if (bay & f) while (s[p++]);
  if (bay & 2) p += 2
  const n = s.length
  const out = new Uint8Array(new DataView(s.buffer, s.byteOffset).getUint32(n - 4, true))
  let o = 0
  const al = k => { while (say < k) { bit |= s[p++] << say; say += 8 } const v = bit & ((1 << k) - 1); bit >>>= k; say -= k; return v }
  const agac = boy => {
    const adet = new Uint16Array(16), bas = new Uint16Array(16), sira = new Uint16Array(boy.length)
    for (const b of boy) adet[b]++
    adet[0] = 0
    for (let i = 1; i < 16; i++) bas[i] = bas[i - 1] + adet[i - 1]
    boy.forEach((b, i) => { if (b) sira[bas[b]++] = i })
    return { adet, sira }
  }
  const oku = t => {
    let kod = 0, ilk = 0, yer = 0
    for (let u = 1; u < 16; u++) {
      kod |= al(1)
      const c = t.adet[u]
      if (kod - ilk < c) return t.sira[yer + kod - ilk]
      yer += c; ilk = (ilk + c) << 1; kod <<= 1
    }
    throw new Error('gzip bozuk')
  }
  const UB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258]
  const UE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0]
  const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577]
  for (let son = 0; !son;) {
    son = al(1)
    const tur = al(2)
    if (tur === 0) {
      bit = say = 0
      const u = s[p] + s[p + 1] * 256
      p += 4
      out.set(s.subarray(p, p + u), o); o += u; p += u
      continue
    }
    let L, D
    if (tur === 1) {
      L = agac(Array.from({ length: 288 }, (_, i) => i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8))
      D = agac(new Array(30).fill(5))
    } else {
      const hl = al(5) + 257, hd = al(5) + 1, hc = al(4) + 4, c = new Array(19).fill(0)
      for (let i = 0; i < hc; i++) c[[16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15][i]] = al(3)
      const C = agac(c), b = []
      while (b.length < hl + hd) {
        const k = oku(C)
        if (k < 16) { b.push(k); continue }
        const v = k === 16 ? b[b.length - 1] : 0
        for (let t = k === 16 ? 3 + al(2) : k === 17 ? 3 + al(3) : 11 + al(7); t--;) b.push(v)
      }
      L = agac(b.slice(0, hl)); D = agac(b.slice(hl))
    }
    for (;;) {
      const k = oku(L)
      if (k === 256) break
      if (k < 256) { out[o++] = k; continue }
      let u = UB[k - 257] + al(UE[k - 257])
      const d = oku(D), geri = DB[d] + al(d < 2 ? 0 : (d >> 1) - 1)
      for (; u--; o++) out[o] = out[o - geri]
    }
  }
  return out
}



const DOG = Float32Array.from({ length: 256 }, (_, i) => (i /= 255) <= 0.04045 ? i / 12.92 : ((i + 0.055) / 1.055) ** 2.4)
const GAM = Uint8Array.from({ length: 4096 }, (_, i) => Math.round(255 * ((i /= 4095) <= 0.0031308 ? i * 12.92 : 1.055 * i ** (1 / 2.4) - 0.055)))

function yarila(s, w, h) {
  const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), d = new Uint8Array(nw * nh * 3)
  for (let y = 0, o = 0; y < nh; y++) {
    const a = Math.min(h - 1, y * 2) * w, b = Math.min(h - 1, y * 2 + 1) * w
    for (let x = 0; x < nw; x++) {
      const l = Math.min(w - 1, x * 2), r = Math.min(w - 1, x * 2 + 1)
      for (let k = 0; k < 3; k++) d[o++] = GAM[(DOG[s[(a + l) * 3 + k]] + DOG[s[(a + r) * 3 + k]] + DOG[s[(b + l) * 3 + k]] + DOG[s[(b + r) * 3 + k]]) * 1023.75 | 0]
    }
  }
  return d
}

export const bc1Boy = (w, h) => {
  let n = 0
  for (; ; w = Math.max(1, w >> 1), h = Math.max(1, h >> 1)) { n += Math.ceil(w / 4) * Math.ceil(h / 4) * 8; if (w === 1 && h === 1) return n }
}


export function bc1(px, w, h, dv, o) {
  for (; ;) {
    for (let by = 0; by < h; by += 4) {
      for (let bx = 0; bx < w; bx += 4) {

        let r0 = 255, g0 = 255, b0 = 255, r1 = 0, g1 = 0, b1 = 0, mr = 0, mg = 0, mb = 0
        for (let i = 0; i < 16; i++) {
          const q = (Math.min(h - 1, by + (i >> 2)) * w + Math.min(w - 1, bx + (i & 3))) * 3
          const r = B[i * 3] = px[q], g = B[i * 3 + 1] = px[q + 1], b = B[i * 3 + 2] = px[q + 2]
          if (r < r0) r0 = r; if (r > r1) r1 = r
          if (g < g0) g0 = g; if (g > g1) g1 = g
          if (b < b0) b0 = b; if (b > b1) b1 = b
          mr += r; mg += g; mb += b
        }
        mr /= 16; mg /= 16; mb /= 16
        let cr = 0, cb = 0
        for (let i = 0; i < 48; i += 3) { const g = B[i + 1] - mg; cr += (B[i] - mr) * g; cb += (B[i + 2] - mb) * g }
        const ir = (r1 - r0) >> 4, ig = (g1 - g0) >> 4, ib = (b1 - b0) >> 4
        r0 += ir; r1 -= ir; g0 += ig; g1 -= ig; b0 += ib; b1 -= ib
        if (cr < 0) { const t = r0; r0 = r1; r1 = t }
        if (cb < 0) { const t = b0; b0 = b1; b1 = t }

        const gri = Math.max(Math.abs(mr - mg), Math.abs(mb - mg)) < 40
        const p565 = (r, g, b) => {
          const y = gri ? (g * 31 / 255 + 0.5 | 0) * 2 + (g * 31 / 255 + 0.5 >> 4) : g * 63 / 255 + 0.5 | 0
          return (r * 31 / 255 + 0.5) << 11 | y << 5 | (b * 31 / 255 + 0.5)
        }
        let c0 = p565(r1, g1, b1), c1 = p565(r0, g0, b0), idx = 0
        if (c0 < c1) { const t = c0; c0 = c1; c1 = t }
        if (c0 !== c1) {
          const ar = (c0 >> 11) * 255 / 31, ag = (c0 >> 5 & 63) * 255 / 63, ab = (c0 & 31) * 255 / 31
          const dr = (c1 >> 11) * 255 / 31 - ar, dg = (c1 >> 5 & 63) * 255 / 63 - ag, db = (c1 & 31) * 255 / 31 - ab
          const k = 3 / (dr * dr + dg * dg + db * db)
          for (let i = 15; i >= 0; i--) {
            const t = ((B[i * 3] - ar) * dr + (B[i * 3 + 1] - ag) * dg + (B[i * 3 + 2] - ab) * db) * k + 0.5
            idx = idx << 2 | (t < 1 ? 0 : t < 2 ? 2 : t < 3 ? 3 : 1)
          }
        }
        dv.setUint16(o, c0, true); dv.setUint16(o + 2, c1, true); dv.setInt32(o + 4, idx, true)
        o += 8
      }
    }
    if (w === 1 && h === 1) return o
    px = yarila(px, w, h)
    w = Math.max(1, w >> 1); h = Math.max(1, h >> 1)
  }
}
const B = new Uint8Array(48)



export function tuval(w, h) {
  if (typeof document === 'undefined') return new OffscreenCanvas(w, h)
  return Object.assign(document.createElement('canvas'), { width: w, height: h })
}

const cozBit = (u8, mime, ek) => createImageBitmap(new Blob([u8], { type: mime }), ek)
export async function gorselAc(u8, tur) {
  const mime = 'image/' + (tur === 'jpg' ? 'jpeg' : tur)
  if (typeof createImageBitmap !== 'function' && typeof document !== 'undefined') {
    const img = new Image()
    img.src = URL.createObjectURL(new Blob([u8], { type: mime }))
    try { await img.decode(); return img } finally { URL.revokeObjectURL(img.src) }
  }
  try { return await cozBit(u8, mime, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }) } catch { return cozBit(u8, mime) }
}

function dunyaMatrisi(n) {
  if (n.m) return n.m
  const [x, y, z, w] = n.q ?? [0, 0, 0, 1], [a, b, c] = n.s ?? [1, 1, 1], t = n.t ?? [0, 0, 0]
  return [(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0,
    2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0,
    2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, t[0], t[1], t[2], 1]
}


function izgaraDuz(m) {
  const hucre = new Int32Array(m.size * 3)
  let n = 0, i = 0
  for (const v of m.values()) n += v.length
  const no = new Int32Array(n)
  n = 0
  for (const [k, v] of m) {
    const [x, z] = k.split(',')
    hucre[i++] = x; hucre[i++] = z; hucre[i++] = v.length
    no.set(v, n); n += v.length
  }
  return { hucre, no }
}


export async function paketCoz(u8, { bc1Var, hafifEn = 96 }, gonder) {
  const dv = new DataView(u8.buffer, u8.byteOffset)
  if (dv.getUint32(0, true) !== 0x33474c42) throw new Error('Paket biçimi tanınmadı')
  const bn = dv.getUint32(4, true)
  const P = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + bn)))
  let o = 8 + bn
  const levha = P.levha.map(n => { o += n; return u8.subarray(o - n, o) })
  gonder({ t: 'bas', ad: P.ad, kutu: P.kutu, dugum: P.dugum.length, karo: P.karo }, [])

  const akis = {}
  for (const k of ['konum', 'normal', 'uv', 'renk3', 'renk4', 'sira']) {
    const n = P.akis[k], x = new Uint32Array(n), a = u8.subarray(o, o + n), b = u8.subarray(o + n, o + 2 * n), c = u8.subarray(o + 2 * n, o + 3 * n), d = u8.subarray(o + 3 * n, o + 4 * n)
    for (let i = 0; i < n; i++) x[i] = a[i] | b[i] << 8 | c[i] << 16 | d[i] << 24
    akis[k] = { x, o: 0 }
    o += 4 * n
  }

  const ac = async l => {
    const bm = await gorselAc(l, 'webp'), c = tuval(bm.width, bm.height), g = c.getContext('2d', { willReadFrequently: true })
    g.drawImage(bm, 0, 0)
    bm.close?.()
    const d = g.getImageData(0, 0, c.width, c.height)
    c.width = c.height = 1
    return d
  }
  const sayfa = []
  if (hafifEn < 96) {
    for (const l of levha) sayfa.push(await ac(l))
  } else sayfa.push(...await Promise.all(levha.map(ac)))

  const dunya = new CollisionWorld()
  const gitti = { ag: new Set(), mal: new Set(), doku: new Set() }
  const ag = new Map()
  let D
  const yeni = () => { D = { t: 'dilim', dugum: [], ag: [], mal: [], doku: [], vb: [], boy: 0 } }
  const yolla = () => {
    if (!D.dugum.length) return
    const buf = new ArrayBuffer(D.boy), u = new Uint8Array(buf)
    let p = 0
    for (const v of D.vb) { u.set(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), p); p += v.byteLength }
    gonder({ t: 'dilim', dugum: D.dugum, ag: D.ag, mal: D.mal, doku: D.doku, buf }, [buf])
  }
  const koy = v => { const p = D.boy; D.vb.push(v); D.boy += v.byteLength; const ek = -D.boy & 3; if (ek) { D.vb.push(new Uint8Array(ek)); D.boy += ek } return p }

  const agCoz = i => {
    const g = P.ag[i], n = g.n, renk = g.renk || 0
    const adim = 6 + (g.uv ? 2 : 0) + renk
    const f = new Float32Array(n * adim), w = new Uint32Array(f.buffer)
    const sutun = (s, k, yer, fark) => {
      for (let c = 0; c < k; c++) {
        let v = 0
        for (let j = 0, q = yer + c; j < n; j++, q += adim) w[q] = fark ? (v = (v + s.x[s.o++]) | 0) : s.x[s.o++]
      }
    }
    sutun(akis.konum, 3, 0, true)
    if (g.nor) sutun(akis.normal, 3, 3, false)
    if (g.uv) sutun(akis.uv, 2, 6, true)
    if (renk) sutun(akis['renk' + renk], renk, adim - renk, false)
    const S = n > 65535 ? new Uint32Array(g.i) : new Uint16Array(g.i)
    for (let j = 0, v = 0, s = akis.sira; j < g.i; j++) { const e = s.x[s.o++]; S[j] = v += (e >>> 1) ^ -(e & 1) }
    if (!g.nor) normalHesapla(f, adim, S)
    const pos = new Float32Array(n * 3)
    for (let j = 0, q = 0; j < n; j++, q += adim) { pos[j * 3] = f[q]; pos[j * 3 + 1] = f[q + 1]; pos[j * 3 + 2] = f[q + 2] }
    ag.set(i, { pos, S })
    D.ag.push([i, { n, uv: !!g.uv, renk, k: g.k, vb: koy(f), vbn: f.byteLength, ib: koy(S), i: g.i, u32: n > 65535 }])
  }

  const dokuCoz = i => {
    const k = P.doku[i], [lv, x, y, w0, h0] = k.l
    const sf = sayfa[lv], bc = bc1Var && !k.alfa && k.tam && w0 % 4 === 0 && h0 % 4 === 0
    const c = { ...k, l: undefined, no: i, hw: w0, hh: h0, bc }
    if (bc) {
      const px = new Uint8Array(w0 * h0 * 3)
      for (let j = 0, p = 0; j < h0; j++) for (let q = ((y + j) * sf.width + x) * 4, e = q + w0 * 4; q < e; q += 4) { px[p++] = sf.data[q]; px[p++] = sf.data[q + 1]; px[p++] = sf.data[q + 2] }
      const out = new Uint8Array(bc1Boy(w0, h0))
      bc1(px, w0, h0, new DataView(out.buffer), 0)
      c.veri = koy(out)
    } else {
      let kat = 1
      while (k.tam && Math.max(w0, h0) / kat > hafifEn * 1.01) kat++
      const w = Math.max(1, Math.floor(w0 / kat)), h = Math.max(1, Math.floor(h0 / kat)), px = new Uint8Array(w * h * 4)
      for (let j = 0, p = 0; j < h; j++) {
        for (let u = 0; u < w; u++, p += 4) {
          let r = 0, g = 0, b = 0, a = 0
          for (let s = 0; s < kat; s++) for (let t = 0; t < kat; t++) { const q = ((y + j * kat + s) * sf.width + x + u * kat + t) * 4; r += sf.data[q]; g += sf.data[q + 1]; b += sf.data[q + 2]; a += sf.data[q + 3] }
          const n = kat * kat
          px[p] = r / n; px[p + 1] = g / n; px[p + 2] = b / n; px[p + 3] = a / n
        }
      }
      if (k.alfa) boslukRengi(px, k.sac?.avgColorSrgb)
      c.hw = w; c.hh = h
      c.veri = koy(px)
      c.veriBoy = px.length
    }
    D.doku.push([i, c])
  }

  yeni()
  for (const d of P.dugum) {
    const M = dunyaMatrisi(d)
    const bilgi = { ad: d.par ?? d.ad, tur: d.tur ?? 'duvar', carpisma: d.car, bbox_web: d.kutu ?? null }
    for (const [a, m] of d.p) {
      if (!gitti.ag.has(a)) { gitti.ag.add(a); agCoz(a) }
      if (!gitti.mal.has(m)) {
        gitti.mal.add(m)
        const mm = P.mal[m]
        if (mm.d !== undefined && !gitti.doku.has(mm.d)) { gitti.doku.add(mm.d); dokuCoz(mm.d) }
        D.mal.push([m, mm])
      }
      const { pos, S } = ag.get(a), w = new Float32Array(pos.length)
      for (let j = 0; j < pos.length; j += 3) {
        const x = pos[j], y = pos[j + 1], z = pos[j + 2]
        w[j] = M[0] * x + M[4] * y + M[8] * z + M[12]
        w[j + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]
        w[j + 2] = M[2] * x + M[6] * y + M[10] * z + M[14]
      }
      dunya.addTriangles(w, S, bilgi)
    }
    D.dugum.push({ ...d, kutu: undefined, bilgi })
    if (D.dugum.length >= 40 || D.boy > 700_000) { yolla(); yeni() }
  }
  yolla()
  const Sayilar = hafifEn < 96 ? Float32Array : Float64Array
  const c = { bounds: dunya.bounds, tris: Sayilar.from(dunya.tris), floors: Sayilar.from(dunya.floors), grid: izgaraDuz(dunya.grid), floorGrid: izgaraDuz(dunya.floorGrid) }
  gonder({ t: 'son', carpisma: c }, [c.tris.buffer, c.floors.buffer, c.grid.hucre.buffer, c.grid.no.buffer, c.floorGrid.hucre.buffer, c.floorGrid.no.buffer])
}


function boslukRengi(px, ort) {
  let r = 0, g = 0, b = 0, n = 0
  if (ort) [r, g, b] = ort.map(v => v * 255)
  else {
    for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 40) { r += px[i]; g += px[i + 1]; b += px[i + 2]; n++ }
    if (!n) return
    r /= n; g /= n; b /= n
  }
  const esik = ort ? 128 : 8
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] < esik) { px[i] = r; px[i + 1] = g; px[i + 2] = b }
}

function normalHesapla(f, adim, S) {
  for (let t = 0; t + 2 < S.length; t += 3) {
    const a = S[t] * adim, b = S[t + 1] * adim, c = S[t + 2] * adim
    const x1 = f[b] - f[a], y1 = f[b + 1] - f[a + 1], z1 = f[b + 2] - f[a + 2]
    const x2 = f[c] - f[a], y2 = f[c + 1] - f[a + 1], z2 = f[c + 2] - f[a + 2]
    let x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2
    const l = Math.sqrt(x * x + y * y + z * z)
    if (l > 0) { x /= l; y /= l; z /= l }
    for (const q of [a, b, c]) { f[q + 3] += x; f[q + 4] += y; f[q + 5] += z }
  }
  for (let q = 0; q < f.length; q += adim) {
    const l = Math.sqrt(f[q + 3] ** 2 + f[q + 4] ** 2 + f[q + 5] ** 2) || 1
    f[q + 3] /= l; f[q + 4] /= l; f[q + 5] /= l
  }
}



const kumeler = new Map()
async function kaynak(kok, [f, bas, boy], sinyal) {
  if (!f.endsWith('.kum')) return indir(kok + f, { boy, sinyal })
  let k = kumeler.get(f)
  if (!k) {
    k = indir(kok + f, {})
    k.catch(() => kumeler.delete(f))
    kumeler.set(f, k)
    if (kumeler.size > 40) kumeler.delete(kumeler.keys().next().value)
  }
  return (await k).subarray(bas, bas + boy)
}


export async function dokuGetir(kok, yer, en, sinyal) {
  const u8 = await kaynak(kok, yer, sinyal)
  let bm = await gorselAc(u8, yer[3])
  const uzun = Math.max(bm.width, bm.height)
  if (en && uzun > en) {
    const w = Math.max(1, Math.round(bm.width * en / uzun)), h = Math.max(1, Math.round(bm.height * en / uzun))
    let k = null
    try { k = await createImageBitmap(bm, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high', premultiplyAlpha: 'none' }) } catch {  }
    if (!k || k.width !== w || k.height !== h) {
      k?.close?.()
      const c = tuval(w, h)
      c.getContext('2d').drawImage(bm, 0, 0, w, h)
      k = c.transferToImageBitmap?.() ?? c
    }
    bm.close?.()
    bm = k
  } else if (!en && Math.max(bm.width, bm.height) > 1024) {
    const { width, height } = bm, c = tuval(width, height), g = c.getContext('2d', { willReadFrequently: true })
    g.drawImage(bm, 0, 0)
    bm.close?.()
    const pixels = g.getImageData(0, 0, width, height).data.buffer
    c.width = c.height = 1
    return { width, height, pixels }
  }
  return bm
}
