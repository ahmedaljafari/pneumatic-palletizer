// Small Structured Text -> JavaScript compiler for the subset used in plc/src.
// Anything outside the subset is an error: the simulation must never guess.
//
// Supported: VAR_GLOBAL, PROGRAM, FUNCTION_BLOCK, VAR/VAR_INPUT/VAR_OUTPUT [CONSTANT], BOOL INT REAL TIME,
// one-dimensional arrays, IF, CASE, FOR, TON, R_TRIG and the functions listed in FUNCS.

const SCALAR = new Set(['BOOL', 'INT', 'REAL', 'TIME']);
const BUILTIN_FB = {
  TON: { in: { IN: 'BOOL', PT: 'TIME' }, out: { Q: 'BOOL', ET: 'TIME' } },
  R_TRIG: { in: { CLK: 'BOOL' }, out: { Q: 'BOOL' } },
};
// Names that CODESYS reserves and that are easy to use by accident
const RESERVED = new Set(('DT TOD DATE TIME T D BOOL BYTE WORD DWORD LWORD SINT INT DINT LINT USINT UINT UDINT REAL LREAL STRING ' +
  'S R LD ST JMP CAL RET AND OR XOR NOT MOD IF THEN ELSE ELSIF CASE OF FOR TO BY DO WHILE REPEAT UNTIL EXIT RETURN TRUE FALSE ' +
  'MIN MAX LIMIT ABS SQRT SEL MUX TRUNC EXPT TON TOF TP R_TRIG F_TRIG CTU CTD').split(' '));
const FUNCS = ['MIN', 'MAX', 'LIMIT', 'ABS', 'SQRT', 'INT_TO_REAL'];

