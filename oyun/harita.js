

const NS = 'http://www.w3.org/2000/svg'

function svgEl(tag, attrs = {}, parent = null) {
  const n = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v))
  if (parent) parent.appendChild(n)
  return n
}

export function createMap(host, data, kit, { onToggle, onTeleport, onLockedNotice } = {}) {
  const h = data.harita
  const [minX, minY, maxX, maxY] = h.sinir
  const spanX = maxX - minX
  const spanY = maxY - minY
  const pad = 1.0
  const vbW = spanX + pad * 2
  const vbH = spanY + pad * 2
  const px = x => +(x - minX + pad).toFixed(2)
  const py = y => +(maxY - y + pad).toFixed(2)
  const invX = vx => vx - pad + minX
  const invY = vy => maxY - (vy - pad)

  const isOpenKat = (kx, ky) => {
    if (!kit?.bolge?.icindeMi) return true
    return !!kit.bolge.icindeMi(kx, -ky)
  }

  const wrap = document.createElement('div')
  wrap.className = 'p-map-wrap'
  wrap.setAttribute('role', 'button')
  wrap.setAttribute('tabindex', '0')
  wrap.setAttribute('aria-label', '3. kat haritasını aç')
  wrap.innerHTML = `
    <div class="p-map-head">
      <div>
        <div class="p-map-kicker">3. KAT PLANI</div>
        <div class="p-map-title">Harita ve Işınlanma</div>
      </div>
      <button type="button" class="p-map-close" aria-label="Haritayı kapat">×</button>
    </div>
    <div class="p-map-body">
      <div class="p-map-stage"></div>
      <div class="p-map-side">
        <div class="p-map-side-lbl">Açık Bölgeler · Işınlan</div>
        <div class="p-map-rooms"></div>
        <div class="p-map-legend">
          <span><i class="p-lg p-lg-me"></i>Sen</span>
          <span><i class="p-lg p-lg-vis"></i>Gezilen</span>
          <span><i class="p-lg p-lg-post"></i>Afiş</span>
        </div>
        <div class="p-map-note">Açık alanlara dokunarak ışınlanabilirsin.</div>
      </div>
    </div>
    <div class="p-map-foot">
      <span class="p-map-loc">Giriş Holü</span>
      <span class="p-map-hint">${kit.phone ? 'Büyüt' : 'M'}</span>
    </div>`

  const backdrop = document.createElement('div')
  backdrop.className = 'p-map-backdrop'
  backdrop.hidden = true
  host.appendChild(backdrop)
  host.appendChild(wrap)

  const stage = wrap.querySelector('.p-map-stage')
  const roomsBox = wrap.querySelector('.p-map-rooms')
  const locEl = wrap.querySelector('.p-map-loc')
  const hintEl = wrap.querySelector('.p-map-hint')
  const noteEl = wrap.querySelector('.p-map-note')
  const closeBtn = wrap.querySelector('.p-map-close')

  const svg = svgEl('svg', {
    viewBox: `0 0 ${vbW.toFixed(2)} ${vbH.toFixed(2)}`,
    class: 'p-map-svg',
    role: 'img',
    'aria-label': '3. kat planı'
  }, stage)

  const defs = svgEl('defs', {}, svg)
  const coneGrad = svgEl('radialGradient', { id: 'pConeGrad', cx: '50%', cy: '100%', r: '100%' }, defs)
  svgEl('stop', { offset: '0%', 'stop-color': '#f4f1ea', 'stop-opacity': '0.42' }, coneGrad)
  svgEl('stop', { offset: '100%', 'stop-color': '#f4f1ea', 'stop-opacity': '0' }, coneGrad)

  const binaPts = h.bina.map(([x, y]) => `${px(x)},${py(y)}`).join(' ')
  svgEl('polygon', { points: binaPts, class: 'pm-shell' }, svg)

  const gBlocks = svgEl('g', { class: 'pm-blocks' }, svg)
  for (const [x0, y0, x1, y1] of h.bloklar) {
    svgEl('rect', {
      x: px(x0), y: py(y1),
      width: +(x1 - x0).toFixed(2), height: +(y1 - y0).toFixed(2),
      rx: 0.3
    }, gBlocks)
  }

  const gCorr = svgEl('g', { class: 'pm-corridors' }, svg)
  for (const [x0, y0, x1, y1] of h.koridorlar) {
    const cx = (x0 + x1) * 0.5
    const cy = (y0 + y1) * 0.5
    const open = isOpenKat(cx, cy) || isOpenKat(x0 + 0.5, y0 + 0.5) || isOpenKat(x1 - 0.5, y1 - 0.5)
    svgEl('rect', {
      x: px(x0), y: py(y1),
      width: +(x1 - x0).toFixed(2), height: +(y1 - y0).toFixed(2),
      rx: 0.2,
      class: open ? 'pm-corr-open' : 'pm-corr-closed'
    }, gCorr)
  }

  const gOpenAreas = svgEl('g', { class: 'pm-open-areas' }, svg)
  const bolgeAyar = kit?.bolge?.ayar
  const activeRegionNames = kit?.bolge?.etkin || []
  for (const rName of activeRegionNames) {
    const reg = bolgeAyar?.bolgeler?.[rName]
    if (!reg?.alanlar_kat) continue
    for (const a of reg.alanlar_kat) {
      svgEl('rect', {
        x: px(a.x[0]), y: py(a.y[1]),
        width: +(a.x[1] - a.x[0]).toFixed(2),
        height: +(a.y[1] - a.y[0]).toFixed(2),
        rx: 0.18,
        class: 'pm-walkable'
      }, gOpenAreas)
    }
  }

  const gRooms = svgEl('g', { class: 'pm-rooms' }, svg)
  const roomPolys = new Map()
  for (const r of h.odalar) {
    const open = isOpenKat(r.merkez[0], r.merkez[1])
    const pts = r.poligon.map(([x, y]) => `${px(x)},${py(y)}`).join(' ')
    const poly = svgEl('polygon', {
      points: pts,
      class: `pm-room ${open ? 'is-open' : 'is-closed'}`,
      'data-oda': r.id
    }, gRooms)
    roomPolys.set(r.id, poly)
    const tx = svgEl('text', {
      x: px(r.merkez[0]), y: py(r.merkez[1]),
      class: `pm-room-lbl ${open ? '' : 'is-closed'}`,
      'text-anchor': 'middle', 'dominant-baseline': 'central'
    }, gRooms)
    tx.textContent = r.ad
  }

  const gVisited = svgEl('g', { class: 'pm-visited' }, svg)
  const areaRects = new Map()
  for (const [id, o] of Object.entries(data.odalar || {})) {
    if (roomPolys.has(id) || !o.kutuKat) continue
    const [x0, y0, x1, y1] = o.kutuKat
    const rect = svgEl('rect', {
      x: px(x0), y: py(y1),
      width: +(x1 - x0).toFixed(2),
      height: +(y1 - y0).toFixed(2),
      rx: 0.25,
      class: 'pm-area-vis'
    }, gVisited)
    rect.style.display = 'none'
    areaRects.set(id, rect)
  }

  const gGal = svgEl('g', { class: 'pm-galleries' }, svg)
  for (const g of h.galeriler) {
    const [x0, y0, x1, y1] = g.kutu
    svgEl('rect', {
      x: px(x0), y: py(y1),
      width: +(x1 - x0).toFixed(2), height: +(y1 - y0).toFixed(2),
      rx: 0.25, class: 'pm-gal'
    }, gGal)
    const cx = px(g.etiketYer ? g.etiketYer[0] : (x0 + x1) / 2)
    const cy = py(g.etiketYer ? g.etiketYer[1] : (y0 + y1) / 2)
    const tx = svgEl('text', {
      x: cx, y: cy, class: 'pm-sub-lbl',
      'text-anchor': 'middle', 'dominant-baseline': 'central',
      ...(g.dikey ? { transform: `rotate(-90 ${cx} ${cy})` } : {})
    }, gGal)
    tx.textContent = g.ad
  }

  if (h.merdiven) {
    const [x0, y0, x1, y1] = h.merdiven
    const gSt = svgEl('g', { class: 'pm-stairs' }, svg)
    svgEl('rect', {
      x: px(x0), y: py(y1),
      width: +(x1 - x0).toFixed(2), height: +(y1 - y0).toFixed(2),
      class: 'pm-stair-bg'
    }, gSt)
    for (let ys = y0 + 1; ys < y1; ys += 1.3) {
      svgEl('line', { x1: px(x0), y1: py(ys), x2: px(x1), y2: py(ys), class: 'pm-stair-step' }, gSt)
    }
  }

  const gLbl = svgEl('g', { class: 'pm-area-lbls' }, svg)
  for (const lb of h.etiketler || []) {
    const lx = px(lb.yer[0]), ly = py(lb.yer[1])
    const tx = svgEl('text', {
      x: lx, y: ly, class: 'pm-area-lbl',
      'text-anchor': 'middle', 'dominant-baseline': 'central',
      ...(lb.dikey ? { transform: `rotate(-90 ${lx} ${ly})` } : {})
    }, gLbl)
    tx.textContent = lb.ad
  }

  const hintGroup = svgEl('g', { class: 'pm-hint-zone' }, svg)
  hintGroup.style.display = 'none'
  const hintRingOuter = svgEl('circle', { r: 3.0, class: 'pm-hint-outer' }, hintGroup)
  const hintRingInner = svgEl('circle', { r: 1.5, class: 'pm-hint-inner' }, hintGroup)

  const gFound = svgEl('g', { class: 'pm-found' }, svg)
  const markerMap = new Map()
  for (const p of data.posterler || []) {
    const sx = px(p.yer[0]), sy = py(-p.yer[2])
    const grp = svgEl('g', { class: 'pm-mark', transform: `translate(${sx} ${sy})` }, gFound)
    grp.style.display = 'none'
    svgEl('circle', { r: 1.45, class: 'pm-mark-ring' }, grp)
    svgEl('circle', { r: 0.78, class: 'pm-mark-dot' }, grp)
    const num = svgEl('text', {
      y: 0.05, class: 'pm-mark-num',
      'text-anchor': 'middle', 'dominant-baseline': 'central'
    }, grp)
    num.textContent = String(p.no)
    markerMap.set(p.id, grp)
  }

  const player = svgEl('g', { class: 'pm-player' }, svg)
  svgEl('path', { d: 'M 0 0 L -2.5 -5.8 A 6.3 6.3 0 0 1 2.5 -5.8 Z', fill: 'url(#pConeGrad)' }, player)
  svgEl('circle', { r: 1.15, class: 'pm-me-halo' }, player)
  svgEl('polygon', { points: '0,-1.55 1.05,1.05 0,0.48 -1.05,1.05', class: 'pm-me-arrow' }, player)

  const roomBtns = new Map()
  const orderedRooms = Object.entries(data.odalar || {})
  const openRooms = []
  const closedRooms = []
  for (const [id, o] of orderedRooms) {
    const mk = o.merkezKat || [o.kamera[0], -o.kamera[2]]
    const open = isOpenKat(o.kamera[0], -o.kamera[2]) || isOpenKat(mk[0], mk[1])
    if (open) openRooms.push([id, o])
    else closedRooms.push([id, o])
  }

  for (const [id, o] of openRooms) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'p-room-chip is-open'
    btn.innerHTML = `<span class="p-rc-dot"></span><span class="p-rc-name">${o.ad}</span><span class="p-rc-tag">Git</span>`
    btn.addEventListener('click', e => {
      e.stopPropagation()
      onTeleport?.(o.kamera, o.ad)
      setExpanded(false)
    })
    roomsBox.appendChild(btn)
    roomBtns.set(id, btn)
  }
  if (closedRooms.length) {
    const sep = document.createElement('div')
    sep.className = 'p-map-side-lbl p-map-side-sub'
    sep.textContent = 'Kapalı Bölümler'
    roomsBox.appendChild(sep)
    for (const [id, o] of closedRooms) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'p-room-chip is-closed'
      btn.innerHTML = `<span class="p-rc-dot"></span><span class="p-rc-name">${o.ad}</span><span class="p-rc-tag">Yakında</span>`
      btn.addEventListener('click', e => {
        e.stopPropagation()
        showNote(`${o.ad} şu an kapalı.`)
        onLockedNotice?.(o.ad)
      })
      roomsBox.appendChild(btn)
      roomBtns.set(id, btn)
    }
  }

  let noteTimer = null
  function showNote(msg) {
    noteEl.textContent = msg
    noteEl.classList.add('is-alert')
    clearTimeout(noteTimer)
    noteTimer = setTimeout(() => {
      noteEl.textContent = 'Açık alanlara dokunarak ışınlanabilirsin.'
      noteEl.classList.remove('is-alert')
    }, 2600)
  }

  let expanded = false
  function setExpanded(next) {
    expanded = !!next
    wrap.classList.toggle('is-expanded', expanded)
    backdrop.hidden = !expanded
    onToggle?.(expanded)
  }



  const ADIM = 0.15
  let katTam = !kit.katHazir
  kit.katHazir?.then?.(() => { katTam = true })
  let ulasilir = null
  function ulasilanYerler() {
    if (ulasilir) return ulasilir
    const L = new Map(), kuyruk = []
    const dene = (i, j) => {
      const k = i * 4096 + j
      if (L.has(k)) return
      const x = minX + i * ADIM, z = -(minY + j * ADIM)
      const ok = i >= 0 && j >= 0 && j < 4096 && kit.serbest(x, z)
      L.set(k, ok)
      if (ok) kuyruk.push([i, j])
    }
    for (const o of Object.values(data.odalar)) {
      if (!o.kamera) continue
      const i = Math.round((o.kamera[0] - minX) / ADIM), j = Math.round((-o.kamera[2] - minY) / ADIM)
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) dene(i + a, j + b)
    }
    for (let n = 0; n < kuyruk.length; n++) {
      const [i, j] = kuyruk[n]
      dene(i + 1, j); dene(i - 1, j); dene(i, j + 1); dene(i, j - 1)
    }
    const yer = kuyruk.map(([i, j]) => [minX + i * ADIM, -(minY + j * ADIM)])
    if (katTam) ulasilir = yer
    return yer
  }

  function findSafeNear(wx, wz) {
    let en = null, d2 = 1.6 * 1.6
    for (const y of ulasilanYerler()) {
      const d = (y[0] - wx) ** 2 + (y[1] - wz) ** 2
      if (d < d2) { d2 = d; en = y }
    }
    return en
  }

  
  function acikYon(x, z, yaw) {
    const uzak = a => {
      const r = a * Math.PI / 180, dx = -Math.sin(r), dz = -Math.cos(r)
      let d = 0
      while (d < 10 && kit.serbest(x + dx * (d + ADIM), z + dz * (d + ADIM))) d += ADIM
      return d
    }
    if (uzak(yaw) >= 2.5) return yaw
    let en = yaw, puan = -1
    for (let a = 0; a < 360; a += 10) {
      const p = Math.min(uzak(a), uzak(a - 8) + 1, uzak(a + 8) + 1)
      if (p > puan) { puan = p; en = a }
    }
    return en
  }

  svg.addEventListener('click', e => {
    if (!expanded) return
    e.stopPropagation()
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const ctm = svg.getScreenCTM()
    if (!ctm) return
    const local = pt.matrixTransform(ctm.inverse())
    const kx = invX(local.x)
    const ky = invY(local.y)
    const wx = kx
    const wz = -ky

    if (!isOpenKat(kx, ky)) {
      showNote('Burası kapalı. Açık renkli alanlardan birini seç.')
      onLockedNotice?.('Kapalı bölüm')
      return
    }
    const safe = findSafeNear(wx, wz)
    if (!safe) {
      showNote('Bu noktaya ışınlanılamıyor, koridor veya oda seç.')
      return
    }
    const fy = kit.yukseklik(safe[0], safe[1])
    const [, , , curYaw] = kit.pose()
    onTeleport?.([safe[0], fy + 1.65, safe[1], acikYon(safe[0], safe[1], curYaw), -2], detectRoomName(safe[0], safe[1]) || '3. Kat')
    setExpanded(false)
  })

  function detectRoomId(wx, wz) {
    const kx = wx, ky = -wz
    for (const [id, o] of Object.entries(data.odalar || {})) {
      if (!o.kutuKat) continue
      const [x0, y0, x1, y1] = o.kutuKat
      if (kx >= x0 && kx <= x1 && ky >= y0 && ky <= y1) return id
    }
    return null
  }

  function detectRoomName(wx, wz) {
    const id = detectRoomId(wx, wz)
    return id ? data.odalar[id].ad : null
  }

  wrap.addEventListener('pointerdown', e => e.stopPropagation())
  wrap.addEventListener('click', e => {
    e.stopPropagation()
    if (e.target === closeBtn) { setExpanded(false); return }
    if (!expanded) setExpanded(true)
  })
  wrap.addEventListener('keydown', e => {
    if (!expanded && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      e.stopPropagation()
      setExpanded(true)
    }
  })
  backdrop.addEventListener('pointerdown', e => e.stopPropagation())
  backdrop.addEventListener('click', e => {
    e.stopPropagation()
    setExpanded(false)
  })

  let lastRoomId = null
  let lastX = NaN, lastZ = NaN, lastYaw = NaN

  return {
    update(x, z, yawDeg) {
      if (!Number.isFinite(lastX) || Math.abs(x - lastX) > 0.015 || Math.abs(z - lastZ) > 0.015 || Math.abs(yawDeg - lastYaw) > 0.4) {
        lastX = x; lastZ = z; lastYaw = yawDeg
        const mx = px(x), my = py(-z)
        const rot = -yawDeg
        player.setAttribute('transform', `translate(${mx.toFixed(2)} ${my.toFixed(2)}) rotate(${rot.toFixed(1)})`)
      }

      const rid = detectRoomId(x, z)
      if (rid !== lastRoomId) {
        lastRoomId = rid
        locEl.textContent = rid ? data.odalar[rid].ad : '3. Kat'
        for (const [id, btn] of roomBtns) {
          btn.classList.toggle('is-here', id === rid)
        }
      }
      return rid
    },
    setVisited(visitedSet) {
      for (const [id, poly] of roomPolys) {
        poly.classList.toggle('is-visited', visitedSet.has(id))
      }
      for (const [id, rect] of areaRects) {
        rect.style.display = visitedSet.has(id) ? '' : 'none'
      }
      for (const [id, btn] of roomBtns) {
        btn.classList.toggle('is-visited', visitedSet.has(id))
      }
    },
    setFound(foundSet) {
      for (const [id, grp] of markerMap) {
        grp.style.display = foundSet.has(id) ? '' : 'none'
      }
    },
    setHintRegion(region) {
      if (!region) {
        hintGroup.style.display = 'none'
        return
      }
      const [kx, ky, r] = region
      hintGroup.setAttribute('transform', `translate(${px(kx)} ${py(ky)})`)
      hintRingOuter.setAttribute('r', String(r || 3.0))
      hintRingInner.setAttribute('r', String((r || 3.0) * 0.45))
      hintGroup.style.display = ''
    },
    setVisible(v) {
      wrap.hidden = !v
      if (!v && expanded) setExpanded(false)
    },
    ulasilanYerler,
    findSafeNear,
    isExpanded: () => expanded,
    setExpanded,
    toggle: () => setExpanded(!expanded),
    openRoomIds: openRooms.map(([id]) => id),
    element: wrap
  }
}
