
import { buildGraph } from './cizge.js'
import { Isci, bolgeIste, bolgeUzak, bolgeleriKur } from './bolge_akis.js'

const q = new URLSearchParams([...new URLSearchParams(location.search)].filter(([k]) => ['oda','mod','menu','sessiz'].includes(k)))
export const zaman = { erken: Math.round(performance.now()) }

export function safeRelPath(raw, fallback) {
  if (!raw || typeof raw !== 'string') return fallback
  const s = raw.trim().replace(/\/$/, '')
  if (!s || s.includes('..') || s.includes(':') || s.startsWith('/') || !/^[a-z0-9_./-]+$/i.test(s)) return fallback
  return s
}

const phone = q.get('telefon') === '1' || matchMedia('(pointer:coarse)').matches
const baseUrl = safeRelPath(q.get('veri'), 'veri')


export const tutumlu = (() => {
  if (!phone) return false
  try {
    const an = Date.now(), iz = Number(sessionStorage.getItem('acikSayfa')) || 0
    const kayip = JSON.parse(sessionStorage.getItem('baglamKaybi') || '[]').some(t => an - t < 60000)
    const isaretle = () => { try { sessionStorage.setItem('acikSayfa', Date.now()) } catch {  } }
    const sil = () => { try { sessionStorage.removeItem('acikSayfa') } catch {  } }
    isaretle()
    addEventListener('pagehide', sil)
    addEventListener('pageshow', e => { if (e.persisted) isaretle() })
    document.addEventListener('visibilitychange', () => document.hidden ? sil() : isaretle())
    return kayip || (iz > 0 && an - iz < 30 * 60000)
  } catch { return false }
})()


export async function fetchJsonOrNull(url, deneme = 1) {
  for (let i = 0; ; i++) {
    try {
      const kes = new AbortController()
      const timer = setTimeout(() => kes.abort(), 12000)
      try {
      const r = await fetch(url, { signal: kes.signal })
      if (r.status === 404 || r.status === 204) return null
      if (!r.ok) throw new Error(`${r.status} ${url}`)
      return await r.json()
      } finally { clearTimeout(timer) }
    } catch {
      if (i + 1 >= deneme) return undefined
      await new Promise(r => setTimeout(r, 500 * 2 ** i))
    }
  }
}


async function veriOku() {
  const [dugum, bolgeHam, config, paket, oyun] = await Promise.all([
    fetchJsonOrNull(`${baseUrl}/dugum.json`, 4),
    fetchJsonOrNull('./bolge.json', 4),
    q.get('bolgeli') === '0' ? null : fetchJsonOrNull(`${baseUrl}/bolgeler.json`, 4),
    q.get('bolgeli') === '0' ? null : fetchJsonOrNull(`${baseUrl}/paket/liste.json`, 4),
    q.has('oda') ? fetchJsonOrNull('./oyun/kesif.json') : null
  ])

  if (!bolgeHam || config === undefined || paket === undefined) throw new Error('Bağlantı kurulamadı. İnternetini denetleyip yeniden dene.')
  const v = { dugum, bolgeHam, bolgeler: bolgeleriKur(config, bolgeHam, paket?.surum === 3 ? paket : null) }
  if ((!v.bolgeler.length || v.bolgeler.some(b => !b.paket))) {
    throw new Error('Telefon için gerekli kat paketi bulunamadı. Lütfen tekrar deneyin.')
  }
  zaman.liste = Math.round(performance.now())
  if (!v.bolgeler.length) return v
  const cam = q.get('cam')?.split(',').map(Number)
  const g = dugum ? buildGraph(dugum) : null
  v.yer = cam?.length >= 6 && cam.every(Number.isFinite) ? cam
    : oyun?.odalar?.[q.get('oda')?.trim().toLowerCase()]?.kamera
      ?? (q.has('dugum') ? g?.bul(q.get('dugum'))?.p : null) ?? (q.has('temiz') || false ? g?.dugumler[0]?.p : null) ?? [17, 1.65, -1.6]
  v.isci = new Isci({ yerel: q.get('isci') === '0' })
  v.ilk = v.bolgeler.reduce((a, b) => bolgeUzak(b, v.yer[0], v.yer[2]) < bolgeUzak(a, v.yer[0], v.yer[2]) ? b : a)
  if (v.ilk.paket) bolgeIste(v.isci, v.ilk, baseUrl, { bc1Var: !phone, phone })
  return v
}

export const veriHazir = veriOku()
veriHazir.catch(() => {})