// ---------------------------------------------------------------- lexer
export function lex(src, file = '?') {
  const re = /(\s+|\/\/[^\n]*|\(\*[\s\S]*?\*\))|(T#(?:\d+(?:MS|M|S|H))+)|(\d+\.\d+|\d+(?!\.\d))|([A-Za-z_]\w*)|(:=|<>|<=|>=|=>|\.\.|[-+*\/=<>()[\];:,.])/giy;
  const out = [];
  let line = 1;
  while (re.lastIndex < src.length) {
    const at = re.lastIndex;
    const m = re.exec(src);
    if (!m) throw new Error(`${file}:${line}: unexpected character '${src[at]}'`);
    if (m[2]) {
      let ms = 0;
      for (const [, n, u] of m[2].slice(2).matchAll(/(\d+)(MS|M|S|H)/gi)) ms += n * { MS: 1, S: 1e3, M: 6e4, H: 36e5 }[u.toUpperCase()];
      out.push({ k: 'time', v: ms, line });
    } else if (m[3]) out.push({ k: m[3].includes('.') ? 'real' : 'int', v: Number(m[3]), line });
    else if (m[4]) out.push({ k: 'id', v: m[4], u: m[4].toUpperCase(), line });
    else if (m[5]) out.push({ k: 'op', v: m[5], u: m[5], line });
    line += m[0].split('\n').length - 1;
  }
  out.push({ k: 'eof', v: 'end of file', u: '<EOF>', line });
  return out;
}

// ---------------------------------------------------------------- compiler
export function compile(files) {
  const globals = new Map(); // NAME -> {name,type,init,constant}
  const pous = new Map();
  const units = Object.entries(files).map(([file, src]) => new Parser(lex(src, file), file));
  // Declarations first, so that the file order does not matter
  for (const p of units) p.header(globals, pous);
  for (const pou of pous.values()) for (const v of pou.vars.values()) checkType(v, pous);
  for (const v of globals.values()) checkType(v, pous);
  for (const p of units) if (p.pou) p.pou.js = p.body(globals, pous);
  return link(globals, pous);
}

function checkType(v, pous) {
  const t = v.type.of ?? v.type;
  if (!SCALAR.has(t) && !BUILTIN_FB[t] && !pous.has(t)) throw new Error(`${v.where}: unknown type ${t}`);
}

class Parser {
  constructor(tokens, file) { this.t = tokens; this.i = 0; this.file = file; }
  get c() { return this.t[this.i]; }
  fail(msg) { throw new Error(`${this.file}:${this.c.line}: ${msg}`); }
  is(u) { return this.c.u === u; }
  take(u) { if (this.is(u)) { this.i++; return true; } return false; }
  need(u) { if (!this.take(u)) this.fail(`expected '${u}', found '${this.c.v}'`); }
  ident() { if (this.c.k !== 'id') this.fail(`expected a name, found '${this.c.v}'`); return this.t[this.i++]; }

  header(globals, pous) {
    if (this.take('VAR_GLOBAL')) {
      this.decls(globals, 'global');
      if (!this.is('<EOF>')) this.fail('one variable list per file');
      return;
    }
    const kind = this.ident().u;
    if (kind !== 'PROGRAM' && kind !== 'FUNCTION_BLOCK') this.fail(`unsupported unit ${kind}`);
    const name = this.ident();
    this.pou = { kind, name: name.v, vars: new Map() };
    if (pous.has(name.u)) this.fail(`${name.v} is declared twice`);
    pous.set(name.u, this.pou);
    for (;;) {
      const sec = { VAR: 'local', VAR_INPUT: 'in', VAR_OUTPUT: 'out' }[this.c.u];
      if (!sec) break;
      this.i++;
      this.decls(this.pou.vars, sec);
    }
  }

  decls(map, section) {
    const constant = this.take('CONSTANT');
    while (!this.take('END_VAR')) {
      const id = this.ident();
      const where = `${this.file}:${id.line}`;
      if (RESERVED.has(id.u)) throw new Error(`${where}: ${id.v} is a reserved word`);
      if (map.has(id.u)) this.fail(`${id.v} is declared twice`);
      this.need(':');
      let type;
      if (this.take('ARRAY')) {
        this.need('['); const lo = this.intLit(); this.need('..'); const hi = this.intLit(); this.need(']'); this.need('OF');
        type = { lo, hi, of: this.ident().u };
      } else type = this.ident().u;
      let init;
      if (this.take(':=')) {
        if (type.of) {
          init = []; this.need('[');
          do init.push(this.literal(type.of)); while (this.take(','));
          this.need(']');
          if (init.length !== type.hi - type.lo + 1) this.fail('wrong number of initial values');
        } else init = this.literal(type);
      } else if (constant) this.fail('constant without a value');
      this.need(';');
      map.set(id.u, { name: id.v, type, init, constant, section, where });
    }
  }

  intLit() { if (this.c.k !== 'int') this.fail('expected an integer'); return this.t[this.i++].v; }
  literal(type) {
    const neg = this.take('-');
    const c = this.t[this.i++];
    if (type === 'BOOL' && (c.u === 'TRUE' || c.u === 'FALSE') && !neg) return c.u === 'TRUE';
    if (c.k === type.toLowerCase()) return neg ? -c.v : c.v;
    this.i--; this.fail(`'${c.v}' is not a ${type} literal`);
  }

  // ---- statements
  body(globals, pous) {
    this.g = globals; this.p = pous;
    const js = this.block([`END_${this.pou.kind}`]);
    this.i++;
    if (!this.is('<EOF>')) this.fail('unexpected text after the end of the unit');
    return js;
  }
  block(ends) {
    let js = '';
    while (!ends.includes(this.c.u)) {
      if (this.is('<EOF>')) this.fail(`missing ${ends.join(' / ')}`);
      js += this.statement();
    }
    return js;
  }
  bool() { const e = this.expr(); if (e.type !== 'BOOL') this.fail(`expected BOOL, found ${e.type}`); return e.js; }
  statement() {
    if (this.take(';')) return '';
    if (this.take('IF')) {
      let js = `if(${this.bool()}){`; this.need('THEN');
      js += this.block(['ELSIF', 'ELSE', 'END_IF']) + '}';
      while (this.take('ELSIF')) { js += `else if(${this.bool()}){`; this.need('THEN'); js += this.block(['ELSIF', 'ELSE', 'END_IF']) + '}'; }
      if (this.take('ELSE')) js += `else{${this.block(['END_IF'])}}`;
      this.need('END_IF'); this.take(';');
      return js + '\n';
    }
    if (this.take('CASE')) {
      const sel = this.expr(); this.need('OF');
      if (sel.type !== 'INT') this.fail('CASE needs an INT');
      let js = `switch(${sel.js}){`;
      while (!this.is('END_CASE') && !this.is('ELSE')) {
        do {
          const e = this.primary();
          if (e.type !== 'INT' || !e.constant) this.fail('CASE label must be an INT constant');
          js += `case ${e.js}:`;
        } while (this.take(','));
        this.need(':');
        js += `{${this.caseBody()}break;}`;
      }
      if (this.take('ELSE')) js += `default:{${this.block(['END_CASE'])}}`;
      this.need('END_CASE'); this.take(';');
      return js + '}\n';
    }
    if (this.take('FOR')) {
      const v = this.lvalue(); this.need(':=');
      const a = this.expr(); this.need('TO'); const b = this.expr();
      if (v.type !== 'INT' || a.type !== 'INT' || b.type !== 'INT') this.fail('FOR needs INT');
      this.need('DO');
      const js = `for(${v.js}=${a.js};${v.js}<=${b.js};${v.js}++){${this.block(['END_FOR'])}}`;
      this.need('END_FOR'); this.take(';');
      return js + '\n';
    }
    // call or assignment
    const id = this.c;
    if (id.k !== 'id') this.fail(`unexpected '${id.v}'`);
    if (['WHILE', 'REPEAT', 'RETURN', 'EXIT', 'CONTINUE'].includes(id.u)) this.fail(`unsupported statement ${id.v}`);
    if (this.t[this.i + 1].u === '(') return this.call();
    const l = this.lvalue(); this.need(':=');
    const e = this.expr(); this.need(';');
    if (l.type.of) {
      if (!e.type.of || e.type.of !== l.type.of || e.type.lo !== l.type.lo || e.type.hi !== l.type.hi) this.fail('array types differ');
      return `${l.js}=${e.js}.slice();\n`;
    }
    return `${l.js}=${this.convert(e, l.type)};\n`;
  }
  caseBody() {
    let js = '';
    for (;;) {
      if (this.is('END_CASE') || this.is('ELSE')) return js;
      // A label list looks like: name {, name} :
      let j = this.i;
      while (['id', 'int'].includes(this.t[j].k) && this.t[j + 1].u === ',') j += 2;
      if (['id', 'int'].includes(this.t[j].k) && this.t[j + 1].u === ':') return js;
      js += this.statement();
    }
  }
  call() {
    const id = this.ident(); this.need('(');
    const v = this.pou.vars.get(id.u);
    let target, type;
    if (v) { target = `s.${id.u}`; type = v.type; }
    else if (this.p.get(id.u)?.kind === 'PROGRAM') { target = `R.programs.${id.u}`; type = id.u; }
    else this.fail(`${id.v} cannot be called`);
    const inputs = BUILTIN_FB[type]?.in ?? Object.fromEntries([...(this.p.get(type)?.vars ?? [])].filter(([, x]) => x.section === 'in').map(([k, x]) => [k, x.type]));
    let js = '';
    while (!this.take(')')) {
      const n = this.ident(); this.need(':=');
      if (!inputs[n.u]) this.fail(`${id.v} has no input ${n.v}`);
      js += `${target}.${n.u}=${this.convert(this.expr(), inputs[n.u])};`;
      if (!this.is(')')) this.need(',');
    }
    this.need(';');
    return `${js}R.run.${type}(${target});\n`;
  }

  // ---- expressions: {js, type, constant?}
  convert(e, type) {
    if (e.type === type || (type === 'REAL' && e.type === 'INT')) return e.js;
    this.fail(`cannot assign ${e.type.of ? 'ARRAY' : e.type} to ${type.of ? 'ARRAY' : type}`);
  }
  expr() { return this.binary(0); }
  binary(level) {
    const LEVELS = [['OR'], ['XOR'], ['AND'], ['=', '<>'], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/']];
    if (level === LEVELS.length) return this.unary();
    let a = this.binary(level + 1);
    while (LEVELS[level].includes(this.c.u)) {
      const op = this.t[this.i++].u;
      const b = this.binary(level + 1);
      a = this.combine(op, a, b);
    }
    return a;
  }
  combine(op, a, b) {
    const num = (t) => t === 'INT' || t === 'REAL';
    if (['OR', 'XOR', 'AND'].includes(op)) {
      if (a.type !== 'BOOL' || b.type !== 'BOOL') this.fail(`${op} needs BOOL`);
      // Like CODESYS, both sides are always evaluated
      return { type: 'BOOL', js: `R.${op.toLowerCase()}(${a.js},${b.js})` };
    }
    if (['=', '<>', '<', '>', '<=', '>='].includes(op)) {
      if (a.type !== b.type && !(num(a.type) && num(b.type))) this.fail(`cannot compare ${a.type} with ${b.type}`);
      return { type: 'BOOL', js: `(${a.js}${{ '=': '===', '<>': '!==' }[op] ?? op}${b.js})` };
    }
    if (!num(a.type) || !num(b.type)) this.fail(`'${op}' needs numbers`);
    const type = a.type === 'INT' && b.type === 'INT' ? 'INT' : 'REAL';
    if (type === 'INT') return { type, js: op === '/' ? `R.idiv(${a.js},${b.js})` : `R.int(${a.js}${op}${b.js})` };
    return { type, js: `(${a.js}${op}${b.js})` };
  }
  unary() {
    if (this.take('NOT')) { const e = this.unary(); if (e.type !== 'BOOL') this.fail('NOT needs BOOL'); return { type: 'BOOL', js: `!${e.js}` }; }
    if (this.take('-')) { const e = this.unary(); if (e.type !== 'INT' && e.type !== 'REAL') this.fail("'-' needs a number"); return { type: e.type, js: `(-${e.js})` }; }
    return this.primary();
  }
  primary() {
    const c = this.c;
    if (this.take('(')) { const e = this.expr(); this.need(')'); return { type: e.type, js: `(${e.js})` }; }
    if (c.k === 'int' || c.k === 'real' || c.k === 'time') { this.i++; return { type: c.k.toUpperCase(), js: String(c.v), constant: true }; }
    if (this.take('TRUE')) return { type: 'BOOL', js: 'true' };
    if (this.take('FALSE')) return { type: 'BOOL', js: 'false' };
    if (c.k === 'id' && this.t[this.i + 1].u === '(') return this.func();
    return this.access(false);
  }
  func() {
    const f = this.ident(); this.need('(');
    if (!FUNCS.includes(f.u)) this.fail(`unsupported function ${f.v}`);
    const a = [];
    do a.push(this.expr()); while (this.take(','));
    this.need(')');
    if (a.length !== ({ MIN: 2, MAX: 2, LIMIT: 3 }[f.u] ?? 1)) this.fail(`wrong number of arguments for ${f.v}`);
    if (a.some((x) => x.type !== 'INT' && x.type !== 'REAL')) this.fail(`${f.v} needs numbers`);
    if (f.u === 'INT_TO_REAL' && a[0].type !== 'INT') this.fail('INT_TO_REAL needs an INT');
    const type = f.u === 'SQRT' || f.u === 'INT_TO_REAL' || a.some((x) => x.type === 'REAL') ? 'REAL' : 'INT';
    return { type, js: `R.${f.u}(${a.map((x) => x.js)})` };
  }
  lvalue() {
    const e = this.access(true);
    return e;
  }
  access(write) {
    const id = this.ident();
    let v = this.pou.vars.get(id.u), js = `s.${id.u}`;
    if (!v) { v = this.g.get(id.u); js = `G.${id.u}`; }
    if (!v && !write && this.p.get(id.u)?.kind === 'PROGRAM') { v = { type: id.u }; js = `R.programs.${id.u}`; }
    if (!v) { this.i--; this.fail(`unknown variable ${id.v}`); }
    if (write && v.constant) this.fail(`${id.v} is a constant`);
    let type = v.type;
    for (;;) {
      if (this.take('[')) {
        if (!type.of) this.fail(`${id.v} is not an array`);
        const e = this.expr(); this.need(']');
        if (e.type !== 'INT') this.fail('array index must be INT');
        js += `[R.idx(${e.js},${type.lo},${type.hi})]`; type = type.of;
      } else if (this.is('.')) {
        this.i++;
        const m = this.ident();
        const b = BUILTIN_FB[type];
        const mt = b ? b.out[m.u] ?? b.in[m.u] : this.p.get(type)?.vars.get(m.u);
        if (!mt) this.fail(`${id.v} has no member ${m.v}`);
        if (write) this.fail('members of a function block are read only');
        js += `.${m.u}`; type = b ? mt : mt.type;
      } else break;
    }
    return { js, type, constant: v.constant && !type.of };
  }
}

// ---------------------------------------------------------------- runtime
function link(globals, pous) {
  const R = {
    now: 0, // ms, simulated time
    run: {}, programs: {},
    or: (a, b) => a || b, and: (a, b) => a && b, xor: (a, b) => a !== b,
    int: (x) => { if (x > 32767 || x < -32768) throw new Error('INT overflow'); return x; },
    idiv: (a, b) => { if (b === 0) throw new Error('division by zero'); return Math.trunc(a / b); },
    idx: (i, lo, hi) => { if (!(i >= lo && i <= hi)) throw new Error(`array index ${i} outside ${lo}..${hi}`); return i - lo; },
    MIN: Math.min, MAX: Math.max, ABS: Math.abs, SQRT: Math.sqrt, INT_TO_REAL: (x) => x,
    LIMIT: (lo, x, hi) => Math.min(Math.max(x, lo), hi),
  };
  R.run.TON = (f) => {
    if (!f.IN) { f.Q = false; f.ET = 0; f.start = null; return; }
    if (f.start === null) f.start = R.now;
    f.ET = Math.min(R.now - f.start, f.PT);
    f.Q = f.ET >= f.PT;
  };
  R.run.R_TRIG = (f) => { f.Q = f.CLK && !f.mem; f.mem = f.CLK; };

  const make = (type, init) => {
    if (type.of) return Array.from({ length: type.hi - type.lo + 1 }, (_, i) => make(type.of, init?.[i]));
    if (type === 'BOOL') return init ?? false;
    if (SCALAR.has(type)) return init ?? 0;
    if (type === 'TON') return { IN: false, PT: 0, Q: false, ET: 0, start: null };
    if (type === 'R_TRIG') return { CLK: false, Q: false, mem: false };
    return instance(pous.get(type));
  };
  const instance = (pou) => Object.fromEntries([...pou.vars].map(([k, v]) => [k, make(v.type, v.init)]));

  const G = Object.fromEntries([...globals].map(([k, v]) => [k, make(v.type, v.init)]));
  for (const [k, pou] of pous) {
    if (pou.kind === 'PROGRAM') R.programs[k] = instance(pou);
    R.run[k] = new Function('R', 'G', `return function ${k}(s){${pou.js}}`)(R, G);
  }

  // Case-insensitive access by path, e.g. get('PRG_Palletizer.fbPallet.iRow') or get('S_PalletStop[2]')
  const walk = (path) => {
    const parts = path.toUpperCase().match(/\w+|\[\d+\]/g);
    let vars = globals, obj = G, k = 0;
    if (R.programs[parts[0]]) { obj = R.programs[parts[0]]; vars = pous.get(parts[0]).vars; k = 1; }
    let type;
    for (; k < parts.length; k++) {
      const p = parts[k];
      const key = p[0] === '[' ? R.idx(Number(p.slice(1, -1)), type.lo, type.hi) : p;
      if (p[0] === '[') type = type.of;
      else { type = vars?.get(p)?.type; vars = pous.get(type)?.vars; }
      if (!(key in obj)) throw new Error(`unknown variable ${path}`);
      if (k === parts.length - 1) return [obj, key];
      obj = obj[key];
    }
    throw new Error(`cannot access ${path}`);
  };
  return {
    get: (path) => { const [o, k] = walk(path); return o[k]; },
    set: (path, v) => {
      const [o, k] = walk(path);
      if (typeof o[k] !== typeof v) throw new Error(`${path}: wrong type`);
      o[k] = v;
    },
    scan: (program, ms) => { R.run[program.toUpperCase()](R.programs[program.toUpperCase()]); R.now += ms; },
    get time() { return R.now; },
    globals: G, programs: R.programs,
  };
}
