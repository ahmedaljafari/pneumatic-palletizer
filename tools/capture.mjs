// Renders the simulation frame by frame in headless Edge or Chrome, independent of real time.
// CAPTURE_SETUP may hold JavaScript that runs before the start; c is the simulation (see api in sim/app.mjs).
//   node tools/capture.mjs <output folder> [seconds to skip] [seconds] [frames per second] [playback speed] [width] [height]
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [out, skip = 20, seconds = 12, fps = 15, speed = 2.5, width = 800, height = 480] = process.argv.slice(2);
if (!out) throw new Error('usage: node tools/capture.mjs <output folder> ...');
mkdirSync(out, { recursive: true });
const browser = [process.env.BROWSER_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => p && existsSync(p));
if (!browser) throw new Error('set BROWSER_PATH to Edge or Chrome');

const driver = `<script>(async () => {
  const c = window.cell, n = Math.round(${seconds} * ${fps});
  c.canvas.width = ${width}; c.canvas.height = ${height};
  ${process.env.CAPTURE_SETUP ?? ''}
  c.press('I_Start');
  let t = 0; const until = (s) => { while (t < s) { c.scan(); t += .02; } };
  for (let i = 0; i < n; i++) {
    until(${skip} + i * ${speed} / ${fps}); c.draw();
    await fetch('/frame/' + i, { method: 'POST', body: await new Promise((r) => c.canvas.toBlob(r, 'image/png')) });
  }
  await fetch('/done', { method: 'POST' });
})().catch((e) => fetch('/error', { method: 'POST', body: String(e.stack) }));</script>`;
const page = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8').replace('</body>', () => driver + '</body>');

const profile = mkdtempSync(join(tmpdir(), 'capture-'));
let child, frames = 0;
const finish = (code) => { child?.kill(); server.close(); server.closeAllConnections(); setTimeout(() => { try { rmSync(profile, { recursive: true, force: true }); } catch {} process.exit(code); }, 800); };
const server = createServer((req, res) => {
  if (req.method === 'GET') { res.setHeader('content-type', 'text/html'); res.end(req.url.startsWith('/?capture') ? page : ''); return; }
  const parts = [];
  req.on('data', (d) => parts.push(d)).on('end', () => {
    res.end();
    const body = Buffer.concat(parts);
    if (req.url.startsWith('/frame/')) { writeFileSync(join(out, req.url.slice(7).padStart(4, '0') + '.png'), body); frames++; }
    else if (req.url === '/error') { console.error(body.toString()); finish(1); }
    else { console.log(`${frames} frames written to ${out}`); finish(0); }
  });
});
server.listen(0, '127.0.0.1', () => {
  child = spawn(browser, ['--headless=new', `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1000,700', `http://127.0.0.1:${server.address().port}/?capture`], { stdio: 'ignore' });
});
setTimeout(() => { console.error('timeout'); finish(1); }, 110e3);
