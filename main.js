

import { buildGraph } from './cizge.js'
import { CollisionWorld, BODY_RADIUS, EYE_HEIGHT, extractWorldMeshGeometry } from './carpisma.js'
import { planRegionLoads, shouldSkipPartInRegion, NEW_PART_SET } from './bolge.js'
import { MalzemeYoneticisi } from './malzeme.js'
import { KaroAkisYoneticisi } from './karo.js'
import { Gorunum } from './gorunum.js'
import { BolgeAkis, yurumeAyari } from './bolge_akis.js'
import { veriHazir, zaman, fetchJsonOrNull, safeRelPath, tutumlu } from './bolge_erken.js'

const q = new URLSearchParams([...new URLSearchParams(location.search)].filter(([k]) => ['oda','mod','menu','sessiz'].includes(k)))
const canvas = document.getElementById('tuval')
const loadEl = document.getElementById('yukle')
const pctEl = document.getElementById('yuzde')
const subEl = document.getElementById('yukle-alt')
const barEl = document.getElementById('yukle-dolgu')
const retryEl = document.getElementById('yukle-tekrar')
const tipEl = document.getElementById('ipucu')
const hudEl = document.getElementById('durum')
const fpsEl = document.getElementById('bilgi-fps')
const fovEl = document.getElementById('bilgi-aci')

const stickRing = document.getElementById('sol-cubuk')
const stickKnob = document.getElementById('sol-top')

function finiteNum(raw, fallback) {
  if (raw === null || raw === undefined || raw === '') return fallback
  const n = Number(raw)
  return Number.isFinite(n) ? n : fallback
}

const phone = q.get('telefon') === '1' || matchMedia('(pointer:coarse)').matches
const testMode = false || q.has('temiz')
const debugHud = false && !q.has('temiz')
const fixedDprMode = q.get('sabitDpr') === '1'
const baseUrl = safeRelPath(q.get('veri'), 'veri')

let failed = false
let pct = 0
function setProgress(n, text) {
  if (failed) return
  pct = Math.max(pct, Math.min(100, Math.round(n)))
  pctEl.textContent = '%' + pct
  if (barEl) barEl.style.width = Math.max(4, pct) + '%'
  if (text) subEl.textContent = text
}

function showError(err) {
  failed = true
  console.error(err)
  loadEl.hidden = false
  pctEl.textContent = 'Hata'
  subEl.textContent = String(err?.message || err)
  if (retryEl) {
    retryEl.hidden = false
    retryEl.onclick = () => location.reload()
  }
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v
}

performance.setResourceTimingBufferSize?.(8000)
zaman.betik = Math.round(performance.now())

let device
try {
  device = await pc.createGraphicsDevice(canvas, {
    deviceTypes: ['webgl2'],
    antialias: !tutumlu,
    alpha: false,
    powerPreference: 'high-performance'
  })
} catch (err) {
  showError('Bu tarayıcı WebGL2 grafik desteğini başlatamadı. Sayfayı normal tarayıcıda açıp tekrar deneyin.')
  throw err
}
zaman.aygit = Math.round(performance.now())
const app = new pc.Application(canvas, { graphicsDevice: device })


let memCtxLosses = []
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault?.()
  const an = Date.now()
  let eski = memCtxLosses.filter(t => an - t < 60000)
  try {
    eski = JSON.parse(sessionStorage.getItem('baglamKaybi') || '[]').filter(t => an - t < 60000)
  } catch {  }
  if (eski.length >= 2) {
    showError('Grafik bağlantısı kesildi. Sayfayı yeniden yükleyerek devam edebilirsin.')
    return
  }
  eski.push(an)
  memCtxLosses = eski
  try { sessionStorage.setItem('baglamKaybi', JSON.stringify(eski)) } catch {
    showError('Grafik bağlantısı kesildi. Lütfen tekrar deneyin.')
    return
  }
  setTimeout(() => location.reload(), 1200)
})

const nativeDpr = window.devicePixelRatio || 1
const maxDprCap = tutumlu ? 1 : 2.0
const forcedDprRaw = q.has('dpr') ? finiteNum(q.get('dpr'), NaN) : NaN
const forcedDpr = Number.isFinite(forcedDprRaw) ? clamp(forcedDprRaw, 0.5, 2.0) : null
const maxTargetDpr = forcedDpr ?? Math.min(nativeDpr, maxDprCap)

