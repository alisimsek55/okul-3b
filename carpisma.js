

export const BODY_RADIUS = 0.35
export const EYE_HEIGHT = 1.65
const BODY_Y_LOW = 0.48
const BODY_Y_HIGH = 1.56
const CELL_SIZE = 0.5


export function closestPointOnTriangle(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz, out) {
  const abx = bx - ax, aby = by - ay, abz = bz - az
  const acx = cx - ax, acy = cy - ay, acz = cz - az
  const apx = px - ax, apy = py - ay, apz = pz - az

  const d1 = abx * apx + aby * apy + abz * apz
  const d2 = acx * apx + acy * apy + acz * apz
  if (d1 <= 0 && d2 <= 0) { out[0] = ax; out[1] = ay; out[2] = az; return out }

  const bpx = px - bx, bpy = py - by, bpz = pz - bz
  const d3 = abx * bpx + aby * bpy + abz * bpz
  const d4 = acx * bpx + acy * bpy + acz * bpz
  if (d3 >= 0 && d4 <= d3) { out[0] = bx; out[1] = by; out[2] = bz; return out }

  const vc = d1 * d4 - d3 * d2
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3)
    out[0] = ax + v * abx; out[1] = ay + v * aby; out[2] = az + v * abz
    return out
  }

  const cpx = px - cx, cpy = py - cy, cpz = pz - cz
  const d5 = abx * cpx + aby * cpy + abz * cpz
  const d6 = acx * cpx + acy * cpy + acz * cpz
  if (d6 >= 0 && d5 <= d6) { out[0] = cx; out[1] = cy; out[2] = cz; return out }

  const vb = d5 * d2 - d1 * d6
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6)
    out[0] = ax + w * acx; out[1] = ay + w * acy; out[2] = az + w * acz
    return out
  }

  const va = d3 * d6 - d5 * d4
  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
    const w = (d4 - d3) / ((d4 - d3) + (d5 - d6))
    out[0] = bx + w * (cx - bx); out[1] = by + w * (cy - by); out[2] = bz + w * (cz - bz)
    return out
  }

  const denom = 1.0 / (va + vb + vc)
  const v = vb * denom
  const w = vc * denom
  out[0] = ax + abx * v + acx * w
  out[1] = ay + aby * v + acy * w
  out[2] = az + abz * v + acz * w
  return out
}


function segmentTriangleT(p0x, p0y, p0z, dx, dy, dz, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const e1x = bx - ax, e1y = by - ay, e1z = bz - az
  const e2x = cx - ax, e2y = cy - ay, e2z = cz - az
  const hx = dy * e2z - dz * e2y
  const hy = dz * e2x - dx * e2z
  const hz = dx * e2y - dy * e2x
  const det = e1x * hx + e1y * hy + e1z * hz
  if (Math.abs(det) < 1e-8) return -1
  const inv = 1.0 / det
  const sx = p0x - ax, sy = p0y - ay, sz = p0z - az
  const u = (sx * hx + sy * hy + sz * hz) * inv
  if (u < -1e-4 || u > 1.0001) return -1
  const qx = sy * e1z - sz * e1y
  const qy = sz * e1x - sx * e1z
  const qz = sx * e1y - sy * e1x
  const v = (dx * qx + dy * qy + dz * qz) * inv
  if (v < -1e-4 || u + v > 1.0001) return -1
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv
  return (t >= 0 && t <= 1) ? t : -1
}

function cellKey(cx, cz) {
  return `${cx},${cz}`
}

