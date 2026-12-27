

import { closestPointOnTriangle, extractWorldMeshGeometry } from '../carpisma.js'
import { clamp, wrapAngle, checkRingCross } from './ucus_rota.js'

const CELL = 0.6

function cellKey(cx, cz) {
  return `${cx},${cz}`
}

function rayTriangleT(ox, oy, oz, dx, dy, dz, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const e1x = bx - ax, e1y = by - ay, e1z = bz - az
  const e2x = cx - ax, e2y = cy - ay, e2z = cz - az
  const hx = dy * e2z - dz * e2y
  const hy = dz * e2x - dx * e2z
  const hz = dx * e2y - dy * e2x
  const det = e1x * hx + e1y * hy + e1z * hz
  if (Math.abs(det) < 1e-8) return -1
  const inv = 1.0 / det
  const sx = ox - ax, sy = oy - ay, sz = oz - az
  const u = (sx * hx + sy * hy + sz * hz) * inv
  if (u < -1e-4 || u > 1.0001) return -1
  const qx = sy * e1z - sz * e1y
  const qy = sz * e1x - sx * e1z
  const qz = sx * e1y - sy * e1x
  const v = (dx * qx + dy * qy + dz * qz) * inv
  if (v < -1e-4 || u + v > 1.0001) return -1
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv
  return t >= 0 ? t : -1
}


export class UcusCarpisma {
  constructor(telefon = false) {
    this.sayfalar = telefon ? [] : null

    this.tris = []
    this.triFlags = []
    this.grid = new Map()
    this.triCount = 0
    this.solidCount = 0
    this.boundaryCount = 0
    this.galeriRects = []

    this._cand = []
    this._damga = new Uint32Array(0)
    this._sorgu = 0
    this._adet = 0
    this._cp = [0, 0, 0]
  }

