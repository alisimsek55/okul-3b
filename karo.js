

import { tuneTextureQuality, estimateTextureVramBytes } from './malzeme.js'
import { calcBc7VramBytes, glBasla, glBitir } from './bc7.js'
import { indir } from './bolge_coz.js'
import { referansIzgara, bitmapIzgara } from './dogrula.js'
import { SorguDogrulayici } from './bolge_dogrula.js'

export const VRAM_LIMIT_DESKTOP = 1536 * 1024 * 1024
export const VRAM_LIMIT_DESKTOP_BC7 = 620 * 1024 * 1024
export const VRAM_LIMIT_PHONE = 350 * 1024 * 1024
export const MAX_UPLOADS_PER_FRAME = 2
export const MAX_QUEUED_TILES = 8
export const FRAME_UPLOAD_BUDGET_MS = 4.5


export function pointToBboxDist(pos, bbox) {
  if (!bbox || bbox.length < 2) return 999
  const [mn, mx] = bbox
  const dx = pos[0] < mn[0] ? mn[0] - pos[0] : (pos[0] > mx[0] ? pos[0] - mx[0] : 0)
  const dy = pos[1] < mn[1] ? mn[1] - pos[1] : (pos[1] > mx[1] ? pos[1] - mx[1] : 0)
  const dz = pos[2] < mn[2] ? mn[2] - pos[2] : (pos[2] > mx[2] ? pos[2] - mx[2] : 0)
  return Math.hypot(dx, dy, dz)
}

function bboxCenterAndRadius(bbox) {
  const cx = (bbox[0][0] + bbox[1][0]) * 0.5
  const cy = (bbox[0][1] + bbox[1][1]) * 0.5
  const cz = (bbox[0][2] + bbox[1][2]) * 0.5
  const rx = (bbox[1][0] - bbox[0][0]) * 0.5
  const ry = (bbox[1][1] - bbox[0][1]) * 0.5
  const rz = (bbox[1][2] - bbox[0][2]) * 0.5
  return { center: [cx, cy, cz], radius: Math.hypot(rx, ry, rz) }
}


export function requiredTileDist(mm = 2.0, fovDeg = 65.0, viewportH = 900) {
  const m = Number.isFinite(mm) && mm > 0 ? mm : 2.0
  const radPerPx = (Math.max(25, Math.min(110, fovDeg)) * Math.PI / 180) / Math.max(720, viewportH)
  const d = ((4.0 * m) / 1000.0) / Math.max(radPerPx, 1e-5)
  return Math.max(6.0, Math.min(24.0, d))
}