const dprLadder = (phone ? [1.0, 1.5, 2.0] : [0.75, 1.0, 1.25, 1.5, 1.75, 2.0]).filter(v => v <= maxTargetDpr + 1e-4)
if (!dprLadder.length || dprLadder[dprLadder.length - 1] < maxTargetDpr - 0.02) {
  dprLadder.push(maxTargetDpr)
}
let dprIndex = dprLadder.length - 1
let currentDpr = dprLadder[dprIndex]
device.maxPixelRatio = currentDpr

app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW)
app.setCanvasResolution(pc.RESOLUTION_AUTO)
const scheduleResize = () => {
  app.resizeCanvas()
  setTimeout(() => app.resizeCanvas(), 120)
}
window.addEventListener('resize', () => app.resizeCanvas())
window.addEventListener('orientationchange', scheduleResize)
window.visualViewport?.addEventListener('resize', () => app.resizeCanvas())

function entity(name, parent = app.root) {
  const e = new pc.Entity(name)
  parent.addChild(e)
  return e
}

const camera = entity('Bakış')
let fov = clamp(finiteNum(q.get('fov'), 65), 30, 90)
camera.addComponent('camera', {
  nearClip: 0.05,
  farClip: 120,
  fov,
  clearColor: new pc.Color(0.10, 0.12, 0.15),
  toneMapping: pc.TONEMAP_LINEAR
})

app.scene.exposure = 1.0
app.scene.ambientLight = new pc.Color(0.55, 0.56, 0.58)
const sun = entity('Işık')
sun.addComponent('light', { type: 'directional', intensity: 1.05, color: new pc.Color(1, 0.98, 0.94) })
sun.setEulerAngles(48, 32, 0)

let yaw = 0
let pitch = 0
function applyAim() {
  pitch = clamp(pitch, -85, 85)
  camera.setEulerAngles(pitch, yaw, 0)
  camera.camera.fov = fov
  fovEl.textContent = Math.round(fov) + '°'
}

import { indir } from './bolge_coz.js'

async function loadAsset(url, type) {
  if (type === 'container' && url === 'ucak/taygun.glb') {
    const blob = new Blob([await indir(url, { deneme: 4 })], { type: 'model/gltf-binary' })
    const src = URL.createObjectURL(blob)
    try {
      return await new Promise((resolve, reject) => {
        app.assets.loadFromUrlAndFilename(src, 'taygun.glb', type, (err, asset) => err ? reject(err) : resolve(asset))
      })
    } finally { URL.revokeObjectURL(src) }
  }
  return new Promise((resolve, reject) => {
    app.assets.loadFromUrl(url, type, (err, asset) => err ? reject(err) : resolve(asset))
  })
}


function parsePartsMeta(raw) {
  const map = new Map()
  const list = Array.isArray(raw) ? raw : (Array.isArray(raw?.parcalar) ? raw.parcalar : [])
  for (const item of list) {
    if (!item || !item.ad) continue
    map.set(String(item.ad), {
      ad: String(item.ad),
      tur: String(item['tür'] || item.tur || 'duvar').toLowerCase(),
      carpisma: item.carpisma,
      bbox_web: item.bbox_web || null
    })
  }
  return map
}


async function discoverRegions(dugumRaw) {
  const liste = await fetchJsonOrNull(`${baseUrl}/ag/liste.json`)
  let raw = []
  let akisUrl = null
  if (Array.isArray(liste?.bolgeler) && liste.bolgeler.length) {
    raw = liste.bolgeler
    if (typeof liste.akis === 'string' && liste.akis.trim()) akisUrl = `${baseUrl}/${liste.akis.replace(/^\.?\//, '')}`
  } else if (Array.isArray(liste) && liste.length) {
    raw = liste
  } else if (Array.isArray(dugumRaw?.ag) && dugumRaw.ag.length) {
    raw = dugumRaw.ag
  } else {
    const probes = [...NEW_PART_SET, 'deneme', 'ornek', 'kat']
    const results = await Promise.all(probes.map(async name => {
      try {
        const r = await fetch(`${baseUrl}/ag/${name}.glb`, { method: 'HEAD' })
        return r.ok ? name : null
      } catch {
        return null
      }
    }))
    raw = results.filter(Boolean)
  }
  return { ...planRegionLoads(raw), akisUrl }
}

