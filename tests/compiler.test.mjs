import test from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../sim/st.mjs';

const prog = (vars, body) => ({ 'p.st': `PROGRAM P\nVAR\n${vars}\nEND_VAR\n${body}\nEND_PROGRAM` });
const run = (vars, body, scans = 1) => { const p = compile(prog(vars, body)); for (let i = 0; i < scans; i++) p.scan('P', 20); return p; };

test('INT division truncates, REAL division does not', () => {
  const p = run('a : INT; b : INT; x : REAL;', 'a := 7 / 2; b := -7 / 2; x := 7.0 / 2;');
  assert.deepEqual([p.get('P.a'), p.get('P.b'), p.get('P.x')], [3, -3, 3.5]);
});

test('operator precedence follows IEC 61131-3', () => {
  const p = run('a : BOOL; b : BOOL; n : INT;', 'a := TRUE OR FALSE AND FALSE; b := NOT FALSE AND 2 + 3 * 2 = 8; n := (2 + 3) * 2;');
  assert.deepEqual([p.get('P.a'), p.get('P.b'), p.get('P.n')], [true, true, 10]);
});

test('TON switches after PT and restarts', () => {
  const p = compile(prog('tim : TON; x : BOOL;', 'tim(IN := x, PT := T#100MS);'));
  p.set('P.x', true);
  const q = [];
  for (let i = 0; i < 7; i++) { p.scan('P', 20); q.push(p.get('P.tim.Q')); }
  assert.deepEqual(q, [false, false, false, false, false, true, true]);
  p.set('P.x', false); p.scan('P', 20);
  assert.equal(p.get('P.tim.Q'), false);
  assert.equal(p.get('P.tim.ET'), 0);
});

test('R_TRIG gives one pulse per edge', () => {
  const p = run('edge : R_TRIG; n : INT;', 'edge(CLK := TRUE); IF edge.Q THEN n := n + 1; END_IF', 5);
  assert.equal(p.get('P.n'), 1);
});

test('CASE with label lists and ELSE, FOR with arrays', () => {
  const p = run('a : ARRAY[1..5] OF INT; i : INT;',
    'FOR i := 1 TO 5 DO CASE i OF 1, 3: a[i] := 10; 4: a[i] := 20; ELSE a[i] := 30; END_CASE END_FOR');
  assert.deepEqual(p.get('P.a'), [10, 30, 10, 20, 30]);
  assert.equal(p.get('P.i'), 6);
});

test('array assignment copies the values', () => {
  const p = run('a : ARRAY[1..2] OF INT := [1, 2]; b : ARRAY[1..2] OF INT;', 'b := a; a[1] := 9;');
  assert.deepEqual(p.get('P.b'), [1, 2]);
});

for (const [name, vars, body, message] of [
  ['unknown variable', 'a : INT;', 'a := b;', /unknown variable b/],
  ['REAL to INT', 'a : INT;', 'a := 1.5;', /cannot assign REAL to INT/],
  ['unsupported statement', 'a : INT;', 'WHILE a < 3 DO a := a + 1; END_WHILE', /unsupported statement WHILE/],
  ['unsupported function', 'a : REAL;', 'a := SIN(1.0);', /unsupported function SIN/],
  ['unsupported type', 'txt : STRING;', ';', /unknown type STRING/],
  ['reserved word as a name', 'DT : REAL;', ';', /DT is a reserved word/],
  ['writing a constant', 'a : INT; END_VAR VAR CONSTANT c : INT := 1;', 'c := 2;', /is a constant/],
]) test(`compiler rejects: ${name}`, () => assert.throws(() => compile(prog(vars, body)), message));

test('array index out of range stops the program', () => {
  assert.throws(() => run('a : ARRAY[1..2] OF INT; i : INT := 3;', 'a[i] := 1;'), /outside 1\.\.2/);
});