export function planTileStream({
  items,
  pos,
  fwd = null,
  resident,
  baseVramBytes = 0,
  phone = false,
  vramLimit = null,
  maxConcurrent = null,
  fovDeg = 65.0,
  viewportH = 900,
  nowMs = 0
}) {
  const limit = vramLimit ?? (phone ? VRAM_LIMIT_PHONE : VRAM_LIMIT_DESKTOP)
  const budget = Math.max(0, limit - baseVramBytes)
  const conc = maxConcurrent ?? (phone ? 2 : 4)

  const halfConeRad = Math.min(Math.PI * 0.48, ((fovDeg * 1.15) * Math.PI / 180))
  const cosCone = Math.cos(halfConeRad)

  const scored = []
  for (const it of items) {
    const dist = pointToBboxDist(pos, it.bbox)
    const maxD = it.maxDist ?? requiredTileDist(it.mm ?? 2.0, fovDeg, viewportH)
    let inCone = true
    let dot = 1.0
    if (fwd && it.bbox) {
      const { center, radius } = bboxCenterAndRadius(it.bbox)
      const vx = center[0] - pos[0], vy = center[1] - pos[1], vz = center[2] - pos[2]
      const vl = Math.hypot(vx, vy, vz)
      if (vl > radius + 0.25) {
        dot = (vx * fwd[0] + vy * fwd[1] + vz * fwd[2]) / vl

        const angPad = Math.min(0.45, radius / Math.max(vl, 0.5))
        inCone = dot >= (cosCone - angPad)
      }
    }
    scored.push({
      item: it,
      dist,
      dot,
      inCone,
      inRange: dist <= maxD
    })
  }

  scored.sort((a, b) => {
    if (a.inCone !== b.inCone) return a.inCone ? -1 : 1
    return a.dist - b.dist
  })

  const want = []
  const wantSet = new Set()
  let usedWant = 0
  for (const s of scored) {
    if (!s.inRange) continue
    const bytes = s.item.vramBytes || 0
    if (usedWant + bytes > budget) continue
    want.push(s)
    wantSet.add(s.item.id)
    usedWant += bytes
  }

  let currentVram = 0
  for (const st of resident.values()) {
    if (st.ready || st.inflight) currentVram += st.vramBytes || 0
  }

  const tasks = []
  let needBytes = 0
  for (const s of want) {
    if (tasks.length >= conc) break
    const st = resident.get(s.item.id)
    if (st && (st.ready || st.inflight)) continue
    if (st && st.failedUntil && nowMs < st.failedUntil) continue
    tasks.push(s.item)
    needBytes += s.item.vramBytes || 0
  }

  const evict = []
  const evictCand = []
  for (const [id, st] of resident) {
    if (!st.ready || st.inflight) continue
    if (!wantSet.has(id)) {
      evictCand.push({ id, lastUsed: st.lastUsed || 0, vramBytes: st.vramBytes || 0 })
    }
  }
  evictCand.sort((a, b) => a.lastUsed - b.lastUsed)

  let projected = currentVram + needBytes
  for (const c of evictCand) {
    if (projected <= budget) break
    evict.push(c.id)
    projected -= c.vramBytes
  }

  return {
    want: want.map(s => s.item.id),
    tasks,
    evict,
    budgetBytes: budget,
    limitBytes: limit,
    currentVramBytes: currentVram
  }
}


