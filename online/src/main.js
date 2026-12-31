import { AU, DAY, DEG, EDGE, GAL, GC, KPC, LY, MPC, PC, add, clamp, cross, dot, frame, len, mad, mix, mul, norm, smooth, sub } from './math.js';
import { MOONS, PLANETS, dateOf, equator, jdOf, loadYear, now, onEarth, states, trackAt } from './eph.js';
import { CLUSTERS, LIGHT, NEIGHBOURS, galaxies, json, minor, stars } from './data.js';
import { createScene } from './scene.js';
import { ZMAX, ZMIN, makeRig } from './rig.js';
import { FACTS, distance, lookBack, yearText } from './years.js';
import * as Born from './born.js';

const $ = (id) => document.getElementById(id), body = document.body;
const canvas = $('view'), query = new URLSearchParams(location.search);
const embed = document.documentElement.className === 'embed', drift = query.has('drift'), still = matchMedia('(prefers-reduced-motion: reduce)').matches && !drift;
const small = Math.min(screen.width, screen.height) < 620 || matchMedia('(pointer: coarse)').matches && (navigator.hardwareConcurrency || 4) <= 4;
const low = query.has('low') || small;

const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
if (!gl) {
  const p = document.createElement('p'); p.className = 'off'; p.textContent = 'This browser cannot draw in 3D. Pantheon runs in current Chrome, Safari, Firefox and Edge.';
  body.append(p); throw new Error('no webgl2');
}

// ---- where you are, near enough, from the clock; it stays on this device ----
const place = { lat: 20, lon: -(new Date().getTimezoneOffset()) / 4, known: false };
{
  const z = Intl.DateTimeFormat().resolvedOptions().timeZone, kept = PLACES[z];
  if (kept) { [place.lat, place.lon] = kept; place.known = true; }
}

performance.mark('script');
const rig = makeRig(place);
let scene = createScene(gl, { low }), st = states(now()), jd = now(), offset = 0;
let tracks = null, W = 0, H = 0, dpr = 1, scale = 1, T = 0, born = null, started = false;
const data = {};

// ---- first pictures first ----
function dress(s) {
  for (const [k, n] of [['day', 'earth-day'], ['night', 'earth-night'], ['clouds', 'earth-clouds']]) s.want(k, n + '-1k');
  for (const k in data) s.give[k](data[k]);
}
dress(scene); performance.mark('asked');
const later = (f) => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 1500 }) : setTimeout(f, 200));
let tracking;
const getTracks = () => tracking ||= json('tracks.json').then((t) => { for (const k of t) k.far = /Voyager|Pioneer|New Horizons/.test(k.name); tracks = t; });
async function fetchRest() {
  const put = (k, d) => { data[k] = d; scene.give[k](d); };
  scene.want('day', 'earth-day-2k'); scene.want('night', 'earth-night-2k');
  loadYear(now()).catch(() => {});
  put('stars', await stars());
  getTracks();
  put('minor', await minor());
  put('near', await galaxies('near.bin'));
  Born.load();
  put('far', await galaxies('far.bin'));
}

// ---- the opening: one breath from the ground to the edge ----
const dz = (d) => rig.zoomFor(d);
const REEL = () => [[0, 6.84], [3.1, 6.89], [8.0, 8.66], [11.8, 8.76], [15.8, 11.50], [18.0, 11.62], [21.4, 12.86], [23.0, 12.95], [25.4, 13.5], [26.4, 13.6], [31.2, dz(57.52 * LY)], [34.0, dz(57.40 * LY)],
  [39.4, 20.93], [43.2, 21.02], [46.8, 22.32], [48.6, 22.42], [53.4, 24.62], [56.6, 24.8], [60.6, dz(EDGE * 0.78)], [63.4, dz(EDGE * 0.9)], [67.2, 26.95], [71, 27.04]];
let reel = null, reelT = 0, playing = false;
function reelAt(t) {
  const k = reel; let i = 1; while (i < k.length - 1 && k[i][0] < t) i++;
  const m = (j) => { if (j <= 0 || j >= k.length - 1) return 0; const a = (k[j][1] - k[j - 1][1]) / (k[j][0] - k[j - 1][0]), b = (k[j + 1][1] - k[j][1]) / (k[j + 1][0] - k[j][0]); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  const [t0, y0] = k[i - 1], [t1, y1] = k[i], h = t1 - t0, u = clamp((t - t0) / h), u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * h * m(i - 1) + (3 * u2 - 2 * u3) * y1 + (u3 - u2) * h * m(i);
}
function play() {
  reel = REEL();
  if (rig.focus || born) { leaveBorn(); rig.focus = null; }
  let t = 0; while (t < 71 && reelAt(t) < rig.zoom - 1e-4) t += 0.05;
  if (t >= 70) { t = 0; rig.zoom = reel[0][1]; rig.yaw = rig.pitch = 0; }
  reelT = t; playing = true; rig.fly = null; $('play').hidden = true;
}
function hold() { if (playing) { playing = false; rig.vz = 0; if (rig.zoom < 26.6) $('play').hidden = false; body.classList.remove('early'); } }

// ---- hands ----
const touch = new Map();
let vyaw = 0, vpitch = 0, moved = 0, pinch = 0, wheel = 0;
rig.vz = 0;
const turnBy = (dx, dy) => { const k = 3.0 / Math.min(W, H) * 1.05; rig.yaw -= dx * k; rig.pitch = clamp(rig.pitch - dy * k, -1.5, 1.5); vyaw = -dx * k * 60; vpitch = -dy * k * 60; };
canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); touch.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; vyaw = vpitch = 0; if (touch.size === 2) { hold(); pinch = 0; } });
canvas.addEventListener('pointermove', (e) => {
  const p = touch.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
  if (touch.size === 1) turnBy(dx, dy);
  else if (touch.size === 2) {
    const [a, b] = [...touch.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch) { stopFly(); const k = Math.log10(pinch / d) * 2.6; rig.zoom = clamp(rig.zoom + k, floor(), ZMAX); rig.vz = k * 40; } pinch = d; turnBy(dx / 2, dy / 2);
  }
});
const lift = (e) => { if (!touch.delete(e.pointerId)) return; pinch = 0; if (!touch.size && moved < 7 && e.type === 'pointerup') tap(); };
canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); hold(); stopFly(); wheel += clamp(e.deltaY * (e.deltaMode ? 24 : 1), -240, 240) * (e.ctrlKey ? 0.006 : 0.0016); }, { passive: false });
function tap() { if (sheet.open) return; if (playing) hold(); else if (!$('play').hidden) play(); }
function stopFly() { if (rig.fly) { rig.focus = rig.fly.t > 0.5 ? rig.fly.to : rig.fly.from; rig.fly = null; } }
const floor = () => { const f = rig.focus; return f ? Math.log10(f.size * 1.02) : 6.72; };
const STOPS = ['Moon', 'Mars', 'Jupiter', 'Saturn', 'Pluto', 'The Milky Way', 'Andromeda', 'Every galaxy we know', 'The edge'];   // keys 1 to 9, for whoever stands beside a screen
addEventListener('keydown', (e) => {
  if (sheet.open || e.metaKey || e.altKey) return;
  const k = e.key;
  if (k === '+' || k === '=' || k === 'ArrowUp') { hold(); stopFly(); rig.vz = -1.6; } else if (k === '-' || k === '_' || k === 'ArrowDown') { hold(); stopFly(); rig.vz = 1.6; }
  else if (k === 'ArrowLeft') vyaw = -0.7; else if (k === 'ArrowRight') vyaw = 0.7; else if (k === ' ' && e.target === body) tap(); else if (k === 'Home' || k === '0') goHome(); else if (STOPS[k - 1]) { const t = targets().find((t) => t.id === STOPS[k - 1]); if (t) go(t); } else if (k === '/') { e.preventDefault(); openFind(); } else return;
});

