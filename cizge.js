

export function buildGraph(raw) {
  const rawNodes = Array.isArray(raw?.dugum) ? raw.dugum : []
  const rawEdges = Array.isArray(raw?.kenar) ? raw.kenar : []

  const dugumler = rawNodes.map((n, index) => ({
    index,
    id: String(n.id),
    p: [Number(n.p[0]), Number(n.p[1]), Number(n.p[2])],
    g: n.g ?? ''
  }))

  const byId = new Map()
  for (const d of dugumler) byId.set(d.id, d)

  const adj = Array.from({ length: dugumler.length }, () => [])
  const kenarlar = []
  const seen = new Set()

  const resolveIndex = ref => {
    if (typeof ref === 'number') return ref >= 0 && ref < dugumler.length ? ref : -1
    const node = byId.get(String(ref))
    return node ? node.index : -1
  }

  for (const e of rawEdges) {
    if (!Array.isArray(e) || e.length < 2) continue
    const a = resolveIndex(e[0])
    const b = resolveIndex(e[1])
    if (a < 0 || b < 0 || a === b) continue
    const lo = a < b ? a : b
    const hi = a < b ? b : a
    const key = lo * 1000003 + hi
    if (seen.has(key)) continue
    seen.add(key)
    const pa = dugumler[a].p
    const pb = dugumler[b].p
    const dist = Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2])
    kenarlar.push([a, b])
    adj[a].push({ to: b, dist })
    adj[b].push({ to: a, dist })
  }

  function dist3(a, b) {
    const dx = a[0] - b[0]
    const dy = a[1] - b[1]
    const dz = a[2] - b[2]
    return Math.hypot(dx, dy, dz)
  }

  function bul(id) {
    return byId.get(String(id)) || null
  }

  function komsular(idOrIndex) {
    const idx = typeof idOrIndex === 'number' ? idOrIndex : (byId.get(String(idOrIndex))?.index ?? -1)
    if (idx < 0 || idx >= adj.length) return []
    return adj[idx].map(e => dugumler[e.to])
  }

  
  function enYakin(pos, limit = 12, bakis = null) {
    const scored = []
    for (let i = 0; i < dugumler.length; i++) {
      const d = dugumler[i]
      const dx = d.p[0] - pos[0]
      const dy = d.p[1] - pos[1]
      const dz = d.p[2] - pos[2]
      const dist = Math.hypot(dx, dy, dz)
      let score = dist
      if (bakis && dist > 0.25) {
        const dot = (dx * bakis[0] + dy * bakis[1] + dz * bakis[2]) / dist

        score -= Math.max(-0.2, dot) * 0.55
      }
      scored.push({ node: d, dist, score })
    }
    scored.sort((a, b) => a.score - b.score)
    return scored.slice(0, Math.min(limit, scored.length))
  }

  
  function yol(basId, hedefId) {
    const s = bul(basId)?.index ?? -1
    const g = bul(hedefId)?.index ?? -1
    if (s < 0 || g < 0) return []
    if (s === g) return [dugumler[s]]

    const n = dugumler.length
    const dist = new Float64Array(n).fill(Infinity)
    const prev = new Int32Array(n).fill(-1)
    const done = new Uint8Array(n)
    dist[s] = 0

    for (let iter = 0; iter < n; iter++) {
      let u = -1
      let best = Infinity
      for (let i = 0; i < n; i++) {
        if (!done[i] && dist[i] < best) {
          best = dist[i]
          u = i
        }
      }
      if (u < 0 || u === g) break
      done[u] = 1
      for (const e of adj[u]) {
        const nd = dist[u] + e.dist
        if (nd < dist[e.to]) {
          dist[e.to] = nd
          prev[e.to] = u
        }
      }
    }

    if (prev[g] < 0) return []
    const path = []
    for (let cur = g; cur !== -1; cur = prev[cur]) path.push(dugumler[cur])
    return path.reverse()
  }

  
  function baslangicBakis(node) {
    if (!node) return [0, 1.65, 0, 0, 1.65, -1]
    const nbs = komsular(node.index)
    const [x, y, z] = node.p
    if (nbs.length > 0) {
      const t = nbs[0].p
      return [x, y, z, t[0], y, t[2]]
    }
    return [x, y, z, x, y, z - 1]
  }

  
  function adaySec(pos, limit = 6, bakis = null, hazirSet = null) {
    const near = enYakin(pos, Math.max(limit * 3, 18), bakis)
    if (!near.length) return []

    const anchor = near[0].node.index
    const hop = new Int8Array(dugumler.length).fill(9)
    hop[anchor] = 0
    const q = [anchor]
    for (let qi = 0; qi < q.length; qi++) {
      const u = q[qi]
      if (hop[u] >= 3) continue
      for (const e of adj[u]) {
        if (hop[e.to] > hop[u] + 1) {
          hop[e.to] = hop[u] + 1
          q.push(e.to)
        }
      }
    }

    const list = near.map(item => {

      const h = hop[item.node.index]
      const hopPenalty = h <= 2 ? 0 : h === 3 ? 0.6 : 1.8
      const readyBonus = hazirSet && hazirSet.has(item.node.id) ? -0.25 : 0
      return {
        ...item,
        hop: h,
        rank: item.score + hopPenalty + readyBonus
      }
    })
    list.sort((a, b) => a.rank - b.rank)
    return list.slice(0, Math.min(limit, list.length))
  }

  return {
    dugumler,
    kenarlar,
    bul,
    komsular,
    enYakin,
    adaySec,
    yol,
    baslangicBakis,
    dist3
  }
}