export class CollisionWorld {
  constructor(radius = BODY_RADIUS) {
    this.radius = radius

    this.tris = []
    this.floors = []
    this.grid = new Map()
    this.floorGrid = new Map()
    this.bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity }
    this.triCount = 0
    this.floorTriCount = 0
    this.walkableZone = null
    this.invisibleWallCount = 0
  }

  
  setWalkableZone(bolgeRaw) {
    if (!bolgeRaw || typeof bolgeRaw !== 'object') {
      this.walkableZone = null
      return
    }
    const activeNames = Array.isArray(bolgeRaw.etkin_bolgeler) && bolgeRaw.etkin_bolgeler.length
      ? bolgeRaw.etkin_bolgeler
      : Object.keys(bolgeRaw.bolgeler || {})
    const activeRegions = []
    const allRectsKat = []
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity

    for (const name of activeNames) {
      const reg = bolgeRaw.bolgeler?.[name]
      if (!reg) continue
      const sinir = Array.isArray(reg.sinir_kat) && reg.sinir_kat.length >= 4 ? reg.sinir_kat : null
      const rects = Array.isArray(reg.alanlar_kat) ? reg.alanlar_kat : []
      const grid = reg.izgara && Array.isArray(reg.izgara.satirlar) ? reg.izgara : null
      activeRegions.push({ ad: name, sinir_kat: sinir, alanlar_kat: rects, izgara: grid })
      for (const r of rects) {
        if (!r?.x || !r?.y) continue
        allRectsKat.push(r)
        if (r.x[0] < minX) minX = r.x[0]
        if (r.x[1] > maxX) maxX = r.x[1]

        if (-r.y[1] < minZ) minZ = -r.y[1]
        if (-r.y[0] > maxZ) maxZ = -r.y[0]
      }
      if (!rects.length && sinir) {
        if (sinir[0] < minX) minX = sinir[0]
        if (sinir[1] > maxX) maxX = sinir[1]
        if (-sinir[3] < minZ) minZ = -sinir[3]
        if (-sinir[2] > maxZ) maxZ = -sinir[2]
      }
    }

    if (!activeRegions.length) {
      this.walkableZone = null
      return
    }

    this.walkableZone = {
      etkin_bolgeler: activeRegions.map(r => r.ad),
      regions: activeRegions,
      boundsWeb: { minX, maxX, minZ, maxZ }
    }

    this._buildInvisibleBoundaryWalls(allRectsKat)
  }

  _inAnyRectKat(kx, ky, rects, pad = 0.0) {
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i]
      if (kx >= r.x[0] - pad && kx <= r.x[1] + pad && ky >= r.y[0] - pad && ky <= r.y[1] + pad) {
        return true
      }
    }
    return false
  }

  _addInvisibleWallSeg(x0, z0, x1, z1, nx, nz) {
    const y0 = -0.35
    const y1 = 2.60
    const minX = Math.min(x0, x1), maxX = Math.max(x0, x1)
    const minZ = Math.min(z0, z1), maxZ = Math.max(z0, z1)
    const t1 = this.triCount++
    this.tris.push(x0, y0, z0, x1, y0, z1, x1, y1, z1, nx, 0, nz)
    this._insertGrid(this.grid, t1, minX, maxX, minZ, maxZ)
    const t2 = this.triCount++
    this.tris.push(x0, y0, z0, x1, y1, z1, x0, y1, z0, nx, 0, nz)
    this._insertGrid(this.grid, t2, minX, maxX, minZ, maxZ)
    this.invisibleWallCount += 2
  }

  _buildInvisibleBoundaryWalls(rects) {
    if (!rects.length) return
    const step = 0.12
    const probe = 0.06

    const emitEdge = (x0, y0, x1, y1, outDx, outDy) => {
      const len = Math.hypot(x1 - x0, y1 - y0)
      if (len < 0.05) return
      const n = Math.max(1, Math.ceil(len / step))
      let runStart = -1
      const flush = endIdx => {
        if (runStart < 0) return
        const t0 = runStart / n
        const t1 = endIdx / n
        const ax = x0 + (x1 - x0) * t0, ay = y0 + (y1 - y0) * t0
        const bx = x0 + (x1 - x0) * t1, by = y0 + (y1 - y0) * t1
        if (Math.hypot(bx - ax, by - ay) >= 0.06) {

          this._addInvisibleWallSeg(ax, -ay, bx, -by, -outDx, outDy)
        }
        runStart = -1
      }
      for (let i = 0; i < n; i++) {
        const tm = (i + 0.5) / n
        const mx = x0 + (x1 - x0) * tm + outDx * probe
        const my = y0 + (y1 - y0) * tm + outDy * probe
        const outside = !this._inAnyRectKat(mx, my, rects, 0.01)
        if (outside) {
          if (runStart < 0) runStart = i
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

  
  inWalkableZone(x, z, pad = 0.0) {
    if (!this.walkableZone) return true
    const kx = x
    const ky = -z
    for (const reg of this.walkableZone.regions) {
      if (reg.sinir_kat) {
        const [sx0, sx1, sy0, sy1] = reg.sinir_kat
        if (kx < sx0 - pad || kx > sx1 + pad || ky < sy0 - pad || ky > sy1 + pad) continue
      }
      if (reg.alanlar_kat && reg.alanlar_kat.length > 0) {
        if (this._inAnyRectKat(kx, ky, reg.alanlar_kat, pad)) return true
        continue
      }
      if (reg.izgara) {
        const g = reg.izgara
        const ix = Math.floor((kx - g.x0) / g.adim)
        const iy = Math.floor((ky - g.y0) / g.adim)
        if (iy >= 0 && iy < g.ny && ix >= 0 && ix < g.nx && g.satirlar[iy]?.[ix] === '1') {
          return true
        }
        continue
      }
      return true
    }
    return false
  }

  
  walkableBounds() {
    if (this.walkableZone?.boundsWeb && Number.isFinite(this.walkableZone.boundsWeb.minX)) {
      return { ...this.walkableZone.boundsWeb }
    }
    return {
      minX: this.bounds.minX,
      maxX: this.bounds.maxX,
      minZ: this.bounds.minZ,
      maxZ: this.bounds.maxZ
    }
  }

  
  addTriangles(positions, indices = null, meta = {}) {
    const tur = String(meta.tur || meta['tür'] || '').toLowerCase()
    const carpRaw = meta.carpisma
    const isCollider = carpRaw === undefined
      ? (tur !== 'dis' && tur !== 'boru' && tur !== 'tavan')
      : (carpRaw === true || String(carpRaw).toLowerCase() === 'evet')
    const isFloorType = tur === 'zemin'

    const count = indices ? indices.length : Math.floor(positions.length / 3)
    const numTris = Math.floor(count / 3)


    if (isCollider && tur === 'esya' && numTris > 120) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity
      for (let i = 0; i < positions.length; i += 3) {
        const x = positions[i], y = positions[i + 1], z = positions[i + 2]
        if (x < minX) minX = x; if (x > maxX) maxX = x
        if (y < minY) minY = y; if (y > maxY) maxY = y
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z
      }
      if (maxY > 0.13 && minY < 1.93 && maxX > minX && maxZ > minZ) {
        if (minX < this.bounds.minX) this.bounds.minX = minX
        if (maxX > this.bounds.maxX) this.bounds.maxX = maxX
        if (minY < this.bounds.minY) this.bounds.minY = minY
        if (maxY > this.bounds.maxY) this.bounds.maxY = maxY
        if (minZ < this.bounds.minZ) this.bounds.minZ = minZ
        if (maxZ > this.bounds.maxZ) this.bounds.maxZ = maxZ
        this._addBoxWalls(minX, minY, minZ, maxX, maxY, maxZ)
      }
      return
    }

    for (let i = 0; i + 2 < count; i += 3) {
      const i0 = (indices ? indices[i] : i) * 3
      const i1 = (indices ? indices[i + 1] : i + 1) * 3
      const i2 = (indices ? indices[i + 2] : i + 2) * 3

      const ax = positions[i0], ay = positions[i0 + 1], az = positions[i0 + 2]
      const bx = positions[i1], by = positions[i1 + 1], bz = positions[i1 + 2]
      const cx = positions[i2], cy = positions[i2 + 1], cz = positions[i2 + 2]

      const e1x = bx - ax, e1y = by - ay, e1z = bz - az
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az
      let nx = e1y * e2z - e1z * e2y
      let ny = e1z * e2x - e1x * e2z
      let nz = e1x * e2y - e1y * e2x
      const area2 = Math.hypot(nx, ny, nz)
      if (area2 < 1e-6) continue
      nx /= area2; ny /= area2; nz /= area2

      const minX = Math.min(ax, bx, cx), maxX = Math.max(ax, bx, cx)
      const minY = Math.min(ay, by, cy), maxY = Math.max(ay, by, cy)
      const minZ = Math.min(az, bz, cz), maxZ = Math.max(az, bz, cz)

      if (minX < this.bounds.minX) this.bounds.minX = minX
      if (maxX > this.bounds.maxX) this.bounds.maxX = maxX
      if (minY < this.bounds.minY) this.bounds.minY = minY
      if (maxY > this.bounds.maxY) this.bounds.maxY = maxY
      if (minZ < this.bounds.minZ) this.bounds.minZ = minZ
      if (maxZ > this.bounds.maxZ) this.bounds.maxZ = maxZ

      const nearWalkFloor = maxY <= 0.45 && minY >= -0.45
      if (nearWalkFloor && Math.abs(ny) > 0.7 && (isFloorType || tur === '')) {
        const fid = this.floorTriCount++
        this.floors.push(ax, ay, az, bx, by, bz, cx, cy, cz)
        this._insertGrid(this.floorGrid, fid, minX, maxX, minZ, maxZ)
      }

      if (!isCollider) continue

      if (isFloorType || tur === 'tavan') continue
      if (maxY <= 0.13 || minY >= 1.93) continue

      if (Math.abs(ny) > 0.85 && (maxY < 0.20 || minY > 1.88)) continue

      const tid = this.triCount++
      this.tris.push(ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz)
      this._insertGrid(this.grid, tid, minX, maxX, minZ, maxZ)
    }
  }

  
  * parcaEkle({ tris, floors, grid, floorGrid, bounds }, telefon = false) {
    for (const k of Object.keys(this.bounds)) this.bounds[k] = (k.startsWith('min') ? Math.min : Math.max)(this.bounds[k], bounds[k])
    for (const [ad, sayac, boy, hedef, kaynak, izgara] of [['tris', 'triCount', 12, this.grid, tris, grid], ['floors', 'floorTriCount', 9, this.floorGrid, floors, floorGrid]]) {
      const kay = this[sayac]
      if (telefon) {

        const eski = this[ad]
        const birlesik = new Float32Array(eski.length + kaynak.length)
        birlesik.set(eski)
        birlesik.set(kaynak, eski.length)
        this[ad] = birlesik
        yield true
      } else for (let i = 0; i < kaynak.length; i += 6000) { this[ad].push(...kaynak.subarray(i, i + 6000)); yield true }
      this[sayac] += kaynak.length / boy
      const { hucre, no } = izgara
      for (let h = 0, n = 0; h < hucre.length; h += 3) {
        const k = cellKey(hucre[h], hucre[h + 1])
        let b = hedef.get(k)
        if (!b) hedef.set(k, b = [])
        for (const son = n + hucre[h + 2]; n < son; n++) b.push(no[n] + kay)
        if (h % 192 === 0) yield true
      }
    }
  }

  _addBoxWalls(x0, y0, z0, x1, y1, z1) {
    const pushQuad = (a, b, c, d, nx, ny, nz) => {
      const minX = Math.min(a[0], b[0], c[0], d[0]), maxX = Math.max(a[0], b[0], c[0], d[0])
      const minZ = Math.min(a[2], b[2], c[2], d[2]), maxZ = Math.max(a[2], b[2], c[2], d[2])
      const t1 = this.triCount++
      this.tris.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], nx, ny, nz)
      this._insertGrid(this.grid, t1, minX, maxX, minZ, maxZ)
      const t2 = this.triCount++
      this.tris.push(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], nx, ny, nz)
      this._insertGrid(this.grid, t2, minX, maxX, minZ, maxZ)
    }
    pushQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0)
    pushQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0)
    pushQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1)
    pushQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1)
  }

  _insertGrid(map, id, minX, maxX, minZ, maxZ) {
    const x0 = Math.floor(minX / CELL_SIZE)
    const x1 = Math.floor(maxX / CELL_SIZE)
    const z0 = Math.floor(minZ / CELL_SIZE)
    const z1 = Math.floor(maxZ / CELL_SIZE)
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = cellKey(cx, cz)
        let bucket = map.get(k)
        if (!bucket) { bucket = []; map.set(k, bucket) }
        bucket.push(id)
      }
    }
  }

  _queryGrid(map, minX, maxX, minZ, maxZ, outSet) {
    outSet.clear()
    const x0 = Math.floor(minX / CELL_SIZE)
    const x1 = Math.floor(maxX / CELL_SIZE)
    const z0 = Math.floor(minZ / CELL_SIZE)
    const z1 = Math.floor(maxZ / CELL_SIZE)
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const bucket = map.get(cellKey(cx, cz))
        if (!bucket) continue
        for (let i = 0; i < bucket.length; i++) outSet.add(bucket[i])
      }
    }
    return outSet
  }

  
  floorHeight(x, z, fallback = 0.0) {
    const cand = new Set()
    this._queryGrid(this.floorGrid, x - 0.1, x + 0.1, z - 0.1, z + 0.1, cand)
    let bestY = -Infinity
    for (const fid of cand) {
      const o = fid * 9
      const ax = this.floors[o], ay = this.floors[o + 1], az = this.floors[o + 2]
      const bx = this.floors[o + 3], by = this.floors[o + 4], bz = this.floors[o + 5]
      const cx = this.floors[o + 6], cy = this.floors[o + 7], cz = this.floors[o + 8]

      const v0x = cx - ax, v0z = cz - az
      const v1x = bx - ax, v1z = bz - az
      const v2x = x - ax, v2z = z - az
      const d00 = v0x * v0x + v0z * v0z
      const d01 = v0x * v1x + v0z * v1z
      const d11 = v1x * v1x + v1z * v1z
      const d20 = v2x * v0x + v2z * v0z
      const d21 = v2x * v1x + v2z * v1z
      const denom = d00 * d11 - d01 * d01
      if (Math.abs(denom) < 1e-8) continue
      const u = (d11 * d20 - d01 * d21) / denom
      const v = (d00 * d21 - d01 * d20) / denom
      if (u >= -0.01 && v >= -0.01 && u + v <= 1.01) {
        const y = ay + u * (cy - ay) + v * (by - ay)
        if (y > bestY) bestY = y
      }
    }
    return bestY > -Infinity ? bestY : fallback
  }

  
  minDistance(x, z, baseY = 0.0) {
    const r = this.radius
    const cand = new Set()
    this._queryGrid(this.grid, x - r - 0.25, x + r + 0.25, z - r - 0.25, z + r + 0.25, cand)
    if (cand.size === 0) return Infinity

    const yLow = baseY + BODY_Y_LOW
    const yHigh = baseY + BODY_Y_HIGH

    const ys = [yLow, yLow + (yHigh - yLow) * 0.25, (yLow + yHigh) * 0.5, yLow + (yHigh - yLow) * 0.75, yHigh]
    const cp = [0, 0, 0]
    let minD = Infinity

    for (const tid of cand) {
      const o = tid * 12
      const ax = this.tris[o], ay = this.tris[o + 1], az = this.tris[o + 2]
      const bx = this.tris[o + 3], by = this.tris[o + 4], bz = this.tris[o + 5]
      const cx = this.tris[o + 6], cy = this.tris[o + 7], cz = this.tris[o + 8]
      const triMinY = Math.min(ay, by, cy), triMaxY = Math.max(ay, by, cy)
      if (triMaxY < yLow - r || triMinY > yHigh + r) continue

      for (let k = 0; k < ys.length; k++) {
        const sy = Math.max(yLow, Math.min(yHigh, Math.max(triMinY, Math.min(triMaxY, ys[k]))))
        closestPointOnTriangle(x, sy, z, ax, ay, az, bx, by, bz, cx, cy, cz, cp)
        const d = Math.hypot(x - cp[0], sy - cp[1], z - cp[2])
        if (d < minD) minD = d
      }
    }
    return minD
  }

  
  free(x, z, margin = 0.005) {
    if (!this.inWalkableZone(x, z)) return false
    if (this.floorTriCount > 0) {
      const fy = this.floorHeight(x, z, NaN)
      if (Number.isNaN(fy)) return false
      return this.minDistance(x, z, fy) >= this.radius - margin
    }
    return this.minDistance(x, z, 0.0) >= this.radius - margin
  }

  
  segmentHits(x0, z0, x1, z1, baseY = 0.0) {
    const dx = x1 - x0, dz = z1 - z0
    if (Math.hypot(dx, dz) < 1e-6) return false
    const cand = new Set()
    this._queryGrid(
      this.grid,
      Math.min(x0, x1) - 0.1, Math.max(x0, x1) + 0.1,
      Math.min(z0, z1) - 0.1, Math.max(z0, z1) + 0.1,
      cand
    )
    const testYs = [baseY + 0.45, baseY + 0.76, baseY + 1.15, baseY + 1.55]
    for (const tid of cand) {
      const o = tid * 12
      const ax = this.tris[o], ay = this.tris[o + 1], az = this.tris[o + 2]
      const bx = this.tris[o + 3], by = this.tris[o + 4], bz = this.tris[o + 5]
      const cx = this.tris[o + 6], cy = this.tris[o + 7], cz = this.tris[o + 8]
      const minY = Math.min(ay, by, cy), maxY = Math.max(ay, by, cy)
      for (let k = 0; k < testYs.length; k++) {
        const y = testYs[k]
        if (y < minY - 0.01 || y > maxY + 0.01) continue
        if (segmentTriangleT(x0, y, z0, dx, 0, dz, ax, ay, az, bx, by, bz, cx, cy, cz) >= 0) {
          return true
        }
      }
    }
    return false
  }

  
  move(pos, dx, dz) {
    const total = Math.hypot(dx, dz)
    if (total < 1e-7) return pos

    const r = this.radius
    const maxStep = 0.06
    const steps = Math.max(1, Math.ceil(total / maxStep))
    const sx = dx / steps
    const sz = dz / steps
    const cand = new Set()
    const cp = [0, 0, 0]

    for (let s = 0; s < steps; s++) {
      const prevX = pos.x
      const prevZ = pos.z
      let nx = prevX + sx
      let nz = prevZ + sz

      const baseY = this.floorTriCount > 0 ? this.floorHeight(prevX, prevZ, 0.0) : 0.0
      const yLow = baseY + BODY_Y_LOW
      const yHigh = baseY + BODY_Y_HIGH
      const ys = [yLow, yLow + (yHigh - yLow) * 0.25, (yLow + yHigh) * 0.5, yLow + (yHigh - yLow) * 0.75, yHigh]

      for (let iter = 0; iter < 4; iter++) {
        this._queryGrid(this.grid, nx - r - 0.12, nx + r + 0.12, nz - r - 0.12, nz + r + 0.12, cand)
        let pushed = false
        for (const tid of cand) {
          const o = tid * 12
          const ax = this.tris[o], ay = this.tris[o + 1], az = this.tris[o + 2]
          const bx = this.tris[o + 3], by = this.tris[o + 4], bz = this.tris[o + 5]
          const cx = this.tris[o + 6], cy = this.tris[o + 7], cz = this.tris[o + 8]
          const tnx = this.tris[o + 9], tnz = this.tris[o + 11]
          const triMinY = Math.min(ay, by, cy), triMaxY = Math.max(ay, by, cy)
          if (triMaxY < yLow - r || triMinY > yHigh + r) continue

          let bestDist = r
          let pushX = 0, pushZ = 0
          for (let k = 0; k < ys.length; k++) {
            const sy = Math.max(yLow, Math.min(yHigh, Math.max(triMinY, Math.min(triMaxY, ys[k]))))
            closestPointOnTriangle(nx, sy, nz, ax, ay, az, bx, by, bz, cx, cy, cz, cp)
            const vx = nx - cp[0]
            const vy = sy - cp[1]
            const vz = nz - cp[2]
            const d3 = Math.hypot(vx, vy, vz)
            if (d3 < bestDist) {
              bestDist = d3
              const d2 = Math.hypot(vx, vz)
              if (d2 > 1e-6) {
                const pen = (r - d3) + 1e-4
                pushX = (vx / d2) * pen
                pushZ = (vz / d2) * pen
              } else {

                const nl = Math.hypot(tnx, tnz) || 1
                const pen = (r - d3) + 1e-4
                pushX = (tnx / nl) * pen
                pushZ = (tnz / nl) * pen
              }
            }
          }
          if (bestDist < r) {
            nx += pushX
            nz += pushZ
            pushed = true
          }
        }
        if (!pushed) break
      }

      const outZone = !this.inWalkableZone(nx, nz)
      const hitWall = this.segmentHits(prevX, prevZ, nx, nz, baseY)
      const offFloor = this.floorTriCount > 0 && Number.isNaN(this.floorHeight(nx, nz, NaN))
      if (outZone || hitWall || offFloor) {

        const okX = this.inWalkableZone(nx, prevZ) &&
          !this.segmentHits(prevX, prevZ, nx, prevZ, baseY) &&
          (this.floorTriCount === 0 || !Number.isNaN(this.floorHeight(nx, prevZ, NaN))) &&
          this.minDistance(nx, prevZ, baseY) >= r - 0.015
        const okZ = this.inWalkableZone(prevX, nz) &&
          !this.segmentHits(prevX, prevZ, prevX, nz, baseY) &&
          (this.floorTriCount === 0 || !Number.isNaN(this.floorHeight(prevX, nz, NaN))) &&
          this.minDistance(prevX, nz, baseY) >= r - 0.015
        if (okX) {
          pos.x = nx
        } else if (okZ) {
          pos.z = nz
        }
        break
      }

      pos.x = nx
      pos.z = nz
    }

    const fy = this.floorTriCount > 0 ? this.floorHeight(pos.x, pos.z, 0.0) : 0.0
    pos.y = fy + EYE_HEIGHT
    return pos
  }
}


