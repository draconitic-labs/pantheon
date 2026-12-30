// Tiny headless Chrome driver. import { open } from './cdp.mjs'
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
export async function open({ w = 1280, h = 800, dpr = 1, mobile = false, url, args = [], net = null, cpu = 0, soft = false, port = 9300 + Math.floor(Math.random() * 500) } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'pantheon-'));
  const gpu = soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'];
  const p = spawn('google-chrome', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, `--window-size=${w},${h}`,
    '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', ...gpu, ...args, 'about:blank'], { stdio: 'ignore', env: { ...process.env, DISPLAY: '', WAYLAND_DISPLAY: '' } });
  let tab;
  for (let i = 0; i < 80 && !tab; i++) { await new Promise(r => setTimeout(r, 150)); try { tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch {} }
  if (!tab) { p.kill(); throw new Error('no chrome'); }
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let id = 0; const wait = new Map(); const logs = []; const subs = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { const f = wait.get(m.id); wait.delete(m.id); m.error ? f[1](new Error(JSON.stringify(m.error))) : f[0](m.result); }
    else { if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description).join(' ')); if (m.method === 'Runtime.exceptionThrown') logs.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)); if (m.method === 'Log.entryAdded') logs.push('log: ' + m.params.entry.text + ' ' + (m.params.entry.url || '')); subs.forEach(f => f(m)); } };
  const send = (method, params = {}) => new Promise((a, b) => { const i = ++id; wait.set(i, [a, b]); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile });
  if (mobile) { await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' }); }
  if (net) await send('Network.emulateNetworkConditions', { offline: false, latency: net.ms, downloadThroughput: net.mbps * 125000, uploadThroughput: 1e6 });
  if (cpu) await send('Emulation.setCPUThrottlingRate', { rate: cpu });
  const page = {
    send, logs, on: (f) => subs.push(f),
    goto: (u) => send('Page.navigate', { url: u }),
    eval: async (js) => { const r = await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; },
    shot: async (file, { q = 88 } = {}) => { const r = await send('Page.captureScreenshot', { format: file.endsWith('png') ? 'png' : 'jpeg', ...(file.endsWith('png') ? {} : { quality: q }) }); writeFileSync(file, Buffer.from(r.data, 'base64')); return file; },
    sleep: (ms) => new Promise(r => setTimeout(r, ms)),
    until: async (js, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await page.eval(js)) return Date.now() - t0; } catch {} await page.sleep(100); } return -1; },
    tap: async (x, y) => { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await page.sleep(50); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); },
    click: async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); },
    wheel: (x, y, dy) => send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy }),
    close: async () => { try { ws.close(); } catch {} p.kill(); await new Promise(r => setTimeout(r, 900)); try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} },
  };
  if (url) await page.goto(url);
  return page;
}
