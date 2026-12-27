

import { extractWorldMeshGeometry } from './carpisma.js'

const PENCERE_N = 4
const LAMBA_N = 12
const HALE_R = 0.115



const HALE_ORTAK = `
uniform vec3 uRenk;
uniform float uGuc;
float haleDusus(float d) {

  float p = max(0.0, 1.0 - d / ${HALE_R.toFixed(3)});
  return (0.62 * exp(-d / 0.0065) + 0.23 * exp(-d / 0.029)) * p * p;
}
vec4 haleRenk(float d, float guc) {
  float g = haleDusus(max(d, 0.0)) * guc;

  vec3 c = mix(uRenk * vec3(1.0, 0.93, 0.87), vec3(1.0), smoothstep(0.10, 0.60, g)) * g;
  float t = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  return vec4(max(c + t / 255.0, vec3(0.0)), 1.0);
}
`

const CUBUK_VERT = `
attribute vec3 aPosition;
uniform mat4 matrix_view;
uniform mat4 matrix_projection;
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uYan;
uniform float uIkiYuz;
varying vec2 vT;
varying vec4 vK01;
varying vec4 vK23;
varying float vGuc;

vec2 izdus(vec3 p, vec3 q) {
  const float zn = -0.08;
  if (p.z > zn) p = mix(p, q, clamp((p.z - zn) / max(p.z - q.z, 1e-5), 0.0, 1.0));
  return p.xy / max(-p.z, 0.02);
}
void main(void) {
  vec3 a = (matrix_view * vec4(uA, 1.0)).xyz;
  vec3 b = (matrix_view * vec4(uB, 1.0)).xyz;
  vec3 s = mat3(matrix_view) * uYan;
  vec2 k0 = izdus(a - s, b - s), k1 = izdus(b - s, a - s), k2 = izdus(b + s, a + s), k3 = izdus(a + s, b + s);
  vK01 = vec4(k0, k1);
  vK23 = vec4(k2, k3);
  vec2 ta = 0.5 * (k0 + k3), tb = 0.5 * (k1 + k2);
  vec2 d = tb - ta;
  float boy = length(d);
  vec2 u = boy > 1e-5 ? d / boy : vec2(1.0, 0.0);
  vec2 n = vec2(-u.y, u.x);
  float yari = max(max(abs(dot(k0 - ta, n)), abs(dot(k3 - ta, n))), max(abs(dot(k1 - tb, n)), abs(dot(k2 - tb, n))));
  float uc = max(max(abs(dot(k0 - ta, u)), abs(dot(k3 - ta, u))), max(abs(dot(k1 - tb, u)), abs(dot(k2 - tb, u))));
  vT = mix(ta - u * (uc + ${HALE_R.toFixed(3)}), tb + u * (uc + ${HALE_R.toFixed(3)}), aPosition.x) + n * aPosition.y * (yari + ${HALE_R.toFixed(3)});

  vec2 e1 = k2 - k0, e2 = k3 - k1;
  float alan = -0.5 * (e1.x * e2.y - e1.y * e2.x);
  if (uIkiYuz > 0.5) alan = abs(alan);
  float kalin = alan / max(boy + yari, 1e-4);
  vGuc = clamp(kalin / 0.0065, 0.0, 1.0);
  vGuc = sqrt(vGuc) * (a.z > -0.05 && b.z > -0.05 ? 0.0 : 1.0);

  float z = mix(min(a.z, -0.08), min(b.z, -0.08), aPosition.x);
  z = min(z + min(0.16, -z * 0.12), -0.07);
  vec4 c = matrix_projection * vec4(vT * -z, z, 1.0);

  gl_Position = vGuc > 0.002 ? vec4(c.xyz / c.w, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
`

const CUBUK_FRAG = `
varying vec2 vT;
varying vec4 vK01;
varying vec4 vK23;
varying float vGuc;
${HALE_ORTAK}
void kenar(vec2 p, vec2 a, vec2 b, inout float d, inout float s) {
  vec2 e = b - a, w = p - a;
  vec2 r = w - e * clamp(dot(w, e) / max(dot(e, e), 1e-10), 0.0, 1.0);
  d = min(d, dot(r, r));
  bvec3 c = bvec3(p.y >= a.y, p.y < b.y, e.x * w.y > e.y * w.x);
  if (all(c) || all(not(c))) s = -s;
}
void main(void) {
  float d = 1e9, s = 1.0;
  kenar(vT, vK01.xy, vK01.zw, d, s);
  kenar(vT, vK01.zw, vK23.xy, d, s);
  kenar(vT, vK23.xy, vK23.zw, d, s);
  kenar(vT, vK23.zw, vK01.xy, d, s);
  gl_FragColor = haleRenk(s * sqrt(d), vGuc * uGuc);
}
`