function computePositionsBbox(positions) {
  let minX = Infinity, maxX = -Infinity
  let minY = Infinity, maxY = -Infinity
  let minZ = Infinity, maxZ = -Infinity
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2]
    if (x < minX) minX = x; if (x > maxX) maxX = x
    if (y < minY) minY = y; if (y > maxY) maxY = y
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z
  }
  if (!Number.isFinite(minX)) return null
  return [[minX, minY, minZ], [maxX, maxY, maxZ]]
}

let graph = buildGraph({ dugum: [], kenar: [] })
const collision = new CollisionWorld(BODY_RADIUS)
const floorGlossDefault = clamp(finiteNum(q.get('zeminYansima'), 0.0), 0.0, 1.0)
const perforatedMode = q.get('delik') === 'a2c' ? 'a2c' : 'blend'
const useBc7 = q.get('bc7') !== '0'
const gorunumAcik = q.get('gorunum') !== '0'
const malzeme = new MalzemeYoneticisi(device, { floorGloss: floorGlossDefault, perforatedMode, phone, useBc7, gorunum: gorunumAcik })
const karoAkis = new KaroAkisYoneticisi({
  device,
  malzeme,
  baseUrl,
  phone,
  manifestUrl: safeRelPath(q.get('akis'), null)
})
let bolgeConfig = null

let columnAnchor = null
const columnGroups = new Map()
const sceneRoot = entity('Sahne')
const agRoot = entity('Ağ', sceneRoot)
let loadedRegionNames = []

function kolonEkle(ad, mn, mx) {
  const gName = ad.replace(/_(bati|dogu|kuzey|guney|yan2?|ust|alt)$/i, '')
  const g = columnGroups.get(gName) ?? { name: gName, minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity }
  columnGroups.set(gName, g)
  g.minX = Math.min(g.minX, mn[0]); g.minY = Math.min(g.minY, mn[1]); g.minZ = Math.min(g.minZ, mn[2])
  g.maxX = Math.max(g.maxX, mx[0]); g.maxY = Math.max(g.maxY, mx[1]); g.maxZ = Math.max(g.maxZ, mx[2])
}

function setLookAt(x, y, z, tx, ty, tz, newFov = null) {
  if (newFov !== null && Number.isFinite(newFov)) fov = clamp(newFov, 30, 90)
  camera.setPosition(x, y, z)
  const dx = x - tx
  const dz = z - tz
  yaw = Math.atan2(dx, dz) * (180 / Math.PI)
  pitch = Math.atan2(ty - y, Math.hypot(dx, dz)) * (180 / Math.PI)
  applyAim()
}

function setPose(x, y, z, newYaw, newPitch, newFov = null) {
  if (newFov !== null && Number.isFinite(newFov)) fov = clamp(newFov, 30, 90)
  camera.setPosition(x, y, z)
  yaw = newYaw
  pitch = newPitch
  applyAim()
}

function bak(...args) {
  if (args.length === 1 && Array.isArray(args[0])) {
    const a = args[0]
    if (a.length >= 6) {
      setLookAt(a[0], a[1], a[2], a[3], a[4], a[5], a.length >= 7 ? a[6] : null)
      return
    }
    if (a.length >= 5) {
      setPose(a[0], a[1], a[2], a[3], a[4], null)
      return
    }
  } else if (args.length === 1 && args[0] && typeof args[0] === 'object') {
    const o = args[0]
    const p = o.p || camera.getPosition().toArray()
    if (o.hedef) {
      setLookAt(p[0], p[1], p[2], o.hedef[0], o.hedef[1], o.hedef[2], o.fov ?? null)
    } else {
      setPose(p[0], p[1], p[2], o.yaw ?? yaw, o.pitch ?? pitch, o.fov ?? null)
    }
    return
  } else if (args.length >= 5) {
    setPose(args[0], args[1], args[2], args[3], args[4], args[5] ?? null)
  }
}

