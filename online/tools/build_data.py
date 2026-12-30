#!/usr/bin/env python3
"""Packs the catalogues the web version loads into small binary files and pictures.

usage: build_data.py RAW_DIR ASSETS_DATA_DIR OUT_DIR

RAW_DIR holds hyg_v44.csv.gz (HYG 4.4), 2mrs.xml (HEASARC table twomassrsc), desi.csv (DESI DR1
zpix sample), wmap_ilc.fits (WMAP 9-year ILC), exo_ps.csv (NASA Exoplanet Archive pscomppars) and
mw_PIA10748~orig.jpg (NASA/JPL-Caltech/R. Hurt). Everything is written in heliocentric ecliptic J2000.
"""
import base64, csv, gzip, io, json, math, re, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageChops, ImageFilter

RAW, ASSETS, OUT = map(Path, sys.argv[1:4])
OUT.mkdir(parents=True, exist_ok=True)
(OUT / 'maps').mkdir(exist_ok=True)
Image.MAX_IMAGE_PIXELS = None
EPS = math.radians(23.4392911)


def ecl(ra, dec):
    a, d = np.radians(ra), np.radians(dec)
    x, y, z = np.cos(d) * np.cos(a), np.cos(d) * np.sin(a), np.sin(d)
    return np.stack([x, math.cos(EPS) * y + math.sin(EPS) * z, -math.sin(EPS) * y + math.cos(EPS) * z], -1)


# ---- stars: 9 bytes each, brightest first ------------------------------------------------------
GREEK = dict(Alp='Alpha', Bet='Beta', Gam='Gamma', Del='Delta', Eps='Epsilon', Zet='Zeta', Eta='Eta', The='Theta', Iot='Iota', Kap='Kappa',
             Lam='Lambda', Mu='Mu', Nu='Nu', Xi='Xi', Omi='Omicron', Pi='Pi', Rho='Rho', Sig='Sigma', Tau='Tau', Ups='Upsilon', Phi='Phi',
             Chi='Chi', Psi='Psi', Ome='Omega')
SUP = str.maketrans('123456789', '¹²³⁴⁵⁶⁷⁸⁹')
CONS = {c.split(' ')[0]: [x.replace('_', ' ') for x in c.split(' ')[1:]] for c in (
    'And Andromedae Andromeda|Ant Antliae Antlia|Aps Apodis Apus|Aqr Aquarii Aquarius|Aql Aquilae Aquila|Ara Arae Ara|Ari '
    'Arietis Aries|Aur Aurigae Auriga|Boo Boötis Boötes|Cae Caeli Caelum|Cam Camelopardalis Camelopardalis|Cnc Cancri '
    'Cancer|CVn Canum_Venaticorum Canes_Venatici|CMa Canis_Majoris Canis_Major|CMi Canis_Minoris Canis_Minor|Cap Capricorni '
    'Capricornus|Car Carinae Carina|Cas Cassiopeiae Cassiopeia|Cen Centauri Centaurus|Cep Cephei Cepheus|Cet Ceti Cetus|Cha '
    'Chamaeleontis Chamaeleon|Cir Circini Circinus|Col Columbae Columba|Com Comae_Berenices Coma_Berenices|CrA '
    'Coronae_Australis Corona_Australis|CrB Coronae_Borealis Corona_Borealis|Crv Corvi Corvus|Crt Crateris Crater|Cru Crucis '
    'the_Southern_Cross|Cyg Cygni Cygnus|Del Delphini Delphinus|Dor Doradus Dorado|Dra Draconis Draco|Equ Equulei '
    'Equuleus|Eri Eridani Eridanus|For Fornacis Fornax|Gem Geminorum Gemini|Gru Gruis Grus|Her Herculis Hercules|Hor '
    'Horologii Horologium|Hya Hydrae Hydra|Hyi Hydri Hydrus|Ind Indi Indus|Lac Lacertae Lacerta|Leo Leonis Leo|LMi '
    'Leonis_Minoris Leo_Minor|Lep Leporis Lepus|Lib Librae Libra|Lup Lupi Lupus|Lyn Lyncis Lynx|Lyr Lyrae Lyra|Men Mensae '
    'Mensa|Mic Microscopii Microscopium|Mon Monocerotis Monoceros|Mus Muscae Musca|Nor Normae Norma|Oct Octantis Octans|Oph '
    'Ophiuchi Ophiuchus|Ori Orionis Orion|Pav Pavonis Pavo|Peg Pegasi Pegasus|Per Persei Perseus|Phe Phoenicis Phoenix|Pic '
    'Pictoris Pictor|Psc Piscium Pisces|PsA Piscis_Austrini Piscis_Austrinus|Pup Puppis Puppis|Pyx Pyxidis Pyxis|Ret Reticuli'
    ' Reticulum|Sge Sagittae Sagitta|Sgr Sagittarii Sagittarius|Sco Scorpii Scorpius|Scl Sculptoris Sculptor|Sct Scuti '
    'Scutum|Ser Serpentis Serpens|Sex Sextantis Sextans|Tau Tauri Taurus|Tel Telescopii Telescopium|Tri Trianguli '
    'Triangulum|TrA Trianguli_Australis Triangulum_Australe|Tuc Tucanae Tucana|UMa Ursae_Majoris Ursa_Major|UMi Ursae_Minoris'
    ' Ursa_Minor|Vel Velorum Vela|Vir Virginis Virgo|Vol Volantis Volans|Vul Vulpeculae Vulpecula').split('|')}


