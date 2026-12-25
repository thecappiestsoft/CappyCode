/* ===== CappyC++: tłumaczenie tokenów C++ na drzewo składni CappySharp =====
   Plik .cpp/.h jest dzielony na tokeny (lekser CappySharp w trybie C++), a potem przepisywany na składnię, którą rozumie
   parser CappySharp: klasa C++ -> partial class (sekcje public:/private: -> modyfikator przy każdym składniku),
   funkcje i zmienne globalne -> static partial class __G, std:: / :: / -> -> '.', vector<T> -> vector<T> (typ biblioteki CappyC++),
   Typ x(1, 2); -> Typ x = __C.ctor(1, 2);  Typ x{1, 2}; -> __C.brace(1, 2),  for (auto& x : v) -> foreach (var x in __C.refs(v)),
   TEST_CLASS/TEST_METHOD (CppUnitTest) i TEST/TEST_F/TEST_P + EXPECT_EQ… (GoogleTest) -> klasy z atrybutami dla CappyCppTest.
   Pozycje tokenów (linia, kolumna) zostają, więc błędy wskazują właściwe miejsce w pliku. */
(function (G) {
'use strict';
const CS = G.CS;
const { CsError } = CS;
const CKW = new Set(('alignas alignof asm auto bool break case catch char class const constexpr const_cast continue decltype default delete do double dynamic_cast else enum explicit ' +
  'export extern false float for friend goto if inline int long mutable namespace new noexcept nullptr operator private protected public register reinterpret_cast return short ' +
  'signed sizeof static static_assert static_cast struct switch template this throw true try typedef typeid typename union unsigned using virtual void volatile wchar_t while').split(' '));
const COPS = ['>>=', '<<=', '...', '->', '::', '==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<',
  '{', '}', '(', ')', '[', ']', ';', ',', '.', ':', '?', '+', '-', '*', '/', '%', '&', '|', '^', '!', '~', '=', '<', '>', '#'];
// typy biblioteki standardowej (bez std:: po using namespace std;) -> nazwa w CappyC++ i nagłówek
const STDT = Object.assign(Object.create(null), {
  string: ['string', 'string'], wstring: ['string', 'string'], vector: ['vector', 'vector'], map: ['map', 'map'], set: ['set', 'set'], multiset: ['multiset', 'set'], unordered_map: ['unordered_map', 'unordered_map'],
  unordered_set: ['unordered_set', 'unordered_set'], pair: ['pair', 'utility'], tuple: ['tuple', 'tuple'], deque: ['deque', 'deque'], stack: ['stack', 'stack'], queue: ['queue', 'queue'], array: ['array', 'array'],
  ostream: ['ostream', 'ostream'], istream: ['istream', 'istream'], ostringstream: ['ostringstream', 'sstream'], istringstream: ['istringstream', 'sstream'], stringstream: ['stringstream', 'sstream'],
  function: ['function', 'functional'], mt19937: ['mt19937', 'random'], mt19937_64: ['mt19937_64', 'random'], default_random_engine: ['mt19937', 'random'], uniform_int_distribution: ['uniform_int_distribution', 'random'], random_device: ['random_device', 'random'],
  exception: ['exception', 'exception'], logic_error: ['logic_error', 'stdexcept'], invalid_argument: ['invalid_argument', 'stdexcept'], domain_error: ['domain_error', 'stdexcept'], length_error: ['length_error', 'stdexcept'],
  out_of_range: ['out_of_range', 'stdexcept'], runtime_error: ['runtime_error', 'stdexcept'], range_error: ['range_error', 'stdexcept'], overflow_error: ['overflow_error', 'stdexcept'], underflow_error: ['underflow_error', 'stdexcept'],
  bad_alloc: ['bad_alloc', 'new'], size_t: ['ulong', 'cstddef'], int64_t: ['long', 'cstdint'], uint64_t: ['ulong', 'cstdint'], int32_t: ['int', 'cstdint'], uint32_t: ['uint', 'cstdint'], int8_t: ['sbyte', 'cstdint'], uint8_t: ['byte', 'cstdint'],
  initializer_list: ['vector', 'initializer_list'], greater: ['greater', 'functional'], less: ['less', 'functional'], numeric_limits: ['numeric_limits', 'limits'],
});
const PRIM = new Set(['int', 'double', 'float', 'char', 'bool', 'void', 'long', 'short', 'uint', 'ulong', 'byte', 'sbyte', 'ushort']);
// obiekty i funkcje std (do sprawdzania using namespace std / #include)
const STDF = Object.assign(Object.create(null), {
  cout: 'iostream', cin: 'iostream', cerr: 'iostream', endl: 'iostream', ws: 'iostream', getline: 'string', to_string: 'string', to_wstring: 'string', stoi: 'string', stod: 'string', stol: 'string', stoll: 'string', stof: 'string',
  sort: 'algorithm', reverse: 'algorithm', find: 'algorithm', find_if: 'algorithm', count: 'algorithm', count_if: 'algorithm', max_element: 'algorithm', min_element: 'algorithm', all_of: 'algorithm', any_of: 'algorithm', none_of: 'algorithm',
  remove_if: 'algorithm', unique: 'algorithm', transform: 'algorithm', for_each: 'algorithm', fill: 'algorithm', binary_search: 'algorithm', lower_bound: 'algorithm', upper_bound: 'algorithm', stable_sort: 'algorithm', is_sorted: 'algorithm', remove: 'algorithm', copy: 'algorithm', equal: 'algorithm',
  accumulate: 'numeric', iota: 'numeric', setprecision: 'iomanip', setw: 'iomanip', setfill: 'iomanip', fixed: 'iostream', scientific: 'iostream', boolalpha: 'iostream', noboolalpha: 'iostream', left: 'iostream', right: 'iostream',
  sqrt: 'cmath', pow: 'cmath', fabs: 'cmath', round: 'cmath', floor: 'cmath', ceil: 'cmath', trunc: 'cmath', hypot: 'cmath', exp: 'cmath', log: 'cmath', log10: 'cmath', sin: 'cmath', cos: 'cmath', isnan: 'cmath', fmod: 'cmath',
  make_pair: 'utility', make_tuple: 'tuple', get: 'tuple', swap: 'utility', move: 'utility', max: 'algorithm', min: 'algorithm', abs: 'cstdlib', rand: 'cstdlib', srand: 'cstdlib', time: 'ctime',
  toupper: 'cctype', tolower: 'cctype', isdigit: 'cctype', isalpha: 'cctype', isupper: 'cctype', islower: 'cctype', isspace: 'cctype', isalnum: 'cctype', ispunct: 'cctype',
});
// nagłówki, bez których MSVC nie zna nazwy (reszta przychodzi „przy okazji” z <iostream> / <string>)
const NEED = Object.assign(Object.create(null), { vector: 'vector', map: 'map', set: 'set', multiset: 'set', unordered_map: 'unordered_map', unordered_set: 'unordered_set', deque: 'deque', stack: 'stack', queue: 'queue', array: 'array',
  sort: 'algorithm', reverse: 'algorithm', find: 'algorithm', find_if: 'algorithm', count: 'algorithm', count_if: 'algorithm', max_element: 'algorithm', min_element: 'algorithm', all_of: 'algorithm', any_of: 'algorithm', none_of: 'algorithm',
  remove_if: 'algorithm', unique: 'algorithm', transform: 'algorithm', for_each: 'algorithm', fill: 'algorithm', binary_search: 'algorithm', stable_sort: 'algorithm', is_sorted: 'algorithm',
  accumulate: 'numeric', iota: 'numeric', setprecision: 'iomanip', setw: 'iomanip', setfill: 'iomanip', ostringstream: 'sstream', istringstream: 'sstream', stringstream: 'sstream',
  mt19937: 'random', mt19937_64: 'random', uniform_int_distribution: 'random', random_device: 'random', default_random_engine: 'random', function: 'functional', sqrt: 'cmath', pow: 'cmath', fabs: 'cmath', round: 'cmath', floor: 'cmath', ceil: 'cmath', hypot: 'cmath', tuple: 'tuple', make_tuple: 'tuple' });
const HDRS = new Set(['iostream', 'string', 'vector', 'map', 'set', 'unordered_map', 'unordered_set', 'algorithm', 'numeric', 'iomanip', 'sstream', 'cmath', 'math.h', 'stdexcept', 'exception', 'utility', 'tuple', 'functional', 'random', 'ctime', 'cstdlib',
  'cctype', 'climits', 'limits', 'cstdint', 'cstddef', 'deque', 'stack', 'queue', 'array', 'iterator', 'memory', 'cassert', 'fstream', 'chrono', 'list', 'cstdio', 'stdio.h', 'stdlib.h', 'cfloat', 'locale', 'initializer_list', 'new', 'istream', 'ostream', 'ios',
  'gtest/gtest.h', 'CppUnitTest.h', 'pch.h']);
const GT_ASSERT = /^(EXPECT|ASSERT)_(EQ|NE|LT|LE|GT|GE|TRUE|FALSE|NEAR|DOUBLE_EQ|FLOAT_EQ|STREQ|STRNE|THROW|NO_THROW|ANY_THROW)$/;
const OPNAME = { '==': 'eq', '!=': 'ne', '<': 'lt', '>': 'gt', '<=': 'le', '>=': 'ge', '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '%': 'mod', '<<': 'shl', '>>': 'shr', '+=': 'addeq', '-=': 'subeq', '*=': 'muleq', '/=': 'diveq', '[]': 'idx', '()': 'call', '!': 'not', '++': 'inc', '--': 'dec', '=': 'assign' };
CS.CPP_OPNAME = OPNAME;

const cerr = (code, msg, t, file) => new CsError(code, msg, t ? t.line : 1, t ? t.col : 1, file || (t && t.file));
CS.cppErr = cerr;
const isT = (t, v) => !!t && (t.t === 'op' || t.t === 'kw') && t.v === v;
const isId = (t, v) => !!t && t.t === 'id' && (v === undefined || t.v === v);

/* ---------- preprocesor ---------- */
// #include / #pragma once / #define (tylko stałe) – linie są zastępowane spacjami, żeby numery linii i kolumn zostały
function prep(src, file) {
  const lines = String(src).replace(/\r/g, '').split('\n'); const inc = []; const defs = Object.create(null); let pragmaOnce = false;
  let inComment = false;
  for (let n = 0; n < lines.length; n++) {
    const L = lines[n];
    if (inComment) { if (L.includes('*/')) inComment = false; continue; }
    const t = L.trimStart();
    if (t.startsWith('/*') && !t.includes('*/')) { inComment = true; continue; }
    if (!t.startsWith('#')) continue;
    const col = L.length - t.length + 1;
    let m;
    if ((m = /^#\s*include\s*([<"])([^>"]+)[>"]/.exec(t))) inc.push({ name: m[2].trim(), sys: m[1] === '<', line: n + 1, col });
    else if (/^#\s*pragma\s+once\b/.test(t)) pragmaOnce = true;
    else if ((m = /^#\s*define\s+([A-Za-z_]\w*)\s+(.+?)\s*$/.exec(t)) && !/\(/.test(m[1])) defs[m[1]] = { v: m[2], line: n + 1 };
    else if (/^#\s*(ifndef|ifdef|endif|define|pragma|if|else|elif|undef)\b/.test(t)) { /* strażniki nagłówków – pomijamy */ }
    else throw cerr('C1021', `invalid preprocessor command '${(t.match(/^#\s*(\w+)/) || [])[1] || ''}'`, { line: n + 1, col }, file);
    lines[n] = ' '.repeat(L.length);
  }
  return { src: lines.join('\n'), inc, defs, pragmaOnce };
}

function lexCpp(src, file) {
  let T;
  try { T = CS.lex(src, 0, 0, { cpp: true, kw: CKW, ops: COPS }); } catch (e) { if (e instanceof CsError) { e.file = file; const m = e.message; if (/Newline in constant|Unterminated string/.test(m)) { e.code = 'C2001'; e.message = 'newline in constant'; } else if (/Empty character/.test(m)) { e.code = 'C2137'; e.message = 'empty character constant'; } else if (/Too many characters/.test(m)) { e.code = 'C2015'; e.message = 'too many characters in constant'; } else if (/Unexpected character/.test(m)) { e.code = 'C2018'; e.message = `unknown character '${(m.match(/'(.)'/) || [])[1]}'`; } } throw e; }
  // L"…" i u8"…" – prefiks znika; sąsiednie literały "a" "b" łączą się
  const out = [];
  for (let k = 0; k < T.length; k++) {
    const t = T[k]; t.file = file;
    if (t.t === 'id' && (t.v === 'L' || t.v === 'u8' || t.v === 'u' || t.v === 'U') && t.adj && T[k + 1] && (T[k + 1].t === 'str' || T[k + 1].t === 'chr')) { T[k + 1].wide = t.v === 'L'; T[k + 1].col0 = t.col; continue; }
    if (t.t === 'str' && out.length && out[out.length - 1].t === 'str' && !out[out.length - 1].cat) { const p = out[out.length - 1]; p.v += t.v; p.eline = t.eline; p.ecol = t.ecol; continue; }
    out.push(t);
  }
  return out;
}

/* ---------- struktura pliku ---------- */
// dzieli plik na elementy najwyższego poziomu: klasy, enumy, funkcje, zmienne, testy, using/typedef
function structure(T, file, ctx) {
  const items = []; let k = 0; const nsStack = [];
  const close = (j, o = '(', c = ')') => { let d = 0; for (; j < T.length; j++) { if (isT(T[j], o)) d++; else if (isT(T[j], c)) { d--; if (!d) return j; } } throw cerr('C1075', `'${o}': no matching token found`, T[Math.min(j, T.length - 1)], file); };
  const closeFrom = (j, o, c) => { let d = 0; const s = j; for (; j < T.length; j++) { if (T[j].t === 'eof') break; if (isT(T[j], o)) d++; else if (isT(T[j], c)) { d--; if (!d) return j; } } throw cerr('C1075', `'${o}': no matching token found`, T[s], file); };
  const skipTo = (j, v) => { let d = 0; for (; j < T.length; j++) { if (!d && isT(T[j], v)) return j; if (isT(T[j], '(') || isT(T[j], '{') || isT(T[j], '[')) d++; else if (isT(T[j], ')') || isT(T[j], '}') || isT(T[j], ']')) d--; else if (!d && isT(T[j], v)) return j; if (T[j].t === 'eof') break; } throw cerr('C2143', `syntax error: missing '${v}' before 'end of file'`, T[j - 1] || T[0], file); };
  let tmpl = null;
  while (k < T.length && T[k].t !== 'eof') {
    const t = T[k];
    if (isT(t, ';')) { k++; continue; }
    if (isT(t, '}') && nsStack.length) { nsStack.pop(); k++; continue; }
    if (isT(t, 'using')) {
      if (isT(T[k + 1], 'namespace')) { const e = skipTo(k, ';'); const name = T.slice(k + 2, e).map(x => x.v).join(''); items.push({ k: 'usingns', name, tok: t, pos: k }); k = e + 1; continue; }
      if (isId(T[k + 1]) && isT(T[k + 2], '=')) { const e = skipTo(k, ';'); items.push({ k: 'alias', name: T[k + 1].v, from: k + 3, to: e, tok: T[k + 1], pos: k }); k = e + 1; continue; }
      const e = skipTo(k, ';'); items.push({ k: 'usingdecl', from: k + 1, to: e, tok: t, pos: k }); k = e + 1; continue;
    }
    if (isT(t, 'namespace')) {
      let j = k + 1; const parts = []; while (isId(T[j]) || isT(T[j], '::')) { if (isId(T[j])) parts.push(T[j].v); j++; }
      if (!isT(T[j], '{')) throw cerr('C2143', "syntax error: missing '{'", T[j], file);
      nsStack.push(parts.join('::')); k = j + 1; continue;
    }
    if (isT(t, 'typedef')) { const e = skipTo(k, ';'); const nameTok = T[e - 1]; items.push({ k: 'alias', name: nameTok.v, from: k + 1, to: e - 1, tok: nameTok, pos: k }); k = e + 1; continue; }
    if (isT(t, 'template')) { const e = close(k + 1, '<', '>'); tmpl = T.slice(k + 2, e).filter(x => isId(x)).map(x => x.v).filter(x => x !== 'T' || true); tmpl = T.slice(k + 2, e).reduce((a, x, n, arr) => { if (isId(x) && (isT(arr[n - 1], 'typename') || isT(arr[n - 1], 'class'))) a.push(x.v); return a; }, []); k = e + 1; continue; }
    if ((isT(t, 'class') || isT(t, 'struct')) && isId(T[k + 1])) {
      const name = T[k + 1].v; let j = k + 2;
      if (isT(T[j], ';')) { items.push({ k: 'fwd', name, tok: T[k + 1], pos: k }); k = j + 1; continue; }
      if (isId(T[j], 'final')) j++;
      const bases = [];
      if (isT(T[j], ':')) {
        j++;
        for (;;) {
          let acc = isT(t, 'struct') ? 'public' : 'private';
          if (isT(T[j], 'virtual')) j++;
          if (isT(T[j], 'public') || isT(T[j], 'private') || isT(T[j], 'protected')) { acc = T[j].v; j++; }
          const s = j; while (!isT(T[j], ',') && !isT(T[j], '{') && T[j].t !== 'eof') { if (isT(T[j], '<')) j = close(j, '<', '>'); j++; }
          const bt = T.slice(s, j); const lt = bt.findIndex(x => isT(x, '<')); const bn = (lt < 0 ? bt : bt.slice(0, lt)).filter(x => isId(x)).map(x => x.v);
          bases.push({ name: bn.filter(x => x !== 'std' && x !== 'testing').join('::'), toks: bt, acc, tok: T[s] });
          if (isT(T[j], ',')) { j++; continue; } break;
        }
      }
      if (!isT(T[j], '{')) throw cerr('C2143', `syntax error: missing ';' before '${T[j].v}'`, T[j], file);
      const e = closeFrom(j, '{', '}');
      const it = { k: 'class', kw: t.v, name, tok: T[k + 1], bases, from: j + 1, to: e, pos: k, tmpl, ns: nsStack.join('::') }; tmpl = null;
      items.push(it);
      k = e + 1;
      if (!isT(T[k], ';')) { if (isId(T[k])) { const e2 = skipTo(k, ';'); items.push({ k: 'var', from: k - 1, to: e2, typeName: name, pos: k, tok: T[k] }); k = e2 + 1; continue; } throw cerr('C2143', `syntax error: missing ';' after '}'`, T[e], file); }
      k++; continue;
    }
    if (isT(t, 'enum')) {
      let j = k + 1; let scoped = false; if (isT(T[j], 'class') || isT(T[j], 'struct')) { scoped = true; j++; }
      const nameTok = T[j]; j++;
      if (isT(T[j], ':')) { while (!isT(T[j], '{')) j++; }
      const e = closeFrom(j, '{', '}');
      const mem = []; for (let q = j + 1; q < e; q++) if (isId(T[q]) && (isT(T[q - 1], '{') || isT(T[q - 1], ','))) mem.push(T[q].v);
      items.push({ k: 'enum', name: nameTok.v, tok: nameTok, scoped, from: j + 1, to: e, members: mem, pos: k });
      k = e + 1; if (isT(T[k], ';')) k++; else throw cerr('C2143', "syntax error: missing ';' after '}'", T[e], file);
      continue;
    }
    if (isId(t, 'TEST_CLASS') && isT(T[k + 1], '(')) {
      const c = close(k + 1); const name = T[k + 2].v; let j = c + 1;
      if (!isT(T[j], '{')) throw cerr('C2143', "syntax error: missing '{'", T[j], file);
      const e = closeFrom(j, '{', '}');
      items.push({ k: 'class', kw: 'class', name, tok: T[k + 2], bases: [], from: j + 1, to: e, pos: k, testClass: true, ns: nsStack.join('::') });
      k = e + 1; if (isT(T[k], ';')) k++; continue;
    }
    if ((isId(t, 'TEST') || isId(t, 'TEST_F') || isId(t, 'TEST_P')) && isT(T[k + 1], '(')) {
      const c = close(k + 1); const parts = splitArgs(T, k + 2, c);
      if (parts.length !== 2) throw cerr('C2660', `'${t.v}': macro requires 2 arguments`, t, file);
      const suite = parts[0].map(x => x.v).join(''), name = parts[1].map(x => x.v).join('');
      if (!isT(T[c + 1], '{')) throw cerr('C2143', "syntax error: missing ';' before '}'", T[c + 1], file);
      const e = closeFrom(c + 1, '{', '}');
      items.push({ k: 'gtest', kind: t.v, suite, name, tok: t, suiteTok: parts[0][0], nameTok: parts[1][0], from: c + 2, to: e, pos: k });
      k = e + 1; continue;
    }
    if ((isId(t, 'INSTANTIATE_TEST_SUITE_P') || isId(t, 'INSTANTIATE_TEST_CASE_P')) && isT(T[k + 1], '(')) {
      const c = close(k + 1); const parts = splitArgs(T, k + 2, c);
      items.push({ k: 'ginst', prefix: parts[0].map(x => x.v).join(''), suite: parts[1].map(x => x.v).join(''), gen: parts[2], tok: t, pos: k });
      k = c + 1; if (isT(T[k], ';')) k++; continue;
    }
    // deklaracja: funkcja (definicja / prototyp) albo zmienna globalna
    const d = declHead(T, k, file, null, ctx);
    if (!d) throw cerr('C2059', `syntax error: '${t.t === 'str' ? 'string' : t.v}'`, t, file);
    d.tmpl = tmpl; tmpl = null; d.pos = k; d.ns = nsStack.join('::');
    if (d.isFunc) {
      let j = d.after;
      if (isT(T[j], ':') && d.isCtor) { const b = skipTo(j, '{'); d.initFrom = j + 1; d.initTo = b; j = b; }
      if (isT(T[j], '{')) { const e = closeFrom(j, '{', '}'); d.bodyFrom = j + 1; d.bodyTo = e; k = e + 1; }
      else if (isT(T[j], ';')) { d.proto = true; k = j + 1; }
      else if (isT(T[j], '=') && (isT(T[j + 1], 'default') || isT(T[j + 1], 'delete'))) { d.proto = true; d.dflt = T[j + 1].v; k = skipTo(j, ';') + 1; }
      else throw cerr('C2143', `syntax error: missing ';' before '${T[j].t === 'eof' ? 'end of file' : T[j].v}'`, T[j], file);
      items.push(Object.assign(d, { k: 'func' }));
    } else {
      const e = skipTo(k, ';'); items.push(Object.assign(d, { k: 'var', from: k, to: e })); k = e + 1;
    }
  }
  if (nsStack.length) throw cerr('C1075', "'{': no matching token found", T[T.length - 1], file);
  return items;
}
// argumenty makra: przecinki tylko na poziomie nawiasów ( ) (jak w preprocesorze)
function splitArgs(T, a, b) { const parts = []; let cur = [], d = 0; for (let j = a; j < b; j++) { const t = T[j]; if (isT(t, '(')) d++; if (isT(t, ')')) d--; if (!d && isT(t, ',')) { parts.push(cur); cur = []; continue; } cur.push(t); } if (cur.length || parts.length) parts.push(cur); return parts; }

/* ---------- typy ---------- */
// czy od pozycji k zaczyna się typ? (słowo kluczowe typu, nazwa klasy użytkownika, typ biblioteki std)
function typeStart(T, k, ctx) {
  const t = T[k];
  if (!t) return false;
  if (t.t === 'kw') return ['int', 'double', 'float', 'char', 'bool', 'void', 'long', 'short', 'unsigned', 'signed', 'auto', 'const', 'wchar_t', 'constexpr', 'typename', 'volatile'].includes(t.v);
  if (t.t !== 'id') return false;
  let j = k; if (isId(T[j], 'std') && isT(T[j + 1], '::')) j += 2;
  const n = T[j]; if (!isId(n)) return false;
  return !!(STDT[n.v] || ctx.types.has(n.v) || ctx.aliases[n.v] || (ctx.tparams && ctx.tparams.has(n.v)));
}
// parsuje typ C++; zwraca { toks (tokeny typu CappySharp), end, ref, cref, ptr, prim, cls, text }
function parseType(T, k, ctx, file) {
  const s = k; let isConst = false;
  const out = []; const W = (t, v) => out.push(word(t, v));
  while (isT(T[k], 'const') || isT(T[k], 'volatile') || isT(T[k], 'typename') || isT(T[k], 'constexpr')) { if (!isT(T[k], 'typename')) isConst = true; k++; }
  const t0 = T[k]; let base = null; let text = '';
  // unsigned / signed / long / short
  if (isT(t0, 'unsigned') || isT(t0, 'signed') || isT(t0, 'long') || isT(t0, 'short')) {
    let uns = false, longs = 0, short = false, ch = false, dbl = false;
    while (isT(T[k], 'unsigned') || isT(T[k], 'signed') || isT(T[k], 'long') || isT(T[k], 'short') || isT(T[k], 'int') || isT(T[k], 'char') || isT(T[k], 'double')) {
      const v = T[k].v; if (v === 'unsigned') uns = true; if (v === 'long') longs++; if (v === 'short') short = true; if (v === 'char') ch = true; if (v === 'double') dbl = true; k++;
    }
    base = dbl ? 'double' : ch ? (uns ? 'byte' : 'sbyte') : short ? (uns ? 'ushort' : 'short') : longs >= 2 ? (uns ? 'ulong' : 'long') : (uns ? 'uint' : 'int');
    text = T.slice(s, k).map(x => x.v).join(' '); W(t0, base);
  } else if (t0 && t0.t === 'kw' && ['int', 'double', 'float', 'char', 'bool', 'void', 'auto', 'wchar_t'].includes(t0.v)) {
    base = t0.v === 'auto' ? 'var' : t0.v === 'wchar_t' ? 'char' : t0.v; text = t0.v; k++;
    out.push(base === 'var' ? { t: 'id', v: 'var', line: t0.line, col: t0.col, file } : word(t0, base));
  } else if (isId(t0) || isT(t0, '::')) {
    if (isT(T[k], '::')) k++;
    let parts = [];
    for (;;) {
      if (!isId(T[k])) throw cerr('C2059', `syntax error: '${T[k] ? T[k].v : ''}'`, T[k] || t0, file);
      const nt = T[k]; parts.push(nt); k++;
      if (isT(T[k], '<')) { const r = targs(k); parts[parts.length - 1] = Object.assign({}, nt, { targs: r.args }); k = r.end + 1; }
      if (isT(T[k], '::') && isId(T[k + 1]) && !ctx.types.has(nt.v) && !ctx.aliases[nt.v] && !STDT[nt.v]) { k++; continue; }
      break;
    }
    parts = parts.filter(p => !(p.v === 'std' && !p.targs));
    const last = parts[parts.length - 1];
    const nm = last.v;
    text = T.slice(s, k).map(x => x.v).join('');
    if (ctx.aliases[nm] && !last.targs) { const al = ctx.aliases[nm]; out.push(...al.toks.map(x => Object.assign({}, x, { line: last.line, col: last.col, file }))); base = al.base; }
    else {
      const st = STDT[nm];
      base = st && !ctx.types.has(nm) ? st[0] : nm;
      if (nm === 'function' && last.targs) {
        // function<R(A, B)> -> Func<A, B, R> / Action<A, B>
        const sig = last.targs[0]; out.push(Object.assign({}, last, { t: 'id', v: sig.ret === 'void' ? 'Action' : 'Func' }));
        const ps = sig.params.slice(); if (sig.ret !== 'void') ps.push(sig.retToks);
        if (ps.length) { out.push(op(last, '<')); ps.forEach((p, n) => { if (n) out.push(op(last, ',')); out.push(...p); }); out.push(op(last, '>')); }
        base = 'function';
      } else {
        out.push(base === 'string' ? word(last, 'string') : PRIM.has(base) ? word(last, base) : Object.assign({}, last, { t: 'id', v: base }));
        if (last.targs) { out.push(op(last, '<')); last.targs.forEach((a, n) => { if (n) out.push(op(last, ',')); out.push(...a.toks); }); out.push(op(last, '>')); }
      }
    }
  } else return null;
  // const po typie, wskaźniki i referencje
  let ref = false, ptr = false;
  for (;;) {
    if (isT(T[k], 'const')) { isConst = true; k++; continue; }
    if (isT(T[k], '&') || isT(T[k], '&&')) { ref = T[k].v; k++; continue; }
    if (isT(T[k], '*')) { ptr = true; k++; continue; }
    break;
  }
  if (ptr) {
    if (base === 'char' || base === 'wchar_t') { out.length = 0; out.push(word(t0, 'string')); base = 'string'; ptr = false; }
    else throw cerr('KAPI', 'CappyC++ does not support pointers (*) – use references (&), objects and std::vector', T[k - 1], file);
  }
  const prim = PRIM.has(base) || ctx.enums.has(base) || base === 'var';
  return { toks: out, end: k, ref, cref: !!ref && isConst, isConst, ptr, prim, base, text, str: base === 'string' };

  function targs(k0) {
    const args = []; let j = k0 + 1;
    if (isT(T[j], '>')) return { args, end: j };
    for (;;) {
      if (T[j].t === 'num') { args.push({ toks: [T[j]], num: true }); j++; }
      else {
        const r = parseType(T, j, ctx, file);
        if (!r) throw cerr('C2059', `syntax error: '${T[j].v}'`, T[j], file);
        j = r.end;
        if (isT(T[j], '(')) { // sygnatura funkcji: R(A, B)
          const ps = []; j++;
          while (!isT(T[j], ')')) { const p = parseType(T, j, ctx, file); ps.push(p.toks); j = p.end; if (isId(T[j])) j++; if (isT(T[j], ',')) j++; }
          j++; args.push({ toks: r.toks, ret: r.base, retToks: r.toks, params: ps });
        } else args.push({ toks: r.toks, base: r.base });
      }
      if (isT(T[j], ',')) { j++; continue; }
      if (isT(T[j], '>')) return { args, end: j };
      throw cerr('C2059', `syntax error: '${T[j].v}'`, T[j], file);
    }
  }
}
const CSKW = () => CS.KEYWORDS;
function word(t, v) { return { t: CS.KEYWORDS.has(v) ? 'kw' : 'id', v, line: t.line, col: t.col, eline: t.eline, ecol: t.ecol, file: t.file }; }
function op(t, v) { return { t: 'op', v, line: t.line, col: t.col, eline: t.eline, ecol: t.ecol, file: t.file }; }
function idt(t, v) { return { t: 'id', v, line: t.line, col: t.col, eline: t.eline, ecol: t.ecol, file: t.file }; }

// nagłówek deklaracji: specyfikatory, typ, nazwa (także Klasa::metoda, operator==, ~Klasa), czy funkcja
function declHead(T, k, file, cls, ctx) {
  const spec = new Set(); const s0 = k;
  while (T[k] && ((T[k].t === 'kw' && ['static', 'inline', 'virtual', 'explicit', 'constexpr', 'friend', 'mutable', 'extern', 'register'].includes(T[k].v)))) { spec.add(T[k].v); k++; }
  // konstruktor / destruktor w klasie: Nazwa( / ~Nazwa(
  if (cls && isT(T[k], '~') && isId(T[k + 1], cls)) { const c = closeP(T, k + 2, file); return { spec, isFunc: true, isDtor: true, name: '~' + cls, tok: T[k + 1], pFrom: k + 3, pTo: c, after: afterQuals(T, c + 1), quals: quals(T, c + 1) }; }
  if (cls && isId(T[k], cls) && isT(T[k + 1], '(')) { const c = closeP(T, k + 1, file); return { spec, isFunc: true, isCtor: true, name: cls, tok: T[k], pFrom: k + 2, pTo: c, after: afterQuals(T, c + 1), quals: quals(T, c + 1) }; }
  // poza klasą: Klasa::Klasa( / Klasa::~Klasa(
  if (!cls && isId(T[k]) && isT(T[k + 1], '::') && isId(T[k + 2], T[k].v) && isT(T[k + 3], '(')) { const c = closeP(T, k + 3, file); return { spec, isFunc: true, isCtor: true, qual: T[k].v, name: T[k].v, tok: T[k + 2], pFrom: k + 4, pTo: c, after: afterQuals(T, c + 1), quals: quals(T, c + 1) }; }
  if (!cls && isId(T[k]) && isT(T[k + 1], '::') && isT(T[k + 2], '~')) { const c = closeP(T, k + 4, file); return { spec, isFunc: true, isDtor: true, qual: T[k].v, name: '~' + T[k].v, tok: T[k + 3], pFrom: k + 5, pTo: c, after: afterQuals(T, c + 1), quals: quals(T, c + 1) }; }
  const ty = parseType(T, k, ctx, file);
  if (!ty) return null;
  k = ty.end;
  // nazwa
  let qual = null, name = null, nameTok = T[k];
  if (isId(T[k]) && isT(T[k + 1], '::') && (isId(T[k + 2]) || isT(T[k + 2], 'operator'))) { qual = T[k].v; k += 2; nameTok = T[k]; }
  if (isT(T[k], 'operator')) {
    let j = k + 1; let o = '';
    if (isT(T[j], '(') && isT(T[j + 1], ')')) { o = '()'; j += 2; } else if (isT(T[j], '[') && isT(T[j + 1], ']')) { o = '[]'; j += 2; }
    else if (isT(T[j], '>') && isT(T[j + 1], '>') && T[j].adj) { o = '>>'; j += 2; }
    else { o = T[j].v; j++; }
    name = 'operator_' + (OPNAME[o] || 'x'); nameTok = T[k]; k = j;
    if (!isT(T[k], '(')) throw cerr('C2059', `syntax error: '${T[k].v}'`, T[k], file);
  } else if (isId(T[k])) { name = T[k].v; k++; }
  else return Object.assign({ spec, type: ty, noName: true, tok: T[k] }, { isFunc: false });
  if (isT(T[k], '(') && !(cls === null && ctx.types.has(ty.base) === false && false)) {
    // Typ nazwa(…) – funkcja, chyba że w środku są wyrażenia (wtedy to zmienna z konstruktorem: Kalkulator k(5);)
    const c = closeP(T, k, file);
    if (looksLikeParams(T, k + 1, c, ctx)) return { spec, type: ty, qual, name, tok: nameTok, isFunc: true, pFrom: k + 1, pTo: c, after: afterQuals(T, c + 1), quals: quals(T, c + 1), op: name.startsWith('operator_') };
  }
  return { spec, type: ty, qual, name, tok: nameTok, isFunc: false, declFrom: s0 };
}
function closeP(T, k, file) { let d = 0; for (let j = k; j < T.length; j++) { if (isT(T[j], '(')) d++; else if (isT(T[j], ')')) { d--; if (!d) return j; } if (T[j].t === 'eof') break; } throw cerr('C2143', "syntax error: missing ')' before ';'", T[k], file); }
function looksLikeParams(T, a, b, ctx) { if (a === b) return true; if (isT(T[a], 'void') && b === a + 1) return true; return typeStart(T, a, ctx); }
function quals(T, k) { const q = new Set(); for (;;) { const t = T[k]; if (isT(t, 'const')) q.add('const'); else if (isT(t, 'noexcept')) { q.add('noexcept'); if (isT(T[k + 1], '(')) { k = closeP(T, k + 1) ; } } else if (isId(t, 'override')) q.add('override'); else if (isId(t, 'final')) q.add('final'); else if (isT(t, '=') && T[k + 1] && T[k + 1].t === 'num' && T[k + 1].v.v === 0) { q.add('pure'); k++; } else if (isT(t, '->')) { k++; while (T[k] && !isT(T[k], '{') && !isT(T[k], ';')) k++; continue; } else break; k++; } return q; }
function afterQuals(T, k) { for (;;) { const t = T[k]; if (isT(t, 'const') || isId(t, 'override') || isId(t, 'final')) { k++; continue; } if (isT(t, 'noexcept')) { k++; if (isT(T[k], '(')) k = closeP(T, k) + 1; continue; } if (isT(t, '=') && T[k + 1] && T[k + 1].t === 'num' && T[k + 1].v.v === 0) { k += 2; continue; } if (isT(t, '->')) { k++; while (T[k] && !isT(T[k], '{') && !isT(T[k], ';')) k++; continue; } return k; } }

CS.cpp = CS.cpp || {};
Object.assign(CS.cpp, { CKW, COPS, STDT, STDF, NEED, HDRS, PRIM, GT_ASSERT, prep, lexCpp, structure, splitArgs, typeStart, parseType, declHead, isT, isId, word, op, idt, closeP });
})(typeof window !== 'undefined' ? window : globalThis);
