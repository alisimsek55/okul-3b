

import { kurKesif } from './kesif.js'

function injectMenuStyles() {
  if (document.getElementById('oyun-menu-css')) return
  const s = document.createElement('style')
  s.id = 'oyun-menu-css'
  s.textContent = `
  .m-wrap, .m-wrap * { box-sizing: border-box; font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; -webkit-tap-highlight-color: transparent; }
  .m-wrap {
    position: fixed; inset: 0; z-index: 35; pointer-events: auto;
    display: flex; flex-direction: column; justify-content: flex-end; align-items: center;
    padding: clamp(20px, 4vw, 48px);
    background:
      linear-gradient(0deg, rgba(13, 11, 10, 0.88) 0%, rgba(13, 11, 10, 0.46) 44%, rgba(13, 11, 10, 0.10) 78%, rgba(13, 11, 10, 0.24) 100%);
    transition: opacity .24s ease;
    color: #f5f1e9;
    user-select: none; -webkit-user-select: none;
  }
  .m-wrap[hidden] { display: none; }

  .m-shell {
    width: min(1040px, 100%);
    display: flex; flex-direction: column; gap: 18px;
  }

  .m-head {
    display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap;
  }
  .m-kicker {
    display: flex; align-items: center; gap: 10px;
    font-size: 11px; font-weight: 700; letter-spacing: 2.2px; text-transform: uppercase;
    color: #e28d45; margin-bottom: 6px;
    text-shadow: 0 1px 10px rgba(10, 8, 7, 0.72);
  }
  .m-kicker-line { width: 22px; height: 2px; background: #e28d45; flex-shrink: 0; }
  .m-title {
    margin: 0;
    font-size: clamp(26px, 3vw, 36px); font-weight: 300; line-height: 1.08;
    letter-spacing: -0.4px; color: #f7f3eb;
    text-shadow: 0 2px 18px rgba(10, 8, 7, 0.68);
  }
  .m-title strong { font-weight: 700; }
  .m-room-pill {
    padding: 5px 11px; border-radius: 6px;
    background: rgba(20, 18, 17, 0.76); border: 1px solid rgba(226, 141, 69, 0.45);
    color: #f3d7ba; font-size: 12px; font-weight: 600;
  }
  .m-room-pill[hidden] { display: none; }

  
  .m-grid {
    display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px;
  }

  .m-opt {
    position: relative;
    display: flex; flex-direction: column;
    padding: 0; border-radius: 11px; overflow: hidden;
    background: rgba(19, 17, 16, 0.84);
    backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
    border: 1px solid rgba(245, 241, 233, 0.20);
    color: #f5f1e9; text-align: left; cursor: pointer;
    transition: transform .18s ease, border-color .18s ease, background .18s ease;
  }
  .m-opt:hover {
    transform: translateY(-3px);
    border-color: #e28d45;
    background: rgba(25, 22, 20, 0.94);
  }
  .m-opt:active { transform: translateY(0); }
  .m-opt:focus-visible { outline: 2px solid #e28d45; outline-offset: 2px; }
  .m-opt[hidden] { display: none; }

  .m-opt-media {
    position: relative; width: 100%; aspect-ratio: 16 / 9;
    overflow: hidden; background: #151311;
    border-bottom: 1px solid rgba(245, 241, 233, 0.12);
  }
  .m-opt-media img {
    width: 100%; height: 100%; object-fit: cover; display: block;
    transition: transform .32s ease;
  }
  .m-opt:hover .m-opt-media img { transform: scale(1.04); }

  .m-opt-body {
    padding: 14px 16px 15px;
    display: flex; flex-direction: column; gap: 5px; flex: 1;
  }
  .m-opt-top {
    display: flex; align-items: baseline; justify-content: space-between; gap: 8px;
  }
  .m-opt-name {
    font-size: 15.5px; font-weight: 700; letter-spacing: 0.4px; color: #f7f3eb;
  }
  .m-opt-meta {
    font-size: 12px; font-weight: 600; color: #e28d45;
    font-variant-numeric: tabular-nums; white-space: nowrap;
  }
  .m-opt-desc {
    font-size: 13px; line-height: 1.4; color: rgba(245, 241, 233, 0.76);
  }

  
  .m-flight-back {
    position: fixed; top: max(14px, env(safe-area-inset-top)); left: max(14px, env(safe-area-inset-left)); z-index: 34;
    padding: 8px 14px; border-radius: 7px;
    border: 1px solid rgba(245, 241, 233, 0.24);
    background: rgba(18, 16, 15, 0.78); backdrop-filter: blur(8px);
    color: #f5f1e9; font: 600 13px 'Segoe UI', system-ui, sans-serif;
    cursor: pointer;
  }
  .m-flight-back[hidden] { display: none; }
  .m-flight-back:hover { background: rgba(28, 25, 23, 0.94); }
  .m-opt:disabled { opacity: 0.65; cursor: progress; transform: none; }

  
  @media (max-width: 720px) {
    .m-flight-back {
      top: auto; bottom: max(14px, env(safe-area-inset-bottom)); left: 50%; transform: translateX(-50%);
      padding: 8px 16px; font-size: 12.5px;
    }
    .m-wrap {
      padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(18px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
      background:
        linear-gradient(0deg, rgba(13, 11, 10, 0.92) 0%, rgba(13, 11, 10, 0.64) 56%, rgba(13, 11, 10, 0.14) 100%);
    }
    .m-shell { gap: 12px; }
    .m-title { font-size: 24px; }
    .m-grid { grid-template-columns: 1fr; gap: 10px; }
    .m-opt {
      display: grid; grid-template-columns: 112px minmax(0, 1fr);
      align-items: stretch; min-height: 82px;
    }
    .m-opt-media {
      aspect-ratio: auto; height: 100%; border-bottom: none;
      border-right: 1px solid rgba(245, 241, 233, 0.12);
    }
    .m-opt-body { padding: 11px 13px; justify-content: center; gap: 3px; }
    .m-opt-name { font-size: 14.5px; }
    .m-opt-desc { font-size: 12.5px; }
  }

  
  @media (max-height: 460px) and (min-width: 560px) {
    .m-wrap { padding: max(12px, env(safe-area-inset-top)) max(18px, env(safe-area-inset-right)) max(14px, env(safe-area-inset-bottom)) max(18px, env(safe-area-inset-left)); }
    .m-shell { gap: 10px; }
    .m-kicker { margin-bottom: 2px; font-size: 10px; }
    .m-title { font-size: 21px; }
    .m-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
    .m-opt { display: flex; flex-direction: column; min-height: 0; }
    .m-opt-media {
      aspect-ratio: 16 / 8; border-right: none;
      border-bottom: 1px solid rgba(245, 241, 233, 0.12);
    }
    .m-opt-body { padding: 9px 11px 10px; gap: 2px; }
    .m-opt-name { font-size: 13px; }
    .m-opt-desc { font-size: 11.5px; line-height: 1.3; }
    .m-opt-meta { font-size: 11px; }
  }
  
  @media (max-height: 460px) and (min-width: 681px) {
    .m-flight-back {
      top: max(10px, env(safe-area-inset-top)); bottom: auto; left: max(10px, env(safe-area-inset-left));
      transform: none; padding: 6px 11px; font-size: 12px;
    }
  }
  `
  document.head.appendChild(s)
}

