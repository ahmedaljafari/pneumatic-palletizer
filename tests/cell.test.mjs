import test from 'node:test';
import assert from 'node:assert/strict';
import { createMachine } from '../sim/machine.mjs';
import { loadSources } from '../sim/load.mjs';

const sources = loadSources();
const GANTRY = 'PRG_Palletizer.fbGantry.iStep', PALLET = 'PRG_Palletizer.fbPallet.iState';

// Every test runs with these checks in every single scan
function cell({ rows = 4, layers = 2, batch = 0, external = false } = {}) {
  const m = createMachine(sources);
  m.set('iSetRows', rows); m.set('iSetLayers', layers); m.set('iSetBatch', batch);
  if (external) { m.set('xExtAxes', true); m.set('rExtX', 0.95); m.set('rExtZ', 1.3); m.scan(); }
  let x = m.get('PRG_Plant.rX'), q = m.get('PRG_Plant.rPallet'), step = m.get(GANTRY);
  m.onScan = () => {
    const at = `t = ${m.plc.time / 1000} s`;
    const nx = m.get('PRG_Plant.rX'), nq = m.get('PRG_Plant.rPallet'), z = m.get('PRG_Plant.rZ');
    const samePallet = Math.abs(nq - q) < 0.1;
    if (Math.abs(nx - x) > 1e-3) assert.ok(z > 1.44, `gantry moves with the lift down, ${at}`);
    if (samePallet && Math.abs(nq - q) > 1e-6) assert.ok(z > 1.44 || nx < 0.1, `pallet moves below the lowered gripper, ${at}`);
    assert.ok(!(m.get('Q_ToPlace') && m.get('Q_ToPick')), `gantry valve, ${at}`);
    assert.ok(!(m.get('Q_LiftUp') && m.get('Q_LiftDown')), `lift valve, ${at}`);
    assert.ok(!(m.get('Q_PalletFwd') && m.get('Q_PalletRev')), `pallet drive, ${at}`);
    assert.ok(m.get('Q_Stopper').filter(Boolean).length <= 1, `stoppers, ${at}`);
    if (m.get('iMode') === 3) assert.ok(!['Q_Belt', 'Q_ToPlace', 'Q_ToPick', 'Q_LiftUp', 'Q_LiftDown', 'Q_PalletFwd', 'Q_PalletRev'].some(m.get), `motion in alarm, ${at}`);
    const next = m.get(GANTRY);
    if (step === 30 && next === 40) assert.ok(m.get('S_Vacuum'), `lift starts without vacuum, ${at}`);
    x = nx; q = nq; step = next;
  };
  return m;
}
const start = (m) => m.press('I_Start');
const recover = (m) => { m.press('I_Reset'); assert.equal(m.get('iMode'), 0); start(m); assert.equal(m.get('iMode'), 1); };
const stack = (m) => m.get('PRG_Plant.aiStack').slice();
const full = (rows, layers) => [1, 2, 3, 4].map((r) => (r <= rows ? layers : 0));

for (let rows = 1; rows <= 4; rows++) for (let layers = 1; layers <= 3; layers++) {
  test(`recipe ${rows} rows x ${layers} layers`, () => {
    const m = cell({ rows, layers });
    start(m);
    m.until((c) => c.get(PALLET) === 30, 200);
    assert.deepEqual(stack(m), full(rows, layers));
    m.until((c) => c.get('iPalletsDone') === 1);
    assert.equal(m.get('iRowsPlaced') >= rows * layers, true);
    assert.equal(m.get('PRG_Plant.iDropped'), 0);
  });
}

test('recipe values out of range are limited', () => {
  const m = cell({ rows: 9, layers: 0 });
  start(m);
  m.until((c) => c.get(PALLET) === 30, 200);
  assert.deepEqual(stack(m), full(4, 1));
});

test('a recipe change waits for the next pallet', () => {
  const m = cell({ rows: 2, layers: 1 });
  start(m);
  m.until((c) => c.get('iRowsPlaced') === 1);
  m.set('iSetLayers', 2);
  m.until((c) => c.get(PALLET) === 30);
  assert.deepEqual(stack(m), full(2, 1));
  m.until((c) => c.get('iPalletsDone') === 1);
  m.until((c) => c.get(PALLET) === 30);
  assert.deepEqual(stack(m), full(2, 2));
});

test('batch: stops after the last pallet with empty cups and restarts', () => {
  const m = cell({ rows: 2, layers: 1, batch: 2 });
  start(m);
  m.until((c) => c.get('iMode') === 0, 200);
  assert.equal(m.get('iPalletsDone'), 2);
  assert.equal(m.get('Q_LampDone'), true);
  assert.equal(m.get('iRowsPlaced'), 4);
  assert.equal(m.get('PRG_Plant.xCarry'), false);
  start(m);
  assert.equal(m.get('iPalletsDone'), 0);
  assert.equal(m.get('Q_LampDone'), false);
  m.until((c) => c.get('iMode') === 0, 200);
  assert.equal(m.get('iPalletsDone'), 2);
});

test('stop finishes the row in progress', () => {
  const m = cell();
  start(m);
  m.until((c) => c.get(GANTRY) === 60);
  m.press('I_Stop');
  assert.equal(m.get('iMode'), 2);
  m.until((c) => c.get('iMode') === 0);
  assert.equal(m.get('iRowsPlaced'), 1);
  assert.equal(m.get('PRG_Plant.xCarry'), false);
  m.run(20);
  assert.equal(m.get('iRowsPlaced'), 1);
});

