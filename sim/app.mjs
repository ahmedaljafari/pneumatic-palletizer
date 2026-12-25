import { createMachine, ALARMS, MODES, CYCLE_MS } from './machine.mjs';
import { createRenderer } from './render.mjs';
import { createScene, BACKGROUND } from './scene.mjs';

export function startApp(sources) {
  const $ = (s) => document.querySelector(s);
  const canvas = $('#view');
  const m = createMachine(sources);
  const r = createRenderer(canvas);
  const scene = createScene(r, m);
  m.onScan = () => scene.step(CYCLE_MS / 1000);

  // Camera
  const cam = { yaw: .3, pitch: .38, dist: 7.6, target: [1.15, .85, -.25] };
  function view() {
    const wide = Math.min(1, canvas.width / canvas.height / 1.5);
    const d = cam.dist / wide, c = Math.cos(cam.pitch);
    return { target: cam.target, bg: BACKGROUND, eye: [cam.target[0] + d * c * Math.sin(cam.yaw), cam.target[1] + d * Math.sin(cam.pitch), cam.target[2] + d * c * Math.cos(cam.yaw)] };
  }
  const draw = () => { r.begin(); scene.draw(); r.end(view()); };
  const turn = (dx, dy) => { cam.yaw -= dx; cam.pitch = Math.max(.05, Math.min(1.45, cam.pitch + dy)); };
  const zoom = (k) => { cam.dist = Math.max(3, Math.min(14, cam.dist * k)); };
  const pointers = new Map();
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId); if (!p) return;
    const gap = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    const before = pointers.size === 2 && gap();
    if (pointers.size === 1) turn((e.clientX - p[0]) * .006, (e.clientY - p[1]) * .005);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (before) zoom(before / Math.max(1, gap()));
  });
  for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => pointers.delete(e.pointerId));
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * .001)); }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const k = { ArrowLeft: [.08, 0], ArrowRight: [-.08, 0], ArrowUp: [0, .06], ArrowDown: [0, -.06] }[e.key];
    if (k) turn(...k); else if (e.key === '+') zoom(.9); else if (e.key === '-') zoom(1.1); else return;
    e.preventDefault();
  });

  // Operator panel. A push button stays TRUE for at least five scans
  const hold = {};
  const press = (v) => { hold[v] = 5; m.set(v, true); };
  const scan = () => { m.scan(); for (const v in hold) if (--hold[v] <= 0) { m.set(v, false); delete hold[v]; } };
  $('#start').onclick = () => press('I_Start');
  $('#stop').onclick = () => press('I_Stop');
  $('#reset').onclick = () => press('I_Reset');
  $('#estop').onclick = () => { const ok = !m.get('I_EStopOK'); m.set('I_EStopOK', ok); $('#estop').setAttribute('aria-pressed', !ok); $('#estop').textContent = ok ? 'E-STOP' : 'Release E-STOP'; };
  for (const [id, v] of [['rows', 'iSetRows'], ['layers', 'iSetLayers'], ['batch', 'iSetBatch']]) {
    $('#' + id).value = m.get(v); $('#' + id).onchange = (e) => m.set(v, Number(e.target.value));
  }
  let speed = 1;
  for (const b of document.querySelectorAll('[data-speed]')) b.onclick = () => { speed = Number(b.dataset.speed); document.querySelectorAll('[data-speed]').forEach((x) => x.setAttribute('aria-pressed', x === b)); };
  for (const c of document.querySelectorAll('[data-fault]')) c.onchange = () => m.set(c.dataset.fault, c.checked);

  // Status. Step names come from the PLC constants
  const names = (prefix) => Object.fromEntries(Object.entries(m.plc.globals).filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [v, k.slice(prefix.length).replaceAll('_', ' ')]));
  const GS = names('GS_'), PS = names('PS_');
  const io = [];
  for (const [box, prefix] of [['#inputs', /^(I_|B_|S_)/], ['#outputs', /^Q_/]]) {
    for (const f of sources['GVL_IO.st'].matchAll(/^\s+(\w+)\s*:\s*(ARRAY)?/gm)) {
      if (!prefix.test(f[1])) continue;
      for (const i of f[2] ? [1, 2, 3, 4] : [0]) {
        const li = document.createElement('li'); li.textContent = i ? `${f[1]}[${i}]` : f[1]; $(box).append(li);
        io.push([li, i ? `${f[1]}[${i}]` : f[1]]);
      }
    }
  }
  const text = (id, t) => { const e = $(id); if (e.textContent !== String(t)) e.textContent = t; };
  function status() {
    const mode = m.get('iMode'), a = m.get('iAlarm'), p = 'PRG_Palletizer.fbPallet.';
    text('#mode', MODES[mode]); $('#mode').dataset.mode = MODES[mode];
    text('#message', a ? `Alarm ${a}: ${ALARMS[a]}. ${m.get('I_EStopOK') ? 'Clear the fault, then press Reset and Start.' : 'Release the E-STOP, then press Reset and Start.'}`
      : m.get('xBatchDone') && mode === 0 ? 'Batch complete.' : mode === 0 ? 'Press Start.' : mode === 2 ? 'Finishing the current row.' : 'Automatic cycle.');
    text('#gantry', GS[m.get('PRG_Palletizer.fbGantry.iStep')]); text('#pallet', PS[m.get(p + 'iState')]);
    text('#row', `${m.get(p + 'iRow')} / ${m.get('PRG_Palletizer.iRows')}`); text('#layer', `${m.get(p + 'iLayer')} / ${m.get('PRG_Palletizer.iLayers')}`);
    text('#placed', m.get('iRowsPlaced') * 5); text('#pallets', m.get('iPalletsDone'));
    for (const [li, v] of io) li.classList.toggle('on', m.get(v));
  }

  function resize() {
    const d = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * d), h = Math.round(canvas.clientHeight * d);
    if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; }
  }
  // Simulation time is independent of the frame rate
  let last, rest = 0;
  function frame(t) {
    rest += Math.min(100, t - (last ?? t)) * speed; last = t;
    while (rest >= CYCLE_MS) { scan(); rest -= CYCLE_MS; }
    resize(); draw(); status();
    requestAnimationFrame(frame);
  }
  const api = { m, cam, press, scan, draw, status, resize, canvas };
  if (!new URLSearchParams(location.search).has('capture')) requestAnimationFrame(frame);
  return api;
}