function git(id) {
  const node = graph.bul(id)
  if (!node) return false
  const [x, , z] = node.p
  const fy = collision.floorTriCount > 0 ? collision.floorHeight(x, z, 0.0) : 0.0
  const eyeY = fy + EYE_HEIGHT
  const [sx, , sz, tx, , tz] = graph.baslangicBakis(node)
  setLookAt(sx, eyeY, sz, tx, eyeY, tz)
  return true
}

let resolveReady
const hazirPromise = new Promise(r => { resolveReady = r })
let katBitti
const katPromise = new Promise(r => { katBitti = () => r(kit) })

let totalParts = 0
let skippedLegacyParts = 0
const loadedPartNames = new Set()


async function hamYukle(plan, ilerle = () => {}) {
  let n = 0
  for (const reg of plan.regions) {
    const [metaRaw, glbAsset] = await Promise.all([
      fetchJsonOrNull(`${baseUrl}/ag/${reg}.json`),
      loadAsset(`${baseUrl}/ag/${reg}.glb`, 'container')
    ])
    const partsMeta = parsePartsMeta(metaRaw)
    const root = glbAsset.resource.instantiateRenderEntity()
    root.name = `Bolge_${reg}`
    agRoot.addChild(root)
    root.syncHierarchy()

    const regionNames = new Set()
    const skippedTextures = new Set()
    const renderComps = root.findComponents('render')
    for (const comp of renderComps) {
      comp.castShadows = false
      comp.receiveShadows = false
      const entName = comp.entity.name || ''

      let pInfo = partsMeta.get(entName)
      if (!pInfo) {
        for (const [k, v] of partsMeta) {
          if (entName === k || entName.startsWith(k + '_') || entName.startsWith(k + '.')) {
            pInfo = v
            break
          }
        }
      }
      if (!pInfo) pInfo = { ad: entName, tur: 'duvar', carpisma: undefined, bbox_web: null }

      const canonName = pInfo.ad || entName
      const skip = shouldSkipPartInRegion(reg, canonName, pInfo.tur, loadedPartNames, plan.replacedCategories) ||
                   (entName && loadedPartNames.has(entName))
      if (skip) {
        for (const mi of comp.meshInstances) {
          const m = mi.material
          if (m?.diffuseMap) skippedTextures.add(m.diffuseMap)
          if (m?.emissiveMap) skippedTextures.add(m.emissiveMap)
        }
        comp.enabled = false
        skippedLegacyParts++
        continue
      }
      if (entName) regionNames.add(entName)
      if (pInfo.ad) regionNames.add(pInfo.ad)

      for (const mi of comp.meshInstances) {
        totalParts++
        const geom = extractWorldMeshGeometry(mi)
        let bbox = pInfo.bbox_web || null
        if (geom) {
          collision.addTriangles(geom.positions, geom.indices, pInfo)
          if (!bbox) bbox = computePositionsBbox(geom.positions)

          if (pInfo.tur === 'kolon') {
            const b = computePositionsBbox(geom.positions)
            if (b) kolonEkle(pInfo.ad, b[0], b[1])
          }
        }

        mi.material = malzeme.createMaterial(mi.material, pInfo, mi, bbox)
      }
    }

    if (metaRaw && Array.isArray(metaRaw.karolar) && metaRaw.karolar.length) {
      karoAkis.registerRegionMeta(metaRaw, `${reg}.json`)
    }

    for (const stex of skippedTextures) {
      if (!malzeme.baseTextures.has(stex) && !malzeme.budgetTexCache.has(stex)) {
        try { stex.destroy() } catch {  }
      }
    }
    for (const n of regionNames) loadedPartNames.add(n)
    loadedRegionNames.push(reg)
    ilerle(++n, plan.regions.length)
  }
}