  _insertGrid(id, minX, maxX, minZ, maxZ) {
    const x0 = Math.floor(minX / CELL)
    const x1 = Math.floor(maxX / CELL)
    const z0 = Math.floor(minZ / CELL)
    const z1 = Math.floor(maxZ / CELL)
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = cellKey(cx, cz)
        let b = this.grid.get(k)
        if (!b) { b = []; this.grid.set(k, b) }
        b.push(id)
      }
    }
  }

  _queryGrid(minX, maxX, minZ, maxZ) {
    const L = this._cand
    let n = 0
    if (this._damga.length < this.triCount) { this._damga = new Uint32Array(this.triCount + 4096); this._sorgu = 0 }
    const D = this._damga, s = this._sorgu = this._sorgu + 1 >>> 0
    if (s === 0) { D.fill(0); this._sorgu = 1; return this._queryGrid(minX, maxX, minZ, maxZ) }
    const x0 = Math.floor(minX / CELL)
    const x1 = Math.floor(maxX / CELL)
    const z0 = Math.floor(minZ / CELL)
    const z1 = Math.floor(maxZ / CELL)
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const b = this.grid.get(cellKey(cx, cz))
        if (!b) continue
        for (let i = 0; i < b.length; i++) if (D[b[i]] !== s) { D[b[i]] = s; L[n++] = b[i] }
      }
    }
    this._adet = n
    return L
  }

  addTri(ax, ay, az, bx, by, bz, cx, cy, cz, flags = 1) {
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az
    let nx = e1y * e2z - e1z * e2y
    let ny = e1z * e2x - e1x * e2z
    let nz = e1x * e2y - e1y * e2x
    const len = Math.hypot(nx, ny, nz)
    if (len < 1e-6) return
    nx /= len; ny /= len; nz /= len
    const id = this.triCount++
    if (this.sayfalar) {

      const t = this.sayfalar[id >>> 13] ??= new Float32Array(8192 * 12)
      let j = (id & 8191) * 12
      t[j++] = ax; t[j++] = ay; t[j++] = az
      t[j++] = bx; t[j++] = by; t[j++] = bz
      t[j++] = cx; t[j++] = cy; t[j++] = cz
      t[j++] = nx; t[j++] = ny; t[j] = nz
    } else this.tris.push(ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz)
    this.triFlags.push(flags)
    if (flags & 1) this.solidCount++
    this._insertGrid(
      id,
      Math.min(ax, bx, cx), Math.max(ax, bx, cx),
      Math.min(az, bz, cz), Math.max(az, bz, cz)
    )
  }

  addBox(x0, y0, z0, x1, y1, z1, flags = 3) {
    const quad = (a, b, c, d) => {
      this.addTri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], flags)
      this.addTri(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], flags)
    }

    quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1])
    quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0])
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1])
    quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0])
    quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0])
    quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1])
  }

  addMesh(positions, indices = null, opts = {}) {
    const name = String(opts.name || '').toLowerCase()
    const isSolid = opts.solid !== false
    const isSurface = opts.surface !== false
    const isReal = opts.real !== false
    const flags = (isSolid ? 1 : 0) | (isSurface ? 2 : 0) | (isReal ? 4 : 0)
    if (!flags) return

    const count = indices ? indices.length : Math.floor(positions.length / 3)
    const numTris = Math.floor(count / 3)

    if (name === 'esya_masa_0') {
      this.addBox(14.285, -0.11, -6.715, 15.829, 0.652, -3.485, 7)

      this.addBox(14.96, 0.652, -6.70, 15.16, 1.00, -3.50, 5)
      return
    }

    if (opts.boxIfDense && numTris > 120) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity
      for (let i = 0; i < positions.length; i += 3) {
        const x = positions[i], y = positions[i + 1], z = positions[i + 2]
        if (x < minX) minX = x; if (x > maxX) maxX = x
        if (y < minY) minY = y; if (y > maxY) maxY = y
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z
      }
      if (maxX > minX && maxY > minY && maxZ > minZ && maxY > -0.2 && minY < 3.6) {
        this.addBox(minX, minY, minZ, maxX, maxY, maxZ, flags)
      }
      return
    }

    for (let i = 0; i + 2 < count; i += 3) {
      const i0 = (indices ? indices[i] : i) * 3
      const i1 = (indices ? indices[i + 1] : i + 1) * 3
      const i2 = (indices ? indices[i + 2] : i + 2) * 3
      const ay = positions[i0 + 1], by = positions[i1 + 1], cy = positions[i2 + 1]
      const minY = Math.min(ay, by, cy), maxY = Math.max(ay, by, cy)

      if (maxY < -0.5 || minY > 4.6) continue
      this.addTri(
        positions[i0], ay, positions[i0 + 2],
        positions[i1], by, positions[i1 + 2],
        positions[i2], cy, positions[i2 + 2],
        flags
      )
    }
  }

  
  addOpenRegionBoundaries(bolgeAyar, galeriUstu = []) {
    if (!bolgeAyar || !bolgeAyar.bolgeler) return
    const active = Array.isArray(bolgeAyar.etkin_bolgeler) && bolgeAyar.etkin_bolgeler.length
      ? bolgeAyar.etkin_bolgeler
      : Object.keys(bolgeAyar.bolgeler)
    const activeSet = new Set(active)
    const rects = []
    for (const ad of active) {
      const reg = bolgeAyar.bolgeler[ad]
      if (!reg) continue
      for (const r of (reg.alanlar_kat || [])) {
        if (r?.x && r?.y) rects.push({ x: r.x, y: r.y })
      }
    }
    this.galeriRects = []
    for (const g of galeriUstu) {
      if (activeSet.has(g.bolge)) {
        rects.push({ x: g.x, y: g.y })
        this.galeriRects.push(g)
      }
    }
    if (!rects.length) return

    const inAny = (kx, ky, pad = 0.04) => {
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i]
        if (kx >= r.x[0] - pad && kx <= r.x[1] + pad && ky >= r.y[0] - pad && ky <= r.y[1] + pad) return true
      }
      return false
    }

    const emitEdge = (x0, y0, x1, y1, ox, oy) => {
      const len = Math.hypot(x1 - x0, y1 - y0)
      if (len < 0.08) return
      const n = Math.max(1, Math.ceil(len / 0.25))
      let run = -1
      const flush = endIdx => {
        if (run < 0) return
        const t0 = run / n, t1 = endIdx / n
        const ax = x0 + (x1 - x0) * t0, ay = y0 + (y1 - y0) * t0
        const bx = x0 + (x1 - x0) * t1, by = y0 + (y1 - y0) * t1
        if (Math.hypot(bx - ax, by - ay) >= 0.08) {

          this.addTri(ax, -0.2, -ay, bx, -0.2, -by, bx, 3.6, -by, 1)
          this.addTri(ax, -0.2, -ay, bx, 3.6, -by, ax, 3.6, -ay, 1)
          this.boundaryCount += 2
        }
        run = -1
      }
      for (let i = 0; i < n; i++) {
        const tm = (i + 0.5) / n
        const mx = x0 + (x1 - x0) * tm + ox * 0.10
        const my = y0 + (y1 - y0) * tm + oy * 0.10
        if (!inAny(mx, my, 0.02)) {
          if (run < 0) run = i
        } else {
          flush(i)
        }
      }
      flush(n)
    }

    for (const r of rects) {
      const [rx0, rx1] = r.x
      const [ry0, ry1] = r.y
      emitEdge(rx0, ry0, rx1, ry0, 0, -1)
      emitEdge(rx0, ry1, rx1, ry1, 0, 1)
      emitEdge(rx0, ry0, rx0, ry1, -1, 0)
      emitEdge(rx1, ry0, rx1, ry1, 1, 0)
    }
  }

  
  buildFromScene(appRoot, bolgeAyar, galeriUstu = []) {
    const agRoot = appRoot?.findByName?.('Ağ') || appRoot
    if (!agRoot) return
    const comps = agRoot.findComponents('render')
    for (const comp of comps) {
      if (!comp.enabled || !comp.entity.enabled) continue
      const name = (comp.entity.name || '').toLowerCase()

      if (
        name.includes('dis_fon') ||
        name.includes('gokyuzu') ||
        name.includes('sup_') ||
        name.includes('supurgelik') ||
        name.includes('golge_') ||
        name.includes('guvenlik_agi') ||
        name.includes('_k1_') ||
        name.includes('_k2_') ||
        name.includes('_alt_') ||
        name.includes('kanca') ||
        name.includes('aplik')
      ) {
        continue
      }
      const isDecor = name.includes('esya_') || name.includes('sira_') || name.includes('sandalye') || name.includes('tabure')
      const isFloor = name.includes('zemin') || name.includes('taban')
      const isCeil = name.includes('tavan') || name.includes('tv_') || name.includes('boru') || name.includes('lamba')
      const isWire = name.includes('atriyum_teller') || name.includes('halka_lamba')

      for (const mi of comp.meshInstances) {
        const geom = extractWorldMeshGeometry(mi)
        if (!geom) continue
        this.addMesh(geom.positions, geom.indices, {
          name,
          solid: true,
          surface: isFloor || isDecor || (!isCeil && !isWire),
          boxIfDense: isDecor
        })
      }
    }

    this.addOpenRegionBoundaries(bolgeAyar, galeriUstu)
  }

  inGalleryVoid(x, z) {
    const kx = x, ky = -z
    for (let i = 0; i < this.galeriRects.length; i++) {
      const g = this.galeriRects[i]
      if (kx >= g.x[0] && kx <= g.x[1] && ky >= g.y[0] && ky <= g.y[1]) return true
    }
    return false
  }

  
  resolveSphere(pos, vel, radius = 0.18, bounce = 0.42) {
    const cand = this._queryGrid(pos[0] - radius - 0.15, pos[0] + radius + 0.15, pos[2] - radius - 0.15, pos[2] + radius + 0.15)
    if (!this._adet) return null

    let hit = false
    let hitNx = 0, hitNy = 0, hitNz = 0
    let maxPen = 0
    const cp = this._cp

    for (let iter = 0; iter < 3; iter++) {
      let pushed = false
      for (let c = 0, adet = this._adet; c < adet; c++) {
        const tid = cand[c]
        if (!(this.triFlags[tid] & 1)) continue
        const tri = this.sayfalar ? this.sayfalar[tid >>> 13] : this.tris, o = (this.sayfalar ? tid & 8191 : tid) * 12
        const ax = tri[o], ay = tri[o + 1], az = tri[o + 2]
        const bx = tri[o + 3], by = tri[o + 4], bz = tri[o + 5]
        const cx = tri[o + 6], cy = tri[o + 7], cz = tri[o + 8]
        const minY = Math.min(ay, by, cy), maxY = Math.max(ay, by, cy)
        if (pos[1] + radius < minY || pos[1] - radius > maxY) continue

        closestPointOnTriangle(pos[0], pos[1], pos[2], ax, ay, az, bx, by, bz, cx, cy, cz, cp)
        const vx = pos[0] - cp[0], vy = pos[1] - cp[1], vz = pos[2] - cp[2]
        const d = Math.hypot(vx, vy, vz)
        if (d < radius) {
          let nx, ny, nz
          if (d > 1e-6) {
            nx = vx / d; ny = vy / d; nz = vz / d
          } else {
            nx = tri[o + 9]; ny = tri[o + 10]; nz = tri[o + 11]
          }
          const pen = (radius - d) + 1e-4
          pos[0] += nx * pen
          pos[1] += ny * pen
          pos[2] += nz * pen
          if (pen > maxPen) {
            maxPen = pen
            hitNx = nx; hitNy = ny; hitNz = nz
          }
          hit = true
          pushed = true
        }
      }
      if (!pushed) break
    }

    if (hit) {
      const vn = vel[0] * hitNx + vel[1] * hitNy + vel[2] * hitNz
      let impactSpeed = 0
      if (vn < 0) {
        impactSpeed = -vn

        const j = -(1 + bounce) * vn
        vel[0] = (vel[0] + j * hitNx) * 0.72
        vel[1] = (vel[1] + j * hitNy) * 0.72
        vel[2] = (vel[2] + j * hitNz) * 0.72
      }
      return { normal: [hitNx, hitNy, hitNz], impactSpeed, penetration: maxPen }
    }
    return null
  }

  
  raycast(ox, oy, oz, dx, dy, dz, maxDist, flagMask = 1, minT = 0.02) {
    const ex = ox + dx * maxDist
    const ey = oy + dy * maxDist
    const ez = oz + dz * maxDist
    const minX = Math.min(ox, ex) - 0.1
    const maxX = Math.max(ox, ex) + 0.1
    const minY = Math.min(oy, ey) - 0.1
    const maxY = Math.max(oy, ey) + 0.1
    const minZ = Math.min(oz, ez) - 0.1
    const maxZ = Math.max(oz, ez) + 0.1

    const cand = this._queryGrid(minX, maxX, minZ, maxZ)
    let bestT = maxDist + 1
    let bestTri = -1
    for (let c = 0, adet = this._adet; c < adet; c++) {
      const tid = cand[c]
      if (!(this.triFlags[tid] & flagMask)) continue
      const tri = this.sayfalar ? this.sayfalar[tid >>> 13] : this.tris, o = (this.sayfalar ? tid & 8191 : tid) * 12
      const ay = tri[o + 1], by = tri[o + 4], cy = tri[o + 7]
      if (Math.max(ay, by, cy) < minY || Math.min(ay, by, cy) > maxY) continue
      const t = rayTriangleT(
        ox, oy, oz, dx, dy, dz,
        tri[o], ay, tri[o + 2],
        tri[o + 3], by, tri[o + 5],
        tri[o + 6], cy, tri[o + 8]
      )
      if (t >= minT && t < bestT) {
        bestT = t
        bestTri = tid
      }
    }
    if (bestTri < 0 || bestT > maxDist) return null
    const tri = this.sayfalar ? this.sayfalar[bestTri >>> 13] : this.tris, o = (this.sayfalar ? bestTri & 8191 : bestTri) * 12
    return {
      t: bestT,
      point: [ox + dx * bestT, oy + dy * bestT, oz + dz * bestT],
      normal: [tri[o + 9], tri[o + 10], tri[o + 11]]
    }
  }

  
  surfaceBelow(x, y, z, maxDrop = 3.6) {
    const oy = y - 0.02
    const minY = oy - maxDrop
    const cand = this._queryGrid(x - 0.10, x + 0.10, z - 0.10, z + 0.10)
    let bestT = maxDrop + 1
    for (let c = 0, adet = this._adet; c < adet; c++) {
      const tid = cand[c]
      if (!(this.triFlags[tid] & 2)) continue
      const tri = this.sayfalar ? this.sayfalar[tid >>> 13] : this.tris, o = (this.sayfalar ? tid & 8191 : tid) * 12
      if (Math.abs(tri[o + 10]) < 0.55) continue
      const ay = tri[o + 1], by = tri[o + 4], cy = tri[o + 7]
      if (Math.max(ay, by, cy) < minY || Math.min(ay, by, cy) > oy) continue
      const t = rayTriangleT(
        x, oy, z, 0, -1, 0,
        tri[o], ay, tri[o + 2],
        tri[o + 3], by, tri[o + 5],
        tri[o + 6], cy, tri[o + 8]
      )
      if (t >= 0.01 && t < bestT) {
        bestT = t
      }
    }
    if (bestT > maxDrop) return null
    return oy - bestT
  }

  
  nearestWalls(x, y, z, maxDist = 1.05) {
    const rawHits = []
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      const dx = Math.cos(a), dz = Math.sin(a)
      const hit = this.raycast(x, y, z, dx, 0, dz, maxDist * 1.15, 4, 0.04)
      if (!hit) continue
      if (Math.abs(hit.normal[1]) > 0.40) continue
      let nx = hit.normal[0], ny = hit.normal[1], nz = hit.normal[2]
      if (nx * (x - hit.point[0]) + ny * (y - hit.point[1]) + nz * (z - hit.point[2]) < 0) {
        nx = -nx; ny = -ny; nz = -nz
      }
      const hLen = Math.hypot(nx, ny, nz) || 1
      nx /= hLen; ny /= hLen; nz /= hLen

      const perp = this.raycast(x, y, z, -nx, -ny, -nz, maxDist, 4, 0.04)
      if (!perp || Math.abs(perp.normal[1]) > 0.42) continue
      rawHits.push({
        t: perp.t,
        point: perp.point,
        normal: [nx, ny, nz]
      })
    }
    if (!rawHits.length) return []
    rawHits.sort((a, b) => a.t - b.t)

    const picked = [rawHits[0]]
    for (let i = 1; i < rawHits.length && picked.length < 2; i++) {
      const c = rawHits[i]
      const p0 = picked[0]
      const ndot = c.normal[0] * p0.normal[0] + c.normal[1] * p0.normal[1] + c.normal[2] * p0.normal[2]
      const pdist = Math.hypot(c.point[0] - p0.point[0], c.point[2] - p0.point[2])
      if (ndot < 0.55 && pdist > 0.25) picked.push(c)
    }

    for (const h of picked) {
      const nx = h.normal[0], ny = h.normal[1], nz = h.normal[2]
      let tx = -nz, tz = nx
      const tl = Math.hypot(tx, tz) || 1
      tx /= tl; tz /= tl
      const halfU = 0.24 + h.t * 0.22
      const halfV = 0.18 + h.t * 0.18

      const hasWall = (ou, ov) => {
        const px = h.point[0] + tx * ou + nx * 0.10
        const py = h.point[1] + ov + ny * 0.10
        const pz = h.point[2] + tz * ou + nz * 0.10
        const chk = this.raycast(px, py, pz, -nx, -ny, -nz, 0.22, 4, 0.01)
        return !!(chk && Math.abs(chk.normal[1]) < 0.45)
      }

      const minU = hasWall(-halfU * 0.85, 0) ? -1.0 : (hasWall(-halfU * 0.42, 0) ? -0.58 : -0.18)
      const maxU = hasWall(halfU * 0.85, 0) ? 1.0 : (hasWall(halfU * 0.42, 0) ? 0.58 : 0.18)
      const minV = hasWall(0, -halfV * 0.85) ? -1.0 : (hasWall(0, -halfV * 0.42) ? -0.58 : -0.18)
      const maxV = hasWall(0, halfV * 0.85) ? 1.0 : (hasWall(0, halfV * 0.42) ? 0.58 : 0.18)
      h.clip = [minU, maxU, minV, maxV]
    }
    return picked
  }

  
  pushSphereOut(pos, radius = 0.22) {
    const dummyVel = [0, 0, 0]
    return this.resolveSphere(pos, dummyVel, radius, 0)
  }
}


