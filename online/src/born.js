// How far the light of a day has got, and what it is reaching.
import { LY } from './math.js';
import { json, stars } from './data.js';

const PCLY = 3.261563777, RENAME = { 'Rigil Kentaurus': 'Alpha Centauri', Toliman: 'Alpha Centauri' };
let list = null, systems = null, loading = null;
export function load() {
  return loading ||= Promise.all([json('names.json'), json('systems.json'), stars()]).then(([n, s, d]) => {
    systems = s;
    const proper = new Set(n.proper);
    list = [];
    for (let i = 0; i < d.n; i++) {
      if (!n.names[i] || n.names[i] === 'Toliman') continue;
      const x = d.pos[i * 4], y = d.pos[i * 4 + 1], z = d.pos[i * 4 + 2], ly = Math.hypot(x, y, z) * PCLY;
      list.push({ i, name: RENAME[n.names[i]] || n.names[i], con: n.cons[n.con[i]], ly, mag: n.mag[i] ?? 9, proper: proper.has(i), planets: n.planets[i] ? n.planets[i][1] : 0, pos: [x, y, z] });
    }
    // the second star of a pair goes by the name of the first
    const named = list.filter((s) => s.proper);
    list = list.filter((s) => s.proper || !named.some((m) => Math.abs(m.ly - s.ly) < 0.7 && Math.hypot(m.pos[0] - s.pos[0], m.pos[1] - s.pos[1], m.pos[2] - s.pos[2]) < 0.12));
    list.sort((a, b) => a.ly - b.ly);
    return list;
  });
}
export const catalog = () => list;
const year = 365.25 * 864e5;
export const parse = (s) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''); if (!m) return null; const d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3], 12)); return isNaN(d) || +m[1] < 1000 ? null : d; };
const seen = (s) => s.mag < 6.05;

export function reach(birth, at = Date.now()) {
  const age = Math.max((at - birth) / year, 0);
  const sky = list.filter(seen);
  const score = (s) => Math.abs(s.ly - age) / Math.max(0.35, age * 0.01) + s.mag * 0.22 - (s.proper ? 0.9 : 0) + (s.con ? 0 : 9);
  const near = sky.filter((s) => Math.abs(s.ly - age) < Math.max(0.6, age * 0.013)).sort((a, b) => score(a) - score(b));
  const star = near[0] || null, passed = sky.filter((s) => s.ly < age && s !== star);
  const next = [];
  for (const s of sky) if (s.ly > age + 0.5 && s !== star && (s.proper || s.mag < 5) && (!next.length || s.ly - next[next.length - 1].ly > 0.4)) { next.push(s); if (next.length > 3) break; }
  return { age, r: age * LY, star, passed: passed.length, worlds: systems.filter((d) => d < age).length, next, last: passed[passed.length - 1] };
}
export const arrives = (birth, star) => new Date(+birth + star.ly * year).getUTCFullYear();

// the month a star stands highest at nine in the evening
export function when(star) {
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const e = 23.4392911 * Math.PI / 180, [x, y, z] = star.pos, yq = Math.cos(e) * y - Math.sin(e) * z, zq = Math.sin(e) * y + Math.cos(e) * z;
  const ra = ((Math.atan2(yq, x) * 12 / Math.PI) + 24) % 24, dec = Math.asin(zq / Math.hypot(x, y, z)) * 180 / Math.PI;
  return { month: MONTHS[((Math.floor(2.7 + (ra - 9) / 2) % 12) + 12) % 12], dec };
}
