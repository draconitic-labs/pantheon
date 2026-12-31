// Where everything is. JPL kernel positions come from small yearly files (tools/build_eph.py);
// outside them, and until the first one arrives, the mean elements of ../../pantheon-web/js/eph.js.
// Heliocentric ecliptic J2000, metres; time is a TDB Julian date.
import { bin, json } from './data.js';
import { AU, DEG, TAU, apply, add, cross, dot, icrs, len, mad, mul, norm, sub, frame } from './math.js';

const J2000 = 2451545;
export const now = () => 2440587.5 + Date.now() / 864e5 + 69.184 / 86400;
export const jdOf = (ms) => 2440587.5 + ms / 864e5 + 69.184 / 86400;
export const dateOf = (jd) => new Date((jd - 2440587.5) * 864e5 - 69184);

const P = (name, el, rate, radiusKm, gm, obl, rot, color, color2, rim, kind, flat) => ({ name, el, rate, radius: radiusKm * 1e3, color, color2, rim, flat });
const Mn = (parent, name, aKm, period, radiusKm, e, phase, color, color2) => ({ parent, name, a: aKm * 1e3, period, radius: radiusKm * 1e3, e, phase, color, color2 });

export const PLANETS = [
  P('Mercury',
    [0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593],
    [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
    2439.7, 2.2032e13, 0.03, 1407.6,
    [0.62, 0.58, 0.54], [0.38, 0.35, 0.33], [0.0, 0.0, 0.0], 1.0, 0.0),
  P('Venus',
    [0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255],
    [0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418],
    6051.8, 3.24859e14, 177.4, -5832.5,
    [0.93, 0.85, 0.66], [0.80, 0.70, 0.52], [0.95, 0.85, 0.6], 2.0, 0.0),
  P('Earth',
    [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0.0],
    [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0.0],
    6371.0, 3.986004418e14, 23.44, 23.9345,
    [0.09, 0.22, 0.45], [0.2, 0.32, 0.2], [0.45, 0.65, 1.0], 4.0, 0.0034),
  P('Mars',
    [1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
    [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
    3389.5, 4.2828375e13, 25.19, 24.6229,
    [0.78, 0.42, 0.26], [0.48, 0.26, 0.18], [0.9, 0.55, 0.35], 1.0, 0.0059),
  P('Jupiter',
    [5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
    [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
    69911.0, 1.26686534e17, 3.13, 9.925,
    [0.83, 0.72, 0.55], [0.62, 0.45, 0.34], [0.9, 0.8, 0.6], 2.0, 0.065),
  P('Saturn',
    [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448],
    [-0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
    58232.0, 3.7931187e16, 26.73, 10.656,
    [0.91, 0.83, 0.63], [0.75, 0.66, 0.47], [0.95, 0.88, 0.65], 2.0, 0.098),
  P('Uranus',
    [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.95427630, 74.01692503],
    [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
    25362.0, 5.793939e15, 97.8, -17.24,
    [0.62, 0.85, 0.88], [0.5, 0.72, 0.78], [0.7, 0.95, 1.0], 2.0, 0.023),
  P('Neptune',
    [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574],
    [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664],
    24622.0, 6.836529e15, 28.3, 16.11,
    [0.32, 0.45, 0.92], [0.2, 0.3, 0.7], [0.5, 0.65, 1.0], 2.0, 0.017),
  P('Pluto',
    [39.48211675, 0.24882730, 17.14001206, 238.92903833, 224.06891629, 110.30393684],
    [-0.00031596, 0.00005170, 0.00004818, 145.20780515, -0.04062942, -0.01183482],
    1188.3, 8.71e11, 122.5, -153.29,
    [0.78, 0.68, 0.58], [0.55, 0.46, 0.4], [0.0, 0.0, 0.0], 5.0, 0.0),
];

const MOON_INCL = [
  0.0, 1.1, 1.8, 0.04, 0.47, 0.2, 0.2, 1.57, 0.01, 1.1, 0.03, 0.35, 0.35, 15.47, 4.34, 0.04,
  0.13, 0.08, 0.07, 156.9, 0.08,
];

export const MOONS = [
  Mn(2, 'Moon', 384400.0, 27.321661, 1737.4, 0.0549, 135.27, [0.62, 0.62, 0.6], [0.42, 0.42, 0.42], 5.0),
  Mn(3, 'Phobos', 9376.0, 0.3189, 11.3, 0.0151, 30.0, [0.55, 0.5, 0.46], [0.35, 0.32, 0.3], 5.0),
  Mn(3, 'Deimos', 23463.0, 1.2624, 6.2, 0.0002, 200.0, [0.58, 0.53, 0.48], [0.38, 0.35, 0.32], 5.0),
  Mn(4, 'Io', 421800.0, 1.769138, 1821.6, 0.0041, 20.0, [0.92, 0.82, 0.45], [0.7, 0.55, 0.3], 1.0),
  Mn(4, 'Europa', 671100.0, 3.551181, 1560.8, 0.0094, 140.0, [0.85, 0.82, 0.75], [0.65, 0.6, 0.55], 5.0),
  Mn(4, 'Ganymede', 1070400.0, 7.154553, 2634.1, 0.0013, 260.0, [0.62, 0.58, 0.52], [0.45, 0.42, 0.38], 5.0),
  Mn(4, 'Callisto', 1882700.0, 16.689017, 2410.3, 0.0074, 80.0, [0.5, 0.46, 0.42], [0.32, 0.3, 0.28], 5.0),
  Mn(5, 'Mimas', 185540.0, 0.942422, 198.2, 0.0196, 10.0, [0.7, 0.7, 0.68], [0.5, 0.5, 0.48], 5.0),
  Mn(5, 'Enceladus', 238040.0, 1.370218, 252.1, 0.0047, 90.0, [0.92, 0.94, 0.96], [0.75, 0.78, 0.82], 5.0),
  Mn(5, 'Tethys', 294670.0, 1.887802, 531.1, 0.0001, 170.0, [0.78, 0.78, 0.76], [0.58, 0.58, 0.56], 5.0),
  Mn(5, 'Dione', 377420.0, 2.736915, 561.4, 0.0022, 250.0, [0.75, 0.75, 0.73], [0.55, 0.55, 0.53], 5.0),
  Mn(5, 'Rhea', 527070.0, 4.5175, 763.8, 0.001, 330.0, [0.72, 0.72, 0.7], [0.52, 0.52, 0.5], 5.0),
  Mn(5, 'Titan', 1221870.0, 15.945421, 2574.7, 0.0288, 60.0, [0.80, 0.50, 0.17], [0.72, 0.43, 0.14], 2.0),
  Mn(5, 'Iapetus', 3560840.0, 79.330183, 734.5, 0.0293, 120.0, [0.66, 0.62, 0.55], [0.25, 0.22, 0.2], 5.0),
  Mn(6, 'Miranda', 129900.0, 1.413479, 235.8, 0.0013, 15.0, [0.68, 0.7, 0.72], [0.5, 0.52, 0.54], 5.0),
  Mn(6, 'Ariel', 190900.0, 2.520379, 578.9, 0.0012, 100.0, [0.7, 0.72, 0.74], [0.52, 0.54, 0.56], 5.0),
  Mn(6, 'Umbriel', 266000.0, 4.144177, 584.7, 0.0039, 190.0, [0.5, 0.52, 0.55], [0.35, 0.37, 0.4], 5.0),
  Mn(6, 'Titania', 436300.0, 8.705872, 788.9, 0.0011, 280.0, [0.65, 0.67, 0.7], [0.48, 0.5, 0.52], 5.0),
  Mn(6, 'Oberon', 583500.0, 13.463239, 761.4, 0.0014, 340.0, [0.6, 0.6, 0.62], [0.44, 0.44, 0.46], 5.0),
  Mn(7, 'Triton', 354759.0, 5.876854, 1353.4, 0.00002, 50.0, [0.78, 0.8, 0.85], [0.6, 0.62, 0.68], 5.0),
  Mn(8, 'Charon', 19591.0, 6.38723, 606.0, 0.0002, 220.0, [0.6, 0.58, 0.56], [0.42, 0.4, 0.38], 5.0),
];

const IAU_ROT = [
  [281.0103, -0.0328, 61.4155, -0.0049, 329.5988, 6.1385108],        // Mercury
  [272.76, 0.0, 67.16, 0.0, 160.20, -1.4813688],                     // Venus (retrograde)
  [0.0, -0.641, 90.0, -0.557, 190.147, 360.9856235],                 // Earth
  [317.269202, -0.109275, 54.432516, -0.058271, 176.049863, 350.891982443], // Mars
  [268.056595, -0.006499, 64.495303, 0.002413, 284.95, 870.536],     // Jupiter (Sys III)
  [40.589, -0.036, 83.537, -0.004, 38.90, 810.7939024],              // Saturn
  [257.311, 0.0, -15.175, 0.0, 203.81, -501.1600928],                // Uranus (retrograde)
  [299.36, 0.0, 43.46, 0.0, 249.978, 541.1397757],                   // Neptune
  [132.993, 0.0, -6.163, 0.0, 302.695, 56.3625225],                  // Pluto
];

function kepler(M, e) {
  let E = e < 0.8 ? M : Math.PI;
  for (let k = 0; k < 9; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  return E;
}
function toEcl(node, inc, argp, x, y) {
  const ca = Math.cos(argp), sa = Math.sin(argp), px = ca * x - sa * y, py = sa * x + ca * y;
  const qy = Math.cos(inc) * py, qz = Math.sin(inc) * py, cn = Math.cos(node), sn = Math.sin(node);
  return [cn * px - sn * qy, sn * px + cn * qy, qz];
}
function shape(p, jd) {
  const t = Math.min(Math.max((jd - J2000) / 36525, -2), 0.5), v = (i) => p.el[i] + p.rate[i] * t;
  return { a: v(0) * AU, e: v(1), inc: v(2) * DEG, lp: v(4) * DEG, node: v(5) * DEG, l: (p.el[3] + p.rate[3] * (jd - J2000) / 36525) * DEG };
}
function mean(i, jd) {
  const s = shape(PLANETS[i], jd), E = kepler((s.l - s.lp) % TAU, s.e);
  const p = toEcl(s.node, s.inc, s.lp - s.node, s.a * (Math.cos(E) - s.e), s.a * Math.sqrt(1 - s.e * s.e) * Math.sin(E));
  return i === 2 ? mad(p, luna(jd), -0.01215) : p;
}
function luna(jd) {
  const d = jd - J2000, e = 0.0549, a = 3.844e8, E = kepler(((135.27 + 13.064993 * d) * DEG) % TAU, e);
  return toEcl((125.08 - 0.0529538 * d) * DEG, 5.145 * DEG, (318.15 + 0.1643573 * d) * DEG, a * (Math.cos(E) - e), a * Math.sqrt(1 - e * e) * Math.sin(E));
}
function meanMoon(k, jd) {
  const m = MOONS[k];
  if (!k) return luna(jd);
  const E = kepler((m.phase * DEG + TAU * (jd - J2000) / m.period) % TAU, m.e);
  const x = m.a * (Math.cos(E) - m.e), y = m.a * Math.sqrt(1 - m.e * m.e) * Math.sin(E);
  const inc = (m.parent === 6 ? 180 - MOON_INCL[k] : MOON_INCL[k]) * DEG;
  return apply(equator(m.parent, jd), [x, Math.cos(inc) * y, Math.sin(inc) * y]);
}

export function equator(i, jd) {
  const r = IAU_ROT[i], t = (jd - J2000) / 36525, a = (r[0] + r[1] * t) * DEG, d = (r[2] + r[3] * t) * DEG;
  const pole = icrs(Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d));
  let q = cross(icrs(0, 0, 1), pole);
  if (len(q) < 1e-6) q = [1, 0, 0];
  q = norm(q);
  return [q, cross(pole, q), pole];
}
// Body frame for drawing: x = prime meridian, y = pole, z = 90° west
export function bodyFrame(i, jd) {
  const q = equator(i, jd), w = (IAU_ROT[i][4] + IAU_ROT[i][5] * (jd - J2000)) * DEG;
  const x = add(mul(q[0], Math.cos(w)), mul(q[1], Math.sin(w)));
  return [x, q[2], cross(x, q[2])];
}
// moons keep one face to their planet
// Triton goes round backwards, and its maps keep north up all the same
export function moonFrame(rel, vel, back) {
  const y = mul(norm(cross(rel, vel)), back ? -1 : 1), x = norm(mul(rel, -1)), xx = norm(mad(x, y, -dot(x, y)));
  return [xx, y, cross(xx, y)];
}
export const onEarth = (lat, lon, jd) => {
  const c = Math.cos(lat * DEG);
  return apply(bodyFrame(2, jd), [c * Math.cos(lon * DEG), Math.sin(lat * DEG), -c * Math.sin(lon * DEG)]);
};

// ---- kernel files ----
let index = null;
const years = new Map();
const startOf = (y) => { const a = y - 1; return 1721425.5 + 365 * a + Math.floor(a / 4) - Math.floor(a / 100) + Math.floor(a / 400) - 2; };
export async function loadYear(jd) {
  index ||= await json('eph/index.json');
  const y = dateOf(jd).getUTCFullYear();
  if (y < index.first || y > index.last) return;
  if (!years.has(y)) years.set(y, new Float32Array(await bin(`eph/${y}.bin`)));
}
// carry a sampled state along the ellipse it defines
function propagate(r, v, mu, dt) {
  const R = len(r), rv = dot(r, v), a = 1 / (2 / R - dot(v, v) / mu);
  if (!(a > 0)) return mad(r, v, dt);
  const n = Math.sqrt(mu / (a * a * a)), ec = 1 - R / a, es = rv / Math.sqrt(mu * a), M = n * dt;
  let x = M;
  for (let k = 0; k < 12; k++) x -= (x - ec * Math.sin(x) + es * (1 - Math.cos(x)) - M) / (1 - ec * Math.cos(x) + es * Math.sin(x));
  const f = 1 - a / R * (1 - Math.cos(x)), g = dt - (x - Math.sin(x)) / n;
  return add(mul(r, f), mul(v, g));
}
const GM = { Sun: 1.32712440018e20 * 86400 * 86400 };
[2.2032e13, 3.24859e14, 4.0350e14, 4.2828e13, 1.26712764e17, 3.7940585e16, 5.794556e15, 6.8365e15, 9.755e11].forEach((g, i) => { GM[i] = g * 86400 * 86400; });

export function states(jd) {
  const planets = [], moons = [];
  const y = index && dateOf(jd).getUTCFullYear(), a = y && years.get(y);
  let row = -1, dt = 0;
  if (a) {
    const n = (index.bodies.length + index.moons.length) * 6, k = Math.round((jd - startOf(y)) / index.step);
    row = Math.min(Math.max(k, 0), a.length / n - 1) * n; dt = jd - startOf(y) - row / n * index.step;
  }
  const read = (j) => { const o = row + j * 6; return [[a[o], a[o + 1], a[o + 2]], [a[o + 3], a[o + 4], a[o + 5]]]; };
  const luna0 = a && read(index.bodies.length);
  for (let i = 0; i < 9; i++) {
    if (!a) { planets.push(mean(i, jd)); continue; }
    let [r, v] = read(i);
    if (i === 2) {                                     // carry the Earth–Moon balance point, then step back to Earth
      const f = 0.0121506, m1 = propagate(...luna0, GM[2], dt);
      r = propagate(mad(r, luna0[0], f), mad(v, luna0[1], f), GM.Sun, dt);
      planets.push(mad(r, m1, -f));
    } else planets.push(propagate(r, v, GM.Sun, dt));
  }
  MOONS.forEach((m, k) => {
    const j = a ? index.moons.indexOf(m.name) : -1;
    const at = j < 0 ? (t) => meanMoon(k, t) : ((s) => (t) => propagate(s[0], s[1], GM[m.parent], dt + t - jd))(read(index.bodies.length + j));
    const rel = at(jd);
    moons.push({ rel, pos: add(planets[m.parent], rel), vel: sub(at(jd + 0.002), rel) });
  });
  return { jd, planets, moons, exact: !!a };
}

// points along a planet's orbit, starting at the planet and running back the way it came
export function orbit(i, jd, pos, n = 200) {
  const s = shape(PLANETS[i], jd), out = [pos], argp = s.lp - s.node;
  const at = (E) => toEcl(s.node, s.inc, argp, s.a * (Math.cos(E) - s.e), s.a * Math.sqrt(1 - s.e * s.e) * Math.sin(E));
  const E0 = kepler((s.l - s.lp) % TAU, s.e), off = sub(pos, at(E0));
  for (let k = 1; k <= n; k++) {
    const u = k / n, back = TAU * u * u, near = Math.exp(-back * 3) + Math.exp(-(TAU - back) * 3);
    out.push(mad(at(E0 - back), off, Math.min(near, 1)));
  }
  return out;
}

export function trackAt(track, jd) {
  const s = track.samples;
  if (jd < s[0][0] || jd > s[s.length - 1][0]) return null;
  let i = 1; while (s[i][0] < jd) i++;
  const f = (jd - s[i - 1][0]) / (s[i][0] - s[i - 1][0]);
  return [1, 2, 3].map((k) => s[i - 1][k] + (s[i][k] - s[i - 1][k]) * f);
}
