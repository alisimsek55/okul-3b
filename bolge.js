

export const NEW_PART_SET = ['deneme_yapi', 'deneme_esya', 'deneme_tavan', 'galeri']

const LOAD_PRIORITY = ['galeri', 'deneme_tavan', 'deneme_esya', 'deneme_yapi']

export const GALERI_PLACEHOLDER_PARTS = new Set([
  'kuzey_galeri_kapatma',
  'cam_cati_bati',
  'cam_cati_dogu',
  'galeri_bati_tugla',
  'kuzey_bati_tugla',
  'galeri_guney_alt',
  'galeri_kuzey_alt',
  'galeri_dogu_alt',
  'galeri_taban',
  'galeri_b_guney_alt',
  'galeri_b_dogu_alt',
  'galeri_b_taban'
])


export function regionCategory(regionName) {
  const s = String(regionName || '').toLowerCase()
  if (s === 'galeri' || s.endsWith('_galeri')) return 'galeri'
  if (s.endsWith('_yapi')) return 'yapi'
  if (s.endsWith('_esya')) return 'esya'
  if (s.endsWith('_tavan')) return 'tavan'
  return null
}


export function planRegionLoads(rawNames) {
  const unique = []
  const seen = new Set()
  for (const r of (rawNames || [])) {
    const name = String(r || '').replace(/\.glb$/i, '').trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    unique.push(name)
  }

  const hasAllNew = NEW_PART_SET.every(k => seen.has(k))
  const replacedCategories = new Set()
  for (const name of unique) {
    const cat = regionCategory(name)
    if (cat) replacedCategories.add(cat)
  }

  const filtered = unique.filter(name => !(hasAllNew && name === 'deneme'))

  filtered.sort((a, b) => {
    const aLegacy = a === 'deneme' ? 1 : 0
    const bLegacy = b === 'deneme' ? 1 : 0
    if (aLegacy !== bLegacy) return aLegacy - bLegacy
    const ia = LOAD_PRIORITY.indexOf(a)
    const ib = LOAD_PRIORITY.indexOf(b)
    if (ia >= 0 && ib >= 0) return ia - ib
    if (ia >= 0) return -1
    if (ib >= 0) return 1
    return a.localeCompare(b)
  })

  return {
    regions: filtered,
    hasAllNew,
    skipLegacyDeneme: hasAllNew,
    replacedCategories
  }
}


export function classifyLegacyPart(partName, partTur) {
  const ad = String(partName || '').toLowerCase()
  const tur = String(partTur || '').toLowerCase()

  if (
    ad.includes('galeri') ||
    ad.includes('korkuluk') ||
    ad.includes('atriyum') ||
    ad.includes('cam_cati') ||
    ad.includes('merdiven') ||
    ad.includes('halka_lamba')
  ) {
    return 'galeri'
  }
  if (
    tur === 'tavan' ||
    tur === 'boru' ||
    ad.includes('tavan') ||
    ad.includes('boru') ||
    ad.includes('kanal') ||
    ad.includes('kablo') ||
    ad.includes('tesisat') ||
    ad.includes('lamba') ||
    ad.includes('armatur') ||
    ad.includes('doseme_alti')
  ) {
    return 'tavan'
  }
  if (
    tur === 'esya' ||
    ad.includes('sira') ||
    ad.includes('masa') ||
    ad.includes('sandalye') ||
    ad.includes('tabure') ||
    ad.includes('otomat') ||
    ad.includes('puf') ||
    ad.includes('koltuk') ||
    ad.includes('cop') ||
    ad.includes('sehpa') ||
    ad.includes('_bar')
  ) {
    return 'esya'
  }
  return 'yapi'
}

export function shouldSkipLegacyPart(partName, partTur, loadedPartNames, replacedCategories) {
  if (loadedPartNames && loadedPartNames.has(partName)) return true
  if (!replacedCategories || replacedCategories.size === 0) return false
  const cat = classifyLegacyPart(partName, partTur)
  return replacedCategories.has(cat)
}


export function shouldSkipPartInRegion(regionName, partName, partTur, loadedPartNames, replacedCategories) {
  if (loadedPartNames && loadedPartNames.has(partName)) return true
  if (regionName === 'deneme_yapi' && replacedCategories?.has('galeri') && GALERI_PLACEHOLDER_PARTS.has(partName)) {
    return true
  }
  if (regionName === 'deneme' && replacedCategories && replacedCategories.size > 0) {
    return shouldSkipLegacyPart(partName, partTur, loadedPartNames, replacedCategories)
  }
  return false
}