const HALKA_VERT = `
attribute vec3 aPosition;
uniform mat4 matrix_view;
uniform mat4 matrix_projection;
uniform vec4 uMerkez;
varying vec2 vT;
varying vec3 vC;
varying vec3 vX;
varying vec3 vZ;
varying float vGuc;
void main(void) {
  vec3 c = (matrix_view * vec4(uMerkez.xyz, 1.0)).xyz;
  vC = c;
  vX = mat3(matrix_view) * vec3(uMerkez.w, 0.0, 0.0);
  vZ = mat3(matrix_view) * vec3(0.0, 0.0, uMerkez.w);
  float z = min(c.z + uMerkez.w, -0.5);
  float r = uMerkez.w / -z + ${HALE_R.toFixed(3)};
  vT = c.xy / max(-c.z, 0.5) + vec2(aPosition.x * 2.0 - 1.0, aPosition.y) * r * 1.15;

  vGuc = smoothstep(uMerkez.w + 0.15, uMerkez.w + 0.9, -c.z);
  float zd = min(c.z + uMerkez.w + 0.10, -0.4);
  gl_Position = vGuc > 0.002 ? matrix_projection * vec4(vT * -zd, zd, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
`

const HALKA_FRAG = `
varying vec2 vT;
varying vec3 vC;
varying vec3 vX;
varying vec3 vZ;
varying float vGuc;
uniform float uKalin;
${HALE_ORTAK}
float uz2(float t) {
  vec3 p = vC + vX * cos(t) + vZ * sin(t);
  vec2 e = p.xy / max(-p.z, 0.05) - vT;
  return dot(e, e);
}
float tepe(float t, float h, float m) {
  float l = uz2(t - h), r = uz2(t + h);
  float k = l + r - 2.0 * m;
  return k > 1e-12 ? t + clamp(0.5 * h * (l - r) / k, -h, h) : t;
}
void main(void) {

  float t = 0.0, m = 1e9;
  for (int i = 0; i < 14; i++) {
    float a = float(i) * 0.4487990, d = uz2(a);
    if (d < m) { m = d; t = a; }
  }
  t = tepe(t, 0.30, m);
  t = tepe(t, 0.07, uz2(t));
  float d = sqrt(min(m, uz2(t)));
  float kal = uKalin / max(-vC.z, 0.5);
  float guc = vGuc * sqrt(clamp(kal / 0.0065, 0.0, 1.0));
  gl_FragColor = haleRenk(d - kal, guc * uGuc);
}
`



export const GOK_FRAG = srgb => `
${srgb}
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec3 vColor;
uniform sampler2D uBulut;
uniform vec3 uCamPos;
void main(void) {
  vec3 D = normalize(vWorldPos - uCamPos);
  vec3 N = normalize(vWorldNormal);
  float up = max(D.y, 0.0);

  vec2 g = D.xz / (up + 0.22);
  float b1 = texture2D(uBulut, g * 0.085 + vec2(0.13, 0.41)).r;
  float b2 = texture2D(uBulut, g * 0.21 + vec2(0.62, 0.08)).g;
  float bulut = smoothstep(0.30, 0.74, b1 * 0.72 + b2 * 0.28);
  vec3 mavi = mix(vec3(0.630, 0.835, 0.930), vec3(0.560, 0.785, 0.910), smoothstep(0.15, 0.95, up));
  vec3 beyaz = vec3(0.900, 0.950, 0.970);
  vec3 sky = mix(mavi, beyaz, bulut);

  float nv = clamp(abs(dot(D, N)), 0.06, 1.0);
  vec3 cam = exp(-vec3(0.108, 0.037, 0.028) * min(1.0 / nv, 9.0));
  float fr = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
  vec3 c = srgbToLinear(sky) * cam * (1.0 - 0.75 * fr);

  float kir = texture2D(uBulut, vWorldPos.xz * vec2(0.31, 0.17)).b;
  c *= 0.955 + 0.075 * kir;
  vec3 s = linearToSrgb(c);
  s += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  gl_FragColor = vec4(s, 1.0);
}
`



const ISIK_GLSL = `
uniform vec4 uLambaA[${LAMBA_N}];
uniform vec4 uLambaB[${LAMBA_N}];

float cizgiYansi(vec4 A, vec4 B, vec3 P, vec3 N, vec3 V, vec3 R, float al) {
  vec3 a = A.xyz - P, e = B.xyz - A.xyz;
  float ee = dot(e, e), re = dot(R, e);
  float t = clamp((dot(R, a) * re - dot(a, e)) / max(ee - re * re, 1e-4), 0.0, 1.0);
  vec3 L = a + e * t;
  float d = sqrt(max(dot(L, L), 0.04));
  L /= d;
  float nh = max(dot(N, normalize(L + V)), 0.0);
  float a2 = al * al;
  float q = nh * nh * (a2 - 1.0) + 1.0;
  float boy = sqrt(ee);
  float acik = boy / (d * 2.5 * al + boy);
  return B.w * (a2 / (3.14159 * q * q)) * max(dot(N, L), 0.0) * acik * A.w / d;
}
float lambaYansi(vec3 P, vec3 N, vec3 V, vec3 R, float al) {
  float top = 0.0;
  for (int i = 0; i < ${LAMBA_N}; i++) {
    if (uLambaB[i].w > 0.004) top += cizgiYansi(uLambaA[i], uLambaB[i], P, N, V, R, al);
  }
  return top;
}
`

