/* ===== CappyJUnit: JUnit 5 (Jupiter) na interpreterze CappyJava =====
   CS.junit(files)              -> { tests: [{ id, cls, name, status, msg, file, line, ms, etype }], out, err?, file?, line?, phase? }
   CS.jscript(files, main, in)  -> { out, err?, etype?, file?, line? }
   files = { 'Kalkulator.java': '…', 'KalkulatorTest.java': '…' } – src/main/java + src/test/java jednego projektu.
   Obsługiwane: @Test, @BeforeEach, @AfterEach, @BeforeAll, @AfterAll, @DisplayName, @Disabled, @ParameterizedTest + @ValueSource /
   @CsvSource / @MethodSource, Assertions.* (assertEquals, assertTrue, assertThrows, assertArrayEquals, assertAll …).
   Komunikaty jak w JUnit 5 / IntelliJ IDEA: „expected: <5> but was: <4>”, „Komunikat ==> expected: …”. */
(function (G) {
'use strict';
const CS = G.CS;
const { Obj, N, Arr, Coll, EnumVal, TypeObj, Ref, CsThrow, CsError, Interp, mk, num, BObj, JEXC } = CS;
const NOPE = Interp.NOPE;
const JU = CS.java;

/* ---------- wyjątki JUnit ---------- */
function defJU(name, base, ns) {
  const B = JEXC[base];
  const C = Object.assign({}, B, { name, ns, base: B, fields: new Map(), props: new Map(), methods: new Map(), ctors: [], ops: new Map(), ifaces: [], sv: {} });
  JEXC[name] = C; return C;
}
defJU('MultipleFailuresError', 'AssertionFailedError', 'org.opentest4j');
defJU('TestAbortedException', 'RuntimeException', 'org.opentest4j');
const HOST_TYPES = new Set(['Assertions', 'Assumptions', 'Arguments', 'Test', 'BeforeEach', 'AfterEach', 'BeforeAll', 'AfterAll', 'DisplayName', 'Disabled', 'ParameterizedTest', 'ValueSource', 'CsvSource', 'MethodSource', 'Tag', 'Nested', 'Executable']);

/* ---------- komunikaty asercji ---------- */
const isNum = v => v instanceof N;
const isFloat = v => v instanceof N && (v.t === 'double' || v.t === 'float');
function shown(it, v) { return v === null || v === undefined ? 'null' : it.jstr(v); }
// wartości w stylu JUnit: <5>, a gdy teksty są równe, ale typy różne – z nazwą klasy
function fmtPair(it, ex, ac) {
  let se = shown(it, ex), sa = shown(it, ac);
  if (se === sa && ex !== null && ac !== null) {
    const h = v => (v instanceof Obj ? (0x4554617c + v.id) : v instanceof Coll || v instanceof Arr ? (0x1b6d3586 + v.id) : 0x7a81197d).toString(16);
    return `expected: ${it.jtypeName(ex)}@${h(ex)}<${se}> but was: ${it.jtypeName(ac)}@${h(ac)}<${sa}>`;
  }
  return `expected: <${se}> but was: <${sa}>`;
}
function eqv(it, a, b) {
  if (a instanceof Ref) a = a.get(); if (b instanceof Ref) b = b.get();
  if (isNum(a) && isNum(b)) {
    if (isFloat(a) || isFloat(b)) { const x = num(a), y = num(b); return x === y || (Number.isNaN(x) && Number.isNaN(y)); }
    if (a.t === 'char' && b.t === 'char') return a.v === b.v;
    return typeof a.v === 'bigint' || typeof b.v === 'bigint' ? BigInt(a.v) === BigInt(b.v) : a.v === b.v;
  }
  return it.jeq(a, b);
}
// assertEquals(int, double) wybiera przeciążenie (double, double) – obie wartości wyświetlane jako double
function normPair(a, b) {
  if (isNum(a) && isNum(b)) {
    if (isFloat(a) || isFloat(b)) return [mk('double', num(a)), mk('double', num(b))];
    if ((a.t === 'char') !== (b.t === 'char')) return [mk('int', num(a)), mk('int', num(b))];
  }
  return [a, b];
}

function host() {
  const fail = (it, nd, text, user, cls) => {
    const msg = (user !== undefined && user !== null && user !== '' ? user + ' ==> ' : '') + (text || '');
    const ex = new Obj(JEXC[cls || 'AssertionFailedError']); ex.f.Message = msg === '' ? null : msg; ex.f.InnerException = null;
    const t = new CsThrow(ex, nd ? nd.line : it.line); t.file = (nd && nd.file) || it.file; t.assert = true; throw t;
  };
  // ostatni argument może być komunikatem (String) albo Supplier<String>
  const userMsg = (it, a, k, nd) => {
    if (a.length <= k) return undefined;
    const m = a[k];
    if (m === null) return null;
    if (typeof m === 'string') return m;
    if (m instanceof CS.Fn || m instanceof CS.MRef) return shown(it, it.callDelegate(m, [], nd));
    return shown(it, m);
  };
  const call = (it, f, nd) => it.callDelegate(f, [], nd);
  const isA = (ex, tn, exact) => { let c = ex.cls; if (exact) return c.name === tn; while (c) { if (c.name === tn) return true; c = c.base; } return false; };
  const qn = (it, tn) => { const C = JEXC[tn] || it.classes.get(tn); if (!C) return tn; return C.native ? (C.ns ? C.ns + '.' : '') + tn : CS.jfqcn(it, { cls: C }); };
  const items = (it, v, nd) => (v === null || v === undefined ? null : v instanceof Arr ? v.a : it.jiter(v, nd));

  return {
    lenient: false,
    knownType: n => HOST_TYPES.has(n),
    nativeClass: n => JEXC[n] || null,
    callStatic(tn, n, args, nd, it, targs) {
      const a = args.map(x => (x instanceof Ref ? x.get() : x));
      const need = k => { if (a.length < k) it.err('JAVA', `no suitable method found for ${n}(${a.map(x => it.jdeclName(x)).join(',')})`, nd); };
      if (tn === 'Arguments' && (n === 'of' || n === 'arguments')) return new Arr({ n: 'object' }, a.slice());
      if (tn === 'Assumptions') {
        if (n === 'assumeTrue' || n === 'assumeFalse') { if (a[0] !== (n === 'assumeTrue')) { const ex = new Obj(JEXC.TestAbortedException); ex.f.Message = 'Assumption failed: ' + (userMsg(it, a, 1, nd) || 'assumption is not ' + (n === 'assumeTrue') ); ex.f.InnerException = null; const t = new CsThrow(ex, nd.line); t.assert = true; throw t; } return; }
        return NOPE;
      }
      if (tn !== 'Assertions') return NOPE;
      switch (n) {
        case 'assertEquals': case 'assertNotEquals': {
          need(2);
          let ex = a[0], ac = a[1], mi = 2;
          // assertEquals(double, double, delta[, msg])
          if (a.length >= 3 && isNum(a[2]) && isNum(ex) && isNum(ac) && (isFloat(a[2]) || isFloat(ex) || isFloat(ac))) {
            const d = num(a[2]); const [e2, a2] = normPair(ex, ac); const ok = Math.abs(num(ex) - num(ac)) <= d || num(ex) === num(ac);
            if (n === 'assertEquals' && !ok) fail(it, nd, fmtPair(it, e2, a2), userMsg(it, a, 3, nd));
            if (n === 'assertNotEquals' && ok) fail(it, nd, `expected: not equal but was: <${shown(it, a2)}>`, userMsg(it, a, 3, nd));
            return;
          }
          [ex, ac] = normPair(ex, ac);
          const ok = eqv(it, ex, ac);
          if (n === 'assertEquals' && !ok) fail(it, nd, fmtPair(it, ex, ac), userMsg(it, a, mi, nd));
          if (n === 'assertNotEquals' && ok) fail(it, nd, `expected: not equal but was: <${shown(it, ac)}>`, userMsg(it, a, mi, nd));
          return;
        }
        case 'assertTrue': case 'assertFalse': {
          need(1); let v = a[0];
          if (v instanceof CS.Fn || v instanceof CS.MRef) v = it.callDelegate(v, [], nd);
          if (typeof v !== 'boolean') it.err('JAVA', `incompatible types: ${it.jdeclName(v)} cannot be converted to boolean`, nd);
          const want = n === 'assertTrue';
          if (v !== want) fail(it, nd, `expected: <${want}> but was: <${v}>`, userMsg(it, a, 1, nd));
          return;
        }
        case 'assertNull': need(1); if (a[0] !== null && a[0] !== undefined) fail(it, nd, `expected: <null> but was: <${shown(it, a[0])}>`, userMsg(it, a, 1, nd)); return;
        case 'assertNotNull': need(1); if (a[0] === null || a[0] === undefined) fail(it, nd, 'expected: not <null>', userMsg(it, a, 1, nd)); return;
        case 'assertSame': need(2); if (!(a[0] === a[1] || (isNum(a[0]) && isNum(a[1]) && a[0].t === a[1].t && a[0].v === a[1].v && Math.abs(num(a[0])) < 128) || (typeof a[0] === 'boolean' && a[0] === a[1]))) fail(it, nd, fmtPair(it, a[0], a[1]), userMsg(it, a, 2, nd)); return;
        case 'assertNotSame': need(2); if (a[0] === a[1] && !isNum(a[0])) fail(it, nd, `expected: not same but was: <${shown(it, a[1])}>`, userMsg(it, a, 2, nd)); return;
        case 'assertArrayEquals': case 'assertIterableEquals': {
          need(2);
          const word = n === 'assertArrayEquals' ? 'array' : 'iterable';
          const x = items(it, a[0], nd), y = items(it, a[1], nd);
          let mi = 2, delta = null;
          if (n === 'assertArrayEquals' && a.length >= 3 && isNum(a[2])) { delta = num(a[2]); mi = 3; }
          if (x === null || y === null) { if (x !== y) fail(it, nd, `expected: <${x === null ? 'null' : shown(it, a[0])}> but was: <${y === null ? 'null' : shown(it, a[1])}>`, userMsg(it, a, mi, nd)); return; }
          if (x.length !== y.length) fail(it, nd, `${word} lengths differ, expected: <${x.length}> but was: <${y.length}>`, userMsg(it, a, mi, nd));
          for (let k = 0; k < x.length; k++) {
            const ok = delta !== null ? Math.abs(num(x[k]) - num(y[k])) <= delta : eqv(it, x[k], y[k]);
            if (!ok) { const [e2, a2] = normPair(x[k], y[k]); fail(it, nd, `${word} contents differ at index [${k}], ${fmtPair(it, e2, a2)}`, userMsg(it, a, mi, nd)); }
          }
          return;
        }
        case 'assertThrows': case 'assertThrowsExactly': {
          need(2);
          const T0 = a[0]; const tn2 = T0 instanceof CS.TypeObj ? T0.ty.n : null;
          const exact = n === 'assertThrowsExactly';
          try { call(it, a[1], nd); } catch (e) {
            if (!(e instanceof CsThrow) || e.assert && e.ex.cls.name !== 'AssertionFailedError') throw e;
            if (tn2 === 'Throwable' && !exact) return e.ex;
            if (isA(e.ex, tn2, exact)) return e.ex;
            const um = userMsg(it, a, 2, nd);
            const t = (() => { try { fail(it, nd, `Unexpected exception type thrown, expected: <${qn(it, tn2)}> but was: <${CS.jfqcn(it, e.ex)}>`, um); } catch (x) { return x; } })();
            t.cause = e; throw t;
          }
          fail(it, nd, `Expected ${qn(it, tn2)} to be thrown, but nothing was thrown.`, userMsg(it, a, 2, nd));
          return;
        }
        case 'assertDoesNotThrow': {
          need(1);
          try { return call(it, a[0], nd); } catch (e) {
            if (!(e instanceof CsThrow) || e.assert) throw e;
            const m = e.ex.f.Message; fail(it, nd, `Unexpected exception thrown: ${CS.jfqcn(it, e.ex)}${m === null || m === undefined ? '' : ': ' + m}`, userMsg(it, a, 1, nd));
          }
          return;
        }
        case 'assertInstanceOf': {
          need(2); const tn2 = a[0] instanceof CS.TypeObj ? a[0].ty.n : null; const v = a[1];
          if (v === null || !it.isType(v, { n: tn2 })) fail(it, nd, `Unexpected type, expected: <${qn(it, tn2)}> but was: <${v === null ? 'null' : it.jtypeName(v)}>`, userMsg(it, a, 2, nd));
          return v;
        }
        case 'assertAll': {
          let heading = null, fns = a;
          if (typeof a[0] === 'string' || a[0] === null) { heading = a[0]; fns = a.slice(1); }
          if (fns.length === 1 && (fns[0] instanceof Coll || fns[0] instanceof Arr)) fns = items(it, fns[0], nd);
          const errs = [];
          for (const f of fns) { try { call(it, f, nd); } catch (e) { if (e instanceof CsThrow) errs.push(e); else throw e; } }
          if (!errs.length) return;
          const lines = errs.map(e => '\t' + CS.jfqcn(it, e.ex) + (e.ex.f.Message === null ? '' : ': ' + e.ex.f.Message));
          const text = `${heading || 'Multiple Failures'} (${errs.length} failure${errs.length > 1 ? 's' : ''})\n` + lines.join('\n');
          const ex = new Obj(JEXC.MultipleFailuresError); ex.f.Message = text; ex.f.InnerException = null;
          const t = new CsThrow(ex, errs[0].line); t.file = errs[0].file; t.assert = true; throw t;
        }
        case 'fail': fail(it, nd, '', typeof a[0] === 'string' ? a[0] : a.length ? userMsg(it, a, 0, nd) : undefined); return;
      }
      it.err('JAVA', `cannot find symbol\n  symbol:   method ${n}(${a.map(x => it.jdeclName(x)).join(',')})\n  location: class Assertions`, nd);
    },
  };
}

/* ---------- komunikaty kompilatora javac ---------- */
const JT = s => String(s).replace(/\bstring\b/g, 'String').replace(/\bbool\b/g, 'boolean').replace(/\bobject\b/g, 'Object').replace(/\bDictionary\b/g, 'Map').replace(/\bHashSet\b/g, 'Set').replace(/\bSortedDictionary\b/g, 'TreeMap').replace(/\bsbyte\b/g, 'byte');
function javacMsg(e) {
  const m = e.message; let r;
  switch (e.code) {
    case 'JAVA': return m;
    case 'CS1002': return "';' expected";
    case 'CS1026': return "')' expected";
    case 'CS1003': return (r = /'(.+)' expected/.exec(m)) ? `'${r[1]}' expected` : m;
    case 'CS1513': return 'reached end of file while parsing';
    case 'CS1022': return 'class, interface, enum, or record expected';
    case 'CS1001': return '<identifier> expected';
    case 'CS1525': return 'illegal start of expression';
    case 'CS1012': case 'CS1010': return 'unclosed character literal';
    case 'CS1039': return 'unclosed string literal';
    case 'CS0103': return `cannot find symbol\n  symbol:   variable ${(/'(.+?)'/.exec(m) || [])[1]}`;
    case 'CS0246': return `cannot find symbol\n  symbol:   class ${(/'(.+?)'/.exec(m) || [])[1]}`;
    case 'CS0117': case 'CS1061': { r = /'(.+?)' does not contain a definition for '(.+?)'/.exec(m); return r ? `cannot find symbol\n  symbol:   ${e.code === 'CS1061' ? 'method' : 'variable'} ${r[2]}\n  location: class ${JT(r[1])}` : m; }
    case 'CS0029': case 'CS0266': {
      r = /type '(.+?)' to '(.+?)'/.exec(m); if (!r) return m;
      const lossy = { double: ['int', 'long', 'float', 'short', 'sbyte', 'char'], float: ['int', 'long', 'short', 'char'], long: ['int', 'short', 'char'], int: ['short', 'sbyte', 'char'] };
      if (lossy[r[1]] && lossy[r[1]].includes(r[2])) return `incompatible types: possible lossy conversion from ${JT(r[1])} to ${JT(r[2])}`;
      return `incompatible types: ${JT(r[1])} cannot be converted to ${JT(r[2])}`;
    }
    case 'CS1503': r = /from '(.+?)' to '(.+?)'/.exec(m); return r ? `incompatible types: ${JT(r[1])} cannot be converted to ${JT(r[2])}` : m;
    case 'CS0161': return 'missing return statement';
    case 'CS0128': case 'CS0136': return `variable ${(/'(.+?)'/.exec(m) || [])[1]} is already defined in method`;
    case 'CS0165': return `variable ${(/'(.+?)'/.exec(m) || [])[1]} might not have been initialized`;
    case 'CS0019': r = /Operator '(.+?)' cannot be applied to operands of type '(.+?)' and '(.+?)'/.exec(m); return r ? `bad operand types for binary operator '${r[1]}'\n  first type:  ${JT(r[2])}\n  second type: ${JT(r[3])}` : m;
    case 'CS0023': r = /Operator '(.+?)' cannot be applied to operand of type '(.+?)'/.exec(m); return r ? `bad operand type ${JT(r[2])} for unary operator '${r[1]}'` : m;
    case 'CS0120': return `non-static ${/method/.test(m) ? 'method' : 'variable'} ${((/'[\w.]*?\.?(\w+)(\(\))?'/.exec(m) || [])[1]) || ''} cannot be referenced from a static context`;
    case 'CS0122': r = /'(.+?)' is inaccessible/.exec(m); return r ? `${r[1].split('.').pop()} has private access` : m;
    case 'CS1729': case 'CS7036': return 'constructor cannot be applied to given types;';
    case 'CS1501': r = /method '(.+?)'/.exec(m); return r ? `method ${r[1]} cannot be applied to given types;` : m;
    case 'CS0144': case 'CS0712': r = /'(.+?)'/.exec(m); return r ? `${r[1]} is abstract; cannot be instantiated` : m;
    case 'CS0535': r = /'(.+?)' does not implement interface member '(.+?)'/.exec(m); return r ? `${r[1]} is not abstract and does not override abstract method ${r[2].split('.').pop()} in ${r[2].split('.')[0]}` : m;
    case 'CS0534': r = /'(.+?)' does not implement inherited abstract member '(.+?)'/.exec(m); return r ? `${r[1]} is not abstract and does not override abstract method ${r[2].split('.').pop()} in ${r[2].split('.')[0]}` : m;
    case 'CS0102': case 'CS0111': return `method is already defined in class`;
    case 'CS0101': r = /'(.+?)'/g; return `duplicate class: ${((m.match(/'(.+?)'/g) || []).pop() || '').replace(/'/g, '')}`;
    case 'CS0136b': return m;
    case 'CS0815': case 'CS0818': return "cannot infer type for local variable";
    case 'CS0163': case 'CS8070': return m;
    case 'CS0150': return 'constant expression required';
    case 'CS0201': return 'not a statement';
    case 'CS0127': return 'incompatible types: unexpected return value';
    case 'CS0126': return 'missing return value';
    case 'CS0029b': return m;
  }
  return JT(m);
}
CS.javacMsg = javacMsg;
CS.javaType = t => JT(CS.tname(t));

/* ---------- budowanie projektu ---------- */
const jFiles = files => Object.keys(files).filter(f => /\.java$/i.test(f));
const isTestSrc = src => /org\.junit\.jupiter/.test(src);
function compile(files) {
  const U = { usings: [], statics: [], types: [], top: [], line: 1, nss: [] };
  const units = {}, infos = {};
  for (const f of jFiles(files)) {
    const { tokens, info } = JU.translate(files[f], f);
    JU.checkImports(info);
    const u = CS.parse.tokens(tokens, f, { java: true });
    if (u.top && u.top.length) { const t = u.top[0]; throw new CsError('JAVA', 'class, interface, enum, or record expected', t.line, t.col, f); }
    units[f] = u; infos[f] = info;
    for (const D of u.types) {
      // klasa publiczna musi być w pliku o tej samej nazwie
      const base = f.replace(/^.*\//, '').replace(/\.java$/i, '');
      if (D.access === 'public' && D.name !== base) throw new CsError('JAVA', `class ${D.name} is public, should be declared in a file named ${D.name}.java`, D.line, D.col || 1, f);
    }
    U.statics.push(...u.statics); U.types.push(...u.types); U.usings.push(...(u.usings || []));
  }
  packages(files, units, infos);
  return U;
}
// pakiety: klasa z innego pakietu wymaga importu i musi być publiczna
function packages(files, units, infos) {
  const app = [];
  for (const [f, u] of Object.entries(units)) for (const D of u.types) app.push({ name: D.name, pkg: infos[f].pkg || '', pub: D.access === 'public', file: f });
  const projPkgs = new Set(Object.values(infos).map(i => i.pkg || ''));
  const EXT = new Set(['java.util', 'java.time', 'java.time.temporal', 'java.time.format', 'java.util.function', 'java.util.stream', 'java.io', 'java.lang', 'java.math', 'java.nio.file', 'java.text',
    'org.junit.jupiter.api', 'org.junit.jupiter.api.function', 'org.junit.jupiter.params', 'org.junit.jupiter.params.provider', 'org.opentest4j']);
  // import a.b.C; – pakiet musi istnieć, a klasa z pakietu projektu musi w nim być
  for (const [f, info] of Object.entries(infos)) for (const im of info.imports) {
    const parts = im.name.split('.'); let pkg, cls;
    if (im.isStatic) { pkg = parts.slice(0, -2).join('.'); cls = parts[parts.length - 2]; } else if (parts[parts.length - 1] === '*') { pkg = parts.slice(0, -1).join('.'); cls = null; } else { pkg = parts.slice(0, -1).join('.'); cls = parts[parts.length - 1]; }
    const t = im.tok;
    if (projPkgs.has(pkg) && pkg) {
      const A = cls && app.find(x => x.pkg === pkg && x.name === cls);
      if (cls && !A) throw new CsError('JAVA', `cannot find symbol\n  symbol:   class ${cls}\n  location: package ${pkg}`, t.line, t.col, f);
      if (A && !A.pub && (info.pkg || '') !== pkg) throw new CsError('JAVA', `${pkg}.${cls} is not public in ${pkg}; cannot be accessed from outside package`, t.line, t.col, f);
      continue;
    }
    if (!EXT.has(pkg)) {
      // pakiet nadrzędny klasy (np. import kalkulator.Kalkulator.Wewn) albo nieistniejący pakiet
      throw new CsError('JAVA', `package ${pkg} does not exist`, t.line, t.col, f);
    }
  }
  for (const [f, u] of Object.entries(units)) {
    const info = infos[f]; const mine = new Set(u.types.map(D => D.name));
    let toks; try { toks = CS.lex(files[f], 0, 0, { java: true, kw: JU.JKW, ops: ['->', '::'].concat(CS.LEX_OPS) }); } catch (e) { continue; }
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k]; if (t.t !== 'id' || mine.has(t.v)) continue;
      const prev = toks[k - 1]; if (prev && prev.t === 'op' && prev.v === '.') continue;
      if (prev && prev.t === 'kw' && (prev.v === 'import' || prev.v === 'package')) continue;
      const A = app.find(x => x.name === t.v); if (!A) continue;
      if ((info.pkg || '') === A.pkg) continue;
      const imported = info.imports.some(im => !im.isStatic && (im.name === A.pkg + '.' + A.name || im.name === A.pkg + '.*'));
      if (!imported) throw new CsError('JAVA', `cannot find symbol\n  symbol:   class ${t.v}\n  location: class ${(units[f].types[0] || {}).name || ''}`, t.line, t.col, f);
      if (!A.pub) throw new CsError('JAVA', `${t.v} is not public in ${A.pkg}; cannot be accessed from outside package`, t.line, t.col, f);
    }
  }
}
function errOut(e, res, it) {
  CS.classify(e, res, it);
  if (e instanceof CsError) {
    res.file = e.file || null; res.phase = 'compile'; res.msg = javacMsg(e);
    const m = res.msg;
    res.etype = /';' expected/.test(m) ? 'J_semicolon' : /reached end of file/.test(m) ? 'J_eof' : /cannot find symbol/.test(m) ? 'J_symbol' : /package .* does not exist/.test(m) ? 'J_package' : /is not public|has private access/.test(m) ? 'J_public' : /lossy conversion/.test(m) ? 'J_lossy' : /incompatible types/.test(m) ? 'J_types' : /missing return/.test(m) ? 'J_return' : /might not have been initialized/.test(m) ? 'J_init' : /should be declared in a file named/.test(m) ? 'J_filename' : 'javac';
    res.err = `${res.file || 'Main.java'}:${e.line}: error: ${res.msg}`;
  } else if (e instanceof CsThrow) {
    res.file = e.file || (it && it.file) || null;
    const ex = e.ex; const m = ex.f.Message;
    res.exName = CS.jfqcn(it, ex); res.etype = ex.cls.name; res.msg = m;
    res.err = `Exception in thread "main" ${res.exName}${m === null || m === undefined ? '' : ': ' + m}` + (e.trace || []).map(f => `\n\tat ${f.cls}.${f.m === f.cls ? '<init>' : f.m}(${f.file}:${f.line})`).join('');
  } else if (res.etype === 'StackOverflowException') { res.etype = 'StackOverflowError'; res.err = 'Exception in thread "main" java.lang.StackOverflowError'; }
  else if (it && res.line) res.file = it.file || null;
  return res;
}
function clean(r) { for (const k of Object.keys(r)) if (r[k] === null || r[k] === undefined) delete r[k]; return r; }

CS.jscript = function (files, main, stdin, opts = {}) {
  const res = { out: '' }; let it = null;
  try {
    const U = compile(files);
    it = new Interp(U, { stdin: stdin || '', echo: opts.echo !== false, maxSteps: opts.maxSteps || 3000000, host: host(), java: true });
    CS.curFile = () => it.file;
    if (CS.check) CS.check(it);
    if (main) { const base = main.replace(/^.*\//, '').replace(/\.java$/i, ''); it.U.mainCls = base; }
    it.run();
  } catch (e) { errOut(e, res, it); }
  finally { CS.curFile = null; }
  if (it && res.phase !== 'compile') res.out = it.out.map(s => s.t).join('');
  delete res.segs;
  if (res.kind === 'compile') delete res.kind;
  return clean(res);
};

/* ---------- uruchamianie testów ---------- */
const hasAttr = (m, n) => (m.attrs || []).some(a => a.name === n);
const getAttr = (m, n) => (m.attrs || []).find(a => a.name === n);
// CsvSource: "1, 2, 'a, b'" -> ['1','2','a, b'];  puste pole -> null, '' -> ''
function csvRow(s, delim) {
  const r = []; let cur = '', q = false, quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === "'") { if (s[i + 1] === "'") { cur += "'"; i++; } else q = false; } else cur += c; continue; }
    if (c === "'") { q = true; quoted = true; continue; }
    if (c === delim) { r.push(quoted ? cur : (cur.trim() === '' ? null : cur.trim())); cur = ''; quoted = false; continue; }
    cur += c;
  }
  r.push(quoted ? cur : (cur.trim() === '' ? null : cur.trim()));
  return r;
}
// konwersja argumentu z tekstu (CsvSource) albo wartości do typu parametru – jak niejawna konwersja JUnit
function toParam(it, v, p, nd) {
  const t = p.type.n;
  const bad = () => { const ex = new Obj(JEXC.ParameterResolutionException || CS.JEXC.IllegalArgumentException); ex.f.Message = `Failed to convert String "${v}" to type ${JT(t)}`; ex.f.InnerException = null; throw new CsThrow(ex, nd.line); };
  if (typeof v === 'string' && p.fromCsv) {
    switch (t) {
      case 'int': case 'long': case 'short': case 'sbyte': if (!/^[+-]?\d+$/.test(v)) bad(); return t === 'long' ? mk('long', BigInt(v)) : mk(t, +v);
      case 'double': case 'float': { const x = Number(v); if (v.trim() === '' || Number.isNaN(x)) bad(); return mk(t, x); }
      case 'bool': if (!/^(true|false)$/i.test(v)) bad(); return v.toLowerCase() === 'true';
      case 'char': if (v.length !== 1) bad(); return mk('char', v.charCodeAt(0));
      case 'string': case 'object': return v;
    }
    if (it.enums.has(t)) { const E = it.enums.get(t); if (E.byName.has(v)) return new EnumVal(E, E.byName.get(v)); bad(); }
    return v;
  }
  if (v instanceof N && CS.NUMS.has(t) && t !== v.t) return t === 'long' ? mk('long', BigInt(Math.trunc(num(v)))) : mk(t, num(v));
  return v;
}
JEXC.ParameterResolutionException || defJU('ParameterResolutionException', 'RuntimeException', 'org.junit.jupiter.api.extension');
defJU('PreconditionViolationException', 'RuntimeException', 'org.junit.platform.commons');