export function extractWorldMeshGeometry(meshInstance) {
  const mesh = meshInstance.mesh
  const vb = mesh.vertexBuffer
  if (!vb) return null
  const fmt = vb.getFormat()
  const posElem = fmt.elements.find(e => e.name === pc.SEMANTIC_POSITION)
  if (!posElem) return null

  const raw = vb.lock()
  const dv = raw instanceof ArrayBuffer
    ? new DataView(raw)
    : new DataView(raw.buffer, raw.byteOffset, raw.byteLength)
  const stride = posElem.stride || fmt.size
  const offset = posElem.offset
  const count = vb.numVertices
  const mat = meshInstance.node.getWorldTransform().data

  const positions = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const o = i * stride + offset
    const x = dv.getFloat32(o, true)
    const y = dv.getFloat32(o + 4, true)
    const z = dv.getFloat32(o + 8, true)
    positions[i * 3] = mat[0] * x + mat[4] * y + mat[8] * z + mat[12]
    positions[i * 3 + 1] = mat[1] * x + mat[5] * y + mat[9] * z + mat[13]
    positions[i * 3 + 2] = mat[2] * x + mat[6] * y + mat[10] * z + mat[14]
  }
  vb.unlock()

  let indices = null
  const ib = mesh.indexBuffer?.[0]
  if (ib) {
    const idxRaw = ib.lock()
    const buf = idxRaw instanceof ArrayBuffer ? idxRaw : idxRaw.buffer
    const off = idxRaw instanceof ArrayBuffer ? 0 : idxRaw.byteOffset
    if (ib.format === pc.INDEXFORMAT_UINT32) {
      indices = new Uint32Array(buf, off, ib.numIndices).slice()
    } else if (ib.format === pc.INDEXFORMAT_UINT16) {
      indices = new Uint16Array(buf, off, ib.numIndices).slice()
    } else {
      indices = new Uint8Array(buf, off, ib.numIndices).slice()
    }
    ib.unlock()
  }
  return { positions, indices }
}
