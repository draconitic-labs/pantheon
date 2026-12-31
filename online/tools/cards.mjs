// node cards.mjs URL PUBLIC_DIR [new]   photographs every place and birthday star that has an address of its own, and lists
// them in src/pages.json. URL is a running copy of the page. "new" takes only the pictures that are missing.
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { open } from './cdp.mjs';
const [url, out, only] = process.argv.slice(2), here = dirname(fileURLToPath(import.meta.url));
const lit = (v) => JSON.stringify(v).replace(/[<>\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));   // a value, written as code
const slug = (t) => t.replace(/^The /, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const p = await open({ w: 1200, h: 630, dpr: 1, url: url + '?full#to=Moon' });
await p.until('window.pantheon && pantheon.Born.catalog() && pantheon.targets().length > 300 && pantheon.info().T > 14', 90000);
const FACE = `body::after,header,#ruler,#next,#acts,#toast{display:none!important}#words:not(.card){display:none!important}#words{left:64px!important;bottom:58px!important;max-width:620px!important}#far{font-size:27px!important}#when{font-size:80px!important;line-height:1.05!important}#what{font-size:27px!important;line-height:1.35!important}#tags button{font-size:22px!important}`;
await p.eval(`(()=>{const s=new CSSStyleSheet(); s.replaceSync(${lit(FACE)}); document.adoptedStyleSheets=[s]; const w=document.getElementById('words').cloneNode(true); w.className='card'; document.body.append(w); })()`);
const jump = (js) => p.eval(`(()=>{${js}; const r=pantheon.rig, f=r.fly; if (f) { r.fly=null; r.focus=f.to; r.zoom=f.z1; } r.yaw=r.pitch=r.dyaw=0; })()`);
const pages = {}, say = (far, big, what) => p.eval(`for (const [i,t] of Object.entries(${lit({ far, when: big, what })})) { const e=document.querySelector('.card #'+i); e.textContent=t; e.style.opacity=1 }`);
const shoot = async (key, words, wait) => { const f = join(out, key, 'card.jpg'); if (only && existsSync(f)) return; mkdirSync(dirname(f), { recursive: true }); await wait(); await say(...words); await p.sleep(60); await p.shot(f, { q: 84 }); };

const places = JSON.parse(await p.eval(`JSON.stringify(pantheon.targets().filter(t=>!t.star&&!t.home&&t.sub!=='galaxies'&&(t.sub!=='galaxy'||/Andromeda|Triangulum|Magellanic/.test(t.id))).map(t=>({id:t.id,sub:t.sub||''})))`));
for (const { id } of places) {
  const key = slug(id);
  await jump(`pantheon.go(${lit(id)}); pantheon.rig.side = 0.34; pantheon.rig.lift = 0.02`);
  await p.sleep(only && existsSync(join(out, key, 'card.jpg')) ? 400 : 1800);
  const [far, when, what] = JSON.parse(await p.eval(`JSON.stringify(['far','when','what'].map(i=>document.getElementById(i).textContent))`));
  const fact = JSON.parse(await p.eval(`JSON.stringify(pantheon.FACTS[${lit(id)}]||'')`)), text = fact || (/^From/.test(far) ? `${far} ${when}.` : what);
  pages[key] = { of: id, title: id, text };
  await shoot(key, ['', id, text], async () => {});
}
const stars = JSON.parse(await p.eval(`(()=>{const m={},now=Date.now(),B=pantheon.Born;for(let d=1590;d<365.25*119;d+=4){const a=B.reach(now-d*864e5),s=a.star||a.last;if(!m[s.name]||a.star&&Math.abs(a.age-s.ly)<Math.abs(m[s.name][1]-s.ly))m[s.name]=[d,a.age,s.ly]}return JSON.stringify(m)})()`));
const FAR = 'Light from the day somebody was born', ASK = 'How far has yours got?';
const light = async (key, of, title, birth, end, big, far) => {
  pages[key] = { of, title, text: end ? 'Light leaves, and keeps going.' : 'It left Earth the day somebody was born. ' + ASK };
  await shoot(key, [far || FAR, big, ''], async () => { await jump(`pantheon.showBorn({birth:new Date(${birth}),end:${end ? `new Date(${end})` : 'null'},who:''})`); await p.until('pantheon.born.k >= 1', 9000); await p.sleep(250); });
};
const now = Date.now(), day = 864e5;
await light('light/setting-out', 'light:~', 'This light has just set out', now - 300 * day, 0, 'has just set out');
await light('light/still-on-its-way', 'light:+', 'Still on its way', now - 95 * 365.25 * day, now - 7 * 365.25 * day, 'is still on its way', 'The light of a life');
for (const [name, [d]] of Object.entries(stars)) await light('light/' + slug(name), 'light:' + name, `This light is reaching ${name}`, now - d * day, 0, `is reaching ${name}`);
writeFileSync(join(here, '../src/pages.json'), '{\n' + Object.entries(pages).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n');
console.log(Object.keys(pages).length, 'pages', p.logs.filter((l) => /EXC|error/i.test(l)).slice(0, 3).join('\n')); await p.close();