test('missing product is no alarm: the cell waits', () => {
  const m = cell();
  m.set('xFltNoBoxes', true);
  start(m);
  m.run(60);
  assert.equal(m.get('iMode'), 1);
  assert.equal(m.get('iRowsPlaced'), 0);
  m.set('xFltNoBoxes', false);
  m.until((c) => c.get('iRowsPlaced') === 1);
});

// Emergency stop in every gantry step: the row must stay on the cups and the pallet must be completed
for (const step of [0, 10, 20, 30, 40, 50, 60, 70, 80, 90]) {
  test(`emergency stop in gantry step ${step}`, () => {
    const m = cell({ rows: 2, layers: 1 });
    start(m);
    m.until((c) => c.get(GANTRY) === step);
    for (let i = 0; i < 8 && m.get(GANTRY) === step; i++) m.scan();
    const carried = m.get('PRG_Plant.xCarry');
    m.set('I_EStopOK', false);
    m.scan();
    assert.equal(m.get('iAlarm'), 1);
    m.run(10);
    if (carried && m.get(GANTRY) !== 80) assert.equal(m.get('PRG_Plant.xCarry'), true);
    m.press('I_Reset');
    assert.equal(m.get('iMode'), 3, 'no reset while the button is pressed');
    m.set('I_EStopOK', true);
    recover(m);
    m.until((c) => c.get(PALLET) === 30);
    assert.deepEqual(stack(m), full(2, 1));
    assert.equal(m.get('PRG_Plant.iDropped'), 0);
  });
}

for (const [name, fault, step, alarm] of [
  ['lift stuck while going down', 'xFltLift', 20, 2],
  ['lift stuck with a row', 'xFltLift', 40, 2],
  ['lift stuck above the pallet', 'xFltLift', 90, 2],
  ['gantry stuck with a row', 'xFltGantry', 60, 3],
  ['gantry stuck on the way back', 'xFltGantry', 0, 3],
  ['no vacuum at pick', 'xFltLeak', 20, 4],
]) {
  test(`${name}: alarm ${alarm}, then recovery`, () => {
    const m = cell({ rows: 2, layers: 1 });
    start(m);
    m.until((c) => c.get('iRowsPlaced') >= (step === 0 ? 1 : 0) && c.get(GANTRY) === step);
    m.set(fault, true);
    m.until((c) => c.get('iAlarm') !== 0, 15);
    assert.equal(m.get('iAlarm'), alarm);
    m.set(fault, false);
    recover(m);
    m.until((c) => c.get(PALLET) === 30);
    assert.deepEqual(stack(m), full(2, 1));
    assert.equal(m.get('PRG_Plant.iDropped'), 0);
  });
}

for (const step of [40, 60, 70]) {
  test(`row lost in gantry step ${step}: alarm 5, a new row replaces it`, () => {
    const m = cell({ rows: 2, layers: 1 });
    start(m);
    m.until((c) => c.get(GANTRY) === step);
    m.set('xFltLeak', true);
    m.until((c) => c.get('iAlarm') !== 0, 5);
    assert.equal(m.get('iAlarm'), 5);
    m.set('xFltLeak', false);
    m.run(2);
    assert.equal(m.get('PRG_Plant.iDropped'), 1);
    recover(m);
    m.until((c) => c.get(PALLET) === 30);
    assert.deepEqual(stack(m), full(2, 1));
  });
}

for (const [name, fault] of [['jammed pallet conveyor', 'xFltPallet'], ['no pallet', 'xFltNoPallet']]) {
  test(`${name}: alarm 6, then recovery`, () => {
    const m = cell({ rows: 1, layers: 1 });
    m.set(fault, true);
    start(m);
    m.until((c) => c.get('iAlarm') !== 0, 15);
    assert.equal(m.get('iAlarm'), 6);
    m.set(fault, false);
    recover(m);
    m.until((c) => c.get('iPalletsDone') === 1);
  });
}

// Same mapping as plc/fluidsim/PRG_FluidSIM.st: the axes are only known at their position switches,
// they answer late and overrun the contact height, as they do with FluidSIM over OPC.
for (const layers of [1, 3]) test(`external axes with a slow link, ${layers} layer(s)`, () => {
  const m = cell({ rows: 2, layers, external: true });
  const check = m.onScan;
  const line = [];
  let x = 900, z = 300; // strokes in mm
  m.onScan = () => {
    check(m);
    line.push([m.get('Q_ToPlace') - m.get('Q_ToPick'), m.get('Q_LiftDown') - m.get('Q_LiftUp'), m.get('Q_Vacuum')]);
    const [dx, dz, vac] = line.length > 15 ? line.shift() : [0, 0, false]; // 0.3 s
    x = Math.max(0, Math.min(1900, x + dx * 14)); z = Math.max(0, Math.min(850, z + dz * 8));
    m.set('rExtX', x < 6 ? 0 : x > 1894 ? 1.9 : 0.95);
    m.set('rExtZ', z < 6 ? 1.45 : z >= 750 ? 0.7 : z >= 650 ? 0.8 : z >= 550 ? 0.9 : z >= 350 ? 1.1 : 1.3);
    m.set('xExtVacuum', vac);
  };
  start(m);
  m.until((c) => c.get(PALLET) === 30, 200);
  assert.deepEqual(stack(m), full(2, layers));
  assert.equal(m.get('PRG_Plant.iDropped'), 0);
});
