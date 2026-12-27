

import { clamp, selectActiveCourse, resolveFlightConfig } from './ucus_rota.js'
import { UcusCarpisma, UcusFizik, UcusKamera } from './ucus_fizik.js'
import { UcusSes, buildFlightScene } from './ucus_sahne.js'
import { createFlightHud } from './ucus_hud.js'

import { indir } from '../bolge_coz.js'

export async function kur(kit) {
  await kit.hazir
  await kit.katHazir
  const { app, camera, canvas, q } = kit

  const cfgUrl = new URL('./ucus.json', import.meta.url).href
  const rawCfg = JSON.parse(new TextDecoder().decode(await indir(cfgUrl, { deneme: 4 })))
  let cfg = resolveFlightConfig(rawCfg, q?.get('his'))

  const bolgeAyar = kit.bolge?.ayar || null
  const forceFull = false
  const course = selectActiveCourse(cfg, bolgeAyar, forceFull)

  const carpisma = new UcusCarpisma(kit.phone)
  carpisma.buildFromScene(app.root, bolgeAyar, cfg.galeriUstu || [])

  const fizik = new UcusFizik(cfg, course, carpisma)
  const kamera = new UcusKamera(cfg, carpisma)
  const recordMode = false
  const isPhone = kit.phone || q?.get('telefon') === '1'

  const ses = new UcusSes(recordMode || q?.get('sessiz') === '1')
  const sahne = await buildFlightScene(kit, cfg, course, carpisma)
  sahne.root.enabled = false
  await sahne.isit()

  let active = false
  let paused = false
  let acc = 0
  let savedWalkPose = null
  let savedWalkHudHidden = false

  const keys = new Set()
  let touchInput = { gaz: 0, fren: 0, donus: 0, dikey: 0 }
  let mouseVert = 0
  let mouseLastMove = 0

  const hud = createFlightHud({
    phone: isPhone,
    menu: !!kit.oyun?.menuAc,
    course,
    bolgeAyar,
    onToggleMute() {
      ses.setMuted(!ses.muted)
      if (!ses.muted) ses.unlock()
      hud.setMuted(ses.muted)
    },
    onTogglePause() {
      if (!active && !paused) return
      if (paused) resumeGame()
      else pauseGame()
    },
    onRestart() {
      baslat()
    },
    onExit() {
      if (kit.oyun?.menuAc) kit.oyun.menuAc()
      else bitir()
    },
    onTouchInput(t) {
      touchInput = t
    }
  })
  hud.setMuted(ses.muted)

  function readHumanInput() {
    const now = performance.now()

    if (now - mouseLastMove > 450) mouseVert = 0

    const gazKey = (keys.has('KeyW') || keys.has('ArrowUp')) ? 1 : 0
    const frenKey = (keys.has('KeyS') || keys.has('ArrowDown')) ? 1 : 0
    const rightKey = (keys.has('KeyD') || keys.has('ArrowRight')) ? 1 : 0
    const leftKey = (keys.has('KeyA') || keys.has('ArrowLeft')) ? 1 : 0
    const upKey = (keys.has('Space') || keys.has('KeyE')) ? 1 : 0
    const dnKey = (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyQ') || keys.has('ControlLeft')) ? 1 : 0

    const gaz = clamp(Math.max(gazKey, touchInput.gaz), 0, 1)
    const fren = clamp(Math.max(frenKey, touchInput.fren), 0, 1)
    const donus = clamp((rightKey - leftKey) + touchInput.donus, -1, 1)
    const dikey = clamp((upKey - dnKey) + touchInput.dikey + mouseVert, -1, 1)
    return { gaz, fren, donus, dikey }
  }

  let finishDelay = -1

  function stepPhysicsOne(customInput = null) {
    const inp = customInput ?? readHumanInput()
    const { ringPassed, hit } = fizik.step(inp)
    if (ringPassed) {
      sahne.triggerRingPass(ringPassed)
      hud.flashRing()
      ses.ring(fizik.done)
      if (fizik.done) {
        finishDelay = 0.36
      }
    }
    if (hit && hit.impactSpeed > 0.35 && fizik.bounceCooldown >= cfg.fizik.sekmeSoguma - fizik.dt * 2) {
      ses.bump(clamp(hit.impactSpeed / 3.0, 0.2, 1.0))
    }
    return { ringPassed, hit }
  }

  function applyCameraAndScene(dt, snap = false) {
    const portrait = window.innerWidth < window.innerHeight
    const camState = kamera.update(fizik, dt, portrait, snap)
    camera.camera.fov = camState.fov
    camera.setPosition(camState.pos[0], camState.pos[1], camState.pos[2])
    camera.lookAt(camState.look[0], camState.look[1], camState.look[2])
    sahne.update(fizik, dt)
    hud.update(fizik, camera.camera, dt, recordMode)
  }

  function pauseGame() {
    paused = true
    active = false
    keys.clear()
    mouseVert = 0
    hud.showPause(fizik)
  }

  function resumeGame() {
    paused = false
    active = true
    acc = 0
    hud.hideModal()
  }

  function baslat(opts = {}) {
    if (!savedWalkPose) {
      savedWalkPose = kit.pose?.() || null
      const walkHud = document.getElementById('durum')
      const walkTip = document.getElementById('ipucu')
      savedWalkHudHidden = walkHud ? walkHud.hidden : true
      if (walkHud) walkHud.hidden = true
      if (walkTip) walkTip.hidden = true
    }

    kit.yuru = false
    if (document.pointerLockElement) document.exitPointerLock?.()
    keys.clear()
    touchInput = { gaz: 0, fren: 0, donus: 0, dikey: 0 }
    mouseVert = 0

    fizik.reset()
    sahne.clearEffects()
    kamera.reset(fizik)
    finishDelay = -1
    sahne.root.enabled = true
    hud.show()
    hud.hideModal()
    active = !recordMode
    paused = false
    acc = 0

    applyCameraAndScene(1 / 60, true)
  }

  function bitir() {
    active = false
    paused = false

    keys.clear()
    touchInput = { gaz: 0, fren: 0, donus: 0, dikey: 0 }
    mouseVert = 0
    sahne.root.enabled = false
    hud.hide()
    ses.ctx?.suspend?.().catch(() => {})

    const walkHud = document.getElementById('durum')
    if (walkHud) walkHud.hidden = savedWalkHudHidden
    if (savedWalkPose && kit.bak) {
      kit.bak(savedWalkPose)
    }
    savedWalkPose = null
    kit.yuru = true
  }

  function durum() {
    const nextRing = course.halkalar[fizik.ringIdx] || null
    const cp = camera.getPosition()
    return {
      etkin: active,
      duraklatildi: paused,
      bitti: fizik.done,
      masada: fizik.onTable,
      his: cfg.etkinHis,
      tamRota: course.tamMi,
      etiket: course.etiket,
      halka: fizik.passedCount,
      toplamHalka: course.halkalar.length,
      sure: +fizik.elapsed.toFixed(2),
      hiz: +fizik.speed.toFixed(2),
      carpismaSayisi: fizik.hits,
      konum: [+fizik.x.toFixed(3), +fizik.y.toFixed(3), +fizik.z.toFixed(3)],
      yaw: +fizik.yaw.toFixed(4),
      yatis: +fizik.bank.toFixed(3),
      burun: +fizik.pitch.toFixed(3),
      kamera: [+cp.x.toFixed(3), +cp.y.toFixed(3), +cp.z.toFixed(3)],
      siradaki: nextRing ? { no: nextRing.no, ad: nextRing.ad, p: nextRing.p } : null,
      sessiz: ses.muted
    }
  }

  const onKeyDown = e => {
    if (!sahne.root.enabled) return
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (active) { e.preventDefault(); pauseGame() }
      else if (paused) { e.preventDefault(); resumeGame() }
      return
    }
    if (e.code === 'KeyM') {
      ses.setMuted(!ses.muted)
      if (!ses.muted) ses.unlock()
      hud.setMuted(ses.muted)
      return
    }
    if (active && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault()
      ses.unlock()
    }
    keys.add(e.code)
  }

  const onKeyUp = e => {
    keys.delete(e.code)
  }

  const onBlur = () => {
    keys.clear()
    mouseVert = 0
    touchInput = { gaz: 0, fren: 0, donus: 0, dikey: 0 }
  }

  let lastMouseY = null
  const onPointerMove = e => {
    if (!active || e.pointerType !== 'mouse') return
    if (lastMouseY !== null) {
      const dy = lastMouseY - e.clientY
      if (Math.abs(dy) >= 1) {
        mouseVert = clamp(mouseVert * 0.55 + (dy / 16), -1, 1)
        mouseLastMove = performance.now()
      }
    }
    lastMouseY = e.clientY
  }
  const onPointerLeave = () => {
    lastMouseY = null
    mouseVert = 0
  }

  const unlock = () => { if (active) ses.unlock() }
  const hidden = () => { if (document.hidden) onBlur() }
  window.addEventListener('pointerdown', unlock, true)
  document.addEventListener('visibilitychange', hidden)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerleave', onPointerLeave)

  const onUpdate = elapsed => {
    if (!sahne.root.enabled || !active || paused || recordMode) return
    const safeElapsed = Math.min(0.08, elapsed)
    acc += safeElapsed
    while (acc >= fizik.dt && !fizik.done) {
      stepPhysicsOne()
      acc -= fizik.dt
    }
    if (fizik.done && finishDelay >= 0) {
      finishDelay -= safeElapsed
      if (finishDelay <= 0) {
        finishDelay = -1
        active = false
        paused = false
        sahne.clearEffects()
        hud.showFinish(fizik)
      }
    }
    applyCameraAndScene(safeElapsed, false)
  }
  app.on('update', onUpdate)

  const api = {
    baslat,
    bitir,
    destroy() {
      bitir()
      app.off('update', onUpdate)
      window.removeEventListener('pointerdown', unlock, true)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('visibilitychange', hidden)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      hud.destroy()
      sahne.destroy()
      ses.ctx?.close?.().catch(() => {})

    },
    durum,


  }


  return api
}