export class UcusFizik {
  constructor(cfg, course, carpisma = null) {
    this.cfg = cfg
    this.phys = cfg.fizik
    this.course = course
    this.carpisma = carpisma
    this.dt = this.phys.dt || (1 / 120)
    this.radius = cfg.ucak?.yaricap || 0.18
    this.reset()
  }

  applyConfig(cfg) {
    this.cfg = cfg
    this.phys = cfg.fizik
    this.dt = this.phys.dt || (1 / 120)
    this.radius = cfg.ucak?.yaricap || 0.18
  }

  reset() {
    const masa = this.cfg.ucak.kalkisMasasi
    const p0 = masa.baslangicWeb
    this.x = p0[0]
    this.y = p0[1]
    this.z = p0[2]
    this.vx = 0
    this.vy = 0
    this.vz = 0
    this.yaw = masa.baslangicYaw
    this.yawRate = 0
    this.bank = 0
    this.pitch = 0
    this.aileron = 0
    this.elevator = 0
    this.rudder = 0
    this.throttle = 0
    this.speed = 0
    this.propAngle = 0
    this.bobPhase = 0
    this.onTable = true
    this.launched = false
    this.launchAnim = 0

    this.ringIdx = 0
    this.passedCount = 0
    for (const h of this.course.halkalar) h.gecildi = false

    this.elapsed = 0
    this.ticks = 0
    this.hits = 0
    this.bounceCooldown = 0
    this.lastHit = null
    this.lastRingTime = -10
    this.done = false
  }

  
  step(input = {}) {
    if (this.done) return { ringPassed: null, hit: null }
    const dt = this.dt
    const P = this.phys
    this.ticks++

    const gaz = clamp(Number(input.gaz) || 0, 0, 1)
    const fren = clamp(Number(input.fren) || 0, 0, 1)
    const donus = clamp(Number(input.donus) || 0, -1, 1)
    const dikey = clamp(Number(input.dikey) || 0, -1, 1)
    const anyInput = gaz > 0.02 || fren > 0.02 || Math.abs(donus) > 0.02 || Math.abs(dikey) > 0.02

    if (this.onTable) {
      this.propAngle = (this.propAngle + dt * 520) % 360
      this.bobPhase += dt * 2.0
      if (gaz > 0.04 || dikey > 0.08) {
        this.onTable = false
        this.launched = true
        this.launchAnim = 0.55
        this.vy = Math.max(this.vy, 0.95)
      } else {

        this.speed = 0
        this.throttle = 0
        return { ringPassed: null, hit: null }
      }
    }

    this.elapsed += dt
    this.bobPhase += dt * 2.5
    if (this.bounceCooldown > 0) this.bounceCooldown = Math.max(0, this.bounceCooldown - dt)
    if (this.launchAnim > 0) this.launchAnim = Math.max(0, this.launchAnim - dt)





    const targetYawRate = -donus * P.donusHiz
    const yawResp = Math.abs(donus) > 0.02 ? P.donusIvme : P.donusSonum
    this.yawRate += (targetYawRate - this.yawRate) * Math.min(1, dt * yawResp)
    this.yaw = wrapAngle(this.yaw + this.yawRate * dt)

    const fx = Math.sin(this.yaw)
    const fz = Math.cos(this.yaw)

    this.throttle += (gaz - this.throttle) * Math.min(1, dt * 10)
    const curFwd = this.vx * fx + this.vz * fz
    const curLatX = this.vx - curFwd * fx
    const curLatZ = this.vz - curFwd * fz

    let newFwd = curFwd
    if (gaz > 0.01) {
      newFwd += gaz * P.gazIvme * dt
      if (newFwd > P.maxHiz) newFwd = P.maxHiz
    }
    if (fren > 0.01) {
      if (newFwd > 0.05) {
        newFwd = Math.max(0, newFwd - fren * P.frenIvme * dt)
      } else {
        newFwd = Math.max(-P.geriMaxHiz, newFwd - fren * (P.frenIvme * 0.45) * dt)
      }
    }

    const drag = (gaz > 0.01 || fren > 0.01) ? P.yataySonum * 0.22 : P.yataySonum
    newFwd *= Math.exp(-drag * dt)
    if (!anyInput && Math.abs(newFwd) < 0.008) newFwd = 0

    const latDecay = Math.exp(-6.5 * dt)
    this.vx = fx * newFwd + curLatX * latDecay
    this.vz = fz * newFwd + curLatZ * latDecay

    const climbAssist = this.launchAnim > 0 ? 0.55 * (this.launchAnim / 0.55) : 0
    const targetVy = clamp(dikey + climbAssist, -1, 1) * P.dikeyHiz
    const vResp = Math.abs(dikey) > 0.02 || climbAssist > 0 ? P.dikeyIvme : P.dikeySonum
    this.vy += (targetVy - this.vy) * Math.min(1, dt * vResp)
    if (Math.abs(dikey) < 0.02 && climbAssist <= 0 && Math.abs(this.vy) < 0.005) this.vy = 0

    const prevPos = [this.x, this.y, this.z]
    const pos = [this.x + this.vx * dt, this.y + this.vy * dt, this.z + this.vz * dt]
    const vel = [this.vx, this.vy, this.vz]

    const inGal = this.carpisma?.inGalleryVoid?.(pos[0], pos[2]) ?? false
    const maxY = inGal ? P.galeriMaxY : P.maxY
    if (pos[1] < P.minY) {
      pos[1] = P.minY
      if (vel[1] < 0) vel[1] = -vel[1] * 0.25
    } else if (pos[1] > maxY) {
      pos[1] = maxY
      if (vel[1] > 0) vel[1] = -vel[1] * 0.30
    }

    let hit = null
    if (this.carpisma && this.carpisma.solidCount > 0) {
      hit = this.carpisma.resolveSphere(pos, vel, this.radius, P.sekmeKatsayi)
      if (hit && hit.impactSpeed > 0.28 && this.bounceCooldown <= 0) {
        this.hits++
        this.bounceCooldown = P.sekmeSoguma
        this.lastHit = { t: this.elapsed, speed: hit.impactSpeed, normal: hit.normal }
      }
    }

    this.x = pos[0]; this.y = pos[1]; this.z = pos[2]
    this.vx = vel[0]; this.vy = vel[1]; this.vz = vel[2]
    this.speed = Math.hypot(this.vx, this.vy, this.vz)

    const speedFactor = clamp(Math.abs(newFwd) / 2.2, 0.25, 1.0)



    const targetBank = clamp(donus * P.maxYatis * speedFactor, -P.maxYatis, P.maxYatis)
    const targetPitch = clamp(
      (this.vy / P.dikeyHiz) * P.maxBurun + (this.launchAnim > 0 ? 0.16 : 0) + (gaz * 0.045 - fren * 0.05),
      -P.maxBurun,
      P.maxBurun
    )
    const bankResp = P.yatisHiz || 8.5
    const pitchResp = P.burunHiz || 8.0
    this.bank += (targetBank - this.bank) * Math.min(1, dt * bankResp)
    this.pitch += (targetPitch - this.pitch) * Math.min(1, dt * pitchResp)
    this.aileron += (donus - this.aileron) * Math.min(1, dt * 12)
    this.elevator += (dikey - this.elevator) * Math.min(1, dt * 12)
    this.rudder += (donus - this.rudder) * Math.min(1, dt * 12)

    const propRpm = 720 + (this.cfg.ucak.pervaneHiz || 2400) * (0.25 + 0.75 * Math.max(this.throttle, clamp(this.speed / P.maxHiz, 0, 1)))
    this.propAngle = (this.propAngle + dt * propRpm) % 360

    let ringPassed = null
    const nextRing = this.course.halkalar[this.ringIdx]
    if (nextRing && checkRingCross(prevPos, pos, nextRing, this.radius * 0.85)) {
      nextRing.gecildi = true
      this.ringIdx++
      this.passedCount++
      this.lastRingTime = this.elapsed
      ringPassed = nextRing
      if (this.ringIdx >= this.course.halkalar.length) {
        this.done = true
      }
    }

    return { ringPassed, hit }
  }
}


