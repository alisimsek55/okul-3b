
import { indir, gzipAc, paketCoz, dokuGetir } from './bolge_coz.js'

const isler = new Map()
let bayt = 0
const bayt_ = () => {
  try { bayt = performance.getEntriesByType('resource').reduce((s, e) => s + (e.encodedBodySize || 0), 0) } catch {  }
  return bayt
}
try { performance.setResourceTimingBufferSize?.(8000) } catch {  }

let yeterli = false
try { yeterli = !!new OffscreenCanvas(1, 1).getContext('2d') && typeof createImageBitmap === 'function' } catch {  }
postMessage({ t: 'hazir', yeterli })

onmessage = async ({ data: d }) => {
  if (d.iptal !== undefined) { isler.get(d.iptal)?.abort(new Error('iptal')); return }
  const kes = new AbortController()
  isler.set(d.no, kes)
  try {
    if (d.t === 'bolge') {
      const yaz = (m, ver) => d.kapi.postMessage(m, ver ?? [])
      const ham = await indir(d.url, { boy: d.boy, deneme: 5, sinyal: kes.signal, ilerleme: n => yaz({ t: 'ilerleme', n }) })
      const t0 = performance.now()
      const u8 = await gzipAc(ham)
      await paketCoz(u8, d, (m, ver) => yaz({ ...m, ...(m.t === 'son' ? { bayt: bayt_(), cozMs: Math.round(performance.now() - t0) } : {}) }, ver))
    } else {
      const bm = await dokuGetir(d.kok, d.yer, d.en, kes.signal)
      postMessage({ no: d.no, t: 'doku', bm, bayt: bayt_() }, [bm.pixels ?? bm])
    }
  } catch (e) {
    const m = { no: d.no, t: 'hata', hata: String(e?.message || e), kalici: !!e?.kalici }
    d.kapi ? d.kapi.postMessage(m) : postMessage(m)
  } finally {
    isler.delete(d.no)
  }
}
