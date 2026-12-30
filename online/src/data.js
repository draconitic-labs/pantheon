// Loads the packed catalogues and pictures. Everything is asked for in order of when it is first seen.
import { DEG, KPC, LY, MPC, PC, icrs, mul, radec } from './math.js';

// In the folder copy nothing may be fetched, so each file arrives as a small script instead.
export const BASE = FOLDER ? 'data/' : new URL('data/', import.meta.url).href;
const V = VERSION ? '?v=' + VERSION : '';
const inline = (p) => new Promise((done, fail) => {
  const box = globalThis.PANTHEON ||= {}, s = document.createElement('script');
  s.src = `data/${p}.js`; s.onerror = fail;
  s.onload = () => { const t = atob(box[p]), b = new Uint8Array(t.length); for (let i = 0; i < b.length; i++) b[i] = t.charCodeAt(i); delete box[p]; s.remove(); done(b.buffer); };
  document.head.append(s);
});
export const bin = (p) => FOLDER ? inline(p) : fetch(BASE + p + V).then((r) => { if (!r.ok) throw new Error(p); return r.arrayBuffer(); });
export const json = async (p) => JSON.parse(new TextDecoder().decode(await bin(p)));

const pics = new Map();
export function picture(name) {
  if (!pics.has(name)) {
    pics.set(name, bin(`maps/${name}.webp`).then((b) => createImageBitmap(new Blob([b], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
      .catch((e) => { pics.delete(name); throw e; }));
  }
  return pics.get(name);
}

// B−V colour index → linear rgb, by way of temperature (Ballesteros 2012, Helland's fit)
function starColor(ci) {
  const T = 4600 * (1 / (0.92 * ci + 1.7) + 1 / (0.92 * ci + 0.62)) / 100;
  const r = T <= 66 ? 255 : 329.7 * (T - 60) ** -0.1332, g = T <= 66 ? 99.47 * Math.log(T) - 161.1 : 288.1 * (T - 60) ** -0.0755;
  const b = T >= 66 ? 255 : T <= 19 ? 0 : 138.5 * Math.log(T - 10) - 305;
  return [r, g, b].map((x) => (Math.min(Math.max(x, 0), 255) / 255) ** 2.2);
}

export async function stars() {
  const b = await bin('stars.bin'), n = new DataView(b).getUint32(0, true);
  const col = (T, k) => new T(b.slice(4 + n * k, 4 + n * (k + T.BYTES_PER_ELEMENT)));
  const ox = col(Int16Array, 0), oy = col(Int16Array, 2), ld = col(Uint16Array, 4), am = col(Int16Array, 6), ci = new Uint8Array(b, 4 + n * 8, n);
  const pos = new Float32Array(n * 4), rgb = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    let x = ox[i] / 32767, y = oy[i] / 32767; const z = 1 - Math.abs(x) - Math.abs(y);
    if (z < 0) { const t = x; x = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1); y = (1 - Math.abs(t)) * (y >= 0 ? 1 : -1); }
    const d = Math.exp(ld[i] / 65535 * Math.log(5000)) / Math.hypot(x, y, z);
    pos.set([x * d, y * d, z * d, am[i] / 100], i * 4);
    const c = starColor(ci[i] / 255 * 3 - 0.5);
    rgb.set([c[0] * 255, c[1] * 255, c[2] * 255, 255], i * 4);
  }
  return { n, pos, rgb };
}
export const minor = async () => new Uint16Array(await bin('minor.bin'));
export async function galaxies(name) {
  const b = await bin(name), d = new DataView(b);
  return { n: d.getUint32(0, true), half: d.getFloat32(4, true), raw: new Uint8Array(b, 8) };
}

// ---- our neighbours: name, ra, dec, distance kpc, radius kpc, position angle, tilt, kind ----
const PLANE = (ra, dec, pa, inc) => {
  const w = radec(ra, dec), c = Math.cos(ra * DEG), s = Math.sin(ra * DEG), d = dec * DEG;
  const E = icrs(-s, c, 0), N = icrs(-Math.sin(d) * c, -Math.sin(d) * s, Math.cos(d));
  const cp = Math.cos(pa * DEG), sp = Math.sin(pa * DEG), ci = Math.cos(inc * DEG), si = Math.sin(inc * DEG);
  const A = [0, 1, 2].map((k) => N[k] * cp + E[k] * sp), M = [0, 1, 2].map((k) => E[k] * cp - N[k] * sp);
  return [A, [0, 1, 2].map((k) => M[k] * ci + w[k] * si)];
};
export const NEIGHBOURS = [
  ['Andromeda', 10.685, 41.269, 778, 33, 38, 77, 1], ['Triangulum', 23.462, 30.660, 840, 12, 23, 54, 1],
  ['Large Magellanic Cloud', 80.894, -69.756, 49.6, 5.5, 170, 35, 0], ['Small Magellanic Cloud', 13.187, -72.829, 62, 3.2, 45, 60, 0],
  ['M32', 10.674, 40.865, 770, 1.4, 170, 30, 0], ['M110', 10.092, 41.685, 810, 2.6, 170, 55, 0],
  ['Fornax dwarf', 39.997, -34.449, 147, 1.0, 41, 40, 0], ['Sculptor dwarf', 15.039, -33.709, 86, 0.7, 99, 40, 0],
  ['Leo I', 152.117, 12.306, 254, 0.7, 80, 30, 0], ['NGC 6822', 296.235, -14.789, 500, 1.6, 10, 40, 0],
  ['IC 10', 5.072, 59.303, 740, 1.2, 0, 40, 0], ['NGC 185', 9.742, 48.337, 617, 1.6, 40, 40, 0], ['NGC 147', 8.301, 48.509, 676, 1.8, 28, 50, 0],
  ['WLM', 0.492, -15.461, 933, 1.6, 4, 70, 0], ['IC 1613', 16.199, 2.118, 755, 1.7, 50, 35, 0],
].map(([name, ra, dec, d, r, pa, inc, spiral], i) => {
  const [a, b] = PLANE(ra, dec, pa, inc);
  return { name, pos: mul(radec(ra, dec), d * KPC), a: mul(a, r * KPC), b: mul(b, r * KPC), size: r * KPC, spiral, seed: i * 3.7 + 1, dist: d * KPC };
});
// clusters of galaxies on the way out; distances in Mpc
export const CLUSTERS = [
  ['Virgo Cluster', 187.70, 12.34, 16.5], ['Fornax Cluster', 54.62, -35.45, 19], ['Centaurus Cluster', 192.20, -41.31, 47],
  ['Perseus Cluster', 49.95, 41.51, 74], ['Coma Cluster', 194.95, 27.98, 100], ['Hercules Cluster', 241.15, 17.75, 158], ['Shapley Supercluster', 202.5, -31.5, 205],
].map(([name, ra, dec, d]) => ({ name, pos: mul(radec(ra, dec), d * MPC), size: 3 * MPC, dist: d * MPC }));
export const LIGHT = [
  [1, 'light-second'], [60, 'light-minute'], [3600, 'light-hour'], [86400, 'light-day'], [604800, 'light-week'], [2629800, 'light-month'],
  [31557600, 'light-year'], [315576000, '10 light-years'], [3155760000, '100 light-years'],
].map(([s, name]) => ({ r: s * 299792458, name: /^\d/.test(name) ? name : '1 ' + name }));
export { LY, PC };