def star_name(r):
    if r['proper']:
        return r['proper']
    of = CONS.get(r['con'], [r['con']])[0]
    if r['bayer'] and r['con']:
        m = re.match(r'([A-Z][a-z]+)-?(\d?)', r['bayer'])
        if m and m[1] in GREEK:
            return f"{GREEK[m[1]]}{m[2].translate(SUP)} {of}"
    if r['flam'] and r['con']:
        return f"{r['flam']} {of}"
    if r['gl']:
        return re.sub(r'\s+', ' ', r['gl'].replace('Gl ', 'Gliese '))
    if r['hr']:
        return f"HR {r['hr']}"
    if r['hd']:
        return f"HD {r['hd']}"
    return f"HIP {r['hip']}" if r['hip'] else ''


def stars():
    exo_hip, exo_pos = {}, []
    for r in csv.DictReader(open(RAW / 'exo_ps.csv')):
        hip = re.sub(r'\D', '', (r['hip_name'] or '').split(' ')[1] if ' ' in (r['hip_name'] or '') else '')
        if hip:
            exo_hip.setdefault(hip, [r['hostname'], 0])[1] += 1
    rows = []
    for r in csv.DictReader(io.TextIOWrapper(gzip.open(RAW / 'hyg_v44.csv.gz'), 'utf-8')):
        if r['id'] == '0':
            continue
        d, m = float(r['dist']), float(r['mag'])
        if d <= 0 or not (m < 6.5 or d < 40):
            continue
        known = d < 90000
        rows.append((m, r, d if known else 900.0, known))
    rows.sort(key=lambda t: t[0])
    n = len(rows)
    u = ecl(np.array([float(r['ra']) * 15 for _, r, _, _ in rows]), np.array([float(r['dec']) for _, r, _, _ in rows]))
    # octahedral direction, 2 x int16
    p = u / np.abs(u).sum(-1, keepdims=True)
    ox, oy = p[:, 0].copy(), p[:, 1].copy()
    neg = p[:, 2] < 0
    ax = (1 - np.abs(p[:, 1])) * np.where(p[:, 0] >= 0, 1, -1)
    ay = (1 - np.abs(p[:, 0])) * np.where(p[:, 1] >= 0, 1, -1)
    ox[neg], oy[neg] = ax[neg], ay[neg]
    dist = np.array([d for _, _, d, _ in rows])
    mag = np.array([m for m, _, _, _ in rows])
    ci = np.array([float(r['ci'] or 0.7) for _, r, _, _ in rows])
    absm = mag - 5 * np.log10(dist / 10)
    buf = struct.pack('<I', n)
    buf += np.round(ox * 32767).astype('<i2').tobytes() + np.round(oy * 32767).astype('<i2').tobytes()
    buf += np.round(np.log(dist) / math.log(5000) * 65535).clip(0, 65535).astype('<u2').tobytes()
    buf += np.round(absm * 100).astype('<i2').tobytes()
    buf += np.round((ci + 0.5) / 3.0 * 255).clip(0, 255).astype('u1').tobytes()
    (OUT / 'stars.bin').write_bytes(buf)
    names = []
    planets = {}
    for i, (_, r, _, known) in enumerate(rows):
        names.append(star_name(r) if known else '')
        if r['hip'] in exo_hip:
            planets[i] = exo_hip[r['hip']]
    con = [r['con'] for _, r, _, _ in rows]
    cons = sorted(set(con))
    (OUT / 'names.json').write_text(json.dumps({'names': names, 'cons': [CONS.get(c, ['', c])[1] for c in cons], 'con': [cons.index(c) for c in con],
                                                'proper': [i for i, (_, r, _, _) in enumerate(rows) if r['proper']],
                                                'mag': [round(m, 1) for m, *_ in rows if m < 6.5], 'planets': planets}, ensure_ascii=False, separators=(',', ':')))
    print('stars', n, 'with planets', len(planets), 'unknown distance', sum(not k for *_, k in rows))


