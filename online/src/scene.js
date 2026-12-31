// Draws one frame from { eye, cam, unit, proj, jd, sky, ... }. No state survives here but the GPU's.
import { kit } from './gl.js';
import * as S from './shaders.js';
import { AU, DAY, DEG, EDGE, GAL, GC, KPC, LY, MPC, PC, TAU, add, clamp, cross, dot, frame, len, lerp3, mad, mul, norm, smooth, sub, unapply } from './math.js';
import { MOONS, PLANETS, bodyFrame, moonFrame, orbit, trackAt } from './eph.js';
import { LIGHT, NEIGHBOURS, picture } from './data.js';

const SUN_R = 6.957e8, LOG2 = Math.log2;
const MAPS = { Mercury: 'mercury-2k', Venus: 'venus-1k', Mars: 'mars-2k', Jupiter: 'jupiter-2k', Saturn: 'saturn-2k', Uranus: 'uranus-1k', Neptune: 'neptune-1k', Moon: 'moon-0k' };
const FINE = { Earth: ['earth-day-4k', 'earth-night-4k', 'earth-clouds-2k'], Moon: 'moon-2k', Mars: 'mars-4k', Jupiter: 'jupiter-4k' };
for (const m of ['Io', 'Europa', 'Ganymede', 'Callisto', 'Mimas', 'Enceladus', 'Tethys', 'Dione', 'Rhea', 'Iapetus', 'Triton', 'Pluto', 'Charon']) { MAPS[m] = m.toLowerCase() + '-1k'; FINE[m] = m.toLowerCase() + '-2k'; }
const RING = { in: 74658 / 58232, out: 140680 / 58232 };