const YAMA = {
  zemin: {
    ust: ISIK_GLSL + `uniform float uYansimaGuc;
uniform vec4 uPencereA[${PENCERE_N}];
uniform vec4 uPencereB[${PENCERE_N}];
`,
    son: `
  if (N.y > 0.75) {
    vec3 Nz = vec3(0.0, 1.0, 0.0);
    vec3 R = reflect(-V, Nz);
    float nv = max(dot(Nz, V), 0.02);
    float F = 0.035 + 0.965 * pow(1.0 - nv, 5.0);
    float y = lambaYansi(vWorldPos, Nz, V, R, 0.16);
    colLin += vec3(1.0, 0.965, 0.92) * (0.07 * (1.0 - exp(-y * F * uYansimaGuc / 0.07)));

    float g = 0.0;
    for (int i = 0; i < ${PENCERE_N}; i++) {
      if (uPencereB[i].w > 0.004) g += cizgiYansi(uPencereA[i], uPencereB[i], vWorldPos, Nz, V, R, 0.34);
    }
    float gp = 1.0 - exp(-g * (F + 0.05) * 5.5 * min(uYansimaGuc, 1.0) / 0.16);
    colLin = colLin * mix(vec3(1.0), vec3(0.86, 0.96, 1.05), gp) + vec3(0.62, 0.86, 1.10) * 0.10 * gp;
  }
`
  },
  paslanmaz: {
    ust: ISIK_GLSL + `uniform float uYansimaGuc;
uniform vec4 uKapak;
uniform float uKapakOrta;
float fircaG(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7)),
                          dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y) - 0.5;
}
vec3 fircaTaban(vec2 uv) {
  float en = max(uBakedSize.x, uBakedSize.y), lod = max(log2(en / 32.0), 0.0);
  vec2 t = 0.02 * en / uBakedSize;
  vec3 c = textureLod(uBakedMap, uv + t * vec2(1.0, 0.4), lod).rgb + textureLod(uBakedMap, uv + t * vec2(-0.4, 1.0), lod).rgb
         + textureLod(uBakedMap, uv + t * vec2(-1.0, -0.4), lod).rgb + textureLod(uBakedMap, uv + t * vec2(0.4, -1.0), lod).rgb;
  c *= 0.25;
  return uBakedIsLinear > 0.5 ? c : srgbToLinear(c);
}
`,
    son: `
  {
    vec3 yT = normalize(vec3(-N.z, 0.0, N.x) + 1e-4);
    float yat = dot(vWorldPos, yT), px = max(length(vec2(dFdx(yat), dFdy(yat))), 1e-6);
    float yakin = 1.0 - smoothstep(2.6, 5.5, distance(uCamPos, vWorldPos));
    if (uHasBaked > 0.5 && yakin > 0.0) {

      vec2 uv = vUv;
      float cizgi = 0.0, serbest = 1.0, kenarIsik = 0.0, esik = uKapak.w < -0.5 ? uKapak.z : 0.36;
      if (uKapak.w > -0.5) {
        float h = uKapak.w > 0.5 ? vWorldPos.z : vWorldPos.x;
        float dk = min(min(h - uKapak.x, uKapak.y - h), uKapak.z - vWorldPos.y);

        vec2 iter = vec2(max(uKapak.x + 0.045 - h, 0.0) - max(h - uKapak.y + 0.045, 0.0), -max(vWorldPos.y - uKapak.z + 0.045, 0.0));
        vec3 D = (uKapak.w > 0.5 ? vec3(0.0, 0.0, iter.x) : vec3(iter.x, 0.0, 0.0)) + vec3(0.0, iter.y, 0.0);
        vec3 Px = dFdx(vWorldPos), Py = dFdy(vWorldPos);
        float a11 = dot(Px, Px), a12 = dot(Px, Py), a22 = dot(Py, Py), b1 = dot(Px, D), b2 = dot(Py, D), det = max(a11 * a22 - a12 * a12, 1e-16);
        uv += dFdx(vUv) * ((b1 * a22 - b2 * a12) / det) + dFdy(vUv) * ((b2 * a11 - b1 * a12) / det);
        serbest = smoothstep(0.03, 0.05, dk) * smoothstep(0.034, 0.048, abs(h - uKapakOrta));
        float w = max(fwidth(dk), 1e-5);
        cizgi = clamp(0.5 - (dk - 0.004) / w, 0.0, 1.0) * min(1.0, 0.004 / w + 0.35);

        float od = abs(h - uKapakOrta);
        float ow = max(px, 0.0004);
        cizgi = max(cizgi, clamp(0.5 - (od - 0.0015) / ow, 0.0, 1.0) * min(1.0, 0.003 / ow));
        kenarIsik = clamp(0.5 - (abs(od - 0.0035) - 0.0015) / ow, 0.0, 1.0) * min(1.0, 0.003 / ow);
      }
      vec3 duz = fircaTaban(uv);
      float fark = abs(dot(colLin - duz, vec3(0.3, 0.6, 0.1))) / max(dot(duz, vec3(0.3, 0.6, 0.1)), 0.02);
      float keskin = smoothstep(esik, 2.0 * esik, fark) * serbest;
      colLin = mix(colLin, duz, yakin * (1.0 - keskin));

      float iz = fircaG(vec2(yat * 1900.0, vWorldPos.y * 5.0)) * (1.0 - smoothstep(0.00018, 0.00050, px))
               + 0.8 * fircaG(vec2(yat * 480.0 + 17.0, vWorldPos.y * 2.3)) * (1.0 - smoothstep(0.0007, 0.0021, px))
               + 0.32 * fircaG(vec2(yat * 90.0 + 5.0, vWorldPos.y * 0.7)) * (1.0 - smoothstep(0.004, 0.011, px));
      colLin *= 1.0 + 0.105 * iz * yakin * (1.0 - keskin);
      colLin *= (1.0 + 0.16 * kenarIsik * yakin) * (1.0 - 0.80 * cizgi * yakin);
    }
    vec3 R = reflect(-V, N);

    float yan = dot(R, yT);
    float bant = 0.5 + 0.5 * sin(yan * 5.5 + 0.7);
    float ust = smoothstep(-0.55, 0.75, R.y);
    float nv = max(dot(N, V), 0.02);
    float F = 0.55 + 0.45 * pow(1.0 - nv, 5.0);
    float ort = mix(0.97, 1.09, bant) * mix(0.98, 1.05, ust);
    float y = lambaYansi(vWorldPos, N, V, R, 0.30);
    colLin = colLin * ort + vec3(1.0, 0.95, 0.88) * min(y * F * uYansimaGuc, 0.12);
  }
`
  },

  camli: {
    ust: null,
    son: `
  {
    float nv = clamp(dot(N, V), 0.02, 1.0);
    float F = 0.075 + 0.925 * pow(1.0 - nv, 5.0);
    vec3 R = reflect(-V, N);
    colLin = mix(colLin, camOrtam(R), 0.75 * (F - 0.075));
    float y = camLambalar(vWorldPos, R) * step(0.01, uYansimaGuc);
    colLin = mix(colLin, vec3(1.0, 0.97, 0.92), clamp(y * (0.42 + 3.0 * F), 0.0, 1.0));
  }
`
  }
}