// ---- the ruler: the whole of it under one thumb ----
const ruler = $('ruler'), knob = ruler.querySelector('b');
const R0 = 6.75, R1 = 27.1;
for (const z of [6.84, 8.65, 11.4, 12.8, 16.2, 18.5, 20.95, 22.5, 24.8, 26.2, 27.05]) { const s = document.createElement('s'); s.style.top = `${(R1 - z) / (R1 - R0) * 100}%`; ruler.append(s); }
let ruling = false, rule = 0;
const slide = (e) => { const r = ruler.getBoundingClientRect(); rule = clamp(R1 - (e.clientY - r.top) / r.height * (R1 - R0), Math.max(R0, 6.8), R1); };
ruler.addEventListener('pointerdown', (e) => { ruler.setPointerCapture(e.pointerId); hold(); stopFly(); if (born) leaveBorn(); rig.focus = null; ruling = true; slide(e); });
ruler.addEventListener('pointermove', (e) => ruling && slide(e));
for (const t of ['pointerup', 'pointercancel']) ruler.addEventListener(t, () => { ruling = false; });
ruler.addEventListener('keydown', (e) => { const d = { ArrowUp: 0.4, ArrowDown: -0.4, PageUp: 2, PageDown: -2 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); hold(); stopFly(); rig.vz = d * 4; } });

// ---- places to go ----
const body3 = (i) => ({
  id: PLANETS[i].name, name: PLANETS[i].name, size: PLANETS[i].radius, wide: 8.7, at: (s) => s.planets[i],
  look: (s) => { const sun = norm(mul(s.planets[i], -1)), side = norm(cross([0, 0, 1], sun)), z = add(add(mul(sun, 0.74), mul(side, 0.62)), [0, 0, i === 5 ? 0.42 : 0.18]); return frame(z, i === 2 || i === 8 ? equator(i, jd)[2] : [0, 0, 1]); },
});
const moon3 = (k) => ({ id: MOONS[k].name, name: MOONS[k].name, size: MOONS[k].radius, wide: 8, at: (s) => s.moons[k].pos, look: (s) => { const sun = norm(mul(s.moons[k].pos, -1)), side = norm(cross([0, 0, 1], sun)); return frame(add(add(mul(sun, 0.78), mul(side, k ? 0.6 : -0.6)), [0, 0, 0.16]), MOONS[k].parent === 8 ? equator(8, jd)[2] : [0, 0, 1]); } });
const spot = (id, name, pos, size) => ({ id, name, size, at: typeof pos === 'function' ? pos : () => pos });
// a spiral shows its arms: seen from half way up
const tilted = (g) => { const n = norm(cross(g.a, g.b)), a = norm(g.a); return frame(add(mul(n, 0.72), mul(a, -0.69)), n); };
const targets = () => {
  const out = [{ ...spot('Sun', 'The Sun', [0, 0, 0], 6.957e8), z: 9.25, sub: '8 minutes away' }];
  PLANETS.forEach((p, i) => out.push({ ...(i === 2 ? { id: 'Earth', name: 'Earth', home: true } : body3(i)), z: Math.log10(p.radius * (i === 5 ? 2.7 : 1.5)) }));
  MOONS.forEach((m, k) => { if (m.radius > 1.9e5) out.push({ ...moon3(k), z: Math.log10(m.radius * 1.6), sub: k ? `moon of ${PLANETS[m.parent].name}` : '' }); });
  for (const t of tracks || []) if (t.far && trackAt(t, jd)) out.push({ ...spot(t.name, t.name, () => trackAt(t, jd) || [0, 0, 0], 1e9), z: 11.2, sub: 'spacecraft' });
  for (const s of Born.catalog() || []) if (s.proper || s.mag < 4.6 || s.ly < 16) out.push({ ...spot(s.name, s.name, mul(s.pos, PC), 1e13), z: 15.6, sub: s.con, star: s });
  out.push({ id: 'The Milky Way', name: 'The Milky Way', zoom: 20.95 });
  for (const g of NEIGHBOURS) out.push({ ...spot(g.name, g.name, g.pos, g.size * 0.3), z: Math.log10(g.size * 1.15), sub: 'galaxy', ...(g.spiral && { wide: 21.6, look: () => tilted(g) }) });
  for (const c of CLUSTERS) out.push({ ...spot(c.name, c.name, c.pos, 1e22), z: 23.5, sub: 'galaxies' });
  out.push({ id: 'Every galaxy we know', name: 'Every galaxy we know', zoom: 26.1 }, { id: 'The edge', name: 'The edge', zoom: 27.05, sub: 'the oldest light' });
  return out;
};
function go(t, opt = {}) {
  hold(); if (born) leaveBorn(); $('play').hidden = true; body.classList.remove('early');
  if (t.home) return goHome(opt);
  rig.dyaw = 0.015;
  if (t.zoom) rig.flyTo(null, t.zoom, st, opt); else rig.flyTo(t, t.z, st, opt);
  setPlace(t.id, own[t.id] ? '' : 'to=' + encodeURIComponent(t.id));
}
function goHome(opt = {}) { hold(); if (born) leaveBorn(); rig.flyTo(null, 6.86, st, opt); setPlace(); }
// Some places and every birthday star have an address of their own, so the picture shown beside a sent link is of them.
const HOME = FOLDER || embed ? 'https://draconitic.com/pantheon' : new URL('.', import.meta.url).href.replace(/\/$/, ''), own = Object.fromEntries(Object.entries(PAGES).map(([k, v]) => [v, k]));
const address = (name, hash, q = '') => HOME + (own[name] ? '/' + own[name] : '') + q + (hash ? '#' + hash : '');
const setPlace = (name, hash) => FOLDER || embed || history.replaceState(null, '', address(name, hash, location.search));
const lightName = (b) => 'light:' + (b.end ? '+' : b.info.age < 4.35 ? '~' : (b.info.star || b.info.last).name);