export function parseTilesFromMeta(raw, baseUrl, materialRecords, partRecords, defaultRoot = 'ag/doku/', { bc7Supported = false } = {}) {
  if (!raw || typeof raw !== 'object') return []
  const out = []
  const estBytes = (w, h) => bc7Supported ? calcBc7VramBytes(w, h, true) : Math.round(w * h * 4 * 1.334)

  if (Array.isArray(raw.karolar) && raw.karolar.length) {
    const kokRaw = typeof raw.karo_kok === 'string' ? raw.karo_kok : 'doku/'
    const kokNorm = kokRaw.startsWith('http') || kokRaw.startsWith('/')
      ? kokRaw.replace(/\/?$/, '/')
      : `${baseUrl}/ag/${kokRaw.replace(/^\.?\//, '').replace(/([^/])$/, '$1/')}`

    for (const k of raw.karolar) {
      if (!k || !k.mal || !k.url) continue
      const mal = String(k.mal)
      const recs = materialRecords?.get(mal) || partRecords?.get(mal) || null
      if (materialRecords && (!recs || !recs.length)) continue
      const w = Number(k.w || 1024)
      const h = Number(k.h || 1024)
      const u = String(k.url)
      const fullUrl = (u.startsWith('http') || u.startsWith('/')) ? u : (kokNorm + u.replace(/^\.?\//, ''))
      const bbox = k.kutu || k.bbox_web || recs?.[0]?.bbox || null
      out.push({
        id: mal,
        targetKey: mal,
        targetByMat: !!(materialRecords && materialRecords.has(mal)),
        kind: 'full',
        url: fullUrl,
        w,
        h,
        mm: Number(k.mm || 2.0),
        vramBytes: estBytes(w, h),
        dlBytes: Number(k.bayt || 0),
        rect: [0, 0, 1, 1],
        maxDist: k.mesafe ? Number(k.mesafe) : undefined,
        bbox
      })
    }
  }

  const extraList = Array.isArray(raw.yuzeyler) ? raw.yuzeyler : []
  for (const entry of extraList) {
    if (!entry) continue
    const ad = String(entry.ad || entry.parca || entry.mal || '')
    if (!ad) continue
    const recs = materialRecords?.get(ad) || partRecords?.get(ad) || null
    if (partRecords && (!recs || !recs.length)) continue
    const bbox = entry.kutu || entry.bbox_web || entry.bbox || recs?.[0]?.bbox || null
    const fullW = Number(entry.tam_w || entry.w || 1024)
    const fullH = Number(entry.tam_h || entry.h || 1024)
    const directUrl = entry.tam_url || entry.url
    if (directUrl) {
      const fullUrl = directUrl.startsWith('http') || directUrl.startsWith('/')
        ? directUrl
        : `${baseUrl}/${directUrl.replace(/^\.?\//, '')}`
      out.push({
        id: ad,
        targetKey: ad,
        targetByMat: !!(materialRecords && materialRecords.has(ad)),
        kind: 'full',
        url: fullUrl,
        w: fullW,
        h: fullH,
        mm: Number(entry.mm || 2.0),
        vramBytes: Number(entry.vram_bayt) || estBytes(fullW, fullH),
        rect: entry.rect || [0, 0, 1, 1],
        maxDist: entry.mesafe ? Number(entry.mesafe) : undefined,
        bbox
      })
    } else if (Array.isArray(entry.karolar) && entry.karolar.length) {
      out.push({
        id: ad,
        targetKey: ad,
        targetByMat: false,
        kind: 'grid',
        w: fullW,
        h: fullH,
        mm: Number(entry.mm || 2.0),
        vramBytes: Number(entry.vram_bayt) || estBytes(fullW, fullH),
        maxDist: entry.mesafe ? Number(entry.mesafe) : undefined,
        bbox,
        tiles: entry.karolar.map((t, ti) => {
          const u = String(t.url || '')
          return {
            id: `${ad}#${ti}`,
            url: (u.startsWith('http') || u.startsWith('/')) ? u : `${baseUrl}/${u.replace(/^\.?\//, '')}`,
            u0: Number(t.u0 ?? 0), v0: Number(t.v0 ?? 0), u1: Number(t.u1 ?? 1), v1: Number(t.v1 ?? 1),
            x: t.x, y: t.y, w: t.w, h: t.h
          }
        })
      })
    }
  }

  return out
}

export class KaroAkisYoneticisi {
  constructor({ device, malzeme, baseUrl, phone = false, manifestUrl = null }) {
    this.device = device
    this.malzeme = malzeme
    this.baseUrl = baseUrl
    this.phone = phone
    this.manifestUrl = manifestUrl
    this.vramLimit = phone ? VRAM_LIMIT_PHONE : (malzeme?.bc7?.supported ? VRAM_LIMIT_DESKTOP_BC7 : VRAM_LIMIT_DESKTOP)
    this.maxConcurrent = phone ? 1 : 8
    this.items = []
    this._itemIds = new Set()
    this.resident = new Map()
    this._uploadQueue = []
    this._dogrulanan = []
    this.reddedilen = 0
    this.dogrulayici = null
    this._isler = []
    this.inflightCount = 0
    this.clock = 0
    this.enabled = false
    this.sources = []
    this._scanTimer = 0
    this._uploadTimesMs = []

    globalThis.addEventListener?.('online', () => { for (const st of this.resident.values()) st.failedUntil = 0 })
  }

  
  registerRegionMeta(metaRaw, sourceLabel = '') {
    if (!metaRaw || typeof metaRaw !== 'object') return 0
    const parsed = parseTilesFromMeta(metaRaw, this.baseUrl, this.malzeme.materialRecords, this.malzeme.partRecords, 'ag/doku/', {
      bc7Supported: !!this.malzeme?.bc7?.supported
    })
    let added = 0
    for (const it of parsed) {
      if (this._itemIds.has(it.id)) continue
      this._itemIds.add(it.id)
      this.items.push(it)
      added++
    }
    if (added > 0) {
      this.enabled = true
      if (sourceLabel && !this.sources.includes(sourceLabel)) this.sources.push(sourceLabel)
    }
    return added
  }

  async init() {
    if (!this.manifestUrl) return this.enabled
    try {
      const r = await fetch(this.manifestUrl)
      if (!r.ok) return this.enabled
      const raw = await r.json()
      this.registerRegionMeta(raw, this.manifestUrl)
    } catch {

    }
    return this.enabled
  }

  
  get _activeTileJob() { return this._isler[0] ?? null }

  _getTargets(item) {
    if (item.targetByMat) {
      const m = this.malzeme.materialRecords.get(item.targetKey)
      if (m && m.length) return m
    }
    return this.malzeme.partRecords.get(item.targetKey) || []
  }

  async _fetchBitmap(url, sinyal) {
    const blob = new Blob([await indir(url, { sinyal, deneme: 4 })])
    if (typeof createImageBitmap === 'function') {
      if (this.phone) {
        const source = await createImageBitmap(blob)
        try { return { source, ref: bitmapIzgara(source, false) } }
        catch (e) { source.close(); throw e }
      }
      const [source, ref] = await Promise.all([createImageBitmap(blob), referansIzgara(blob)])
      return { source, ref }
    }
    const source = await new Promise((resolve, reject) => {
      const img = new Image()
      const objUrl = URL.createObjectURL(blob)
      img.onload = () => { URL.revokeObjectURL(objUrl); resolve(img) }
      img.onerror = e => { URL.revokeObjectURL(objUrl); reject(e) }
      img.src = objUrl
    })
    return { source, ref: bitmapIzgara(source) }
  }

  async _loadItem(item) {
    const prev = this.resident.get(item.id)
    const st = {
      item,
      tex: null,
      mix: 0,
      targetMix: 1,
      ready: false,
      inflight: true,
      failedUntil: 0,
      red: prev?.red || 0,
      vramBytes: item.vramBytes,
      lastUsed: ++this.clock,
      kes: new AbortController()
    }
    if (prev && prev.tex) {
      try { prev.tex.destroy() } catch {  }
    }
    this.resident.set(item.id, st)
    this.inflightCount++

    try {
      let source = null
      let ref = null
      let w = item.w
      let h = item.h

      if (item.kind === 'full') {
        ({ source, ref } = await this._fetchBitmap(item.url, st.kes.signal))
        w = source.width || w
        h = source.height || h
      } else if (item.kind === 'grid') {
        const cv = document.createElement('canvas')
        cv.width = w
        cv.height = h
        const ctx = cv.getContext('2d')
        const recs = this._getTargets(item)
        const baseSrc = recs[0]?.baseTex?._levels?.[0]
        if (baseSrc) {
          try { ctx.drawImage(baseSrc, 0, 0, w, h) } catch {  }
        }
        const bitmaps = await Promise.all(item.tiles.map(t => this._fetchBitmap(t.url, st.kes.signal).then(b => b.source).catch(() => null)))
        for (let i = 0; i < item.tiles.length; i++) {
          const bm = bitmaps[i]
          if (!bm) continue
          const t = item.tiles[i]
          const dx = t.x ?? Math.round(t.u0 * w)
          const dy = t.y ?? Math.round(t.v0 * h)
          const dw = t.w ?? Math.max(1, Math.round((t.u1 - t.u0) * w))
          const dh = t.h ?? Math.max(1, Math.round((t.v1 - t.v0) * h))
          ctx.drawImage(bm, dx, dy, dw, dh)
          bm.close?.()
        }
        source = cv
        ref = bitmapIzgara(cv)
      }

      if (this.resident.get(item.id) !== st) {
        source?.close?.()
        return
      }

      st.indi = true
      this._uploadQueue.push({ id: item.id, st, source, ref, w, h })
    } catch {

      st.inflight = false
      st.failedUntil = performance.now() + 30000
    } finally {
      this.inflightCount = Math.max(0, this.inflightCount - 1)
    }
  }

  
  _dogrulamayaAl(id, st, tex, ref, ms) {
    try {
      this.dogrulayici ??= new SorguDogrulayici(this.device.gl, {
        basla: vao => glBasla(this.device, vao),
        bitir: () => glBitir(this.device)
      })
      const is = this.dogrulayici.baslat(tex.impl._glTexture, tex.numLevels, tex.width, tex.height, !tex._compressed, ref)
      this._dogrulanan.push({ id, st, tex, is, ref, ms, t0: performance.now() })
    } catch (err) {

      console.warn('Karo doğrulayıcı çalışmadı, hafif doku kalıyor:', err)
      tex.destroy()
      st.inflight = false
      st.failedUntil = performance.now() + 30000
    }
  }

  _dogrulananlaraBak() {
    for (let i = 0; i < this._dogrulanan.length;) {
      const d = this._dogrulanan[i]
      let sonuc = null
      const iptal = this.resident.get(d.id) !== d.st || this.device.gl.isContextLost()
      if (!iptal) sonuc = this.dogrulayici.bak(d.is, d.ref)
      if (!sonuc && (iptal || performance.now() - d.t0 > 3000)) {
        this.dogrulayici.birak(d.is)
        sonuc = { tamam: false, neden: 'ekran kartı yanıt vermedi' }
      }
      if (!sonuc) { i++; continue }
      this._dogrulanan.splice(i, 1)
      if (this.resident.get(d.id) !== d.st) {
        d.tex.destroy()
      } else if (sonuc.tamam) {
        d.st.red = 0
        d.st.olcum = sonuc
        this._finishUploadedTexture(d.st, d.tex, d.ms)
      } else {

        d.tex.destroy()
        this.reddedilen++
        d.st.red++
        d.st.inflight = false
        d.st.failedUntil = performance.now() + Math.min(30000, 250 * 2 ** (d.st.red - 1))
        console.warn(`Karo doğrulanmadı, yeniden denenecek: ${d.id} (${sonuc.neden})`)
      }
    }
  }

  _finishUploadedTexture(st, tex, dtMs) {
    this._uploadTimesMs.push(dtMs)
    if (this._uploadTimesMs.length > 200) this._uploadTimesMs.shift()

    st.tex = tex
    st.vramBytes = estimateTextureVramBytes(tex)
    st.ready = true
    st.inflight = false
    st.lastUsed = ++this.clock

    const recs = this._getTargets(st.item)
    const rect = new Float32Array(st.item.rect || [0, 0, 1, 1])
    for (const r of recs) {
      r.mat.setParameter('uDetailMap', tex)
      r.mat.setParameter('uDetailIsLinear', 1.0)
      r.mat.setParameter('uDetailRect', rect)
      r.mat.setParameter('uDetailMix', 0.0)
    }
  }

  _drainUploadQueue() {
    this._dogrulananlaraBak()
    const bc7 = this.malzeme?.bc7

    if (bc7?.supported) {
      if (!bc7.hazirMi()) return
      while (this._isler.length < (this.phone ? 1 : 6) && this._uploadQueue.length > 0) {
        const item = this._uploadQueue.shift()
        if (this.resident.get(item.id) !== item.st) { item.source?.close?.(); continue }
        const job = bc7.createTileJob(item.source, {
          name: `karo_${item.id}_bc7`,
          maxDim: this.phone ? 1024 : 2048,
          isSrgb: true,
          opaque: true,
          flipY: false,
          addressU: pc.ADDRESS_CLAMP_TO_EDGE,
          addressV: pc.ADDRESS_CLAMP_TO_EDGE,
          bandBlocksY: 32
        })
        if (job) { this._isler.push({ id: item.id, st: item.st, source: item.source, ref: item.ref, job }); continue }
        item.source?.close?.()
        item.st.inflight = false
        item.st.failedUntil = performance.now() + 30000
      }
      for (let i = 0; i < this._isler.length; i++) {
        const cur = this._isler[i]
        const gecerli = this.resident.get(cur.id) === cur.st
        if (!gecerli) bc7.abortTileJob(cur.job)
        const res = gecerli ? bc7.stepTileJob(cur.job) : { done: true, tex: null }
        if (res.stepMs) {
          this._uploadTimesMs.push(res.stepMs)
          if (this._uploadTimesMs.length > 200) this._uploadTimesMs.shift()
        }
        if (!res.done) continue
        cur.source?.close?.()
        this._isler.splice(i--, 1)
        if (!gecerli) continue
        if (res.tex) this._dogrulamayaAl(cur.id, cur.st, res.tex, cur.ref, res.stepMs)
        else {
          cur.st.inflight = false
          cur.st.failedUntil = performance.now() + 30000
        }
      }
      return
    }

    let uploaded = 0
    const frameT0 = performance.now()
    while (this._uploadQueue.length > 0 && uploaded < MAX_UPLOADS_PER_FRAME) {
      if (uploaded > 0 && (performance.now() - frameT0) >= FRAME_UPLOAD_BUDGET_MS * 0.65) break
      const job = this._uploadQueue.shift()
      const { id, st, source, ref, w, h } = job
      if (this.resident.get(id) !== st) {
        source?.close?.()
        continue
      }
      const t0 = performance.now()
      try {
        const tex = new pc.Texture(this.device, {
          name: `karo_${id}`,
          width: w,
          height: h,
          format: pc.PIXELFORMAT_SRGBA8,
          mipmaps: true,
          minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
          magFilter: pc.FILTER_LINEAR,
          addressU: pc.ADDRESS_CLAMP_TO_EDGE,
          addressV: pc.ADDRESS_CLAMP_TO_EDGE,
          flipY: false
        })
        tuneTextureQuality(tex, this.device)
        tex.setReleaseSourceAfterUpload?.()
        tex.setSource(source)
        this.device.setTexture(tex, 0)
        source?.close?.()
        this._dogrulamayaAl(id, st, tex, ref, performance.now() - t0)
        uploaded++
        if ((performance.now() - frameT0) >= FRAME_UPLOAD_BUDGET_MS) break
      } catch {
        source?.close?.()
        st.inflight = false
        st.failedUntil = performance.now() + 30000
      }
    }
  }

  _releaseEntry(id) {
    const st = this.resident.get(id)
    if (!st) return
    const recs = this._getTargets(st.item)
    for (const r of recs) {
      r.mat.setParameter('uDetailMix', 0.0)
      r.mat.setParameter('uDetailMap', r.baseTex || this.malzeme.fallbackWhite)
    }
    if (st.tex) {
      st.tex.destroy()
      st.tex = null
    }
    if (st.inflight) st.kes?.abort(new Error('iptal'))
    this.resident.delete(id)
  }

  update(pos, fwd, dt, { fovDeg = 65.0, viewportH = 900 } = {}) {
    if (!this.enabled) return
    this.clock++

    if (!this.hizli) this.malzeme.bc7?.kareBasi?.(1048576, 8388608)
    this._drainUploadQueue()

    const fadeSpeed = 4.0
    for (const [id, st] of this.resident) {
      if (!st.ready) continue
      if (Math.abs(st.mix - st.targetMix) > 0.001) {
        if (st.mix < st.targetMix) st.mix = Math.min(st.targetMix, st.mix + dt * fadeSpeed)
        else st.mix = Math.max(st.targetMix, st.mix - dt * fadeSpeed)
        const recs = this._getTargets(st.item)
        for (const r of recs) r.mat.setParameter('uDetailMix', st.mix)
      }
      if (st.targetMix <= 0.001 && st.mix <= 0.001) {
        this._releaseEntry(id)
      }
    }

    this._scanTimer += dt
    if (this._scanTimer < (this.hizli ? 0.06 : 0.12)) return
    this._scanTimer = 0

    const y = this._yakin
    if (!y || y.n !== this.items.length || Math.hypot(pos[0] - y.p[0], pos[1] - y.p[1], pos[2] - y.p[2]) > 2) {
      this._yakin = { n: this.items.length, p: [...pos], L: this.items.filter(it => pointToBboxDist(pos, it.bbox) < 28 || !it.bbox) }
    }
    const plan = planTileStream({
      items: this._yakin.L,
      pos,
      fwd,
      resident: this.resident,
      baseVramBytes: this.malzeme.baseVramBytes,
      phone: this.phone,
      vramLimit: this.detailLimit
        ? Math.min(this.vramLimit,this.malzeme.baseVramBytes+this.detailLimit)
        : this.vramLimit,
      maxConcurrent: this.maxConcurrent,
      fovDeg,
      viewportH,
      nowMs: performance.now()
    })

    for (const id of plan.want) {
      const st = this.resident.get(id)
      if (st && st.ready) {
        st.lastUsed = this.clock
        st.targetMix = 1.0
      }
    }

    const istenen = new Set(plan.want)
    for (const [id, st] of this.resident) {
      if (st.inflight && st.kes && !st.indi && !istenen.has(id) &&
          pointToBboxDist(pos, st.item.bbox) > (st.item.maxDist ?? requiredTileDist(st.item.mm ?? 2.0, fovDeg, viewportH)) + 1.5) this._releaseEntry(id)
    }

    for (const id of plan.evict) {
      const st = this.resident.get(id)
      if (st && st.ready) st.targetMix = 0.0
    }

    for (const task of plan.tasks) {
      if ((this.phone && this._isler.length + this._uploadQueue.length + this._dogrulanan.length > 0) || this.inflightCount >= this.maxConcurrent || this.inflightCount + this._uploadQueue.length >= MAX_QUEUED_TILES) break
      this._loadItem(task)
    }
  }

  async settle(getPos, getFwd, { timeoutMs = 4000, fovDeg = 65.0, viewportH = 900 } = {}) {
    if (!this.enabled) return this.stats()
    const t0 = performance.now()
    this._scanTimer = 1.0
    this.update(getPos(), getFwd(), 0.2, { fovDeg, viewportH })
    while (performance.now() - t0 < timeoutMs) {
      const pendingFade = Array.from(this.resident.values()).some(s => s.ready && Math.abs(s.mix - s.targetMix) > 0.02)
      if (this.inflightCount === 0 && this._uploadQueue.length === 0 && this._isler.length === 0 && this._dogrulanan.length === 0 && !pendingFade) break
      this.update(getPos(), getFwd(), 0.15, { fovDeg, viewportH })
      await new Promise(r => setTimeout(r, 25))
    }
    return this.stats()
  }

  stats() {
    let streamVram = 0
    let readyCount = 0
    for (const st of this.resident.values()) {
      if (st.ready) {
        streamVram += st.vramBytes || 0
        readyCount++
      }
    }
    const baseVram = this.malzeme.baseVramBytes
    let p50 = 0, p99 = 0, mx = 0
    if (this._uploadTimesMs.length > 0) {
      const s = [...this._uploadTimesMs].sort((a, b) => a - b)
      p50 = s[Math.floor(s.length * 0.5)]
      p99 = s[Math.min(s.length - 1, Math.floor(s.length * 0.99))]
      mx = s[s.length - 1]
    }
    return {
      etkin: this.enabled,
      bc7Etkin: !!this.malzeme?.bc7?.supported,
      kaynaklar: [...this.sources],
      toplamAday: this.items.length,
      yuklu: readyCount,
      akan: this.inflightCount,
      kuyruk: this._uploadQueue.length,
      dogrulanan: this._dogrulanan.length,
      reddedilen: this.reddedilen,
      tabanVramMB: +(baseVram / (1024 * 1024)).toFixed(1),
      akisVramMB: +(streamVram / (1024 * 1024)).toFixed(1),
      toplamVramMB: +((baseVram + streamVram) / (1024 * 1024)).toFixed(1),
      sinirVramMB: +(this.vramLimit / (1024 * 1024)).toFixed(0),
      yuklemeMsP50: +p50.toFixed(2),
      yuklemeMsP99: +p99.toFixed(2),
      yuklemeMsMax: +mx.toFixed(2)
    }
  }
}
