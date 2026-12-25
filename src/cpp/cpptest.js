/* ===== CappyCppTest: Microsoft CppUnitTest i GoogleTest na interpreterze CappyC++ =====
   CS.cpptest(files, fw)            -> { tests: [{ id, cls, name, status, msg, file, line, ms, etype }], out, err?, file?, line?, phase? }
   CS.cppscript(files, main, stdin) -> { out, err?, etype?, file?, line?, exitCode }
   files = { 'Kalkulator.h': '…', 'main.cpp': '…', 'KalkulatorTest.cpp': '…' } – projekt aplikacji + projekt testów (rozwiązanie VS).
   fw = 'cppunit' (TEST_CLASS / TEST_METHOD / Assert::AreEqual) albo 'gtest' (TEST / TEST_F / TEST_P / EXPECT_EQ …).
   Komunikaty jak w Eksploratorze testów Visual Studio, błędy kompilacji jak w MSVC: plik.cpp(12,5): error C2065: 'x': undeclared identifier. */
(function (G) {
'use strict';
const CS = G.CS;
const { N, Obj, Arr, Ref, Tup, CsThrow, CsError, Interp, mk, num, EnumVal } = CS;
const { CVec, CMap, CSet, CPair, CStream, Brace, Crash, CEXC } = CS;
const NOPE = Interp.NOPE;
const C = CS.cpp; const PR = C.project;
const S = v => typeof v === 'string';
const F = CS.cfmt;

/* ---------- kompilacja projektu ---------- */
function compile(files, names, fw) {
  const P = PR.load(files, names);
  const ctx = PR.buildCtx(P);
  PR.visibility(P, ctx, fw);
  const U = { usings: [], statics: ['__G'], types: [], top: [], line: 1, nss: [] };
  for (const f of names) {
    const toks = PR.emitFile(P[f], ctx);
    const u = CS.parse.tokens(toks, f, { cpp: true });
    U.types.push(...u.types);
    if (u.top && u.top.length) { const t = u.top[0]; throw new CsError('C2059', 'syntax error', t.line, t.col, f); }
  }
  PR.merge(U, ctx);
  return { U, ctx, P };
}
function makeInterp(cmp, opts) {
  const it = new Interp(cmp.U, Object.assign({ cpp: true }, opts));
  for (const [n, e] of cmp.ctx.enums) if (e.scoped && it.enums.get(n)) it.enums.get(n).cppScoped = true;
  CS.curFile = () => it.file;
  if (CS.check) CS.check(it);
  return it;
}

/* ---------- komunikaty kompilatora MSVC ---------- */
const q1 = m => (/'(.+?)'/.exec(m) || [])[1] || '';
const CPPT = s => String(s).replace(/\bstring\b/g, 'std::string').replace(/\bbool\b/g, 'bool');
function msvc(e) {
  const m = e.message; let r;
  if (/^(C\d{4}|LNK\d{4}|KAPI)$/.test(e.code)) return { code: e.code, msg: m };
  switch (e.code) {
    case 'CS1002': return { code: 'C2143', msg: "syntax error: missing ';'" };
    case 'CS1026': return { code: 'C2143', msg: "syntax error: missing ')'" };
    case 'CS1003': return { code: 'C2143', msg: `syntax error: missing '${(/'(.+)' expected/.exec(m) || [])[1] || ';'}'` };
    case 'CS1513': return { code: 'C1075', msg: "'{': no matching token found" };
    case 'CS1525': case 'CS1001': case 'CS1041': return { code: 'C2059', msg: `syntax error: '${q1(m) || ')'}'` };
    case 'CS0103': return { code: 'C2065', msg: `'${q1(m)}': undeclared identifier` };
    case 'CS0246': return { code: 'C2065', msg: `'${q1(m)}': undeclared identifier` };
    case 'CS0117': case 'CS1061': r = /'(.+?)' does not contain a definition for '(.+?)'/.exec(m); return { code: 'C2039', msg: r ? `'${r[2]}': is not a member of '${CPPT(r[1])}'` : m };
    case 'CS0122': r = /'(.+?)\.(.+?)(\(.*\))?' is inaccessible/.exec(m); return { code: 'C2248', msg: r ? `'${r[1]}::${r[2]}': cannot access private member declared in class '${r[1]}'` : m };
    case 'CS0128': return { code: 'C2374', msg: `'${q1(m)}': redefinition; multiple initialization` };
    case 'CS0165': return { code: 'C4700', msg: `uninitialized local variable '${q1(m)}' used` };
    case 'CS0161': return { code: 'C4716', msg: `'${(q1(m).split('(')[0] || '').replace(/^__G\./, '').replace('.', '::')}': must return a value` };
    case 'CS0029': case 'CS0266': r = /type '(.+?)' to '(.+?)'/.exec(m); return { code: 'C2440', msg: r ? `'initializing': cannot convert from '${CPPT(r[1])}' to '${CPPT(r[2])}'` : m };
    case 'CS1503': return { code: 'C2664', msg: m };
    case 'CS7036': if ((r = /of '(\w+)\.(\w+)\(/.exec(m)) && r[1] === r[2]) return { code: 'C2512', msg: `'${r[1]}': no appropriate default constructor available` };
    // fallthrough
    case 'CS1501': r = /method '(.+?)'|of '(.+?)\(/.exec(m); return { code: 'C2660', msg: `'${r ? (r[1] || r[2]).replace('.', '::') : ''}': function does not take ${(/takes (\d+)/.exec(m) || [])[1] || 'that many'} arguments` };
    case 'CS1729': return { code: 'C2512', msg: `'${q1(m)}': no appropriate default constructor available` };
    case 'CS0144': case 'CS0712': return { code: 'C2259', msg: `'${(/'(.+?)'/.exec(m) || [])[1] || ''}': cannot instantiate abstract class`.replace(/^'abstract type or interface '/, "'") };
    case 'CS0115': case 'CS0506': r = /'(.+?)\.(.+?)\(/.exec(m); return { code: 'C3668', msg: r ? `'${r[1]}::${r[2]}': method with override specifier 'override' did not override any base class methods` : m };
    case 'CS0120': r = /'(.+?)\.(.+?)(\(|')/.exec(m); return { code: 'C2352', msg: r ? `'${r[1]}::${r[2]}': a call of a non-static member function requires an object` : m };
    case 'CS0019': r = /Operator '(.+?)' cannot be applied to operands of type '(.+?)' and '(.+?)'/.exec(m); return { code: 'C2676', msg: r ? `binary '${r[1]}': '${CPPT(r[2])}' does not define this operator or a conversion to a type acceptable to the predefined operator` : m };
    case 'CS0023': return { code: 'C2675', msg: m };
    case 'CS0101': return { code: 'C2011', msg: `'${(m.match(/'(.+?)'/g) || []).pop().replace(/'/g, '')}': 'class' type redefinition` };
    case 'CS0111': return { code: 'C2084', msg: `function '${(/member called '(.+?)'/.exec(m) || [])[1] || ''}' already has a body` };
    case 'CS0102': return { code: 'C2086', msg: `'${(/definition for '(.+?)'/.exec(m) || [])[1] || ''}': redefinition` };
    case 'CS0131': case 'CS0200': case 'CS1656': return { code: 'C2106', msg: "'=': left operand must be l-value" };
    case 'CS0136': return { code: 'C2086', msg: m };
    case 'CS0150': return { code: 'C2051', msg: 'case expression not constant' };
    case 'CS0152': return { code: 'C2196', msg: 'case value already used' };
    case 'CS0126': return { code: 'C2561', msg: 'function must return a value' };
    case 'CS0127': return { code: 'C2562', msg: "'void' function returning a value" };
    case 'CS0029b': return { code: 'C2440', msg: m };
  }
  return { code: e.code && /^CS/.test(e.code) ? 'C2059' : e.code || 'C2059', msg: m };
}
CS.msvcMsg = msvc;
function errOut(e, res, it) {
  if (e instanceof CsError) {
    const r = msvc(e); res.phase = 'compile'; res.file = e.file || null; res.line = e.line || undefined; res.etype = r.code; res.msg = r.msg;
    res.err = r.code.startsWith('LNK') ? `${(res.file || 'KapiTesty').replace(/\.\w+$/, '')}.obj : error ${r.code}: ${r.msg}` : r.code === 'KAPI' ? `${res.file || ''}(${e.line},${e.col || 1}): CappyC++: ${r.msg}` : `${res.file || 'main.cpp'}(${e.line},${e.col || 1}): error ${r.code}: ${r.msg}`;
    if (r.code.startsWith('LNK')) { delete res.line; }
    return res;
  }
  if (e instanceof CsThrow) {
    const ex = e.ex; const name = exName(ex); res.file = e.file || (it && it.file) || null; res.line = e.line; res.etype = 'cpp_unhandled'; res.exName = name; res.msg = ex.f.Message;
    res.err = `Unhandled exception: ${name}${ex.f.Message !== undefined && ex.f.Message !== null ? ` – what(): "${ex.f.Message}"` : ''}\nabort() has been called`; res.exitCode = 3; return res;
  }
  if (e instanceof Crash) {
    res.file = e.file || null; res.line = e.line; res.etype = 'cpp_' + e.kind;
    res.err = e.kind === 'divzero' ? 'Unhandled exception at 0x00007FF6C2D41F2E in Kapi.exe: 0xC0000094: Integer division by zero.' : e.kind === 'overrun' ? e.msg : `Debug Assertion Failed!\n${e.msg}`;
    res.exitCode = e.kind === 'divzero' ? -1073741676 : 3; return res;
  }
  if (e instanceof CS.Timeout) { res.err = 'Timeout'; res.timeout = true; res.etype = 'Timeout'; return res; }
  if (e instanceof CS.StackOverflow || CS.isStackErr(e)) { res.err = 'Unhandled exception at 0x00007FF6C2D41F2E in Kapi.exe: 0xC00000FD: Stack overflow.'; res.etype = 'cpp_stackoverflow'; res.line = e.line; res.file = it && it.file; res.exitCode = -1073741571; return res; }
  res.internal = true; res.err = 'CappyC++ internal error: ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : String(e));
  return res;
}
function exName(ex) { let c = ex.cls; return (c.native ? 'std::' : '') + c.name; }
function clean(r) { for (const k of Object.keys(r)) if (r[k] === null || r[k] === undefined) delete r[k]; return r; }
const cppFiles = files => Object.keys(files).filter(PR.isCppFile);
const hasMain = src => /\bint\s+main\s*\(/.test(String(src).replace(/\/\/[^\n]*/g, '').replace(/"(?:\\.|[^"\\])*"/g, '""'));

/* ---------- program konsolowy ---------- */
CS.cppscript = function (files, main, stdin, opts = {}) {
  const res = { out: '' }; let it = null;
  try {
    const names = cppFiles(files).filter(f => !PR.isTestFile(f));
    const cmp = compile(files, names, null);
    it = makeInterp(cmp, { stdin: stdin || '', echo: opts.echo !== false, maxSteps: opts.maxSteps || 3000000, host: null });
    it.mainFile = main;
    it.run();
    res.exitCode = it.exitCode || 0;
  } catch (e) { errOut(e, res, it); }
  finally { CS.curFile = null; }
  if (it && res.phase !== 'compile') res.out = it.out.map(s => s.t).join('');
  return clean(res);
};

/* ---------- wspólne dla obu frameworków ---------- */
const isFloat = v => v instanceof N && (v.t === 'double' || v.t === 'float');
// typ argumentu szablonu (do sprawdzenia, czy Assert::AreEqual dostał dwa takie same typy)
function argType(it, v, node) {
  if (node && node.k === 'Lit' && S(v)) return 'const char *';
  return it.ctypeOf(v);
}

/* ---------- Microsoft CppUnitTest ---------- */
function msHost(st) {
  const fail = (it, nd, text, user) => { const msg = 'Assert failed' + (text ? '. ' + text : '') + (user ? (text ? ' - ' : '. ') + user : ''); const t = new CsThrow(failEx(msg), nd ? nd.line : it.line); t.file = (nd && nd.file) || it.file; t.assert = true; throw t; };
  const toS = (it, v) => (v === null ? 'nullptr' : typeof v === 'boolean' ? (v ? 'true' : 'false') : isFloat(v) ? F.fmtG(v.v, 6) : it.cstr(v, { prec: 6 }));
  const userMsg = (it, v) => (v === undefined || v === null ? null : S(v) ? v : it.cstr(v));
  return {
    knownType: n => ['Assert', 'Logger'].includes(n),
    nativeClass: n => null,
    callStatic(tn, n, args, nd, it, targs) {
      const a = args.map(x => (x instanceof Ref ? x.get() : x));
      const an = nd && nd.args ? nd.args : [];
      if (tn === 'Logger') { if (n === 'WriteMessage') { it.write(it.cstr(a[0]) + '\n'); return; } return NOPE; }
      if (tn !== 'Assert') return NOPE;
      const Ex = an.map(x => x && x.e);
      switch (n) {
        case 'AreEqual': case 'AreNotEqual': {
          if (a.length < 2) it.err('C2660', `'Microsoft::VisualStudio::CppUnitTestFramework::Assert::${n}': function does not take ${a.length} arguments`, nd);
          let ex = a[0], ac = a[1], um, tol = null;
          if (a.length >= 3 && (a[2] instanceof N) && (isFloat(a[0]) || isFloat(a[1]) || isFloat(a[2]))) { tol = num(a[2]); um = a[3]; ex = mk('double', num(ex)); ac = mk('double', num(ac)); }
          else if (a.length >= 3 && typeof a[2] === 'boolean' && S(a[0]) && S(a[1])) { um = a[3]; if (a[2]) { ex = ex.toLowerCase(); ac = ac.toLowerCase(); } }
          else {
            um = a[2];
            const t1 = argType(it, a[0], Ex[0]), t2 = argType(it, a[1], Ex[1]);
            if (t1 !== t2 && !(t1 === 'const char *' && t2 === 'const char *')) it.err('C2672', `'Microsoft::VisualStudio::CppUnitTestFramework::Assert::${n}': no matching overloaded function found (template parameter 'T' is ambiguous: could be '${t1}' or '${t2}')`, nd);
            if (ex instanceof Obj || ex instanceof CVec || ex instanceof CMap || ex instanceof CSet || ex instanceof EnumVal || ex instanceof CPair) it.err('C2338', `Test writer must define specialization of ToString<const Q& q> for your class ${it.ctypeOf(ex)}.`, nd);
          }
          const eq = tol !== null ? Math.abs(num(ex) - num(ac)) <= tol : it.ceq(ex, ac, nd);
          if (n === 'AreEqual' && !eq) fail(it, nd, `Expected:<${toS(it, ex)}> Actual:<${toS(it, ac)}>`, userMsg(it, um));
          if (n === 'AreNotEqual' && eq) fail(it, nd, `Not Expected:<${toS(it, ex)}> Actual:<${toS(it, ac)}>`, userMsg(it, um));
          return;
        }
        case 'IsTrue': case 'IsFalse': {
          if (!a.length) it.err('C2660', `'Microsoft::VisualStudio::CppUnitTestFramework::Assert::${n}': function does not take 0 arguments`, nd);
          const v = it.truthy(a[0], nd);
          if (v !== (n === 'IsTrue')) fail(it, nd, '', userMsg(it, a[1]));
          return;
        }
        case 'Fail': fail(it, nd, '', userMsg(it, a[0])); return;
        case 'IsNull': case 'IsNotNull': it.err('KAPI', 'CappyC++ does not support pointers – Assert::IsNull/IsNotNull are not available', nd); return;
        case 'ExpectException': {
          const tn2 = targs && targs[0] ? targs[0].n : null;
          if (!tn2) it.err('C2783', "'void Microsoft::VisualStudio::CppUnitTestFramework::Assert::ExpectException(_FUNCTOR,const wchar_t *,const Microsoft::VisualStudio::CppUnitTestFramework::__LineInfo *)': could not deduce template argument for '_EXPECTEDEXCEPTION'", nd);
          try { it.callDelegate(a[0], [], nd); } catch (e) {
            if (e instanceof CsThrow && !e.assert) { const Cl = CEXC[tn2] || it.classes.get(tn2); if (Cl && it.isSub(e.ex.cls, Cl)) return; }
            throw e;
          }
          fail(it, nd, `Expected exception of type '${CEXC[tn2] ? 'class std::' + tn2 : 'class ' + tn2}' was not thrown`, userMsg(it, a[1]));
          return;
        }
      }
      it.err('C2039', `'${n}': is not a member of 'Microsoft::VisualStudio::CppUnitTestFramework::Assert'`, nd);
    },
  };
}
function failEx(msg) { const o = new Obj(AssertCls); o.f.Message = msg; o.f.InnerException = null; return o; }
const AssertCls = { name: 'AssertFailed', native: true, ns: 'kapi', base: null, kind: 'class', fields: new Map(), props: new Map(), methods: new Map(), ctors: [], ops: new Map(), ifaces: [], sv: {}, sinit: true };

/* ---------- GoogleTest ---------- */
const GTFatal = { gtfatal: true };
function gtPrint(it, v, node) {
  if (v instanceof Ref) v = v.get();
  if (v === null) return '(nullptr)';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (S(v)) return '"' + v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\t/g, '\\t') + '"';
  if (v instanceof N) {
    if (v.t === 'char') { const c = v.v; const sh = c === 39 ? "\\'" : c === 10 ? '\\n' : c === 0 ? '\\0' : c < 32 ? '\\x' + c.toString(16).toUpperCase() : String.fromCharCode(c); return c < 32 && c !== 10 && c !== 0 ? `'${sh}' (${c})` : `'${sh}' (${c}, 0x${c.toString(16).toUpperCase()})`; }
    if (isFloat(v)) return F.fmtRound(v.v);
    return String(v.v);
  }
  if (v instanceof EnumVal) return String(v.v);
  if (v instanceof CVec) return v.a.length ? '{ ' + v.a.map(x => gtPrint(it, x)).join(', ') + ' }' : '{}';
  if (v instanceof CSet) { const xs = it.setItems(v); return xs.length ? '{ ' + xs.map(x => gtPrint(it, x)).join(', ') + ' }' : '{}'; }
  if (v instanceof CMap) { const es = it.mapEntries(v); return es.length ? '{ ' + es.map(e => '(' + gtPrint(it, e[0]) + ', ' + gtPrint(it, e[1]) + ')').join(', ') + ' }' : '{}'; }
  if (v instanceof CPair) return '(' + gtPrint(it, it.pfirst(v)) + ', ' + gtPrint(it, it.psecond(v)) + ')';
  if (v instanceof Tup) return '(' + v.items.map(x => gtPrint(it, x)).join(', ') + ')';
  if (v instanceof Obj) {
    const Gc = it.classes.get('__G'); const ms = Gc && (Gc.methods.get('operator_shl') || []).filter(m => m.params.length === 2);
    if (ms && ms.length) { const s = new CStream('oss'); it.cwrite(s, v, node); return s.buf; }
    // gtest drukuje bajty obiektu (little-endian); dokładnie tylko dla pól int/bool/char bez dopełnienia
    const fs = Object.values(v.f).map(x => (x instanceof Ref ? x.get() : x)); const bytes = [];
    const ints = fs.length && fs.every(x => x instanceof N && ['int', 'unsigned', 'long'].includes(x.t));
    if (ints) for (const x of fs) { let u = Number(x.v) >>> 0; for (let i = 0; i < 4; i++) { bytes.push(u & 255); u >>>= 8; } }
    else { const n = fs.length * 4 || 1; for (let i = 0; i < n; i++) bytes.push(0); }
    const hx = b => b.toString(16).toUpperCase().padStart(2, '0');
    return `${bytes.length}-byte object <${bytes.map((b, i) => (i ? (i % 2 ? '-' : ' ') : '') + hx(b)).join('')}>`;
  }
  return it.cstr(v, { prec: 6 });
}
function gtHost(st) {
  const sink = (ok, fatal, text) => ({ __gtsink: true, failed: !ok, fatal, text, msg: '' });
  const which = (it, txt, v) => { const p = gtPrint(it, v); return txt === p ? `  ${txt}` : `  ${txt}\n    Which is: ${p}`; };
  const opTxt = { NE: '!=', LT: '<', LE: '<=', GT: '>', GE: '>=' };
  const exDesc = (it, e) => { if (e instanceof CsThrow && !e.assert) { const ex = e.ex; let c = ex.cls; let std = false; while (c) { if (c.cppEx) std = true; c = c.base; } return std ? `${exName(ex)} with description "${ex.f.Message}"` : 'an exception'; } return null; };
  const run = (it, f) => { try { it.callDelegate(f, [], null); return null; } catch (e) { if (e instanceof CsThrow && !e.assert) return e; throw e; } };
  return {
    knownType: n => n === 'GT',
    nativeClass: () => null,
    global(n, it) {
      if (n === 'GetParam') return () => { if (st.param === undefined) it.err('C3861', "'GetParam': identifier not found", null); return it.cloneV(st.param); };
      if (n === 'Values') return a => ({ __gtvals: a.map(x => (x instanceof Brace ? new Tup(x.items) : x)) });
      if (n === 'ValuesIn') return a => ({ __gtvals: a[0] instanceof CVec ? a[0].a.slice() : a[0] instanceof Arr ? a[0].a.slice() : [] });
      if (n === 'Range') return a => { const out = []; const s = a[2] ? num(a[2]) : 1; for (let x = num(a[0]); x < num(a[1]); x += s) out.push(mk(a[0].t, x)); return { __gtvals: out }; };
      if (n === 'Bool') return () => ({ __gtvals: [false, true] });
      return undefined;
    },
    callStatic(tn, n, args, nd, it) {
      if (tn !== 'GT') return NOPE;
      const a = args.map(x => (x instanceof Ref ? x.get() : x));
      const fatal = a[0];
      switch (n) {
        case 'end': { const s = a[0]; if (s && s.__gtsink && s.skip) { const t = new CsThrow(failEx(s.msg), nd.line); t.skip = true; t.assert = true; throw t; } if (s && s.__gtsink && s.failed) { st.fails.push({ msg: s.text + (s.msg ? '\n' + s.msg : ''), line: nd.line, file: nd.file }); if (s.fatal) throw GTFatal; } return; }
        case 'EQ': { const ok = it.ceq(a[3], a[4], nd); return sink(ok, fatal, `Expected equality of these values:\n${which(it, a[1], a[3])}\n${which(it, a[2], a[4])}`); }
        case 'NE': case 'LT': case 'LE': case 'GT': case 'GE': {
          const x = a[3], y = a[4]; const o = opTxt[n];
          const ok = n === 'NE' ? !it.ceq(x, y, nd) : n === 'LT' ? it.cless(x, y, nd) : n === 'LE' ? !it.cless(y, x, nd) : n === 'GT' ? it.cless(y, x, nd) : !it.cless(x, y, nd);
          return sink(ok, fatal, `Expected: (${a[1]}) ${o} (${a[2]}), actual: ${gtPrint(it, x)} vs ${gtPrint(it, y)}`);
        }
        case 'TRUE': case 'FALSE': { const v = it.truthy(a[2], nd); const want = n === 'TRUE'; return sink(v === want, fatal, `Value of: ${a[1]}\n  Actual: ${v}\nExpected: ${want}`); }
        case 'NEAR': { const x = num(a[4]), y = num(a[5]), d = num(a[6]); const diff = Math.abs(x - y); return sink(diff <= d, fatal, `The difference between ${a[1]} and ${a[2]} is ${F.fmtRound(diff)}, which exceeds ${a[3]}, where\n${a[1]} evaluates to ${F.fmtRound(x)},\n${a[2]} evaluates to ${F.fmtRound(y)}, and\n${a[3]} evaluates to ${F.fmtRound(d)}.`); }
        case 'DOUBLE_EQ': case 'FLOAT_EQ': {
          const x = num(a[3]), y = num(a[4]); const ok = x === y || ulps(x, y, n === 'FLOAT_EQ') <= 4;
          const p = v => F.fmtG(v, n === 'FLOAT_EQ' ? 9 : 17);
          const w = (t, v) => (t === p(v) ? `  ${t}` : `  ${t}\n    Which is: ${p(v)}`);
          return sink(ok, fatal, `Expected equality of these values:\n${w(a[1], x)}\n${w(a[2], y)}`);
        }
        case 'STREQ': case 'STRNE': { const ok = (a[3] === a[4]) === (n === 'STREQ'); return sink(ok, fatal, n === 'STREQ' ? `Expected equality of these values:\n${which(it, a[1], a[3])}\n${which(it, a[2], a[4])}` : `Expected: (${a[1]}) != (${a[2]}), actual: ${gtPrint(it, a[3])} vs ${gtPrint(it, a[4])}`); }
        case 'THROW': {
          const e = run(it, a[3]); const tn2 = a[4];
          if (!e) return sink(false, fatal, `Expected: ${a[1]} throws an exception of type ${a[2]}.\n  Actual: it throws nothing.`);
          const Cl = CEXC[tn2] || it.classes.get(tn2);
          if (Cl && it.isSub(e.ex.cls, Cl)) return sink(true, fatal, '');
          const d = exDesc(it, e);
          return sink(false, fatal, `Expected: ${a[1]} throws an exception of type ${a[2]}.\n  Actual: it throws ${d && d !== 'an exception' ? d : 'a different type'}.`);
        }
        case 'NO_THROW': { const e = run(it, a[2]); if (!e) return sink(true, fatal, ''); return sink(false, fatal, `Expected: ${a[1]} doesn't throw an exception.\n  Actual: it throws ${exDesc(it, e)}.`); }
        case 'ANY_THROW': { const e = run(it, a[2]); return sink(!!e, fatal, `Expected: ${a[1]} throws an exception.\n  Actual: it doesn't.`); }
        case 'SUCCEED': return sink(true, false, '');
        case 'FAIL': return sink(false, true, 'Failed');
        case 'ADD_FAILURE': return sink(false, false, 'Failed');
        case 'GTEST_SKIP': { const s = sink(true, true, ''); s.skip = true; return s; }
      }
      it.err('C3861', `'${n}': identifier not found`, nd);
    },
  };
}
function ulps(x, y, f) {
  const b = new DataView(new ArrayBuffer(8));
  if (f) { const u = v => { b.setFloat32(0, v); const i = b.getInt32(0); return i < 0 ? -2147483648 - i : i; }; return Math.abs(u(x) - u(y)); }
  const u = v => { b.setFloat64(0, v); const i = b.getBigInt64(0); return i < 0n ? -9223372036854775808n - i : i; }; const d = u(x) - u(y); return Number(d < 0n ? -d : d);
}

/* ---------- uruchamianie testów ---------- */
const hasAttr = (D, n) => (D.attrs || []).some(a => a.name === n);
const getAttr = (D, n) => (D.attrs || []).find(a => a.name === n);
CS.cpptest = function (files, fw, opts = {}) {
  fw = fw === 'gtest' ? 'gtest' : 'cppunit';
  const res = { tests: [], out: '' }; let it = null;
  const st = { fails: [], param: undefined };
  const H = fw === 'gtest' ? gtHost(st) : msHost(st);
  try {
    const names = cppFiles(files).filter(f => PR.isTestFile(f) || !hasMain(files[f]));
    const cmp = compile(files, names, fw);
    it = makeInterp(cmp, { stdin: '', maxSteps: opts.maxSteps || 3000000, host: H });
  } catch (e) { errOut(e, res, it); res.tests = []; CS.curFile = null; return clean(res); }
  const TOTAL = opts.totalSteps || 12000000; let used = 0;
  const lit = (D, a) => { const x = a.args[0]; return x && x.k === 'Lit' ? x.v : null; };
  try {
    if (fw === 'cppunit') {
      for (const D of it.U.types) {
        if (!hasAttr(D, 'TestClass')) continue;
        const Cl = it.classes.get(D.name);
        const ms = D.members.filter(m => m.k === 'Method');
        const by = n => ms.filter(m => hasAttr(m, n));
        const M = m => (Cl.methods.get(m.name) || []).find(x => x.line === m.line) || (Cl.methods.get(m.name) || [])[0];
        let clsErr = null;
        try { it.ensureStatic(Cl); for (const m of by('ClassInitialize')) it.invoke(M(m), null, [], m); } catch (e) { if (e instanceof CsError) throw e; clsErr = e; }
        for (const m of by('TestMethod')) {
          const T = { id: `${D.name}.${m.name}`, cls: D.name, name: m.name, status: 'pass', msg: '', file: m.file || D.file, line: m.line, ms: 0 };
          res.tests.push(T);
          if (hasAttr(m, 'Ignore')) { T.status = 'skip'; T.msg = 'Ignored'; continue; }
          if (clsErr) { report(it, T, clsErr, fw); continue; }
          const start = Date.now(); it.steps = 0; it.out = []; it.outLen = 0;
          let err = null, self = null;
          try {
            self = new Obj(Cl); it.initFieldDefaults(self, Cl); it.construct(Cl, self, [], m);
            for (const x of by('TestInitialize')) it.invoke(M(x), self, [], x);
            it.invoke(M(m), self, [], m);
          } catch (e) { err = e; }
          if (self && !(err instanceof CS.Timeout)) { try { for (const x of by('TestCleanup')) it.invoke(M(x), self, [], x); } catch (e) { if (!err) err = e; } }
          T.ms = Date.now() - start; used += it.steps;
          const out = it.out.map(s => s.t).join(''); if (out) { res.out += out; T.out = out; }
          if (err) report(it, T, err, fw);
          if (used > TOTAL) throw new CS.Timeout();
        }
        if (!clsErr) try { for (const m of by('ClassCleanup')) it.invoke(M(m), null, [], m); } catch (e) { if (e instanceof CsError) throw e; }
      }
    } else {
      // instancje TEST_P
      const inst = {};
      for (const D of it.U.types) { const a = getAttr(D, 'GTestInst'); if (!a) continue; const pre = a.args[0].v, suite = a.args[1].v; const Cl = it.classes.get(D.name); const g = (Cl.methods.get('gen') || [])[0]; it.ensureStatic(Cl); const v = it.invoke(g, null, [], g); const vals = v && v.__gtvals ? v.__gtvals : v instanceof CVec ? v.a : [v]; (inst[suite] = inst[suite] || []).push({ pre, vals }); }
      for (const D of it.U.types) {
        const a = getAttr(D, 'GTest'); if (!a) continue;
        const suite = a.args[0].v, name = a.args[1].v, kind = num(it.ev(a.args[2], { cls: null, self: null, sc: new CS.Scope(null) }));
        const Cl = it.classes.get(D.name);
        const body = (Cl.methods.get('TestBody') || [])[0];
        const runs = kind === 2 ? (inst[suite] || []).flatMap(x => x.vals.map((v, i) => ({ cls: `${x.pre}/${suite}`, name: `${name}/${i}`, param: v, id: `${x.pre}/${suite}.${name}/${i}` }))) : [{ cls: suite, name, id: `${suite}.${name}` }];
        if (kind === 2 && !runs.length) { res.tests.push({ id: `${suite}.${name}`, cls: suite, name, status: 'error', msg: `Parameterized test suite ${suite} is defined via TEST_P, but never instantiated. None of the test cases will run. Either no INSTANTIATE_TEST_SUITE_P is provided or the only ones provided expand to nothing.`, file: D.file, line: D.line, ms: 0, etype: 'gtest_uninstantiated' }); continue; }
        for (const R of runs) {
          const T = { id: R.id, cls: R.cls, name: R.name, status: 'pass', msg: '', file: D.file, line: D.line, ms: 0 };
          res.tests.push(T);
          if (/^DISABLED_/.test(name) || /^DISABLED_/.test(suite)) { T.status = 'skip'; T.msg = 'DISABLED'; continue; }
          const start = Date.now(); it.steps = 0; it.out = []; it.outLen = 0; st.fails = []; st.param = R.param;
          let err = null, self = null;
          const virt = (o, n) => { const ms = it.methodsByName(o.cls, n).filter(m => !m.params.length); return ms[0]; };
          try {
            self = new Obj(Cl); it.initFieldDefaults(self, Cl); it.construct(Cl, self, [], D);
            const su = virt(self, 'SetUp'); if (su) it.invokeVirtual(su, self, [], su, false);
            it.invoke(body, self, [], body);
          } catch (e) { if (e !== GTFatal) err = e; }
          if (self && !(err instanceof CS.Timeout)) { try { const td = virt(self, 'TearDown'); if (td) it.invokeVirtual(td, self, [], td, false); } catch (e) { if (e !== GTFatal && !err) err = e; } }
          T.ms = Date.now() - start; used += it.steps;
          const out = it.out.map(s => s.t).join(''); if (out) { res.out += out; T.out = out; }
          if (st.fails.length) { T.status = 'fail'; T.msg = st.fails.map(f => f.msg).join('\n\n'); T.line = st.fails[0].line; T.file = st.fails[0].file || T.file; }
          if (err) report(it, T, err, fw);
          if (used > TOTAL) throw new CS.Timeout();
        }
      }
    }
  } catch (e) {
    if (e instanceof CsError) { errOut(e, res, it); res.tests = []; }
    else if (e instanceof CS.Timeout) { res.err = 'Timeout'; res.timeout = true; }
    else { res.internal = true; res.err = 'CappyC++ internal error: ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : String(e)); }
  } finally { CS.curFile = null; }
  return clean(res);
};
function report(it, T, e, fw) {
  if (e instanceof CsThrow) {
    if (e.skip) { T.status = 'skip'; T.msg = 'Skipped'; return; }
    T.line = e.line || T.line; T.file = e.file || T.file;
    if (e.assert) { T.status = 'fail'; T.msg = e.ex.f.Message || ''; T.etype = 'assert'; return; }
    const ex = e.ex; const std = (() => { let c = ex.cls; while (c) { if (c.cppEx) return true; c = c.base; } return false; })();
    T.status = 'error'; T.etype = 'cpp_exception';
    T.msg = fw === 'gtest' ? (std ? `C++ exception with description "${ex.f.Message}" thrown in the test body.` : 'Unknown C++ exception thrown in the test body.') : `Unhandled C++ Exception: ${exName(ex)}${std ? ` – what(): "${ex.f.Message}"` : ''}`;
    return;
  }
  if (e instanceof Crash) { T.status = 'error'; T.etype = 'cpp_' + e.kind; T.line = e.line || T.line; T.file = e.file || T.file; T.msg = 'The test host process crashed: ' + (e.kind === 'divzero' ? 'Integer division by zero (0xC0000094).' : e.msg.replace(/^Expression: /, '')); return; }
  if (e instanceof CS.Timeout) { T.status = 'error'; T.etype = 'Timeout'; T.msg = 'Test timed out (infinite loop?)'; return; }
  if (e instanceof CS.StackOverflow || CS.isStackErr(e)) { T.status = 'error'; T.etype = 'cpp_stackoverflow'; T.msg = 'The test host process crashed: Stack overflow (0xC00000FD).'; return; }
  if (e instanceof CsError) throw e;
  throw e;
}
})(typeof window !== 'undefined' ? window : globalThis);
