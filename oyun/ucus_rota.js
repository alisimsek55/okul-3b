

export function clamp(v, lo = -1, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v
}

export function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a))
}


export function resolveFlightConfig(cfg, presetName = null) {
  const his = cfg?.his
  const ayarlar = his?.ayarlar || {}
  const requested = presetName && ayarlar[presetName] ? presetName : null
  const activeKey = requested || (his?.varsayilan && ayarlar[his.varsayilan] ? his.varsayilan : null)
  const preset = activeKey ? ayarlar[activeKey] : null
  return {
    ...cfg,
    etkinHis: activeKey || 'varsayilan',
    fizik: {
      ...(cfg.fizik || {}),
      ...(preset?.fizik || {})
    },
    kamera: {
      ...(cfg.kamera || {}),
      ...(preset?.kamera || {})
    }
  }
}


export function buildCurve(points, samplesPerSeg = 32) {
  const line = []
  let length = 0
  let last = null
  const n = points.length
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[Math.max(i - 1, 0)]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[Math.min(i + 2, n - 1)]
    const j0 = i > 0 ? 1 : 0
    for (let j = j0; j <= samplesPerSeg; j++) {
      const t = j / samplesPerSeg
      const t2 = t * t
      const t3 = t2 * t
      const x = 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
      const y = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
      const z = 0.5 * (2 * p1[2] + (-p0[2] + p2[2]) * t + (2 * p0[2] - 5 * p1[2] + 4 * p2[2] - p3[2]) * t2 + (-p0[2] + 3 * p1[2] - 3 * p2[2] + p3[2]) * t3)
      if (last) length += Math.hypot(x - last[0], y - last[1], z - last[2])
      line.push({ s: length, x, y, z })
      last = [x, y, z]
    }
  }

  function posAt(s) {
    const sc = clamp(s, 0, length)
    let lo = 0, hi = line.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (line[mid].s < sc) lo = mid
      else hi = mid
    }
    const a = line[lo], b = line[hi]
    const span = b.s - a.s
    const t = span > 1e-9 ? (sc - a.s) / span : 0
    return [
      a.x + (b.x - a.x) * t,
      a.y + (b.y - a.y) * t,
      a.z + (b.z - a.z) * t
    ]
  }

  function frameAt(s) {
    const p = posAt(s)
    const a = posAt(s - 0.25)
    const b = posAt(s + 0.25)
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]
    const horiz = Math.hypot(dx, dz) || 1e-6
    return {
      x: p[0], y: p[1], z: p[2],
      yaw: Math.atan2(dx, dz),
      pitch: Math.atan2(dy, horiz),
      tx: dx / horiz, tz: dz / horiz
    }
  }

  function sampleEvery(step = 0.45) {
    const pts = []
    for (let s = 0; s <= length; s += step) pts.push(posAt(s))
    return pts
  }

  return { length, line, posAt, frameAt, sampleEvery }
}


export function pointInOpenFlightArea(x, z, bolgeAyar, galeriUstu = []) {
  if (!bolgeAyar || !bolgeAyar.bolgeler) return true
  const etkin = Array.isArray(bolgeAyar.etkin_bolgeler) && bolgeAyar.etkin_bolgeler.length
    ? bolgeAyar.etkin_bolgeler
    : Object.keys(bolgeAyar.bolgeler)
  const etkinSet = new Set(etkin)
  const kx = x
  const ky = -z

  for (const ad of etkin) {
    const reg = bolgeAyar.bolgeler[ad]
    if (!reg) continue
    if (Array.isArray(reg.alanlar_kat) && reg.alanlar_kat.length) {
      for (const r of reg.alanlar_kat) {
        if (kx >= r.x[0] - 0.25 && kx <= r.x[1] + 0.25 && ky >= r.y[0] - 0.25 && ky <= r.y[1] + 0.25) {
          return true
        }
      }
    } else if (Array.isArray(reg.sinir_kat) && reg.sinir_kat.length >= 4) {
      const [sx0, sx1, sy0, sy1] = reg.sinir_kat
      if (kx >= sx0 && kx <= sx1 && ky >= sy0 && ky <= sy1) return true
    }
  }

  for (const g of galeriUstu) {
    if (etkinSet.has(g.bolge)) {
      if (kx >= g.x[0] - 0.25 && kx <= g.x[1] + 0.25 && ky >= g.y[0] - 0.25 && ky <= g.y[1] + 0.25) {
        return true
      }
    }
  }
  return false
}