const VALID_ROOMS = new Set(['e', '304', '303', 'c', 'd', 'hol'])

export async function kur(kit) {
  injectMenuStyles()

  kit.carpisma.radius = 0.29

  const flightAvailable = true
  let flightInstance = null
  let flightInitPromise = null
  let currentMode = 'menu'

  const kesif = await kurKesif(kit, {
    onMenuRequest: () => menuAc(),
    onSwitchToMystery: () => baslatAfis({ keepPose: true })
  })

  const rawOda = kit.q.get('oda')?.trim().toLowerCase() || ''
  const odaSpec = (VALID_ROOMS.has(rawOda) && kesif.data.odalar?.[rawOda]) ? kesif.data.odalar[rawOda] : null
  const isPointOpen = (wx, wz) => !kit.bolge?.icindeMi || !!kit.bolge.icindeMi(wx, wz)
  const activeOda = (odaSpec && isPointOpen(odaSpec.kamera[0], odaSpec.kamera[2])) ? { id: rawOda, ...odaSpec } : null

  const camNums = kit.q.has('cam') ? kit.q.get('cam').split(',').map(Number) : null
  const hasValidCam = !!(camNums && camNums.length >= 6 && camNums.every(Number.isFinite))

  const defaultPlayPose = [17, 1.65, -1.6, 17.5, 1.52, -8.78, 65]
  if (activeOda && !hasValidCam) {
    kit.bak(activeOda.kamera)
  }

  const walkDesc = kit.phone
    ? 'Katı istediğin gibi gez; sol başparmak yürü, sağ başparmak bak.'
    : 'Katı istediğin gibi gez; WASD ve Shift ile yürü, fareyle bak.'

  const wrap = document.createElement('div')
  wrap.className = 'm-wrap'
  wrap.innerHTML = `
    <div class="m-shell" role="dialog" aria-label="3. Kat mod seçimi">
      <div class="m-head">
        <div>
          <div class="m-kicker"><span class="m-kicker-line"></span>3. KAT · SANAL KEŞİF</div>
          <h1 class="m-title"><strong>Nasıl</strong> başlamak istersin?</h1>
        </div>
        <div class="m-room-pill" ${activeOda ? '' : 'hidden'}>Başlangıç: ${activeOda ? activeOda.ad : ''}</div>
      </div>
      <div class="m-grid">
        <button type="button" class="m-opt" data-mod="yuru">
          <div class="m-opt-media"><img src="oyun/gorsel/mod-yuru.jpg" alt="3. kat mekanı"></div>
          <div class="m-opt-body">
            <div class="m-opt-top">
              <span class="m-opt-name">SERBEST YÜRÜYÜŞ</span>
              <span class="m-opt-meta">→</span>
            </div>
            <span class="m-opt-desc">${walkDesc}</span>
          </div>
        </button>

        <button type="button" class="m-opt" data-mod="ucus" ${flightAvailable ? '' : 'hidden'}>
          <div class="m-opt-media"><img src="oyun/gorsel/mod-ucus.jpg" alt="TAYGUN ile uçuş"></div>
          <div class="m-opt-body">
            <div class="m-opt-top">
              <span class="m-opt-name">TAYGUN İLE UÇUŞ</span>
              <span class="m-opt-meta">→</span>
            </div>
            <span class="m-opt-desc">Halkalardan geç.</span>
          </div>
        </button>

        <button type="button" class="m-opt" data-mod="afis">
          <div class="m-opt-media"><img src="oyun/gorsel/mod-afis.jpg" alt="Saklı afişler"></div>
          <div class="m-opt-body">
            <div class="m-opt-top">
              <span class="m-opt-name">AFİŞ GİZEMİ</span>
              <span class="m-opt-meta m-afis-badge">0 / ${kesif.activeSpecs.length}</span>
            </div>
            <span class="m-opt-desc">Saklı afişleri bul, sırrı çöz. İlk çözene hediye var.</span>
          </div>
        </button>
      </div>
    </div>
  `
  document.body.appendChild(wrap)

  const flightBackBtn = document.createElement('button')
  flightBackBtn.type = 'button'
  flightBackBtn.className = 'm-flight-back'
  flightBackBtn.textContent = 'Menü'
  flightBackBtn.hidden = true
  document.body.appendChild(flightBackBtn)

  const afisBadgeEl = wrap.querySelector('.m-afis-badge')
  const btnYuru = wrap.querySelector('[data-mod="yuru"]')
  const btnUcus = wrap.querySelector('[data-mod="ucus"]')
  const btnAfis = wrap.querySelector('[data-mod="afis"]')

  let attractActive = false
  let attractClock = 0

  kit.app.on('update', dt => {
    if (!attractActive) return
    attractClock += Math.min(dt, 0.05)
    const s = Math.sin(attractClock * 0.15)
    const c = Math.cos(attractClock * 0.10)
    const camX = 16.85 + s * 0.52
    const camY = 1.72 + c * 0.07
    const camZ = -2.05 - (0.5 + 0.5 * Math.sin(attractClock * 0.12)) * 1.05
    const tgtX = 16.35 + Math.sin(attractClock * 0.13) * 1.05
    const tgtY = 1.72 + Math.cos(attractClock * 0.09) * 0.18
    const tgtZ = -13.2
    kit.bak([camX, camY, camZ, tgtX, tgtY, tgtZ, 64])
  })

  function updateAfisBadge() {
    const st = kesif.durum
    afisBadgeEl.textContent = st.bulunan > 0 ? `${st.bulunan} / ${st.toplam}` : `0 / ${st.toplam}`
  }

  function stopFlightIfRunning() {
    if (flightInstance) {
      try { flightInstance.bitir?.() } catch {  }
    }
    flightBackBtn.hidden = true
  }

  function applyStartPoseIfNeeded(keepPose) {
    if (keepPose || hasValidCam) return
    if (activeOda) {
      kit.bak(activeOda.kamera)
    } else {
      kit.bak(defaultPlayPose)
    }
  }

  function menuAc({ keepPose = false } = {}) {
    stopFlightIfRunning()
    currentMode = 'menu'
    kesif.setMode('menu')
    kit.yuru = false
    kit.fareKilidiIzin = false
    if (document.pointerLockElement) document.exitPointerLock?.()
    updateAfisBadge()
    wrap.hidden = false
    attractActive = !keepPose && !activeOda && !hasValidCam
  }

  function hideMenuOverlay() {
    attractActive = false
    wrap.hidden = true
  }

  function baslatYuru({ keepPose = false } = {}) {
    stopFlightIfRunning()
    const fromMenu = currentMode === 'menu'
    currentMode = 'yuru'
    hideMenuOverlay()
    if (fromMenu) applyStartPoseIfNeeded(keepPose)
    kesif.setMode('yuru')
  }

  function baslatAfis({ keepPose = false } = {}) {
    stopFlightIfRunning()
    const fromMenu = currentMode === 'menu'
    currentMode = 'afis'
    hideMenuOverlay()
    if (fromMenu) applyStartPoseIfNeeded(keepPose)
    kesif.setMode('afis')
  }

  async function baslatUcus() {
    if (flightInitPromise || currentMode === 'ucus') return false
    currentMode = 'ucus'
    if (btnUcus) btnUcus.disabled = true
    hideMenuOverlay()
    kesif.setMode('ucus')
    kit.yuru = false
    kit.fareKilidiIzin = false
    flightBackBtn.hidden = false
    flightBackBtn.textContent = 'Hazırlanıyor… · Menü'
    try {
      if (!flightInstance) {
        if (!flightInitPromise) {
          flightInitPromise = import('./ucus.js').then(mod => mod.kur(kit)).then(inst => {
            flightInstance = inst
            return inst
          }).finally(() => {
            flightInitPromise = null
          })
        }
        await flightInitPromise
      }
      if (currentMode !== 'ucus') return false
      flightBackBtn.hidden = false
      await flightInstance?.baslat?.()
      if (currentMode !== 'ucus') {
        try { flightInstance?.bitir?.() } catch {  }
        flightBackBtn.hidden = true
        return false
      }
      return true
    } catch (err) {
      console.warn('[ucus] başlatılamadı:', err)
      if (currentMode === 'ucus') {
        menuAc({ keepPose: true })
        kit.showError('Uçuş hazırlanamadı. Bağlantınızı kontrol edip tekrar deneyin.')
      }
      return false
    } finally {
      flightBackBtn.textContent = 'Menü'
      if (btnUcus) btnUcus.disabled = false
    }
  }

  wrap.addEventListener('pointerdown', e => e.stopPropagation())
  btnYuru.addEventListener('click', () => baslatYuru())
  btnUcus.addEventListener('click', () => baslatUcus())
  btnAfis.addEventListener('click', () => baslatAfis())
  flightBackBtn.addEventListener('click', () => menuAc())

  const api = {
    get mod() { return currentMode },
    get ucusHazir() { return flightAvailable },
    get aktifOda() { return activeOda ? activeOda.id : null },
    kesif,
    menuAc,
    baslatYuru,
    baslatSerbest: baslatYuru,
    baslatAfis,
    baslatPoster: baslatAfis,
    baslatUcus
  }

  window.addEventListener('pagehide', e => {
    if (!e.persisted) { flightInstance?.destroy(); flightInstance = null }
  })
  kit.oyun = api

  const qMod = (kit.q.get('mod') || '').trim().toLowerCase()
  const forceMenu = kit.q.get('menu') === '1'
  const keepPose = hasValidCam || !!activeOda

  if (forceMenu) {
    menuAc({ keepPose: !!activeOda })
  } else if (qMod === 'yuru') {
    baslatYuru({ keepPose })
  } else if (qMod === 'afis') {
    baslatAfis({ keepPose })
  } else if (qMod === 'ucus') {
    await baslatUcus()
  } else if (!qMod && (hasValidCam || false)) {
    currentMode = 'yuru'
    attractActive = false
    wrap.hidden = true
    kesif.setMode('menu')
    kit.yuru = true
    kit.fareKilidiIzin = true
  } else {

    menuAc({ keepPose: !!activeOda })
  }

  return api
}