# ---- galaxies ----------------------------------------------------------------------------------
C, H0, OM = 299792.458, 67.7, 0.31
ZG = np.linspace(0, 8, 8001)
CD = np.concatenate([[0], np.cumsum((1 / np.sqrt(OM * (1 + (ZG[1:] + ZG[:-1]) / 2) ** 3 + 1 - OM)) * np.diff(ZG))]) * C / H0


def comoving(z):
    return np.interp(z, ZG, CD)


def votable(path):
    t = path.read_text()
    fields = re.findall(r'<FIELD[^>]*datatype="(\w+)"[^>]*name="(\w+)"', t)
    raw = base64.b64decode(re.search(r'<STREAM[^>]*>(.*?)</STREAM>', t, re.S)[1])
    out, o = [], 0
    size = {'double': ('>d', 8), 'float': ('>f', 4), 'int': ('>i', 4), 'short': ('>h', 2), 'long': ('>q', 8)}
    while o < len(raw):
        row = {}
        for dt, name in fields:
            if dt == 'char':
                k = struct.unpack_from('>I', raw, o)[0]
                row[name] = raw[o + 4:o + 4 + k].decode('latin1')
                o += 4 + k
            else:
                f, s = size[dt]
                row[name] = struct.unpack_from(f, raw, o)[0]
                o += s
        out.append(row)
    return out


def near():
    rows = [r for r in votable(RAW / '2mrs.xml') if r['radial_velocity'] == r['radial_velocity']]
    ra, dec = np.array([r['ra'] for r in rows]), np.array([r['dec'] for r in rows])
    v, k = np.array([float(r['radial_velocity']) for r in rows]), np.array([r['ks_mag_0_tot'] for r in rows])
    # heliocentric -> Local Group frame (Karachentsev & Makarov 1996)
    gl = icrs_to_gal(ra, dec)
    l, b = gl
    vl = v + 316 * (np.cos(b) * np.cos(math.radians(-4)) * np.cos(l - math.radians(93)) + np.sin(b) * math.sin(math.radians(-4)))
    ok = (vl > 250) & (vl < 32000)
    ra, dec, vl, k = ra[ok], dec[ok], vl[ok], k[ok]
    u = ecl(ra, dec)
    d = comoving(vl / C)
    # Galaxies in one cluster move at up to a few thousand km/s, which smears it into a spike that
    # points at us. Friends-of-friends finds the clusters; members take the cluster's mean
    # distance, spread by as much as they spread across the sky.
    order = np.argsort(d)
    u, d, k, vl = u[order], d[order], k[order], vl[order]
    n = len(d)
    parent = np.arange(n)

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    for i in range(n):
        j = np.arange(i + 1, min(n, i + 6000))
        j = j[np.abs(vl[j] - vl[i]) < 380]
        if not len(j):
            continue
        dm = (d[i] + d[j]) / 2
        link = 0.42 * np.minimum((dm / 40) ** 0.45, 3.2)     # Mpc, looser where the survey thins
        cosang = u[j] @ u[i]
        near_ = cosang > np.cos(np.minimum(link / dm, 0.2))
        for q in j[near_]:
            a, c = find(i), find(q)
            if a != c:
                parent[c] = a
    root = np.array([find(i) for i in range(n)])
    rng = np.random.default_rng(7)
    out = d.copy()
    big = 0
    for g in np.unique(root):
        m = np.where(root == g)[0]
        if len(m) < 4:
            continue
        big += 1
        c = np.median(d[m])
        mean = u[m].mean(0)
        mean /= np.linalg.norm(mean)
        r = np.sqrt(np.mean(1 - np.clip(u[m] @ mean, -1, 1)) * 2) * c
        out[m] = c + np.clip(rng.normal(0, 0.72 * r, len(m)), -2.2 * r, 2.2 * r)
    p = u * out[:, None]
    absk = k - 5 * np.log10(np.maximum(out, 1)) - 25
    size = np.clip((-19 - absk) / 7.5, 0, 1)
    warm = np.isin(root, [g for g in np.unique(root) if (root == g).sum() >= 12])
    write_gal('near.bin', p, 420.0, size, warm.astype(float), rng)
    print('2MRS', n, 'groups', big, 'median Mpc', np.median(out), 'max', out.max())