export const HALKA_N = 4
const AYNA_GLSL = `
uniform vec4 uLambaA[${LAMBA_N}];
uniform vec4 uLambaB[${LAMBA_N}];
uniform vec4 uHalka[${HALKA_N}];
uniform float uYansimaGuc;
vec3 camOrtam(vec3 R) {
  vec3 c = mix(vec3(0.24, 0.225, 0.20), vec3(0.56, 0.49, 0.41), smoothstep(-0.30, -0.02, R.y));
  return mix(c, vec3(0.16, 0.18, 0.20), smoothstep(0.22, 0.50, R.y));
}
float isikIz(float d, float yari, float px) {
  float w = max(px, 0.0006);
  float ic = clamp((yari - d) / w + 0.5, 0.0, 1.0) * min(1.0, 2.0 * yari / w);
  return ic + 0.10 * exp(-max(d - yari, 0.0) / 0.012);
}
float camLambalar(vec3 P, vec3 R) {
  float px = 0.75 * max(length(dFdx(R)), length(dFdy(R)));
  float top = 0.0;
  for (int i = 0; i < ${LAMBA_N}; i++) {
    if (uLambaB[i].w < 0.004) continue;
    vec3 a = uLambaA[i].xyz - P, e = uLambaB[i].xyz - uLambaA[i].xyz;
    float re = dot(R, e);
    float t = clamp((dot(R, a) * re - dot(a, e)) / max(dot(e, e) - re * re, 1e-4), 0.0, 1.0);
    vec3 L = a + e * t;
    float ileri = dot(L, R);
    if (ileri < 0.2 || L.y < 0.0) continue;
    top += uLambaB[i].w * isikIz(length(L - R * ileri) / ileri, 0.5 * uLambaA[i].w / ileri, px);
  }
  for (int i = 0; i < ${HALKA_N}; i++) {
    vec4 h = uHalka[i];
    if (h.w < 0.1 || abs(R.y) < 0.01) continue;
    float t = (h.y - P.y) / R.y;
    if (t < 0.3 || t > 40.0) continue;
    vec2 q = P.xz + R.xz * t - h.xz;
    float l = max(length(q), 1e-3), c = dot(q / l, normalize(R.xz + 1e-5));
    float d = abs(l - h.w) * mix(1.0, abs(R.y), c * c) / t;
    top += isikIz(d, 0.030 / t, px);
  }
  return top;
}
`
YAMA.camli.ust = AYNA_GLSL


