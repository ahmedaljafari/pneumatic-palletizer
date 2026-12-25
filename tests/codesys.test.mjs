// Compares the scenario log recorded in CODESYS (tests/scenario/codesys-log.json) with the same run in Node.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { compile } from '../sim/st.mjs';
import { loadSources } from '../sim/load.mjs';

const dir = new URL('./scenario/', import.meta.url);
const scenario = readFileSync(new URL('PRG_Scenario.st', dir), 'utf8');
const files = { ...loadSources(), 'PRG_Scenario.st': scenario };

export function sourceHash() {
  const h = createHash('sha256');
  for (const k of Object.keys(files).sort()) h.update(k + '\n' + files[k].replace(/\r/g, ''));
  return h.digest('hex');
}

function nodeLog() {
  const plc = compile(files);
  while (!plc.get('PRG_Scenario.xFinished')) {
    assert.ok(plc.time < 300e3, 'scenario did not finish');
    plc.scan('PLC_PRG', 0); plc.scan('PRG_Scenario', 20);
  }
  plc.scan('PLC_PRG', 0); plc.scan('PRG_Scenario', 20);
  const n = plc.get('PRG_Scenario.iCount');
  const col = (v) => plc.get(`PRG_Scenario.${v}`).slice(0, n);
  return { station: col('aiStation'), value: col('aiValue'), scan: col('aiScan') };
}
const sequence = (log, s) => log.value.filter((_, i) => log.station[i] === s);
const NAMES = { 1: 'mode', 2: 'alarm', 3: 'gantry', 4: 'pallet' };

test('scenario in Node: lost row and emergency stop are handled', () => {
  const log = nodeLog();
  assert.deepEqual(sequence(log, 2), [0, 5, 0, 1, 0]);
  assert.deepEqual(sequence(log, 1), [0, 1, 3, 0, 1, 3, 0, 1, 2, 0]);
});

const file = new URL('codesys-log.json', dir);
test('CODESYS and Node run through the same state sequences', { skip: !existsSync(file) && 'no CODESYS log' }, () => {
  const ref = JSON.parse(readFileSync(file, 'utf8')), log = nodeLog();
  assert.equal(ref.sourceHash, sourceHash(), 'the ST sources changed: record the CODESYS log again');
  for (const s of [1, 2, 3, 4]) assert.deepEqual(sequence(ref, s), sequence(log, s), `${NAMES[s]} sequence`);
});