export function createScene(gl, { low = false } = {}) {
  const K = kit(gl), { program, use, mesh, draw, quad, verts, target, into } = K;
  const P = {};
  const src = {
    earth: [S.BODY_VS, S.EARTH_FS], final: [S.FULL_VS, S.FINAL_FS], down: [S.FULL_VS, S.DOWN_FS], up: [S.FULL_VS, S.UP_FS], star: [S.STAR_VS, S.STAR_FS],
    glow: [S.GLOW_VS, S.GLOW_FS], line: [S.LINE_VS, S.LINE_FS], planet: [S.BODY_VS, S.PLANET_FS], sun: [S.BODY_VS, S.SUN_FS], sky: [S.SKY_VS, S.SKY_FS],
    ring: [S.RING_VS, S.RING_FS], minor: [S.MINOR_VS, S.DOT_FS], oort: [S.OORT_VS, S.DOT_FS], galaxy: [S.SKY_VS, S.GALAXY_FS], copy: [S.FULL_VS, S.COPY_FS],
    knots: [S.KNOTS_VS, S.DOT_FS], spiral: [S.SPIRAL_VS, S.SPIRAL_FS], gal: [S.GAL_VS, S.GAL_FS], edge: [S.RAY_VS, S.EDGE_FS], shell: [S.RAY_VS, S.SHELL_FS],
  };
  const order = Object.keys(src);
  let built = 0;
  const build = (n) => { while (n-- > 0 && built < order.length) { const k = order[built++]; P[k] = program(...src[k]); } };
  build(4);
  const ok = (k) => P[k] && P[k].ready();

  // ---- pictures come in as they load; a finer one replaces a coarser one ----
  const tex = {}, asked = new Set();
  function want(key, name, opt) {
    if (asked.has(name)) return;
    asked.add(name);
    picture(name).then((img) => {
      if (gl.isContextLost()) return;
      if (key === 'clouds' && !tex[key]) performance.mark('pictures');
      const old = tex[key]; tex[key] = K.picture(img, opt); tex[key].name = name; if (old) gl.deleteTexture(old);
    }).catch(() => setTimeout(() => asked.delete(name), 4000));
  }

  const M = {};
  const give = {
    stars(d) {
      const b = new ArrayBuffer(d.n * 20); new Float32Array(b, 0, d.n * 4).set(d.pos); new Uint8Array(b, d.n * 16).set(d.rgb);
      M.stars = mesh(b, [[0, 4, 'FLOAT', false, 0], [1, 4, 'UNSIGNED_BYTE', true, d.n * 16]], 'POINTS', d.n);
    },
    minor(d) { M.minor = mesh(d, [[0, 3, 'UNSIGNED_SHORT', true, 0, 12], [1, 3, 'UNSIGNED_SHORT', true, 6, 12]], 'POINTS', d.length / 6); },
    near(d) { M.near = soa(d); }, far(d) { M.far = soa(d); },
  };
  const soa = (d) => Object.assign(mesh(d.raw, [[0, 1, 'SHORT', true, 0], [1, 1, 'SHORT', true, d.n * 2], [2, 1, 'SHORT', true, d.n * 4], [3, 1, 'UNSIGNED_BYTE', true, d.n * 6], [4, 1, 'UNSIGNED_BYTE', true, d.n * 7]], 'POINTS', d.n), { half: d.half });

  // ---- lines are projected here, so an orbit is exact from the ground to interstellar space ----
  const LMAX = 9000, lbuf = new Float32Array(LMAX * 8);
  M.lines = mesh(lbuf, [[0, 4, 'FLOAT', false, 0, 32], [1, 4, 'FLOAT', false, 16, 32]], 'TRIANGLE_STRIP', 0, true);
  let ln = 0;
  function polyline(f, n, at, color, alpha, width, closed) {
    const { eye, cam, unit, proj, w, h } = f, px = [], [cx, cy, cz] = cam;
    for (let i = 0; i <= n; i++) {
      const p = at(i % (closed ? n : n + 1)), rx = p[0] - eye[0], ry = p[1] - eye[1], rz = p[2] - eye[2];
      const z = -(rx * cz[0] + ry * cz[1] + rz * cz[2]);
      px.push(z <= 0 ? null : [(rx * cx[0] + ry * cx[1] + rz * cx[2]) / z * proj[0], (rx * cy[0] + ry * cy[1] + rz * cy[2]) / z * proj[1], z / unit]);
    }
    let open = false;
    const put = (x, y, z, s, a) => { const o = ln * 8; lbuf[o] = x; lbuf[o + 1] = y; lbuf[o + 2] = z; lbuf[o + 3] = s; lbuf[o + 4] = color[0]; lbuf[o + 5] = color[1]; lbuf[o + 6] = color[2]; lbuf[o + 7] = a; ln++; };
    for (let i = 0; i <= n; i++) {
      const c = px[i];
      if (!c || Math.abs(c[0]) > 40 || Math.abs(c[1]) > 40 || ln > LMAX - 8) { if (open) { const o = (ln - 1) * 8; put(lbuf[o], lbuf[o + 1], lbuf[o + 2], 1, 0); open = false; } continue; }
      const a = px[i - 1] || c, b = px[i + 1] || c;
      let dx = (b[0] - a[0]) * w, dy = (b[1] - a[1]) * h; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const ox = -dy * width / w, oy = dx * width / h, al = typeof alpha === 'function' ? alpha(i, n) : alpha;
      if (!open) { put(c[0] + ox, c[1] + oy, c[2], 1, 0); open = true; }
      put(c[0] + ox, c[1] + oy, c[2], 1, al); put(c[0] - ox, c[1] - oy, c[2], -1, al);
    }
    if (open) { const o = (ln - 1) * 8; put(lbuf[o], lbuf[o + 1], lbuf[o + 2], 1, 0); }
  }
  const circle = (f, center, r, plane, color, alpha, width, n = 128) =>
    polyline(f, n, (i) => { const a = i / n * TAU; return mad(mad(center, plane[0], r * Math.cos(a)), plane[1], r * Math.sin(a)); }, color, alpha, width, true);

  // ---- targets ----
  let main, mw, chain = [], tw = 0, th = 0;
  function resize(w, h) {
    if (w === tw && h === th) return;
    tw = w; th = h;
    [main, mw, ...chain].forEach((t) => t && t.free());
    main = target(w, h, true); mw = target(Math.max(w >> 1, 1), Math.max(h >> 1, 1));
    chain = [];
    for (let i = 0, a = w, b = h; i < (low ? 5 : 6); i++) { a = Math.max(a >> 1, 2); b = Math.max(b >> 1, 2); chain.push(target(a, b)); }
  }

  const orbits = new Map();
  let nextBuild = 0;

  function render(f) {
    const { eye, cam, unit, proj, jd, st, w, h, dpr } = f, D = f.dist, L = Math.log10(D);
    if (gl.isContextLost()) return;
    if (f.time > nextBuild) { build(1); nextBuild = f.time + 0.03; }
    resize(w, h);
    const V = { uCam: [...cam[0], ...cam[1], ...cam[2]], uProj: proj, uLogU: LOG2(unit), uPx: dpr };
    const rel = (p) => { const r = sub(p, eye); return [r[0] / unit, r[1] / unit, r[2] / unit]; };
    const focal = proj[1] * h / 2;                       // px per radian at the centre
    const E = st.planets[2];

    into(main);
    gl.clearColor(0, 0, 0, 1); gl.clearDepth(1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST);

    const fromSun = len(eye), LS = Math.log10(Math.max(fromSun, 1));
    const inEdge = fromSun < EDGE;

    // the oldest light, seen from inside once the galaxies thin out
    if (L > 24.6) want('edge', 'oldest-1k');
    if (inEdge && L > 25.4 && tex.edge && ok('edge')) {
      use(P.edge, { ...V, uPos: rel([0, 0, 0]), uRad: EDGE / unit, uGal: GAL, uMap: tex.edge, uInside: 1, uI: 0.03 * smooth(26.0, 26.5, L) }); quad();
    }
    // the photograph of the whole sky, true only from near the Sun
    const pano = smooth(19.2, 18.2, LS);
    if (pano > 0) {
      if (f.time > 1.2) want('sky', 'sky-2k');
      if (tex.sky && ok('sky')) {
        tex.sky.t0 ??= f.time;
        const bright = 0.16 + 0.4 * smooth(8.0, 10.2, L) + 0.35 * smooth(12.8, 14.6, L);
        use(P.sky, { ...V, uGal: GAL, uMap: tex.sky, uI: bright * pano * smooth(0, 2, f.time - tex.sky.t0) }); quad();
      }
    }
    // galaxies: DESI beyond, 2MASS Redshift Survey nearer
    if (ok('gal')) {
      const g = { ...V, uFocal: focal };
      const fa = smooth(24.6, 25.7, L);
      if (M.far && fa > 0) {
        use(P.gal, { ...g, uEye: mul(eye, 1 / MPC), uHalf: M.far.half, uFar: 1, uMin: 1.7, uRef: Math.max(D / MPC * 1.05, 900), uGain: 0.62 * fa });
        draw(M.far, low ? Math.min(M.far.count, 80000) : M.far.count);
      }
      const na = smooth(22.0, 23.3, L) * smooth(26.6, 25.9, L);
      if (M.near && na > 0) {
        use(P.gal, { ...g, uEye: mul(eye, 1 / MPC), uHalf: M.near.half, uFar: 0, uMin: 1.9, uRef: Math.max(D / MPC * 1.0, 6), uGain: na * (1.5 - 1.22 * smooth(24.4, 25.5, L) - 0.18 * smooth(25.5, 26, L)) });
        draw(M.near);
      }
    }
    // the neighbours, each in its own plane
    const na = smooth(19.6, 21.0, L) * smooth(24.6, 23.7, L);
    if (na > 0 && ok('spiral')) {
      for (const g of NEIGHBOURS) {
        const r = rel(g.pos), d = len(r) * unit, px = g.size / d * focal;
        if (px < 1.5 * dpr || dot(r, cam[2]) > 0) continue;
        use(P.spiral, { ...V, uPos: r, uA: g.spiral ? mul(g.a, 1 / unit) : mul(cam[0], g.size / unit), uB: g.spiral ? mul(g.b, 1 / unit) : mul(cam[1], 0.8 * g.size / unit), uI: na * (g.spiral ? 1.5 : 0.4) * smooth(1.0, 6, px / dpr), uSeed: g.seed, uSpiral: g.spiral, uWind: g.name === 'Andromeda' ? 5.5 : 4, uTint: g.spiral ? [0.5, 0.66, 1] : [0.75, 0.82, 1] });
        quad();
      }
    }
    // the Milky Way
    const ga = smooth(18.3, 19.9, L) * smooth(24.0, 22.9, L);
    if (L > 17.4) want('mw', low ? 'milkyway-1k' : 'milkyway-2k', { wrap: false });
    if (ga > 0 && tex.mw && ok('galaxy') && ok('copy')) {
      const e = unapply(GAL, mul(sub(eye, GC), 1 / KPC));
      into(mw); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.BLEND);
      const inside = smooth(20.8, 19.4, L);
      use(P.galaxy, { ...V, uGal: GAL, uEye: e, uMap: tex.mw, uI: ga * (1.25 - 1.02 * inside), uN: low ? 20 : 32, uLod: clamp(LOG2((low ? 1024 : 2048) / 41.9 * D / KPC / focal * 2), 0, 6) }); quad();
      into(main); gl.enable(gl.BLEND);
      use(P.copy, { uMap: mw.tex }); quad();
      if (ok('knots')) { use(P.knots, { ...V, uGal: GAL, uEye: e, uMap: tex.mw, uGain: ga * 3.4 * smooth(20.0, 20.9, L) * smooth(23.0, 22, L) }); verts('POINTS', low ? 26000 : 60000); }
    }
    // stars
    const born = f.born;
    if (M.stars && ok('star')) {
      const s = smooth(20.6, 19.6, L), zero = 5.5 + 5 * Math.log10(Math.max(D / PC, 14) / 14) * 0.4;
      if (s > 0) {
        use(P.star, { ...V, uEye: mul(eye, 1 / PC), uZero: zero + (born ? 0.6 * born.k : 0), uGain: s * (0.42 + 0.9 * smooth(8.4, 9.8, L)), uShell: born && born.k > 0 ? born.r / PC : 0, uGold: born ? born.k : 0, uThin: born ? clamp((38 * LY / born.r) ** 0.6, 0.35, 1) : 1 });
        draw(M.stars);
      }
    }
    // small worlds
    const inner = smooth(10.6, 11.4, L) * smooth(14.6, 13.8, L);
    if (inner > 0 && M.minor && ok('minor')) {
      use(P.minor, { ...V, uEye: mul(eye, 1 / AU), uDays: jd - 2461406.5, uGain: 0.3 * inner });
      draw(M.minor, low ? 12000 : M.minor.count);
    }
    const oo = smooth(13.9, 14.9, L) * smooth(17.2, 16.6, L);
    if (oo > 0 && ok('oort')) { use(P.oort, { ...V, uEye: mul(eye, 1 / LY), uGain: 0.2 * oo }); verts('POINTS', low ? 5000 : 9000); }

    // ---- solid bodies, far to near, on a depth buffer ----
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    const glows = [];
    if (LS < 15.5) {
      const list = [];
      const push = (name, pos, radius, info) => {
        const r = rel(pos), d = len(r) * unit, px = radius / d * focal;
        list.push({ name, pos, r, d, px, radius, ...info });
      };
      push('Sun', [0, 0, 0], SUN_R, { sun: true });
      PLANETS.forEach((p, i) => push(p.name, st.planets[i], p.radius, { p, i }));
      MOONS.forEach((m, k) => { if (len(sub(eye, st.planets[m.parent])) < 3e11) push(m.name, st.moons[k].pos, m.radius, { p: m, k }); });
      list.sort((a, b) => b.d - a.d);
      for (const b of list) {
        const front = dot(b.r, cam[2]) < 0 || b.d < b.radius * 3;
        if (!front) continue;
        const toSun = norm(mul(b.pos, -1)), sunD = len(b.pos);
        if (b.sun) {
          if (b.px > 0.7 * dpr && ok('sun')) {
            if (b.px > 40) want('Sun', 'sun-2k');
            use(P.sun, { ...V, uPos: b.r, uRad: SUN_R / unit, uPad: 1, uFlat: 1, uRot: [[1, 0, 0], [0, 0, 1], [0, 1, 0]], uMap: tex.Sun, uHasMap: tex.Sun ? 1 : 0, uTime: f.time, uTint: [1, 0.96, 0.9], uI: 2.6 }); quad();
          }
          const g = clamp(27 / Math.pow(Math.max(b.d / AU, 0.08), 0.33), 0, 90) * smooth(15.4, 14.6, LS);
          if (g > 1) glows.push({ r: b.r, s: Math.max(g * 5 * dpr * f.scale, b.px * 5), tint: [1, 0.86, 0.62], i: 0.95 * smooth(400 * dpr, 60 * dpr, b.px), spike: 0.8 });
          continue;
        }
        const minPx = 0.75 * dpr;
        if (b.px > minPx * 0.7) {
          const rot = b.i !== undefined ? bodyFrame(b.i, jd) : moonFrame(st.moons[b.k].rel, st.moons[b.k].vel, b.name === 'Triton');
          const flat = 1 - (b.p.flat || 0), uSun = unapply(rot, toSun);
          const occ = [];
          if (b.px > 6) {
            const add = (pos, r) => { const o = unapply(rot, mul(sub(pos, b.pos), 1 / b.radius)); if (dot(o, uSun) > 0 && len(sub(o, mul(uSun, dot(o, uSun)))) < 1.6 + r / b.radius) occ.push([...o, r / b.radius]); };
            if (b.i !== undefined) MOONS.forEach((m, k) => m.parent === b.i && m.radius > 2e5 && add(st.moons[k].pos, m.radius)); else add(st.planets[b.p.parent], PLANETS[b.p.parent].radius);
          }
          const U = { ...V, uPos: b.r, uRad: b.radius / unit, uRot: rot, uFlat: flat, uSun, uNOcc: Math.min(occ.length, 4), uOcc: [...occ.slice(0, 4).flat(), ...new Array(16).fill(0)].slice(0, 16), uSunAng: SUN_R / sunD };
          if (b.name === 'Earth' && ok('earth')) {
            if (b.px > 330 * Math.min(dpr, 2) && f.time > 4 && !low) { want('day', FINE.Earth[0]); want('night', FINE.Earth[1]); want('clouds', FINE.Earth[2]); }
            use(P.earth, { ...U, uFlat: 1, uPad: 1.022, uTop: 1.0157, uMap: tex.day, uNight: tex.night, uClouds: tex.clouds, uSunI: 1.5, uCloudLon: (jd * 0.013) % 1, uN: low ? 7 : 12, uNL: low ? 3 : 4, uFine: smooth(1.2, 0.2, b.d / b.radius - 1) }); quad();
            // from far off with the Sun behind it, the thin lit edge still outshines the dark side
            const v = norm(b.r), back = dot(toSun, v), glare = smooth(0.1, 0.6, back) * smooth(48 * dpr, 20 * dpr, b.px) * smooth(0.8 * dpr, 2.5 * dpr, b.px);
            if (glare > 0.01) {
              const side = norm(sub(toSun, mul(v, back))), up = cross(side, v), R = 0.97 * b.radius / unit;
              for (let t = -1.2; t < 1.3; t += 0.24) glows.push({ r: add(b.r, add(mul(side, R * Math.cos(t)), mul(up, R * Math.sin(t)))), s: Math.max(0.36 * b.px, 2.2 * dpr), tint: [0.32, 0.6, 1], i: 0.42 * glare * Math.cos(t * 1.15), dot: 1 });
            }
          } else if (ok('planet')) {
            const key = b.name, name = MAPS[key];
            if (name && b.px > (b.i === undefined ? 9 : 1.2)) want(key, name);
            if (FINE[key] && b.px > 170 * Math.min(dpr, 2)) want(key, FINE[key]);
            const map = tex[key], sat = key === 'Saturn';
            if (sat && b.px > 1) want('ring', 'saturn-ring', { wrap: false });
            const gain = key === 'Moon' ? 0.95 : b.k !== undefined ? (key === 'Titan' ? 0.95 : map ? 1.25 : 0.62) : key === 'Pluto' ? 1.25 : 1.5 + 0.3 * smooth(AU, 1.5e12, sunD);
            use(P.planet, { ...U, uPad: 1.002, uMap: map, uHasMap: map ? 1 : 0, uRing: sat && tex.ring ? 1 : 0, uRingMap: tex.ring, uRingIn: RING.in, uRingOut: RING.out, uSunI: gain, uSeed: (b.i ?? b.k + 20) * 7.3, uGas: b.i > 3 && b.i < 8 ? 1 : 0, uCloudTop: b.i === 1 || (b.i > 3 && b.i < 8) || key === 'Titan' ? 1 : 0, uBands: 14, uColA: b.p.color, uColB: b.p.color2, uRim: b.p.rim || [0, 0, 0] }); quad();
            if (sat && tex.ring && ok('ring')) {
              gl.depthMask(false);
              use(P.ring, { ...V, uPos: b.r, uRot: rot, uRad: b.radius / unit, uRingMap: tex.ring, uRingIn: RING.in, uRingOut: RING.out, uSunI: gain, uFlat: flat, uSun, uEye: unapply(rot, mul(b.r, -unit / b.radius)) }); quad();
              gl.depthMask(true);
            }
          }
        }
        if (b.i !== undefined || b.name === 'Moon') {     // too small to show a disc: a point of light
          const k = smooth(3.2 * dpr, 1.0 * dpr, b.px) * (b.name === 'Moon' ? smooth(5e9, 1e9, D) : smooth(15.0, 14.2, LS)) * (b.name === 'Pluto' ? 0.5 : 1);
          const c = b.name === 'Moon' ? [0.85, 0.87, 0.9] : b.name === 'Earth' ? [0.45, 0.68, 1] : b.p.color;
          if (k > 0.01) glows.push({ r: b.r, s: (b.name === 'Earth' ? 6.5 : 5) * dpr * f.scale, tint: c, i: 1.5 * k, dot: 1 });
        }
      }
    }

    // ---- lines ----
    ln = 0; gl.depthMask(false);
    const lw = Math.max(1.15 * dpr, 1.05);
    const oa = smooth(9.4, 10.6, L) * smooth(14.9, 13.9, L);
    if (oa > 0) {
      const day = Math.floor(jd * 4);
      PLANETS.forEach((p, i) => {
        if (i === 8) return;
        const near = Math.max(len(sub(eye, st.planets[i])), D * 0.2);
        const vis = oa * smooth(p.el[0] * AU * 0.002, p.el[0] * AU * 0.03, near) * smooth(p.el[0] * AU * 160, p.el[0] * AU * 26, D);
        if (vis <= 0.004) return;
        let o = orbits.get(i); if (!o || o.day !== day) { o = { day, at: st.planets[i], pts: orbit(i, jd, st.planets[i], 200) }; orbits.set(i, o); }
        const c = i === 2 ? [0.45, 0.72, 1.0] : lerp3(p.color, [0.75, 0.82, 0.95], 0.45);
        polyline(f, 200, (k) => k ? o.pts[k] : st.planets[i], c, (k, n) => vis * (0.13 + 0.8 * Math.pow(1 - k / n, 5)), lw * (i === 2 ? 1.25 : 1));
      });
    }
    // the Moon's path
    const ma = smooth(8.25, 8.75, L) * smooth(10.6, 9.9, L);
    if (ma > 0) {
      const m = st.moons[0], R = len(m.rel), hN = norm([m.rel[1] * m.vel[2] - m.rel[2] * m.vel[1], m.rel[2] * m.vel[0] - m.rel[0] * m.vel[2], m.rel[0] * m.vel[1] - m.rel[1] * m.vel[0]]);
      const x = norm(m.rel), y = [hN[1] * x[2] - hN[2] * x[1], hN[2] * x[0] - hN[0] * x[2], hN[0] * x[1] - hN[1] * x[0]];
      polyline(f, 160, (i) => { const a = -i / 160 * TAU; return mad(mad(E, x, R * Math.cos(a)), y, R * Math.sin(a)); }, [0.8, 0.84, 0.9], (k, n) => ma * (0.16 + 0.7 * Math.pow(1 - k / n, 4)), lw, false);
    }
    // light leaving Earth, at the speed light goes
    const pa = smooth(8.1, 8.6, L) * smooth(10.9, 10.2, L);
    if (pa > 0 && !born) {
      const plane = f.ecl;
      for (let k = 0; k < 9; k++) {
        const age = (f.time % 2.6) + k * 2.6, r = age * 299792458;
        if (r > D * 3.2 || r < 6.4e6) continue;
        circle(f, E, r, plane, [1, 0.8, 0.45], pa * 0.75 * Math.exp(-r / D * 1.1), lw * 1.3, 140);
      }
    }
    // distances measured in light
    if (!born) for (const c of LIGHT) {
      const q = Math.log10(c.r / D), a = smooth(-1.15, -0.65, q) * smooth(0.55, 0.05, q) * smooth(10.2, 11.2, L) * smooth(19.2, 18.7, L);
      if (a > 0.01) circle(f, E, c.r, f.ecl, [1, 0.8, 0.5], a * 0.3, lw, 160);
    }
    // the ways our machines have gone
    if (f.tracks && L > 11.6 && L < 15) {
      const ta = smooth(11.9, 12.8, L) * smooth(14.7, 14.1, L);
      for (const t of f.tracks) {
        if (!t.far) continue;
        const s = t.samples, c = t.name === 'Voyager 1' ? [1, 0.84, 0.55] : [0.7, 0.72, 0.75];
        let n = 0; while (n < s.length && s[n][0] < jd) n++;
        if (!n) continue;
        polyline(f, n, (i) => i < n ? [s[i][1], s[i][2], s[i][3]] : t.now || [s[n - 1][1], s[n - 1][2], s[n - 1][3]], c, (k) => ta * (0.1 + 0.45 * k / n) * (t.name === 'Voyager 1' ? 1 : 0.22), lw);
        if (t.now) glows.push({ r: rel(t.now), s: 4 * dpr * f.scale, tint: c, i: 1.4 * ta * (t.name === 'Voyager 1' ? 1 : 0.5), dot: 1 });
      }
    }
    for (const e of f.lines || []) polyline(f, 1, (i) => i ? e.b : e.a, e.c, e.i, lw * (e.w || 1));
    for (const c of f.circles || []) circle(f, c.at, c.r, c.plane, c.c, c.i, lw * (c.w || 1), 160);
    if (ln && ok('line')) {
      use(P.line, V);
      gl.bindVertexArray(M.lines.vao); gl.bindBuffer(gl.ARRAY_BUFFER, M.lines.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, lbuf, 0, ln * 8);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, ln);
    }
    for (const g of f.glows || []) glows.push({ ...g, r: rel(g.at), s: g.s * dpr * f.scale });
    const lg = smooth(21.6, 22.3, L) * smooth(24.2, 23.4, L);
    if (lg > 0) for (const [p, k] of [[GC, 1], [NEIGHBOURS[0].pos, 1.2], [NEIGHBOURS[1].pos, 0.5]]) glows.push({ r: rel(p), s: 11 * dpr * f.scale * Math.sqrt(k), tint: [0.72, 0.82, 1], i: 0.75 * lg, dot: 0.55 });
    if (LS > 14.6 && L < 20.6) glows.push({ r: rel([0, 0, 0]), s: 9 * dpr * f.scale, tint: [1, 0.86, 0.6], i: 1.5 * smooth(14.6, 15.4, LS) * smooth(20.6, 19.8, L), dot: 0.6 });
    if (ok('glow')) for (const g of glows) { use(P.glow, { ...V, uPos: g.r, uSize: [g.s * 2 / w, g.s * 2 / h], uTint: g.tint, uI: g.i, uSpike: g.spike || 0, uDot: g.dot || 0 }); quad(); }
    gl.disable(gl.DEPTH_TEST);

    if (born && born.k > 0 && ok('shell')) {
      const d = len(eye) / born.r;
      use(P.shell, { ...V, uPos: rel([0, 0, 0]), uRad: born.r / unit, uInner: born.r0 / born.r, uTint: [1, 0.6, 0.25], uTime: f.time, uI: born.k * smooth(1.02, 1.35, d) }); quad();
    }
    if (!inEdge && tex.edge && ok('edge')) {
      const k = fromSun / EDGE;
      use(P.edge, { ...V, uPos: rel([0, 0, 0]), uRad: EDGE / unit, uGal: GAL, uMap: tex.edge, uInside: 0, uI: smooth(1.0, 1.45, k), uSolid: smooth(1.2, 2.2, k) }); quad();
    }
    gl.disable(gl.BLEND); gl.depthMask(true);

    // ---- glow, exposure, print ----
    if (!ok('final') || !ok('down') || !ok('up')) return false;
    let from = main;
    chain.forEach((t, i) => { into(t); use(P.down, { uMap: from.tex, uT: [1 / from.w, 1 / from.h], uFirst: i ? 0 : 1 }); quad(); from = t; });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = chain.length - 1; i > 0; i--) { into(chain[i - 1]); use(P.up, { uMap: chain[i].tex, uT: [0.5 / chain[i].w, 0.5 / chain[i].h], uK: 0.82 }); quad(); }
    gl.disable(gl.BLEND);
    into(f.out || null, w, h);
    use(P.final, { uMap: main.tex, uBloom: chain[0].tex, uB: 0.13, uExp: f.exposure, uVig: 0.45, uSeed: (f.time * 60) % 64, uRes: [w, h] }); quad();
    return true;
  }

  return { render, give, want, tex, ready: () => ok('earth') && ok('final') && ok('down') && ok('up') && tex.day && tex.night && tex.clouds, compiled: () => built >= order.length };
}