CS.junit = function (files, opts = {}) {
  const res = { tests: [], out: '' }; let it = null;
  const H = host();
  try {
    const U = compile(files);
    it = new Interp(U, { stdin: '', maxSteps: opts.maxSteps || 3000000, host: H, java: true });
    CS.curFile = () => it.file;
    if (CS.check) CS.check(it);
  } catch (e) { errOut(e, res, it); res.tests = []; CS.curFile = null; delete res.segs; delete res.kind; return clean(res); }
  const warn = [];
  const sfr = C => ({ cls: C, self: null, sc: new CS.Scope(null) });
  const TOTAL = opts.totalSteps || 12000000; let used = 0;
  const ev = (e, C) => it.ev(e, sfr(C));
  try {
    for (const D of it.U.types) {
      const C = it.classes.get(D.name); if (!C) continue;
      const methods = D.members.filter(m => m.k === 'Method');
      const byAttr = n => methods.filter(m => hasAttr(m, n));
      const tests = methods.filter(m => hasAttr(m, 'Test') || hasAttr(m, 'ParameterizedTest'));
      if (!tests.length) continue;
      const full = (D.ns ? D.ns + '.' : '') + D.name;
      const clsName = getAttr(D, 'DisplayName') ? ev(getAttr(D, 'DisplayName').args[0], C) : D.name;
      const M = m => (C.methods.get(m.name) || []).find(x => x.line === m.line) || (C.methods.get(m.name) || [])[0];
      const befores = byAttr('BeforeEach'), afters = byAttr('AfterEach'), ball = byAttr('BeforeAll'), aall = byAttr('AfterAll');
      for (const x of ball.concat(aall)) if (!x.isStatic) throw new CsError('JAVA', `@${hasAttr(x, 'BeforeAll') ? 'BeforeAll' : 'AfterAll'} method '${x.name}()' must be static unless the test class is annotated with @TestInstance(Lifecycle.PER_CLASS).`, x.line, x.col || 1, x.file || D.file);
      const clsDisabled = getAttr(D, 'Disabled');
      let classErr = null;
      if (!clsDisabled) {
        try { it.ensureStatic(C); for (const b of ball) { const mm = M(b); it.invoke(mm, null, [], mm); } }
        catch (e) { if (e instanceof CsThrow) classErr = e; else throw e; }
      }
      for (const m of tests) {
        if (m.access === 'private') { warn.push(`@Test method '${m.name}()' must not be private. It will not be executed.`); continue; }
        if (m.isStatic) { warn.push(`@Test method '${m.name}()' must not be static. It will not be executed.`); continue; }
        if (m.ret && m.ret.n !== 'void') { warn.push(`@Test method '${m.name}()' must not return a value. It will not be executed.`); continue; }
        const param = hasAttr(m, 'ParameterizedTest');
        if (!param && m.params.length) {
          const T = { id: `${full}.${m.name}`, cls: clsName, name: m.name + '()', status: 'error', msg: `org.junit.jupiter.api.extension.ParameterResolutionException: No ParameterResolver registered for parameter [${JT(m.params[0].type.n)} ${m.params[0].name}] in method [void ${full}.${m.name}(${m.params.map(p => JT(p.type.n)).join(',')})].`, file: m.file || D.file, line: m.line, ms: 0, etype: 'ParameterResolutionException' };
          res.tests.push(T); continue;
        }
        const dnA = getAttr(m, 'DisplayName');
        const baseName = dnA ? ev(dnA.args[0], C) : m.name + '()';
        // warianty testu parametryzowanego
        let variants = [null];
        let srcErr = null;
        if (param) {
          variants = [];
          const vs = getAttr(m, 'ValueSource'), cs = getAttr(m, 'CsvSource'), ms = getAttr(m, 'MethodSource');
          try {
            if (vs) { for (const k of Object.keys(vs.named)) { const arr = ev(vs.named[k], C); for (const x of arr.a) variants.push({ vals: [x] }); } }
            if (cs) {
              const delim = cs.named.delimiter ? String.fromCharCode(num(ev(cs.named.delimiter, C))) : ',';
              const v0 = cs.args[0] || cs.named.value; const v = ev(v0, C);
              for (const line of (v instanceof Arr ? v.a : [v])) variants.push({ vals: csvRow(line, delim), csv: true, raw: line });
            }
            if (ms) {
              const name = ms.args[0] ? ev(ms.args[0], C) : (ms.named.value ? ev(ms.named.value, C) : m.name);
              const nm = Array.isArray(name) ? name[0] : (name instanceof Arr ? name.a[0] : name);
              const meth = (C.methods.get(nm) || []).find(x => !x.params.length);
              const cfg = msg => { const ex = new Obj(JEXC.PreconditionViolationException); ex.f.Message = msg; ex.f.InnerException = null; throw new CsThrow(ex, (meth || ms).line); };
              if (!meth) cfg(`Could not find factory method [${nm}] in class [${full}]`);
              if (!meth.isStatic) cfg(`Method '${nm}()' must be static: local factory methods must be static unless the PER_CLASS @TestInstance lifecycle mode is used.`);
              const data = it.invoke(meth, null, [], meth);
              for (const r of it.jiter(data, ms)) variants.push({ vals: r instanceof Arr && m.params.length !== 1 ? r.a.slice() : r instanceof Arr && r.el && r.el.n === 'object' ? r.a.slice() : [r] });
            }
          } catch (e) { if (e instanceof CsError) throw e; if (!(e instanceof CsThrow)) throw e; srcErr = e; }
          if (!variants.length && !srcErr) {
            res.tests.push({ id: `${full}.${m.name}`, cls: clsName, name: baseName, status: 'error', msg: 'org.junit.platform.commons.PreconditionViolationException: Configuration error: You must configure at least one set of arguments for this @ParameterizedTest', file: m.file || D.file, line: m.line, ms: 0, etype: 'PreconditionViolationException' });
            continue;
          }
        }
        const pattern = param && getAttr(m, 'ParameterizedTest').named.name ? ev(getAttr(m, 'ParameterizedTest').named.name, C) : '[{index}] {arguments}';
        const disabled = clsDisabled || getAttr(m, 'Disabled');
        if (param && srcErr) { res.tests.push({ id: `${full}.${m.name}`, cls: clsName, name: baseName, status: 'error', msg: CS.jfqcn(it, srcErr.ex) + (srcErr.ex.f.Message ? ': ' + srcErr.ex.f.Message : ''), file: m.file || D.file, line: srcErr.line, ms: 0, etype: srcErr.ex.cls.name }); continue; }
        variants.forEach((row, vi) => {
          const mm = M(m);
          let args = [];
          let name = baseName, group = null;
          if (row) {
            group = baseName;
            const shownArgs = row.vals.map(v => (v === null ? 'null' : typeof v === 'string' ? v : it.jstr(v)));
            name = String(pattern).replace(/\{index\}/g, String(vi + 1)).replace(/\{arguments\}|\{argumentsWithNames\}/g, shownArgs.join(', ')).replace(/\{displayName\}/g, baseName).replace(/\{(\d+)\}/g, (s, k) => (k < shownArgs.length ? shownArgs[k] : s));
          }
          const T = { id: `${full}.${m.name}` + (row ? `[${vi + 1}]` : ''), cls: clsName, name, status: 'pass', msg: '', file: m.file || D.file, line: m.line, ms: 0 };
          if (group) T.group = group;
          res.tests.push(T);
          if (disabled) { T.status = 'skip'; const r = disabled.args[0] ? ev(disabled.args[0], C) : null; T.msg = r || `${disabled === clsDisabled ? 'class ' + full : 'void ' + full + '.' + m.name + '()'} is @Disabled`; return; }
          if (classErr) { T.status = 'error'; T.msg = CS.jfqcn(it, classErr.ex) + (classErr.ex.f.Message ? ': ' + classErr.ex.f.Message : ''); T.etype = classErr.ex.cls.name; T.line = classErr.line; T.file = classErr.file || T.file; return; }
          const start = Date.now(); it.steps = 0; it.out = []; it.outLen = 0;
          let err = null, self = null;
          try {
            if (row) {
              if (row.vals.length < mm.params.length) {
                const ex = new Obj(JEXC.ParameterResolutionException); ex.f.Message = `No ParameterResolver registered for parameter [${JT(mm.params[row.vals.length].type.n)} ${mm.params[row.vals.length].name}] in method [void ${full}.${m.name}(${mm.params.map(p => JT(p.type.n)).join(', ')})].`; ex.f.InnerException = null; throw new CsThrow(ex, m.line);
              }
              args = mm.params.map((p, k) => { const v = row.vals[k]; const r = toParam(it, v, Object.assign({}, p, { fromCsv: !!row.csv }), m); return it.conv(r, p.type, false, m); });
            }
            self = new Obj(C); it.initFieldDefaults(self, C); it.construct(C, self, [], m);
            for (const x of befores) { const im = M(x); it.invoke(im, self, [], im); }
            it.invoke(mm, self, args, mm);
          } catch (e) { err = e; }
          if (self && !(err instanceof CS.Timeout)) {
            try { for (const x of afters) { const cm = M(x); it.invoke(cm, self, [], cm); } }
            catch (e) { if (!err) err = e; }
          }
          T.ms = Date.now() - start; used += it.steps;
          const out = it.out.map(s => s.t).join(''); if (out) { res.out += out; T.out = out; }
          if (err) report(it, T, err);
          if (used > TOTAL) throw new CS.Timeout();
        });
      }
      if (!clsDisabled && !classErr) try { for (const x of aall) { const mm = M(x); it.invoke(mm, null, [], mm); } } catch (e) { if (!(e instanceof CsThrow)) throw e; warn.push(`@AfterAll ${x => x}: ${CS.jfqcn(it, e.ex)}: ${e.ex.f.Message}`); }
    }
  } catch (e) {
    if (e instanceof CsError) { errOut(e, res, it); res.tests = []; delete res.kind; }
    else if (e instanceof CS.Timeout) { res.err = 'Timeout'; res.timeout = true; }
    else { res.internal = true; res.err = 'CappyJava internal error: ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : String(e)); }
  } finally { CS.curFile = null; }
  if (warn.length) res.warn = warn;
  delete res.segs;
  return clean(res);
};
function report(it, T, e) {
  if (e instanceof CsThrow) {
    const ex = e.ex; T.line = e.line || T.line; T.file = e.file || T.file; T.etype = ex.cls.name;
    const m = ex.f.Message;
    if (ex.cls.name === 'TestAbortedException') { T.status = 'skip'; T.msg = m; return; }
    if (e.assert || ex.cls.name === 'AssertionFailedError' || ex.cls.name === 'MultipleFailuresError') { T.status = 'fail'; T.msg = m === null || m === undefined ? '' : m; return; }
    T.status = 'error';
    T.msg = CS.jfqcn(it, ex) + (m === null || m === undefined ? '' : ': ' + m);
    return;
  }
  if (e instanceof CS.Timeout) { T.status = 'error'; T.etype = 'Timeout'; T.msg = 'java.util.concurrent.TimeoutException: execution timed out'; return; }
  if (e instanceof CS.StackOverflow || CS.isStackErr(e)) { T.status = 'error'; T.etype = 'StackOverflowError'; T.msg = 'java.lang.StackOverflowError'; return; }
  if (e instanceof CsError) throw e;
  if (e instanceof CS.Exit) { T.status = 'error'; T.msg = 'System.exit() was called – the test JVM terminated.'; return; }
  throw e;
}
})(typeof window !== 'undefined' ? window : globalThis);
