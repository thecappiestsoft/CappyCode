/* ===== CappyMSTest: MSTest (Microsoft.VisualStudio.TestTools.UnitTesting) na interpreterze CappySharp =====
   CS.mstest(files)            -> { tests: [{ id, cls, name, status, msg, file, line, ms, etype }], out, err?, file?, line?, phase? }
   CS.script(files, main, in)  -> { out, err?, etype?, file?, line? }
   files = { 'Kalkulator.cs': '…', 'KalkulatorTests.cs': '…' } – jak projekt aplikacji konsolowej + projekt testów w jednym
   rozwiązaniu. Obsługiwane: [TestClass], [TestMethod], [DataTestMethod] + [DataRow(…)], [TestInitialize], [TestCleanup],
   [ClassInitialize], [ClassCleanup], [ExpectedException(typeof(T))], [Ignore], [TestCategory], [Description], [Priority],
   Assert.*, CollectionAssert.*, StringAssert.*. Wynik i komunikaty jak w Eksploratorze testów Visual Studio (MSTest 3). */
(function (G) {
'use strict';
const CS = G.CS;
const { Obj, N, Arr, Coll, EnumVal, TypeObj, TypeVal, Ref, CsThrow, CsError, Interp, mk, num, EXC, CLR, BObj } = CS;
const NOPE = Interp.NOPE;
const UT_NS = 'Microsoft.VisualStudio.TestTools.UnitTesting';

/* ---------- wyjątki MSTest ---------- */
function defUt(name, base) {
  const B = EXC[base];
  const C = Object.assign({}, B, { name, ns: UT_NS, base: B, fields: new Map(), props: new Map(), methods: new Map(), ctors: [], ops: new Map(), ifaces: [], sv: {} });
  EXC[name] = C; return C;
}
defUt('UnitTestAssertException', 'Exception'); defUt('AssertFailedException', 'UnitTestAssertException'); defUt('AssertInconclusiveException', 'UnitTestAssertException');

const TC = { name: 'TestContext', native: true, ns: UT_NS, base: EXC.object, kind: 'class', fields: new Map(), props: new Map(), methods: new Map(), ctors: [], ops: new Map(), ifaces: [], sv: {}, sinit: true,
  nget: { TestName: o => o.f.TestName || null } };
EXC.TestContext = TC;
const HOST_TYPES = new Set(['Assert', 'CollectionAssert', 'StringAssert', 'TestContext', 'TestClass', 'TestMethod', 'DataRow', 'DataTestMethod', 'ExpectedException']);

/* ---------- formatowanie wartości jak MSTest ---------- */
function fmtV(it, v) {
  if (v === null || v === undefined) return '(null)';
  if (v instanceof Ref) v = v.get();
  return it.str(v);
}
function clrType(it, v) {
  if (v === null || v === undefined) return '(null)';
  if (v instanceof N) return 'System.' + (CLR[v.t] || v.t);
  if (typeof v === 'string') return 'System.String';
  if (typeof v === 'boolean') return 'System.Boolean';
  if (v instanceof Obj) return it.clrName(v);
  return it.typeOf(v);
}
const isNum = v => v instanceof N && v.t !== 'char';
function eqv(it, a, b) {
  if (a instanceof Ref) a = a.get(); if (b instanceof Ref) b = b.get();
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  if (a instanceof N && b instanceof N) {
    if (a.t === 'char' || b.t === 'char') return a.t === b.t && a.v === b.v;
    if (typeof a.v === 'bigint' || typeof b.v === 'bigint') { try { return BigInt(a.v) === BigInt(b.v); } catch (e) { return num(a) === num(b); } }
    return a.v === b.v;
  }
  if (a instanceof EnumVal && b instanceof EnumVal) return a.e === b.e && a.v === b.v;
  if (a instanceof BObj && b instanceof BObj && a.kind === b.kind && (a.kind === 'DateTime' || a.kind === 'TimeSpan')) return it.str(a) === it.str(b) && JSON.stringify(Object.assign({}, a, { id: 0 })) === JSON.stringify(Object.assign({}, b, { id: 0 }));
  if (a instanceof Obj && !a.cls.native) return !!it.eq2(a, b);
  return a === b;
}
// czy typy statyczne „pasują” jak w generycznym AreEqual<T> (int/long/double – tak; string/int – nie)
function sameKind(a, b) {
  if (a === null || b === null || a === undefined || b === undefined) return true;
  if (isNum(a) && isNum(b)) return true;
  if (a instanceof N && b instanceof N) return a.t === b.t;
  return typeof a === typeof b && (a instanceof N) === (b instanceof N);
}

const exName = (it, tn) => { const C = it.nativeClass(tn) || it.classes.get(tn); return C && C.native ? (C.ns || 'System') + '.' + tn : tn; };
function host() {
  const fail = (it, nd, what, msg, user) => {
    const text = (`${what} failed. ` + (msg || '') + (user ? (msg ? ' ' : '') + user : '')).replace(/\s+$/, '');
    const ex = it.makeEx('AssertFailedException', text);
    const t = new CsThrow(ex, nd ? nd.line : it.line); t.file = (nd && nd.file) || it.file; t.assert = true; throw t;
  };
  const userMsg = (it, a, k) => {
    if (a.length <= k) return '';
    const m = a[k]; if (typeof m !== 'string') return m === null ? '' : it.str(m);
    if (a.length > k + 1) { try { return it.composite(m, a.slice(k + 1)); } catch (e) { return m; } }
    return m;
  };
  const items = (it, v, nd) => (v === null || v === undefined ? null : it.list(v, nd));
  const call = (it, f, nd) => it.callDelegate(f, [], nd);
  const typeOfArg = (it, targs, a0) => {
    if (targs && targs[0]) return targs[0].n;
    if (a0 instanceof TypeObj) return a0.ty.n;
    return null;
  };
  const isA = (it, ex, tn, exact) => {
    let c = ex.cls;
    if (exact) return c.name === tn;
    while (c) { if (c.name === tn) return true; c = c.base; } return false;
  };

  function throwsCheck(it, a, nd, targs, n, exact) {
    const tn = typeOfArg(it, targs, null) || 'Exception';
    const what = 'Assert.' + n;
    try { call(it, a[0], nd); } catch (e) {
      if (!(e instanceof CsThrow)) throw e;
      if (isA(it, e.ex, tn, exact)) return e.ex;
      if (n === 'ThrowsException') fail(it, nd, what, `Threw exception ${e.ex.cls.name}, but exception ${tn} was expected. Exception Message: ${e.ex.f.Message}`, userMsg(it, a, 1));
      fail(it, nd, what, `Expected exception type:<${exName(it, tn)}>${exact ? '' : ' or a derived type'}. Actual exception type:<${it.clrName(e.ex)}>.`, userMsg(it, a, 1));
    }
    if (n === 'ThrowsException') fail(it, nd, what, `No exception thrown. ${tn} exception was expected.`, userMsg(it, a, 1));
    fail(it, nd, what, `Expected exception type:<${exName(it, tn)}>${exact ? '' : ' or a derived type'} but no exception was thrown.`, userMsg(it, a, 1));
  }

  return {
    lenient: false,
    knownType: n => HOST_TYPES.has(n) || !!EXC[n],
    nativeClass: n => EXC[n] || null,
    callStatic(tn, n, args, nd, it, targs) {
      const a = args.map(x => (x instanceof Ref ? x.get() : x));
      const need = (k, m = 3) => { if (a.length < k) it.err('CS1501', `No overload for method '${n}' takes ${a.length} arguments`, nd); };
      if (tn === 'Assert') {
        const W = 'Assert.' + n;
        switch (n) {
          case 'AreEqual': case 'AreNotEqual': {
            need(2);
            const ex = a[0], ac = a[1];
            // AreEqual(double, double, delta[, msg])
            if (a.length >= 3 && isNum(a[2]) && isNum(ex) && isNum(ac)) {
              const d = num(a[2]), diff = Math.abs(num(ex) - num(ac));
              const ok = Number.isNaN(num(ex)) && Number.isNaN(num(ac)) ? true : diff <= d;
              if (n === 'AreEqual' && !ok) fail(it, nd, W, `Expected a difference no greater than <${fmtV(it, a[2])}> between expected value <${fmtV(it, ex)}> and actual value <${fmtV(it, ac)}>.`, userMsg(it, a, 3));
              if (n === 'AreNotEqual' && ok) fail(it, nd, W, `Expected a difference greater than <${fmtV(it, a[2])}> between expected value <${fmtV(it, ex)}> and actual value <${fmtV(it, ac)}>.`, userMsg(it, a, 3));
              return;
            }
            // AreEqual(string, string, ignoreCase[, msg])
            let ic = false, mk0 = 2;
            if (a.length >= 3 && typeof a[2] === 'boolean' && (typeof ex === 'string' || ex === null) && (typeof ac === 'string' || ac === null)) { ic = a[2]; mk0 = 3; }
            const same = sameKind(ex, ac);
            let ok = same && (ic && typeof ex === 'string' && typeof ac === 'string' ? ex.toLowerCase() === ac.toLowerCase() : eqv(it, ex, ac));
            if (n === 'AreEqual' && !ok) {
              if (!same) fail(it, nd, W, `Expected:<${fmtV(it, ex)} (${clrType(it, ex)})>. Actual:<${fmtV(it, ac)} (${clrType(it, ac)})>.`, userMsg(it, a, mk0));
              if (typeof ex === 'string' && typeof ac === 'string' && ex.toLowerCase() === ac.toLowerCase()) fail(it, nd, W, `Expected:<${ex}>. Case is different for actual value:<${ac}>.`, userMsg(it, a, mk0));
              fail(it, nd, W, `Expected:<${fmtV(it, ex)}>. Actual:<${fmtV(it, ac)}>.`, userMsg(it, a, mk0));
            }
            if (n === 'AreNotEqual' && ok) fail(it, nd, W, `Expected any value except:<${fmtV(it, ex)}>. Actual:<${fmtV(it, ac)}>.`, userMsg(it, a, mk0));
            return;
          }
          case 'AreSame': need(2); if (a[0] !== a[1] || (a[0] instanceof N)) fail(it, nd, W, '', userMsg(it, a, 2)); return;
          case 'AreNotSame': need(2); if (a[0] === a[1] && !(a[0] instanceof N)) fail(it, nd, W, '', userMsg(it, a, 2)); return;
          case 'IsTrue': case 'IsFalse': {
            need(1); const v = a[0];
            if (typeof v !== 'boolean' && v !== null) it.err('CS1503', `Argument 1: cannot convert from '${it.typeOf(v)}' to 'bool'`, nd);
            if (v !== (n === 'IsTrue')) fail(it, nd, W, '', userMsg(it, a, 1));
            return;
          }
          case 'IsNull': need(1); if (a[0] !== null && a[0] !== undefined) fail(it, nd, W, '', userMsg(it, a, 1)); return;
          case 'IsNotNull': need(1); if (a[0] === null || a[0] === undefined) fail(it, nd, W, '', userMsg(it, a, 1)); return;
          case 'IsInstanceOfType': case 'IsNotInstanceOfType': {
            need(1); const tn2 = typeOfArg(it, targs, a[1]); const v = a[0];
            const ok = v !== null && v !== undefined && it.isType(v, { n: tn2 });
            if (n === 'IsInstanceOfType' && !ok) fail(it, nd, W, ` Expected type:<${exName(it, tn2)}>. Actual type:<${clrType(it, v)}>.`, userMsg(it, a, targs && targs.length ? 1 : 2));
            if (n === 'IsNotInstanceOfType' && ok) fail(it, nd, W, ` Wrong Type:<${exName(it, tn2)}>. Actual type:<${clrType(it, v)}>.`, userMsg(it, a, targs && targs.length ? 1 : 2));
            return targs && targs.length ? v : undefined;
          }
          case 'Fail': fail(it, nd, W, '', userMsg(it, a, 0)); return;
          case 'Inconclusive': {
            const ex = it.makeEx('AssertInconclusiveException', ('Assert.Inconclusive failed. ' + userMsg(it, a, 0)).trim());
            const t = new CsThrow(ex, nd.line); t.file = nd.file; t.assert = true; throw t;
          }
          case 'ThrowsException': need(1); return throwsCheck(it, a, nd, targs, n, true);
          case 'ThrowsExactly': need(1); return throwsCheck(it, a, nd, targs, n, true);
          case 'Throws': need(1); return throwsCheck(it, a, nd, targs, n, false);
          case 'IsGreaterThan': case 'IsLessThan': case 'IsGreaterThanOrEqualTo': case 'IsLessThanOrEqualTo': {
            // MSTest 3.10: Assert.IsGreaterThan(lowerBound, value)
            need(2); const c = it.cmp(a[1], a[0], nd);
            const ok = { IsGreaterThan: c > 0, IsLessThan: c < 0, IsGreaterThanOrEqualTo: c >= 0, IsLessThanOrEqualTo: c <= 0 }[n];
            if (!ok) fail(it, nd, W, `Actual value <${fmtV(it, a[1])}> is not ${{ IsGreaterThan: 'greater than', IsLessThan: 'less than', IsGreaterThanOrEqualTo: 'greater than or equal to', IsLessThanOrEqualTo: 'less than or equal to' }[n]} expected value <${fmtV(it, a[0])}>.`, userMsg(it, a, 2));
            return;
          }
          case 'Equals': it.err('CS0619', "'Assert.Equals(object, object)' is obsolete: 'Assert.Equals should not be used for Assertions. Please use Assert.AreEqual & overloads instead.'", nd);
        }
        it.err('CS0117', `'Assert' does not contain a definition for '${n}'`, nd);
      }
      if (tn === 'CollectionAssert') {
        const W = 'CollectionAssert.' + n;
        switch (n) {
          case 'AreEqual': case 'AreNotEqual': {
            need(2); const x = items(it, a[0], nd), y = items(it, a[1], nd);
            let why = null;
            if (x === null || y === null) { if (x !== y) why = '(null)'; }
            else if (x.length !== y.length) why = '(Different number of elements.)';
            else for (let k = 0; k < x.length; k++) if (!eqv(it, x[k], y[k])) { why = `(Element at index ${k} do not match.)`; break; }
            if (n === 'AreEqual' && why) fail(it, nd, W, why, userMsg(it, a, 2));
            if (n === 'AreNotEqual' && !why) fail(it, nd, W, '', userMsg(it, a, 2));
            return;
          }
          case 'AreEquivalent': case 'AreNotEquivalent': {
            need(2); const x = items(it, a[0], nd), y = items(it, a[1], nd);
            const cnt = (l, v) => l.filter(z => eqv(it, z, v)).length;
            let why = null;
            if (x.length !== y.length) why = `Different number of elements. Expected:<${x.length}>. Actual:<${y.length}>.`;
            else for (const v of x) { const c1 = cnt(x, v), c2 = cnt(y, v); if (c1 !== c2) { why = `The expected collection contains ${c1} occurrence(s) of <${fmtV(it, v)}>. The actual collection contains ${c2} occurrence(s).`; break; } }
            if (n === 'AreEquivalent' && why) fail(it, nd, W, why, userMsg(it, a, 2));
            if (n === 'AreNotEquivalent' && !why) fail(it, nd, W, 'Both collections contain the same elements.', userMsg(it, a, 2));
            return;
          }
          case 'Contains': case 'DoesNotContain': {
            need(2); const x = items(it, a[0], nd); const has = x.some(v => eqv(it, v, a[1]));
            if (n === 'Contains' && !has) fail(it, nd, W, '', userMsg(it, a, 2));
            if (n === 'DoesNotContain' && has) fail(it, nd, W, '', userMsg(it, a, 2));
            return;
          }
          case 'AllItemsAreUnique': { need(1); const x = items(it, a[0], nd); for (let k = 0; k < x.length; k++) for (let j = 0; j < k; j++) if (eqv(it, x[j], x[k])) fail(it, nd, W, `Duplicate item found:<${fmtV(it, x[k])}>.`, userMsg(it, a, 1)); return; }
          case 'AllItemsAreNotNull': { need(1); const x = items(it, a[0], nd); if (x.some(v => v === null || v === undefined)) fail(it, nd, W, '', userMsg(it, a, 1)); return; }
          case 'IsSubsetOf': case 'IsNotSubsetOf': {
            need(2); const sub = items(it, a[0], nd), sup = items(it, a[1], nd); const ok = sub.every(v => sup.some(w => eqv(it, v, w)));
            if (n === 'IsSubsetOf' && !ok) fail(it, nd, W, '', userMsg(it, a, 2));
            if (n === 'IsNotSubsetOf' && ok) fail(it, nd, W, '', userMsg(it, a, 2));
            return;
          }
          case 'AllItemsAreInstancesOfType': { need(2); const x = items(it, a[0], nd); const tn2 = a[1] instanceof TypeObj ? a[1].ty.n : null; x.forEach((v, k) => { if (!it.isType(v, { n: tn2 })) fail(it, nd, W, `Element at index ${k} is not of expected type. Expected type:<${exName(it, tn2)}>. Actual type:<${clrType(it, v)}>.`, userMsg(it, a, 2)); }); return; }
        }
        it.err('CS0117', `'CollectionAssert' does not contain a definition for '${n}'`, nd);
      }
      if (tn === 'StringAssert') {
        const W = 'StringAssert.' + n; need(2);
        const s = a[0], p = a[1];
        if (typeof s !== 'string' && s !== null) it.err('CS1503', `Argument 1: cannot convert from '${it.typeOf(s)}' to 'string'`, nd);
        const ic = a.length > 2 && a[2] instanceof EnumVal && /IgnoreCase/.test(a[2].e.members.find(m => m.v === a[2].v).name);
        const S = x => (ic ? String(x).toLowerCase() : String(x));
        const verb = { Contains: 'contain', StartsWith: 'start with', EndsWith: 'end with', DoesNotMatch: 'match', Matches: 'match' }[n];
        if (!verb) it.err('CS0117', `'StringAssert' does not contain a definition for '${n}'`, nd);
        if (s === null) fail(it, nd, W, `The parameter 'value' is invalid. The value cannot be null.`, '');
        const ok = n === 'Contains' ? S(s).includes(S(p)) : n === 'StartsWith' ? S(s).startsWith(S(p)) : n === 'EndsWith' ? S(s).endsWith(S(p)) : false;
        if (!ok) fail(it, nd, W, `String '${s}' does not ${verb} string '${p}'. .`, userMsg(it, a, ic ? 3 : 2));
        return;
      }
      return NOPE;
    },
  };
}

/* ---------- budowanie programu z kilku plików ---------- */
const csFiles = files => Object.keys(files).filter(f => /\.cs$/i.test(f));
function compile(files, H) {
  const U = { usings: [], statics: [], types: [], top: [], line: 1 }; let topFile = null;
  const units = {};
  for (const f of csFiles(files)) {
    const u = CS.parse(files[f], f); units[f] = u;
    U.statics.push(...u.statics); U.types.push(...u.types);
    if (u.top.length) {
      if (topFile) { const t = u.top[0]; throw new CsError('CS8802', 'Only one compilation unit can have top-level statements.', t.line, t.col, f); }
      topFile = f; U.top = u.top;
    }
  }
  U.topFile = topFile;
  crossProject(files, units);
  return U;
}
// Projekt testów to osobny projekt: widzi tylko PUBLICZNE typy aplikacji (CS0122) i tylko po dodaniu using przestrzeni nazw (CS0246)
const isTestSrc = (f, src) => /Microsoft\.VisualStudio\.TestTools\.UnitTesting|\[TestClass/.test(src);
function crossProject(files, units) {
  const app = []; // { name, ns, pub }
  for (const [f, u] of Object.entries(units)) if (!isTestSrc(f, files[f])) for (const D of u.types) app.push({ name: D.name, ns: D.ns || null, pub: D.access === 'public' });
  const allNs = new Set(); for (const u of Object.values(units)) for (const n of u.nss || []) { const p = n.split('.'); for (let k = 1; k <= p.length; k++) allNs.add(p.slice(0, k).join('.')); }
  // using X; – przestrzeń nazw musi istnieć (System…, MSTest albo zadeklarowana w rozwiązaniu)
  for (const f of Object.keys(units)) {
    let toks; try { toks = CS.lex(files[f]); } catch (e) { continue; }
    for (let k = 0; k < toks.length; k++) {
      if (!(toks[k].t === 'kw' && toks[k].v === 'using') || (toks[k - 1] && !(toks[k - 1].t === 'op' && (toks[k - 1].v === ';' || toks[k - 1].v === '{' || toks[k - 1].v === '}')))) continue;
      const parts = []; let j = k + 1;
      if (toks[j] && (toks[j].v === 'static' || toks[j].v === '(' || toks[j].v === 'var')) continue;
      if (toks[j + 1] && toks[j + 1].v === '=') continue;
      while (toks[j] && toks[j].t === 'id') { parts.push(toks[j]); if (toks[j + 1] && toks[j + 1].v === '.') j += 2; else { j++; break; } }
      if (!parts.length || !(toks[j] && toks[j].v === ';')) continue;
      const name = parts.map(t => t.v).join('.');
      if (/^(System|Microsoft)(\.|$)/.test(name) || allNs.has(name)) continue;
      let bad = 0; while (bad < parts.length - 1 && allNs.has(parts.slice(0, bad + 1).map(t => t.v).join('.'))) bad++;
      const t = parts[bad];
      if (bad) throw new CsError('CS0234', `The type or namespace name '${t.v}' does not exist in the namespace '${parts.slice(0, bad).map(x => x.v).join('.')}' (are you missing an assembly reference?)`, t.line, t.col, f);
      throw new CsError('CS0246', `The type or namespace name '${t.v}' could not be found (are you missing a using directive or an assembly reference?)`, t.line, t.col, f);
    }
  }
  if (!app.length) return;
  for (const [f, u] of Object.entries(units)) {
    if (!isTestSrc(f, files[f])) continue;
    const mine = new Set(u.types.map(D => D.name));
    const seesNs = ns => !ns || (u.nss || []).some(n => n === ns || n.startsWith(ns + '.')) || u.usings.some(x => x.n === ns);
    let toks; try { toks = CS.lex(files[f]); } catch (e) { continue; }
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k]; if (t.t !== 'id') continue;
      const prev = toks[k - 1];
      if (prev && prev.t === 'op' && (prev.v === '.' || prev.v === '?.')) continue;
      if (prev && prev.t === 'kw' && (prev.v === 'namespace' || prev.v === 'using')) continue;
      if (mine.has(t.v)) continue;
      const A = app.find(x => x.name === t.v); if (!A) continue;
      // nazwa przestrzeni użyta wprost: Sklep.Koszyk – też OK
      const next = toks[k + 1];
      if (!seesNs(A.ns) && !(next && next.v === '.' && false)) throw new CsError('CS0246', `The type or namespace name '${t.v}' could not be found (are you missing a using directive or an assembly reference?)`, t.line, t.col, f);
      if (!A.pub) throw new CsError('CS0122', `'${t.v}' is inaccessible due to its protection level`, t.line, t.col, f);
    }
  }
}
function errOut(e, res, it) {
  CS.classify(e, res, it);
  if (e instanceof CsError) { res.file = e.file || null; res.phase = 'compile'; if (res.file) res.err = `${res.file}(${e.line},${e.col}): error ${e.code}: ${e.message}`; }
  else if (e instanceof CsThrow) { res.file = e.file || (it && it.file) || null; }
  else if (it && res.line) res.file = it.file || null;
  return res;
}

CS.script = function (files, main, stdin, opts = {}) {
  const res = { out: '' }; let it = null;
  try {
    const U = compile(files);
    it = new Interp(U, { stdin: stdin || '', echo: opts.echo !== false, maxSteps: opts.maxSteps || 3000000, host: host() });
    CS.curFile = () => it.file;
    if (CS.check) CS.check(it);
    it.run();
  } catch (e) { errOut(e, res, it); }
  finally { CS.curFile = null; }
  if (it && res.phase !== 'compile') res.out = it.out.map(s => s.t).join('');
  delete res.segs;
  return clean(res);
};
function clean(r) { for (const k of Object.keys(r)) if (r[k] === null || r[k] === undefined) delete r[k]; return r; }

/* ---------- uruchamianie testów ---------- */
const hasAttr = (m, n) => (m.attrs || []).some(a => a.name === n);
const getAttrs = (m, n) => (m.attrs || []).filter(a => a.name === n);

CS.mstest = function (files, opts = {}) {
  const res = { tests: [], out: '' }; let it = null;
  const H = host();
  try {
    const U = compile(files);
    it = new Interp(U, { stdin: '', maxSteps: opts.maxSteps || 3000000, host: H });
    CS.curFile = () => it.file;
    if (CS.check) CS.check(it);
  } catch (e) { errOut(e, res, it); res.tests = []; CS.curFile = null; delete res.segs; return clean(res); }
  const warn = [];
  const sfr = C => ({ cls: C, self: null, sc: new CS.Scope(null) });
  const t0 = Date.now(); const TOTAL = opts.totalSteps || 12000000; let used = 0;
  try {
    for (const D of it.U.types) {
      if (!hasAttr(D, 'TestClass')) continue;
      const C = it.classes.get(D.name); if (!C) continue;
      const full = (D.ns ? D.ns + '.' : '') + D.name;
      if (D.access !== 'public') { warn.push(`UTA001: TestClass attribute defined on non-public class ${full}`); continue; }
      const methods = D.members.filter(m => m.k === 'Method');
      const byAttr = n => methods.filter(m => hasAttr(m, n));
      const inits = byAttr('TestInitialize'), cleans = byAttr('TestCleanup');
      const cinit = byAttr('ClassInitialize'), cclean = byAttr('ClassCleanup');
      const tests = methods.filter(m => hasAttr(m, 'TestMethod') || hasAttr(m, 'DataTestMethod'));
      if (!tests.length) continue;
      const M = m => (C.methods.get(m.name) || []).find(x => x.line === m.line) || (C.methods.get(m.name) || [])[0];
      const runTests = [];
      for (const m of tests) {
        if (m.access !== 'public' || m.isStatic || (m.ret && m.ret.n !== 'void' && m.ret.n !== 'Task')) { warn.push(`UTA007: Method ${m.name} defined in class ${full} does not have correct signature. Test method marked with the [TestMethod] attribute must be non-static, public, return-type as void and should not take any parameter.`); continue; }
        const rows = getAttrs(m, 'DataRow');
        if (!rows.length && !hasAttr(m, 'DynamicData') && m.params.length) { warn.push(`UTA007: Method ${m.name} defined in class ${full} does not have correct signature. Test method marked with the [TestMethod] attribute must be non-static, public, return-type as void and should not take any parameter.`); continue; }
        runTests.push({ m, rows });
      }
      if (!runTests.length) continue;
      // [ClassInitialize]
      let classErr = null;
      try { it.ensureStatic(C); for (const ci of cinit) { const mm = M(ci); it.invoke(mm, null, mm.params.map(() => new Obj(TC)), mm); } }
      catch (e) { if (e instanceof CsThrow) classErr = e; else throw e; }
      for (const { m, rows } of runTests) {
        const ignored = hasAttr(m, 'Ignore');
        let variants = rows.length ? rows.slice() : [];
        // [DynamicData(nameof(Dane))] – statyczna właściwość lub metoda zwracająca IEnumerable<object[]>
        const dyn = getAttrs(m, 'DynamicData')[0];
        if (dyn) {
          const fr = sfr(C); const src = it.ev(dyn.args[0], fr);
          let data;
          try {
            const meth = (C.methods.get(src) || []).find(x => x.isStatic && !x.params.length);
            data = meth ? it.invoke(meth, null, [], meth) : it.getStaticMember(C.name, src, dyn, fr);
            for (const r of it.list(data, dyn)) variants.push({ vals: r instanceof Arr ? r.a.slice() : [r], named: {} });
          } catch (e) { if (!(e instanceof CsThrow)) throw e; variants.push({ vals: [], named: {}, err: e }); }
        }
        if (!variants.length) variants = [null];
        for (const row of variants) {
          let args = [], dname = m.name, badRow = null;
          if (row) {
            const fr = sfr(C);
            if (row.vals) { args = row.vals; if (row.err) badRow = row.err; }
            else try { args = row.args.map(e => it.ev(e, fr)); } catch (e) { if (e instanceof CsError) throw e; badRow = e; }
            // params object[] / string[] w DataRow(…) – jeden argument-tablica
            if (row.args && row.args.length === 1 && args[0] instanceof Arr && m.params.length > 1) args = args[0].a.slice();
            const shown = row.named.DisplayName ? it.ev(row.named.DisplayName, fr) : null;
            dname = shown || `${m.name} (${args.map(v => (typeof v === 'string' ? `"${v}"` : v === null ? 'null' : fmtV(it, v))).join(',')})`;
          }
          const T = { id: `${full}.${dname}`, cls: D.name, name: dname, status: 'pass', msg: '', file: m.file || D.file, line: m.line, ms: 0 };
          res.tests.push(T);
          if (ignored) { T.status = 'skip'; T.msg = ''; continue; }
          if (classErr) { T.status = 'fail'; T.msg = `Class Initialization method ${full}.${cinit[0].name} threw exception. ${it.clrName(classErr.ex)}: ${classErr.ex.f.Message}.`; T.etype = classErr.ex.cls.name; continue; }
          const start = Date.now(); it.steps = 0; it.out = []; it.outLen = 0;
          const exp = getAttrs(m, 'ExpectedException')[0];
          let expT = null, derived = false;
          if (exp) { const v = it.ev(exp.args[0], sfr(C)); expT = v instanceof TypeObj ? v.ty.n : null; if (exp.args[1]) derived = it.ev(exp.args[1], sfr(C)) === true; if (exp.named.AllowDerivedTypes) derived = it.ev(exp.named.AllowDerivedTypes, sfr(C)) === true; }
          let err = null;
          let self = null;
          try {
            if (badRow) throw badRow;
            const mm = M(m);
            if (row && args.length !== mm.params.filter(p => !p.def).length && args.length !== mm.params.length && !mm.params.some(p => p.mod === 'params')) {
              T.status = 'fail'; T.msg = `Parameter count mismatch.`; T.etype = 'TargetParameterCountException'; continue;
            }
            const cargs = args.map((v, k) => (mm.params[k] ? convArg(it, v, mm.params[k], m) : v));
            self = new Obj(C); it.initFieldDefaults(self, C); it.construct(C, self, [], m);
            for (const x of inits) { const im = M(x); it.invoke(im, self, [], im); }
            it.invoke(mm, self, cargs, mm);
          } catch (e) { err = e; }
          // [TestCleanup] – zawsze, także po porażce
          if (self && !(err instanceof CS.Timeout)) {
            try { for (const x of cleans) { const cm = M(x); it.invoke(cm, self, [], cm); } }
            catch (e) { if (!err) err = e; }
          }
          T.ms = Date.now() - start;
          used += it.steps;
          const out = it.out.map(s => s.t).join(''); if (out) { res.out += out; T.out = out; }
          if (expT) {
            if (!err) { T.status = 'fail'; T.msg = `Test method ${full}.${m.name} did not throw expected exception ${exName(it, expT)}.`; T.etype = 'AssertFailedException'; continue; }
            if (err instanceof CsThrow && !err.assert && (err.ex.cls.name === expT || (derived && (() => { let c = err.ex.cls; while (c) { if (c.name === expT) return true; c = c.base; } return false; })()))) continue;
            if (err instanceof CsThrow && !err.assert) { T.status = 'fail'; T.msg = `Test method ${full}.${m.name} threw exception ${it.clrName(err.ex)}, but exception ${exName(it, expT)} was expected. Exception message: ${it.clrName(err.ex)}: ${err.ex.f.Message}`; T.etype = err.ex.cls.name; T.line = err.line || T.line; T.file = err.file || T.file; continue; }
          }
          if (err) report(it, T, err, full, m);
          if (used > TOTAL) throw new CS.Timeout();
        }
      }
      try { for (const cc of cclean) { const mm = M(cc); it.invoke(mm, null, [], mm); } } catch (e) { if (!(e instanceof CsThrow)) throw e; warn.push(`Class Cleanup method ${full}.${cclean[0].name} failed. Error Message: ${it.clrName(e.ex)}: ${e.ex.f.Message}.`); }
    }
  } catch (e) {
    if (e instanceof CsError) { errOut(e, res, it); res.tests = []; }
    else if (e instanceof CS.Timeout) { res.err = 'Timeout'; res.timeout = true; }
    else { res.internal = true; res.err = 'CappySharp internal error: ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : String(e)); }
  } finally { CS.curFile = null; }
  if (warn.length) res.warn = warn;
  delete res.segs;
  return clean(res);
};
function convArg(it, v, p, nd) {
  const t = p.type;
  try { const r = it.conv(v, t, false, nd, true); if (r !== NOPE) return r; } catch (e) { if (!(e instanceof CsError)) throw e; }
  // DataRow przekazuje object – konwersja jak w refleksji (int -> long/double itd.)
  if (v instanceof N && CS.NUMS.has(t.n)) return mk(t.n, num(v));
  const ex = it.makeEx('ArgumentException', `Object of type '${v === null ? 'null' : 'System.' + (v instanceof N ? CLR[v.t] : typeof v === 'string' ? 'String' : it.typeOf(v))}' cannot be converted to type 'System.${CLR[t.n] || (t.n === 'string' ? 'String' : t.n)}'.`);
  throw new CsThrow(ex, nd.line);
}
function report(it, T, e, full, m) {
  if (e instanceof CsThrow) {
    const ex = e.ex; T.line = e.line || T.line; T.file = e.file || T.file; T.etype = ex.cls.name;
    if (ex.cls.name === 'AssertInconclusiveException') { T.status = 'skip'; T.msg = ex.f.Message; return; }
    T.status = 'fail';
    if (ex.cls.name === 'AssertFailedException') { T.msg = ex.f.Message; return; }
    T.status = 'error';
    T.msg = `Test method ${full}.${m.name} threw exception: ${it.clrName(ex)}: ${ex.f.Message}`;
    return;
  }
  if (e instanceof CS.Timeout) { T.status = 'error'; T.etype = 'Timeout'; T.msg = 'Test exceeded execution timeout period.'; return; }
  if (e instanceof CS.StackOverflow || CS.isStackErr(e)) { T.status = 'error'; T.etype = 'StackOverflowException'; T.msg = 'The active test run was aborted. Reason: Test host process crashed : Stack overflow.'; return; }
  if (e instanceof CsError) throw e;
  if (e instanceof CS.Exit) { T.status = 'error'; T.msg = 'Environment.Exit() was called.'; return; }
  throw e;
}
})(typeof window !== 'undefined' ? window : globalThis);