def icrs_to_gal(ra, dec):
    a, d = np.radians(ra), np.radians(dec)
    agp, dgp, lcp = math.radians(192.85948), math.radians(27.12825), math.radians(122.93192)
    b = np.arcsin(np.sin(d) * math.sin(dgp) + np.cos(d) * math.cos(dgp) * np.cos(a - agp))
    l = lcp - np.arctan2(np.cos(d) * np.sin(a - agp), np.sin(d) * math.cos(dgp) - np.cos(d) * math.sin(dgp) * np.cos(a - agp))
    return l, b


def write_gal(name, p, half, size, tone, rng):
    order = rng.permutation(len(p))      # shuffled, so a phone can draw the first half
    p, size, tone = p[order], size[order], tone[order]
    q = np.round(p / half * 32767).clip(-32767, 32767).astype('<i2')
    buf = struct.pack('<If', len(p), half) + q[:, 0].tobytes() + q[:, 1].tobytes() + q[:, 2].tobytes()
    buf += np.round(size * 255).astype('u1').tobytes() + np.round(tone.clip(0, 1) * 255).astype('u1').tobytes()
    (OUT / name).write_bytes(buf)


def far(limit=130000):
    a = np.genfromtxt(RAW / 'desi.csv', delimiter=',', skip_header=1, dtype=None, encoding='utf-8',
                      names=('ra', 'dec', 'z', 't'))
    a = a[(a['z'] > 0.03) & (a['z'] < 4.5)]
    rng = np.random.default_rng(11)
    qso = a['t'] == 'QSO'
    # quasars are rarer and reach furthest: keep them all, thin the galaxies to fit
    gal = np.where(~qso)[0]
    keep = np.concatenate([np.where(qso)[0], rng.choice(gal, limit - qso.sum(), replace=False)])
    a, qso = a[keep], qso[keep]
    d = comoving(a['z'])
    p = ecl(a['ra'], a['dec']) * d[:, None]
    write_gal('far.bin', p, 9000.0, np.where(qso, 1.0, 0.35), np.where(qso, 0.0, np.clip(a['z'] / 1.6, 0.12, 1)), rng)
    print('DESI', len(a), 'quasars', qso.sum(), 'max Mpc', d.max())


# ---- the oldest light --------------------------------------------------------------------------
def nest2ang(nside, pix):
    order = int(math.log2(nside))
    npface = nside * nside
    face, ip = pix // npface, pix % npface
    ix = np.zeros_like(pix)
    iy = np.zeros_like(pix)
    for k in range(order):
        ix |= ((ip >> (2 * k)) & 1) << k
        iy |= ((ip >> (2 * k + 1)) & 1) << k
    jrll = np.array([2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4])
    jpll = np.array([1, 3, 5, 7, 0, 2, 4, 6, 1, 3, 5, 7])
    jr = jrll[face] * nside - ix - iy - 1
    nr = np.full_like(jr, nside)
    z = (2 * nside - jr) * (2 / (3 * nside))
    kshift = (jr - nside) & 1
    n_, s_ = jr < nside, jr > 3 * nside
    nr[n_] = jr[n_]
    z = np.where(n_, 1 - nr * nr / (3 * npface), z)
    nr[s_] = 4 * nside - jr[s_]
    z = np.where(s_, -1 + nr * nr / (3 * npface), z)
    kshift = np.where(n_ | s_, 0, kshift)
    jp = (jpll[face] * nr + ix - iy + 1 + kshift) // 2
    jp = np.where(jp > 4 * nside, jp - 4 * nside, jp)
    jp = np.where(jp < 1, jp + 4 * nside, jp)
    phi = (jp - (kshift + 1) * 0.5) * (math.pi / 2 / nr)
    return z, phi


