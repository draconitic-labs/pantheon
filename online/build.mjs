// node build.mjs OUT_DIR [FOLDER_DIR]   bundles src/ into OUT_DIR beside the packed data (tools/build_data.py, tools/build_eph.py)
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), out = process.argv[2];
const { build, transform } = await import(process.env.ESBUILD ? pathToFileURL(process.env.ESBUILD).href : 'esbuild');
mkdirSync(join(out, 'fonts'), { recursive: true });
const pages = JSON.parse(readFileSync(join(here, 'src/pages.json'), 'utf8'));   // addresses with a picture of their own: tools/cards.mjs
const places = readFileSync(join(out, 'data/places.json'), 'utf8');
const tidy = { name: 'glsl', setup(b) { b.onLoad({ filter: /shaders\.js$/ }, (a) => ({ contents: readFileSync(a.path, 'utf8').replace(/\/\/(?!-)[^\n`]*(?=\n)/g, '').replace(/\n\s+/g, '\n'), loader: 'js' })); } };
const run = (v, folder = false) => build({ entryPoints: [join(here, 'src/main.js')], bundle: true, minify: true, format: folder ? 'iife' : 'esm', target: 'es2021', write: false, legalComments: 'none', logOverride: { 'empty-import-meta': 'silent' }, define: { VERSION: JSON.stringify(v), PLACES: places, PAGES: JSON.stringify(Object.fromEntries(Object.entries(pages).map(([k, p]) => [k, p.of]))), FOLDER: String(folder) }, plugins: [tidy] });
const css = (await transform(readFileSync(join(here, 'src/pantheon.css'), 'utf8'), { loader: 'css', minify: true })).code;
const html = readFileSync(join(here, 'src/index.html'), 'utf8');
const hash = createHash('sha256').update((await run('')).outputFiles[0].text + css + html);
for (const f of ['stars.bin', 'near.bin', 'far.bin', 'names.json', 'maps/oldest-1k.webp']) hash.update(readFileSync(join(out, 'data', f)));
const v = hash.digest('hex').slice(0, 10);
writeFileSync(join(out, 'pantheon.js'), (await run(v)).outputFiles[0].text);
writeFileSync(join(out, 'pantheon.css'), css.replace(/(\.woff2)/g, `$1?v=${v}`));
writeFileSync(join(out, 'index.html'), html.replaceAll('%V%', v).replaceAll('%ROOT%', '/pantheon/'));
for (const f of ['icon.svg', 'icon-180.png', 'icon-512.png', 'card.jpg', 'pantheon.webmanifest']) if (existsSync(join(here, 'src', f))) copyFileSync(join(here, 'src', f), join(out, f));
mkdirSync(join(out, 'embed'), { recursive: true });
writeFileSync(join(out, 'embed/index.html'), html.replaceAll('%V%', v).replaceAll('%ROOT%', '/pantheon/').replace('<html ', '<html class="embed" '));

const stamp = (f) => createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 8);
const esc = (t) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
for (const [slug, p] of Object.entries(pages)) {
  const url = `https://draconitic.com/pantheon/${slug}`, light = p.of.startsWith('light:');
  mkdirSync(join(out, slug), { recursive: true });
  writeFileSync(join(out, slug, 'index.html'), html.replaceAll('%V%', v).replaceAll('%ROOT%', '/pantheon/')
    .replace(/<title>.*?<\/title>/, `<title>${esc(p.title)} | Pantheon</title>`).replace(/(name="description" content=")[^"]*/, `$1${esc(p.text)}`)
    .replace(/(og:title" content=")[^"]*/, `$1${esc(p.title)}`).replace(/(og:description" content=")[^"]*/, `$1${esc(p.text)}`)
    .replace(/(og:url" content=")[^"]*/, `$1${url}`).replace(/(og:image" content=")[^"]*/, `$1${url}/card.jpg?v=${stamp(join(out, slug, 'card.jpg'))}`)
    .replace(/(rel="canonical" href=")[^"]*/, `$1${light ? 'https://draconitic.com/pantheon/' : url}`));
}

// a copy that opens straight from a folder, with no server and no network
const folder = process.argv[3];
if (folder) {
  const f = (p) => join(folder, p), wrap = (p) => { mkdirSync(dirname(f(`data/${p}`)), { recursive: true }); writeFileSync(f(`data/${p}.js`), `(globalThis.PANTHEON||={})[${JSON.stringify(p)}]="${readFileSync(join(out, 'data', p)).toString('base64')}"`); };
  mkdirSync(f('fonts'), { recursive: true });
  for (const p of ['stars.bin', 'minor.bin', 'near.bin', 'far.bin', 'names.json', 'systems.json', 'tracks.json', 'eph/index.json']) wrap(p);
  for (let y = 1960; y <= 2050; y++) wrap(`eph/${y}.bin`);
  for (const m of readdirSync(join(out, 'data/maps'))) if (!/moon-4k/.test(m)) wrap(`maps/${m}`);
  for (const p of readdirSync(join(out, 'fonts'))) copyFileSync(join(out, 'fonts', p), f(`fonts/${p}`));
  writeFileSync(f('pantheon.js'), (await run('', true)).outputFiles[0].text);
  writeFileSync(f('pantheon.css'), css); copyFileSync(join(here, 'src/icon.svg'), f('icon.svg'));
  writeFileSync(f('index.html'), html.replace(/\n.*(preload|manifest|apple-touch|canonical|og:|twitter:).*/g, '').replaceAll('?v=%V%', '').replaceAll('%ROOT%', '').replace('type="module"', 'defer'));
}
console.log(v, readFileSync(join(out, 'pantheon.js')).length);