async function start() {
  setProgress(8, 'Çizge ve bölge sınırları okunuyor…')
  const veri = await veriHazir
  if (veri.dugum) graph = buildGraph(veri.dugum)
  const bolgeli = veri.bolgeler.length > 0

  const bolgeRaw = bolgeli ? yurumeAyari(veri.bolgeler) : veri.bolgeHam
  if (bolgeRaw) {
    bolgeConfig = bolgeRaw
    collision.setWalkableZone(bolgeRaw)
  }

  let akisUrl = null
  if (bolgeli) {
    setProgress(20, 'Bölge açılıyor…')
    const akis = kit.bolgeAkis = new BolgeAkis({
      kit, bolgeler: veri.bolgeler, isci: veri.isci, baseUrl, karoAkis, gorunum: gorunumAcik,
      hamYukle: b => hamYukle(planRegionLoads(b.glb))
    })
    kit.gorunum = akis.gorunum
    kit._kolon = (ad, mis) => { for (const mi of mis) kolonEkle(ad, mi.aabb.getMin().toArray(), mi.aabb.getMax().toArray()) }
    const boy = veri.ilk.paket?.bayt || 1
    akis.olunca(b => { loadedRegionNames.push(b.ad); kit.bolgeler = [...loadedRegionNames]; if (b.parca) totalParts += b.parca; kit.parcaSayisi = totalParts;  })
    await akis.ilk(veri.ilk, b => setProgress(20 + 45 * Math.min(1, (b.inen || 0) / boy) + Math.min(30, (b.parca || 0) / 45)))
    zaman.ilkBolge = Math.round(performance.now())
    await akis.kodlayiciIsit()
  } else {
    const plan = await discoverRegions(veri.dugum)
    if (!plan.regions.length) throw new Error(`Yüzey modeli bulunamadı (${baseUrl}/ag/*.glb)`)
    akisUrl = plan.akisUrl
    setProgress(16, 'Yüzey modeli yükleniyor…')
    await hamYukle(plan, (n, top) => setProgress(16 + (n / top) * 76, `Model hazır (${n}/${top})…`))
    
  }

  const camNums = q.has('cam') ? q.get('cam').split(',').map(Number) : null
  if (camNums && camNums.length >= 6 && camNums.every(Number.isFinite)) {
    bak(camNums)
  } else if (q.has('dugum') && git(q.get('dugum'))) {

  } else if (graph.dugumler.length > 0) {
    git(graph.dugumler[0].id)
  } else {
    const b = collision.bounds
    const cx = (b.minX + b.maxX) * 0.5 || 0
    const cz = (b.minZ + b.maxZ) * 0.5 || 0
    const fy = collision.floorTriCount > 0 ? collision.floorHeight(cx, cz, 0.0) : 0.0
    setLookAt(cx, fy + EYE_HEIGHT, cz, cx, fy + EYE_HEIGHT, cz - 2)
  }

  malzeme.bc7?.shrinkScratch()
  malzeme.sync(camera.getPosition())
  if (!bolgeli && gorunumAcik) kit.gorunum = Gorunum.kur({ app, camera, malzeme, phone })

  if (!karoAkis.manifestUrl && akisUrl) karoAkis.manifestUrl = akisUrl
  if (karoAkis.manifestUrl) karoAkis.init().catch(() => {})

  setProgress(100, 'Hazır')
  app.start()
  await new Promise(r => requestAnimationFrame(r))
  await new Promise(r => requestAnimationFrame(r))

  const resEntries = performance.getEntriesByType('resource')
  const navEntry = performance.getEntriesByType('navigation')[0]
  const openBytes = resEntries.reduce((s, e) => s + (e.encodedBodySize || e.transferSize || 0), navEntry?.encodedBodySize || 0)

  if (failed) return
  loadEl.hidden = true

  hudEl.hidden = !debugHud
  tipEl.hidden = true

  kit.acilisBayt = openBytes + (kit.bolgeAkis?.isciBayt || 0)
  kit.acilisMs = Math.round(performance.now())
  kit.zaman = zaman

  if (kit.bolgeAkis && testMode && !q.has('erken')) { kit.arkaPlan = true; await kit.bolgeAkis.kat }
  kit.hazirMi = true
  kit.parcaSayisi = totalParts
  if (!bolgeli) katBitti()
  else kit.bolgeAkis.kat.then(katBitti)
  kit.atlananEskiParca = skippedLegacyParts
  kit.bolgeler = [...loadedRegionNames]

  resolveReady(kit)

  {
    import('./oyun/menu.js')
      .then(m => m.kur?.(kit))
      .then(o => { kit.oyun = o })
      .catch(() => showError('Oyun dosyaları yüklenemedi. Bağlantınızı kontrol edip tekrar deneyin.'))
  }
}

