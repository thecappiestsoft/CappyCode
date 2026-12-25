/* ===== CappyC++: projekt – wszystkie pliki .h/.cpp -> jedno drzewo CappySharp =====
   1) preprocesor + tokeny + struktura każdego pliku, 2) wspólny kontekst (klasy, enumy, prototypy, definicje poza klasą),
   3) emisja tokenów CappySharp, 4) scalenie klas partial (prototyp + definicja Klasa::metoda), wirtualność jak w C++,
   5) sprawdzenia jak w MSVC: #include (C2065/C3861), using namespace std, brakujące definicje (LNK2019). */
(function (G) {
'use strict';
const CS = G.CS;
const C = CS.cpp;
const { isT, isId, word, op, idt, parseType, declHead, typeStart, closeP, STDT, STDF, NEED, HDRS } = C;
const cerr = CS.cppErr;
const isTestFile = f => /(^|\/)test[^/]*$|_test\.\w+$|Tests?\.\w+$|_tests?\.\w+$/i.test(f);
const isCppFile = f => /\.(cpp|h|hpp|cc|cxx)$/i.test(f);
C.isTestFile = isTestFile;

function load(files, names) {
  const P = {};
  for (const f of names) {
    const pp = C.prep(files[f], f);
    const T = C.lexCpp(pp.src, f);
    P[f] = { file: f, src: files[f], pp, T, items: null };
  }
  return P;
}
// wspólny kontekst: nazwy typów, enumy (bez zakresu – nazwy wartości widoczne globalnie), aliasy, klasy i ich składniki
function buildCtx(P) {
  const ctx = { types: new Set(), enums: new Map(), unscoped: Object.create(null), aliases: Object.create(null), classes: new Map(), funcDefs: new Set(), funcProtos: new Set(), outDefs: new Set(), defs: Object.create(null), localNames: new Set(), curCls: null, inMethod: false };
  ctx.baseOf = (cls, n) => { let c = ctx.classes.get(cls); const seen = new Set(); while (c && !seen.has(c)) { seen.add(c); const b = c.bases.find(x => x.name === n); if (b) return true; c = c.bases.length ? ctx.classes.get(c.bases[0].name) : null; } return false; };
  // nazwy klas (także deklaracje zapowiadające) – potrzebne zanim zaczniemy czytać typy
  for (const F of Object.values(P)) { Object.assign(ctx.defs, F.pp.defs); for (let k = 0; k < F.T.length - 1; k++) { const t = F.T[k]; if ((isT(t, 'class') || isT(t, 'struct') || isT(t, 'enum')) && isId(F.T[k + 1]) && !isT(F.T[k - 1], 'enum')) ctx.types.add(F.T[k + 1].v); if (isT(t, 'enum') && (isT(F.T[k + 1], 'class') || isT(F.T[k + 1], 'struct')) && isId(F.T[k + 2])) ctx.types.add(F.T[k + 2].v); if (isId(t, 'TEST_CLASS') && isT(F.T[k + 1], '(') && isId(F.T[k + 2])) ctx.types.add(F.T[k + 2].v); } }
  for (const F of Object.values(P)) F.items = C.structure(F.T, F.file, ctx);
  for (const F of Object.values(P)) for (const it of F.items) {
    if (it.k === 'enum') { ctx.enums.set(it.name, it); if (!it.scoped) for (const m of it.members) ctx.unscoped[m] = it.name; }
    if (it.k === 'alias') { const ty = parseType(F.T, it.from, ctx, F.file); if (!ty) throw cerr('C2061', `syntax error: identifier '${F.T[it.from].v}'`, F.T[it.from], F.file); ctx.aliases[it.name] = { toks: ty.toks, base: ty.base }; ctx.types.add(it.name); }
  }
  for (const F of Object.values(P)) for (const it of F.items) {
    if (it.k === 'class') {
      if (ctx.classes.has(it.name) && ctx.classes.get(it.name).item) throw cerr('C2011', `'${it.name}': '${it.kw}' type redefinition`, it.tok, F.file);
      ctx.classes.set(it.name, scanClass(it, F, ctx));
    }
    if (it.k === 'func') {
      if (it.qual) { if (!it.proto) ctx.outDefs.add(it.qual + '::' + it.name); }
      else if (it.proto) ctx.funcProtos.add(it.name); else ctx.funcDefs.add(it.name);
    }
  }
  return ctx;
}
// składniki klasy: prototypy metod (dostęp, static, virtual), konstruktory, pola typu klasowego (trzeba je skonstruować)
function scanClass(it, F, ctx) {
  const T = F.T; const info = { item: it, file: F.file, bases: it.bases.filter(b => b.name !== 'Test' && b.name !== 'TestWithParam'), fixture: it.bases.some(b => b.name === 'Test' || b.name === 'TestWithParam'), methods: new Map(), ctors: [], fields: [], needCtor: [], pure: false, friends: [] };
  let acc = it.kw === 'struct' ? 'public' : 'private';
  let k = it.from;
  const ctxCls = ctx.curCls; ctx.curCls = it.name;
  while (k < it.to) {
    const t = T[k];
    if ((isT(t, 'public') || isT(t, 'private') || isT(t, 'protected')) && isT(T[k + 1], ':')) { acc = t.v; k += 2; continue; }
    if (isT(t, ';')) { k++; continue; }
    if (isId(t) && /^TEST_(METHOD|METHOD_INITIALIZE|METHOD_CLEANUP|CLASS_INITIALIZE|CLASS_CLEANUP)$/.test(t.v)) { const c = closeP(T, k + 1, F.file); const e = skipBody(T, c + 1, F.file); k = e; continue; }
    if (isId(t, 'BEGIN_TEST_METHOD_ATTRIBUTE')) { while (k < it.to && !isId(T[k], 'END_TEST_METHOD_ATTRIBUTE')) k++; k = closeP(T, k + 1, F.file) + 1; continue; }
    if (isT(t, 'using') || isT(t, 'typedef') || isT(t, 'enum') || (isT(t, 'friend') && (isT(T[k + 1], 'class') || isT(T[k + 1], 'struct')))) { k = skipDecl(T, k, F.file); continue; }
    if (isT(t, 'class') || isT(t, 'struct')) throw cerr('KAPI', 'CappyC++ does not support nested classes – declare the class outside', t, F.file);
    if (isT(t, 'template')) throw cerr('KAPI', 'CappyC++ does not support templates – write the function for a concrete type', t, F.file);
    const friend = isT(t, 'friend');
    const d = declHead(T, friend ? k + 1 : k, F.file, friend ? null : it.name, ctx);
    if (!d) throw cerr('C2059', `syntax error: '${t.v}'`, t, F.file);
    if (d.isFunc) {
      let j = d.after; let body = false, init = null;
      if (isT(T[j], ':') && d.isCtor) { let q = j; let dd = 0; for (; q < it.to; q++) { if (isT(T[q], '(') || isT(T[q], '{') && dd > 0) dd++; if (isT(T[q], ')')) dd--; if (isT(T[q], '{') && dd === 0) break; } init = [j + 1, q]; j = q; }
      if (isT(T[j], '{')) { body = true; j = skipBody(T, j, F.file); } else if (isT(T[j], '=')) { j = skipDecl(T, j, F.file); } else if (isT(T[j], ';')) j++;
      else throw cerr('C2143', `syntax error: missing ';' before '${T[j].v}'`, T[j], F.file);
      const np = countParams(T, d.pFrom, d.pTo);
      if (friend) { info.friends.push(d); k = j; continue; }
      if (d.isCtor) info.ctors.push({ np, body, acc, init, d });
      else if (!d.isDtor) {
        const m = { name: d.name, np, acc, isStatic: d.spec.has('static'), virt: d.spec.has('virtual'), override: d.quals.has('override'), pure: d.quals.has('pure'), body, d };
        if (m.pure) info.pure = true;
        const l = info.methods.get(d.name) || []; l.push(m); info.methods.set(d.name, l);
      }
      k = j; continue;
    }
    // pole(a): Typ a = 1, b;
    const e = skipDecl(T, k, F.file);
    if (!d.noName) {
      const isStatic = d.spec.has('static');
      // nazwy wszystkich deklaratorów
      let q = d.type.end; let dep = 0;
      for (; q < e; q++) { const x = T[q]; if (isT(x, '(') || isT(x, '{') || isT(x, '[')) dep++; else if (isT(x, ')') || isT(x, '}') || isT(x, ']')) dep--; else if (!dep && isId(x) && (isT(T[q - 1], ',') || q === d.type.end || isT(T[q - 1], '&'))) {
        let a = q + 1; const hasInit = isT(T[a], '=') || isT(T[a], '{') || isT(T[a], '(');
        const isRef = isT(T[q - 1], '&') || !!(d.type.ref && d.type.ref !== '&&');
        info.fields.push({ name: x.v, prim: d.type.prim, isStatic, hasInit, acc, ref: isRef });
        if (!d.type.prim && !hasInit && !isStatic && !isRef && !isT(T[a], '[')) info.needCtor.push(x.v);
      } }
    }
    k = e;
  }
  ctx.curCls = ctxCls;
  return info;
}
function skipBody(T, k, file) { let d = 0; for (let j = k; j < T.length; j++) { if (isT(T[j], '{')) d++; else if (isT(T[j], '}')) { d--; if (!d) return j + 1; } if (T[j].t === 'eof') break; } throw cerr('C1075', "'{': no matching token found", T[k], file); }
function skipDecl(T, k, file) { let d = 0; for (let j = k; j < T.length; j++) { if (isT(T[j], '(') || isT(T[j], '{') || isT(T[j], '[')) d++; else if (isT(T[j], ')') || isT(T[j], '}') || isT(T[j], ']')) d--; else if (!d && isT(T[j], ';')) return j + 1; if (T[j].t === 'eof') break; } throw cerr('C2143', "syntax error: missing ';' before '}'", T[k], file); }
function countParams(T, a, b) { if (a === b || (isT(T[a], 'void') && b === a + 1)) return 0; let n = 1, d = 0; for (let j = a; j < b; j++) { if (isT(T[j], '(') || isT(T[j], '<') || isT(T[j], '{')) d++; else if (isT(T[j], ')') || isT(T[j], '>') || isT(T[j], '}')) d--; else if (!d && isT(T[j], ',')) n++; } return n; }

/* ---------- emisja pliku ---------- */
function emitFile(F, ctx) {
  const T = F.T, file = F.file;
  const em = C.Emitter(T, file, ctx, F.pp.src);
  const out = em.out;
  const E = (...ts) => out.push(...ts);
  const W = (t, v) => word(t, v), O = (t, v) => op(t, v), ID = (t, v) => idt(t, v);
  const strT = (t, v) => ({ t: 'str', v, line: t.line, col: t.col, file });
  const numT = (t, v) => ({ t: 'num', v: { v, k: 'int', raw: String(v) }, line: t.line, col: t.col, file });
  const close = em.close;
  const G_OPEN = t => E(W(t, 'public'), W(t, 'static'), ID(t, 'partial'), W(t, 'class'), ID(t, '__G'), O(t, '{'));
  for (const it of F.items) {
    ctx.localNames = new Set();
    switch (it.k) {
      case 'usingns': case 'usingdecl': case 'alias': case 'fwd': break;
      case 'enum': {
        const t = it.tok; E(W(t, 'public'), W(t, 'enum'), ID(t, it.name), O(t, '{'));
        const ps = em.splitTop(it.from, it.to, ',');
        ps.forEach(([a, b], n) => { if (a >= b) return; if (n) E(O(T[a], ',')); E(ID(T[a], T[a].v)); if (isT(T[a + 1], '=')) { E(O(T[a + 1], '=')); em.xexpr(a + 2, b); } });
        E(O(T[it.to], '}'));
        break;
      }
      case 'class': emitClass(it); break;
      case 'func': emitFunc(it); break;
      case 'var': emitGlobal(it); break;
      case 'gtest': {
        const t = it.tok; const kind = it.kind === 'TEST' ? 0 : it.kind === 'TEST_F' ? 1 : 2;
        if (kind && !ctx.classes.has(it.suite)) throw cerr('C2065', `'${it.suite}': undeclared identifier`, it.suiteTok, file);
        E(O(t, '['), ID(t, 'GTest'), O(t, '('), strT(t, it.suite), O(t, ','), strT(t, it.name), O(t, ','), numT(t, kind), O(t, ')'), O(t, ']'));
        E(W(t, 'public'), W(t, 'class'), ID(it.nameTok, it.suite + '_' + it.name + '_Test'));
        if (kind) E(O(t, ':'), ID(it.suiteTok, it.suite));
        E(O(t, '{'), W(t, 'public'), W(t, 'void'), ID(it.nameTok, 'TestBody'), O(t, '('), O(t, ')'), O(T[it.from - 1], '{'));
        const sv = ctx.curCls; ctx.curCls = kind ? it.suite : null; ctx.inMethod = true;
        em.stmts(it.from, it.to); ctx.curCls = sv; ctx.inMethod = false;
        E(O(T[it.to], '}'), O(T[it.to], '}'));
        break;
      }
      case 'ginst': {
        const t = it.tok;
        if (!ctx.classes.has(it.suite)) throw cerr('C2065', `'${it.suite}': undeclared identifier`, t, file);
        E(O(t, '['), ID(t, 'GTestInst'), O(t, '('), strT(t, it.prefix), O(t, ','), strT(t, it.suite), O(t, ')'), O(t, ']'));
        E(W(t, 'public'), W(t, 'static'), W(t, 'class'), ID(t, '__inst_' + it.prefix + '_' + it.suite), O(t, '{'), W(t, 'public'), W(t, 'static'), W(t, 'object'), ID(t, 'gen'), O(t, '('), O(t, ')'), O(t, '{'), W(t, 'return'));
        const a = T.indexOf(it.gen[0]), b = T.indexOf(it.gen[it.gen.length - 1]) + 1; em.xexpr(a, b);
        E(O(t, ';'), O(t, '}'), O(t, '}'));
        break;
      }
    }
  }
  E({ t: 'eof', v: '<EOF>', line: T[T.length - 1].line, col: T[T.length - 1].col, file });
  return out;

  function emitClass(it) {
    const info = ctx.classes.get(it.name); const t = it.tok;
    if (it.testClass) E(O(t, '['), ID(t, 'TestClass'), O(t, ']'));
    if (info.fixture) E(O(t, '['), ID(t, 'GFixture'), O(t, ']'));
    E(W(t, 'public'), ID(t, 'partial'), W(t, 'class'), ID(t, it.name));
    if (info.bases.length > 1) throw cerr('KAPI', 'CappyC++ supports single inheritance only', info.bases[1].tok, file);
    if (info.bases.length) { const b = info.bases[0]; const ty = parseType(b.toks, 0, ctx, file) || { toks: [ID(b.tok, b.name)] }; E(O(b.tok, ':'), ...ty.toks); if (b.acc !== 'public') E(O(b.tok, '['), O(b.tok, ']')); }
    E(O(T[it.from - 1], '{'));
    const pt = it.bases.find(b => b.name === 'TestWithParam');
    let acc = it.kw === 'struct' ? 'public' : 'private';
    let k = it.from; const sv = ctx.curCls; ctx.curCls = it.name;
    let hasCtor = false;
    while (k < it.to) {
      const t = T[k];
      if ((isT(t, 'public') || isT(t, 'private') || isT(t, 'protected')) && isT(T[k + 1], ':')) { acc = t.v; k += 2; continue; }
      if (isT(t, ';')) { k++; continue; }
      const tm = isId(t) && /^TEST_(METHOD|METHOD_INITIALIZE|METHOD_CLEANUP|CLASS_INITIALIZE|CLASS_CLEANUP)$/.exec(t.v);
      if (tm) {
        const c = closeP(T, k + 1, file); const nt = T[k + 2];
        const attr = { METHOD: 'TestMethod', METHOD_INITIALIZE: 'TestInitialize', METHOD_CLEANUP: 'TestCleanup', CLASS_INITIALIZE: 'ClassInitialize', CLASS_CLEANUP: 'ClassCleanup' }[tm[1]];
        if (!isT(T[c + 1], '{')) throw cerr('C2143', "syntax error: missing ';' before '}'", T[c + 1], file);
        const e = close(c + 1, '{', '}');
        E(O(t, '['), ID(t, attr), O(t, ']')); if (info.ignored && info.ignored.has(nt.v) && attr === 'TestMethod') E(O(t, '['), ID(t, 'Ignore'), O(t, ']'));
        E(W(t, 'public')); if (/^CLASS/.test(tm[1])) E(W(t, 'static'));
        E(W(t, 'void'), ID(nt, nt.v), O(t, '('), O(t, ')'), O(T[c + 1], '{'));
        ctx.inMethod = true; ctx.localNames = new Set(); em.stmts(c + 2, e); ctx.inMethod = false;
        E(O(T[e], '}')); k = e + 1; continue;
      }
      if (isId(t, 'BEGIN_TEST_METHOD_ATTRIBUTE')) { const an = T[k + 2]; let ign = false; while (k < it.to && !isId(T[k], 'END_TEST_METHOD_ATTRIBUTE')) { if (isId(T[k], 'TEST_IGNORE')) ign = true; k++; } if (ign && an) (info.ignored || (info.ignored = new Set())).add(an.v); k = closeP(T, k + 1, file) + 1; continue; }
      if (isT(t, 'using') || isT(t, 'typedef') || isT(t, 'enum') || (isT(t, 'friend') && (isT(T[k + 1], 'class') || isT(T[k + 1], 'struct')))) { k = skipDecl(T, k, file); continue; }
      if (isT(t, 'friend')) { // funkcja zaprzyjaźniona z ciałem – trafia do __G
        const d = declHead(T, k + 1, file, null, ctx); let j = d.after;
        if (isT(T[j], '{')) { const e = close(j, '{', '}'); ctx.curCls = null; out.push(O(t, '}')); G_OPEN(t); funcBody(d, j, e, null, { acc: 'public', isStatic: true }); E(O(t, '}')); ctx.curCls = it.name;
          // ponownie otwieramy klasę
          E(W(t, 'public'), ID(t, 'partial'), W(t, 'class'), ID(it.tok, it.name), O(t, '{')); k = e + 1; continue; }
        k = skipDecl(T, k, file); continue;
      }
      const d = declHead(T, k, file, it.name, ctx);
      if (d.isFunc) {
        let j = d.after; let init = null;
        if (isT(T[j], ':') && d.isCtor) { let q = j + 1, dd = 0; for (; q < it.to; q++) { if (isT(T[q], '(')) dd++; else if (isT(T[q], ')')) dd--; else if (isT(T[q], '{') && !dd) { const c2 = close(q, '{', '}'); if (isT(T[c2 + 1], ',') || isT(T[c2 + 1], '{')) { q = c2; continue; } break; } } init = [j + 1, q]; j = q; }
        if (d.isDtor) { k = isT(T[j], '{') ? close(j, '{', '}') + 1 : skipDecl(T, j, file); continue; }
        if (d.isCtor) {
          hasCtor = true;
          if (isT(T[j], '{')) { const e = close(j, '{', '}'); ctorBody(d, init, j, e, info, acc); k = e + 1; continue; }
          if (isT(T[j], '=') && isT(T[j + 1], 'default')) { ctorBody(d, null, -1, -1, info, acc); k = skipDecl(T, j, file); continue; }
          k = skipDecl(T, j, file); continue; // prototyp – definicja poza klasą
        }
        const m = { acc, isStatic: d.spec.has('static'), virt: d.spec.has('virtual'), override: d.quals.has('override') && !info.fixture, pure: d.quals.has('pure') };
        if (m.pure) { emitHead(d, m); E(O(T[j], ';')); k = skipDecl(T, j, file); continue; }
        if (isT(T[j], '{')) { const e = close(j, '{', '}'); funcBody(d, j, e, it.name, m); k = e + 1; continue; }
        if (isT(T[j], '=')) { k = skipDecl(T, j, file); continue; }
        // prototyp bez definicji w klasie
        if (!ctx.outDefs.has(it.name + '::' + d.name)) { emitHead(d, m); E(O(T[j], '{'), ID(T[j], '__C'), O(T[j], '.'), ID(T[j], 'lnk'), O(T[j], '('), strT(T[j], sigText(d, it.name)), O(T[j], ')'), O(T[j], ';'), O(T[j], '}')); }
        k = j + 1; continue;
      }
      // pola
      const isStatic = d.spec.has('static');
      const r = em.declParse(k);
      for (const dd of r.ds) {
        E(W(dd.nt, acc === 'protected' ? 'protected' : acc)); if (isStatic) E(W(dd.nt, 'static'));
        E(...r.ty.toks.map(x => Object.assign({}, x))); if (dd.arr) E(O(dd.nt, '['), O(dd.nt, ']'));
        E(idt(dd.nt, dd.nt.v));
        if (dd.init || dd.arr || isStatic || r.ty.prim) { if (dd.init || dd.arr || !r.ty.prim) em.initVal(dd, r.ty); }
        E(O(dd.nt, ';'));
      }
      k = r.end + 1;
    }
    // konstruktor domyślny generowany przez kompilator (konstruuje pola typu klasowego)
    if (!hasCtor && !ctx.classes.get(it.name).ctors.length && info.needCtor.length) ctorBody({ tok: it.tok, name: it.name, pFrom: 0, pTo: 0, implicit: true }, null, -1, -1, info, 'public');
    ctx.curCls = sv;
    E(O(T[it.to], '}'));
  }
  function sigText(d, cls) { return (d.type ? d.type.text + ' ' : '') + (cls ? cls + '::' : '') + d.name + '(' + T.slice(d.pFrom, d.pTo).map(x => x.v).join(' ').replace(/ ([,)&])/g, '$1') + ')'; }
  function emitHead(d, m) {
    const t = d.tok;
    if (d.quals && d.quals.has('const')) E(O(t, '['), ID(t, 'CppConst'), O(t, ']'));
    E(W(t, m.acc === 'protected' ? 'protected' : m.acc || 'public'));
    if (m.isStatic) E(W(t, 'static'));
    if (m.pure) E(W(t, 'abstract')); else if (m.override) E(W(t, 'override')); else if (m.virt) E(W(t, 'virtual'));
    E(...d.type.toks.map(x => Object.assign({}, x)), ID(t, d.name), O(t, '('));
    em.params(d.pFrom, d.pTo);
    E(O(t, ')'));
  }
  function funcBody(d, j, e, cls, m) {
    emitHead(d, m);
    E(O(T[j], '{'));
    ctx.inMethod = !!cls; ctx.localNames = new Set(); em.stmts(j + 1, e); ctx.inMethod = false;
    E(O(T[e], '}'));
  }
  function ctorBody(d, init, j, e, info, acc) {
    const t = d.tok;
    if (d.implicit) E(O(t, '['), ID(t, 'CppImplicit'), O(t, ']'));
    E(W(t, acc === 'protected' ? 'protected' : acc), ID(t, d.name), O(t, '('));
    if (d.pTo > d.pFrom) em.params(d.pFrom, d.pTo);
    E(O(t, ')'));
    const fields = [];
    if (init) {
      for (const [a, b] of em.splitTop(init[0], init[1], ',')) {
        const n = T[a]; let q = a + 1; if (isT(T[q], '<')) q = close(q, '<', '>') + 1;
        if (!isId(n) || !(isT(T[q], '(') || isT(T[q], '{'))) throw cerr('C2059', `syntax error: '${n.v}'`, n, file);
        const c = close(q, T[q].v, T[q].v === '(' ? ')' : '}');
        const isBase = info.bases.some(x => x.name === n.v || x.name.endsWith('::' + n.v)) || (C.STDT[n.v] && info.bases.some(x => x.name === n.v));
        if (isBase || n.v === d.name) { E(O(n, ':'), W(n, isBase ? 'base' : 'this'), O(T[q], '(')); em.args(q + 1, c); E(O(T[c], ')')); }
        else fields.push({ n, q, c });
      }
    }
    E(O(j >= 0 ? T[j] : t, '{'));
    const inInit = new Set(fields.map(f => f.n.v));
    for (const f of info.needCtor) if (!inInit.has(f)) E(W(t, 'this'), O(t, '.'), ID(t, f), O(t, '='), ID(t, '__C'), O(t, '.'), ID(t, 'ctor'), O(t, '('), O(t, ')'), O(t, ';'));
    for (const f of fields) {
      if (!info.fields.some(x => x.name === f.n.v)) throw cerr('C2614', `'${d.name}': illegal member initialization: '${f.n.v}' is not a base or member`, f.n, file);
      const fi = info.fields.find(x => x.name === f.n.v);
      E(W(f.n, 'this'), O(f.n, '.'), ID(f.n, f.n.v), O(f.n, '='), ID(f.n, '__C'), O(f.n, '.'), ID(f.n, fi && fi.ref ? 'ref' : T[f.q].v === '(' ? 'ctor' : 'brace'), O(T[f.q], '('));
      em.args(f.q + 1, f.c); E(O(T[f.c], ')'), O(T[f.c], ';'));
    }
    if (j >= 0) { ctx.inMethod = true; ctx.localNames = new Set(); em.stmts(j + 1, e); ctx.inMethod = false; }
    E(O(e >= 0 ? T[e] : t, '}'));
  }
  function emitFunc(it) {
    const t = it.tok;
    if (it.tmpl) throw cerr('KAPI', 'CappyC++ does not support templates – write the function for a concrete type', t, file);
    if (it.qual) {
      const info = ctx.classes.get(it.qual);
      if (!info) throw cerr('C2653', `'${it.qual}': is not a class or namespace name`, t, file);
      if (it.proto) return;
      E(W(t, 'public'), ID(t, 'partial'), W(t, 'class'), ID(t, it.qual), O(t, '{'));
      const sv = ctx.curCls; ctx.curCls = it.qual;
      if (it.isCtor) {
        const ct = info.ctors.find(c => !c.body);
        if (!ct) throw cerr('C2511', `'${it.qual}::${it.qual}(${''})': overloaded member function not found in '${it.qual}'`, t, file);
        ctorBody(Object.assign({}, it, { name: it.qual }), it.initFrom ? [it.initFrom, it.initTo] : null, it.bodyFrom - 1, it.bodyTo, info, ct.acc);
      } else if (it.isDtor) { /* destruktor – pomijamy */ }
      else {
        const l = info.methods.get(it.name) || [];
        const pr = l.find(m => !m.body) || l[0];
        if (!pr) throw cerr('C2039', `'${it.name}': is not a member of '${it.qual}'`, t, file);
        funcBody(it, it.bodyFrom - 1, it.bodyTo, it.qual, { acc: pr.acc, isStatic: pr.isStatic, virt: pr.virt, override: pr.override });
      }
      ctx.curCls = sv;
      E(O(t, '}'));
      return;
    }
    if (it.proto) {
      if (ctx.funcDefs.has(it.name)) return;
      G_OPEN(t); emitHead(it, { acc: 'public', isStatic: true }); E(O(t, '{'), ID(t, '__C'), O(t, '.'), ID(t, 'lnk'), O(t, '('), strT(t, sigText(it, null)), O(t, ')'), O(t, ';'), O(t, '}'), O(t, '}'));
      return;
    }
    G_OPEN(t); funcBody(it, it.bodyFrom - 1, it.bodyTo, null, { acc: 'public', isStatic: true }); E(O(t, '}'));
  }
  function emitGlobal(it) {
    const t = it.tok;
    // Typ Klasa::pole = wartość;  – definicja pola statycznego
    if (it.qual) {
      if (!ctx.classes.get(it.qual)) throw cerr('C2653', `'${it.qual}': is not a class or namespace name`, t, file);
      E(W(t, 'public'), ID(t, 'partial'), W(t, 'class'), ID(t, it.qual), O(t, '{'));
      const k0 = it.declFrom; const r = em.declParse(k0, true);
      for (const dd of r.ds) { E(W(t, 'public'), W(t, 'static'), ...r.ty.toks.map(x => Object.assign({}, x)), ID(dd.nt, dd.nt.v)); em.initVal(dd, r.ty); E(O(t, ';')); }
      E(O(t, '}')); return;
    }
    if (it.noName) throw cerr('C4430', 'missing type specifier - int assumed. Note: C++ does not support default-int', t, file);
    G_OPEN(t);
    const r = em.declParse(it.declFrom != null ? it.declFrom : it.from);
    for (const dd of r.ds) { E(W(dd.nt, 'public'), W(dd.nt, 'static'), ...r.ty.toks.map(x => Object.assign({}, x))); if (dd.arr) E(O(dd.nt, '['), O(dd.nt, ']')); E(ID(dd.nt, dd.nt.v)); em.initVal(dd, r.ty); E(O(dd.nt, ';')); }
    E(O(t, '}'));
  }
}

/* ---------- drzewo: scalanie klas i zasady C++ ---------- */
const tn = t => CS.tname(t);
const psig = m => m.name + '(' + (m.params || []).map(p => (p.mod === 'ref' ? 'ref ' : '') + tn(p.type)).join(',') + ')';
function merge(U, ctx) {
  const by = new Map(); const types = [];
  for (const D of U.types) {
    if (D.name === '__G' || (D.mods && D.mods.has('partial'))) {
      const ex = by.get(D.name);
      if (ex) { ex.members.push(...D.members); D.bases.forEach(b => { if (!ex.bases.some(x => x.n === b.n)) ex.bases.push(b); }); if (D.attrs) ex.attrs = (ex.attrs || []).concat(D.attrs); continue; }
      by.set(D.name, D);
    }
    types.push(D);
  }
  for (const D of types) {
    // definicje pól statycznych poza klasą (int Licznik::ile = 0;) zastępują deklarację z klasy
    // prototyp + definicja tej samej metody -> zostaje definicja
    const ms = D.members.filter(m => m.k === 'Method');
    const out = [];
    for (const m of D.members) {
      if (m.k === 'Method' && m.cppStub && ms.some(x => x !== m && !x.cppStub && psig(x) === psig(m))) continue;
      out.push(m);
    }
    D.members = out;
    const fs = new Map();
    for (const m of D.members) if (m.k === 'Field') { const p = fs.get(m.name); if (p) { if (!p.isStatic && m.isStatic) throw new CS.CsError('C2350', `'${D.name}::${m.name}' is not a static member`, m.line, m.col, m.file); if (m.init && !p.init) { p.init = m.init; p.isStatic = true; } m.__drop = true; } else fs.set(m.name, m); }
    D.members = D.members.filter(m => !m.__drop);
  }
  U.types = types;
  // wirtualność: metoda o tej samej sygnaturze co wirtualna metoda bazowa nadpisuje ją (także bez słowa override)
  const decl = new Map(types.map(D => [D.name, D]));
  const baseOf = D => (D.bases[0] ? decl.get(D.bases[0].n) : null);
  const isVirt = (D, m) => { let B = baseOf(D); const s = psig(m); const seen = new Set(); while (B && !seen.has(B)) { seen.add(B); const x = B.members.find(y => y.k === 'Method' && psig(y) === s); if (x && (x.mods.has('virtual') || x.mods.has('override') || x.mods.has('abstract'))) return x; B = baseOf(B); } return null; };
  for (const D of types) for (const m of D.members) if (m.k === 'Method' && !m.isStatic && !m.mods.has('override') && !m.mods.has('virtual') && !m.mods.has('abstract') && isVirt(D, m)) m.mods.add('override');
  // klasa abstrakcyjna: ma (albo dziedziczy i nie nadpisuje) metodę czysto wirtualną
  const abstractOf = D => { const all = []; let c = D; const chain = []; const seen = new Set(); while (c && !seen.has(c)) { seen.add(c); chain.unshift(c); c = baseOf(c); } const live = new Map(); for (const X of chain) for (const m of X.members) if (m.k === 'Method' && !m.isStatic) live.set(psig(m), m); return [...live.values()].some(m => m.mods.has('abstract')); };
  for (const D of types) if (abstractOf(D)) D.mods.add('abstract');
  return U;
}

/* ---------- sprawdzenia jak w kompilatorze ---------- */
// widoczność nazw: klasa/funkcja z innego pliku musi być dołączona przez #include; nazwy std wymagają using namespace std i nagłówka
const GLOBALT = new Set(['size_t', 'int64_t', 'uint64_t', 'int32_t', 'uint32_t', 'int8_t', 'uint8_t']);
function visibility(P, ctx, fw) {
  const declared = new Map(); // nazwa -> [{file, pos}]
  const add = (n, f, pos) => { if (!declared.has(n)) declared.set(n, []); declared.get(n).push({ file: f, pos }); };
  for (const F of Object.values(P)) for (const it of F.items) {
    if (it.k === 'class' || it.k === 'enum' || it.k === 'fwd') add(it.name, F.file, it.pos);
    if (it.k === 'enum' && !it.scoped) it.members.forEach(m => add(m, F.file, it.pos));
    if (it.k === 'func' && !it.qual) add(it.name, F.file, it.pos);
    if (it.k === 'var' && !it.qual && it.name) add(it.name, F.file, it.pos);
    if (it.k === 'alias') add(it.name, F.file, it.pos);
  }
  const incOf = f => (P[f] ? P[f].pp.inc : []);
  const findFile = n => Object.keys(P).find(f => f === n || f.replace(/^.*\//, '') === n.replace(/^.*[\\/]/, ''));
  for (const F of Object.values(P)) {
    const vis = new Set(); const sysH = new Set(); let usingStd = false;
    const seen = new Set();
    const walk = f => { if (seen.has(f)) return; seen.add(f); for (const inc of incOf(f)) { if (inc.sys || !findFile(inc.name)) { sysH.add(inc.name); if (inc.name === 'pch.h' && fw === 'gtest') sysH.add('gtest/gtest.h'); continue; } const g = findFile(inc.name); walk(g); for (const it of P[g].items) { if (it.k === 'usingns' && it.name === 'std') usingStd = true; } vis.add(g); } };
    for (const inc of F.pp.inc) {
      if (inc.sys && !C.HDRS.has(inc.name)) throw cerr('C1083', `Cannot open include file: '${inc.name}': No such file or directory`, { line: inc.line, col: inc.col }, F.file);
      if (!inc.sys && !findFile(inc.name) && !C.HDRS.has(inc.name)) throw cerr('C1083', `Cannot open include file: '${inc.name}': No such file or directory`, { line: inc.line, col: inc.col }, F.file);
    }
    walk(F.file); vis.delete(F.file);
    const T = F.T;
    const usingAt = []; for (const it of F.items) if (it.k === 'usingns') usingAt.push({ name: it.name, pos: it.pos });
    const hasMS = usingAt.some(u => /CppUnitTestFramework/.test(u.name));
    for (let k = 0; k < T.length; k++) {
      const t = T[k]; if (t.t !== 'id') continue;
      const prev = T[k - 1];
      if (prev && (isT(prev, '.') || isT(prev, '->') || (isT(prev, '::') && !(isId(T[k - 2], 'std'))))) continue;
      const q = isT(prev, '::') && isId(T[k - 2], 'std');
      const n = t.v;
      const dl = declared.get(n);
      if (dl && !ctx.localNames.has(n)) {
        const ok = dl.some(d => vis.has(d.file) || (d.file === F.file && d.pos <= k)) || isMemberCtx(F, k, n);
        if (!ok && !dl.some(d => d.file === F.file)) {
          // nazwa z innego pliku bez #include
          if (isT(T[k + 1], '(') && dl.every(d => P[d.file].items.some(it => it.k === 'func' && it.name === n))) throw cerr('C3861', `'${n}': identifier not found`, t, F.file);
          throw cerr('C2065', `'${n}': undeclared identifier`, t, F.file);
        }
        if (!ok && isT(T[k + 1], '(') && !isDeclName(F, k)) throw cerr('C3861', `'${n}': identifier not found`, t, F.file);
        continue;
      }
      if (dl) continue;
      // std: nagłówek + using namespace std
      if ((STDF[n] || STDT[n]) && !GLOBALT.has(n)) {
        if (isLocalName(F, k, n)) continue;
        const need = NEED[n];
        if (need && !sysH.has(need) && !sysVia(sysH, need)) { if (q) throw cerr('C2039', `'${n}': is not a member of 'std'`, t, F.file); throw cerr(isT(T[k + 1], '(') ? 'C3861' : 'C2065', isT(T[k + 1], '(') ? `'${n}': identifier not found` : `'${n}': undeclared identifier`, t, F.file); }
        const std = q || usingStd || usingAt.some(u => u.name === 'std' && u.pos <= k) || usingDeclOf(F, n, k);
        if (!std && (STDT[n] || ['cout', 'cin', 'cerr', 'endl', 'ws', 'to_string', 'to_wstring', 'stoi', 'stod', 'max', 'min', 'swap', 'getline', 'setprecision', 'fixed', 'setw', 'boolalpha'].includes(n)) && !isDeclName(F, k)) {
          if (n === 'getline' && isId(T[k + 2], 'std')) continue;
          throw cerr(isT(T[k + 1], '(') && !STDT[n] ? 'C3861' : 'C2065', isT(T[k + 1], '(') && !STDT[n] ? `'${n}': identifier not found` : `'${n}': undeclared identifier`, t, F.file);
        }
        continue;
      }
      if (n === 'Assert' && isT(T[k + 1], '::')) {
        if (!sysH.has('CppUnitTest.h')) throw cerr('C2653', "'Assert': is not a class or namespace name", t, F.file);
        if (!hasMS && !(isT(prev, '::'))) throw cerr('C2653', "'Assert': is not a class or namespace name", t, F.file);
      }
      if (/^TEST_(CLASS|METHOD)$/.test(n) && !sysH.has('CppUnitTest.h')) throw cerr('C3861', `'${n}': identifier not found`, t, F.file);
      if (/^(TEST|TEST_F|TEST_P|EXPECT_\w+|ASSERT_\w+)$/.test(n) && isT(T[k + 1], '(') && !sysH.has('gtest/gtest.h')) throw cerr('C3861', `'${n}': identifier not found`, t, F.file);
    }
  }
  function sysVia(sysH, need) { return need === 'string' || (need === 'iostream' && false); }
  function usingDeclOf(F, n, k) { return F.items.some(it => it.k === 'usingdecl' && it.pos < k && F.T.slice(it.from, it.to).some(x => x.v === n)); }
  function isDeclName(F, k) { const T = F.T; return isT(T[k - 1], '::') || (T[k - 1] && (T[k - 1].t === 'kw' || T[k - 1].t === 'id') && !isT(T[k - 1], 'return') && !isT(T[k - 1], 'else') && !isT(T[k - 1], 'throw') && !isT(T[k - 1], 'case') && !isT(T[k - 1], 'new') && !isT(T[k - 1], 'do') && T[k - 1].t !== 'op' && /^[A-Za-z_]/.test(T[k - 1].v) && !isT(T[k - 1], 'this')); }
  function isLocalName(F, k, n) { // np. zmienna o nazwie „count” albo „left”, parametr „max”
    const T = F.T; for (let j = 0; j < T.length; j++) { if (j !== k && isId(T[j], n) && T[j - 1] && (T[j - 1].t === 'kw' || (T[j - 1].t === 'id' && !STDF[T[j - 1].v]) || isT(T[j - 1], '>') || isT(T[j - 1], '&')) && (isT(T[j + 1], '=') || isT(T[j + 1], ';') || isT(T[j + 1], ',') || isT(T[j + 1], ')') || isT(T[j + 1], '(') && isT(T[j - 1], 'int'))) return true; } return false; }
  function isMemberCtx(F, k, n) { // wewnątrz metody klasy, która ma składnik o tej nazwie
    return false;
  }
}

C.project = { load, buildCtx, emitFile, merge, visibility, isTestFile, isCppFile };
})(typeof window !== 'undefined' ? window : globalThis);
