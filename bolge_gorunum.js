
import { Gorunum } from './gorunum.js'

export class BolgeGorunum extends Gorunum {
  constructor({ app, camera, malzeme, phone }) {
    super({ app, camera, malzeme: { surfaceEntries: [] }, phone: true })
    this.phone = phone
    this.malzeme = malzeme
    this.kokler = []
    this.haleler = []
    this.butun = { cubuk: [], halka: [], aplik: [], pencere: [] }
  }

  * bolgeEkle(kayitlar) {
    if (this.phone) return
    const yeni = { cubuk: [], halka: [], aplik: [], pencere: [] }
    const bul = L => {
      const g = new Gorunum({ app: this.app, camera: this.camera, malzeme: { surfaceEntries: L }, phone: true }).lambalar
      for (const k in yeni) yeni[k].push(...g[k])
    }
    try {
      const pencere = []
      for (const k of kayitlar) {
        if (/^dis_fon|^(yapi_camlari|pencere_camlari|dkol_vasistas)/i.test(k.ad)) pencere.push(k)
        else if (/led|halka|aplik/i.test(k.malAd)) { bul([k]); yield true }
      }
      if (pencere.length) { bul(pencere); yield true }
      const eski = this.haleler
      this.lambalar = yeni
      this._haleKur()
      this.kokler.push(this.kok)
      this.kok = null
      this.haleler = eski.concat(this.haleler)
      yield true
      for (const k in yeni) this.butun[k].push(...yeni[k])
      this.lambalar = this.butun
      this.gruplar = []
      this._yansimaKur()
    } catch (e) { console.warn('[görünüm] bölgeye eklenemedi:', e) }
    yield true
  }

  get hale() { return this.kokler?.some(k => k.enabled) ?? false }
  set hale(v) { this.kapali = !v }

  guncelle() {
    if (this.phone) return
    const acik = !this.malzeme._surfaceIdActive && !this.kapali
    for (const k of this.kokler) if (k.enabled !== acik) k.enabled = acik
    super.guncelle()
  }
}
