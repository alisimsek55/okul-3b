

import { createMap } from './harita.js'

const DEG = 180 / Math.PI
const RAD = Math.PI / 180

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
function srgbToLin(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}


const SECRET_HASH = 0x53d252f1
const VICTORY_TITLE_ENC = [39, 22, 4, 26, 4, 26, 12, 75, 12, 28, 7, 11, 6, 26, 71, 77, 59, 54, 63, 170, 217, 38, 79, 39, 17, 2, 3, 29, 14, 76, 11, 73, 3, 0, 182, 235, 73, 10, 17, 9, 15, 7, 7, 69]
function normalizeSecret(raw) {
  return String(raw || '')
    .normalize('NFC')
    .replace(/\u0307/g, '')
    .replace(/\s+/g, '')
    .replace(/[ıİI]/g, 'i')
    .toLocaleLowerCase('tr-TR')
    .trim()
}
function hashSecret(norm) {
  let h = 0x811c9dc5
  for (let i = 0; i < norm.length; i++) {
    h ^= norm.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h
}
function isSecretCorrect(raw) {
  const norm = normalizeSecret(raw)
  return norm.length === 11 && hashSecret(norm) === SECRET_HASH
}
function decodeVictoryTitle(normKey) {
  try {
    const out = new Uint8Array(VICTORY_TITLE_ENC.length)
    for (let i = 0; i < VICTORY_TITLE_ENC.length; i++) {
      out[i] = VICTORY_TITLE_ENC[i] ^ normKey.charCodeAt(i % normKey.length)
    }
    return new TextDecoder().decode(out)
  } catch {
    return 'Sırrı çözdün.'
  }
}
function buildLocalCode(sureSn, isoDate) {
  const seed = `${sureSn}|${isoDate}|k3`
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let i = 0; i < seed.length; i++) {
    const c = seed.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ (c + i * 17), 0x85ebca6b) >>> 0
  }
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const part = n => {
    let out = ''
    let v = n >>> 0
    for (let i = 0; i < 4; i++) {
      out += alphabet[v % alphabet.length]
      v = Math.floor(v / alphabet.length)
    }
    return out
  }
  return `K3-${part(h1)}-${part(h2)}`
}



function rayTriHit(ox, oy, oz, dx, dy, dz, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const e1x = bx - ax, e1y = by - ay, e1z = bz - az
  const e2x = cx - ax, e2y = cy - ay, e2z = cz - az
  const hx = dy * e2z - dz * e2y
  const hy = dz * e2x - dx * e2z
  const hz = dx * e2y - dy * e2x
  const det = e1x * hx + e1y * hy + e1z * hz
  if (Math.abs(det) < 1e-8) return -1
  const inv = 1.0 / det
  const sx = ox - ax, sy = oy - ay, sz = oz - az
  const u = (sx * hx + sy * hy + sz * hz) * inv
  if (u < -1e-4 || u > 1.0001) return -1
  const qx = sy * e1z - sz * e1y
  const qy = sz * e1x - sx * e1z
  const qz = sx * e1y - sy * e1x
  const v = (dx * qx + dy * qy + dz * qz) * inv
  if (v < -1e-4 || u + v > 1.0001) return -1
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv
  return t >= 0 ? t : -1
}

function raycastCollision(carpisma, ox, oy, oz, dx, dy, dz, maxDist, { ignoreLowFurniture = false } = {}) {
  if (!carpisma?.tris?.length) return null
  const ex = ox + dx * maxDist
  const ez = oz + dz * maxDist
  const minX = Math.min(ox, ex) - 0.15
  const maxX = Math.max(ox, ex) + 0.15
  const minZ = Math.min(oz, ez) - 0.15
  const maxZ = Math.max(oz, ez) + 0.15
  const cand = new Set()
  const x0 = Math.floor(minX / 0.5), x1 = Math.floor(maxX / 0.5)
  const z0 = Math.floor(minZ / 0.5), z1 = Math.floor(maxZ / 0.5)
  for (let cx = x0; cx <= x1; cx++) {
    for (let cz = z0; cz <= z1; cz++) {
      const b = carpisma.grid.get(`${cx},${cz}`)
      if (b) for (let i = 0; i < b.length; i++) cand.add(b[i])
    }
  }
  let bestT = maxDist + 1
  let bestN = null
  const tris = carpisma.tris
  for (const tid of cand) {
    const o = tid * 12
    if (ignoreLowFurniture) {
      const triMaxY = Math.max(tris[o + 1], tris[o + 4], tris[o + 7])
      if (triMaxY < 1.35) continue
    }
    const t = rayTriHit(
      ox, oy, oz, dx, dy, dz,
      tris[o], tris[o + 1], tris[o + 2],
      tris[o + 3], tris[o + 4], tris[o + 5],
      tris[o + 6], tris[o + 7], tris[o + 8]
    )
    if (t >= 0 && t < bestT) {
      let nx = tris[o + 9], ny = tris[o + 10], nz = tris[o + 11]
      if (nx * dx + ny * dy + nz * dz > 0) { nx = -nx; ny = -ny; nz = -nz }
      bestT = t
      bestN = [nx, ny, nz]
    }
  }
  if (!bestN || bestT > maxDist) return null
  return {
    t: bestT,
    point: [ox + dx * bestT, oy + dy * bestT, oz + dz * bestT],
    normal: bestN
  }
}

function raycastSceneMeshes(agRoot, ox, oy, oz, dx, dy, dz, maxDist) {
  if (!agRoot) return null
  const renderComps = agRoot.findComponents('render')
  let bestT = maxDist + 1
  let bestN = null
  const ex = ox + dx * maxDist, ey = oy + dy * maxDist, ez = oz + dz * maxDist
  const rMinX = Math.min(ox, ex) - 0.1, rMaxX = Math.max(ox, ex) + 0.1
  const rMinY = Math.min(oy, ey) - 0.1, rMaxY = Math.max(oy, ey) + 0.1
  const rMinZ = Math.min(oz, ez) - 0.1, rMaxZ = Math.max(oz, ez) + 0.1

  for (const rc of renderComps) {
    if (!rc.enabled) continue
    for (const mi of rc.meshInstances) {
      const aabb = mi.aabb
      const mn = aabb.getMin(), mx = aabb.getMax()
      if (mx.x < rMinX || mn.x > rMaxX || mx.y < rMinY || mn.y > rMaxY || mx.z < rMinZ || mn.z > rMaxZ) continue
      const mesh = mi.mesh
      const vb = mesh?.vertexBuffer
      if (!vb) continue
      const fmt = vb.getFormat()
      const posEl = fmt.elements.find(e => e.name === pc.SEMANTIC_POSITION)
      if (!posEl) continue
      const raw = vb.lock()
      const dv = raw instanceof ArrayBuffer ? new DataView(raw) : new DataView(raw.buffer, raw.byteOffset, raw.byteLength)
      const stride = fmt.size, off = posEl.offset, nv = vb.numVertices
      const mat = mi.node.getWorldTransform().data
      const pts = new Float32Array(nv * 3)
      for (let i = 0; i < nv; i++) {
        const p = i * stride + off
        const x = dv.getFloat32(p, true), y = dv.getFloat32(p + 4, true), z = dv.getFloat32(p + 8, true)
        pts[i * 3] = mat[0] * x + mat[4] * y + mat[8] * z + mat[12]
        pts[i * 3 + 1] = mat[1] * x + mat[5] * y + mat[9] * z + mat[13]
        pts[i * 3 + 2] = mat[2] * x + mat[6] * y + mat[10] * z + mat[14]
      }
      vb.unlock()

      let idx = null
      const ib = mesh.indexBuffer?.[0]
      if (ib) {
        const ir = ib.lock()
        const buf = ir instanceof ArrayBuffer ? ir : ir.buffer
        const ioff = ir instanceof ArrayBuffer ? 0 : ir.byteOffset
        idx = ib.format === pc.INDEXFORMAT_UINT32
          ? new Uint32Array(buf, ioff, ib.numIndices)
          : ib.format === pc.INDEXFORMAT_UINT16
            ? new Uint16Array(buf, ioff, ib.numIndices)
            : new Uint8Array(buf, ioff, ib.numIndices)
      }
      const count = idx ? idx.length : nv
      for (let i = 0; i + 2 < count; i += 3) {
        const i0 = (idx ? idx[i] : i) * 3
        const i1 = (idx ? idx[i + 1] : i + 1) * 3
        const i2 = (idx ? idx[i + 2] : i + 2) * 3
        const ax = pts[i0], ay = pts[i0 + 1], az = pts[i0 + 2]
        const bx = pts[i1], by = pts[i1 + 1], bz = pts[i1 + 2]
        const cx = pts[i2], cy = pts[i2 + 1], cz = pts[i2 + 2]
        const t = rayTriHit(ox, oy, oz, dx, dy, dz, ax, ay, az, bx, by, bz, cx, cy, cz)
        if (t >= 0 && t < bestT) {
          const e1x = bx - ax, e1y = by - ay, e1z = bz - az
          const e2x = cx - ax, e2y = cy - ay, e2z = cz - az
          let nx = e1y * e2z - e1z * e2y
          let ny = e1z * e2x - e1x * e2z
          let nz = e1x * e2y - e1y * e2x
          const nl = Math.hypot(nx, ny, nz)
          if (nl < 1e-6) continue
          nx /= nl; ny /= nl; nz /= nl
          if (nx * dx + ny * dy + nz * dz > 0) { nx = -nx; ny = -ny; nz = -nz }
          if (nx * (-dx) + ny * (-dy) + nz * (-dz) > 0.75) {
            bestT = t
            bestN = [nx, ny, nz]
          }
        }
      }
      if (ib) ib.unlock()
    }
  }
  if (!bestN || bestT > maxDist) return null
  return {
    t: bestT,
    point: [ox + dx * bestT, oy + dy * bestT, oz + dz * bestT],
    normal: bestN
  }
}

function snapToWall(kit, spec) {
  const [x, y, z] = spec.yer
  const [nx, ny, nz] = spec.normal
  const nl = Math.hypot(nx, ny, nz) || 1
  const ux = nx / nl, uy = ny / nl, uz = nz / nl
  if (!spec.yuzeyOturt) return { pos: [x, y, z], norm: [ux, uy, uz], snapped: false, deltaM: 0 }

  const pull = 0.45
  const ox = x + ux * pull
  const oy = y + uy * pull
  const oz = z + uz * pull
  const hit = spec.esyaYuzey
    ? (raycastSceneMeshes(kit.ag, ox, oy, oz, -ux, -uy, -uz, 1.1) || raycastCollision(kit.carpisma, ox, oy, oz, -ux, -uy, -uz, 1.1))
    : (raycastCollision(kit.carpisma, ox, oy, oz, -ux, -uy, -uz, 1.1, { ignoreLowFurniture: true }) || raycastSceneMeshes(kit.ag, ox, oy, oz, -ux, -uy, -uz, 1.1))

  if (hit && Math.abs(hit.t - pull) < 0.42) {
    const hn = hit.normal
    const hLen = Math.hypot(hn[0], hn[2]) || 1
    const cleanN = (Math.abs(uy) < 0.1 && Math.abs(hn[1]) < 0.25)
      ? [hn[0] / hLen, 0, hn[2] / hLen]
      : hn
    return { pos: hit.point, norm: cleanN, snapped: true, deltaM: +(hit.t - pull).toFixed(4) }
  }
  return { pos: [x, y, z], norm: [ux, uy, uz], snapped: false, deltaM: 0 }
}



function makeCurvedPaperMesh(device, w, h, curl = 0.009, thickness = 0.0024) {
  const segX = 10
  const segY = 12
  const hw = w * 0.5
  const hh = h * 0.5

  function zAt(u, v) {
    const xNorm = u * 2 - 1
    const bottomDrop = Math.pow(v, 2.2)
    const cornerLift = 0.35 + 0.65 * xNorm * xNorm
    const subtleWave = 0.0012 * Math.sin(v * Math.PI) * (1 - xNorm * xNorm)
    return 0.0022 + curl * bottomDrop * cornerLift + subtleWave
  }

  const positions = []
  const normals = []
  const uvs = []
  const indices = []

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY
    const y = hh - v * h
    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX
      const x = -hw + u * w
      const z = zAt(u, v) + thickness
      const eps = 0.01
      const dzdu = (zAt(Math.min(1, u + eps), v) - zAt(Math.max(0, u - eps), v)) / (Math.min(1, u + eps) - Math.max(0, u - eps))
      const dzdv = (zAt(u, Math.min(1, v + eps)) - zAt(u, Math.max(0, v - eps))) / (Math.min(1, v + eps) - Math.max(0, v - eps))
      const dZdX = dzdu / w
      const dZdY = -dzdv / h
      let nx = -dZdX, ny = -dZdY, nz = 1.0
      const nl = Math.hypot(nx, ny, nz) || 1
      positions.push(x, y, z)
      normals.push(nx / nl, ny / nl, nz / nl)
      uvs.push(u, v)
    }
  }
  const stride = segX + 1
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * stride + ix
      const b = a + 1
      const c = a + stride
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }

  function addRim(samples, edgeNormal) {
    const base = positions.length / 3
    for (const [u, v] of samples) {
      const x = -hw + u * w
      const y = hh - v * h
      const zBack = zAt(u, v)
      const zFront = zBack + thickness
      positions.push(x, y, zFront, x, y, zBack)
      normals.push(edgeNormal[0], edgeNormal[1], edgeNormal[2], edgeNormal[0], edgeNormal[1], edgeNormal[2])
      uvs.push(u, v, u, v)
    }
    for (let i = 0; i < samples.length - 1; i++) {
      const a = base + i * 2
      const b = a + 1
      const c = a + 2
      const d = a + 3
      indices.push(a, b, c, b, d, c)
    }
  }

  const topS = [], botS = [], leftS = [], rightS = []
  for (let i = 0; i <= segX; i++) { topS.push([i / segX, 0]); botS.push([1 - i / segX, 1]) }
  for (let i = 0; i <= segY; i++) { leftS.push([0, 1 - i / segY]); rightS.push([1, i / segY]) }
  addRim(topS, [0, 1, 0])
  addRim(rightS, [1, 0, 0])
  addRim(botS, [0, -1, 0])
  addRim(leftS, [-1, 0, 0])

  return pc.createMesh(device, positions, { normals, uvs, indices })
}

function makeQuadMesh(device, w, h) {
  const hw = w * 0.5, hh = h * 0.5
  const positions = [-hw, -hh, 0, hw, -hh, 0, hw, hh, 0, -hw, hh, 0]
  const normals = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]
  const uvs = [0, 1, 1, 1, 1, 0, 0, 0]
  const indices = [0, 1, 2, 0, 2, 3]
  return pc.createMesh(device, positions, { normals, uvs, indices })
}

const PAPER_VERT = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec2 aUv0;

uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
uniform mat3 matrix_normal;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;