def oldest():
    raw = (RAW / 'wmap_ilc.fits').read_bytes()
    o, heads = 0, []
    while o < len(raw):
        cards = {}
        while True:
            block = raw[o:o + 2880].decode('ascii', 'replace')
            o += 2880
            for i in range(0, 2880, 80):
                c = block[i:i + 80]
                if '=' in c[:10]:
                    cards[c[:8].strip()] = c[10:].split('/')[0].strip().strip("'").strip()
            if re.search(r'(^|.{80})*END {77}', block) or 'END' + ' ' * 77 in block:
                break
        heads.append(cards)
        if int(cards.get('NAXIS', 0)) == 2 and 'TFIELDS' in cards:
            row, n = int(cards['NAXIS1']), int(cards['NAXIS2'])
            data = np.frombuffer(raw, dtype='>f4', count=row // 4 * n, offset=o).reshape(n, row // 4)
            break
        size = 1
        for k in range(1, int(cards.get('NAXIS', 0)) + 1):
            size *= int(cards[f'NAXIS{k}'])
        if int(cards.get('NAXIS', 0)):
            o += (abs(int(cards['BITPIX'])) // 8 * size + 2879) // 2880 * 2880
    t = data[:, 0].astype(float)
    nside = int(math.isqrt(len(t) // 12))
    assert heads[-1].get('ORDERING', '').upper().startswith('NEST'), heads[-1]
    z, phi = nest2ang(nside, np.arange(len(t)))
    W, H = 1024, 512
    x = (phi / (2 * math.pi) * W).astype(int) % W
    y = ((0.5 - np.arcsin(z.clip(-1, 1)) / math.pi) * H).astype(int).clip(0, H - 1)
    s, c = np.zeros((H, W)), np.zeros((H, W))
    np.add.at(s, (y, x), t)
    np.add.at(c, (y, x), 1)
    m = np.where(c > 0, s / np.maximum(c, 1), 0)
    for r in range(H):                    # near the poles a row holds fewer pixels than columns
        got = np.where(c[r] > 0)[0]
        if 0 < len(got) < W:
            m[r] = np.interp(np.arange(W), np.concatenate([got - W, got, got + W]), np.tile(m[r][got], 3))
    v = (m / (2.6 * np.std(t))).clip(-1, 1)
    stops = [(-1, (10, 22, 78)), (-0.55, (32, 84, 170)), (-0.18, (128, 178, 214)), (0.05, (244, 232, 206)),
             (0.32, (238, 178, 92)), (0.65, (206, 92, 38)), (1, (110, 22, 18))]
    img = np.stack([np.interp(v, [s[0] for s in stops], [s[1][k] for s in stops]) for k in range(3)], -1)
    Image.fromarray(img.astype('u1')).save(OUT / 'maps' / 'oldest-1k.webp', quality=86, method=6)
    print('WMAP nside', nside)


# ---- pictures ----------------------------------------------------------------------------------
def maps():
    tex = ASSETS / 'textures'
    jobs = {
        'earth-day': ('8k_earth_daymap.jpg', (1024, 2048, 4096)), 'earth-night': ('8k_earth_nightmap.jpg', (1024, 2048, 4096)),
        'earth-clouds': ('2k_earth_clouds.jpg', (1024, 2048)), 'moon': ('8k_moon.jpg', (512, 2048, 4096)),
        'mercury': ('8k_mercury.jpg', (2048,)), 'venus': ('4k_venus_atmosphere.jpg', (1024,)), 'mars': ('8k_mars.jpg', (2048, 4096)),
        'jupiter': ('8k_jupiter.jpg', (2048, 4096)), 'saturn': ('8k_saturn.jpg', (2048,)), 'uranus': ('2k_uranus.jpg', (1024,)),
        'neptune': ('2k_neptune.jpg', (1024,)), 'sun': ('8k_sun.jpg', (2048,))
    }
    for name, (src, sizes) in jobs.items():
        im = Image.open(tex / src).convert('RGB')
        for w in sizes:
            h = round(w * im.height / im.width)
            q = {512: 70, 1024: 72, 2048: 78, 4096: 80}[w]
            im.resize((w, h), Image.LANCZOS).save(OUT / 'maps' / f'{name}-{w // 1024 or "half"}k.webp'.replace('halfk', '0k'), quality=q, method=6)
    # the catalogue draws the stars, so the photograph keeps only what lies between them
    sky = Image.open(tex / 'eso_milkyway.jpg').convert('RGB').resize((4096, 2048), Image.LANCZOS)
    for size in (9, 7, 5):
        sky = ImageChops.darker(sky, sky.filter(ImageFilter.MedianFilter(size)))
    sky.resize((2048, 1024), Image.LANCZOS).save(OUT / 'maps' / 'sky-2k.webp', quality=88, method=6)
    ring = Image.open(tex / '8k_saturn_ring_alpha.png').convert('RGBA')
    ring.resize((4096, 4), Image.LANCZOS).save(OUT / 'maps' / 'saturn-ring.webp', quality=92, method=6)
    mw = Image.open(RAW / 'mw_PIA10748~orig.jpg').convert('RGB')
    mw.resize((1024, 1024), Image.LANCZOS).save(OUT / 'maps' / 'milkyway-1k.webp', quality=82, method=6)
    mw.resize((2048, 2048), Image.LANCZOS).save(OUT / 'maps' / 'milkyway-2k.webp', quality=80, method=6)


# name: file in RAW/moons, longitude at the middle of the map, how much of its colour to keep, tint for grey maps, mean brightness
MOONS = {
    'io': ('io.jpg', 0, 0.92, None, 0.34), 'europa': ('europa.jpg', 0, 0, ((0.50, 0.38, 0.29), (0.93, 0.90, 0.85)), 0.44),
    'ganymede': ('ganymede.jpg', 0, 0, ((0.30, 0.25, 0.21), (0.92, 0.90, 0.88)), 0.27), 'callisto': ('callisto.jpg', 0, 0, ((0.24, 0.19, 0.15), (0.90, 0.88, 0.86)), 0.16),
    'mimas': ('PIA18437.jpg', 180, 0.3, None, 0.36), 'enceladus': ('PIA18435.jpg', 180, 0.45, None, 0.52), 'tethys': ('PIA18439.jpg', 180, 0.3, None, 0.42),
    'dione': ('PIA18434.jpg', 180, 0.3, None, 0.38), 'rhea': ('PIA18438.jpg', 180, 0.3, None, 0.38), 'iapetus': ('PIA18436.jpg', 180, 0.7, None, 0.17),
    'triton': ('PIA18668.jpg', 0, 0.12, None, 0.42), 'pluto': ('PIA11707.jpg', 180, 0.8, None, 0.30), 'charon': ('PIA19866.jpg', 0, 0, ((0.30, 0.24, 0.21), (0.84, 0.82, 0.80)), 0.24),
}


def moons():
    for name, (src, mid, keep, tint, mean) in MOONS.items():
        im = Image.open(RAW / 'moons' / src).convert('RGB').resize((2048, 1024), Image.LANCZOS)
        a = np.asarray(im).astype('f4') / 255
        if mid:
            a = np.roll(a, 1024, 1)
        # black at the top or bottom of a map is ground no camera has seen: it gets the even shade of what lies beside it
        dark = np.asarray(im.convert('L').filter(ImageFilter.MedianFilter(5))) < 7
        dark = np.roll(dark, 1024, 1) if mid else dark
        gone = np.zeros_like(dark)
        for rows in (range(1024), range(1023, -1, -1)):
            run = np.ones(2048, bool)
            for y in rows:
                run &= dark[y]
                gone[y] |= run
                if not run.any():
                    break
        g = Image.fromarray((gone * 255).astype('u1')).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(5))
        soft = np.clip(np.asarray(g).astype('f4')[..., None] / 200, 0, 1)
        grey = a @ np.array([0.3, 0.6, 0.1], 'f4')
        if tint:
            lo, hi = np.percentile(grey[~gone], [1, 99.6])
            k = np.clip((grey - lo) / (hi - lo), 0, 1)[..., None]
            a = np.array(tint[0]) * (1 - k) + np.array(tint[1]) * k
        else:
            a = grey[..., None] * (1 - keep) + a * keep
        a = np.clip(a * (1 - soft) + a[~gone].mean(0) * 0.72 * soft, 0, 1) ** 2.2
        weight = np.cos(np.linspace(-np.pi / 2, np.pi / 2, 1024))[:, None]
        a *= mean / float(((a @ np.array([0.3, 0.6, 0.1])) * weight).sum() / (weight.sum() * 2048))
        a = np.where(a > 0.8, 0.8 + 0.2 * np.tanh((a - 0.8) / 0.2), a)
        out = Image.fromarray((np.clip(a, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype('u1'))
        for w in (1024, 2048):
            out.resize((w, w // 2), Image.LANCZOS).save(OUT / 'maps' / f'{name}-{w // 1024}k.webp', quality=74, method=6)


# ---- small worlds, time zones, planet systems ---------------------------------------------------
def minor():
    rows = []
    for f in ('mba.json', 'tno.json'):
        for r in json.load(open(RAW / f))['data']:
            try:
                name, (e, a, i, om, w, ma, ep, h) = r[0], map(float, r[1:9])
            except (TypeError, ValueError):
                continue
            if e >= 0.98 or a <= 0 or a > 700:
                continue
            n = 0.9856076686 / a ** 1.5
            rows.append((a, e, i, om, w, (ma + n * (2461406.5 - ep)) % 360, h))      # 2027-01-01
    rng = np.random.default_rng(3)
    r = np.array(rows)[rng.permutation(len(rows))]
    q = [np.log(r[:, 0]) / math.log(1000), r[:, 1], r[:, 2] / 180, r[:, 3] / 360, r[:, 4] / 360, r[:, 5] / 360]
    m = np.stack([np.round(np.clip(c, 0, 1) * 65535) for c in q], -1).astype('<u2')
    (OUT / 'minor.bin').write_bytes(m.tobytes())
    print('small worlds', len(r))


def places():
    zones, link = {}, {}
    def dms(s):
        sg = -1 if s[0] == '-' else 1
        s = s[1:]
        k = 2 if len(s) in (4, 6) else 3
        return round(sg * (int(s[:k]) + int(s[k:k + 2]) / 60), 1)
    for line in open('/usr/share/zoneinfo/zone.tab'):
        if line[0] == '#':
            continue
        c = line.rstrip('\n').split('\t')
        m = re.match(r'([+-]\d+)([+-]\d+)', c[1])
        zones[c[2]] = [dms(m[1]), dms(m[2])]
    for line in open('/usr/share/zoneinfo/tzdata.zi'):
        c = line.split()
        if c and c[0] == 'L' and c[2] not in zones and c[1] in zones and '/' in c[2]:
            zones[c[2]] = zones[c[1]]
    (OUT / 'places.json').write_text(json.dumps(zones, separators=(',', ':')))
    print('zones', len(zones))


def systems():
    d, seen = [], set()
    for r in csv.DictReader(open(RAW / 'exo_ps.csv')):
        if r['sy_dist'] and r['hostname'] not in seen:
            seen.add(r['hostname'])
            d.append(round(float(r['sy_dist']) * 3.261564, 1))
    d = sorted(x for x in d if x < 130)
    (OUT / 'systems.json').write_text(json.dumps(d, separators=(',', ':')))
    print('planet systems within 130 ly', len(d), 'within 40', sum(x < 40 for x in d))


if __name__ == '__main__':
    for w in sys.argv[4:] or ['stars', 'near', 'far', 'oldest', 'maps', 'moons', 'minor', 'places', 'systems']:
        globals()[w]()