export const KAPI_CAM_FRAG = (srgb, lamba) => `
${srgb}
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec3 vColor;
uniform vec3 uCamPos;
${lamba ? AYNA_GLSL : ''}
void main(void) {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  if (dot(N, V) < 0.0) N = -N;
  float nv = clamp(dot(N, V), 0.02, 1.0);

  vec3 ton = vec3(0.89, 0.72, 0.47);
  float at = 0.23 + 0.10 * (1.0 - nv);
  float F = 0.10 + 0.90 * pow(1.0 - nv, 5.0);
${lamba ? `  vec3 R = reflect(-V, N);
  vec3 ort = camOrtam(R);
  float y = camLambalar(vWorldPos, R) * step(0.01, uYansimaGuc);` : `  vec3 ort = vec3(0.50, 0.44, 0.37);
  float y = 0.0;`}
  float ar = clamp(F * 1.15, 0.0, 0.9);
  float al = clamp(y * (0.55 + 3.0 * F), 0.0, 0.97);
  vec3 c = ton;
  float a = at;
  float n = a + ar - a * ar;
  c = (c * a * (1.0 - ar) + linearToSrgb(ort) * ar) / n;
  a = n;
  n = a + al - a * al;
  c = (c * a * (1.0 - al) + vec3(1.0, 0.985, 0.955) * al) / n;
  gl_FragColor = vec4(c, n);
}
`


export function pismisYama(frag, tur, telefon = false) {
  let y = YAMA[tur]
  if (!y) return frag

  if (telefon) y = { ust: y.ust, son: y.son.replace('lambaYansi(vWorldPos, N, V, R, 0.30)', '0.0') }
  return frag
    .replace('void main(void) {', y.ust + 'void main(void) {')
    .replace('  gl_FragColor = vec4(linearToSrgb(colLin), 1.0);', y.son + '  gl_FragColor = vec4(linearToSrgb(colLin), 1.0);')
}


export function gorunumTuru(partInfo = {}, origMat = null) {
  const ad = (partInfo.ad || '').toLowerCase()
  const mad = (origMat?.name || '').toLowerCase()
  if (/cati_gokyuzu|^cam_cati/.test(ad) || /cati_gokyuzu/.test(mad)) return 'gok'
  if (/^asansor_[a-z]_(kapi|kasa|kutu|kutu_dis|donus|ust|harf|sove_[gk])$|^k_kd_lift_(kanat|cerceve|sol|sag|yan)$/.test(ad)) return 'paslanmaz'
  if (/^o_([bd]\d+_\d+|guney_\d+)_jaluzi$/.test(ad)) return 'camli'
  if (/^o_kapi_cam$/.test(ad)) return 'kapi_cam'
  if (partInfo.tur === 'zemin' && !/galeri|gal_taban/.test(ad)) return 'zemin'
  return null
}



export function bulutDokusu(device) {
  const n = 256
  let tohum = 20261226
  const rnd = () => { tohum = (tohum * 1664525 + 1013904223) >>> 0; return tohum / 4294967296 }
  const kat = (hucre) => {
    const g = Float32Array.from({ length: hucre * hucre }, rnd)
    const out = new Float32Array(n * n)
    for (let y = 0; y < n; y++) {
      const fy = y / n * hucre, y0 = Math.floor(fy), v = fy - y0, sv = v * v * v * (v * (v * 6 - 15) + 10)
      for (let x = 0; x < n; x++) {
        const fx = x / n * hucre, x0 = Math.floor(fx), u = fx - x0, su = u * u * u * (u * (u * 6 - 15) + 10)
        const i = (a, b) => g[((b + hucre) % hucre) * hucre + ((a + hucre) % hucre)]
        out[y * n + x] = (i(x0, y0) * (1 - su) + i(x0 + 1, y0) * su) * (1 - sv) + (i(x0, y0 + 1) * (1 - su) + i(x0 + 1, y0 + 1) * su) * sv
      }
    }
    return out
  }
  const fbm = (h0, adet) => {
    const t = new Float32Array(n * n)
    let g = 0.5
    for (let o = 0; o < adet; o++) { const k = kat(h0 << o); for (let i = 0; i < t.length; i++) t[i] += k[i] * g; g *= 0.5 }
    let lo = 1e9, hi = -1e9
    for (const v of t) { if (v < lo) lo = v; if (v > hi) hi = v }
    for (let i = 0; i < t.length; i++) t[i] = (t[i] - lo) / (hi - lo)
    return t
  }
  const R = fbm(3, 5), G = fbm(6, 5), B = fbm(8, 4)
  const tex = new pc.Texture(device, {
    name: 'bulut', width: n, height: n, format: pc.PIXELFORMAT_RGBA8, mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR,
    addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_REPEAT, anisotropy: 4
  })
  const px = tex.lock()
  for (let i = 0; i < n * n; i++) { px[i * 4] = R[i] * 255; px[i * 4 + 1] = G[i] * 255; px[i * 4 + 2] = B[i] * 255; px[i * 4 + 3] = 255 }
  tex.unlock()
  return tex
}