export function selectActiveCourse(cfg, bolgeAyar = null, forceFull = false) {
  const galeriUstu = cfg.galeriUstu || []
  const tam = cfg.rota
  let allOpen = forceFull || !bolgeAyar

  if (!allOpen && bolgeAyar) {
    allOpen = tam.halkalar.every(h => pointInOpenFlightArea(h.p[0], h.p[2], bolgeAyar, galeriUstu))
  }

  const chosen = allOpen ? tam : (cfg.acikTur || tam)
  const isFull = allOpen
  const curve = buildCurve(chosen.noktalar, 36)

  const halkalar = chosen.halkalar.map((h, idx) => {
    const nx = Math.sin(h.yaw)
    const nz = Math.cos(h.yaw)
    return {
      ...h,
      index: idx,
      nx,
      nz,
      r: h.cap * 0.5,
      gecildi: false
    }
  })

  return {
    tamMi: isFull,
    etiket: isFull ? '3. Kat Tam Turu' : 'Açık Bölge Turu',
    uzunluk: curve.length,
    curve,
    noktalar: chosen.noktalar,
    halkalar,
    galeriUstu
  }
}


export function yonBul(course, x, y, z, ringIdx) {
  const ring = course.halkalar[ringIdx]
  if (!ring) return null
  const line = course.curve.line
  const s0 = ringIdx > 0 ? course.halkalar[ringIdx - 1].s - 1 : 0
  let yakin = null, d2 = Infinity
  for (const p of line) {
    if (p.s < s0) continue
    if (p.s > ring.s) break
    const d = (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2
    if (d < d2) { d2 = d; yakin = p }
  }
  const mesafe = Math.hypot(ring.p[0] - x, ring.p[1] - y, ring.p[2] - z)
  const ileri = yakin ? yakin.s + (d2 > 2.25 ? 0.8 : 1.9) : ring.s
  const hedef = mesafe < 1.6 || ileri >= ring.s - 0.4 ? ring.p : course.curve.posAt(ileri)
  return { hedef, mesafe, s: yakin ? yakin.s : ring.s }
}


export function checkRingCross(prevPos, currPos, ring, planeMargin = 0.14) {
  const dx0 = prevPos[0] - ring.p[0]
  const dy0 = prevPos[1] - ring.p[1]
  const dz0 = prevPos[2] - ring.p[2]
  const dx1 = currPos[0] - ring.p[0]
  const dy1 = currPos[1] - ring.p[1]
  const dz1 = currPos[2] - ring.p[2]

  const d0 = dx0 * ring.nx + dz0 * ring.nz
  const d1 = dx1 * ring.nx + dz1 * ring.nz

  if ((d0 <= 0 && d1 >= 0) || (d0 >= 0 && d1 <= 0)) {
    const denom = d1 - d0
    const t = Math.abs(denom) > 1e-6 ? clamp(-d0 / denom, 0, 1) : 0.5
    const ix = dx0 + (dx1 - dx0) * t
    const iy = dy0 + (dy1 - dy0) * t
    const iz = dz0 + (dz1 - dz0) * t

    const axial = ix * ring.nx + iz * ring.nz
    const rx = ix - axial * ring.nx
    const rz = iz - axial * ring.nz
    const dist = Math.hypot(rx, iy, rz)
    return dist <= ring.r + planeMargin
  }

  if (Math.abs(d1) < 0.14) {
    const rx = dx1 - d1 * ring.nx
    const rz = dz1 - d1 * ring.nz
    return Math.hypot(rx, dy1, rz) <= ring.r + planeMargin * 0.65
  }
  return false
}
