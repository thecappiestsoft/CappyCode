/* ===== CappyJava: tłumaczenie tokenów Javy na drzewo składni CappySharp =====
   Źródło Javy jest dzielone na tokeny (lekser CappySharp w trybie Javy), a potem tokeny są przepisywane tak, żeby parser
   CappySharp zbudował z nich drzewo: package -> namespace, import -> (zapamiętane), @Adnotacja(…) -> [Atrybut(…)],
   extends/implements -> ':', for (T x : kol) -> foreach (T x in kol), x -> … -> x => …, X.class -> typeof(X),
   super(…) w konstruktorze -> : base(…), System.out -> JavaIO … Pozycje tokenów (linia, kolumna) zostają, więc błędy
   wskazują właściwe miejsce w pliku .java. */
(function (G) {
'use strict';
const CS = G.CS;
const JKW = new Set(('abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if ' +
  'implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this ' +
  'throw throws transient try void volatile while true false null').split(' '));
const JOPS = ['>>>=', '->', '::'].concat(CS.LEX_OPS.filter(o => !['=>', '??=', '??', '?.', '..', '#'].includes(o)));
// typy Javy -> typy CappySharp (kolekcje, interfejsy funkcyjne)
const TYPES = Object.assign(Object.create(null), { ArrayList: 'List', LinkedList: 'List', ArrayDeque: 'List', Queue: 'List', Deque: 'List', Collection: 'IEnumerable', Iterable: 'IEnumerable',
  HashMap: 'Dictionary', LinkedHashMap: 'LinkedHashMap', Map: 'Dictionary', TreeMap: 'SortedDictionary', HashSet: 'HashSet', LinkedHashSet: 'LinkedHashSet', Set: 'HashSet', TreeSet: 'TreeSet',
  Supplier: 'Func', Function: 'Func', BiFunction: 'Func', IntBinaryOperator: 'Func', UnaryOperator: 'Func', BinaryOperator: 'Func', Predicate: 'Predicate', Consumer: 'Action', BiConsumer: 'Action', Runnable: 'Action', Comparator: 'Comparison', Executable: 'Action', Stream: 'IEnumerable', IntStream: 'IEnumerable' });
// klasy wymagające importu (java.util.*, java.time.* …) – brak importu = „cannot find symbol”
const PKG = Object.assign(Object.create(null), { ArrayList: 'java.util', LinkedList: 'java.util', ArrayDeque: 'java.util', Queue: 'java.util', Deque: 'java.util', List: 'java.util', Collection: 'java.util', HashMap: 'java.util', LinkedHashMap: 'java.util', Map: 'java.util', TreeMap: 'java.util',
  HashSet: 'java.util', LinkedHashSet: 'java.util', Set: 'java.util', TreeSet: 'java.util', Arrays: 'java.util', Collections: 'java.util', Scanner: 'java.util', Random: 'java.util', Objects: 'java.util', NoSuchElementException: 'java.util', InputMismatchException: 'java.util',
  LocalDate: 'java.time', Period: 'java.time', DayOfWeek: 'java.time', DateTimeException: 'java.time', ChronoUnit: 'java.time.temporal', Supplier: 'java.util.function', Function: 'java.util.function', BiFunction: 'java.util.function', Predicate: 'java.util.function', Consumer: 'java.util.function', UnaryOperator: 'java.util.function', BinaryOperator: 'java.util.function', IntBinaryOperator: 'java.util.function',
  Stream: 'java.util.stream', IOException: 'java.io',
  Test: 'org.junit.jupiter.api', BeforeEach: 'org.junit.jupiter.api', AfterEach: 'org.junit.jupiter.api', BeforeAll: 'org.junit.jupiter.api', AfterAll: 'org.junit.jupiter.api', DisplayName: 'org.junit.jupiter.api', Disabled: 'org.junit.jupiter.api', Assertions: 'org.junit.jupiter.api',
  ParameterizedTest: 'org.junit.jupiter.params', ValueSource: 'org.junit.jupiter.params.provider', CsvSource: 'org.junit.jupiter.params.provider', MethodSource: 'org.junit.jupiter.params.provider', Arguments: 'org.junit.jupiter.params.provider' });
const ASSERTS = new Set(['assertEquals', 'assertNotEquals', 'assertTrue', 'assertFalse', 'assertNull', 'assertNotNull', 'assertSame', 'assertNotSame', 'assertArrayEquals', 'assertIterableEquals', 'assertThrows', 'assertThrowsExactly', 'assertDoesNotThrow', 'assertAll', 'fail', 'assertInstanceOf']);
const ALIAS = Object.assign(Object.create(null), { String: 'string', Integer: 'int', Double: 'double', Character: 'char', Boolean: 'bool', Long: 'long', Object: 'object', Float: 'float', Short: 'short', Byte: 'sbyte' });
const DROP = new Set(['final', 'synchronized', 'transient', 'volatile', 'native', 'strictfp']);
const NOATTR = new Set(['Override', 'FunctionalInterface', 'SuppressWarnings', 'SafeVarargs', 'Deprecated']);

function jerr(msg, t, file) { const e = new CS.CsError('JAVA', msg, t.line, t.col, file); return e; }

function translate(src, file) {
  let T;
  try { T = CS.lex(src, 0, 0, { java: true, kw: JKW, ops: JOPS }); } catch (e) { if (e instanceof CS.CsError) { e.file = file; e.code = 'JAVA'; e.message = lexMsg(e.message); } throw e; }
  for (const t of T) t.file = file;
  const info = { file, pkg: null, imports: [], staticAll: false, classes: [], used: [] };
  const isT = (t, v) => t && (t.t === 'op' || t.t === 'kw') && t.v === v;
  const isId = (t, v) => t && t.t === 'id' && (v === undefined || t.v === v);
  const mkT = (t, ty, v) => ({ t: ty, v, line: t.line, col: t.col, eline: t.eline, ecol: t.ecol, file, adj: false });
  const close = (k, o = '(', c = ')') => { let d = 0; for (let j = k; j < T.length; j++) { if (isT(T[j], o)) d++; else if (isT(T[j], c)) { d--; if (!d) return j; } } return -1; };
  // nazwy klas w pliku (do rozpoznania konstruktorów)
  for (let k = 0; k < T.length - 1; k++) if ((isT(T[k], 'class') || isT(T[k], 'enum') || isT(T[k], 'interface')) && isId(T[k + 1])) info.classes.push(T[k + 1].v);
  const out = [];
  const ctorStack = [];
  for (let k = 0; k < T.length; k++) {
    const t = T[k];
    // package a.b;
    if (isT(t, 'package')) { const s = k; k++; const parts = []; while (k < T.length && !isT(T[k], ';')) { if (isId(T[k])) parts.push(T[k].v); k++; } info.pkg = parts.join('.'); info.pkgTok = T[s]; out.push(mkT(t, 'kw', 'namespace')); parts.forEach((p, n) => { if (n) out.push(mkT(t, 'op', '.')); out.push(mkT(t, 'id', p)); }); out.push(mkT(t, 'op', ';')); continue; }
    // import [static] a.b.C[.*];
    if (isT(t, 'import')) {
      let st = false; k++; if (isT(T[k], 'static')) { st = true; k++; }
      const parts = []; const t0 = T[k];
      while (k < T.length && !isT(T[k], ';')) { if (isId(T[k]) || isT(T[k], '*')) parts.push(T[k].v); k++; }
      const full = parts.join('.');
      info.imports.push({ name: full, isStatic: st, tok: t0 });
      if (st && /(^|\.)Assertions\.(\*|\w+)$/.test(full)) { if (!info.staticAll) { info.staticAll = true; out.push(mkT(t, 'kw', 'using'), mkT(t, 'kw', 'static'), mkT(t, 'id', 'Assertions'), mkT(t, 'op', ';')); } }
      continue;
    }
    // @Adnotacja(...)
    if (isT(t, '@') && isId(T[k + 1]) && !isT(T[k + 1], 'interface')) {
      let n = k + 1; let name = T[n].v; while (isT(T[n + 1], '.') && isId(T[n + 2])) { n += 2; name = T[n].v; }
      let end = n;
      const argToks = [];
      if (isT(T[n + 1], '(')) { const c = close(n + 1); end = c; for (let j = n + 2; j < c; j++) argToks.push(T[j]); }
      if (NOATTR.has(name)) { k = end; continue; }
      info.used.push({ name, tok: T[n] });
      out.push(mkT(t, 'op', '['), Object.assign({}, T[n], { v: name }));
      if (argToks.length) { out.push(mkT(t, 'op', '(')); out.push(...annoArgs(argToks)); out.push(mkT(t, 'op', ')')); }
      out.push(mkT(T[end], 'op', ']'));
      k = end; continue;
    }
    if (t.t === 'kw' && DROP.has(t.v)) continue;
    if (isT(t, 'assert')) { while (k < T.length && !isT(T[k], ';')) k++; continue; }
    if (isT(t, 'protected')) { out.push(mkT(t, 'kw', 'internal')); continue; }
    if (isT(t, 'boolean')) { out.push(mkT(t, 'kw', 'bool')); continue; }
    if (isT(t, 'byte')) { out.push(mkT(t, 'kw', 'sbyte')); continue; }
    if (isT(t, 'instanceof')) { out.push(mkT(t, 'kw', 'is')); continue; }
    if (isT(t, 'super')) { out.push(mkT(t, 'kw', 'base')); continue; }
    if (isT(t, 'static') && (isT(T[k + 1], 'class') || isT(T[k + 1], 'interface') || isT(T[k + 1], 'enum'))) continue;
    // metoda generyczna: public static <T> …
    if (isT(t, '<') && out.length && ['static', 'public', 'private', 'internal'].includes(out[out.length - 1].v) && out[out.length - 1].t === 'kw') { k = close(k, '<', '>'); continue; }
    // extends / implements
    if (isT(t, 'extends')) { out.push(mkT(t, 'op', ':')); continue; }
    if (isT(t, 'implements')) { const prev = out[out.length - 1]; let hasBase = false; for (let j = out.length - 1; j >= 0 && !(out[j].t === 'kw' && ['class', 'interface', 'enum'].includes(out[j].v)); j--) if (isT(out[j], ':')) hasBase = true; out.push(mkT(t, 'op', hasBase ? ',' : ':')); continue; }
    // throws X, Y  (do '{' albo ';')
    if (isT(t, 'throws')) { while (k + 1 < T.length && !isT(T[k + 1], '{') && !isT(T[k + 1], ';')) k++; continue; }
    // for (T x : kolekcja)
    if (isT(t, 'for') && isT(T[k + 1], '(')) {
      const c = close(k + 1); let d = 0, colon = -1;
      for (let j = k + 1; j < c; j++) { if (isT(T[j], '(') || isT(T[j], '[') || isT(T[j], '{')) d++; if (isT(T[j], ')') || isT(T[j], ']') || isT(T[j], '}')) d--; if (d === 1 && isT(T[j], ';')) break; if (d === 1 && isT(T[j], '?')) break; if (d === 1 && isT(T[j], ':')) { colon = j; break; } }
      if (colon > 0) { out.push(mkT(t, 'kw', 'foreach')); T[colon] = mkT(T[colon], 'kw', 'in'); continue; }
    }
    // varargs: int... x  ->  params int[] x
    if (isT(t, '...')) {
      let st = out.length - 1;
      if (isT(out[st], '>')) { let d = 0; for (; st >= 0; st--) { if (isT(out[st], '>')) d++; else if (isT(out[st], '<')) { d--; if (!d) break; } } st--; }
      while (st > 0 && isT(out[st - 1], '.')) st -= 2;
      out.splice(st, 0, mkT(t, 'kw', 'params'));
      out.push(mkT(t, 'op', '['), mkT(t, 'op', ']')); continue;
    }
    if (isT(t, '->')) { out.push(mkT(t, 'op', '=>')); continue; }
    if (isT(t, '::')) throw jerr('method references (::) are not supported in CappyJava – use a lambda', t, file);
    // X.class -> typeof(X)
    if (isId(t) && isT(T[k + 1], '.') && isT(T[k + 2], 'class')) { out.push(mkT(t, 'kw', 'typeof'), mkT(t, 'op', '('), Object.assign({}, t, { v: TYPES[t.v] || t.v }), mkT(t, 'op', ')')); k += 2; continue; }
    // System.out.println / System.in / System.exit
    if (isId(t, 'System') && isT(T[k + 1], '.') && isId(T[k + 2])) {
      const w = T[k + 2].v;
      if (w === 'out' || w === 'err') { out.push(Object.assign({}, t, { v: 'JavaIO' })); k += 2; continue; }
      if (w === 'exit') { out.push(Object.assign({}, t, { v: 'Environment' }), T[k + 1], Object.assign({}, T[k + 2], { v: 'Exit' })); k += 2; continue; }
      out.push(Object.assign({}, t, { v: 'JavaIO' })); continue;
    }
    if (isId(t, 'Map') && isT(T[k + 1], '.') && isId(T[k + 2], 'Entry')) { out.push(Object.assign({}, t, { v: 'KeyValuePair' })); k += 2; info.used.push({ name: 'Map', tok: t }); continue; }
    // w pełni kwalifikowana nazwa (java.util.List, java.time.temporal.ChronoUnit) -> sama nazwa klasy
    if ((isId(t, 'java') || isId(t, 'org')) && isT(T[k + 1], '.') && !isT(out[out.length - 1], '.')) {
      let j = k; while (isId(T[j]) && /^[a-z]/.test(T[j].v) && isT(T[j + 1], '.') && isId(T[j + 2])) j += 2;
      if (j > k && isId(T[j]) && /^[A-Z]/.test(T[j].v)) {
        const nm = T[j].v; const tt = Object.assign({}, T[j], { v: nm });
        k = j;
        if (ALIAS[nm]) { out.push(Object.assign(tt, { t: 'kw', v: ALIAS[nm], jname: nm })); continue; }
        if (TYPES[nm]) { out.push(Object.assign(tt, { v: TYPES[nm], jname: nm })); continue; }
        out.push(tt); continue;
      }
    }
    if (isId(t, 'Arguments') && !isT(T[k + 1], '.') && !isT(out[out.length - 1], '.')) { out.push(mkT(t, 'kw', 'object'), mkT(t, 'op', '['), mkT(t, 'op', ']')); continue; }
    if (isId(t) && ALIAS[t.v] && !isT(out[out.length - 1], '.')) { out.push(Object.assign({}, t, { t: 'kw', v: ALIAS[t.v], jname: t.v })); continue; }
    if (isId(t)) {
      if (PKG[t.v] && !(isT(out[out.length - 1], '.'))) info.used.push({ name: t.v, tok: t });
      if (ASSERTS.has(t.v) && !isT(out[out.length - 1], '.')) info.used.push({ name: '#' + t.v, tok: t });
      if (TYPES[t.v] && !(isT(out[out.length - 1], '.'))) { out.push(Object.assign({}, t, { v: TYPES[t.v], jname: t.v })); continue; }
    }
    // enum: "A, B;" przed '}'
    if (isT(t, ';') && isT(T[k + 1], '}') && enumBody(out)) continue;
    // konstruktor: Nazwa(...) [throws …] { super(…); / this(…);
    if (isT(t, '{') && out.length && isT(out[out.length - 1], ')')) {
      const o = openOf(out, out.length - 1);
      if (o > 0 && isId(out[o - 1]) && info.classes.includes(out[o - 1].v) && !(o > 1 && (isT(out[o - 2], 'new') || isT(out[o - 2], '.')))) {
        let j = k + 1;
        if ((isT(T[j], 'super') || isT(T[j], 'this')) && isT(T[j + 1], '(')) {
          const c = close(j + 1);
          if (isT(T[c + 1], ';')) {
            out.push(mkT(T[j], 'op', ':'), mkT(T[j], 'kw', isT(T[j], 'super') ? 'base' : 'this'));
            for (let q = j + 1; q <= c; q++) out.push(translateSimple(T[q]));
            out.push(t); k = c + 1; continue;
          }
        }
      }
    }
    out.push(t);
  }
  return { tokens: out, info };

  function translateSimple(t) {
    if (isT(t, '->')) return mkT(t, 'op', '=>');
    if (isT(t, 'boolean')) return mkT(t, 'kw', 'bool');
    return t;
  }
  function openOf(arr, ci) { let d = 0; for (let j = ci; j >= 0; j--) { if (isT(arr[j], ')')) d++; else if (isT(arr[j], '(')) { d--; if (!d) return j; } } return -1; }
  function enumBody(arr) { let d = 0; for (let j = arr.length - 1; j >= 0; j--) { if (isT(arr[j], '}')) d++; else if (isT(arr[j], '{')) { if (!d) return j >= 2 && isT(arr[j - 2], 'enum'); d--; } } return false; }
  // argumenty adnotacji: { a, b } -> new[] { a, b }, X.class -> typeof(X)
  function annoArgs(ts) {
    const r = [];
    for (let j = 0; j < ts.length; j++) {
      const a = ts[j];
      if (isT(a, '{')) { r.push(mkT(a, 'kw', 'new'), mkT(a, 'op', '['), mkT(a, 'op', ']'), a); continue; }
      if (isId(a) && isT(ts[j + 1], '.') && isT(ts[j + 2], 'class')) { r.push(mkT(a, 'kw', 'typeof'), mkT(a, 'op', '('), a, mkT(a, 'op', ')')); j += 2; continue; }
      r.push(a);
    }
    return r;
  }
}
function lexMsg(m) {
  if (/Unterminated string|Newline in constant/.test(m)) return 'unclosed string literal';
  if (/Empty character literal/.test(m)) return 'empty character literal';
  if (/Too many characters/.test(m)) return 'unclosed character literal';
  if (/Unexpected character '(.)'/.test(m)) return `illegal character: '${m.match(/'(.)'/)[1]}'`;
  return m;
}

// sprawdzenie importów: używana klasa z java.util / java.time / JUnit bez importu -> cannot find symbol
function checkImports(info) {
  const has = (name, pkg) => info.imports.some(im => !im.isStatic && (im.name === pkg + '.' + name || im.name === pkg + '.*'));
  for (const u of info.used) {
    if (u.name[0] === '#') {
      const n = u.name.slice(1);
      if (!info.imports.some(im => im.isStatic && (/Assertions\.\*$/.test(im.name) || im.name.endsWith('Assertions.' + n)))) throw jerr(`cannot find symbol\n  symbol:   method ${n}`, u.tok, info.file);
      continue;
    }
    const pkg = PKG[u.name];
    if (pkg && !has(u.name, pkg) && !info.classes.includes(u.name)) throw jerr(`cannot find symbol\n  symbol:   class ${u.name}`, u.tok, info.file);
  }
}

CS.java = CS.java || {};
Object.assign(CS.java, { translate, checkImports, TYPES, PKG, JKW });
})(typeof window !== 'undefined' ? window : globalThis);
