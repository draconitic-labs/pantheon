// The camera. One number, the zoom, says how much of the universe is in view; the direction it looks
// from follows from that, turning from the ground under you to the plane of the planets, the galaxy and
// the map of galaxies, and a finger adds its own turn on top.
import { DEG, EDGE, GAL, GC, LY, add, apply, clamp, cross, dot, frame, len, lerp3, mad, mix, mul, norm, quat, slerp, smooth, sub, turn, unquat } from './math.js';
import { onEarth, equator } from './eph.js';

export const ZMIN = 6.2, ZMAX = 27.35;

const lcosh = (x) => (Math.abs(x) + Math.log1p(Math.exp(-2 * Math.abs(x))) - Math.LN2) / Math.LN10;

export function makeRig(place) {
  const s = { zoom: 6.86, yaw: 0, pitch: 0, dyaw: 0, focus: null, fly: null, idle: 0, tall: false, tan: [0.42, 0.42], w: 1, h: 1 };

  function lens(w, h) {
    const a = w / h;
    s.tall = a < 0.9;
    const t = s.tall ? 0.6 : mix(0.46, 0.42, clamp((a - 1) / 0.6));
    s.w = w; s.h = h; s.proj = [1 / (t * a), 1 / t]; s.tan = [t * a, t]; s.min = Math.min(t * a, t);
  }

  // frames, outermost last
  function frames(st, jd) {
    const ground = onEarth(clamp(place.lat, -58, 58), place.lon, jd), pole = equator(2, jd)[2];
    // across the plane of the planets, with the bright middle of the Milky Way behind them
    const el = (s.tall ? 27 : 20) * DEG, solar = frame(add(mul(norm([-GAL[0][0], -GAL[0][1], 0]), Math.cos(el)), [0, 0, Math.sin(el)]), [0, 0, 1]);
    const e2 = (s.tall ? 58 : 42) * DEG;
    const galaxy = frame(add(mul(GAL[0], -Math.cos(e2)), mul(GAL[2], Math.sin(e2))), s.tall || true ? GAL[0] : GAL[2]);
    const l = 40 * DEG, e3 = 9 * DEG;
    const web = frame(add(mul(add(mul(GAL[0], Math.cos(l)), mul(GAL[1], Math.sin(l))), Math.cos(e3)), mul(GAL[2], Math.sin(e3))), GAL[2]);
    return { ground: frame(ground, pole), solar, galaxy, web };
  }
  function lookFrom(zoom, st, jd, focus) {
    const F = frames(st, jd);
    let q;
    const beyond = focus && focus.wide > 20;
    if (focus && focus.look) q = slerp(quat(focus.look(st, s)), quat(beyond ? F.galaxy : F.solar), smooth(focus.wide, focus.wide + 1.6, zoom));
    else if (focus) q = quat(F.solar);
    else q = slerp(quat(F.ground), quat(F.solar), smooth(7.0, 9.3, zoom));
    if (!beyond) q = slerp(q, quat(F.galaxy), smooth(16.9, 20.3, zoom));
    return unquat(slerp(q, quat(F.web), smooth(22.6, 25.0, zoom)));
  }
  const homeAt = (st, zoom) => lerp3(st.planets[2], GC, smooth(19.5, 20.7, zoom));
  function pivot(st, zoom, focus) {
    const home = homeAt(st, zoom);
    if (!focus) return home;
    const p = focus.at(st), gap = Math.log10(Math.max(len(sub(p, home)), 1));
    return lerp3(p, home, smooth(gap + 0.25, gap + 1.3, zoom));
  }

  // van Wijk & Nuij's path: pull back, cross, come in, at a steady apparent speed
  function flyTo(focus, zoom, st, { time, born } = {}) {
    const p0 = pivot(st, s.zoom, s.focus), p1 = pivot(st, zoom, focus), w0 = 10 ** s.zoom, w1 = 10 ** zoom, u = Math.max(len(sub(p1, p0)), 1e-3 * Math.min(w0, w1));
    const rho = 1.25, r2 = rho * rho, d2 = u * u;
    const b0 = (w1 * w1 - w0 * w0 + r2 * r2 * d2) / (2 * w0 * r2 * u), b1 = (w1 * w1 - w0 * w0 - r2 * r2 * d2) / (2 * w1 * r2 * u);
    const r = (b) => b > 1e6 ? -Math.log(2 * b) : Math.log(Math.sqrt(b * b + 1) - b);
    const r0 = r(b0), r1 = r(b1), S = (r1 - r0) / rho, far = u > 0.02 * Math.min(w0, w1);
    const T = time || clamp(1.6 + 0.62 * Math.abs(far ? S : Math.log(w1 / w0) / rho) ** 0.72, 1.8, 9);
    s.fly = { t: 0, T, from: s.focus, to: focus, z0: s.zoom, z1: zoom, y0: s.yaw, p0: s.pitch, path(k) {
      if (!far) return [k, mix(s.fly.z0, zoom, k)];
      // measured from whichever end is nearer, so both arrive to the metre
      const a = rho * k * S, z = rho * (1 - k) * S, w = Math.log10(w0) + lcosh(r0) - lcosh(a + r0);
      const fromStart = w0 / r2 * Math.sinh(a) / Math.cosh(a + r0), toEnd = w1 / r2 * Math.sinh(z) / Math.cosh(z - r1);
      return [fromStart < u / 2 ? fromStart / u : 1 - toEnd / u, w, fromStart < u / 2 ? 0 : toEnd / u];
    } };
  }

  function update(dt, st, jd) {
    s.yaw += s.dyaw * dt;
    let p, F;
    if (s.fly) {
      const f = s.fly; f.t = Math.min(f.t + dt / f.T, 1);
      const k = f.t * f.t * f.t * (f.t * (f.t * 6 - 15) + 10), [u, z, left] = f.path(k);
      s.zoom = z;
      const a = pivot(st, z, f.from), b = pivot(st, z, f.to), a0 = pivot(st, f.z0, f.from), b1 = pivot(st, f.z1, f.to);
      p = f.to === f.from ? b : left ? mad(b1, sub(a0, b1), left) : mad(a0, sub(b1, a0), u);
      F = unquat(slerp(quat(lookFrom(z, st, jd, f.from)), quat(lookFrom(z, st, jd, f.to)), smooth(0.25, 0.8, k)));
      s.yaw = mix(f.y0, f.y1 || 0, k); s.pitch = mix(f.p0, f.p1 || 0, k);
      if (f.t >= 1) { s.focus = f.to; s.fly = null; s.zoom = f.z1; }
    } else { p = pivot(st, s.zoom, s.focus); F = lookFrom(s.zoom, st, jd, s.focus); }
    F = turn(F, s.yaw, s.pitch);
    const dist = 10 ** s.zoom / s.min;
    const eye = mad(p, F[2], dist);
    // the words sit at the bottom, so what matters sits a little above the middle
    const up = Math.atan(s.tan[1] * (s.lift ?? (s.tall ? 0.13 : 0.06)));
    const cam = turn(F, s.side ? Math.atan(s.tan[0] * s.side) : 0, up);
    return { eye, cam, dist, pivot: p, unit: dist, proj: s.proj, home: len(sub(eye, st.planets[2])), ecl: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] };
  }
  return Object.assign(s, { lens, update, flyTo, pivot, state: s, zoomFor: (dist) => Math.log10(dist * s.min) });
}