export class UcusKamera {
  constructor(cfg, carpisma = null) {
    this.camCfg = cfg.kamera
    this.carpisma = carpisma
    this.pos = null
    this.look = null
    this.curDist = this.camCfg.mesafeYatay
    this.curYaw = 0
    this.narrowBlend = 1.0
    this.latBias = 0.0
    this.slipAngle = 0.0
    this.curHeightOff = this.camCfg.yukseklik
  }

  applyConfig(cfg) {
    this.camCfg = cfg.kamera
  }

  reset(fizik) {
    this.pos = null
    this.look = null
    this.curYaw = fizik.yaw
    this.curDist = this.camCfg.mesafeYatay
    this.narrowBlend = 1.0
    this.latBias = 0.0
    this.slipAngle = 0.0
    this.curHeightOff = this.camCfg.yukseklik
  }

  _probeArmClear(fizik, dirX, dirY, dirZ, rx, rz, rawLen, duvarPay, minMesafe) {
    let allowed = rawLen
    const probes = [
      [0, 0, 0],
      [rx * 0.14, 0.05, rz * 0.14],
      [-rx * 0.14, 0.05, -rz * 0.14],
      [0, 0.13, 0]
    ]
    for (let i = 0; i < probes.length; i++) {
      const [ox, oy, oz] = probes[i]
      const hit = this.carpisma.raycast(
        fizik.x + ox, fizik.y + oy, fizik.z + oz,
        dirX, dirY, dirZ,
        rawLen + duvarPay,
        1,
        0.04
      )
      if (hit) {
        const safeT = Math.max(minMesafe, hit.t - duvarPay)
        if (safeT < allowed) allowed = safeT
      }
    }
    return allowed
  }

