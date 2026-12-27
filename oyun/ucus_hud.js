

import { clamp, yonBul } from './ucus_rota.js'

export function formatDuration(sec) {
  const s = Math.max(0, sec)
  const m = Math.floor(s / 60)
  const rem = s - m * 60
  const frac = rem.toFixed(1).replace('.', ',')
  return m > 0 ? `${m}:${frac.padStart(4, '0')}` : `${frac} sn`
}


function yolHaritasi(cv, course, bolgeAyar) {
  const N = 320, OLCEK = N / 17, MX = N / 2, MY = N * 0.68
  cv.width = cv.height = N
  const cx = cv.getContext('2d')
  const alan = Object.values(bolgeAyar?.bolgeler || {}).flatMap(b => b?.alanlar_kat || [])
  const line = course.curve.line
  let bekle = 0, yaw = null
  return (fizik, dt) => {
    bekle -= dt
    if (bekle > 0) return false
    bekle = 0.04
    yaw = yaw === null ? fizik.yaw : yaw + Math.atan2(Math.sin(fizik.yaw - yaw), Math.cos(fizik.yaw - yaw)) * 0.4
    const s = Math.sin(yaw), c = Math.cos(yaw)
    cx.setTransform(1, 0, 0, 1, 0, 0)
    cx.clearRect(0, 0, N, N)

    cx.setTransform(-c * OLCEK, -s * OLCEK, s * OLCEK, -c * OLCEK,
      MX + (c * fizik.x - s * fizik.z) * OLCEK, MY + (s * fizik.x + c * fizik.z) * OLCEK)
    cx.fillStyle = 'rgba(214, 222, 230, 0.30)'
    cx.beginPath()
    for (const a of alan) cx.rect(a.x[0], -a.y[1], a.x[1] - a.x[0], a.y[1] - a.y[0])
    cx.fill()
    const i = fizik.ringIdx, h = course.halkalar[i], sonra = course.halkalar[i + 1]
    const y = yonBul(course, fizik.x, fizik.y, fizik.z, i)
    if (!h || !y) return true
    const son = sonra ? sonra.s : h.s
    const ciz = (bas, bit, renk, kalin) => {
      cx.beginPath()
      let ilk = true
      for (const p of line) {
        if (p.s < bas) continue
        if (p.s > bit) break
        if (ilk) { cx.moveTo(p.x, p.z); ilk = false } else cx.lineTo(p.x, p.z)
      }
      cx.strokeStyle = renk; cx.lineWidth = kalin; cx.lineCap = cx.lineJoin = 'round'; cx.stroke()
    }
    ciz(h.s, son, 'rgba(255, 180, 0, 0.38)', 0.3)
    ciz(y.s, h.s, '#ffb400', 0.42)
    cx.beginPath(); cx.arc(h.p[0], h.p[2], 0.62, 0, 7); cx.fillStyle = '#ffb400'; cx.fill()
    cx.beginPath(); cx.arc(h.p[0], h.p[2], 0.3, 0, 7); cx.fillStyle = '#14191f'; cx.fill()
    if (sonra) { cx.beginPath(); cx.arc(sonra.p[0], sonra.p[2], 0.36, 0, 7); cx.fillStyle = 'rgba(255, 180, 0, 0.6)'; cx.fill() }
    cx.setTransform(1, 0, 0, 1, MX, MY)
    cx.beginPath(); cx.moveTo(0, -20); cx.lineTo(14, 15); cx.lineTo(0, 7); cx.lineTo(-14, 15); cx.closePath()
    cx.fillStyle = '#ffffff'; cx.strokeStyle = '#14191f'; cx.lineWidth = 3; cx.stroke(); cx.fill()
    return true
  }
}