const keys = new Set()
const sticks = new Map()
let mouseDrag = null
let leftTouchId = null
let walkEnabled = true

function resetInputs() {
  keys.clear()
  sticks.clear()
  mouseDrag = null
  leftTouchId = null
  stickRing.style.display = 'none'
}

window.addEventListener('keydown', e => { if (kit.yuru) keys.add(e.code) })
window.addEventListener('keyup', e => { keys.delete(e.code) })
window.addEventListener('blur', resetInputs)
document.addEventListener('visibilitychange', () => { if (document.hidden) resetInputs() })

function lookDelta(dx, dy) {
  if (!kit.yuru) return
  const sens = 0.14 * (fov / 65)
  yaw -= dx * sens
  pitch = clamp(pitch - dy * sens, -85, 85)
  applyAim()
}

canvas.addEventListener('pointerdown', e => {
  if (!kit.yuru) return
  if (e.pointerType === 'mouse') {
    if (e.button !== 0) return
    try { canvas.setPointerCapture?.(e.pointerId) } catch {}
    mouseDrag = { x: e.clientX, y: e.clientY, moved: false }
    return
  }
  try { canvas.setPointerCapture?.(e.pointerId) } catch {}
  const isLeft = e.clientX < window.innerWidth * 0.5
  sticks.set(e.pointerId, { x: e.clientX, y: e.clientY, left: isLeft, u: 0, v: 0 })
  if (isLeft && leftTouchId === null) {
    leftTouchId = e.pointerId
    stickRing.style.display = 'block'
    stickRing.style.left = e.clientX + 'px'
    stickRing.style.top = e.clientY + 'px'
    stickKnob.style.transform = 'translate(0px, 0px)'
  }
})

canvas.addEventListener('pointermove', e => {
  if (!kit.yuru) return
  if (document.pointerLockElement === canvas) {
    lookDelta(e.movementX, e.movementY)
    return
  }
  if (e.pointerType === 'mouse' && mouseDrag && (e.buttons & 1)) {
    const dx = e.clientX - mouseDrag.x
    const dy = e.clientY - mouseDrag.y
    if (Math.hypot(dx, dy) > 2) mouseDrag.moved = true
    lookDelta(dx, dy)
    mouseDrag.x = e.clientX
    mouseDrag.y = e.clientY
    return
  }
  const s = sticks.get(e.pointerId)
  if (!s) return
  const dx = e.clientX - s.x
  const dy = e.clientY - s.y
  if (s.left) {
    const maxR = 46
    const len = Math.hypot(dx, dy)
    const k = len > maxR ? maxR / len : 1
    s.u = (dx * k) / maxR
    s.v = -(dy * k) / maxR
    if (e.pointerId === leftTouchId) {
      stickKnob.style.transform = `translate(${dx * k}px, ${dy * k}px)`
    }
  } else {
    lookDelta(dx * 1.15, dy * 1.15)
    s.x = e.clientX
    s.y = e.clientY
  }
})

canvas.addEventListener('pointerup', e => {
  if (e.pointerType === 'mouse' && mouseDrag) {
    const wasClick = !mouseDrag.moved
    mouseDrag = null
    if (wasClick && kit.yuru && kit.fareKilidiIzin !== false && !document.pointerLockElement && !testMode) {
      if (performance.now() - (kit._sonOyunTik || 0) > 120) {
        canvas.requestPointerLock?.()?.catch?.(() => {})
      }
    }
  }
  clearTouch(e.pointerId)
})
canvas.addEventListener('pointercancel', e => clearTouch(e.pointerId))
canvas.addEventListener('lostpointercapture', e => clearTouch(e.pointerId))

function clearTouch(id) {
  sticks.delete(id)
  if (id === leftTouchId) {
    leftTouchId = null
    stickRing.style.display = 'none'
  }
}

canvas.addEventListener('wheel', e => {
  if (!kit.yuru) return
  e.preventDefault()
  const step = clamp(e.deltaY * 0.04, -10, 10) || Math.sign(e.deltaY) * 3.5
  fov = clamp(fov + step, 30, 90)
  applyAim()
}, { passive: false })