  update(fizik, dt, portrait = false, snap = false) {
    const C = this.camCfg
    const safeDt = Math.min(dt, 0.05)
    const yawRateK = C.yayYaw ?? 9.2
    const closeRate = C.yayYakin ?? 14.0
    const openRate = C.yayUzak ?? 4.4

    if (snap || !this.pos) {
      this.curYaw = fizik.yaw
    } else {
      const dYaw = wrapAngle(fizik.yaw - this.curYaw)
      this.curYaw = wrapAngle(this.curYaw + dYaw * (1 - Math.exp(-yawRateK * safeDt)))
    }

    const fx = Math.sin(this.curYaw)
    const fz = Math.cos(this.curYaw)
    const rx = -fz
    const rz = fx



    let baseDist = portrait ? C.mesafeDikey : C.mesafeYatay
    if (fizik.onTable) baseDist = portrait ? 1.12 : 1.02

    let targetNarrow = 1.0
    let targetLat = 0.0
    let lowLintel = false
    let inDoorway = false

    if (this.carpisma && this.carpisma.solidCount > 0 && !fizik.onTable) {
      const stations = [
        [fizik.x + fx * 0.72, fizik.y, fizik.z + fz * 0.72, 0],
        [fizik.x + fx * 0.15, fizik.y, fizik.z + fz * 0.15, 1],
        [fizik.x - fx * 0.30, fizik.y + 0.08, fizik.z - fz * 0.30, 2],
        [fizik.x - fx * 0.65, fizik.y + 0.14, fizik.z - fz * 0.65, 3],
        [fizik.x - fx * 1.00, fizik.y + 0.18, fizik.z - fz * 1.00, 4]
      ]
      let minSide = 1.6
      let minSpan = 3.2
      let bestDoorCenter = 0.0
      let bestDoorWeight = 0.0
      let rearLeft = 1.6
      let rearRight = 1.6

      for (let i = 0; i < stations.length; i++) {
        const [sx, sy, sz] = stations[i]
        const hL = this.carpisma.raycast(sx, sy, sz, -rx, 0, -rz, 1.55, 1, 0.04)
        const hR = this.carpisma.raycast(sx, sy, sz, rx, 0, rz, 1.55, 1, 0.04)
        const dL = hL ? hL.t : 1.55
        const dR = hR ? hR.t : 1.55
        const span = dL + dR
        const localMin = Math.min(dL, dR)

        if (span < 1.65) {
          inDoorway = true
          minSpan = Math.min(minSpan, span)

          const stW = i >= 2 ? 1.0 : 0.65
          const centerOff = (dR - dL) * 0.5
          if (stW >= bestDoorWeight) {
            bestDoorWeight = stW
            bestDoorCenter = centerOff
          }
        }

        if (i === 0) {
          if (span < 1.60) minSide = Math.min(minSide, localMin * 0.92)
        } else {
          minSide = Math.min(minSide, localMin)
        }
        if (i >= 2) {
          rearLeft = Math.min(rearLeft, dL)
          rearRight = Math.min(rearRight, dR)
        }

        if (i >= 1) {
          const hUp = this.carpisma.raycast(sx, sy, sz, 0, 1, 0, 1.05, 1, 0.04)
          if (hUp && (sy + hUp.t) < 2.38) lowLintel = true
        }
      }


      if (this.pos) {
        const ax = fizik.x - this.pos[0]
        const az = fizik.z - this.pos[2]
        const aLen = Math.hypot(ax, az)
        if (aLen > 0.20) {
          const adx = ax / aLen, adz = az / aLen
          const arx = -adz, arz = adx
          for (const frac of [0.22, 0.48, 0.74]) {
            const mx = this.pos[0] + ax * frac
            const my = this.pos[1] + (fizik.y - this.pos[1]) * frac
            const mz = this.pos[2] + az * frac
            const hL = this.carpisma.raycast(mx, my, mz, -arx, 0, -arz, 1.50, 1, 0.04)
            const hR = this.carpisma.raycast(mx, my, mz, arx, 0, arz, 1.50, 1, 0.04)
            const dL = hL ? hL.t : 1.50
            const dR = hR ? hR.t : 1.50
            const span = dL + dR
            if (span < 1.65) {
              inDoorway = true
              minSpan = Math.min(minSpan, span)

              const shift = (dR - dL) * 0.5
              const proj = shift * (arx * rx + arz * rz)
              bestDoorWeight = 1.2
              bestDoorCenter = proj
            }
          }
        }
      }

      if (inDoorway) {

        const spanNorm = clamp((minSpan - 0.85) / 0.80, 0, 1)
        targetNarrow = Math.min(targetNarrow, 0.62 + 0.14 * spanNorm)
        targetLat = clamp(bestDoorCenter * 0.98, -0.38, 0.38)
      } else if (minSide < 0.95) {
        targetNarrow = clamp(0.70 + 0.30 * ((minSide - 0.38) / 0.57), 0.68, 1.0)
      }

      const rearMin = Math.min(rearLeft, rearRight)
      if (rearMin < 0.66 && !inDoorway) {
        const asym = clamp(rearRight - rearLeft, -0.80, 0.80)
        const weight = clamp(1.0 - (rearMin - 0.26) / 0.40, 0.20, 1.0)
        targetLat = clamp(asym * 0.48 * weight, -0.30, 0.30)
      }
    }

    if (snap || !this.pos) {
      this.narrowBlend = targetNarrow
      this.latBias = targetLat
    } else {
      const kn = targetNarrow < this.narrowBlend ? 1 - Math.exp(-9.5 * safeDt) : 1 - Math.exp(-3.4 * safeDt)
      this.narrowBlend += (targetNarrow - this.narrowBlend) * kn
      const kl = Math.abs(targetLat) > Math.abs(this.latBias) ? 1 - Math.exp(-9.0 * safeDt) : 1 - Math.exp(-5.0 * safeDt)
      this.latBias += (targetLat - this.latBias) * kl
    }

    const desiredDist = Math.max(C.minMesafe, baseDist * this.narrowBlend)
    const rawHeightOff = (fizik.onTable ? 0.30 : C.yukseklik) * (lowLintel ? 0.58 : (inDoorway ? 0.72 : (0.78 + 0.22 * this.narrowBlend)))
    if (snap || !this.pos) this.curHeightOff = rawHeightOff
    else this.curHeightOff += (rawHeightOff - this.curHeightOff) * (1 - Math.exp(-6.8 * safeDt))

    let bestSlip = 0.0
    if (this.carpisma && this.carpisma.solidCount > 0 && !fizik.onTable) {
      const baseLen = Math.hypot(desiredDist, this.curHeightOff - fizik.pitch * 0.16) || 1
      const cDx0 = (-fx * desiredDist + rx * this.latBias)
      const cDy0 = (this.curHeightOff - fizik.pitch * 0.16)
      const cDz0 = (-fz * desiredDist + rz * this.latBias)
      const cLen0 = Math.hypot(cDx0, cDy0, cDz0) || 1
      const straightAllowed = this._probeArmClear(fizik, cDx0 / cLen0, cDy0 / cLen0, cDz0 / cLen0, rx, rz, cLen0, C.duvarPay, C.minMesafe)

      if (straightAllowed < baseLen - 0.14) {
        let bestScore = straightAllowed
        const candidates = [0.18, -0.18, 0.36, -0.36, 0.56, -0.56]
        for (let i = 0; i < candidates.length; i++) {
          const ang = candidates[i]
          const yw = this.curYaw + ang
          const sfx = Math.sin(yw), sfz = Math.cos(yw)
          const srx = -sfz, srz = sfx
          const dx = -sfx * desiredDist + srx * this.latBias * 0.5
          const dy = cDy0
          const dz = -sfz * desiredDist + srz * this.latBias * 0.5
          const dl = Math.hypot(dx, dy, dz) || 1
          const al = this._probeArmClear(fizik, dx / dl, dy / dl, dz / dl, srx, srz, dl, C.duvarPay, C.minMesafe)
          const score = al - Math.abs(ang) * 0.34
          if (score > bestScore + 0.05) {
            bestScore = score
            bestSlip = ang
          }
        }
      }
    }

    if (snap || !this.pos) this.slipAngle = bestSlip
    else this.slipAngle += (bestSlip - this.slipAngle) * (1 - Math.exp(-7.2 * safeDt))

    const effYaw = wrapAngle(this.curYaw + this.slipAngle)
    const efx = Math.sin(effYaw)
    const efz = Math.cos(effYaw)
    const erx = -efz
    const erz = efx

    const rawDx = -efx * desiredDist + erx * this.latBias
    const rawDy = this.curHeightOff - fizik.pitch * 0.16
    const rawDz = -efz * desiredDist + erz * this.latBias
    const rawLen = Math.hypot(rawDx, rawDy, rawDz) || 1
    const dirX = rawDx / rawLen, dirY = rawDy / rawLen, dirZ = rawDz / rawLen

    let allowedDist = rawLen
    if (this.carpisma && this.carpisma.solidCount > 0) {
      allowedDist = this._probeArmClear(fizik, dirX, dirY, dirZ, erx, erz, rawLen, C.duvarPay, C.minMesafe)
      const goalYTry = fizik.y + dirY * allowedDist
      const ceilHit = this.carpisma.raycast(fizik.x, fizik.y, fizik.z, 0, 1, 0, 1.35, 1, 0.05)
      if (ceilHit && goalYTry > ceilHit.point[1] - 0.18) {
        const capY = ceilHit.point[1] - 0.18
        const maxDy = Math.max(0.05, capY - fizik.y)
        if (dirY > 0.05) allowedDist = Math.min(allowedDist, maxDy / dirY)
      }
    }

    if (snap || !this.pos) {
      this.curDist = allowedDist
    } else if (allowedDist < this.curDist) {
      this.curDist += (allowedDist - this.curDist) * (1 - Math.exp(-closeRate * safeDt))
    } else {
      this.curDist += (allowedDist - this.curDist) * (1 - Math.exp(-openRate * safeDt))
    }

    const goalPos = [
      fizik.x + dirX * this.curDist,
      fizik.y + dirY * this.curDist,
      fizik.z + dirZ * this.curDist
    ]
    const camSpherePad = inDoorway ? 0.26 : 0.22
    if (this.carpisma && this.carpisma.solidCount > 0) {
      this.carpisma.pushSphereOut(goalPos, camSpherePad)
    }

    const lead = fizik.onTable ? 0.42 : C.bakisIleri
    const goalLook = [
      fizik.x + Math.sin(fizik.yaw) * lead,
      fizik.y + (fizik.onTable ? 0.06 : 0.05) + fizik.pitch * 0.35,
      fizik.z + Math.cos(fizik.yaw) * lead
    ]

    if (snap || !this.pos) {
      this.pos = goalPos
      this.look = goalLook
    } else {
      const kp = 1 - Math.exp(-C.yayKonum * safeDt)
      const kl = 1 - Math.exp(-C.yayBakis * safeDt)
      this.pos = [
        this.pos[0] + (goalPos[0] - this.pos[0]) * kp,
        this.pos[1] + (goalPos[1] - this.pos[1]) * kp,
        this.pos[2] + (goalPos[2] - this.pos[2]) * kp
      ]

      if (this.carpisma && this.carpisma.solidCount > 0) {
        this.carpisma.pushSphereOut(this.pos, camSpherePad - 0.01)
        const vx = this.pos[0] - fizik.x
        const vy = this.pos[1] - fizik.y
        const vz = this.pos[2] - fizik.z
        const dist = Math.hypot(vx, vy, vz)
        if (dist > 0.08) {
          const chk = this.carpisma.raycast(fizik.x, fizik.y, fizik.z, vx / dist, vy / dist, vz / dist, dist + 0.05, 1, 0.04)
          if (chk) {
            const k = Math.max(C.minMesafe, chk.t - C.duvarPay) / dist
            this.pos[0] = fizik.x + vx * k
            this.pos[1] = fizik.y + vy * k
            this.pos[2] = fizik.z + vz * k
          }
        }
      }
      this.look = [
        this.look[0] + (goalLook[0] - this.look[0]) * kl,
        this.look[1] + (goalLook[1] - this.look[1]) * kl,
        this.look[2] + (goalLook[2] - this.look[2]) * kl
      ]
    }

    let shakeY = 0
    if (fizik.lastHit && !snap) {
      const hitAge = fizik.elapsed - fizik.lastHit.t
      if (hitAge >= 0 && hitAge < 0.18) {
        const amp = Math.min(0.016, fizik.lastHit.speed * 0.006) * (1 - hitAge / 0.18)
        shakeY = Math.sin(hitAge * 55) * amp
      }
    }

    return {
      pos: [this.pos[0], this.pos[1] + shakeY, this.pos[2]],
      look: this.look,
      fov: portrait ? C.fovDikey : C.fovYatay
    }
  }
}