void main(void) {
  vec4 wp = matrix_model * vec4(aPosition, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(matrix_normal * aNormal);
  vUv = aUv0;
  gl_Position = matrix_viewProjection * wp;
}
`

const PAPER_FRAG = `
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;

uniform sampler2D uPosterMap;
uniform vec3 uAmbientLin;
uniform vec3 uCamPos;
uniform float uFocus;

vec3 srgbToLinear(vec3 c) {
  vec3 lo = c / 12.92;
  vec3 hi = pow(max((c + 0.055) / 1.055, vec3(0.0)), vec3(2.4));
  return mix(lo, hi, step(vec3(0.04045), c));
}
vec3 linearToSrgb(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return clamp(mix(lo, hi, step(vec3(0.0031308), c)), vec3(0.0), vec3(1.0));
}

void main(void) {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(uCamPos - vWorldPos);

  vec3 texSrgb = texture2D(uPosterMap, vUv).rgb;
  vec3 texLin = srgbToLinear(texSrgb);

  vec3 topLight = normalize(vec3(0.18, 0.92, 0.34));
  float ndl = max(0.0, dot(N, topLight));
  float hemi = 0.88 + 0.16 * (0.5 + 0.5 * N.y);
  float paperGrad = mix(1.03, 0.94, vUv.y);
  vec2 dEdge = min(vUv, 1.0 - vUv);
  float edgeAo = mix(0.92, 1.0, smoothstep(0.0, 0.018, min(dEdge.x, dEdge.y)));

  vec3 H = normalize(topLight + V);
  float sheen = pow(max(0.0, dot(N, H)), 14.0) * 0.028;

  vec3 litLin = texLin * uAmbientLin * (hemi * (0.90 + 0.14 * ndl) * paperGrad * edgeAo) + vec3(sheen) * uAmbientLin;
  litLin *= (1.0 + uFocus * 0.05);

  gl_FragColor = vec4(linearToSrgb(litLin), 1.0);
}
`

const PLATE_FRAG = `
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;

uniform sampler2D uPlateMap;
uniform float uOpacity;

void main(void) {
  vec4 s = texture2D(uPlateMap, vUv);
  float a = s.a * uOpacity;
  if (a < 0.008) discard;
  gl_FragColor = vec4(s.rgb, a);
}
`


const PLATE_W = 0.13, PLATE_H = 0.05
function makePlateTexture(device, text) {
  const cv = document.createElement('canvas')
  cv.width = 416; cv.height = 160
  const c = cv.getContext('2d')
  const g = c.createLinearGradient(0, 0, 0, 160)
  g.addColorStop(0, '#b4b2ad'); g.addColorStop(1, '#a19f9a')
  c.fillStyle = g
  c.beginPath(); c.roundRect(3, 3, 410, 154, 9); c.fill()
  c.strokeStyle = 'rgba(40,40,42,.45)'; c.lineWidth = 2; c.stroke()
  c.fillStyle = c.strokeStyle = '#26272a'
  const size = text.length > 8 ? 44 : 58
  c.font = `600 ${size}px "Segoe UI", system-ui, sans-serif`
  c.textBaseline = 'middle'
  const tw = c.measureText(text).width, icon = text.length > 8 ? 0 : 58
  const x = (416 - tw - icon) / 2
  if (icon) {
    c.beginPath(); c.roundRect(x, 74, 36, 30, 4); c.fill()
    c.lineWidth = 6
    c.beginPath(); c.arc(x + 18, 72, 12, Math.PI, 0); c.stroke()
  }
  c.fillText(text, x + icon, 84)
  const tex = new pc.Texture(device, {
    width: 416, height: 160, format: pc.PIXELFORMAT_RGBA8, mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR,
    addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE, anisotropy: 8
  })
  tex.setSource(cv)
  return tex
}


function makeCurtainTexture(device, { baslik, alt }, oran) {
  const W = 1024, H = Math.round(W * oran)
  const cv = document.createElement('canvas')
  cv.width = W; cv.height = H
  const c = cv.getContext('2d')
  const g = c.createLinearGradient(0, 0, W * 0.6, H)
  g.addColorStop(0, 'rgba(226,236,244,.34)'); g.addColorStop(0.5, 'rgba(190,206,220,.20)'); g.addColorStop(1, 'rgba(226,236,244,.32)')
  c.fillStyle = g; c.fillRect(0, 0, W, H)
  c.save()
  c.beginPath(); c.rect(0, 0, W, H); c.clip()
  c.fillStyle = 'rgba(255,255,255,.07)'
  for (const [x, w] of [[-120, 150], [90, 50], [620, 210]]) {
    c.beginPath(); c.moveTo(x + 420, 0); c.lineTo(x + 420 + w, 0); c.lineTo(x + w, H); c.lineTo(x, H); c.closePath(); c.fill()
  }
  c.restore()
  c.strokeStyle = 'rgba(244,248,252,.85)'; c.lineWidth = 10; c.strokeRect(5, 5, W - 10, H - 10)
  const cx = W / 2, cy = H * 0.40
  c.fillStyle = 'rgba(18,23,29,.78)'; c.beginPath(); c.arc(cx, cy, 150, 0, 7); c.fill()
  c.strokeStyle = '#e59a4c'; c.lineWidth = 9; c.beginPath(); c.arc(cx, cy, 150, 0, 7); c.stroke()
  c.strokeStyle = c.fillStyle = '#f4f1ea'; c.lineWidth = 20
  c.beginPath(); c.moveTo(cx - 42, cy - 4); c.lineTo(cx - 42, cy - 40); c.arc(cx, cy - 40, 42, Math.PI, 0); c.lineTo(cx + 42, cy - 4); c.stroke()
  c.beginPath(); c.roundRect(cx - 68, cy - 8, 136, 98, 16); c.fill()
  c.fillStyle = '#14191f'; c.beginPath(); c.arc(cx, cy + 32, 13, 0, 7); c.fill(); c.fillRect(cx - 6, cy + 36, 12, 28)
  c.fillStyle = 'rgba(18,23,29,.78)'; c.beginPath(); c.roundRect(cx - 400, cy + 200, 800, 190, 28); c.fill()
  c.textAlign = 'center'; c.textBaseline = 'middle'
  c.fillStyle = '#f4f1ea'; c.font = '700 76px "Segoe UI", system-ui, sans-serif'; c.fillText(baslik, cx, cy + 268)
  c.fillStyle = '#e59a4c'; c.font = '600 46px "Segoe UI", system-ui, sans-serif'; c.fillText(alt, cx, cy + 340)
  const tex = new pc.Texture(device, {
    width: W, height: H, format: pc.PIXELFORMAT_RGBA8, mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR,
    addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE, anisotropy: 8
  })
  tex.setSource(cv)
  return tex
}

function makeContactShadowTexture(device) {
  const size = 256
  const cv = document.createElement('canvas')
  cv.width = size
  cv.height = size
  const ctx = cv.getContext('2d')
  ctx.clearRect(0, 0, size, size)

  const padX = 22
  const padTop = 16
  const padBot = 30
  ctx.save()
  ctx.shadowColor = 'rgba(12, 14, 18, 0.44)'
  ctx.shadowBlur = 18
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = 6
  ctx.fillStyle = 'rgba(14, 16, 20, 0.36)'
  ctx.fillRect(padX, padTop, size - padX * 2, size - padTop - padBot)
  ctx.restore()

  for (const cx of [padX + 12, size - padX - 12]) {
    const g = ctx.createRadialGradient(cx, size - padBot + 4, 2, cx, size - padBot + 4, 34)
    g.addColorStop(0, 'rgba(10, 12, 16, 0.24)')
    g.addColorStop(1, 'rgba(10, 12, 16, 0)')
    ctx.fillStyle = g
    ctx.fillRect(0, size - padBot - 32, size, 64)
  }

  const tex = new pc.Texture(device, {
    name: 'poster_temas_golge',
    width: size,
    height: size,
    format: pc.PIXELFORMAT_RGBA8,
    mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
    magFilter: pc.FILTER_LINEAR,
    addressU: pc.ADDRESS_CLAMP_TO_EDGE,
    addressV: pc.ADDRESS_CLAMP_TO_EDGE,
    flipY: false
  })
  tex.setSource(cv)
  return tex
}

function makePaperMaterial(tex, ambientSrgb) {
  const mat = new pc.ShaderMaterial({
    uniqueName: 'kagit_poster_shader',
    attributes: {
      aPosition: pc.SEMANTIC_POSITION,
      aNormal: pc.SEMANTIC_NORMAL,
      aUv0: pc.SEMANTIC_TEXCOORD0
    },
    vertexGLSL: PAPER_VERT,
    fragmentGLSL: PAPER_FRAG
  })
  mat.cull = pc.CULLFACE_BACK
  mat.depthTest = true
  mat.depthWrite = true
  mat.blendType = pc.BLEND_NONE
  const ambLin = (ambientSrgb || [0.84, 0.84, 0.84]).map(srgbToLin)
  mat.setParameter('uPosterMap', tex)
  mat.setParameter('uAmbientLin', new Float32Array(ambLin))
  mat.setParameter('uFocus', 0.0)

  mat.depthBias = -4
  mat.slopeDepthBias = -4
  mat.update()
  return mat
}

function makePlateMaterial(tex) {
  const mat = new pc.ShaderMaterial({
    uniqueName: 'kapi_levhasi_shader',
    attributes: {
      aPosition: pc.SEMANTIC_POSITION,
      aNormal: pc.SEMANTIC_NORMAL,
      aUv0: pc.SEMANTIC_TEXCOORD0
    },
    vertexGLSL: PAPER_VERT,
    fragmentGLSL: PLATE_FRAG
  })
  mat.cull = pc.CULLFACE_BACK
  mat.depthTest = true
  mat.depthWrite = false
  mat.blendType = pc.BLEND_NORMAL
  mat.setParameter('uPlateMap', tex)
  mat.setParameter('uOpacity', 0)
  mat.update()
  return mat
}

function makeShadowMaterial(tex) {
  const mat = new pc.ShaderMaterial({
    uniqueName: 'poster_golge_shader',
    attributes: {
      aPosition: pc.SEMANTIC_POSITION,
      aNormal: pc.SEMANTIC_NORMAL,
      aUv0: pc.SEMANTIC_TEXCOORD0
    },
    vertexGLSL: PAPER_VERT,
    fragmentGLSL: `
      varying vec2 vUv;
      uniform sampler2D uShadowMap;
      void main(void) {
        vec4 s = texture2D(uShadowMap, vUv);
        if (s.a < 0.005) discard;
        gl_FragColor = s;
      }
    `
  })
  mat.cull = pc.CULLFACE_BACK
  mat.depthTest = true
  mat.depthWrite = false
  mat.blendType = pc.BLEND_NORMAL
  mat.depthBias = -1.5
  mat.slopeDepthBias = -1.5
  mat.setParameter('uShadowMap', tex)
  mat.update()
  return mat
}



function loadState(key) {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return { found: new Set(), visited: new Set(), notes: Array(11).fill(''), sonuc: null, solvedMsg: '', elapsedMs: 0 }
    const obj = JSON.parse(raw)
    if (Array.isArray(obj)) return { found: new Set(obj), visited: new Set(), notes: Array(11).fill(''), sonuc: null, solvedMsg: '', elapsedMs: 0 }
    const notes = Array.isArray(obj.notes) && obj.notes.length === 11
      ? obj.notes.map(v => String(v || '').slice(0, 1))
      : Array(11).fill('')
    return {
      found: new Set(Array.isArray(obj.found) ? obj.found : []),
      visited: new Set(Array.isArray(obj.visited) ? obj.visited : []),
      notes,
      sonuc: (obj.sonuc && typeof obj.sonuc === 'object') ? obj.sonuc : null,
      solvedMsg: typeof obj.solvedMsg === 'string' ? obj.solvedMsg : '',
      elapsedMs: Number(obj.elapsedMs) || 0
    }
  } catch {
    return { found: new Set(), visited: new Set(), notes: Array(11).fill(''), sonuc: null, solvedMsg: '', elapsedMs: 0 }
  }
}

function saveState(key, found, visited, notes, sonuc, solvedMsg, elapsedMs) {
  try {
    localStorage.setItem(key, JSON.stringify({
      found: [...found],
      visited: [...visited],
      notes,
      sonuc,
      solvedMsg: solvedMsg || '',
      elapsedMs: Math.round(elapsedMs || 0)
    }))
  } catch {  }
}

const MUTE_STORAGE_KEY = 'okul3b_foto_ses_kapali'

class SubtleSound {
  constructor() {
    this.ctx = null
    this.muted = false
    try { this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === '1' } catch {}
  }
  setMuted(v) {
    this.muted = !!v
    try { localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? '1' : '0') } catch {}
    return this.muted
  }
  toggleMute() { return this.setMuted(!this.muted) }
  unlock() {
    if (this.muted) return
    try {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return
      if (!this.ctx) this.ctx = new AC()
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
    } catch {}
  }
  scheduleCollect(ctx, t0, isFinal) {
    const master = ctx.createGain()
    master.gain.setValueAtTime(0.85, t0)
    master.connect(ctx.destination)

    const sr = ctx.sampleRate || 44100
    const nLen = Math.floor(sr * 0.14)
    const buf = ctx.createBuffer(1, nLen, sr)
    const ch = buf.getChannelData(0)
    let seed = 1337
    for (let i = 0; i < nLen; i++) {
      seed = (seed * 16807) % 2147483647
      ch[i] = ((seed / 2147483647) * 2 - 1)
    }
    const noise = ctx.createBufferSource()
    noise.buffer = buf
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(1450, t0)
    bp.frequency.exponentialRampToValueAtTime(2400, t0 + 0.11)
    bp.Q.value = 1.25
    const nGain = ctx.createGain()
    nGain.gain.setValueAtTime(0.0001, t0)
    nGain.gain.linearRampToValueAtTime(0.048, t0 + 0.022)
    nGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.13)
    noise.connect(bp).connect(nGain).connect(master)
    noise.start(t0)
    noise.stop(t0 + 0.14)

    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(2100, t0)
    lp.connect(master)

    const notes = isFinal ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 783.99]
    const step = isFinal ? 0.072 : 0.075
    notes.forEach((freq, i) => {
      const t = t0 + 0.045 + i * step
      const decay = isFinal ? 0.38 : 0.24
      const osc1 = ctx.createOscillator()
      const osc2 = ctx.createOscillator()
      const g1 = ctx.createGain()
      const g2 = ctx.createGain()
      osc1.type = 'sine'
      osc2.type = 'triangle'
      osc1.frequency.setValueAtTime(freq, t)
      osc2.frequency.setValueAtTime(freq * 2, t)
      g1.gain.setValueAtTime(0.0001, t)
      g1.gain.linearRampToValueAtTime(0.088, t + 0.012)
      g1.gain.exponentialRampToValueAtTime(0.0001, t + decay)
      g2.gain.setValueAtTime(0.0001, t)
      g2.gain.linearRampToValueAtTime(0.014, t + 0.008)
      g2.gain.exponentialRampToValueAtTime(0.0001, t + decay * 0.45)
      osc1.connect(g1).connect(lp)
      osc2.connect(g2).connect(lp)
      osc1.start(t); osc1.stop(t + decay + 0.03)
      osc2.start(t); osc2.stop(t + decay * 0.5 + 0.02)
    })
  }
  playCollect(isFinal) {
    if (this.muted) return
    try {
      this.unlock()
      if (!this.ctx) return
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().then(() => {
          if (this.ctx && !this.muted) this.scheduleCollect(this.ctx, this.ctx.currentTime + 0.005, !!isFinal)
        }).catch(() => {})
      } else {
        this.scheduleCollect(this.ctx, this.ctx.currentTime + 0.005, !!isFinal)
      }
    } catch {}
  }

}



function injectStyles() {
  if (document.getElementById('poster-oyun-css')) return
  const s = document.createElement('style')
  s.id = 'poster-oyun-css'
  s.textContent = `
  :root {
    --p-font: 'Segoe UI', system-ui, -apple-system, sans-serif;
    --p-bg: rgba(20, 18, 17, 0.84);
    --p-bg-solid: #171514;
    --p-surface: rgba(245, 241, 233, 0.06);
    --p-border: rgba(245, 241, 233, 0.16);
    --p-ink: #f5f1e9;
    --p-muted: #b0a99f;
    --p-accent: #e28d45;
    --p-accent-soft: rgba(226, 141, 69, 0.18);
  }
  .p-hud, .p-hud * { box-sizing: border-box; font-family: var(--p-font); }
  .p-hud { position: fixed; inset: 0; pointer-events: none; z-index: 22; color: var(--p-ink); user-select: none; -webkit-user-select: none; }
  .p-hud[hidden] { display: none !important; }
  .p-hud button, .p-hud a, .p-hud input { pointer-events: auto; font: inherit; color: inherit; text-decoration: none; -webkit-tap-highlight-color: transparent; }
  .p-hud [hidden] { display: none !important; }

  .p-top-left { position: fixed; top: max(16px, env(safe-area-inset-top)); left: max(16px, env(safe-area-inset-left)); display: flex; align-items: center; gap: 7px; }
  .p-pill {
    display: inline-flex; align-items: center; gap: 8px; height: 38px; padding: 0 13px;
    border-radius: 7px; background: var(--p-bg); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
    border: 1px solid var(--p-border); color: var(--p-ink); font-size: 13px; font-weight: 600;
    cursor: pointer; transition: background .15s ease, border-color .15s ease, transform .18s ease;
  }
  .p-pill:hover { background: rgba(30, 27, 25, 0.94); border-color: rgba(245, 241, 233, 0.30); }
  .p-pill-menu { padding: 0 11px; color: var(--p-muted); font-weight: 600; }
  .p-pill-menu:hover { color: var(--p-ink); }
  .p-pill-counter { border-color: rgba(226, 141, 69, 0.46); }
  .p-pill-counter.is-bump { transform: scale(1.08); border-color: var(--p-accent); background: rgba(226, 141, 69, 0.24); }
  .p-pill-counter img { width: 17px; height: 17px; object-fit: contain; opacity: 0.94; }
  .p-pill-counter strong { font-variant-numeric: tabular-nums; color: var(--p-accent); font-size: 14px; font-weight: 700; }
  .p-pill-counter span { color: var(--p-muted); font-size: 12px; font-weight: 500; }
  .p-pill-hint.is-active { border-color: var(--p-accent); background: rgba(226, 141, 69, 0.16); color: #f6e7d4; }
  .p-pill-sound { width: 38px; padding: 0; justify-content: center; color: var(--p-ink); }
  .p-pill-sound svg { width: 16px; height: 16px; display: block; }
  .p-pill-sound.is-muted { color: var(--p-muted); opacity: 0.72; }

  .p-fly-card {
    position: fixed; top: 0; left: 0; z-index: 45; pointer-events: none;
    transform-origin: center center; will-change: transform, opacity;
    border-radius: 2px; overflow: hidden;
    box-shadow: 0 14px 36px rgba(0, 0, 0, 0.52), 0 2px 6px rgba(0, 0, 0, 0.35);
    border: 1px solid rgba(255, 255, 255, 0.16);
  }
  .p-fly-card img { width: 100%; height: 100%; display: block; object-fit: cover; }

  .p-banner {
    position: fixed; top: 16px; left: 50%; transform: translate(-50%, -8px); opacity: 0;
    max-width: min(490px, calc(100vw - 340px)); padding: 9px 16px; border-radius: 7px;
    background: var(--p-bg); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
    border: 1px solid var(--p-border); color: var(--p-ink); font-size: 13.5px; line-height: 1.4;
    transition: opacity .22s ease, transform .22s ease; pointer-events: none; text-align: center;
  }
  .p-banner.is-show { opacity: 1; transform: translate(-50%, 0); }
  .p-banner b { color: var(--p-accent); font-weight: 700; }

  .p-prompt {
    position: fixed; left: 50%; bottom: 28px; transform: translate(-50%, 10px); opacity: 0; visibility: hidden;
    display: inline-flex; align-items: center; gap: 12px; padding: 11px 18px; border-radius: 12px;
    background: rgba(18, 23, 29, 0.92); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
    border: 1px solid rgba(226, 141, 69, 0.55); cursor: pointer; pointer-events: none;
    transition: opacity .16s ease, transform .16s ease, visibility .16s ease; white-space: nowrap;
  }
  .p-prompt:not(.is-show), .p-prompt:not(.is-show) * { pointer-events: none !important; }
  .p-prompt.is-show { opacity: 1; visibility: visible; transform: translate(-50%, 0); pointer-events: auto; }
  .p-prompt-title { font-size: 14px; font-weight: 700; color: var(--p-ink); }
  .p-prompt-act { font-size: 12.5px; color: var(--p-accent); font-weight: 600; padding-left: 10px; border-left: 1px solid var(--p-border); }

  
  .p-offer {
    position: fixed; left: 50%; bottom: 28px; transform: translate(-50%, 10px); opacity: 0; visibility: hidden;
    display: inline-flex; align-items: center; gap: 12px; padding: 10px 14px 10px 16px; border-radius: 11px;
    background: rgba(20, 18, 17, 0.94); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
    border: 1px solid rgba(226, 141, 69, 0.55); pointer-events: none;
    transition: opacity .18s ease, transform .18s ease, visibility .18s ease; z-index: 28;
    max-width: calc(100vw - 24px);
  }
  .p-offer:not(.is-show), .p-offer:not(.is-show) * { pointer-events: none !important; }
  .p-offer.is-show { opacity: 1; visibility: visible; transform: translate(-50%, 0); pointer-events: auto; }
  .p-offer-txt { font-size: 13.5px; color: var(--p-ink); }
  .p-offer-go {
    padding: 7px 13px; border-radius: 7px; border: none;
    background: var(--p-accent); color: #161311; font-size: 13px; font-weight: 700; cursor: pointer;
    white-space: nowrap;
  }
  .p-offer-go:hover { filter: brightness(1.06); }
  .p-offer-x {
    width: 28px; height: 28px; border-radius: 6px; border: 1px solid var(--p-border);
    background: transparent; color: var(--p-muted); font-size: 17px; cursor: pointer; display: grid; place-items: center;
  }
  .p-offer-x:hover { color: var(--p-ink); }

  .p-dialog, .p-map-rooms, .p-viewer, .p-viewer-stage { scrollbar-width: thin; scrollbar-color: rgba(244, 241, 234, 0.22) transparent; }
  .p-dialog::-webkit-scrollbar, .p-map-rooms::-webkit-scrollbar, .p-viewer::-webkit-scrollbar, .p-viewer-stage::-webkit-scrollbar { width: 6px; height: 6px; }
  .p-dialog::-webkit-scrollbar-track, .p-map-rooms::-webkit-scrollbar-track, .p-viewer::-webkit-scrollbar-track, .p-viewer-stage::-webkit-scrollbar-track { background: transparent; }
  .p-dialog::-webkit-scrollbar-thumb, .p-map-rooms::-webkit-scrollbar-thumb, .p-viewer::-webkit-scrollbar-thumb, .p-viewer-stage::-webkit-scrollbar-thumb { background: rgba(244, 241, 234, 0.22); border-radius: 999px; }

  .p-reticle {
    position: fixed; left: 50%; top: 50%; width: 6px; height: 6px; margin: -3px 0 0 -3px;
    border-radius: 50%; background: rgba(244, 241, 234, 0.65); box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.35);
    opacity: 0; transition: opacity .15s ease, transform .15s ease, background .15s ease;
  }
  .p-reticle.is-lock { opacity: 0.72; }
  .p-reticle.is-lock.is-target { opacity: 1; transform: scale(1.65); background: var(--p-accent); }

  
  .p-walk-tip {
    position: fixed; left: 16px; bottom: 16px; padding: 9px 14px; border-radius: 9px;
    background: rgba(18, 21, 25, 0.84); backdrop-filter: blur(8px);
    border: 1px solid var(--p-border);
    font-size: 12.5px; color: var(--p-ink); transition: opacity .35s ease;
    max-width: calc(100vw - 32px); pointer-events: none;
  }
  .p-walk-tip.is-hidden { opacity: 0; pointer-events: none; }

  
  .p-map-backdrop {
    position: fixed; inset: 0; background: rgba(9, 12, 16, 0.64);
    backdrop-filter: blur(5px); -webkit-backdrop-filter: blur(5px); pointer-events: auto; z-index: 30;
  }
  .p-map-wrap {
    position: fixed; top: max(16px, env(safe-area-inset-top)); right: max(16px, env(safe-area-inset-right)); width: 118px; padding: 7px 7px 6px; border-radius: 12px;
    background: var(--p-bg); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
    border: 1px solid var(--p-border); pointer-events: auto; cursor: pointer; z-index: 31;
    transition: border-color .16s ease;
  }
  .p-map-wrap:hover { border-color: rgba(244, 241, 234, 0.32); }
  .p-map-head { display: none; align-items: flex-start; justify-content: space-between; margin-bottom: 12px; }
  .p-map-kicker { font-size: 11px; font-weight: 700; letter-spacing: 1.4px; color: var(--p-accent); margin-bottom: 2px; }
  .p-map-title { font-size: 18px; font-weight: 700; color: var(--p-ink); }
  .p-map-close {
    width: 32px; height: 32px; border-radius: 8px; border: 1px solid var(--p-border);
    background: var(--p-surface); color: var(--p-ink); font-size: 20px; line-height: 1;
    cursor: pointer; display: grid; place-items: center;
  }
  .p-map-close:hover { background: rgba(255, 255, 255, 0.14); }
  .p-map-body { display: block; }
  .p-map-stage { width: 100%; aspect-ratio: 33.8 / 64.0; display: flex; align-items: center; justify-content: center; }
  .p-map-svg { width: 100%; height: 100%; display: block; }
  .p-map-side { display: none; }
  .p-map-foot { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-top: 5px; padding: 0 2px; font-size: 11px; color: var(--p-muted); }
  .p-map-loc { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .p-map-hint { color: var(--p-accent); font-weight: 700; flex-shrink: 0; }

  .p-map-wrap.is-expanded {
    top: 50%; right: auto; left: 50%; transform: translate(-50%, -50%);
    width: min(640px, 92vw); max-height: 88vh; max-height: 88dvh; padding: 20px 22px 18px; border-radius: 16px;
    background: var(--p-bg-solid); border-color: rgba(244, 241, 234, 0.22); cursor: default;
    display: flex; flex-direction: column;
  }
  .p-map-wrap.is-expanded .p-map-head { display: flex; }
  .p-map-wrap.is-expanded .p-map-body { display: grid; grid-template-columns: minmax(0, 1fr) 230px; gap: 20px; align-items: start; overflow-y: auto; touch-action: pan-y; }
  .p-map-wrap.is-expanded .p-map-stage { max-height: calc(88vh - 120px); max-height: calc(88dvh - 120px); cursor: crosshair; }
  .p-map-wrap.is-expanded .p-map-side { display: flex; flex-direction: column; gap: 10px; }
  .p-map-wrap.is-expanded .p-map-foot { display: none; }

  .p-map-side-lbl { font-size: 11px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; color: var(--p-muted); }
  .p-map-side-sub { margin-top: 8px; opacity: 0.72; }
  .p-map-rooms { display: flex; flex-direction: column; gap: 5px; max-height: 50vh; max-height: 50dvh; overflow-y: auto; padding-right: 2px; }
  .p-room-chip {
    display: flex; align-items: center; gap: 8px; width: 100%; padding: 8px 10px; border-radius: 8px;
    background: var(--p-surface); border: 1px solid transparent; text-align: left; cursor: pointer;
    font-size: 13px; color: var(--p-ink); transition: background .14s ease, border-color .14s ease;
  }
  .p-room-chip.is-open:hover { background: rgba(255, 255, 255, 0.11); border-color: rgba(244, 241, 234, 0.2); }
  .p-room-chip.is-here { border-color: var(--p-accent); background: var(--p-accent-soft); }
  .p-room-chip.is-closed { opacity: 0.45; cursor: not-allowed; }
  .p-rc-dot { width: 7px; height: 7px; border-radius: 50%; background: rgba(244, 241, 234, 0.28); flex-shrink: 0; }
  .p-room-chip.is-visited .p-rc-dot { background: var(--p-accent); }
  .p-rc-name { flex: 1; font-weight: 500; }
  .p-rc-tag { font-size: 11px; color: var(--p-muted); }
  .p-room-chip.is-open:hover .p-rc-tag { color: var(--p-accent); }
  .p-map-legend { display: flex; gap: 12px; flex-wrap: wrap; font-size: 11.5px; color: var(--p-muted); padding-top: 8px; border-top: 1px solid var(--p-border); }
  .p-lg { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 5px; vertical-align: middle; }
  .p-lg-me { background: var(--p-ink); }
  .p-lg-vis { background: rgba(212, 132, 53, 0.55); border: 1px solid var(--p-accent); }
  .p-lg-post { background: var(--p-accent); }
  .p-map-note { font-size: 12px; color: var(--p-muted); line-height: 1.4; }
  .p-map-note.is-alert { color: var(--p-accent); font-weight: 600; }

  .pm-shell { fill: #12171d; stroke: rgba(244, 241, 234, 0.22); stroke-width: .35; }
  .pm-blocks rect { fill: #1a212a; stroke: rgba(255, 255, 255, 0.05); stroke-width: .2; }
  .pm-corr-closed { fill: #202832; opacity: 0.58; }
  .pm-corr-open { fill: #2c3744; }
  .pm-walkable { fill: #394859; }
  .pm-area-vis { fill: rgba(212, 132, 53, 0.20); stroke: rgba(212, 132, 53, 0.45); stroke-width: .22; }
  .pm-room { fill: #202832; stroke: rgba(244, 241, 234, 0.22); stroke-width: .3; stroke-linejoin: round; }
  .pm-room.is-open { fill: #394859; stroke: rgba(244, 241, 234, 0.56); stroke-width: .38; }
  .pm-room.is-open.is-visited { fill: rgba(212, 132, 53, 0.28); stroke: var(--p-accent); }
  .pm-room.is-closed { opacity: 0.45; }
  .pm-room-lbl { fill: var(--p-ink); font: 700 2.5px var(--p-font); pointer-events: none; }
  .pm-room-lbl.is-closed { fill: rgba(244, 241, 234, 0.4); }
  .p-map-wrap:not(.is-expanded) .pm-room-lbl { font-size: 3.6px; }
  .pm-gal { fill: #0e1318; stroke: rgba(244, 241, 234, 0.26); stroke-width: .26; stroke-dasharray: .8 .5; }
  .pm-sub-lbl, .pm-area-lbl { fill: rgba(244, 241, 234, 0.52); font: 600 1.45px var(--p-font); display: none; pointer-events: none; }
  .p-map-wrap.is-expanded .pm-sub-lbl, .p-map-wrap.is-expanded .pm-area-lbl { display: block; }
  .pm-stair-bg { fill: #1c242d; }
  .pm-stair-step { stroke: rgba(244, 241, 234, 0.3); stroke-width: .18; }
  .pm-hint-outer { fill: rgba(212, 132, 53, 0.14); stroke: var(--p-accent); stroke-width: .38; stroke-dasharray: 1.1 .7; }
  .pm-hint-inner { fill: rgba(212, 132, 53, 0.24); }
  .pm-mark-ring { fill: rgba(212, 132, 53, 0.26); stroke: var(--p-accent); stroke-width: .28; }
  .pm-mark-dot { fill: var(--p-accent); }
  .pm-mark-num { fill: #14191f; font: 800 1.15px var(--p-font); display: none; pointer-events: none; }
  .p-map-wrap.is-expanded .pm-mark-num { display: block; }
  .pm-me-halo { fill: rgba(244, 241, 234, 0.22); }
  .pm-me-arrow { fill: var(--p-ink); stroke: #12171d; stroke-width: .26; stroke-linejoin: round; }

  
  .p-modal-bg {
    position: fixed; inset: 0; background: rgba(9, 12, 16, 0.74);
    backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
    display: grid; place-items: center; padding: 18px; pointer-events: auto; z-index: 40;
  }
  .p-dialog {
    width: min(900px, 100%); max-height: 90vh; max-height: 90dvh; overflow-y: auto; touch-action: pan-y;
    background: var(--p-bg-solid); border: 1px solid rgba(244, 241, 234, 0.2);
    border-radius: 16px; padding: 22px 24px 20px; color: var(--p-ink);
  }
  .p-x-btn {
    width: 32px; height: 32px; border-radius: 8px; border: 1px solid var(--p-border);
    background: var(--p-surface); color: var(--p-ink); font-size: 20px; line-height: 1;
    cursor: pointer; display: grid; place-items: center;
  }
  .p-x-btn:hover { background: rgba(255, 255, 255, 0.14); }
  .p-dialog-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
  .p-dialog-kicker { font-size: 11px; font-weight: 700; letter-spacing: 1.4px; color: var(--p-accent); margin-bottom: 3px; }
  .p-dialog h2 { margin: 0; font-size: 22px; font-weight: 700; }
  .p-dialog-sub { margin: 4px 0 0; font-size: 13.5px; color: var(--p-muted); line-height: 1.45; }

  
  .p-secret-box {
    margin: 0 0 18px; padding: 16px 18px; border-radius: 12px;
    background: rgba(245, 241, 233, 0.04); border: 1px solid var(--p-border);
  }
  .p-secret-box.is-ready {
    border-color: rgba(226, 141, 69, 0.55);
    background: rgba(226, 141, 69, 0.08);
  }
  .p-secret-box.is-solved {
    border-color: rgba(124, 212, 152, 0.55);
    background: rgba(124, 212, 152, 0.08);
  }
  .p-secret-head {
    display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap;
    margin-bottom: 12px;
  }
  .p-secret-title { font-size: 13px; font-weight: 700; letter-spacing: 0.9px; text-transform: uppercase; color: var(--p-accent); }
  .p-secret-state { font-size: 12.5px; color: var(--p-muted); }
  .p-slots-row {
    display: flex; align-items: center; gap: 18px; flex-wrap: wrap;
  }
  .p-slots-group { display: flex; gap: 6px; }
  .p-slot {
    display: flex; flex-direction: column; align-items: center; gap: 4px;
  }
  .p-slot input {
    width: 40px; height: 46px; text-align: center; text-transform: uppercase;
    font-size: 20px; font-weight: 700; border-radius: 8px;
    border: 1.5px solid rgba(245, 241, 233, 0.24);
    background: rgba(14, 12, 11, 0.72); color: var(--p-ink);
    outline: none; transition: border-color .15s ease, background .15s ease;
  }
  .p-slot input:focus { border-color: var(--p-accent); background: rgba(226, 141, 69, 0.14); }
  .p-slot input:disabled {
    opacity: 0.36; cursor: not-allowed; background: rgba(245, 241, 233, 0.03);
    border-style: dashed;
  }
  .p-slot span {
    font-size: 10.5px; font-weight: 600; color: var(--p-muted);
    font-variant-numeric: tabular-nums;
  }
  .p-slot.is-found span { color: var(--p-accent); }
  .p-secret-actions {
    display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: 14px;
  }
  .p-secret-msg { font-size: 13px; color: var(--p-muted); line-height: 1.4; flex: 1; min-width: 200px; }
  .p-secret-msg.is-err { color: #f0b175; }
  .p-secret-msg.is-ok { color: #9ce0b2; font-weight: 600; }

  .p-book-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; }
  .p-book-card {
    border-radius: 12px; border: 1px solid var(--p-border); background: var(--p-surface);
    overflow: hidden; text-align: left; padding: 0; cursor: pointer; display: flex; flex-direction: column;
    transition: border-color .15s ease, transform .15s ease;
  }
  .p-book-card.is-found:hover { border-color: var(--p-accent); transform: translateY(-2px); }
  .p-book-card.is-locked { cursor: default; opacity: 0.78; }
  .p-book-card.is-future { cursor: default; opacity: 0.48; border-style: dashed; }
  .p-book-thumb {
    width: 100%; aspect-ratio: 3 / 4; background: #10151b; display: grid; place-items: center;
    overflow: hidden; border-bottom: 1px solid var(--p-border);
  }
  .p-book-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .p-book-empty { text-align: center; padding: 14px; color: var(--p-muted); font-size: 12px; }
  .p-book-empty strong { display: block; font-size: 24px; color: rgba(244, 241, 234, 0.25); margin-bottom: 6px; }
  .p-book-meta { padding: 10px 12px 11px; }
  .p-book-no { font-size: 11px; font-weight: 700; color: var(--p-accent); letter-spacing: 0.8px; }
  .p-book-name { font-size: 13.5px; font-weight: 700; margin-top: 2px; color: var(--p-ink); }
  .p-book-desc { font-size: 12px; color: var(--p-muted); margin-top: 4px; line-height: 1.35; }

  .p-book-foot { display: flex; justify-content: space-between; align-items: center; margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--p-border); gap: 12px; flex-wrap: wrap; }
  .p-btn-link { background: none; border: none; color: var(--p-muted); font-size: 12.5px; cursor: pointer; padding: 6px 2px; text-decoration: underline; }
  .p-btn-link:hover { color: var(--p-ink); }

  .p-book-head-right { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
  .p-book-tabs {
    display: inline-flex; padding: 3px; border-radius: 8px;
    background: rgba(255, 255, 255, 0.05); border: 1px solid var(--p-border);
  }
  .p-book-tab {
    padding: 5px 12px; border-radius: 6px; border: none; background: transparent;
    color: var(--p-muted); font-size: 12.5px; font-weight: 600; cursor: pointer;
    white-space: nowrap; transition: background .15s ease, color .15s ease;
  }
  .p-book-tab.is-active { background: var(--p-accent); color: #161311; font-weight: 700; }

  .p-dialog.is-wall-mode { width: min(1040px, 95vw); }
  .p-wall-wrap {
    border-radius: 12px; padding: 26px 24px 22px;
    background:
      radial-gradient(ellipse 80% 50% at 50% 0%, rgba(244, 232, 214, 0.08) 0%, rgba(244, 232, 214, 0.0) 65%),
      linear-gradient(180deg, #25211e 0%, #1b1816 100%);
    border: 1px solid rgba(245, 241, 233, 0.14);
  }
  .p-wall-grid {
    display: grid; grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 18px; align-items: start;
  }
  .p-wall-item {
    position: relative; padding: 0; border: none; background: transparent; cursor: pointer;
    text-align: left; display: flex; flex-direction: column; gap: 8px;
    transition: transform .22s ease;
  }
  .p-wall-item:hover { transform: rotate(0deg) translateY(-4px) scale(1.03) !important; z-index: 2; }
  .p-wall-sheet {
    position: relative; width: 100%; aspect-ratio: 3 / 4; overflow: visible;
    box-shadow: 0 12px 24px rgba(0, 0, 0, 0.48), 0 2px 5px rgba(0, 0, 0, 0.32);
  }
  .p-wall-sheet img { width: 100%; height: 100%; display: block; object-fit: cover; border-radius: 1px; }
  .p-wall-tape {
    position: absolute; top: -7px; left: 50%; width: 38px; height: 14px;
    margin-left: -19px; border-radius: 1px;
    background: rgba(236, 226, 204, 0.34);
    border: 1px solid rgba(255, 255, 255, 0.12);
    pointer-events: none;
  }
  .p-wall-cap {
    font-size: 11.5px; color: rgba(245, 241, 233, 0.78); font-weight: 600;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .p-wall-cap b { color: var(--p-accent); margin-right: 5px; font-variant-numeric: tabular-nums; }
  .p-wall-note {
    margin-top: 18px; padding-top: 12px;
    border-top: 1px solid rgba(245, 241, 233, 0.10);
    font-size: 12px; color: var(--p-muted); display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap;
  }
  .p-btn-primary {
    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
    padding: 10px 18px; border-radius: 10px; border: 1px solid var(--p-accent);
    background: var(--p-accent); color: #14191f; font-size: 14px; font-weight: 700; cursor: pointer;
  }
  .p-btn-primary:hover { filter: brightness(1.06); }
  .p-btn-primary:disabled { opacity: 0.45; cursor: not-allowed; filter: none; }
  .p-btn-ghost {
    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
    padding: 10px 16px; border-radius: 10px; border: 1px solid var(--p-border);
    background: var(--p-surface); color: var(--p-ink); font-size: 13.5px; font-weight: 600; cursor: pointer;
  }
  .p-btn-ghost:hover { background: rgba(255, 255, 255, 0.12); }

  
  .p-viewer {
    width: min(860px, 100%); max-height: 90vh; max-height: 90dvh; display: grid; grid-template-columns: minmax(0, 440px) minmax(0, 1fr);
    gap: 22px; background: var(--p-bg-solid); border: 1px solid rgba(244, 241, 234, 0.2);
    border-radius: 16px; padding: 20px; align-items: center; overflow-y: auto; touch-action: pan-y;
  }
  .p-viewer-stage {
    width: 100%; max-height: 76vh; max-height: 76dvh; overflow: auto; border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.10); background: #0f0d0c; cursor: zoom-in;
    touch-action: pan-x pan-y; -webkit-overflow-scrolling: touch;
  }
  .p-viewer-stage.is-zoomed { cursor: zoom-out; }
  .p-viewer-img { width: 100%; height: auto; display: block; transition: width .2s ease; }
  .p-viewer-stage.is-zoomed .p-viewer-img { width: 190%; max-width: none; }
  .p-viewer-info h3 { margin: 6px 0 8px; font-size: 24px; font-weight: 700; }
  .p-viewer-info p { margin: 0 0 12px; font-size: 14.5px; line-height: 1.5; color: var(--p-muted); }
  .p-viewer-wink {
    padding: 10px 12px; border-radius: 8px; margin: 12px 0 18px;
    background: rgba(245, 241, 233, 0.04); border-left: 2px solid var(--p-accent);
    font-size: 13px; font-style: italic; color: rgba(245, 241, 233, 0.84);
  }
  .p-viewer-btns { display: flex; gap: 10px; flex-wrap: wrap; }

  .p-win-dialog { width: min(480px, 100%); text-align: left; }
  .p-win-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 18px 0 20px; }
  .p-stat { padding: 12px; border-radius: 10px; background: var(--p-surface); border: 1px solid var(--p-border); }
  .p-stat strong { display: block; font-size: 20px; font-weight: 700; color: var(--p-ink); font-variant-numeric: tabular-nums; }
  .p-stat span { font-size: 11.5px; color: var(--p-muted); }
  .p-win-actions { display: flex; flex-direction: column; gap: 9px; }

  @media (max-width: 680px), (pointer: coarse) {
    .p-top-left { top: max(10px, env(safe-area-inset-top)); left: max(10px, env(safe-area-inset-left)); gap: 6px; }
    .p-pill { height: 36px; padding: 0 10px; font-size: 12.5px; gap: 6px; }
    .p-pill-counter span { display: none; }
    .p-map-wrap { top: max(10px, env(safe-area-inset-top)); right: max(10px, env(safe-area-inset-right)); width: 92px; padding: 5px 5px 4px; }
    .p-map-wrap.is-expanded { width: 94vw; padding: 16px; }
    .p-map-wrap.is-expanded .p-map-body { grid-template-columns: 1fr; gap: 14px; }
    .p-map-wrap.is-expanded .p-map-stage { max-height: 46vh; max-height: 46dvh; }
    .p-banner { top: max(54px, calc(44px + env(safe-area-inset-top))); left: max(10px, env(safe-area-inset-left)); right: max(112px, calc(102px + env(safe-area-inset-right))); transform: translateY(-8px); max-width: none; font-size: 12.5px; padding: 8px 12px; text-align: left; }
    .p-banner.is-show { transform: translateY(0); }
    .p-prompt { bottom: max(20px, env(safe-area-inset-bottom)); padding: 10px 14px; max-width: calc(100vw - 24px); }
    .p-prompt-title { font-size: 13px; }
    .p-prompt-act { font-size: 12px; }
    .p-offer {
      bottom: max(18px, env(safe-area-inset-bottom));
      display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center;
      gap: 9px 10px; padding: 11px 12px; width: min(336px, calc(100vw - 24px));
    }
    .p-offer-txt { font-size: 12.5px; line-height: 1.35; grid-column: 1; grid-row: 1; }
    .p-offer-x { grid-column: 2; grid-row: 1; }
    .p-offer-go { grid-column: 1 / -1; grid-row: 2; width: 100%; padding: 9px 13px; text-align: center; }
    
    .p-walk-tip { top: auto; bottom: max(74px, calc(66px + env(safe-area-inset-bottom))); left: 12px; right: 12px; transform: none; margin-left: 0; width: auto; max-width: none; text-align: center; font-size: 12px; padding: 7px 11px; }
    .p-viewer { grid-template-columns: 1fr; padding: 14px; gap: 14px; }
    .p-viewer-stage { max-height: 54vh; max-height: 54dvh; }
    .p-book-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .p-book-dialog .p-dialog-head { position: relative; flex-direction: column; align-items: stretch; gap: 10px; padding-right: 40px; }
    .p-book-dialog .p-book-x { position: absolute; top: 0; right: 0; }
    .p-book-head-right { width: 100%; }
    .p-book-tabs { display: grid; grid-template-columns: 1fr 1fr; width: 100%; }
    .p-book-tab { text-align: center; padding: 7px 10px; }
    .p-wall-wrap { padding: 16px 14px; }
    .p-wall-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
    .p-pill-sound { width: 34px; }
    .p-slots-row { gap: 10px; }
    .p-slot input { width: 32px; height: 38px; font-size: 16px; }
  }
  @media (max-height: 460px) and (pointer: coarse) {
    .p-map-wrap:not(.is-expanded) { width: 70px; padding: 4px; }
    .p-map-wrap:not(.is-expanded) .p-map-foot { font-size: 9.5px; }
    .p-banner { left: 50%; right: auto; transform: translate(-50%, -8px); max-width: calc(100vw - 220px); text-align: center; }
    .p-banner.is-show { transform: translate(-50%, 0); }
    .p-walk-tip { top: auto; bottom: 66px; left: 50%; right: auto; transform: translateX(-50%); margin-left: 0; width: auto; max-width: calc(100vw - 40px); text-align: center; }
  }
  `
  document.head.appendChild(s)
}



import { indir, gorselAc, tuval } from '../bolge_coz.js'

export async function kurKesif(kit, { onMenuRequest, onSwitchToMystery } = {}) {
  const data = JSON.parse(new TextDecoder().decode(await indir('oyun/kesif.json', { deneme: 4 })))
  const cfg = data.ayar
  injectStyles()

  const { app, camera, canvas, entity, load, phone } = kit
  const device = app.graphicsDevice
  const sound = new SubtleSound()
  const stored = loadState(cfg.depolamaAnahtari)
  const found = stored.found
  const visited = stored.visited
  const letterNotes = stored.notes
  let completionRecord = stored.sonuc
  let solvedVictoryTitle = stored.solvedMsg || ''
  let accumulatedMs = stored.elapsedMs || 0
  let sessionStartMs = null

  const isPointOpen = (wx, wz) => !kit.bolge?.icindeMi || !!kit.bolge.icindeMi(wx, wz)

  const onizleme = new Map()
  const kucuk = url => onizleme.get(url) ?? url
  async function getTex(url) {
    const bm = await gorselAc(await indir(url, { deneme: 4 }), 'webp')
    const w = phone && !kit.malzeme.bc7?.supported ? Math.min(704, bm.width) : bm.width
    const h = Math.round(w * bm.height / bm.width)
    const src = phone ? tuval(w, h) : bm
    try {
      if (phone) {
        const mini = tuval(240, Math.round(240 * h / w))
        const g = mini.getContext('2d')
        g.imageSmoothingQuality = 'high'
        g.drawImage(bm, 0, 0, mini.width, mini.height)
        onizleme.set(url, mini.toDataURL('image/jpeg', 0.92))
        mini.width = mini.height = 1
        const ctx = src.getContext('2d')
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(bm, 0, 0, w, h)
        bm.close?.()
        const enc = kit.malzeme.bc7
        if (enc?.supported) {
          const job = enc.createTileJob(src, { name: url, isSrgb: false, opaque: true, maxDim: 1536 })
          try {
            while (job) {
              await new Promise(requestAnimationFrame)
              const s = enc.stepTileJob(job)
              if (s.done) {
                if (s.tex) return s.tex
                break
              }
            }
          } finally { enc.abortTileJob(job) }
        }
      }
      const t = new pc.Texture(device, { name: url, width: w, height: h, format: pc.PIXELFORMAT_RGBA8,
        mipmaps: true, flipY: false, minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR,
        anisotropy: Math.min(device.maxAnisotropy || 8, 16), addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE })
      t.setReleaseSourceAfterUpload?.()
      t.setSource(src)
      device.setTexture(t, 0)
      return t
    } finally {
      bm.close?.()
      if (phone) src.width = src.height = 1
    }
  }

  let allSpecs = data.posterler.map(p => {
    const [x, , z] = p.yer
    const [nx, , nz] = p.normal
    const inZone = isPointOpen(x + nx * 0.65, z + nz * 0.65) || isPointOpen(p.bakis60cm[0], p.bakis60cm[2])
    return { ...p, acikBolge: inZone }
  })
  let activeSpecs = allSpecs.filter(p => p.acikBolge)
  let activeIds = new Set(activeSpecs.map(p => p.id))

  const urls = new Set(activeSpecs.map(p => p.gorsel))
  const textures = new Map()

  if (phone) {
    const c = tuval(4, 4), g = c.getContext('2d')
    g.fillStyle = '#e9e4da'
    g.fillRect(0, 0, 4, 4)
    const bos = new pc.Texture(device, { name: 'bos_kagit', width: 4, height: 4, format: pc.PIXELFORMAT_RGBA8, mipmaps: false })
    bos.setSource(c)
    for (const url of urls) textures.set(url, bos)
  } else {
    await Promise.all([...urls].map(async url => textures.set(url, await getTex(url))))
  }

  const shadowTex = makeContactShadowTexture(device)
  const root3d = entity('KesifDunya', kit.sahne || app.root)

  const posterItems = activeSpecs.filter(p => textures.has(p.gorsel)).map(p => {
    const snapped = snapToWall(kit, p)
    const [px, py, pz] = snapped.pos
    const [nx, ny, nz] = snapped.norm
    const yawDeg = Math.atan2(nx, nz) * DEG

    const holder = entity('Poster_' + p.id, root3d)
    holder.setPosition(px, py, pz)
    holder.setEulerAngles(0, yawDeg, p.egimDerece || 0)

    const shadEnt = entity('Golge_' + p.id, holder)
    const shadMat = makeShadowMaterial(shadowTex)
    const shadMesh = makeQuadMesh(device, p.en * 1.18, p.boy * 1.15)
    shadEnt.addComponent('render', {
      meshInstances: [new pc.MeshInstance(shadMesh, shadMat)],
      castShadows: false,
      receiveShadows: false
    })
    shadEnt.setLocalPosition(0, -p.boy * 0.015, 0.0012)

    const paperEnt = entity('Kagit_' + p.id, holder)
    const paperMat = makePaperMaterial(textures.get(p.gorsel), p.ortamIsik)
    const paperMesh = makeCurvedPaperMesh(device, p.en, p.boy, p.kivrim ?? 0.009, 0.0024)
    paperEnt.addComponent('render', {
      meshInstances: [new pc.MeshInstance(paperMesh, paperMat)],
      castShadows: false,
      receiveShadows: false
    })


    if (found.has(p.id)) holder.enabled = false

    return {
      ...p,
      snapped: snapped.snapped,
      snapDeltaM: snapped.deltaM || 0,
      pos: new pc.Vec3(px, py, pz),
      norm: new pc.Vec3(nx, ny, nz).normalize(),
      basePos: [px, py, pz],
      baseYaw: yawDeg,
      baseRoll: p.egimDerece || 0,
      peelAnim: null,
      holder,
      paperEnt,
      paperMat,
      lastFocus: -1
    }
  })

  
  async function afisleriGetir() {
    const kalan = new Set(urls)
    while (kalan.size) {
      const k = camera.getPosition()
      const url = posterItems.filter(p => kalan.has(p.gorsel)).sort((a, b) => a.pos.distance(k) - b.pos.distance(k))[0]?.gorsel
      if (!url) return
      try {
        const tex = await getTex(url)
        textures.set(url, tex)
        for (const p of posterItems) if (p.gorsel === url) p.paperMat.setParameter('uPosterMap', tex)
        kalan.delete(url)
      } catch { await new Promise(t => setTimeout(t, 4000)) }
    }
  }
  if (phone) afisleriGetir()

  kit.bolgeOlunca?.(() => {
    for (const it of posterItems) {
      const s = it.yuzeyOturt && !it.peelAnim ? snapToWall(kit, it) : null
      if (!s?.snapped) continue
      Object.assign(it, { snapped: true, snapDeltaM: s.deltaM, basePos: s.pos, baseYaw: Math.atan2(s.norm[0], s.norm[2]) * DEG })
      it.pos.set(...s.pos)
      it.norm.set(...s.norm).normalize()
      it.holder.setPosition(...s.pos)
      it.holder.setEulerAngles(0, it.baseYaw, it.baseRoll)
    }
  })


  const panelItems = []
  const plateMesh = makeQuadMesh(device, PLATE_W, PLATE_H)
  const plateTex = new Map()
  for (const spec of [...data.kilitler, ...data.engeller.filter(e => !e.perde)]) {
    const [x, y, z] = spec.yer
    const [nx, ny, nz] = spec.normal
    if (!isPointOpen(x + nx * 0.55, z + nz * 0.55)) continue
    const text = spec.metin || 'Kapalı'
    if (!plateTex.has(text)) plateTex.set(text, makePlateTexture(device, text))
    const ent = entity('Levha_' + spec.id, root3d)
    ent.setPosition(x, y, z)
    ent.setEulerAngles(0, Math.atan2(nx, nz) * DEG, 0)
    const mat = makePlateMaterial(plateTex.get(text))
    ent.addComponent('render', {
      meshInstances: [new pc.MeshInstance(plateMesh, mat)],
      castShadows: false,
      receiveShadows: false
    })

    if (panelItems.length) ent.enabled = false
    else { ent.render.meshInstances[0].cull = false; app.once('frameend', () => { ent.enabled = false }) }
    panelItems.push({ ...spec, metin: text, ent, mat, pos: new pc.Vec3(x, y, z), norm: new pc.Vec3(nx, ny, nz).normalize(), op: 0 })
  }

  for (const spec of data.engeller) {
    const pr = spec.perde
    if (!pr) continue
    const ent = entity('Perde_' + spec.id, root3d)
    ent.setPosition(...pr.yer)
    ent.setEulerAngles(0, Math.atan2(spec.normal[0], spec.normal[2]) * DEG, 0)
    const mat = makePlateMaterial(makeCurtainTexture(device, pr, pr.boy / pr.en))
    mat.setParameter('uOpacity', 1)
    mat.update()
    const mesh = makeQuadMesh(device, pr.en, pr.boy)
    for (const yon of [0, 180]) {
      const yuz = entity('Yuz', ent)
      yuz.setLocalEulerAngles(0, yon, 0)
      yuz.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, mat)], castShadows: false, receiveShadows: false })
    }
  }

  const ICON_SOUND_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>'
  const ICON_SOUND_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>'

  const hud = document.createElement('div')
  hud.className = 'p-hud'
  hud.innerHTML = `
    <div class="p-top-left">
      <button type="button" class="p-pill p-pill-menu" aria-label="Ana menü">Menü</button>
      <button type="button" class="p-pill p-pill-counter" aria-label="Afiş defteri">
        <img src="${cfg.siluetGorsel}" alt="">
        <strong>0 / ${activeSpecs.length}</strong>
        <span>Defter</span>
      </button>
      <button type="button" class="p-pill p-pill-hint" aria-label="İpucu al">İpucu</button>
      <button type="button" class="p-pill p-pill-sound" aria-label="Sesi aç veya kapat" title="Ses aç/kapat">${sound.muted ? ICON_SOUND_OFF : ICON_SOUND_ON}</button>
    </div>

    <div class="p-banner" role="status"></div>

    <button type="button" class="p-prompt">
      <span class="p-prompt-title"></span>
      <span class="p-prompt-act"></span>
    </button>

    <div class="p-offer" role="dialog" aria-label="Afiş Gizemi geçiş teklifi">
      <span class="p-offer-txt">Duvarda gizemli bir afiş fark ettin.</span>
      <button type="button" class="p-offer-go">Afiş Gizemi’ne geç</button>
      <button type="button" class="p-offer-x" aria-label="Kapat">×</button>
    </div>

    <div class="p-reticle"></div>
    <div class="p-walk-tip is-hidden"></div>

    <div class="p-modal-bg p-book-modal" hidden>
      <div class="p-dialog p-book-dialog" role="dialog" aria-modal="true" aria-label="Afiş Gizemi defteri">
        <div class="p-dialog-head">
          <div>
            <div class="p-dialog-kicker p-book-kicker">3. KAT · AFİŞ GİZEMİ</div>
            <h2 class="p-book-h2">Afiş Defteri (<span class="p-book-count">0/${activeSpecs.length}</span>)</h2>
            <p class="p-dialog-sub p-book-sub">Bu katta on bir afiş saklı. Neden asıldıklarını kimse bilmiyor. Sırrı ilk çözeni bir hediye bekliyor.</p>
          </div>
          <div class="p-book-head-right">
            <div class="p-book-tabs" hidden>
              <button type="button" class="p-book-tab" data-tab="wall">Afiş Duvarı</button>
              <button type="button" class="p-book-tab" data-tab="list">Defter</button>
            </div>
            <button type="button" class="p-x-btn p-book-x" aria-label="Kapat">×</button>
          </div>
        </div>

        <div class="p-secret-box">
          <div class="p-secret-head">
            <span class="p-secret-title">Gizli Sıra (5 + 6)</span>
            <span class="p-secret-state"></span>
          </div>
          <div class="p-slots-row">
            <div class="p-slots-group" data-group="1"></div>
            <div class="p-slots-group" data-group="2"></div>
          </div>
          <div class="p-secret-actions">
            <button type="button" class="p-btn-primary p-secret-submit">Sırrı çöz</button>
            <span class="p-secret-msg"></span>
          </div>
        </div>

        <div class="p-wall-wrap" hidden>
          <div class="p-wall-grid"></div>
          <div class="p-wall-note"></div>
        </div>
        <div class="p-book-grid"></div>
        <div class="p-book-foot">
          <button type="button" class="p-btn-link p-reset-btn">İlerlemeyi sıfırla</button>
          <button type="button" class="p-btn-ghost p-book-ok">Kapat</button>
        </div>
      </div>
    </div>

    <div class="p-modal-bg p-viewer-modal" hidden>
      <div class="p-viewer" role="dialog" aria-modal="true" aria-label="Afiş inceleme">
        <div class="p-viewer-stage" title="Yakınlaştırmak için tıkla">
          <img class="p-viewer-img" alt="">
        </div>
        <div class="p-viewer-info">
          <div class="p-dialog-kicker p-viewer-no"></div>
          <h3 class="p-viewer-title"></h3>
          <p class="p-viewer-desc"></p>
          <div class="p-viewer-wink"></div>
          <div class="p-viewer-btns">
            <button type="button" class="p-btn-ghost p-viewer-zoom">Yakınlaştır</button>
            <button type="button" class="p-btn-ghost p-viewer-close">Deftere dön</button>
          </div>
        </div>
      </div>
    </div>

    <div class="p-modal-bg p-win-modal" hidden>
      <div class="p-dialog p-win-dialog" role="dialog" aria-modal="true" aria-label="Afiş Gizemi durumu">
        <div class="p-dialog-head">
          <div>
            <div class="p-dialog-kicker p-win-kicker">AFİŞ GİZEMİ</div>
            <h2 class="p-win-title"></h2>
            <p class="p-dialog-sub p-win-sub"></p>
          </div>
          <button type="button" class="p-x-btn p-win-x" aria-label="Kapat">×</button>
        </div>
        <div class="p-win-stats">
          <div class="p-stat"><strong class="p-win-posters">0/0</strong><span>Bulunan afiş</span></div>
          <div class="p-stat"><strong class="p-win-time">0:00</strong><span>Bitirme süresi</span></div>
          <div class="p-stat"><strong class="p-win-rooms">0</strong><span>Gezilen alan</span></div>
        </div>
        <div class="p-win-actions">
          <button type="button" class="p-btn-primary p-win-primary"></button>
          <button type="button" class="p-btn-ghost p-win-keep">Gezmeye devam et</button>
          <button type="button" class="p-btn-link p-win-replay" style="align-self:center;margin-top:4px">Yeniden oyna</button>
        </div>
      </div>
    </div>
  `
  document.body.appendChild(hud)

  const $ = s => hud.querySelector(s)
  const topLeftEl = $('.p-top-left')
  const menuBtn = $('.p-pill-menu')
  const counterBtn = $('.p-pill-counter')
  const counterStrong = $('.p-pill-counter strong')
  const hintBtn = $('.p-pill-hint')
  const soundBtn = $('.p-pill-sound')
  const bannerEl = $('.p-banner')
  const promptEl = $('.p-prompt')
  const promptTitle = $('.p-prompt-title')
  const promptAct = $('.p-prompt-act')
  const offerEl = $('.p-offer')
  const offerGoBtn = $('.p-offer-go')
  const offerCloseBtn = $('.p-offer-x')
  const reticleEl = $('.p-reticle')
  const walkTipEl = $('.p-walk-tip')
  const bookModal = $('.p-book-modal')
  const bookDialog = $('.p-book-dialog')
  const bookKicker = $('.p-book-kicker')
  const bookH2 = $('.p-book-h2')
  const bookSub = $('.p-book-sub')
  const bookTabs = $('.p-book-tabs')
  const secretBox = $('.p-secret-box')
  const secretStateEl = $('.p-secret-state')
  const slotGroup1 = $('.p-slots-group[data-group="1"]')
  const slotGroup2 = $('.p-slots-group[data-group="2"]')
  const secretSubmitBtn = $('.p-secret-submit')
  const secretMsgEl = $('.p-secret-msg')
  const wallWrap = $('.p-wall-wrap')
  const wallGrid = $('.p-wall-grid')
  const wallNote = $('.p-wall-note')
  const bookGrid = $('.p-book-grid')
  const viewerModal = $('.p-viewer-modal')
  const viewerStage = $('.p-viewer-stage')
  const viewerImg = $('.p-viewer-img')
  const viewerNo = $('.p-viewer-no')
  const viewerTitle = $('.p-viewer-title')
  const viewerDesc = $('.p-viewer-desc')
  const viewerWink = $('.p-viewer-wink')
  const viewerZoomBtn = $('.p-viewer-zoom')
  const winModal = $('.p-win-modal')
  const winKicker = $('.p-win-kicker')
  const winTitle = $('.p-win-title')
  const winSub = $('.p-win-sub')
  const winPrimaryBtn = $('.p-win-primary')

  soundBtn.classList.toggle('is-muted', sound.muted)
  soundBtn.setAttribute('aria-pressed', String(sound.muted))

  for (const modal of [bookModal, viewerModal, winModal]) {
    let previous
    new MutationObserver(() => {
      if (!modal.hidden) {
        previous = document.activeElement
        Array.from(modal.querySelectorAll('button:enabled')).find(b => b.getClientRects().length)?.focus({ preventScroll: true })
      } else if (previous?.isConnected) previous.focus({ preventScroll: true })
    }).observe(modal, { attributes: true, attributeFilter: ['hidden'] })
  }

  const map = createMap(hud, data, kit, {
    onToggle(exp) {
      kit.yuru = !exp && (mode === 'afis' || mode === 'yuru') && bookModal.hidden && viewerModal.hidden && winModal.hidden
      if (exp && document.pointerLockElement) document.exitPointerLock?.()
    },
    onTeleport(camSpec, label) {
      kit.bak(camSpec)
      showBanner(`Işınlandı · <b>${label}</b>`, 2000)
    },
    onLockedNotice(label) {
      showBanner(`<b>${label}</b> · Bu bölüm kapalı`, 2400)
    }
  })

  let mode = 'menu'
  let hintTargetId = null
  let hintStage = 0
  let currentTarget = null
  let bannerTimer = null
  let tipTimer = null
  let offerTimer = null
  let winTimer = null
  let bookTab = 'list'
  let activeFlyCount = 0
  const activeFlyCancelers = new Set()
  let winActionTarget = 'list'

  function cancelActiveFlyAndTimers() {
    clearTimeout(winTimer)
    winTimer = null
    for (const cancel of [...activeFlyCancelers]) cancel()
    activeFlyCancelers.clear()
    activeFlyCount = 0
  }

  function getElapsedMs() {
    return accumulatedMs + (sessionStartMs !== null ? (performance.now() - sessionStartMs) : 0)
  }
  function pauseClock() {
    if (sessionStartMs !== null) {
      accumulatedMs += performance.now() - sessionStartMs
      sessionStartMs = null
      persist()
    }
  }
  function resumeClock() {
    if (sessionStartMs === null && !completionRecord) {
      sessionStartMs = performance.now()
    }
  }
  function persist() {
    saveState(cfg.depolamaAnahtari, found, visited, letterNotes, completionRecord, solvedVictoryTitle, getElapsedMs())
  }

  function activeFoundCount() {
    let n = 0
    for (const id of activeIds) if (found.has(id)) n++
    return n
  }
  function allActiveFound() {
    return activeSpecs.length > 0 && activeFoundCount() >= activeSpecs.length
  }
  function isFullFloorOpen() {
    return activeSpecs.length >= allSpecs.length
  }
  function allElevenFound() {
    return isFullFloorOpen() && activeFoundCount() >= allSpecs.length
  }

  function showBanner(html, ms = 3200) {
    if (mode !== 'afis' && mode !== 'yuru') return
    bannerEl.innerHTML = html
    bannerEl.classList.add('is-show')
    clearTimeout(bannerTimer)
    bannerTimer = setTimeout(() => bannerEl.classList.remove('is-show'), ms)
  }

  function hideOffer() {
    offerEl.classList.remove('is-show')
    clearTimeout(offerTimer)
  }
  function showOffer() {
    if (mode !== 'yuru') return
    walkTipEl.classList.add('is-hidden')
    clearTimeout(tipTimer)
    offerEl.classList.add('is-show')
    clearTimeout(offerTimer)
    offerTimer = setTimeout(() => offerEl.classList.remove('is-show'), 6500)
  }

  function syncWalkControl() {
    const modalOpen = !bookModal.hidden || !viewerModal.hidden || !winModal.hidden || map.isExpanded()
    kit.yuru = (mode === 'afis' || mode === 'yuru') && !modalOpen
    kit.fareKilidiIzin = kit.yuru
    if (modalOpen && document.pointerLockElement) document.exitPointerLock?.()
  }

  function formatDuration(ms) {
    const sec = Math.max(0, Math.round(ms / 1000))
    const m = Math.floor(sec / 60)
    const s = sec % 60
    return `${m}:${String(s).padStart(2, '0')}`
  }

  const slotInputs = []
  function buildSecretSlots() {
    slotGroup1.innerHTML = ''
    slotGroup2.innerHTML = ''
    slotInputs.length = 0
    for (let i = 0; i < 11; i++) {
      const no = i + 1
      const spec = allSpecs.find(p => p.no === no)
      const isFound = spec ? found.has(spec.id) : false
      const isOpen = spec ? spec.acikBolge : false
      const canType = allElevenFound() || isFound
      const cell = document.createElement('div')
      cell.className = `p-slot ${isFound ? 'is-found' : ''}`
      const inp = document.createElement('input')
      inp.type = 'text'
      inp.maxLength = 1
      inp.autocomplete = 'off'
      inp.spellcheck = false
      inp.inputMode = 'text'
      inp.setAttribute('aria-label', `${no}. harf`)
      inp.dataset.idx = String(i)
      inp.value = letterNotes[i] || ''
      inp.disabled = !canType || !!completionRecord

      inp.addEventListener('input', e => {
        const val = (e.target.value || '').replace(/\s+/g, '')
        if (!val) {
          letterNotes[i] = ''
          persist()
          return
        }
        const ch = val.slice(-1).toLocaleUpperCase('tr-TR')
        e.target.value = ch
        letterNotes[i] = ch
        persist()

        for (let j = i + 1; j < 11; j++) {
          if (!slotInputs[j].disabled) { slotInputs[j].focus(); break }
        }
      })

      const sec = () => { if (inp.value) inp.select() }
      inp.addEventListener('focus', sec)
      inp.addEventListener('click', sec)
      inp.addEventListener('keydown', e => {
        e.stopPropagation()
        if (e.key === 'Backspace' && !inp.value) {
          for (let j = i - 1; j >= 0; j--) {
            if (!slotInputs[j].disabled) { slotInputs[j].focus(); break }
          }
        } else if (e.key === 'Enter' && allElevenFound() && !completionRecord) {
          verifySecret()
        }
      })
      inp.addEventListener('paste', e => {
        if (!allElevenFound() || completionRecord) return
        const txt = (e.clipboardData?.getData('text') || '').replace(/\s+/g, '')
        if (txt.length <= 1) return
        e.preventDefault()
        for (let k = 0; k < txt.length && i + k < 11; k++) {
          const ch = txt[k].toLocaleUpperCase('tr-TR')
          letterNotes[i + k] = ch
          slotInputs[i + k].value = ch
        }
        persist()
        const focusIdx = Math.min(10, i + txt.length)
        slotInputs[focusIdx]?.focus()
      })

      const lbl = document.createElement('span')
      lbl.textContent = String(no).padStart(2, '0')
      cell.append(inp, lbl)
      ;(i < 5 ? slotGroup1 : slotGroup2).appendChild(cell)
      slotInputs.push(inp)
    }

    const fullReady = allElevenFound()
    const remFuture = allSpecs.length - activeSpecs.length
    secretBox.classList.toggle('is-ready', fullReady && !completionRecord)
    secretBox.classList.toggle('is-solved', !!completionRecord)
    secretSubmitBtn.hidden = !fullReady || !!completionRecord

    if (completionRecord) {
      secretStateEl.textContent = `Çözüldü · ${formatDuration(completionRecord.sure * 1000)}`
      secretMsgEl.className = 'p-secret-msg is-ok'
      secretMsgEl.textContent = solvedVictoryTitle || 'Sırrı çözdün.'
    } else if (fullReady) {
      secretStateEl.textContent = '11/11 afiş bulundu — gizli harfleri kutulara yaz'
      if (!secretMsgEl.classList.contains('is-err')) {
        secretMsgEl.className = 'p-secret-msg'
        secretMsgEl.textContent = 'Her afişin resminde bir harf saklı. Göremediğin afişe tıklayıp büyütebilirsin.'
      }
    } else if (remFuture > 0) {
      secretStateEl.textContent = `Açık bölge: ${activeFoundCount()}/${activeSpecs.length}`
      secretMsgEl.className = 'p-secret-msg'
      secretMsgEl.textContent = `Diğer ${remFuture} afiş hazırlanan bölümlerde. Harf kutuları bölümler açılınca tamamlanır; bulduklarını şimdiden not alabilirsin.`
    } else {
      secretStateEl.textContent = `${activeFoundCount()} / ${allSpecs.length} afiş bulundu`
      secretMsgEl.className = 'p-secret-msg'
      secretMsgEl.textContent = 'On bir afişin hepsi bulununca kelimeyi çözebilirsin.'
    }
  }

  function verifySecret() {
    if (!allElevenFound() || completionRecord) return false
    const attempt = slotInputs.map(el => el.value || '').join('')
    if (isSecretCorrect(attempt)) {
      pauseClock()
      const norm = normalizeSecret(attempt)
      const sureSn = Math.max(1, Math.round(getElapsedMs() / 1000))
      const tarih = new Date().toISOString()
      const kod = buildLocalCode(sureSn, tarih)

      completionRecord = { sure: sureSn, tarih, kod }
      solvedVictoryTitle = decodeVictoryTitle(norm)

      persist()
      sound.playCollect(true)
      buildSecretSlots()
      openWin(true, { solved: true })
      return true
    }
    secretMsgEl.className = 'p-secret-msg is-err'
    secretMsgEl.textContent = 'Henüz uymuyor — her afişin resminde, çizimin ya da gölgenin içinde bir harf saklı. Afişleri büyütüp köşe numaralarına göre sıraya dizmeyi dene.'
    return false
  }
  secretSubmitBtn.addEventListener('click', () => verifySecret())

  function syncBookView() {
    const unlockedWall = allActiveFound()
    bookTabs.hidden = !unlockedWall
    if (!unlockedWall && bookTab === 'wall') bookTab = 'list'
    const isWall = unlockedWall && bookTab === 'wall'
    bookDialog.classList.toggle('is-wall-mode', isWall)
    wallWrap.hidden = !isWall
    bookGrid.hidden = isWall
    bookKicker.textContent = isWall ? '3. KAT · AFİŞ DUVARI' : '3. KAT · AFİŞ GİZEMİ'
    const cnt = activeFoundCount(), total = activeSpecs.length
    bookH2.textContent = isWall ? `Afiş Duvarı (${cnt}/${total})` : `Afiş Defteri (${cnt}/${total})`
    const remFuture = allSpecs.length - activeSpecs.length
    bookSub.textContent = isWall
      ? 'Bulduğun afişler bir arada. Gizli harfleri incelemek için istediğin afişe tıkla.'
      : (remFuture > 0
          ? `Bu katta on bir afiş saklı. Neden asıldıklarını kimse bilmiyor. (${remFuture} tanesi hazırlanan bölümlerde.)`
          : 'Bu katta on bir afiş saklı. Neden asıldıklarını kimse bilmiyor. Sırrı ilk çözeni bir hediye bekliyor.')
    bookTabs.querySelectorAll('.p-book-tab').forEach(tb => {
      tb.classList.toggle('is-active', tb.dataset.tab === (isWall ? 'wall' : 'list'))
    })
  }

  function renderBook() {
    const cnt = activeFoundCount()
    const total = activeSpecs.length
    counterStrong.textContent = `${cnt} / ${total}`
    map.setFound(mode === 'afis' ? found : new Set())
    map.setVisited(visited)
    buildSecretSlots()

    const ordered = [...allSpecs].sort((a, b) => Number(b.acikBolge) - Number(a.acikBolge) || a.no - b.no)
    bookGrid.innerHTML = ordered.map(p => {
      if (!p.acikBolge) {
        return `
          <div class="p-book-card is-future" data-pid="${p.id}">
            <div class="p-book-thumb">
              <div class="p-book-empty"><strong>${String(p.no).padStart(2, '0')}</strong>Hazırlanan bölümde</div>
            </div>
            <div class="p-book-meta">
              <div class="p-book-no">NO. ${String(p.no).padStart(2, '0')} · YAKINDA</div>
              <div class="p-book-name">Hazırlanan bölüm</div>
              <div class="p-book-desc">Bu bölüm açıldığında burada yerini alacak.</div>
            </div>
          </div>`
      }
      const ok = found.has(p.id)
      const hinted = hintTargetId === p.id && hintStage >= 1
      return `
        <button type="button" class="p-book-card ${ok ? 'is-found' : 'is-locked'}" data-pid="${p.id}">
          <div class="p-book-thumb">
            ${ok
              ? `<img src="${kucuk(p.gorsel)}" alt="${p.ad}" loading="lazy">`
              : `<div class="p-book-empty"><strong>${String(p.no).padStart(2, '0')}</strong>${hinted ? p.bolgeAd : 'Henüz bulunmadı'}</div>`
            }
          </div>
          <div class="p-book-meta">
            <div class="p-book-no">NO. ${String(p.no).padStart(2, '0')} · ${ok ? p.bolgeAd : 'SAKLI'}</div>
            <div class="p-book-name">${ok ? p.ad : 'Gizli Afiş'}</div>
            <div class="p-book-desc">${ok ? p.altMetin : (hinted ? p.ipucu : 'Bulmak için katı gez veya ipucu iste.')}</div>
          </div>
        </button>`
    }).join('')

    bookGrid.querySelectorAll('.p-book-card.is-found').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = allSpecs.find(x => x.id === btn.dataset.pid)
        if (p) openViewer(p)
      })
    })

    const tilts = [-1.1, 0.8, -0.5, 1.0, -0.7, 0.6, -0.9, 0.7, -0.6, 0.9, -0.4]
    wallGrid.innerHTML = allSpecs.filter(p => p.acikBolge && found.has(p.id)).map((p, i) => {
      const deg = tilts[i % tilts.length]
      return `
        <button type="button" class="p-wall-item" data-pid="${p.id}" style="transform: rotate(${deg}deg)">
          <div class="p-wall-sheet">
            <span class="p-wall-tape"></span>
            <img loading="lazy" src="${kucuk(p.gorsel)}" alt="${p.ad}">
          </div>
          <div class="p-wall-cap"><b>${String(p.no).padStart(2, '0')}</b>${p.ad}</div>
        </button>`
    }).join('')

    wallGrid.querySelectorAll('.p-wall-item').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = allSpecs.find(x => x.id === btn.dataset.pid)
        if (p) openViewer(p)
      })
    })

    const remainingTotal = Math.max(0, allSpecs.length - total)
    wallNote.innerHTML = remainingTotal > 0
      ? `<span>Açık bölgedeki ${total}/${total} afiş bulundu.</span><span>Öteki ${remainingTotal} afiş hazırlanan bölümlerde; açıldıkça harf kutuları tamamlanır.</span>`
      : `<span>On bir afişin hepsi toplandı (${total}/${total}).</span><span>Göremediğin harfler için afişe tıklayıp büyütebilirsin.</span>`

    syncBookView()
  }
  renderBook()

  function openBook(show, { view = null } = {}) {
    bookModal.hidden = !show
    if (show) {
      viewerModal.hidden = true
      winModal.hidden = true
      if (map.isExpanded()) map.setExpanded(false)
      if (view === 'wall' || (view === null && allActiveFound() && !allElevenFound())) {
        bookTab = 'wall'
      } else if (view === 'list' || allElevenFound()) {
        bookTab = 'list'
      }
      renderBook()
    }
    syncWalkControl()
  }

  function setViewerZoom(z) {
    viewerStage.classList.toggle('is-zoomed', !!z)
    viewerZoomBtn.textContent = z ? 'Sığdır' : 'Yakınlaştır'
  }
  viewerStage.addEventListener('click', () => setViewerZoom(!viewerStage.classList.contains('is-zoomed')))
  viewerZoomBtn.addEventListener('click', () => setViewerZoom(!viewerStage.classList.contains('is-zoomed')))

  function openViewer(p) {
    viewerImg.src = p.gorsel
    viewerImg.alt = p.ad
    viewerNo.textContent = `AFİŞ NO. ${String(p.no).padStart(2, '0')} · ${p.bolgeAd.toUpperCase()}`
    viewerTitle.textContent = p.ad
    viewerDesc.textContent = p.altMetin
    viewerWink.textContent = p.gozKirpma ? `“${p.gozKirpma}”` : ''
    viewerWink.hidden = !p.gozKirpma
    setViewerZoom(false)
    viewerModal.hidden = false
    bookModal.hidden = true
    syncWalkControl()
  }

  function openWin(show, { solved = false } = {}) {
    winModal.hidden = !show
    if (show) {
      bookModal.hidden = true
      viewerModal.hidden = true
      if (map.isExpanded()) map.setExpanded(false)
      const durMs = completionRecord ? completionRecord.sure * 1000 : getElapsedMs()
      $('.p-win-posters').textContent = `${activeFoundCount()}/${activeSpecs.length}`
      $('.p-win-time').textContent = formatDuration(durMs)
      $('.p-win-rooms').textContent = String(Math.max(1, visited.size))

      if (solved || completionRecord) {
        winKicker.textContent = 'SIR ÇÖZÜLDÜ'
        winTitle.textContent = solvedVictoryTitle || 'Sırrı çözdün.'
        winSub.textContent = `On bir afişin tamamını bulup sırrı ${formatDuration(durMs)} içinde çözdün.${completionRecord ? ` Hediye ilk çözenin: bu ekranın görüntüsünü al ve proje ekibine göster. Kodun ${completionRecord.kod}` : ''}`
        winPrimaryBtn.textContent = 'Afiş duvarını aç'
        winActionTarget = 'wall'
      } else if (allElevenFound()) {
        winKicker.textContent = '11 / 11 AFİŞ BULUNDU'
        winTitle.textContent = 'Son adım: sırrı çöz'
        winSub.textContent = 'Her afişin resminde bir harf gizli. Defterdeki 5 + 6 kutuyu doldurup kelimeyi yaz.'
        winPrimaryBtn.textContent = 'Defterde sırrı çöz'
        winActionTarget = 'list'
      } else {
        const rem = allSpecs.length - activeSpecs.length
        winKicker.textContent = 'AÇIK BÖLGE TAMAMLANDI'
        winTitle.textContent = `Bu bölümdeki ${activeSpecs.length} afişi buldun`
        winSub.textContent = `Öteki ${rem} afiş hazırlanan bölümlerde. Harf kutuları bölümler açılınca tamamlanır; bulduğun afişleri şimdiden büyütüp inceleyebilirsin.`
        winPrimaryBtn.textContent = 'Defteri ve afiş duvarını aç'
        winActionTarget = 'wall'
      }
    }
    syncWalkControl()
  }

  function clearHint() {
    hintTargetId = null
    hintStage = 0
    hintBtn.classList.remove('is-active')
    hintBtn.textContent = 'İpucu'
    map.setHintRegion(null)
  }

  function requestHint() {
    const remaining = activeSpecs.filter(p => !found.has(p.id))
    if (!remaining.length) {
      showBanner(allElevenFound() ? 'Hepsini buldun! Defterde gizli kelimeyi çözebilirsin.' : 'Açık bölgedeki tüm afişleri buldun; ötekiler hazırlanan bölümlerde.')
      clearHint()
      return
    }
    if (!hintTargetId || found.has(hintTargetId)) {
      const camPos = camera.getPosition()
      remaining.sort((a, b) => {
        const da = Math.hypot(a.yer[0] - camPos.x, a.yer[2] - camPos.z)
        const db = Math.hypot(b.yer[0] - camPos.x, b.yer[2] - camPos.z)
        return (a.no === 1 ? -100 : da) - (b.no === 1 ? -100 : db)
      })
      hintTargetId = remaining[0].id
      hintStage = 0
    }
    const target = activeSpecs.find(p => p.id === hintTargetId)
    if (!target) return

    if (hintStage === 0) {
      hintStage = 1
      hintBtn.classList.add('is-active')
      hintBtn.textContent = 'Haritada göster'
      showBanner(`İpucu (1/2) · <b>${target.bolgeAd}</b> — ${target.ipucu}`, 5500)
    } else {
      hintStage = 2
      hintBtn.classList.add('is-active')
      hintBtn.textContent = 'Bölge haritada'
      map.setHintRegion(target.haritaBolge)
      showBanner(`İpucu (2/2) · <b>${target.bolgeAd}</b> bölgesi haritada işaretlendi.`, 4200)
      map.setExpanded(true)
    }
    renderBook()
  }

  function playPeelAndFly(item, onArrive) {
    item.peelAnim = null
    item.holder.enabled = false
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { onArrive(); return }

    const scr = new pc.Vec3()
    camera.camera.worldToScreen(item.pos, scr)
    const dist = Math.max(0.45, camera.getPosition().distance(item.pos))
    const fovRad = (camera.camera.fov || 65) * RAD
    let startH = (item.boy / dist) * (window.innerHeight / (2 * Math.tan(fovRad * 0.5)))
    startH = clamp(startH, 110, Math.min(340, window.innerHeight * 0.44))
    const startW = startH * (item.en / item.boy)
    const sx = (scr.z > 0 && Number.isFinite(scr.x)) ? clamp(scr.x, startW * 0.55, window.innerWidth - startW * 0.55) : window.innerWidth * 0.5
    const sy = (scr.z > 0 && Number.isFinite(scr.y)) ? clamp(scr.y, startH * 0.55, window.innerHeight - startH * 0.55) : window.innerHeight * 0.5

    const rect = counterBtn.getBoundingClientRect()
    const tx = rect.width > 0 ? rect.left + rect.width * 0.5 : 130
    const ty = rect.height > 0 ? rect.top + rect.height * 0.5 : 35

    const card = document.createElement('div')
    card.className = 'p-fly-card'
    card.style.width = `${startW.toFixed(1)}px`
    card.style.height = `${startH.toFixed(1)}px`
    card.innerHTML = `<img src="${kucuk(item.gorsel)}" alt="">`
    hud.appendChild(card)

    const totalMs = 600
    const tStart = performance.now()
    activeFlyCount++
    let rafId = 0
    let cancelled = false
    const cancel = () => {
      if (cancelled) return
      cancelled = true
      if (rafId) cancelAnimationFrame(rafId)
      card.remove()
      activeFlyCount = Math.max(0, activeFlyCount - 1)
      activeFlyCancelers.delete(cancel)
    }
    activeFlyCancelers.add(cancel)

    function step(now) {
      if (cancelled) return
      const p = clamp((now - tStart) / totalMs, 0, 1)
      let x, y, sc, rotZ, rotY, rotX, op
      if (p < 0.24) {
        const k = p / 0.24
        const e = 1 - Math.pow(1 - k, 3)
        x = sx
        y = sy - e * 14
        sc = 1.0 + e * 0.11
        rotZ = -e * 3.5
        rotY = -e * 14
        rotX = e * 7
        op = 1.0
      } else {
        const k = (p - 0.24) / 0.76
        const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
        const arc = Math.sin(k * Math.PI) * 34
        x = sx + (tx - sx) * e
        y = (sy - 14) + (ty - (sy - 14)) * e - arc
        sc = 1.11 + (0.16 - 1.11) * e
        rotZ = -3.5 + (-14 - (-3.5)) * e
        rotY = -14 * (1 - e)
        rotX = 7 * (1 - e)
        op = k > 0.80 ? clamp(1 - (k - 0.80) / 0.20, 0, 1) : 1.0
      }
      card.style.opacity = op.toFixed(3)
      card.style.transform = `translate3d(${(x - startW * 0.5).toFixed(1)}px, ${(y - startH * 0.5).toFixed(1)}px, 0) perspective(720px) rotateX(${rotX.toFixed(1)}deg) rotateY(${rotY.toFixed(1)}deg) rotate(${rotZ.toFixed(1)}deg) scale(${sc.toFixed(3)})`

      if (p < 1) {
        rafId = requestAnimationFrame(step)
      } else {
        card.remove()
        activeFlyCancelers.delete(cancel)
        activeFlyCount = Math.max(0, activeFlyCount - 1)
        counterBtn.classList.add('is-bump')
        setTimeout(() => counterBtn.classList.remove('is-bump'), 200)
        onArrive?.()
      }
    }
    rafId = requestAnimationFrame(step)
  }

  function collect(id, { silent = false } = {}) {
    const item = posterItems.find(p => p.id === id)
    if (!item) return false
    if (found.has(id)) {
      if (!silent) openViewer(item)
      return false
    }
    found.add(id)
    persist()
    if (hintTargetId === id) clearHint()

    const cnt = activeFoundCount()
    const total = activeSpecs.length
    const allDone = cnt >= total
    if (silent) {
      item.holder.enabled = false
      renderBook()
      return true
    }

    sound.playCollect(allDone)
    playPeelAndFly(item, () => {
      renderBook()
      if (mode !== 'afis') return
      showBanner(`Deftere eklendi · <b>${cnt}/${total}</b> — ${item.ad}`, 3200)
      if (allDone) {
        clearTimeout(winTimer)
        winTimer = setTimeout(() => {
          winTimer = null
          if (mode === 'afis') openWin(true, { solved: false })
        }, 420)
      }
    })
    return true
  }

  function resetProgress() {
    cancelActiveFlyAndTimers()
    found.clear()
    for (let i = 0; i < 11; i++) letterNotes[i] = ''
    completionRecord = null
    solvedVictoryTitle = ''

    accumulatedMs = 0
    sessionStartMs = mode === 'afis' ? performance.now() : null
    persist()
    clearHint()
    bookTab = 'list'
    for (const p of posterItems) {
      p.peelAnim = null
      p.holder.setPosition(p.basePos[0], p.basePos[1], p.basePos[2])
      p.holder.setEulerAngles(0, p.baseYaw, p.baseRoll)
      p.holder.enabled = true
    }
    renderBook()
    openWin(false)
    showBanner(`İlerleme sıfırlandı · <b>0 / ${activeSpecs.length}</b>`, 2200)
  }

  function syncWallPosterVisibility() {
    for (const p of posterItems) {
      if (mode === 'yuru') {

        p.holder.enabled = true
      } else {
        p.holder.enabled = !found.has(p.id)
      }
    }
  }

  function setMode(nextMode) {
    if (mode === 'afis' && nextMode !== 'afis') {
      pauseClock()
      sound.ctx?.suspend?.().catch(() => {})
      bookModal.hidden = viewerModal.hidden = winModal.hidden = true
      cancelActiveFlyAndTimers()
    }
    if (map.isExpanded()) map.setExpanded(false)
    mode = nextMode
    const showHud = mode === 'afis' || mode === 'yuru'
    const isAfis = mode === 'afis'

    hud.hidden = !showHud
    topLeftEl.hidden = !showHud
    counterBtn.hidden = !isAfis
    hintBtn.hidden = !isAfis
    soundBtn.hidden = !isAfis
    map.setVisible(showHud)
    if (isAfis) {
      sound.unlock()
      map.setFound(found)
      if (hintTargetId && hintStage >= 2) {
        const ht = activeSpecs.find(p => p.id === hintTargetId)
        map.setHintRegion(ht ? ht.haritaBolge : null)
      }
    } else {
      map.setHintRegion(null)
      map.setFound(new Set())
    }
    hideOffer()
    syncWallPosterVisibility()

    if (!showHud) {
      promptEl.classList.remove('is-show')
      bannerEl.classList.remove('is-show')
      clearTimeout(bannerTimer)
      walkTipEl.classList.add('is-hidden')
      walkTipEl.hidden = true
      clearTimeout(tipTimer)
      reticleEl.classList.remove('is-lock', 'is-target')
      bookModal.hidden = true
      viewerModal.hidden = true
      winModal.hidden = true
    } else if (isAfis) {
      walkTipEl.hidden = false
      resumeClock()
      if (activeFoundCount() < activeSpecs.length) {
        showBanner('Bu katta on bir afiş saklı. Sırrı ilk çözeni bir hediye bekliyor.', 5600)
      }
      walkTipEl.textContent = phone
        ? 'Sol başparmakla yürü · Sağ başparmakla bak · Afişe yaklaşıp dokun'
        : 'WASD yürü · Shift hızlan · Fareyle bak · Afişe yaklaşıp tıkla veya E · Tab defter · M harita'
      walkTipEl.classList.remove('is-hidden')
      clearTimeout(tipTimer)
      tipTimer = setTimeout(() => walkTipEl.classList.add('is-hidden'), 5000)
    } else {
      walkTipEl.hidden = false

      promptEl.classList.remove('is-show')
      bannerEl.classList.remove('is-show')
      clearTimeout(bannerTimer)
      walkTipEl.textContent = phone
        ? 'Sol başparmakla yürü · Sağ başparmakla bak · Sağ üstte harita'
        : 'WASD ile yürü · Shift ile hızlan · Fareyle bak · M harita'
      walkTipEl.classList.remove('is-hidden')
      clearTimeout(tipTimer)
      tipTimer = setTimeout(() => walkTipEl.classList.add('is-hidden'), 5000)
    }
    syncWalkControl()
  }

  for (const el of [topLeftEl, promptEl, offerEl, bookModal, viewerModal, winModal]) {
    el.addEventListener('pointerdown', e => e.stopPropagation())
  }

  menuBtn.addEventListener('click', () => {
    openBook(false)
    openWin(false)
    viewerModal.hidden = true
    hideOffer()
    if (map.isExpanded()) map.setExpanded(false)
    onMenuRequest?.()
  })
  counterBtn.addEventListener('click', () => openBook(bookModal.hidden))
  hintBtn.addEventListener('click', () => requestHint())
  soundBtn.addEventListener('click', () => {
    const muted = sound.toggleMute()
    soundBtn.innerHTML = muted ? ICON_SOUND_OFF : ICON_SOUND_ON
    soundBtn.classList.toggle('is-muted', muted)
    soundBtn.setAttribute('aria-pressed', String(muted))
    showBanner(muted ? 'Ses kapatıldı' : 'Ses açıldı', 1600)
  })
  let lastOfferAct = 0
  function triggerOfferGo(e) {
    e?.stopPropagation?.()
    const now = performance.now()
    if (now - lastOfferAct < 350) return
    lastOfferAct = now
    kit._sonOyunTik = now
    hideOffer()
    onSwitchToMystery?.()
  }
  offerGoBtn.addEventListener('click', triggerOfferGo)
  offerGoBtn.addEventListener('pointerup', triggerOfferGo)
  offerCloseBtn.addEventListener('click', () => hideOffer())

  bookTabs.querySelectorAll('.p-book-tab').forEach(tb => {
    tb.addEventListener('click', () => {
      bookTab = tb.dataset.tab
      syncBookView()
    })
  })
  $('.p-book-x').addEventListener('click', () => openBook(false))
  $('.p-book-ok').addEventListener('click', () => openBook(false))
  bookModal.addEventListener('click', e => { if (e.target === bookModal) openBook(false) })
  $('.p-reset-btn').addEventListener('click', () => { resetProgress(); openBook(false) })

  $('.p-viewer-close').addEventListener('click', () => { viewerModal.hidden = true; openBook(true, { view: bookTab }) })
  viewerModal.addEventListener('click', e => { if (e.target === viewerModal) { viewerModal.hidden = true; syncWalkControl() } })

  $('.p-win-x').addEventListener('click', () => openWin(false))
  $('.p-win-keep').addEventListener('click', () => openWin(false))
  winPrimaryBtn.addEventListener('click', () => openBook(true, { view: winActionTarget }))
  $('.p-win-replay').addEventListener('click', () => resetProgress())
  winModal.addEventListener('click', e => { if (e.target === winModal) openWin(false) })

  let lastPromptAct = 0
  function triggerPromptCollect(e) {
    e?.stopPropagation?.()
    const now = performance.now()
    if (now - lastPromptAct < 350) return
    lastPromptAct = now
    kit._sonOyunTik = now
    if (currentTarget) collect(currentTarget.id)
  }
  promptEl.addEventListener('click', triggerPromptCollect)
  promptEl.addEventListener('pointerup', triggerPromptCollect)

  const tmpVec = new pc.Vec3()
  const tmpScreen = new pc.Vec3()
  const cosLimit = Math.cos(cfg.bakisAcisiDerece * RAD)

  function pickPosterAt(clientX, clientY, { includeFound = false } = {}) {
    if (mode !== 'afis' && mode !== 'yuru') return null
    const camPos = camera.getPosition()
    let best = null, bestPx = Infinity
    for (const p of posterItems) {
      if (!p.holder.enabled) continue
      if (!includeFound && found.has(p.id)) continue
      tmpVec.sub2(camPos, p.pos)
      const dist = tmpVec.length()
      if (dist > cfg.etkilesimMesafesi + 0.5) continue
      if (tmpVec.dot(p.norm) <= 0.05) continue
      camera.camera.worldToScreen(p.pos, tmpScreen)
      if (tmpScreen.z <= 0) continue
      const projH = (p.boy / Math.max(dist, 0.35)) * (innerHeight / (2 * Math.tan(camera.camera.fov * RAD / 2)))
      const hitR = Math.max(48, projH * 0.62 + 18)
      const dPx = Math.hypot(tmpScreen.x - clientX, tmpScreen.y - clientY)
      if (dPx <= hitR && dPx < bestPx) {
        best = p
        bestPx = dPx
      }
    }
    return best
  }

  let tapInfo = null
  canvas.addEventListener('pointerdown', e => {
    if (mode !== 'afis' && mode !== 'yuru') return
    if (mode === 'afis') sound.unlock()
    if (document.pointerLockElement === canvas && currentTarget && mode === 'afis') {
      kit._sonOyunTik = performance.now()
      collect(currentTarget.id)
      return
    }
    tapInfo = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() }
  })

  canvas.addEventListener('pointerup', e => {
    if (!tapInfo || tapInfo.id !== e.pointerId) return
    const moved = Math.hypot(e.clientX - tapInfo.x, e.clientY - tapInfo.y)
    const dt = performance.now() - tapInfo.t
    tapInfo = null
    if (moved > 14 || dt > 450) return

    if (mode === 'afis') {
      const hit = pickPosterAt(e.clientX, e.clientY)
      if (hit) {
        kit._sonOyunTik = performance.now()
        collect(hit.id)
      }
    } else if (mode === 'yuru') {
      const hit = pickPosterAt(e.clientX, e.clientY, { includeFound: true })
      if (hit) {
        kit._sonOyunTik = performance.now()
        showOffer()
      }
    }
  }, { capture: true })

  window.addEventListener('keydown', e => {
    if (e.code === 'Tab') {
      const active = [viewerModal, winModal, bookModal].find(m => !m.hidden)
      if (active) {
        const all = [...active.querySelectorAll('button:enabled, input:enabled, [tabindex="0"]')].filter(x => x.getClientRects().length)
        const i = all.indexOf(document.activeElement)
        if (all.length && (i === -1 || (e.shiftKey ? i === 0 : i === all.length - 1))) {
          e.preventDefault()
          all[e.shiftKey ? all.length - 1 : 0].focus()
        }
        return
      }
    }
    if (e.repeat) return
    if (mode === 'menu' || mode === 'ucus') return
    if (document.activeElement && document.activeElement.tagName === 'INPUT') {
      if (e.code === 'Escape') {
        document.activeElement.blur()
        openBook(false)
      }
      return
    }
    if (e.code === 'KeyM') {
      map.toggle()
    } else if (e.code === 'KeyJ' && mode === 'afis') {
      e.preventDefault()
      openBook(bookModal.hidden)
    } else if (e.code === 'Tab' && mode === 'afis' && !map.isExpanded() && bookModal.hidden && viewerModal.hidden && winModal.hidden) {
      e.preventDefault()
      openBook(true)
    } else if (e.code === 'KeyI' && mode === 'afis' && bookModal.hidden && viewerModal.hidden && winModal.hidden) {
      requestHint()
    } else if (e.code === 'KeyE' && mode === 'afis' && currentTarget && bookModal.hidden && viewerModal.hidden && winModal.hidden) {
      collect(currentTarget.id)
    } else if (e.code === 'Escape') {
      if (!viewerModal.hidden) { viewerModal.hidden = true; syncWalkControl() }
      else if (!bookModal.hidden) openBook(false)
      else if (!winModal.hidden) openWin(false)
      else if (map.isExpanded()) map.setExpanded(false)
      else hideOffer()
    }
  })

  app.on('update', dt => {
    const safeDt = Math.min(dt, 0.05)
    const camPos = camera.getPosition()
    const camFwd = camera.forward
    const [, , , yawDeg] = kit.pose()

    if (mode === 'afis' || mode === 'yuru') {
      const rid = map.update(camPos.x, camPos.z, yawDeg)
      if (rid && !visited.has(rid)) {
        visited.add(rid)
        map.setVisited(visited)
        persist()
      }
    }

    let target = null
    let bestAlign = cosLimit
    for (const p of posterItems) {
      if (p.peelAnim) {
        p.peelAnim.t += safeDt
        const u = clamp(p.peelAnim.t / p.peelAnim.dur, 0, 1)
        const e = u * u
        const lift = e * 0.14
        p.holder.setPosition(
          p.basePos[0] + p.norm.x * lift,
          p.basePos[1] + e * 0.04,
          p.basePos[2] + p.norm.z * lift
        )
        p.holder.setEulerAngles(-e * 12, p.baseYaw - e * 10, p.baseRoll - e * 4)
        if (u >= 1) { p.peelAnim = null; p.holder.enabled = false }
        continue
      }
      if (!p.holder.enabled || found.has(p.id)) continue
      if (mode !== 'afis') {
        if (p.lastFocus !== 0.0) { p.paperMat.setParameter('uFocus', 0.0); p.lastFocus = 0.0 }
        continue
      }
      tmpVec.sub2(p.pos, camPos)
      const dist = tmpVec.length()
      const facing = -(tmpVec.dot(p.norm)) > 0.04
      if (facing && dist <= cfg.okumaMesafesi) {
        const align = tmpVec.dot(camFwd) / Math.max(dist, 1e-4)
        if (align > bestAlign) {
          const tx = p.pos.x + p.norm.x * 0.08
          const tz = p.pos.z + p.norm.z * 0.08
          let visible = false
          for (const dyOff of [0, -p.boy * 0.28, p.boy * 0.24]) {
            const ty = p.pos.y + dyOff
            const rdx = tx - camPos.x, rdy = ty - camPos.y, rdz = tz - camPos.z
            const rLen = Math.hypot(rdx, rdy, rdz)
            if (rLen <= 0.18) { visible = true; break }
            const hit = raycastCollision(kit.carpisma, camPos.x, camPos.y, camPos.z, rdx / rLen, rdy / rLen, rdz / rLen, rLen - 0.08, { ignoreLowFurniture: true })
            if (!hit) { visible = true; break }
          }
          if (visible) {
            bestAlign = align
            target = p
          }
        }
      }
      const focusVal = target === p ? 1.0 : 0.0
      if (p.lastFocus !== focusVal) {
        p.paperMat.setParameter('uFocus', focusVal)
        p.lastFocus = focusVal
      }
    }

    currentTarget = target
    const modalOpen = !bookModal.hidden || !viewerModal.hidden || !winModal.hidden || map.isExpanded()
    if (mode === 'afis' && target && !modalOpen) {
      promptTitle.textContent = `No. ${String(target.no).padStart(2, '0')} · ${target.ad}`
      promptAct.textContent = phone ? 'Dokun · Deftere ekle' : 'Tıkla / E · Deftere ekle'
      promptEl.classList.add('is-show')
    } else {
      promptEl.classList.remove('is-show')
    }

    const locked = document.pointerLockElement === canvas
    reticleEl.classList.toggle('is-lock', locked && !modalOpen && (mode === 'afis' || mode === 'yuru'))
    reticleEl.classList.toggle('is-target', !!target && !modalOpen && mode === 'afis')

    for (const pn of panelItems) {
      const dx = camPos.x - pn.pos.x
      const dz = camPos.z - pn.pos.z
      const dist = Math.hypot(dx, dz)
      const front = mode !== 'ucus' && dx * pn.norm.x + dz * pn.norm.z > 0.04
      const want = front ? smoothstep(cfg.levhaUzak, cfg.levhaYakin, dist) : 0
      if (want === 0 && pn.op === 0) continue

      pn.op += clamp(want - pn.op, -safeDt * 4, safeDt * 4)
      if (pn.op < 0.004) pn.op = 0
      pn.ent.enabled = pn.op > 0
      pn.mat.setParameter('uOpacity', pn.op)
    }
  })



  const api = {
    data,
    posterItems,
    panelItems,
    get activeSpecs() { return activeSpecs },
    allSpecs,
    found,
    visited,
    map,
    setMode,
    collect,
    reset: resetProgress,
    requestHint,
    clearHint,
    openBook,
    openWin,
    verifySecret,
    sound,
    get sonuc() { return completionRecord ? { ...completionRecord } : null },

    get durum() {
      return {
        mod: mode,
        bulunan: activeFoundCount(),
        toplam: activeSpecs.length,
        tumKatToplam: allSpecs.length,
        bulunanIdler: [...found],
        gezilenOdalar: [...visited],
        ipucuHedef: hintTargetId,
        ipucuAsama: hintStage,
        hedefPoster: currentTarget?.id || null,
        teklifAcik: offerEl.classList.contains('is-show'),
        haritaAcik: map.isExpanded(),
        defterAcik: !bookModal.hidden,
        defterSekme: bookTab,
        duvarAcik: !bookModal.hidden && !wallWrap.hidden,
        bitisAcik: !winModal.hidden,
        cozuldu: !!completionRecord,
        sonuc: completionRecord ? { ...completionRecord } : null,
        sesKapali: sound.muted,
        ucusAnimAktif: activeFlyCount > 0,
        posterOturtma: posterItems.map(p => ({
          id: p.id, no: p.no, snapped: p.snapped, deltaM: p.snapDeltaM,
          pos: p.pos.toArray().map(v => +v.toFixed(3)),
          norm: p.norm.toArray().map(v => +v.toFixed(3)),
          duvarda: p.holder.enabled
        })),
        aktifPaneller: panelItems.map(p => ({ id: p.id, metin: p.metin, ad: p.ad, gorunur: +p.op.toFixed(2) }))
      }
    }
  }

  return api
}
