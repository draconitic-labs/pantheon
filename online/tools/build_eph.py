#!/usr/bin/env python3
"""Samples the native backend's /api/states (JPL kernels) every 4 days into one small file per year.

usage: build_eph.py http://127.0.0.1:8093 OUT_DIR [first_year last_year]
File: for each epoch, for each body in index.json order, 6 x float32 (m, m/day). Moons are relative
to their planet. Also writes the spacecraft tracks, thinned.
"""
import array, http.client, json, sys
from pathlib import Path
from urllib.parse import urlparse

base, out = urlparse(sys.argv[1]), Path(sys.argv[2])
y0, y1 = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (1900, 2100)
(out / 'eph').mkdir(parents=True, exist_ok=True)


def get(path):
    c = http.client.HTTPConnection(base.hostname, base.port, timeout=30)
    c.request('GET', path)
    return json.loads(c.getresponse().read())


def jd(y):
    a = y - 1
    return 1721425.5 + 365 * a + a // 4 - a // 100 + a // 400


s = get(f'/api/states?jd={jd(2027)}')
bodies = [b['name'] for b in s['bodies'] if b['src'] == 'spice']
moons = [m['name'] for m in s['moons'] if m['src'] == 'spice']
STEP = 4
index = {'step': STEP, 'first': y0, 'last': y1, 'bodies': bodies, 'moons': moons, 'start': {}}
for y in range(y0, y1 + 1):
    start, end = jd(y) - 2, jd(y + 1) + 2
    a, t = array.array('f'), start
    while t <= end + STEP:
        s = get(f'/api/states?jd={t}')
        b = {x['name']: x for x in s['bodies']}
        m = {x['name']: x for x in s['moons']}
        for n in bodies:
            assert b[n]['src'] == 'spice', (y, n)
            a.extend(b[n]['pos'] + b[n]['vel'])
        for n in moons:
            assert m[n]['src'] == 'spice', (y, n)
            a.extend(m[n]['pos'] + m[n]['vel'])
        t += STEP
    (out / 'eph' / f'{y}.bin').write_bytes(a.tobytes())
del index['start']
(out / 'eph' / 'index.json').write_text(json.dumps(index, separators=(',', ':')))

tracks = []
for t in get('/api/tracks'):
    sm = t['samples']
    keep = [sm[0]]
    for i in range(1, len(sm) - 1):
        # drop a sample when the straight line past it is good to a few hundredths of a percent
        p, q, r = keep[-1], sm[i], sm[i + 1]
        f = (q[0] - p[0]) / (r[0] - p[0])
        err = max(abs(p[k] + (r[k] - p[k]) * f - q[k]) for k in (1, 2, 3))
        if err > 0.0004 * max(1.5e11, sum(q[k] ** 2 for k in (1, 2, 3)) ** 0.5):
            keep.append(q)
    keep.append(sm[-1])
    tracks.append({'name': t['name'], 'note': t.get('note'), 'samples': [[round(k[0], 2)] + [float(f'{v:.6g}') for v in k[1:4]] for k in keep]})
    print(t['name'], len(sm), '->', len(keep))
(out / 'tracks.json').write_text(json.dumps(tracks, separators=(',', ':')))
print(len(bodies), bodies, len(moons), moons)