// ---- your light ----
function showBorn(b) {
  const { birth, end, who, mine } = b, a = Born.reach(+birth), z = end ? Born.reach(+end) : null;
  hold(); $('play').hidden = true; body.classList.remove('early'); body.classList.add('born');
  const age = a.age, r = Math.max(age * LY, 4e8);
  born = { r, r0: z ? z.age * LY : 0, k: 0, info: a, last: z, birth, end, who, mine };
  rig.dyaw = 0.045;
  const view = age > 0.4 && age < 4.4 ? 4.7 * LY : r * (rig.tall ? 1.22 : 1.32);
  rig.lift = rig.tall ? 0.30 : 0.02; rig.side = rig.tall ? 0 : 0.3;
  rig.flyTo(null, Math.log10(view), st, { time: rig.zoom > 24 ? 9 : 5.5 });
  sayBorn();
}
const nearStar = () => born.info.star || (born.end || born.r < 0.4 * LY ? null : born.info.next[0]);
function leaveBorn() { born = null; rig.lift = undefined; rig.side = 0; rig.dyaw = 0.015; body.classList.remove('born'); said = ''; $('acts').replaceChildren(); setPlace(); }
const long = (d) => d.toLocaleDateString(/^en/.test(navigator.language) ? navigator.language : 'en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const plural = (n, s) => `${n.toLocaleString('en-US')} ${s}${n === 1 ? '' : 's'}`;
function sayBorn() {
  const { info: a, last, birth, end, who } = born, whose = who ? (/s$/i.test(who) ? who + "'" : who + "'s") : born.mine ? 'Your' : 'The';
  let far, big, what;
  if (end) {
    const yrs = Math.floor((end - birth) / 315576e5), first = a.star || a.last, tail = last.next[0];
    far = `${who ? who + ', ' : ''}${birth.getUTCFullYear()} to ${end.getUTCFullYear()}`; big = 'Still on its way';
    what = `${yrs > 1 ? `${yrs} years of light.` : 'All that light.'} The first of it is ${a.star ? 'reaching' : 'past'} ${first ? first.name : 'the planets'}${tail ? `, and the last has not reached ${tail.name} yet` : ''}.`;
  } else if (a.age < 4.35) {
    far = `${whose} light from ${long(birth)}`; big = `is ${distance(a.age * LY)} out`;
    what = `It passed the Moon in two seconds${a.age > 5e-4 ? ' and Neptune in four hours' : ''}. It reaches its first star in ${new Date(+birth + 4.32 * 315576e5).getUTCFullYear()}.`;
  } else {
    far = `${whose} light from ${long(birth)}`;
    big = a.star ? `is reaching ${a.star.name}` : `is passing ${a.last.name}`;
    what = `It has passed ${plural(a.passed, 'star')} you can see, and ${a.worlds} known to have planets.`;
  }
  $('far').textContent = far; $('when').textContent = big; $('what').textContent = what; $('what').style.opacity = 1;
  const bt = (t, f, c) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = f; if (c) b.className = c; return b; };
  const shut = bt('', () => { leaveBorn(); rig.flyTo(null, rig.zoom, st); }, 'x'); shut.ariaLabel = 'Close'; shut.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  $('acts').replaceChildren(...(born.mine ? [bt('Send this', sendBorn, 'main')] : [bt(end ? 'When were you born?' : 'And yours?', () => askBirth(false), 'main')]), bt('Picture', savePicture), ...(query.has('print') ? [bt('Print', savePrint)] : []), bt('More', moreBorn), shut);
}
const iso = (d) => d.toISOString().slice(0, 10);
const bornHash = (b) => (b.end ? `lived=${iso(b.birth)}/${iso(b.end)}` : `born=${iso(b.birth)}`) + (b.who ? `&for=${encodeURIComponent(b.who)}` : '');

