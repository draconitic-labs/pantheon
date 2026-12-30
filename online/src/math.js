// Small vector kit. Vectors are plain arrays in double precision; a frame is [x, y, z] unit vectors.
export const TAU = Math.PI * 2, DEG = Math.PI / 180;
export const AU = 1.495978707e11, PC = 3.0856775814913673e16, KPC = 1e3 * PC, MPC = 1e6 * PC, GPC = 1e9 * PC;
export const LY = 9.4607304725808e15, C = 299792458, DAY = 86400, YEAR = 365.25;

export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// frame whose z is `z` and whose y leans toward `up`
export function frame(z, up) {
  z = norm(z);
  let x = cross(up, z);
  if (len(x) < 1e-6) x = cross([1, 0, 0], z);
  x = norm(x);
  return [x, cross(z, x), z];
}
export const apply = (f, v) => [
  f[0][0] * v[0] + f[1][0] * v[1] + f[2][0] * v[2],
  f[0][1] * v[0] + f[1][1] * v[1] + f[2][1] * v[2],
  f[0][2] * v[0] + f[1][2] * v[1] + f[2][2] * v[2]];
export const unapply = (f, v) => [dot(f[0], v), dot(f[1], v), dot(f[2], v)];

export function quat(f) {
  const [m00, m10, m20] = f[0], [m01, m11, m21] = f[1], [m02, m12, m22] = f[2], t = m00 + m11 + m22;
  let q;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]; }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]; }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s]; }
  return q;
}
export function slerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1;
  if (d < 0) { d = -d; s = -1; }
  let u = 1 - t, v = t;
  if (d < 0.9995) { const w = Math.acos(d), k = Math.sin(w); u = Math.sin(u * w) / k; v = Math.sin(v * w) / k; }
  const q = a.map((x, i) => x * u + b[i] * v * s), l = Math.hypot(...q);
  return q.map((x) => x / l);
}
export function unquat([x, y, z, w]) {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
    [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]];
}
// turn a frame about its own y, then its own x
export function turn(f, yaw, pitch) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const x = lerpAxis(f[0], f[2], cy, -sy), z1 = lerpAxis(f[0], f[2], sy, cy);
  const y = lerpAxis(f[1], z1, cp, -sp), z = lerpAxis(f[1], z1, sp, cp);
  return [x, y, z];
}
const lerpAxis = (a, b, s, t) => [a[0] * s + b[0] * t, a[1] * s + b[1] * t, a[2] * s + b[2] * t];

// ---- directions and frames of the sky, all in heliocentric ecliptic J2000 ----
const EPS = 23.4392911 * DEG, CE = Math.cos(EPS), SE = Math.sin(EPS);
export const icrs = (x, y, z) => [x, CE * y + SE * z, -SE * y + CE * z];
export const radec = (ra, dec) => { const a = ra * DEG, d = dec * DEG, c = Math.cos(d); return icrs(c * Math.cos(a), c * Math.sin(a), Math.sin(d)); };
export const NGP = radec(192.85948, 27.12825);
export const GCDIR = radec(266.405, -28.936);
// columns of galactic x (to the centre), y (l = 90), z (north pole)
export const GAL = (() => { const x = norm(mad(GCDIR, NGP, -dot(GCDIR, NGP))); return [x, cross(NGP, x), NGP]; })();
export const R0 = 8.178 * KPC;
export const GC = mul(GAL[0], R0);

// ---- how long light has been on its way across a comoving distance (flat ΛCDM, Planck 2018) ----
const H0 = 67.7, OM = 0.31, TH = 977.792 / H0;       // Hubble time in Gyr
const CD = [0], LT = [0], ZS = [0];
for (let i = 1, d = 0, t = 0; i <= 900; i++) {
  const z0 = Math.expm1((i - 1) * 0.0085), z1 = Math.expm1(i * 0.0085), z = (z0 + z1) / 2;
  const e = Math.sqrt(OM * (1 + z) ** 3 + 9.1e-5 * (1 + z) ** 4 + 1 - OM);
  d += (z1 - z0) / e * 299792.458 / H0; t += (z1 - z0) / e / (1 + z) * TH;
  CD.push(d); LT.push(t * 1e9); ZS.push(z1);
}
export const EDGE = CD[823] * MPC;                    // z ≈ 1090, where the oldest light was let go
export function lightYears(m) {                       // age of the light, in years
  const mpc = m / MPC;
  if (mpc < 12) return m / LY;
  let i = 1; while (i < 899 && CD[i] < mpc) i++;
  return mix(LT[i - 1], LT[i], clamp((mpc - CD[i - 1]) / (CD[i] - CD[i - 1])));
}
export function distanceForAge(years) {
  if (years < 3.8e7) return years * LY;
  let i = 1; while (i < 899 && LT[i] < years) i++;
  return mix(CD[i - 1], CD[i], clamp((years - LT[i - 1]) / (LT[i] - LT[i - 1]))) * MPC;
}