let fpsFrames = 0
let fpsTime = 0
let currentFps = 0
let dprWinFrames = 0
let dprWinTime = 0
let lowFpsStreak = 0
let highFpsStreak = 0
let dprInis = null
let dprKilit = 0
let bolgeBekle = false
const moveScratch = { x: 0, y: EYE_HEIGHT, z: 0 }

function updateAdaptiveDpr(dt) {
  if (fixedDprMode || forcedDpr !== null || dprLadder.length <= 1) return
  dprWinFrames++
  dprWinTime += dt
  if (dprWinTime < 1.0) return
  const winFps = dprWinFrames / dprWinTime
  dprWinFrames = 0
  dprWinTime = 0

  if (document.hidden || (winFps < 15 && !document.hasFocus())) { lowFpsStreak = 0; highFpsStreak = 0; return }

  if (phone && dprInis) {
    if (winFps >= 52) dprInis = null
    else if (dprIndex === 0 && ++dprInis.n > 1) {
      if (winFps < dprInis.fps * 1.1) {
        dprIndex = dprInis.i
        currentDpr = dprLadder[dprIndex]
        device.maxPixelRatio = currentDpr
        app.resizeCanvas()
        dprKilit = performance.now() + 60000
      }
      dprInis = null
      lowFpsStreak = 0
      return
    }
  }
  if (phone && performance.now() < dprKilit) return

  if (winFps < 52 && dprIndex > 0) {
    lowFpsStreak++
    highFpsStreak = 0
    if (lowFpsStreak >= 2) {
      if (phone) dprInis ??= { i: dprIndex, fps: winFps, n: 0 }
      dprIndex--
      currentDpr = dprLadder[dprIndex]
      device.maxPixelRatio = currentDpr
      app.resizeCanvas()
      lowFpsStreak = 0
    }
  } else if (winFps >= 58 && dprIndex < dprLadder.length - 1) {
    highFpsStreak++
    lowFpsStreak = 0
    if (highFpsStreak >= 4) {
      dprIndex++
      currentDpr = dprLadder[dprIndex]
      device.maxPixelRatio = currentDpr
      app.resizeCanvas()
      highFpsStreak = 0
    }
  } else {
    lowFpsStreak = 0
    highFpsStreak = 0
  }
}

app.on('update', dt => {
  const safeDt = Math.min(dt, 0.1)

  if (kit.hazirMi && kit.yuru) {
    let u = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0)
    let v = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0)
    for (const s of sticks.values()) {
      if (s.left) { u += s.u; v += s.v }
    }
    const mag = Math.hypot(u, v)
    if (mag > 0.01) {
      const fast = keys.has('ShiftLeft') || keys.has('ShiftRight')
      const speed = fast ? 3.2 : 1.6
      const step = (speed * safeDt) / Math.max(1, mag)
      const rad = yaw * (Math.PI / 180)
      const dx = step * (Math.cos(rad) * u - Math.sin(rad) * v)
      const dz = step * (-Math.sin(rad) * u - Math.cos(rad) * v)

      const cur = camera.getPosition()
      moveScratch.x = cur.x
      moveScratch.y = cur.y
      moveScratch.z = cur.z
      collision.move(moveScratch, dx, dz)
      camera.setPosition(moveScratch.x, moveScratch.y, moveScratch.z)
    }
  }

  

  if (kit.bolgeAkis && (kit.hazirMi || kit.arkaPlan)) {
    kit.bolgeAkis.update()
    const b = kit.hazirMi && kit.bolgeAkis.bekleniyor()
    if (!!b !== bolgeBekle) { bolgeBekle = !!b; tipEl.hidden = !b; if (b) tipEl.textContent = 'Bu bölüm yükleniyor…' }
  }
  const camPos = camera.getPosition()
  malzeme.sync(camPos)
  kit.gorunum?.guncelle()

  if (karoAkis.enabled) {
    const fwd = camera.forward
    karoAkis.update([camPos.x, camPos.y, camPos.z], [fwd.x, fwd.y, fwd.z], safeDt, {
      fovDeg: fov,
      viewportH: canvas.height || window.innerHeight || 900
    })
  }

  fpsFrames++
  fpsTime += dt
  if (fpsTime >= 0.25) {
    currentFps = fpsFrames / fpsTime
    if (debugHud) fpsEl.textContent = `${Math.round(currentFps)} kare/sn`
    fpsFrames = 0
    fpsTime = 0
  }
  updateAdaptiveDpr(dt)
})