// ---- sheets ----
const sheet = $('sheet');
const X = '<button class="shut" type="button" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>';
function open(html) { sheet.innerHTML = X + html; sheet.querySelector('.shut').onclick = () => sheet.close(); if (!sheet.open) sheet.showModal(); const t = sheet.querySelector('h2'); if (t) { t.tabIndex = -1; t.focus(); } return sheet; }
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function askBirth(lived) {
  if (playing) hold();
  const max = iso(new Date());
  const s = open(lived ? `<h2>A life goes on travelling</h2><p>The light of every day they lived left Earth, and it is still on its way.</p>
    <form><label><span>Born</span><input name="a" type="date" min="1000-01-01" max="${max}" required></label><label><span>Died</span><input name="b" type="date" min="1000-01-01" max="${max}" required></label>
    <label><span>Name, if you like</span><input name="who" maxlength="40" autocomplete="off"></label><button class="main pill">Show me</button><button class="plain" type="button">For a birthday instead</button></form>`
    : `<h2>Your light is still going</h2><p>The day you were born, light left Earth. See how far it has got, and which star it is reaching now.</p>
    <form><label><span>Date of birth</span><input name="a" type="date" min="1000-01-01" max="${max}" required></label>
    <label><span>For someone else? Their name</span><input name="who" maxlength="40" autocomplete="off"></label><button class="main pill">Show me</button><button class="plain" type="button">For someone who has died</button></form>`);
  s.querySelector('.plain').onclick = () => askBirth(!lived);
  s.querySelector('form').onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target), birth = Born.parse(f.get('a')), end = lived ? Born.parse(f.get('b')) : null;
    if (!birth || birth > Date.now() || (lived && (!end || end < birth))) return toast(lived ? 'Those dates are the wrong way round' : 'That date is still to come');
    await Born.load(); sheet.close();
    const b = { birth, end, who: (f.get('who') || '').trim(), mine: true }; showBorn(b); setPlace(lightName(born), bornHash(b));
  };
}
function moreBorn() {
  const { info: a, birth, end, who } = born, s = a.star || a.last, w = s && Born.when(s);
  const vis = s && Math.abs(place.lat - w.dec) < 78;
  const h = open(`${s ? `<h2>${esc(s.name)}</h2><p>${s.ly.toFixed(1)} light-years away${s.con ? `, in ${esc(s.con)}` : ''}.${s.planets ? ` It has ${plural(s.planets, 'planet')} that we know of.` : ''} ${vis ? `${s.mag < 3 ? 'Easy to see, even from a town' : s.mag < 4.6 ? 'You can see it without a telescope' : 'You can see it from somewhere dark'}, highest on ${w.month} evenings.` : 'It never rises where you are.'}</p>` : ''}
    <h3>The next stars</h3><ul class="stars">${a.next.map((n) => `<li><span>${esc(n.name)}</span><span>${Born.arrives(birth, n)}</span></li>`).join('')}</ul>
    <div class="row"><button class="main pill" type="button" id="remind">Remind me</button><button class="pill" type="button" id="other">Another date</button></div>`);
  h.querySelector('#other').onclick = () => askBirth(!!end);
  h.querySelector('#remind').onclick = () => remind(birth, a.next[0], who);
}
// the day it gets to the next star, for their own calendar
function remind(birth, star, who) {
  const at = new Date(+birth + star.ly * 315576e5), day = (d) => iso(d).replace(/-/g, ''), b = { birth, who };
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Draconitic//Pantheon//EN', 'BEGIN:VEVENT', `UID:${day(birth)}-${star.i}@draconitic.com`, `DTSTAMP:${day(new Date())}T000000Z`,
    `DTSTART;VALUE=DATE:${day(at)}`, `DTEND;VALUE=DATE:${day(new Date(+at + 864e5))}`, `SUMMARY:${who ? `${who}: the light from your birthday` : 'The light from your birthday'} reaches ${star.name}`.replace(/\s+/g, ' ').replace(/[\\;,]/g, '\\$&'),
    `URL:${address('light:' + star.name, bornHash(b))}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  keep(new Blob([ics], { type: 'text/calendar' }), 'pantheon.ics');
}
function keep(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); }
function openFind() {
  if (playing) hold();
  Born.load();
  const s = open('<h2>Where to?</h2><input type="search" placeholder="Saturn, Vega, Andromeda" autocomplete="off" enterkeyhint="go"><div class="list"></div>'), inp = s.querySelector('input'), box = s.querySelector('.list');
  const start = ['Moon', 'Mars', 'Jupiter', 'Saturn', 'Voyager 1', 'Vega', 'The Milky Way', 'Andromeda', 'The edge'];
  const fill = () => {
    const q = inp.value.trim().toLowerCase(), all = targets();
    const hit = q ? all.filter((t) => t.name.toLowerCase().includes(q)).sort((a, b) => a.name.toLowerCase().indexOf(q) - b.name.toLowerCase().indexOf(q) || (a.star?.mag ?? -9) - (b.star?.mag ?? -9)).slice(0, 9) : start.map((n) => all.find((t) => t.id === n)).filter(Boolean);
    box.replaceChildren(...hit.map((t) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = `<span>${esc(t.name)}</span><small>${esc(t.sub || '')}</small>`; b.onclick = () => { sheet.close(); go(t); }; return b; }));
    if (!hit.length) box.innerHTML = '<p>Nothing by that name here.</p>';
  };
  inp.oninput = fill; inp.onkeydown = (e) => { if (e.key === 'Enter') box.querySelector('button')?.click(); }; fill(); Born.load().then(fill);
  if (matchMedia('(hover: hover)').matches) inp.focus();
}
function openAbout() {
  if (playing) hold();
  open(`<h2>What is real here</h2>
  <h3>Earth and the planets</h3><p>Where they are this minute, from NASA/JPL's own positions. Daylight and city lights are right for now; the clouds are not today's. Even patches on Pluto, Charon and Triton are ground no spacecraft has photographed. The moons of Uranus are drawn plain: only half of each has ever been seen up close.</p>
  <h3>Asteroids and icy worlds</h3><p>20,771 of them, each on its own orbit. The comets farther out are drawn in; nobody has seen them there.</p>
  <h3>Stars</h3><p>13,854 stars at their measured distances: nearly all you can see by eye, and the faint ones close by.</p>
  <h3>The Milky Way</h3><p>Nobody has photographed it from outside. This is NASA's map by Robert Hurt, given depth. Neighbouring galaxies are drawn, in the right place at the right size and tilt.</p>
  <h3>Galaxies</h3><p>173,455 real ones. The empty wedges are sky no survey has covered, or that our own galaxy hides.</p>
  <h3>The edge</h3><p>The oldest light, mapped by NASA's WMAP: tiny differences in warmth when the universe was 380,000 years old.</p>
  <h3>Looking back</h3><p>Light takes time. Someone 57 light-years away with a good enough telescope would be watching 1969.</p>
  <small>Sky photograph: ESO/S. Brunier, CC BY 4.0. Planet maps: Solar System Scope, CC BY 4.0. Moons and Pluto: NASA, JPL-Caltech, SSI, LPI, JHUAPL, SwRI and USGS. Stars: HYG 4.4, CC BY-SA 4.0. Galaxies: 2MASS Redshift Survey; DESI Data Release 1, CC BY 4.0. Milky Way map: NASA/JPL-Caltech/R. Hurt. Oldest light: NASA/WMAP Science Team. Orbits: NASA/JPL. Planets of other stars: NASA Exoplanet Archive.<br><br>
  <a href="https://github.com/draconitic-labs/pantheon">Pantheon for the desktop, and its source</a>${FOLDER ? '' : ' · <a href="/pantheon/pantheon-offline.zip" download>A copy that needs no internet</a>'} · <a href="https://draconitic.com/">Draconitic</a></small><div data-next-door="pantheon"></div>`);
  if (location.hostname === 'draconitic.com' && !embed) { const s = document.createElement('script'); s.src = '/next-door.js'; document.head.append(s); s.onload = () => s.remove(); }
}
let toastT, stand = '';
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 2600); }
async function send(link, title) {
  if (navigator.share && small) { try { await navigator.share({ title, url: link }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(link); toast('Link copied'); } catch { prompt('Copy this link', link); }
}
const sendBorn = () => send(address(lightName(born), bornHash(born)), born.who ? `${born.who} · Pantheon` : 'Pantheon');
function sendView() {
  if (born) return sendBorn();
  hold();
  const f = rig.focus, on = offset ? `&on=${dateOf(jd).toISOString().slice(0, 16)}${stand && !f ? '&at=' + stand : ''}` : '';
  send(address(f?.id, `${f && !own[f.id] ? 'to=' + encodeURIComponent(f.id) + '&' : ''}z=${rig.zoom.toFixed(2)}&y=${rig.yaw.toFixed(2)}&p=${rig.pitch.toFixed(2)}${on}`), 'Pantheon');
}

// ---- a picture to keep ----
let shooting = null;
async function savePicture() {
  const w = 1080, h = 1920; await document.fonts.ready;
  shooting = { w, h, done: async (pic) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    g.drawImage(pic, 0, 0);
    const [far, big, what] = ['far', 'when', 'what'].map((i) => $(i).textContent.replace(/^Your light/, 'The light')), wrap = (t, font, max) => { g.font = font; const out = []; let l = ''; for (const x of t.split(' ')) { const n = l ? l + ' ' + x : x; if (g.measureText(n).width > max && l) { out.push(l); l = x; } else l = n; } return [...out, l]; };
    const F = '46px Spectral, Georgia, serif', B = '400 124px Cormorant, Georgia, serif', S = '44px Spectral, Georgia, serif', bl = wrap(big, B, w - 150), wl = wrap(what, S, w - 150);
    let y = h - 150 - wl.length * 60 - bl.length * 122;
    const sh = g.createLinearGradient(0, y - 260, 0, h); sh.addColorStop(0, '#0000'); sh.addColorStop(0.4, '#000a'); sh.addColorStop(1, '#000d'); g.fillStyle = sh; g.fillRect(0, y - 260, w, h);
    g.fillStyle = '#c9c5bd'; g.font = F; g.fillText(far, 75, y); g.fillStyle = '#f1ece2'; g.font = B; for (const l of bl) { y += 122; g.fillText(l, 70, y - 8); } g.fillStyle = '#d8d4cc'; g.font = S; y += 14; for (const l of wl) { y += 60; g.fillText(l, 75, y - 8); }
    if (tagShot) { g.font = '52px Cormorant, Georgia, serif'; g.fillStyle = '#fff'; g.shadowColor = '#000'; g.shadowBlur = 12; const tw_ = g.measureText(tagShot.name).width; g.fillText(tagShot.name, clamp(tagShot.x + 30, 20, w - tw_ - 20), tagShot.y + 13); g.shadowBlur = 0; }
    g.fillStyle = '#8f8c86'; g.font = '34px Spectral, Georgia, serif'; g.fillText('draconitic.com/pantheon', 75, h - 64);
    c.toBlob(async (b) => {
      const file = new File([b], 'pantheon.jpg', { type: 'image/jpeg' });
      if (small && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      keep(b, 'pantheon.jpg');
    }, 'image/jpeg', 0.93);
  } };
}
// the same light, laid out for paper: 12 x 16 inches at 300 dots an inch
async function savePrint() {
  const w = 3600, h = 4800; await document.fonts.ready;
  shooting = { w, h, zoom: Math.log10(born.r * 1.3), done: (pic) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), { birth, end, who, info: a } = born, line = (t, y, size, color, font = 'Spectral') => { g.font = `${size}px ${font}, Georgia, serif`; g.fillStyle = color; g.fillText(t, w / 2, y); };
    g.drawImage(pic, 0, 0);
    const sh = g.createLinearGradient(0, h * 0.66, 0, h); sh.addColorStop(0, '#0000'); sh.addColorStop(0.45, '#000b'); sh.addColorStop(1, '#000e'); g.fillStyle = sh; g.fillRect(0, h * 0.66, w, h);
    if (tagShot) { const left = tagShot.x > w * 0.62; g.font = '118px Cormorant, Georgia, serif'; g.fillStyle = '#fff'; g.shadowColor = '#000'; g.shadowBlur = 40; g.textAlign = left ? 'right' : 'left'; g.fillText(tagShot.name, tagShot.x + (left ? -80 : 80), tagShot.y - 46); g.shadowBlur = 0; }
    g.textAlign = 'center';
    const star = a.star || a.last;
    line(who || (end ? `${birth.getUTCFullYear()} to ${end.getUTCFullYear()}` : long(birth)), 4030, 300, '#f1ece2', 'Cormorant');
    line(end ? (who ? `${long(birth)} to ${long(end)}` : 'Still on its way') : `The light from ${who ? long(birth) : 'this day'}`, 4200, 92, '#cfcac0');
    line(end ? `The first of this light ${a.star ? 'is reaching' : 'is past'} ${star?.name || 'the planets'}` : star ? `${a.star ? 'is reaching' : 'is passing'} ${star.name}, ${star.ly.toFixed(1)} light-years away` : `is ${distance(a.age * LY)} out`, 4330, 92, '#cfcac0');
    line(`${long(new Date())}  ·  draconitic.com/pantheon  ·  Stars: HYG 4.4, CC BY-SA 4.0. Sky: ESO/S. Brunier, CC BY 4.0`, 4640, 44, '#7d7a74');
    c.toBlob((b) => keep(b, 'pantheon-print.jpg'), 'image/jpeg', 0.95);
  } };
}
let tagShot = null;

// ---- names in the sky ----
const tags = $('tags'), pool = new Map();
const LABEL = {};
function label(key, text, pos, a, o = {}) { if (a > 0.02) LABEL[key] = { text, pos, a, ...o }; }
function gather(v) {
  for (const k in LABEL) delete LABEL[k];
  const L = Math.log10(v.dist), E = st.planets[2], f = rig.focus, near = f && L < Math.log10(f.size) + 5;
  if (T < 4.2 && started && !drift) label('you', place.known ? "You're about here" : '', mad(E, onEarth(place.lat, place.lon, jd), PLANETS[2].radius), smooth(0.35, 1.0, T) * smooth(4.2, 3.2, T), { c: 'you', rank: 0 });
  if (born) {
    const s = nearStar();
    if (born.r > 0.4 * LY) label('Sun', 'You are here', [0, 0, 0], born.k * 0.8, { rank: 2 });
    else { label('Sun', 'Sun', [0, 0, 0], born.k, { rank: 1 }); PLANETS.forEach((p, i) => { const a = p.el[0] * AU; if (i < 8) label(p.name, p.name, st.planets[i], born.k * smooth(a * 0.05, a * 0.5, v.dist) * smooth(a * 42, a * 16, v.dist), { rank: 2 }); }); }
    if (s) label('star', s.name, mul(s.pos, PC), born.k, { c: 'star', rank: 1 });
    if (born.last && born.last.star) label('star2', born.last.star.name, mul(born.last.star.pos, PC), born.k, { c: 'star', rank: 1 });
    return;
  }
  if (L < 15.6) {
    label('Moon', 'Moon', st.moons[0].pos, f ? (f.id === 'Moon' ? 0 : smooth(10, 9.6, L)) : smooth(8.4, 8.8, L) * smooth(9.95, 9.5, L), { rank: 2, go: true });
    label('Sun', 'Sun', [0, 0, 0], (f?.id === 'Sun' ? 0 : 1) * smooth(9.6, 10.6, L) * smooth(15.2, 14.6, L), { rank: 1, go: true });
    PLANETS.forEach((p, i) => { if (i === 8 && !(f?.id === 'Pluto')) return; const a = p.el[0] * AU; label(p.name, p.name, st.planets[i], (f?.id === p.name && L < Math.log10(p.radius) + 2.4 ? 0 : 1) * (i === 2 ? smooth(9.0, 9.5, L) : 1) * smooth(a * 0.05, a * 0.5, v.dist) * smooth(a * 42, a * 16, v.dist), { rank: 2 + (i === 2 ? 0 : i > 3 ? 1 : 2), go: true, px: p.radius }); });
    if (f || L < 9) MOONS.forEach((m, k) => { if (k && (f?.id === PLANETS[m.parent].name || f && MOONS.some((q) => q.name === f.id && q.parent === m.parent)) && m.radius > 1.9e5) label(m.name, m.name, st.moons[k].pos, f.id === m.name ? 0 : smooth(m.a * 0.25, m.a * 1.0, v.dist) * smooth(m.a * 45, m.a * 18, v.dist), { rank: 3, go: true }); });
    { const r = (T % 2.6) * 299792458, q = r / v.dist; if (!f) label('pulse', 'light, leaving Earth', mad(E, norm([v.cam[0][0] * 0.8 - v.cam[2][0] * 0.35, v.cam[0][1] * 0.8 - v.cam[2][1] * 0.35, 0]), r), smooth(8.7, 9.0, L) * smooth(9.9, 9.5, L) * smooth(0.02, 0.05, q) * smooth(0.33, 0.24, q), { c: 'light', rank: 0 }); }
    for (const t of tracks || []) if (t.now && (!playing || t.name === 'Voyager 1')) label(t.name, t.name, t.now, smooth(12.7, 13.3, L) * smooth(14.7, 14.2, L) * (f?.id === t.name ? 0 : 1), { rank: t.name === 'Voyager 1' ? 1 : 5, go: true });
  }
  if (L > 16.2 && L < 19) {
    if (!near) label('home', 'The Sun', [0, 0, 0], smooth(16.0, 16.6, L) * smooth(19, 18.6, L), { rank: 0 });
    for (const s of bright()) label(s.name, s.name, mul(s.pos, PC), (f?.id === s.name ? 0 : 1) * smooth(16.2, 16.9, L) * smooth(s.ly * LY * 14, s.ly * LY * 5, v.dist) * smooth(s.ly * LY * 0.12, s.ly * LY * 0.5, v.dist), { rank: 2 + s.mag * 0.4, go: true });
  }
  label('sol', 'You are here', [0, 0, 0], smooth(19.7, 20.3, L) * smooth(22.4, 21.8, L), { rank: 0 });
  label('mw', 'The Milky Way', GC, smooth(22.0, 22.4, L) * smooth(24.2, 23.6, L), { rank: 0 });
  for (const g of NEIGHBOURS.slice(0, 4)) label(g.name, g.name, g.pos, (f?.id === g.name ? 0 : 1) * smooth(g.dist * 0.5, g.dist * 1.2, v.dist) * smooth(g.dist * (g.spiral ? 60 : 9), g.dist * (g.spiral ? 25 : 5), v.dist), { rank: g.spiral ? 1 : 3, go: true });
  for (const c of CLUSTERS) label(c.name, c.name, c.pos, (f?.id === c.name ? 0 : 1) * smooth(c.dist * 0.4, c.dist * 1.0, v.dist) * smooth(c.dist * 30, c.dist * 12, v.dist), { rank: 3, go: true });
  if (!f) for (const c of LIGHT) { const q = Math.log10(c.r / v.dist); label(c.name, c.name, mad(E, norm([v.cam[0][0], v.cam[0][1], 0]), c.r), smooth(-1.0, -0.6, q) * smooth(-0.15, -0.36, q) * smooth(10.4, 11.2, L) * smooth(19.0, 18.5, L), { c: 'light', rank: 1.5 }); }
}
let brightList = null;
const bright = () => brightList ||= (Born.catalog() || []).filter((s) => s.proper && (s.mag < 1.7 && s.ly < 400 || s.ly < 12 && s.mag < 6 || s.mag < 2.3 && s.ly < 100)).slice(0, 40).concat() || null;
const taken = [];
function lay(v) {
  gather(v);
  if (!Born.catalog()) brightList = null;
  const list = Object.entries(LABEL).sort((a, b) => a[1].rank - b[1].rank);
  taken.length = 0;
  const seen = new Set(); tagShot = null;
  for (const [key, l] of list) {
    const r = sub(l.pos, v.eye), z = -dot(r, v.cam[2]);
    if (z <= 0) continue;
    const x = (dot(r, v.cam[0]) / z * v.proj[0] * 0.5 + 0.5) * W, y = (0.5 - dot(r, v.cam[1]) / z * v.proj[1] * 0.5) * H;
    if (x < -20 || x > W + 20 || y < 56 || y > H + 20) continue;
    if (key === 'star') tagShot = { name: l.text, sx: x / W, sy: y / H };
    let e = pool.get(key);
    if (!e) {
      e = document.createElement('button'); e.type = 'button'; e.tabIndex = -1; e.textContent = l.text; e.className = l.c || ''; tags.append(e);
      if (l.go) e.onclick = () => { const t = targets().find((t) => t.id === key); if (t) go(t); }; else e.style.pointerEvents = 'none';
      pool.set(key, e); e.w = e.offsetWidth; e.a = 0; e.t = l.text;
    }
    if (e.t !== l.text) { e.textContent = e.t = l.text; e.w = e.offsetWidth; }
    const off = l.px ? Math.min(l.px / z * v.proj[1] * H / 2 * 0.72, 200) : 0;
    let left = x + 3 + off; if (left + e.w > W - (W < 760 ? 34 : 60)) left = x - e.w - 3 - off;
    const box = [left, y - 14, left + e.w, y + 14];
    const clash = taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]) || (y > wordsTop && left < wordsRight);
    if (!clash) taken.push(box);
    e.goal = clash ? 0 : l.a; seen.add(key);
    e.style.transform = `translate(${left.toFixed(1)}px,${(y - 15.5).toFixed(1)}px)`;
  }
  for (const [k, e] of pool) {
    const g = seen.has(k) ? e.goal : 0; e.a += (g - e.a) * 0.16;
    const s = e.a < 0.015 ? 0 : e.a; if (s !== e.s) { e.style.opacity = s.toFixed(2); e.style.visibility = s ? 'visible' : 'hidden'; e.s = s; }
  }
}

// ---- the words ----
let said = '', wordsTop = 1e9, wordsRight = 0, nextSay = 0, pendingText = '', lastZoom = 0;
function say(v, dt) {
  const speed = Math.abs(rig.zoom - lastZoom) / Math.max(dt, 1e-3); lastZoom = rig.zoom;
  if (born) return;
  if (T < nextSay) return; nextSay = T + (speed > 0.6 ? 0.07 : 0.12);
  const m = Math.max(v.home, 1), f = rig.focus, close = f && rig.zoom < Math.max(f.z + 0.9, Math.log10(f.size) + 1.6), lb = lookBack(close ? Math.max(len(sub(f.at(st), st.planets[2])), 1) : m, dateOf(jd), close ? f.id : null);
  const quiet = T < 3.6 && !f && playing;
  const far = quiet ? '' : lb.far, when = quiet ? '' : lb.when;
  if ($('far').textContent !== far) $('far').textContent = far;
  if ($('when').textContent !== when) $('when').textContent = when;
  const text = quiet || speed > 0.42 ? '' : lb.text;
  if (text !== said) { said = text; const w = $('what'); w.style.opacity = 0; pendingText = text; setTimeout(() => { if (pendingText === text && !born) { w.textContent = text; w.style.opacity = text ? 1 : 0; } }, w.textContent && text ? 260 : 0); }
}
let nextBox = 0;
function boxes() { if (T < nextBox) return; nextBox = T + 0.4; const r = $('words').getBoundingClientRect(); wordsTop = r.height > 20 ? r.top - 8 : 1e9; wordsRight = r.right; }

// ---- each frame ----
function size() {
  W = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, low ? 2.2 : 2);
  rig.lens(W, H); setCanvas();
}
function setCanvas() { const w = Math.round(W * dpr * scale), h = Math.round(H * dpr * scale); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } }
addEventListener('resize', size); size();

let last = 0, slow = 0, fast = 0, exposure = 1;
function tick(ms) {
  requestAnimationFrame(tick);
  if (gl.isContextLost()) return;
  const raw = (ms - last) / 1000; last = ms; const dt = Math.min(raw, 0.05);
  if (!scene.ready()) { if (scene.render) warm(); return; }
  if (!started) { started = true; performance.mark('moving'); begin(); }
  T += dt;
  jd = now() + offset; st = states(jd);
  if (tracks) for (const t of tracks) t.now = t.far ? trackAt(t, jd) : null;

  if (playing) {
    reelT += dt * (drift ? 0.55 : 1); rig.zoom = reelAt(reelT);
    if (reelT > 31 && body.classList.contains('early')) body.classList.remove('early');
    if (reelT >= 71) { playing = false; if (drift) setTimeout(() => { rig.flyTo(null, 6.86, st, { time: 40 }); driftBack = true; }, 9000); }
  } else if (!rig.fly) {
    if (ruling) rig.zoom += (rule - rig.zoom) * (1 - Math.exp(-dt * 9));
    else {
      if (wheel) { const k = wheel * (1 - Math.exp(-dt * 11)); rig.zoom += k; wheel -= k; if (Math.abs(wheel) < 1e-4) wheel = 0; }
      if (!touch.size && rig.vz) { rig.zoom += rig.vz * dt; rig.vz *= Math.exp(-dt * 3.4); if (Math.abs(rig.vz) < 0.002) rig.vz = 0; }
    }
    rig.zoom = clamp(rig.zoom, floor(), ZMAX);
    if (driftBack && !reel) driftBack = false;
  }
  if (drift && driftBack && !rig.fly && !playing) { driftBack = false; reelT = 0; playing = true; }
  if (!touch.size) { rig.yaw += vyaw * dt; rig.pitch = clamp(rig.pitch + vpitch * dt, -1.5, 1.5); const k = Math.exp(-dt * 3); vyaw *= k; vpitch *= k; }

  const v = rig.update(dt, st, jd);
  if (born) born.k = Math.min(born.k + dt * (rig.fly ? smooth(0.55, 0.9, rig.fly.t) * 0.8 : 1.2), 1);
  exposure = 1;
  frameIt(v, canvas.width, canvas.height, dpr);
  lay(v); say(v, dt); boxes();
  knob.style.top = `${clamp((R1 - rig.zoom) / (R1 - R0)) * 100}%`;
  if (shooting) shoot(v);

  // keep the motion smooth: fewer pixels before fewer frames
  if (raw < 0.25 && T > 1.5) {
    if (raw > 0.024 && raw < 0.12) { slow++; fast = 0; } else if (raw < 0.0175) { fast++; slow = Math.max(slow - 0.5, 0); }
    if (slow > 22 && scale > 0.5 && !query.has('full')) { scale = Math.max(scale * 0.85, 0.5); slow = 0; setCanvas(); }
    if (fast > 400 && scale < 1) { scale = Math.min(scale * 1.12, 1); fast = 0; setCanvas(); }
  }
}
let driftBack = false;
function extras() {
  const out = { lines: [], glows: [], circles: [] };
  if (born) {
    const mark = (s, i) => { const p = mul(s.pos, PC); out.lines.push({ a: [0, 0, 0], b: p, c: [1, 0.76, 0.42], i: 0.55 * i, w: 1.1 }); out.glows.push({ at: p, s: 17, tint: [1, 0.82, 0.55], i: 1.5 * i, dot: 0 }); };
    const s = nearStar(); if (s) mark(s, born.k * (born.info.star ? 1 : 0.4));
    if (born.last?.star) mark(born.last.star, born.k * 0.6);
  } else if (tracks?.some((t) => t.name === rig.focus?.id)) out.glows.push({ at: rig.focus.at(st), s: 22, tint: [1, 0.84, 0.55], i: 1.2, spike: 0.5 });
  else if (rig.focus?.star) out.glows.push({ at: rig.focus.at(st), s: 60, tint: [1, 0.9, 0.75], i: 1.3, spike: 0.8 });
  if (T < 4.4 && !drift) { const p = mad(st.planets[2], onEarth(place.lat, place.lon, jd), PLANETS[2].radius * 1.002), a = smooth(0.2, 0.8, T) * smooth(4.4, 3.2, T); if (place.known) { out.glows.push({ at: p, s: 5.5, tint: [1, 0.78, 0.4], i: 2.6 * a, dot: 1 }); const q = (T * 0.55) % 1; out.glows.push({ at: p, s: 8 + 26 * q, tint: [1, 0.78, 0.4], i: 0.45 * a * (1 - q), dot: 1 }); } }
  return out;
}
function frameIt(v, w, h, d, sc = scale) { return scene.render({ ...v, w, h, dpr: d * sc, scale: 1, time: T, jd, st, tracks, exposure, born, ...extras() }); }
function shoot() {
  const { w, h, done, zoom } = shooting; shooting = null;
  const was = [W, H, rig.lift, rig.side, rig.zoom, rig.fly]; rig.lens(w, h); rig.lift = 0.24; rig.side = 0; canvas.width = w; canvas.height = h;
  if (zoom) { rig.zoom = zoom; rig.fly = null; }
  const v = rig.update(0, st, jd); frameIt(v, w, h, 2.3 * w / 1080, 1);
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(canvas, 0, 0);
  const s = born && nearStar();
  if (s) { const r = sub(mul(s.pos, PC), v.eye), z = -dot(r, v.cam[2]); tagShot = { name: s.name, x: (dot(r, v.cam[0]) / z * v.proj[0] * 0.5 + 0.5) * w, y: (0.5 - dot(r, v.cam[1]) / z * v.proj[1] * 0.5) * h }; }
  rig.lens(was[0], was[1]); [, , rig.lift, rig.side, rig.zoom, rig.fly] = was; setCanvas(); done(c);
}
// compile and upload before the first frame is due
function warm() { try { const v = rig.update(0, st, jd); void v; } catch { /* not yet */ } }

function begin() {
  const h = new URLSearchParams(location.hash.slice(1)), here = FOLDER || embed ? '' : PAGES[(location.origin + location.pathname).slice(HOME.length + 1).replace(/\/$/, '')];
  if (here && !h.get('to') && !(h.get('z') && here.startsWith('light:'))) h.set('to', here.replace(/^light:[~+]?/, ''));
  const [day, hour] = (h.get('on') || '').split('T'), on = Born.parse(day), at = (h.get('at') || '').split(',').map(Number);
  if (on && /^\d\d:\d\d$/.test(hour)) on.setTime(Date.parse(`${day}T${hour}:00Z`) || +on);
  if (at.length === 2 && at.every(Number.isFinite)) { Object.assign(place, { lat: clamp(at[0], -90, 90), lon: at[1], known: false }); stand = at.join(','); }
  if (on) { offset = jdOf(+on) - now(); loadYear(jdOf(+on)).catch(() => {}); }
  rig.dyaw = 0.021;
  later(() => fetchRest().then(() => 0, () => setTimeout(() => fetchRest().catch(() => {}), 4000)));
  if (drift) body.classList.add('drift');
  const birth = Born.parse(h.get('born')), life = (h.get('lived') || '').split('/').map(Born.parse), who = (h.get('for') || '').slice(0, 40);
  if (birth || (life[0] && life[1])) { rig.zoom = 6.95; Born.load().then(() => setTimeout(() => showBorn(birth ? { birth, who } : { birth: life[0], end: life[1], who }), 1700)); }
  else if (h.get('to') || h.get('z')) {
    const z = clamp(+h.get('z') || 0, 0, ZMAX), yaw = +h.get('y') || 0, pitch = clamp(+h.get('p') || 0, -1.5, 1.5);
    Promise.all([Born.load(), getTracks()]).then(() => { const t = targets().find((t) => t.id === h.get('to')); body.classList.remove('early'); rig.dyaw = 0.015; const set = { time: 6 }; if (t && !t.home && !t.zoom) rig.flyTo(t, z || t.z, st, set); else rig.flyTo(null, z || (t && t.zoom) || 6.86, st, set); const f = rig.fly; if (z) { f.y1 = yaw; f.p1 = pitch; } });
  } else if (still) { body.classList.remove('early'); $('play').hidden = false; $('play').textContent = 'Pull away'; }
  else play();
  setTimeout(count, 2500);
}
function count() { if (location.hostname !== 'draconitic.com' || embed) return; for (const src of ['https://www.googletagmanager.com/gtag/js?id=G-28FS0FH5CG', '/google-analytics.js?v=20260713-site']) { const s = document.createElement('script'); s.src = src; s.async = false; document.head.append(s); } }

canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
canvas.addEventListener('webglcontextrestored', () => { scene = createScene(gl, { low }); dress(scene); });
$('home').onclick = () => embed ? window.open(HOME, '_blank') : goHome(); $('find').onclick = openFind; $('about').onclick = openAbout; $('send').onclick = sendView; $('birth').onclick = () => askBirth(false); $('play').onclick = play;
addEventListener('hashchange', () => location.reload());
if (!still) body.classList.add('early');
if (drift && navigator.wakeLock) { const w = () => navigator.wakeLock.request('screen').catch(() => {}); w(); document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && w()); }
requestAnimationFrame(tick);
window.pantheon = { rig, savePrint, savePicture, moreBorn, get born() { return born; }, Born, FACTS, targets, showBorn, get st() { return st; }, get scene() { return scene; }, go: (id) => go(targets().find((t) => t.id === id)), hold, play, at: (t) => { reel = REEL(); reelT = t; playing = false; rig.fly = null; rig.zoom = reelAt(t); }, info: () => ({ T, scale, playing, reelT, zoom: rig.zoom, w: canvas.width, h: canvas.height }) };