function govdeKutulari(pos, idx, sec) {
  const n = pos.length / 3
  const ebe = new Int32Array(n).map((_, i) => i)
  const bul = i => { while (ebe[i] !== i) { ebe[i] = ebe[ebe[i]]; i = ebe[i] } return i }
  const ayni = new Map()
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos[i * 3] * 500)},${Math.round(pos[i * 3 + 1] * 500)},${Math.round(pos[i * 3 + 2] * 500)}`
    const o = ayni.get(k)
    if (o === undefined) ayni.set(k, i); else ebe[bul(i)] = bul(o)
  }
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = bul(idx[t])
    ebe[bul(idx[t + 1])] = a
    ebe[bul(idx[t + 2])] = a
  }
  const kutu = new Map()
  for (let i = 0; i < n; i++) {
    if (sec && !sec(i)) continue
    const k = bul(i)
    let b = kutu.get(k)
    if (!b) kutu.set(k, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity])
    for (let e = 0; e < 3; e++) { const v = pos[i * 3 + e]; if (v < b[e]) b[e] = v; if (v > b[e + 3]) b[e + 3] = v }
  }

  const L = [...kutu.values()]
  for (let i = 0; i < L.length; i++) {
    for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j], p = 0.04
      if (a[0] - p < b[3] && b[0] - p < a[3] && a[1] - p < b[4] && b[1] - p < a[4] && a[2] - p < b[5] && b[2] - p < a[5]) {
        for (let e = 0; e < 3; e++) { a[e] = Math.min(a[e], b[e]); a[e + 3] = Math.max(a[e + 3], b[e + 3]) }
        L.splice(j, 1)
        j = i
      }
    }
  }
  return L
}

function parlakKoseler(mi) {
  const mesh = mi.mesh
  const renk = []
  const adet = mesh.getColors ? mesh.getColors(renk) : 0
  if (!adet) return null
  const enb = renk.reduce((a, b) => Math.max(a, b), 0)
  const olcek = enb > 300 ? 1 / 65535 : enb > 1.5 ? 1 / 255 : 1

  return i => Math.min(renk[i * 4], renk[i * 4 + 1], renk[i * 4 + 2]) * olcek > 0.40
}

function lambalariBul(kayitlar) {
  const cubuk = [], halka = [], aplik = [], cam = [], fon = []
  for (const k of kayitlar) {
    const mad = (k.malAd || '').toLowerCase(), ad = (k.ad || '').toLowerCase()
    if (/aplik/.test(ad) && /aplik/.test(mad)) {
      const m = k.meshInstance.node.getWorldTransform()
      const b = k.meshInstance.mesh.aabb
      const c = b.center, h = b.halfExtents
      const x = c.x - h.x + h.z
      for (const y of [c.y + h.y, c.y - h.y]) {
        const p = m.transformPoint(new pc.Vec3(x, y, c.z))
        aplik.push({ p: [p.x, p.y, p.z], r: h.z * 0.7 })
      }
      continue
    }

    if (/^dis_fon/.test(ad) || /^(yapi_camlari|pencere_camlari|dkol_vasistas)/.test(ad)) {
      const g = extractWorldMeshGeometry(k.meshInstance)
      if (!g) continue
      if (/^dis_fon/.test(ad)) {
        for (let t = 0; t + 2 < g.indices.length; t += 3) {
          const u = [0, 1, 2].map(j => g.positions.subarray(g.indices[t + j] * 3, g.indices[t + j] * 3 + 3))
          fon.push([0, 1, 2].map(e => Math.min(u[0][e], u[1][e], u[2][e])).concat([0, 1, 2].map(e => Math.max(u[0][e], u[1][e], u[2][e]))))
        }
      } else cam.push(...govdeKutulari(g.positions, g.indices, null))
      continue
    }
    const halkaMi = /halka_[a-z0-9]+_(ust|orta|alt|zemin)/.test(mad)
    if (!halkaMi && !/(^|_)led(_|$)/.test(mad)) continue
    const g = extractWorldMeshGeometry(k.meshInstance)
    if (!g) continue
    if (halkaMi) {
      const [b] = govdeKutulari(g.positions, g.indices, null).sort((a, c) => (c[3] - c[0]) - (a[3] - a[0]))
      if (!b) continue
      const r = (b[3] - b[0] + b[5] - b[2]) * 0.25
      if (r > 0.2) halka.push({ c: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], r })
      continue
    }
    for (const b of govdeKutulari(g.positions, g.indices, parlakKoseler(k.meshInstance))) {
      const dx = b[3] - b[0], dz = b[5] - b[2], y = b[1]
      if (Math.max(dx, dz) < 0.3 || Math.max(dx, dz) > 4) continue
      const cx = (b[0] + b[3]) / 2, cz = (b[2] + b[5]) / 2
      cubuk.push(dx > dz
        ? { a: [b[0], y, cz], b: [b[3], y, cz], yan: [0, 0, -dz / 2] }
        : { a: [cx, y, b[2]], b: [cx, y, b[5]], yan: [dx / 2, 0, 0] })
    }
  }
  const pencere = []
  for (const c of cam) {
    if (c[4] - c[1] < 0.8) continue
    const e = c[3] - c[0] < c[5] - c[2] ? 0 : 2, o = 2 - e
    const disarida = fon.some(f => f[e + 3] - f[e] < 0.5 && Math.abs(f[e] - c[e]) < 6 && f[o] < c[o] && f[o + 3] > c[o + 3])
    if (!disarida) continue
    const x = (c[0] + c[3]) / 2, z = (c[2] + c[5]) / 2
    const w = (c[o + 3] - c[o]) / 2, m = (c[o] + c[o + 3]) / 2

    const es = pencere.find(p => p.e === e && Math.abs(p.m - m) < Math.max(p.w, w))
    if (es) {
      es.a[1] = Math.min(es.a[1], c[1]); es.b[1] = Math.max(es.b[1], c[4]); es.w = Math.max(es.w, w)
    } else pencere.push({ a: [x, c[1], z], b: [x, c[4], z], w, e, m })
  }
  return { cubuk, halka, aplik, pencere }
}

export class Gorunum {
  
  static kur(ayar) {
    try { return new Gorunum(ayar) } catch (e) { console.warn('[gorunum] kurulamadı:', e); return null }
  }

  constructor({ app, camera, malzeme, phone = false }) {
    this.app = app
    this.camera = camera
    this.malzeme = malzeme
    this.phone = phone
    this.gruplar = []
    this.lambalar = lambalariBul(malzeme.surfaceEntries)
    if (phone) return
    this._haleKur()
    this._yansimaKur()
    this.guncelle()
  }

  set hale(v) { if (this.kok) this.kok.enabled = !!v }
  get hale() { return !!this.kok?.enabled }

  _haleKur() {
    const device = this.app.graphicsDevice
    const mesh = new pc.Mesh(device)
    mesh.setPositions([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0])
    mesh.setIndices([0, 1, 2, 0, 2, 3])
    mesh.update()
    const mal = (ad, vert, frag) => {
      const m = new pc.ShaderMaterial({ uniqueName: ad, attributes: { aPosition: pc.SEMANTIC_POSITION }, vertexGLSL: vert, fragmentGLSL: frag })
      m.blendType = pc.BLEND_SCREEN
      m.depthWrite = false
      m.depthTest = true
      m.cull = pc.CULLFACE_NONE
      m.update()
      return m
    }
    const mC = mal('hale_cubuk', CUBUK_VERT, CUBUK_FRAG)
    const mH = mal('hale_halka', HALKA_VERT, HALKA_FRAG)
    this.kok = new pc.Entity('Hale')
    const L = []
    const ekle = (m, kutu, par) => {
      const mi = new pc.MeshInstance(mesh, m, this.kok)
      mi.castShadow = false
      for (const [k, v] of Object.entries(par)) mi.setParameter(k, Array.isArray(v) ? new Float32Array(v) : v)

      const c = new pc.Vec3((kutu[0] + kutu[3]) / 2, (kutu[1] + kutu[4]) / 2, (kutu[2] + kutu[5]) / 2)
      const h = new pc.Vec3((kutu[3] - kutu[0]) / 2 + 0.6, (kutu[4] - kutu[1]) / 2 + 0.6, (kutu[5] - kutu[2]) / 2 + 0.6)
      mi.haleKutu = new pc.BoundingBox(c, h)
      L.push(mi)
    }
    for (const c of this.lambalar.cubuk) {
      const y = Math.min(c.a[1], c.b[1])
      ekle(mC, [Math.min(c.a[0], c.b[0]), y, Math.min(c.a[2], c.b[2]), Math.max(c.a[0], c.b[0]), y, Math.max(c.a[2], c.b[2])],
        { uA: c.a, uB: c.b, uYan: c.yan, uIkiYuz: 0, uRenk: [1.0, 0.975, 0.95], uGuc: 1.0 })
    }
    for (const p of this.lambalar.aplik) {
      const [x, y, z] = p.p, r = p.r
      ekle(mC, [x - r, y, z - r, x + r, y, z + r],
        { uA: [x - r, y, z], uB: [x + r, y, z], uYan: [0, 0, -r], uIkiYuz: 1, uRenk: [1.0, 0.86, 0.70], uGuc: 0.40 })
    }
    for (const h of this.lambalar.halka) {
      const [x, y, z] = h.c, r = h.r
      ekle(mH, [x - r, y, z - r, x + r, y, z + r], { uMerkez: [x, y, z, r - 0.03], uKalin: 0.034, uRenk: [1.0, 0.95, 0.88], uGuc: 0.9 })
    }
    this.haleler = L
    this.kok.addComponent('render', { meshInstances: L, castShadows: false, receiveShadows: false })

    for (const mi of L) mi.setCustomAabb(mi.haleKutu)
    this.app.root.addChild(this.kok)
  }

  _yansimaKur() {

    const zeminler = new Map()
    const metal = [], camli = [], kapi = []
    for (const m of this.malzeme.gorunumMalzemeleri || []) {
      if (m.tur === 'paslanmaz') { metal.push(m.mat); continue }
      if (m.tur === 'camli') { camli.push(m.mat); continue }
      if (m.tur === 'kapi_cam') { kapi.push(m); continue }
      if (m.tur !== 'zemin') continue
      const b = m.meshInstance.aabb, a = b.getMin(), c = b.getMax()
      const e = zeminler.get(m.ad) || { mats: [], k: [Infinity, Infinity, -Infinity, -Infinity] }
      e.mats.push(m.mat)
      e.k = [Math.min(e.k[0], a.x), Math.min(e.k[1], a.z), Math.max(e.k[2], c.x), Math.max(e.k[3], c.z)]
      zeminler.set(m.ad, e)
    }
    const isik = []
    for (const c of this.lambalar.cubuk) isik.push({ a: c.a, b: c.b, w: Math.hypot(...c.yan), oda: null })
    for (const h of this.lambalar.halka) {
      if (h.c[1] < 1.0 || h.c[1] > 5.0) continue
      isik.push({ a: [h.c[0] - h.r * 0.8, h.c[1], h.c[2]], b: [h.c[0] + h.r * 0.8, h.c[1], h.c[2]], w: 0.06, oda: null, halka: true })
    }
    const acik = []
    const acikMi = ad => /hol|asansor|kopru|kol|koridor|kor_|esik/.test(ad)
    const icinde = (k, p, pay) => p[0] > k[0] - pay && p[0] < k[2] + pay && p[2] > k[1] - pay && p[2] < k[3] + pay
    for (const [ad, z] of zeminler) {
      if (acikMi(ad)) { acik.push(...z.mats); continue }
      const ic = isik.filter(l => {
        const x = (l.a[0] + l.b[0]) / 2, y = (l.a[2] + l.b[2]) / 2
        return x > z.k[0] && x < z.k[2] && y > z.k[1] && y < z.k[3]
      })
      for (const l of ic) l.oda = ad
      this._grup(z.mats, ic, this.lambalar.pencere.filter(p => icinde(z.k, p.a, 0.6)))
    }
    const kalan = isik.filter(l => !l.oda)
    const odalar = [...zeminler].filter(([ad]) => !acikMi(ad)).map(([, z]) => z.k)
    this._grup(acik, kalan, this.lambalar.pencere.filter(p => !odalar.some(k => icinde(k, p.a, 0.6))))
    this._grup(metal, kalan, null)

    const kor = l => { const x = (l.a[0] + l.b[0]) / 2; return x > 5.2 && x < 8.0 && l.a[1] < 3.1 }
    const bosHalka = new Float32Array(HALKA_N * 4)
    for (const m of camli) m.setParameter('uHalka[0]', bosHalka)
    if (camli.length) this._grup(camli, isik.filter(kor), null)
    for (const { mat, meshInstance } of kapi) {
      const c = meshInstance.aabb.center, H = new Float32Array(HALKA_N * 4)
      this.lambalar.halka.filter(h => h.c[1] > 1 && h.c[1] < 5).sort((p, q) => Math.hypot(p.c[0] - c.x, p.c[2] - c.z) - Math.hypot(q.c[0] - c.x, q.c[2] - c.z))
        .slice(0, HALKA_N).forEach((h, i) => H.set([...h.c, h.r - 0.03], i * 4))
      mat.setParameter('uHalka[0]', H)
    }
    if (kapi.length) this._grup(kapi.map(m => m.mat), isik.filter(l => !l.halka), null)
  }

  _grup(mats, isiklar, pencereler, guc = 5.0) {
    const A = new Float32Array(LAMBA_N * 4), B = new Float32Array(LAMBA_N * 4)
    for (const m of mats) {
      m.setParameter('uLambaA[0]', A)
      m.setParameter('uLambaB[0]', B)
      m.setParameter('uYansimaGuc', guc)
    }
    if (pencereler) {
      const PA = new Float32Array(PENCERE_N * 4), PB = new Float32Array(PENCERE_N * 4)
      pencereler.sort((a, b) => b.w - a.w).slice(0, PENCERE_N).forEach((p, i) => { PA.set([...p.a, p.w], i * 4); PB.set([...p.b, 1], i * 4) })
      for (const m of mats) { m.setParameter('uPencereA[0]', PA); m.setParameter('uPencereB[0]', PB) }
    }
    this.gruplar.push({ mats, isiklar, A, B, guc, sira: isiklar.map(l => ({ l, d: 0 })) })
  }

  set yansima(v) { for (const g of this.gruplar) for (const m of g.mats) m.setParameter('uYansimaGuc', v === true ? g.guc : Number(v) || 0) }

  
  guncelle() {
    if (this.phone) return
    if (this.kok) {
      const acik = !this.malzeme._surfaceIdActive && !this.kapali
      if (this.kok.enabled !== acik) this.kok.enabled = acik
    }
    const p = this.camera.getPosition(), f = this.camera.forward

    const x = p.x + f.x * 3, z = p.z + f.z * 3
    for (const g of this.gruplar) {
      for (const s of g.sira) s.d = Math.hypot((s.l.a[0] + s.l.b[0]) / 2 - x, (s.l.a[2] + s.l.b[2]) / 2 - z)
      g.sira.sort((a, b) => a.d - b.d)
      const sinir = Math.min(g.sira[LAMBA_N]?.d ?? 24, 24)
      for (let i = 0; i < LAMBA_N; i++) {
        const s = g.sira[i], o = i * 4
        if (!s) { g.B[o + 3] = 0; continue }
        g.A.set(s.l.a, o); g.A[o + 3] = s.l.w
        g.B.set(s.l.b, o); g.B[o + 3] = Math.max(0, Math.min(1, (sinir - s.d) / 2.5))
      }
    }
  }
}