const kit = {
  get konum() {
    const p = camera.getPosition()
    return [p.x, p.y, p.z]
  },
  set konum(p) {
    if (Array.isArray(p) && p.length >= 3) {
      camera.setPosition(p[0], p[1], p[2])
    }
  },
  bak,
  git,
  hazir: hazirPromise,
  
  katHazir: katPromise,
  
  bolgeOlunca: f => kit.bolgeAkis?.olunca(f),
  hazirMi: false,
  get cizge() { return graph },

  showError,
  get yuru() { return walkEnabled },
  set yuru(v) {
    const next = !!v
    if (walkEnabled && !next) resetInputs()
    walkEnabled = next
  },
  fareKilidiIzin: true,
  _sonOyunTik: 0,
  get walk() { return this.yuru },
  set walk(v) { this.yuru = !!v },
  app,
  camera,
  canvas,
  q,
  phone,
  tutumlu,
  sahne: sceneRoot,
  ag: agRoot,
  testModu: testMode,
  entity,
  load: loadAsset,
  carpisma: collision,
  serbest: (x, z) => collision.free(x, z),
  free: (x, z) => collision.free(x, z),
  yukseklik: (x, z) => collision.floorHeight(x, z, 0.0),
  height: (x, z) => collision.floorHeight(x, z, 0.0),
  hareket: (dx, dz) => {
    const p = camera.getPosition()
    const out = { x: p.x, y: p.y, z: p.z }
    collision.move(out, dx, dz)
    camera.setPosition(out.x, out.y, out.z)
    return [out.x, out.y, out.z]
  },
  pose: () => {
    const p = camera.getPosition()
    return [p.x, p.y, p.z, yaw, pitch, fov]
  },
  view: arr => bak(arr),

  get fps() { return currentFps },
  get dpr() { return currentDpr },
  set dpr(v) {
    currentDpr = clamp(Number(v) || 1, 0.5, 2.0)
    device.maxPixelRatio = currentDpr
    app.resizeCanvas()
  },
  get akis() { return karoAkis.stats() },
  get bolge() {
    return {
      etkin: collision.walkableZone?.etkin_bolgeler ?? [],
      sinirWeb: collision.walkableBounds(),
      gorunmezDuvarUcgen: collision.invisibleWallCount,
      icindeMi: (x, z) => collision.inWalkableZone(x, z),
      ayar: bolgeConfig
    }
  },
  get bc7() {
    const enc = malzeme.bc7
    if (!enc) return { etkin: false, destekli: false }
    const st = enc.stats
    return {
      etkin: enc.supported,
      destekli: enc.supported,
      pbo: enc.usePbo,
      kodlanan: st.encodedCount,
      toplamMs: +st.totalMs.toFixed(1),
      ortMs: st.encodedCount ? +(st.totalMs / st.encodedCount).toFixed(2) : 0,
      maxMs: +st.maxMs.toFixed(2),
      kaynakVramMB: +(st.totalSrcBytesEst / (1024 * 1024)).toFixed(1),
      bc7VramMB: +(st.totalBc7Bytes / (1024 * 1024)).toFixed(1),
      encoder: enc
    }
  },
  malzeme,
  yuzeyHaritaModu(acik) { return malzeme.setSurfaceIdMode(acik) },
  zeminYansima(val) { malzeme.setFloorGloss(val) },
  settle: async (opts = {}) => {
    if (kit.bolgeAkis) await kit.bolgeAkis.bekle(opts.bolgeMs ?? 15000)
    const st = await karoAkis.settle(
      () => camera.getPosition().toArray(),
      () => camera.forward.toArray(),
      { ...opts, fovDeg: fov, viewportH: canvas.height || window.innerHeight || 900 }
    )
    malzeme.bc7?.shrinkScratch()
  malzeme.sync(camera.getPosition())
    await new Promise(r => requestAnimationFrame(r))
    await new Promise(r => requestAnimationFrame(r))
    return st
  }
}

start().catch(showError)