export function createFlightHud(opts) {
  const { phone, course, bolgeAyar, onToggleMute, onTogglePause, onRestart, onExit, onTouchInput } = opts

  const root = document.createElement('div')
  root.className = 'taygun-hud'
  root.hidden = true
  root.innerHTML = `<style>
.taygun-hud {
  position: fixed; inset: 0; pointer-events: none; z-index: 25;
  color: #f4f1ea; font: 500 14px/1.45 'Segoe UI', system-ui, -apple-system, sans-serif;
  user-select: none; -webkit-user-select: none;
}
.taygun-hud * { box-sizing: border-box; }
.taygun-hud [hidden] { display: none !important; }

.taygun-hud .ring-pulse {
  position: absolute; inset: 0; pointer-events: none;
  box-shadow: inset 0 0 64px rgba(212, 132, 53, 0.48);
  opacity: 0; transition: opacity 110ms ease-out;
}

.taygun-hud .top {
  position: absolute; top: 14px; left: 16px; right: 16px;
  display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
}
.taygun-hud .status-bar {
  position: absolute; left: 50%; top: 0; transform: translateX(-50%);
  display: flex; align-items: center; gap: 14px;
  padding: 9px 16px; border-radius: 11px;
  background: rgba(18, 23, 29, 0.80); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(244, 241, 234, 0.14);
  font-variant-numeric: tabular-nums;
}
.taygun-hud .status-bar .rings { font-size: 15px; font-weight: 700; color: #e59a4c; white-space: nowrap; }
.taygun-hud .status-bar .clock { font-size: 14px; color: #f4f1ea; white-space: nowrap; }
.taygun-hud .status-bar .sep { width: 1px; height: 15px; background: rgba(244, 241, 234, 0.16); }
.taygun-hud .status-bar .next-lbl {
  font-size: 13px; color: #c7d0d8; white-space: nowrap;
  max-width: 220px; overflow: hidden; text-overflow: ellipsis;
}

.taygun-hud .controls-top { margin-left: auto; display: flex; gap: 8px; pointer-events: auto; }
.taygun-hud .icon-btn {
  padding: 9px 13px; border-radius: 9px;
  background: rgba(18, 23, 29, 0.80); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(244, 241, 234, 0.16);
  color: #f4f1ea; font: 600 13px/1 'Segoe UI', system-ui, -apple-system, sans-serif;
  cursor: pointer; white-space: nowrap;
}
.taygun-hud .icon-btn:hover { background: rgba(28, 36, 46, 0.92); }
.taygun-hud .icon-btn.muted { color: #96a2ae; }


.taygun-hud .takeoff-card {
  position: absolute; left: 22px; bottom: 22px;
  width: min(372px, calc(100vw - 44px));
  padding: 16px 20px; border-radius: 13px;
  background: rgba(18, 23, 29, 0.84); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
  border: 1px solid rgba(244, 241, 234, 0.14);
  pointer-events: auto;
}
.taygun-hud .takeoff-head {
  display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 10px;
}
.taygun-hud .takeoff-title { font-size: 16px; font-weight: 700; color: #f4f1ea; letter-spacing: -0.01em; }
.taygun-hud .takeoff-sub { font-size: 12px; color: #e59a4c; font-weight: 600; }
.taygun-hud .hint-lines {
  margin: 0 0 12px; padding: 0; list-style: none;
  display: flex; flex-direction: column; gap: 5px;
  font-size: 13px; color: #cfd7df;
}
.taygun-hud .hint-lines b { color: #f4f1ea; font-weight: 600; }
.taygun-hud .takeoff-foot {
  font-size: 12.5px; color: #e59a4c; font-weight: 600;
}


.taygun-hud .edge-arrow {
  position: fixed; width: 44px; height: 44px; margin: -22px 0 0 -22px;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  pointer-events: none; z-index: 26;
}
.taygun-hud .edge-arrow svg { width: 24px; height: 24px; display: block; }
.taygun-hud .edge-arrow span {
  margin-top: 2px; padding: 1px 6px; border-radius: 6px;
  background: rgba(18, 23, 29, 0.84); color: #e59a4c;
  font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap;
}


.taygun-hud .yol {
  position: absolute; right: max(18px, env(safe-area-inset-right)); bottom: calc(18px + env(safe-area-inset-bottom));
  width: 178px; height: 178px; pointer-events: none; opacity: 0.94;
}
.taygun-hud .yol canvas {
  display: block; position: static; width: 100%; height: 100%; border-radius: 16px;
  border: 1px solid rgba(244, 241, 234, 0.18); background: rgba(18, 23, 29, 0.62);
}
.taygun-hud .yol span {
  position: absolute; left: 8px; bottom: 7px; padding: 2px 8px; border-radius: 7px;
  background: rgba(18, 23, 29, 0.82); color: #ffc21f;
  font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums;
}
.taygun-hud .yol.tel { width: 104px; height: 104px; bottom: calc(196px + env(safe-area-inset-bottom)); }
@media (max-height: 480px) { .taygun-hud .yol.tel { width: 96px; height: 96px; bottom: calc(162px + env(safe-area-inset-bottom)); } }


.taygun-hud .modal {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  padding: 20px; background: rgba(13, 17, 22, 0.64); pointer-events: auto;
}
.taygun-hud .card {
  width: min(400px, 92vw); padding: 26px 26px 22px; border-radius: 16px;
  background: rgba(18, 23, 29, 0.94); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(244, 241, 234, 0.14);
}
.taygun-hud .card .kicker {
  font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #d48435; font-weight: 700;
}
.taygun-hud .card h2 { margin: 8px 0 6px; font-size: 24px; font-weight: 700; color: #f4f1ea; letter-spacing: -0.02em; }
.taygun-hud .card p { margin: 0 0 18px; font-size: 14px; color: #b8c2cc; }
.taygun-hud .stats {
  display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin-bottom: 20px;
}
.taygun-hud .stat {
  padding: 12px 14px; border-radius: 10px; background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(244, 241, 234, 0.10);
}
.taygun-hud .stat b { display: block; font-size: 20px; font-weight: 700; color: #f4f1ea; font-variant-numeric: tabular-nums; }
.taygun-hud .stat span { font-size: 12px; color: #9aa6b2; }
.taygun-hud .actions { display: flex; flex-wrap: wrap; gap: 10px; }
.taygun-hud .btn {
  flex: 1 1 auto; padding: 11px 18px; border-radius: 10px; border: none; cursor: pointer;
  font: 600 14px/1.2 'Segoe UI', system-ui, -apple-system, sans-serif;
}
.taygun-hud .btn.primary { background: #d48435; color: #14191f; font-weight: 700; }
.taygun-hud .btn.primary:hover { background: #de9042; }
.taygun-hud .btn.ghost {
  background: rgba(255, 255, 255, 0.07); color: #f4f1ea;
  border: 1px solid rgba(244, 241, 234, 0.16);
}
.taygun-hud .btn.ghost:hover { background: rgba(255, 255, 255, 0.14); }


.taygun-hud .touch-layer {
  position: absolute; inset: 0; pointer-events: none;
}
.taygun-hud .pad-steer {
  position: absolute; left: 22px; bottom: 34px; width: 128px; height: 128px;
  border-radius: 50%; background: rgba(18, 23, 29, 0.44);
  border: 1.5px solid rgba(244, 241, 234, 0.26);
  pointer-events: auto; touch-action: none;
}
.taygun-hud .pad-steer .knob {
  position: absolute; left: 50%; top: 50%; width: 46px; height: 46px; margin: -23px 0 0 -23px;
  border-radius: 50%; background: rgba(212, 132, 53, 0.84);
  border: 2px solid #f4f1ea; pointer-events: none;
}
.taygun-hud .pad-steer .lbl {
  position: absolute; left: 0; right: 0; bottom: -22px; text-align: center;
  font-size: 11px; color: rgba(244, 241, 234, 0.82); letter-spacing: 0.04em;
}

.taygun-hud .pad-throttle {
  position: absolute; right: 24px; bottom: 34px; width: 64px; height: 148px;
  border-radius: 34px; background: rgba(18, 23, 29, 0.44);
  border: 1.5px solid rgba(244, 241, 234, 0.26);
  pointer-events: auto; touch-action: none;
}
.taygun-hud .pad-throttle .track-mid {
  position: absolute; left: 14px; right: 14px; top: 50%; height: 1px;
  background: rgba(244, 241, 234, 0.28); pointer-events: none;
}
.taygun-hud .pad-throttle .knob {
  position: absolute; left: 50%; top: 50%; width: 46px; height: 46px; margin: -23px 0 0 -23px;
  border-radius: 50%; background: rgba(212, 132, 53, 0.86);
  border: 2px solid #f4f1ea; pointer-events: none;
}
.taygun-hud .pad-throttle .tag-up, .taygun-hud .pad-throttle .tag-dn {
  position: absolute; left: 0; right: 0; text-align: center;
  font-size: 10px; font-weight: 700; color: rgba(244, 241, 234, 0.76); pointer-events: none;
}
.taygun-hud .pad-throttle .tag-up { top: 8px; }
.taygun-hud .pad-throttle .tag-dn { bottom: 8px; }

@media (max-width: 680px) {
  .taygun-hud .top { top: 10px; left: 10px; right: 10px; gap: 6px; }
  .taygun-hud .status-bar {
    position: static; transform: none;
    padding: 7px 10px; gap: 8px;
  }
  .taygun-hud .status-bar .rings { font-size: 13px; }
  .taygun-hud .status-bar .clock { font-size: 12.5px; }
  .taygun-hud .status-bar .next-lbl, .taygun-hud .status-bar .sep:last-of-type { display: none; }
  .taygun-hud .icon-btn { padding: 7px 9px; font-size: 11.5px; }
  .taygun-hud .takeoff-card {
    left: 12px; right: 12px; top: 54px; bottom: auto; width: auto;
    padding: 12px 14px;
  }
  .taygun-hud .hint-lines { font-size: 12px; gap: 4px; margin-bottom: 8px; }
}
@media (max-height: 480px) {
  .taygun-hud .pad-steer { left: 18px; bottom: 30px; width: 106px; height: 106px; }
  .taygun-hud .pad-throttle { right: 18px; bottom: 26px; width: 56px; height: 122px; }
  .taygun-hud .takeoff-card {
    left: 14px; top: 54px; bottom: auto; width: min(330px, 46vw);
    padding: 10px 13px;
  }
  .taygun-hud .takeoff-title { font-size: 14px; }
  .taygun-hud .hint-lines { font-size: 11.5px; gap: 3px; margin-bottom: 6px; }
  .taygun-hud .takeoff-foot { font-size: 11.5px; }
}
.taygun-hud .top {
  top: max(10px,env(safe-area-inset-top));
  left: max(12px,env(safe-area-inset-left)); right: max(12px,env(safe-area-inset-right));
}
.taygun-hud .pad-steer { left: max(20px, env(safe-area-inset-left)); bottom: calc(30px + env(safe-area-inset-bottom)); }
.taygun-hud .pad-throttle { right: max(20px, env(safe-area-inset-right)); bottom: calc(26px + env(safe-area-inset-bottom)); }
.taygun-hud .takeoff-card { left: max(14px, env(safe-area-inset-left)); }
@media (max-height: 480px) and (max-width: 680px) {
  .taygun-hud .top { padding-left: 84px; }
}
@media (max-width: 680px), (max-height: 480px) {
  .taygun-hud .takeoff-card { top: calc(54px + env(safe-area-inset-top)); }
}
</style>
<div class="ring-pulse"></div>
<div class="top">
  <div class="status-bar">
    <span class="rings">0 / ${course.halkalar.length}</span>
    <div class="sep"></div>
    <span class="clock">0,0 sn</span>
    <div class="sep"></div>
    <span class="next-lbl">${course.etiket}</span>
  </div>
  <div class="controls-top">
    <button type="button" class="icon-btn btn-mute" title="Sesi aç veya kapat (M)">Ses açık</button>
    <button type="button" class="icon-btn btn-pause" title="Duraklat (P)">Duraklat</button>
    <button type="button" class="icon-btn btn-exit" title="Uçuştan çık">Çık</button>
  </div>
</div>

<div class="edge-arrow" hidden>
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 L20 19 L12 15 L4 19 Z" fill="#ffc21f" stroke="#14191f" stroke-width="1.5" stroke-linejoin="round"/></svg>
  <span class="edge-dist">0 m</span>
</div>

<div class="yol"><canvas></canvas><span></span></div>

<div class="takeoff-card">
  <div class="takeoff-head">
    <span class="takeoff-title">TAYGUN · Kalkışa Hazır</span>
    <span class="takeoff-sub">${course.etiket} · ${course.halkalar.length} halka</span>
  </div>
  <ul class="hint-lines"></ul>
  <div class="takeoff-foot"></div>
</div>

<div class="touch-layer" hidden>
  <div class="pad-steer">
    <div class="knob"></div>
    <span class="lbl">Yön ve yükseklik</span>
  </div>
  <div class="pad-throttle">
    <span class="tag-up">GAZ</span>
    <div class="track-mid"></div>
    <div class="knob"></div>
    <span class="tag-dn">YAVAŞ</span>
  </div>
</div>

<div class="modal" hidden><div class="card"></div></div>`

  document.body.append(root)

  const $ = sel => root.querySelector(sel)
  const pulseEl = $('.ring-pulse')
  const ringsEl = $('.rings')
  const clockEl = $('.clock')
  const nextEl = $('.next-lbl')
  const muteBtn = $('.btn-mute')
  const pauseBtn = $('.btn-pause')
  const exitBtn = $('.btn-exit')
  const arrowEl = $('.edge-arrow')
  const arrowSvg = $('.edge-arrow svg')
  const arrowDistEl = $('.edge-dist')
  const takeoffEl = $('.takeoff-card')
  const hintListEl = $('.hint-lines')
  const takeoffFootEl = $('.takeoff-foot')
  const touchLayer = $('.touch-layer')
  const padSteer = $('.pad-steer')
  const steerKnob = $('.pad-steer .knob')
  const padThrottle = $('.pad-throttle')
  const throttleKnob = $('.pad-throttle .knob')
  const modalEl = $('.modal')
  const yolEl = $('.yol')
  const yolYazi = $('.yol span')
  const yolCiz = yolHaritasi($('.yol canvas'), course, bolgeAyar)
  const cardEl = $('.card')

  function populateHints(isPhone) {
    if (isPhone) {
      hintListEl.innerHTML = `
        <li><b>Sol başparmak:</b> sağa-sola dönüş ve yükselme / alçalma</li>
        <li><b>Sağ başparmak:</b> yukarı gaz, aşağı yavaşlama</li>
        <li><b>Denge:</b> parmağını bırakınca uçak yavaşlar ve asılı kalır</li>`
      takeoffFootEl.textContent = 'Sağ kolu yukarı iterek masadan havalan'
    } else {
      hintListEl.innerHTML = `
        <li><b>W / S:</b> gaz ve yavaşlama — bırakınca havada asılı kalır</li>
        <li><b>A / D:</b> sağa ve sola yumuşak dönüş</li>
        <li><b>Boşluk / Shift</b> veya fare: yükselme ve alçalma</li>`
      takeoffFootEl.textContent = 'Masadan havalanmak için W tuşuna bas'
    }
    touchLayer.hidden = !isPhone
    yolEl.classList.toggle('tel', !!isPhone)
  }
  populateHints(phone)

  muteBtn.onclick = () => onToggleMute?.()
  pauseBtn.onclick = () => onTogglePause?.()
  exitBtn.onclick = () => onExit?.()

  const touchState = { donus: 0, dikey: 0, gaz: 0, fren: 0 }
  let steerPtr = null
  let throttlePtr = null

  function emitTouch() {
    onTouchInput?.({ ...touchState })
  }

  function updateSteer(e) {
    const r = padSteer.getBoundingClientRect()
    const cx = r.left + r.width * 0.5
    const cy = r.top + r.height * 0.5
    const maxR = r.width * 0.36
    let dx = e.clientX - cx
    let dy = e.clientY - cy
    const len = Math.hypot(dx, dy)
    if (len > maxR) { dx = (dx / len) * maxR; dy = (dy / len) * maxR }
    steerKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`
    const nx = dx / maxR
    const ny = -dy / maxR
    touchState.donus = Math.abs(nx) < 0.08 ? 0 : nx
    touchState.dikey = Math.abs(ny) < 0.12 ? 0 : ny
    emitTouch()
  }

  function updateThrottle(e) {
    const r = padThrottle.getBoundingClientRect()
    const cy = r.top + r.height * 0.5
    const maxY = r.height * 0.36
    const dy = clamp(e.clientY - cy, -maxY, maxY)
    throttleKnob.style.transform = `translate(0px, ${dy.toFixed(1)}px)`
    const v = -dy / maxY
    touchState.gaz = v > 0.08 ? v : 0
    touchState.fren = v < -0.08 ? -v : 0
    emitTouch()
  }

  padSteer.addEventListener('pointerdown', e => {
    e.stopPropagation()
    try { padSteer.setPointerCapture?.(e.pointerId) } catch {}
    steerPtr = e.pointerId
    updateSteer(e)
  })
  padSteer.addEventListener('pointermove', e => {
    if (e.pointerId !== steerPtr) return
    e.stopPropagation()
    updateSteer(e)
  })
  const clearSteer = e => {
    if (e.pointerId !== steerPtr) return
    steerPtr = null
    steerKnob.style.transform = 'translate(0px, 0px)'
    touchState.donus = 0
    touchState.dikey = 0
    emitTouch()
  }
  padSteer.addEventListener('pointerup', clearSteer)
  padSteer.addEventListener('pointercancel', clearSteer)
  padSteer.addEventListener('lostpointercapture', clearSteer)

  padThrottle.addEventListener('pointerdown', e => {
    e.stopPropagation()
    try { padThrottle.setPointerCapture?.(e.pointerId) } catch {}
    throttlePtr = e.pointerId
    updateThrottle(e)
  })
  padThrottle.addEventListener('pointermove', e => {
    if (e.pointerId !== throttlePtr) return
    e.stopPropagation()
    updateThrottle(e)
  })
  const clearThrottle = e => {
    if (e.pointerId !== throttlePtr) return
    throttlePtr = null
    throttleKnob.style.transform = 'translate(0px, 0px)'
    touchState.gaz = 0
    touchState.fren = 0
    emitTouch()
  }
  padThrottle.addEventListener('pointerup', clearThrottle)
  padThrottle.addEventListener('pointercancel', clearThrottle)
  padThrottle.addEventListener('lostpointercapture', clearThrottle)

  function resetTouch() {
    clearSteer({ pointerId: steerPtr })
    clearThrottle({ pointerId: throttlePtr })
  }
  window.addEventListener('blur', resetTouch)
  document.addEventListener('visibilitychange', resetTouch)
  let pulseTimer = 0
  const screenVec = new pc.Vec3()
  const worldVec = new pc.Vec3()

  function updateEdgeArrow(cameraComp, fizik, nextRing) {
    if (!nextRing || fizik.done || !modalEl.hidden) {
      arrowEl.hidden = true
      return
    }
    const w = window.innerWidth
    const h = window.innerHeight
    worldVec.set(nextRing.p[0], nextRing.p[1], nextRing.p[2])
    cameraComp.worldToScreen(worldVec, screenVec)

    const camEnt = cameraComp.entity
    const cp = camEnt.getPosition()
    const fwd = camEnt.forward
    const dx = nextRing.p[0] - cp.x
    const dy = nextRing.p[1] - cp.y
    const dz = nextRing.p[2] - cp.z
    const dist = Math.hypot(dx, dy, dz)
    const inFront = dx * fwd.x + dy * fwd.y + dz * fwd.z > 0.1

    const pad = 42
    const onScreen = inFront && screenVec.x >= pad && screenVec.x <= w - pad && screenVec.y >= pad && screenVec.y <= h - pad
    if (onScreen) {
      arrowEl.hidden = true
      return
    }

    let sx = screenVec.x - w * 0.5
    let sy = screenVec.y - h * 0.5
    if (!inFront) {
      sx = -sx
      sy = -sy
      if (Math.hypot(sx, sy) < 1) { sx = 0; sy = 1 }
    }
    const ang = Math.atan2(sy, sx)
    const rx = (w * 0.5) - 38
    const ry = (h * 0.5) - 54
    const cosA = Math.cos(ang), sinA = Math.sin(ang)
    const tx = Math.abs(cosA) > 1e-4 ? rx / Math.abs(cosA) : 1e6
    const ty = Math.abs(sinA) > 1e-4 ? ry / Math.abs(sinA) : 1e6
    const t = Math.min(tx, ty)
    let ex = w * 0.5 + cosA * t
    const ey = h * 0.5 + sinA * t

    if (!yolEl.hidden) {
      const r = yolEl.getBoundingClientRect()
      if (ex > r.left - 26 && ey > r.top - 26 && ey < r.bottom + 26) ex = r.left - 30
    }

    arrowEl.hidden = false
    arrowEl.style.left = `${ex.toFixed(0)}px`
    arrowEl.style.top = `${ey.toFixed(0)}px`
    arrowSvg.style.transform = `rotate(${(ang * 180 / Math.PI + 90).toFixed(1)}deg)`
    arrowDistEl.textContent = `${Math.round(dist)} m`
  }

  return {
    root,
    show() {
      root.hidden = false

      const hasMenu = opts.menu
      exitBtn.hidden = hasMenu
    },
    destroy() {
      window.removeEventListener('blur', resetTouch)
      document.removeEventListener('visibilitychange', resetTouch)
      root.remove()
    },
    hide() { resetTouch(); root.hidden = true; modalEl.hidden = true; arrowEl.hidden = true },
    setMuted(m) {
      muteBtn.textContent = m ? 'Ses kapalı' : 'Ses açık'
      muteBtn.classList.toggle('muted', m)
    },
    setTouchVisible(v) {
      populateHints(!!v)
    },
    flashRing() {
      pulseTimer = 0.24
      pulseEl.style.opacity = '1'
    },
    showPause(fizik) {
      resetTouch()
      modalEl.hidden = false
      arrowEl.hidden = true
      const backLabel = opts.menu ? 'Menüye dön' : 'Gezintiye dön'
      cardEl.innerHTML = `
        <div class="kicker">TAYGUN UÇUŞU</div>
        <h2>Duraklatıldı</h2>
        <p>${fizik.passedCount} / ${course.halkalar.length} halka · ${formatDuration(fizik.elapsed)}</p>
        <div class="actions">
          <button type="button" class="btn primary" data-act="resume">Devam et</button>
          <button type="button" class="btn ghost" data-act="restart">Baştan başla</button>
          <button type="button" class="btn ghost" data-act="exit">${backLabel}</button>
        </div>`
      cardEl.querySelector('[data-act="resume"]').onclick = () => onTogglePause?.()
      cardEl.querySelector('[data-act="restart"]').onclick = () => onRestart?.()
      cardEl.querySelector('[data-act="exit"]').onclick = () => onExit?.()
    },
    showFinish(fizik) {
      modalEl.hidden = false
      arrowEl.hidden = true
      takeoffEl.hidden = true
      const backLabel = opts.menu ? 'Menüye dön' : 'Gezintiye dön'
      cardEl.innerHTML = `
        <div class="kicker">${course.etiket}</div>
        <h2>Uçuş Tamamlandı</h2>
        <p>${course.tamMi ? 'Tüm 3. kat rotası tamamlandı.' : 'Açık bölge turu tamamlandı.'}</p>
        <div class="stats">
          <div class="stat"><b>${formatDuration(fizik.elapsed)}</b><span>Süre</span></div>
          <div class="stat"><b>${fizik.passedCount} / ${course.halkalar.length}</b><span>Halka</span></div>
        </div>
        <div class="actions">
          <button type="button" class="btn primary" data-act="restart">Yeniden oyna</button>
          <button type="button" class="btn ghost" data-act="exit">${backLabel}</button>
        </div>`
      cardEl.querySelector('[data-act="restart"]').onclick = () => onRestart?.()
      cardEl.querySelector('[data-act="exit"]').onclick = () => onExit?.()
    },
    hideModal() {
      modalEl.hidden = true
    },
    update(fizik, cameraComp, dt, hideTakeoff = false) {
      if (pulseTimer > 0) {
        pulseTimer = Math.max(0, pulseTimer - dt)
        if (pulseTimer <= 0) pulseEl.style.opacity = '0'
      }
      ringsEl.textContent = `${fizik.passedCount} / ${course.halkalar.length}`
      clockEl.textContent = formatDuration(fizik.elapsed)
      const nextRing = course.halkalar[fizik.ringIdx]
      nextEl.textContent = nextRing ? `${nextRing.no}. ${nextRing.ad}` : 'Tamamlandı'

      const showTakeoff = !hideTakeoff && modalEl.hidden && (fizik.onTable || fizik.elapsed < 2.8)
      takeoffEl.hidden = !showTakeoff

      updateEdgeArrow(cameraComp, fizik, nextRing)
      yolEl.hidden = hideTakeoff || !nextRing || !modalEl.hidden
      if (!yolEl.hidden && yolCiz(fizik, dt)) {
        const m = Math.hypot(nextRing.p[0] - fizik.x, nextRing.p[1] - fizik.y, nextRing.p[2] - fizik.z)
        yolYazi.textContent = `${Math.round(m)} m`
      }
    },
    destroy() {
      root.remove()
    }
  }
}
