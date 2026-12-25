/* ===== CappyC++: biblioteka standardowa C++ na interpreterze CappySharp =====
   Włączana flagą it.cpp (opts.cpp). Semantyka wartości (kopiowanie obiektów i kontenerów przy przypisaniu i przekazaniu
   przez wartość), referencje T& (parametry, zmienne, for (auto& x : v)), konwersje liczbowe jak w C++ (int/unsigned/double,
   bool jako 0/1), strumienie cout/cin/stringstream z formatowaniem (%g, fixed, setprecision, setw), std::string jako wartość,
   vector/map/set/pair/tuple, iteratory i <algorithm>, wyjątki std (what()), mt19937. */
(function (G) {
'use strict';
const CS = G.CS;
const { N, Obj, Arr, Coll, EnumVal, KVP, Fn, MRef, Multi, TypeObj, TypeVal, Ref, Tup, CsThrow, CsError, Interp, mk, num, tname } = CS;
const P = Interp.prototype;
// Metody nadpisywane przez ten plik działają tylko w trybie it.cpp – inne języki (C#, Java) w tej samej stronie
// muszą dostać oryginał. Bez tego np. string.Substring w C# przestawał działać po załadowaniu silnika.
const __ORIG_CPP = {}; Object.getOwnPropertyNames(P).forEach(k => { __ORIG_CPP[k] = P[k]; });
const NOPE = Interp.NOPE;
const S = v => typeof v === 'string';
const INTS = CS.INTS;
const OPN = CS.CPP_OPNAME;

/* ---------- wartości C++ ---------- */
let CID = 0;
class CVec { constructor(kind, el, a) { this.kind = kind; this.el = el; this.a = a || []; this.id = ++CID; } }
class CMap { constructor(kind, kt, vt) { this.kind = kind; this.kt = kt; this.vt = vt; this.m = new Map(); this.id = ++CID; } }
class CSet { constructor(kind, el) { this.kind = kind; this.el = el; this.m = new Map(); this.multi = []; this.id = ++CID; } }
class CPair { constructor(first, second, live) { this.first = first; this.second = second; if (live) this.live = live; } }
class CIter { constructor(c, i, ref) { this.c = c; this.i = i; if (ref) this.ref = ref; } }
class CStream { constructor(kind, buf) { this.kind = kind; this.buf = buf || ''; this.pos = 0; this.fail = false; this.eof = false; this.f = { prec: 6, fixed: false, sci: false, alpha: false, width: 0, fill: ' ', left: false }; } }
class Manip { constructor(k, v) { this.k = k; this.v = v; } }
class Brace { constructor(items) { this.items = items; } }
class CRng { constructor(seed, bits) { this.bits = bits || 32; this.seed(seed === undefined ? 5489 : seed); } }
class CDist { constructor(kind, a, b) { this.kind = kind; this.a = a; this.b = b; } }
class Crash { constructor(kind, msg, line, file) { this.kind = kind; this.msg = msg; this.line = line; this.file = file; } }
Object.assign(CS, { CVec, CMap, CSet, CPair, CIter, CStream, Manip, Brace, CRng, CDist, Crash });

// mt19937 (ten sam algorytm co std::mt19937, wynik niezależny od kompilatora)
CRng.prototype.seed = function (s) { const mt = this.mt = new Uint32Array(624); mt[0] = s >>> 0; for (let i = 1; i < 624; i++) { const p = mt[i - 1] ^ (mt[i - 1] >>> 30); mt[i] = (Math.imul(1812433253, p) + i) >>> 0; } this.idx = 624; };
CRng.prototype.next = function () {
  const mt = this.mt;
  if (this.idx >= 624) { for (let i = 0; i < 624; i++) { const y = (mt[i] & 0x80000000) | (mt[(i + 1) % 624] & 0x7fffffff); mt[i] = mt[(i + 397) % 624] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0); } this.idx = 0; }
  let y = mt[this.idx++]; y ^= y >>> 11; y ^= (y << 7) & 0x9d2c5680; y ^= (y << 15) & 0xefc60000; y ^= y >>> 18; return y >>> 0;
};

/* ---------- wyjątki std ---------- */
const CEXC = {};
function defC(name, base) {
  const B = base ? CEXC[base] : null;
  const Cl = { name, native: true, ns: 'std', base: B, kind: 'class', fields: new Map(), props: new Map(), methods: new Map(), ctors: [], ops: new Map(), ifaces: [], sv: {}, sinit: true, cppEx: true,
    nget: {},
    nctor(o, args) { const a = args.map(x => (x instanceof Ref ? x.get() : x)); o.f.Message = a.length ? (S(a[0]) ? a[0] : this.cstr(a[0])) : (name === 'exception' ? 'Unknown exception' : name === 'bad_alloc' ? 'bad allocation' : ''); o.f.InnerException = null; } };
  CEXC[name] = Cl; return Cl;
}
defC('exception'); defC('logic_error', 'exception'); defC('runtime_error', 'exception'); defC('bad_alloc', 'exception');
['invalid_argument', 'domain_error', 'length_error', 'out_of_range'].forEach(n => defC(n, 'logic_error'));
['range_error', 'overflow_error', 'underflow_error'].forEach(n => defC(n, 'runtime_error'));
CS.CEXC = CEXC;
P.cthrow = function (name, msg, nd) { const o = new Obj(CEXC[name]); o.f.Message = msg; o.f.InnerException = null; throw new CsThrow(o, nd ? nd.line : this.line); };
P.crash = function (kind, msg, nd) { throw new Crash(kind, msg, nd ? nd.line : this.line, (nd && nd.file) || this.file); };
const isCEx = o => { let c = o && o.cls; while (c) { if (c.cppEx) return true; c = c.base; } return false; };

/* ---------- nazwy typów (do komunikatów jak w MSVC) ---------- */
const PRIMN = { int: 'int', double: 'double', float: 'float', char: 'char', bool: 'bool', long: '__int64', ulong: 'unsigned __int64', uint: 'unsigned int', short: 'short', ushort: 'unsigned short', byte: 'unsigned char', sbyte: 'signed char', void: 'void', string: 'std::string' };
function ctn(t) {
  if (!t) return '?';
  if (PRIMN[t.n]) return PRIMN[t.n];
  const a = t.a || [];
  if (t.n === 'vector') return `std::vector<${ctn(a[0])},std::allocator<${ctn(a[0])}>>`;
  if (t.n === 'map') return `std::map<${ctn(a[0])},${ctn(a[1])},std::less<${ctn(a[0])}>,std::allocator<std::pair<const ${ctn(a[0])},${ctn(a[1])}>>>`;
  if (t.n === 'set') return `std::set<${ctn(a[0])},std::less<${ctn(a[0])}>,std::allocator<${ctn(a[0])}>>`;
  if (t.n === 'pair') return `std::pair<${ctn(a[0])},${ctn(a[1])}>`;
  if (CEXC[t.n] || ['ostream', 'istream', 'ostringstream', 'istringstream', 'stringstream'].includes(t.n)) return 'std::' + ({ ostream: 'basic_ostream<char,std::char_traits<char>>', istream: 'basic_istream<char,std::char_traits<char>>' }[t.n] || t.n);
  return t.n + (a.length ? '<' + a.map(ctn).join(',') + '>' : '');
}
CS.ctn = ctn;
P.ctypeOf = function (v, nd) {
  if (v === null || v === undefined) return 'nullptr';
  if (S(v)) return nd && nd.k === 'Lit' ? `const char [${v.length + 1}]` : 'std::string';
  if (typeof v === 'boolean') return 'bool';
  if (v instanceof N) return PRIMN[v.t] || v.t;
  if (v instanceof Obj) return (v.cls.native ? 'std::' : '') + v.cls.name;
  if (v instanceof CVec) return ctn({ n: v.kind === 'vector' ? 'vector' : v.kind, a: [v.el] });
  if (v instanceof CMap) return ctn({ n: v.kind, a: [v.kt, v.vt] });
  if (v instanceof CSet) return ctn({ n: v.kind, a: [v.el] });
  if (v instanceof CPair) return 'std::pair<…>';
  if (v instanceof EnumVal) return v.e.name;
  if (v instanceof CStream) return v.kind === 'cout' || v.kind === 'cerr' ? 'std::ostream' : v.kind === 'cin' ? 'std::istream' : 'std::' + v.kind;
  if (v instanceof Fn) return 'lambda';
  return this.typeOf(v);
};

/* ---------- formatowanie liczb jak printf (%g, %f, %e), z dokładnym zaokrąglaniem połówek do parzystej ---------- */
function exact(x) { // x > 0 skończone -> { D: cyfry (BigInt), E: wykładnik dziesiętny }, x = D * 10^E
  const b = new DataView(new ArrayBuffer(8)); b.setFloat64(0, x);
  const hi = b.getUint32(0), lo = b.getUint32(4); let e2 = (hi >>> 20) & 0x7ff; let m = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
  if (e2 === 0) e2 = 1; else m |= 1n << 52n; e2 -= 1075;
  if (e2 >= 0) return { D: m << BigInt(e2), E: 0 };
  return { D: m * 5n ** BigInt(-e2), E: e2 };
}
function roundAt(D, E, q) { // zaokrąglij D*10^E do wielokrotności 10^q -> BigInt n (wartość n*10^q)
  if (q <= E) return D * 10n ** BigInt(E - q);
  const div = 10n ** BigInt(q - E); let n = D / div; const r = D % div; const h = r * 2n;
  if (h > div || (h === div && (n & 1n))) n += 1n;
  return n;
}
const digitsLen = n => (n === 0n ? 1 : n.toString().length);
function fmtFixed(x, p) {
  if (!Number.isFinite(x)) return nonfin(x);
  const neg = x < 0 || Object.is(x, -0); const a = Math.abs(x);
  let s;
  if (a === 0) s = '0' + (p ? '.' + '0'.repeat(p) : '');
  else { const { D, E } = exact(a); const n = roundAt(D, E, -p).toString().padStart(p + 1, '0'); s = p ? n.slice(0, n.length - p) + '.' + n.slice(n.length - p) : n; }
  return (neg && /[1-9]/.test(s) ? '-' : neg && Object.is(x, -0) ? '-' : neg ? '-' : '') + s;
}
function expParts(a, p) { // a>0, p cyfr po kropce -> { m: 'd.ddd', X }
  const { D, E } = exact(a); let X = digitsLen(D) - 1 + E; let n = roundAt(D, E, X - p);
  if (digitsLen(n) > p + 1) { X++; n = roundAt(D, E, X - p); }
  const s = n.toString(); return { m: s[0] + (p ? '.' + s.slice(1) : ''), X };
}
const expStr = X => (X < 0 ? '-' : '+') + String(Math.abs(X)).padStart(2, '0');
function fmtSci(x, p) { if (!Number.isFinite(x)) return nonfin(x); const neg = x < 0; const a = Math.abs(x); if (a === 0) return (neg || Object.is(x, -0) ? '-' : '') + '0' + (p ? '.' + '0'.repeat(p) : '') + 'e+00'; const r = expParts(a, p); return (neg ? '-' : '') + r.m + 'e' + expStr(r.X); }
function fmtG(x, P) {
  if (!Number.isFinite(x)) return nonfin(x);
  if (P === 0) P = 1;
  const neg = x < 0 || Object.is(x, -0); const a = Math.abs(x);
  if (a === 0) return (Object.is(x, -0) ? '-' : '') + '0';
  const { X } = expParts(a, P - 1);
  let s;
  if (P > X && X >= -4) { s = fmtFixed(a, P - 1 - X); if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, ''); }
  else { const r = expParts(a, P - 1); let m = r.m; if (m.includes('.')) m = m.replace(/0+$/, '').replace(/\.$/, ''); s = m + 'e' + expStr(r.X); }
  return (neg ? '-' : '') + s;
}
// najkrótszy zapis, który po odczytaniu daje tę samą liczbę (jak GoogleTest przy wypisywaniu double)
function fmtRound(x) { if (!Number.isFinite(x)) return nonfin(x); for (let p = 1; p <= 17; p++) { const s = fmtG(x, p); if (Number(s) === x) return s; } return fmtG(x, 17); }
function nonfin(x) { return Number.isNaN(x) ? 'nan' : x > 0 ? 'inf' : '-inf'; }
CS.cfmt = { fmtFixed, fmtSci, fmtG, fmtRound };

// wartość -> tekst jak operator<< (stan strumienia: precyzja, fixed, boolalpha)
P.cstr = function (v, f, nd) {
  f = f || { prec: 6 };
  if (v instanceof Ref) v = v.get();
  if (S(v)) return v;
  if (typeof v === 'boolean') return f.alpha ? (v ? 'true' : 'false') : (v ? '1' : '0');
  if (v instanceof N) {
    if (v.t === 'char' || v.t === 'byte' || v.t === 'sbyte') return String.fromCharCode(v.t === 'sbyte' ? v.v & 255 : v.v);
    if (v.t === 'double' || v.t === 'float') { const x = v.v; return f.fixed ? fmtFixed(x, f.prec) : f.sci ? fmtSci(x, f.prec) : fmtG(x, f.prec); }
    return String(v.v);
  }
  if (v instanceof EnumVal) return String(v.v);
  if (v === null) this.err('C2679', "binary '<<': no operator found which takes a right-hand operand of type 'nullptr_t'", nd);
  this.err('C2679', `binary '<<': no operator found which takes a right-hand operand of type '${this.ctypeOf(v)}' (or there is no acceptable conversion)`, nd);
};

/* ---------- klucze i porównania ---------- */
P.ckey = function (k) {
  if (S(k)) return 's' + k;
  if (k instanceof N) return 'n' + (k.t === 'double' || k.t === 'float' ? Number(k.v) : String(k.v));
  if (typeof k === 'boolean') return 'n' + (k ? 1 : 0);
  if (k instanceof EnumVal) return 'n' + k.v;
  if (k instanceof CPair) return 'p(' + this.ckey(k.first) + ',' + this.ckey(k.second) + ')';
  if (k instanceof Tup) return 't(' + k.items.map(x => this.ckey(x)).join(',') + ')';
  if (k instanceof CVec) return 'v[' + k.a.map(x => this.ckey(x)).join(',') + ']';
  if (k instanceof Obj) return 'o' + Object.keys(k.f).map(f => this.ckey(k.f[f])).join(',');
  return 'x' + String(k);
};
// a < b jak operator< w C++ (napisy leksykograficznie po bajtach, pary i wektory leksykograficznie, obiekty przez operator<)
P.cless = function (a, b, nd) {
  if (a instanceof Ref) a = a.get(); if (b instanceof Ref) b = b.get();
  if (S(a) && S(b)) { const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) { const x = a.charCodeAt(i), y = b.charCodeAt(i); if (x !== y) return x < y; } return a.length < b.length; }
  if ((a instanceof N || typeof a === 'boolean' || a instanceof EnumVal) && (b instanceof N || typeof b === 'boolean' || b instanceof EnumVal)) return this.cbinop('<', a, b, nd) === true;
  if (a instanceof CPair && b instanceof CPair) return this.cless(a.first, b.first, nd) || (!this.cless(b.first, a.first, nd) && this.cless(a.second, b.second, nd));
  if (a instanceof Tup && b instanceof Tup) { for (let i = 0; i < a.items.length; i++) { if (this.cless(a.items[i], b.items[i], nd)) return true; if (this.cless(b.items[i], a.items[i], nd)) return false; } return false; }
  if (a instanceof CVec && b instanceof CVec) { const n = Math.min(a.a.length, b.a.length); for (let i = 0; i < n; i++) { if (this.cless(a.a[i], b.a[i], nd)) return true; if (this.cless(b.a[i], a.a[i], nd)) return false; } return a.a.length < b.a.length; }
  if (a instanceof Obj) { const r = this.cuserOp('<', a, b, nd); if (r !== NOPE) return this.truthy(r); }
  this.err('C2676', `binary '<': '${this.ctypeOf(a)}' does not define this operator or a conversion to a type acceptable to the predefined operator`, nd);
};
P.ceq = function (a, b, nd) {
  if (a instanceof Ref) a = a.get(); if (b instanceof Ref) b = b.get();
  if (S(a) && S(b)) return a === b;
  if ((a instanceof N || typeof a === 'boolean' || a instanceof EnumVal) && (b instanceof N || typeof b === 'boolean' || b instanceof EnumVal)) return this.cbinop('==', a, b, nd) === true;
  if (a instanceof CPair && b instanceof CPair) return this.ceq(a.first, b.first, nd) && this.ceq(a.second, b.second, nd);
  if (a instanceof Tup && b instanceof Tup) return a.items.length === b.items.length && a.items.every((x, i) => this.ceq(x, b.items[i], nd));
  if (a instanceof CVec && b instanceof CVec) return a.a.length === b.a.length && a.a.every((x, i) => this.ceq(x, b.a[i], nd));
  if (a instanceof CMap && b instanceof CMap) { const x = this.mapEntries(a), y = this.mapEntries(b); return x.length === y.length && x.every((e, i) => this.ceq(e[0], y[i][0], nd) && this.ceq(e[1], y[i][1], nd)); }
  if (a instanceof CSet && b instanceof CSet) { const x = this.setItems(a), y = this.setItems(b); return x.length === y.length && x.every((e, i) => this.ceq(e, y[i], nd)); }
  if (a instanceof CIter && b instanceof CIter) return (a.c === b.c && a.i === b.i) || !!(a.ref && b.ref && a.i === b.i);
  if (a === null || b === null) return a === b;
  if (a instanceof Obj) { const r = this.cuserOp('==', a, b, nd); if (r !== NOPE) return this.truthy(r); }
  this.err('C2676', `binary '==': '${this.ctypeOf(a)}' does not define this operator or a conversion to a type acceptable to the predefined operator`, nd);
};
P.mapEntries = function (m) { const e = [...m.m.values()]; if (m.kind === 'map') e.sort((x, y) => (this.cless(x[0], y[0]) ? -1 : this.cless(y[0], x[0]) ? 1 : 0)); return e; };
P.setItems = function (s) { if (s.kind === 'multiset') return s.multi.slice(); const e = [...s.m.values()]; if (s.kind === 'set') e.sort((x, y) => (this.cless(x, y) ? -1 : this.cless(y, x) ? 1 : 0)); return e; };
P.truthy = function (v, nd) {
  if (v instanceof Ref) v = v.get();
  if (typeof v === 'boolean') return v;
  if (v instanceof N) return typeof v.v === 'bigint' ? v.v !== 0n : v.v !== 0;
  if (v instanceof EnumVal) return v.v !== 0;
  if (v instanceof CStream) return !v.fail;
  if (v === null) return false;
  if (v instanceof Fn || v instanceof MRef) return true;
  this.err('C2451', `a conditional expression of type '${this.ctypeOf(v)}' is not valid`, nd);
};

/* ---------- typy i konwersje ---------- */
const CTYPES = new Set(['greater', 'less', 'vector', 'map', 'set', 'multiset', 'unordered_map', 'unordered_set', 'pair', 'tuple', 'deque', 'stack', 'queue', 'array', 'ostream', 'istream', 'ostringstream', 'istringstream', 'stringstream',
  'mt19937', 'mt19937_64', 'uniform_int_distribution', 'random_device', 'numeric_limits', '__C', 'GT', 'Assert', 'Logger', 'function']);
const _knownType = P.knownType;
P.knownType = function (n) { if (this.cpp && (CTYPES.has(n) || CEXC[n])) return true; return _knownType.call(this, n); };
const _nativeClass = P.nativeClass;
P.nativeClass = function (n) { if (this.cpp && CEXC[n]) return CEXC[n]; return _nativeClass.call(this, n); };
const NUMT = CS.NUMS;
const RANK = { bool: 0, sbyte: 1, byte: 1, char: 1, short: 2, ushort: 2, int: 3, uint: 3, long: 4, ulong: 4 };
const UNS = new Set(['uint', 'ulong', 'byte', 'ushort']);
const FL = new Set(['double', 'float', 'decimal']);
const cnum = v => (typeof v === 'boolean' ? (v ? 1 : 0) : v instanceof EnumVal ? v.v : typeof v.v === 'bigint' ? v.v : v.v);
P.cconvNum = function (v, n) { // dowolna liczba / bool / enum -> typ liczbowy n (obcięcie jak w C++)
  if (v instanceof N && v.t === n) return v;
  const x = cnum(v);
  if (FL.has(n)) return mk(n, Number(x));
  if (typeof x === 'number' && !Number.isFinite(x)) return mk(n, 0);
  if (typeof x === 'number' && !Number.isInteger(x)) return mk(n, Math.trunc(x));
  return mk(n, x);
};
const _conv = P.conv;
P.conv = function (v, t, explicit, nd, test) {
  if (!this.cpp || !t) return _conv.call(this, v, t, explicit, nd, test);
  if (v instanceof Brace) return test ? v : this.cmake(t, v.items, nd, true);
  const n = t.n;
  if (n === 'var') return this.cloneV(v);
  if (n === 'bool') { if (typeof v === 'boolean') return v; if (v instanceof N || v instanceof EnumVal && !v.e.decl.scoped) return this.truthy(v); if (v instanceof CStream && explicit) return !v.fail; }
  if (NUMT.has(n)) {
    if (v instanceof N || typeof v === 'boolean') return this.cconvNum(v, n);
    if (v instanceof EnumVal && (explicit || !this.cscoped(v.e))) return this.cconvNum(v, n);
    if (test) return NOPE;
    if (v instanceof EnumVal) this.err('C2440', `'initializing': cannot convert from '${v.e.name}' to '${PRIMN[n] || n}'`, nd);
    this.err('C2440', `'initializing': cannot convert from '${this.ctypeOf(v, nd)}' to '${PRIMN[n] || n}'`, nd);
  }
  if (n === 'string') {
    if (S(v)) return v;
    if (v === null && explicit) return v;
    if (test) return NOPE;
    this.err('C2440', `'initializing': cannot convert from '${this.ctypeOf(v, nd)}' to 'std::string'`, nd);
  }
  if (this.enums.has(n)) {
    if (v instanceof EnumVal && v.e.name === n) return v;
    if (explicit && (v instanceof N || v instanceof EnumVal)) return new EnumVal(this.enums.get(n), Number(cnum(v)));
    if (test) return NOPE;
    this.err('C2440', `'initializing': cannot convert from '${this.ctypeOf(v, nd)}' to '${n}'`, nd);
  }
  const C = this.classes.get(n);
  if (C) {
    if (v instanceof Obj && this.isSub(v.cls, C)) {
      if (v.cls !== C && !explicit) return this.cslice(v, C); // przypisanie obiektu klasy pochodnej do zmiennej klasy bazowej – „slicing”
      return this.cloneV(v);
    }
    if (test) return NOPE;
    // konstruktor konwertujący: Klasa k = 5;  (jednoargumentowy konstruktor bez explicit)
    if (!(v instanceof Obj) && C.ctors.some(c => c.params.length === 1 && !(c.mods && c.mods.has('explicit')))) { try { return this.cmake(t, [v], nd, false); } catch (e) { if (!(e instanceof CsError)) throw e; } }
    this.err('C2440', `'initializing': cannot convert from '${this.ctypeOf(v, nd)}' to '${n}'`, nd);
  }
  if (CEXC[n]) { if (v instanceof Obj && this.isSub(v.cls, CEXC[n])) return v; if (test) return NOPE; this.err('C2440', `'initializing': cannot convert from '${this.ctypeOf(v, nd)}' to 'std::${n}'`, nd); }
  if (n === 'vector' || n === 'deque' || n === 'array' || n === 'stack' || n === 'queue') { if (v instanceof CVec) return this.cloneV(this.cvecTo(v, t)); if (test) return NOPE; this.err('C2440', `'initializing': cannot convert from '${this.ctypeOf(v, nd)}' to '${ctn(t)}'`, nd); }
  if (n === 'map' || n === 'unordered_map') { if (v instanceof CMap) return this.cloneV(v); if (test) return NOPE; this.err('C2440', `'initializing': cannot convert from '${this.ctypeOf(v, nd)}' to '${ctn(t)}'`, nd); }
  if (n === 'set' || n === 'unordered_set' || n === 'multiset') { if (v instanceof CSet) return this.cloneV(v); if (test) return NOPE; this.err('C2440', `'initializing': cannot convert from '${this.ctypeOf(v, nd)}' to '${ctn(t)}'`, nd); }
  if (n === 'pair') { if (v instanceof CPair) return this.cloneV(v); if (v instanceof Tup && v.items.length === 2) return new CPair(v.items[0], v.items[1]); if (test) return NOPE; this.err('C2440', `'initializing': cannot convert from '${this.ctypeOf(v, nd)}' to '${ctn(t)}'`, nd); }
  if (n === 'tuple') { if (v instanceof Tup) return new Tup(v.items.map((x, i) => (t.a && t.a[i] ? this.conv(x, t.a[i], false, nd) : x))); if (test) return NOPE; this.err('C2440', `'initializing': cannot convert from '${this.ctypeOf(v, nd)}' to 'std::tuple'`, nd); }
  if (n === 'ostream' || n === 'istream' || n === 'ostringstream' || n === 'istringstream' || n === 'stringstream') { if (v instanceof CStream) return v; if (test) return NOPE; this.err('C2440', `'initializing': cannot convert from '${this.ctypeOf(v, nd)}' to 'std::${n}'`, nd); }
  if (n === 'mt19937' || n === 'mt19937_64') { if (v instanceof CRng && !v.rd) return this.cloneV(v); if (test) return NOPE; }
  if (n === 'random_device') { if (v instanceof CRng && v.rd) return v; if (test) return NOPE; }
  if (n === 'uniform_int_distribution') { if (v instanceof CDist) return v; if (test) return NOPE; }
  if (n === 'Func' || n === 'Action') { if (v === null || v instanceof Fn || v instanceof MRef) return v; if (test) return NOPE; }
  return _conv.call(this, v, t, explicit, nd, test);
};
P.cscoped = function (E) { return !!E.cppScoped; };
P.cslice = function (v, C) { const o = new Obj(C); this.initFieldDefaults(o, C); for (const k in o.f) if (k in v.f) o.f[k] = this.cloneV(v.f[k]); return o; };
P.cvecTo = function (v, t) { if (!t.a || !t.a[0] || !v.el || tname(v.el) === tname(t.a[0])) return v; const r = new CVec(v.kind, t.a[0], v.a.map(x => this.conv(x, t.a[0], false, null))); return r; };
const _cloneV = P.cloneV;
P.cloneV = function (v) {
  if (!this.cpp) return _cloneV.call(this, v);
  if (v instanceof Obj && !v.cls.native && !isCEx(v)) { const o = new Obj(v.cls); for (const k in v.f) o.f[k] = v.refF && v.refF.has(k) ? v.f[k] : this.cloneV(v.f[k]); if (v.refF) o.refF = new Set(v.refF); return o; }
  if (v instanceof Obj && isCEx(v) && !v.cls.native) { const o = new Obj(v.cls); for (const k in v.f) o.f[k] = this.cloneV(v.f[k]); return o; }
  if (v instanceof CVec) return new CVec(v.kind, v.el, v.a.map(x => this.cloneV(x)));
  if (v instanceof CMap) { const m = new CMap(v.kind, v.kt, v.vt); for (const [k, e] of v.m) m.m.set(k, [this.cloneV(e[0]), this.cloneV(e[1])]); return m; }
  if (v instanceof CSet) { const s = new CSet(v.kind, v.el); for (const [k, e] of v.m) s.m.set(k, this.cloneV(e)); s.multi = v.multi.map(x => this.cloneV(x)); return s; }
  if (v instanceof CPair) return new CPair(this.cloneV(v.live ? v.live.get1() : v.first), this.cloneV(v.live ? v.live.get2() : v.second));
  if (v instanceof Tup) return new Tup(v.items.map(x => this.cloneV(x)));
  if (v instanceof CRng) { const r = Object.create(CRng.prototype); r.bits = v.bits; r.mt = new Uint32Array(v.mt); r.idx = v.idx; return r; }
  return v;
};
const _defaultOf = P.defaultOf;
P.defaultOf = function (t) {
  if (this.cpp && t) {
    if (t.n === 'string') return '';
    if (CTYPES.has(t.n) && t.n !== '__C') return this.cmake(t, [], null, false);
  }
  return _defaultOf.call(this, t);
};
const _typeOf = P.typeOf;
P.typeOf = function (v) { if (this.cpp && (v instanceof CVec || v instanceof CMap || v instanceof CSet || v instanceof CPair || v instanceof CStream)) return this.ctypeOf(v); return _typeOf.call(this, v); };
const _typeDesc = P.typeDesc;
P.typeDesc = function (v) {
  if (this.cpp) {
    if (v instanceof CVec) return { n: v.kind, a: [v.el] }; if (v instanceof CMap) return { n: v.kind, a: [v.kt, v.vt] }; if (v instanceof CSet) return { n: v.kind, a: [v.el] };
    if (v instanceof CPair) return { n: 'pair' }; if (v instanceof CStream) return { n: v.kind === 'cout' || v.kind === 'cerr' ? 'ostream' : v.kind === 'cin' ? 'istream' : v.kind }; if (v instanceof CIter) return { n: 'var' };
    if (v instanceof Tup) return { n: 'tuple' }; if (v instanceof CRng) return { n: v.rd ? 'random_device' : 'mt19937' }; if (v instanceof CDist) return { n: 'uniform_int_distribution' }; if (v instanceof Brace) return { n: 'vector' };
  }
  return _typeDesc.call(this, v);
};

/* ---------- tworzenie wartości: Typ x(…), Typ x{…}, Typ(…) ---------- */
P.cmake = function (t, args, nd, brace) {
  const refArgs = args; args = args.map(a => (a instanceof Ref ? a.get() : a));
  this.resolveType(t, nd);
  const n = t.n; const a0 = args[0];
  if (n === 'var') { if (args.length === 1) return this.cloneV(a0); this.err('C3535', "cannot deduce type for 'auto' from initializer list", nd); }
  if (NUMT.has(n) || n === 'bool') { if (!args.length) return n === 'bool' ? false : mk(n, 0); if (args.length > 1) this.err('C2440', `'initializing': cannot convert from 'initializer list' to '${PRIMN[n] || n}'`, nd); return this.conv(a0, t, true, nd); }
  if (n === 'string') {
    if (!args.length) return '';
    if (args.length === 1 && S(a0)) return a0;
    if (args.length === 2 && a0 instanceof N && args[1] instanceof N && !brace) return String.fromCharCode(num(args[1])).repeat(Math.max(0, num(a0)));
    if (args.length === 2 && a0 instanceof CIter) return this.itRange(a0, args[1], nd).map(x => String.fromCharCode(num(x))).join('');
    if (brace && args.every(x => x instanceof N)) return args.map(x => String.fromCharCode(num(x))).join('');
    if (args.length === 2 && S(a0) && args[1] instanceof N) return a0.slice(num(args[1]));
    if (args.length === 3 && S(a0)) return a0.substr(num(args[1]), num(args[2]));
    this.err('C2440', `'initializing': cannot convert from '${args.map(x => this.ctypeOf(x)).join(', ')}' to 'std::string'`, nd);
  }
  if (this.enums.has(n)) { if (!args.length) return new EnumVal(this.enums.get(n), 0); return this.conv(a0, t, true, nd); }
  const T0 = t.a && t.a[0], T1 = t.a && t.a[1];
  switch (n) {
    case 'vector': case 'deque': case 'array': case 'stack': case 'queue': {
      const v = new CVec(n, T0 || { n: 'int' });
      if (!args.length) { if (n === 'array') { const k = t.a && t.a[1] ? Number(t.a[1].n) : 0; for (let i = 0; i < k; i++) v.a.push(this.defaultOf(T0)); } return v; }
      if (brace) { v.a = args.map(x => this.cloneV(this.conv(x, v.el, false, nd))); if (n === 'array' && t.a[1]) while (v.a.length < Number(t.a[1].n)) v.a.push(this.defaultOf(T0)); return v; }
      if (args.length === 1 && a0 instanceof CVec) return this.cloneV(this.cvecTo(a0, t));
      if (args.length === 2 && a0 instanceof CIter) { v.a = this.itRange(a0, args[1], nd).map(x => this.cloneV(this.conv(x, v.el, false, nd))); return v; }
      if (a0 instanceof N && args.length <= 2) { const k = Number(cnum(a0)); if (k < 0 || k > 1e7) this.cthrow('length_error', 'vector too long', nd); const fill = args.length === 2 ? this.conv(args[1], v.el, false, nd) : this.defaultOf(v.el); for (let i = 0; i < k; i++) v.a.push(this.cloneV(fill)); return v; }
      this.err('C2664', `'${ctn(t)}::vector': cannot convert argument 1 from '${this.ctypeOf(a0)}'`, nd);
    }
    case 'map': case 'unordered_map': {
      const m = new CMap(n, T0, T1);
      if (args.length === 1 && a0 instanceof CMap) return this.cloneV(a0);
      for (const x of args) { const p = x instanceof Brace ? x.items : x instanceof CPair ? [x.first, x.second] : null; if (!p || p.length !== 2) this.err('C2440', `'initializing': cannot convert from 'initializer list' to '${ctn(t)}'`, nd); const k = this.conv(p[0], T0, false, nd); const kk = this.ckey(k); if (!m.m.has(kk)) m.m.set(kk, [k, this.cloneV(this.conv(p[1], T1, false, nd))]); }
      return m;
    }
    case 'set': case 'unordered_set': case 'multiset': {
      const s = new CSet(n, T0);
      if (args.length === 1 && a0 instanceof CSet) return this.cloneV(a0);
      const items = args.length === 2 && a0 instanceof CIter ? this.itRange(a0, args[1], nd) : args.length === 1 && a0 instanceof CVec && !brace ? a0.a : args;
      for (const x of items) this.setInsert(s, this.conv(x, T0, false, nd));
      return s;
    }
    case 'pair': { if (!args.length) return new CPair(this.defaultOf(T0), this.defaultOf(T1)); if (args.length === 1 && a0 instanceof CPair) return this.cloneV(a0); return new CPair(T0 ? this.conv(a0, T0, false, nd) : a0, T1 ? this.conv(args[1], T1, false, nd) : args[1]); }
    case 'tuple': return new Tup(args.map((x, i) => (t.a && t.a[i] ? this.conv(x, t.a[i], false, nd) : x)));
    case 'ostringstream': case 'stringstream': case 'istringstream': { const s = new CStream(n === 'ostringstream' ? 'oss' : n === 'istringstream' ? 'iss' : 'ss', args.length ? this.cstr(a0) : ''); if (n === 'stringstream' && !args.length) s.buf = ''; return s; }
    case 'ostream': case 'istream': if (a0 instanceof CStream) return a0; this.err('C2512', `'std::${n}': no appropriate default constructor available`, nd);
    case 'random_device': { this.rdN = (this.rdN || 0) + 1; const r = new CRng(CS.cppDet ? (Math.imul(this.rdN, 2654435761) >>> 0) : Math.floor(Math.random() * 4294967296)); r.rd = true; return r; }
    case 'mt19937': case 'mt19937_64': if (a0 instanceof CRng) { if (a0.rd) this.err('C2664', `'std::mersenne_twister_engine': cannot convert argument 1 from 'std::random_device' to 'unsigned int'`, nd); return this.cloneV(a0); } return new CRng(args.length ? Number(BigInt.asUintN(32, BigInt(Math.trunc(Number(cnum(a0)))))) : 5489);
    case 'uniform_int_distribution': return new CDist('int', args.length ? Number(cnum(a0)) : 0, args.length > 1 ? Number(cnum(args[1])) : 2147483647);
    case 'Func': case 'Action': return args.length ? a0 : null;
    case 'greater': return new CS.CCmp('>'); case 'less': return new CS.CCmp('<');
  }
  if (CEXC[n]) { const o = new Obj(CEXC[n]); CEXC[n].nctor.call(this, o, args); return o; }
  const Cl = this.classes.get(n);
  if (Cl) {
    if (Cl.isAbstract) this.err('C2259', `'${n}': cannot instantiate abstract class`, nd);
    this.ensureStatic(Cl);
    const o = new Obj(Cl); this.initFieldDefaults(o, Cl);
    if (nd) nd._fromCls = this._curCls || null;
    this.construct(Cl, o, refArgs.map(a => (a instanceof Ref && !a.auto ? a.get() : a)), nd || {}, brace);
    return o;
  }
  if (n === 'function') return a0 || null;
  this.err('C2065', `'${n}': undeclared identifier`, nd);
};
// konstruktor: agregat (struktura bez konstruktorów) – pola po kolei z listy {…}
const _construct = P.construct;
P.construct = function (C, o, args, nd, brace) {
  if (!this.cpp || C.native) return _construct.call(this, C, o, args, nd);
  const userCtors = C.ctors.filter(c => !(c.attrs || []).some(a => a.name === 'CppImplicit'));
  if (!userCtors.length && args.length) {
    const fields = C.decl.members.filter(m => m.k === 'Field' && !m.isStatic);
    if (args.length > fields.length) this.err('C2078', 'too many initializers', nd);
    _construct.call(this, C, o, [], nd);
    args.forEach((a, k) => { const f = fields[k]; o.f[f.name] = this.cloneV(this.conv(a instanceof Ref ? a.get() : a, f.type, false, nd)); });
    return;
  }
  if (!args.length && userCtors.length && !C.ctors.some(c => c.params.every(p => p.def))) this.err('C2512', `'${C.name}': no appropriate default constructor available`, nd);
  return _construct.call(this, C, o, args, nd);
};

/* ---------- referencje i wywołania ---------- */
// argumenty: l-wartości są przekazywane jako referencje (do parametrów T&), reszta przez wartość
const lvalKinds = new Set(['Name', 'Member', 'Index', 'Paren']);
const _evArgs = P.evArgs;
P.evArgs = function (args, fr) {
  if (!this.cpp) return _evArgs.call(this, args, fr);
  return args.map(a => {
    if (a.decl || a.mod) return _evArgs.call(this, [a], fr)[0];
    const e = a.e;
    if (lvalKinds.has(e.k)) {
      let x = e; while (x.k === 'Paren') x = x.e;
      if (x.k === 'Name') {
        const en = fr.sc.find(x.n);
        if (en) { const r = en.ref ? en.ref : new Ref(() => { if (en.un) this.err('C4700', `uninitialized local variable '${x.n}' used`, x); return en.v; }, v => { en.v = this.cloneV(this.conv(v, en.t, false, x)); en.un = false; }, en.t); const w = new Ref(r.get, r.set, r.type); w.auto = true; return w; }
        if (fr.cls && (this.findField(fr.cls, x.n) || (this.classes.get('__G') && this.findField(this.classes.get('__G'), x.n)))) { try { const r = this.lval(x, fr); const w = new Ref(r.get, r.set, r.type); w.auto = true; return w; } catch (er) { if (!(er instanceof CsError)) throw er; } }
        return this.ev(e, fr);
      }
      if (x.k === 'Member' || x.k === 'Index') {
        const o = x.k === 'Member' ? this.ev(x.obj, fr) : null;
        if (x.k === 'Member' && !(o instanceof Obj && !o.cls.native && this.findField(o.cls, x.n)) && !(o instanceof CPair)) return this.getMember(o, x.n, x, fr, { v: o });
        try { const r = x.k === 'Member' ? this.memberRef(o, x.n, x, fr, null) : this.lval(x, fr); const w = new Ref(r.get, r.set, r.type); w.auto = true; return w; } catch (er) { if (!(er instanceof CsError)) throw er; return this.ev(e, fr); }
      }
    }
    return this.ev(e, fr);
  });
};
const unref = a => (a instanceof Ref && a.auto ? a.get() : a);
// wybór przeciążenia jak w C++ (parametr T& wymaga l-wartości, const T& przyjmuje wszystko)
const _pick = P.pick;
P.pick = function (ms, args, nd, name, Cl) {
  if (!this.cpp) return _pick.call(this, ms, args, nd, name, Cl);
  const n = args.length;
  const fits = ms.filter(m => { const ps = m.params; const req = ps.filter(p => !p.def).length; return n >= req && n <= ps.length; });
  const who = m => (m.cls && m.cls.name !== '__G' ? m.cls.name + '::' : '') + (m.isCtor ? m.cls.name : m.name);
  if (!fits.length) {
    const m = ms[0];
    this.err('C2660', `'${who(m)}': function does not take ${n} arguments`, nd);
  }
  let best = null, bestScore = -1, firstBad = null;
  for (const m of fits) {
    let score = 0, ok = true;
    for (let k = 0; k < n; k++) {
      const p = m.params[k]; const a = args[k];
      if (p.mod === 'ref' && !(a instanceof Ref)) { ok = false; if (!firstBad) firstBad = { m, k, a, p, ref: true }; break; }
      if (p.mod === 'ref' && a.type && a.type.n !== 'var') { this.resolveType(p.type, nd); const same = tname(a.type) === tname(p.type) || (this.classes.get(a.type.n) && this.classes.get(p.type.n) && this.isSub(this.classes.get(a.type.n), this.classes.get(p.type.n))) || (a.type.n === p.type.n && ['vector', 'map', 'set', 'pair'].includes(a.type.n)); if (!same) { ok = false; if (!firstBad) firstBad = { m, k, a: a.get(), p }; break; } score += 10; continue; }
      const v = a instanceof Ref ? a.get() : a;
      if (v === undefined) { score += 5; continue; }
      this.resolveType(p.type, nd);
      if (p.mod === 'ref' && !this.crefOk(v, p.type)) { ok = false; if (!firstBad) firstBad = { m, k, a: v, p }; break; }
      const s = v instanceof Brace ? 4 : this.convScore(v, p.type);
      if (!s) { ok = false; if (!firstBad) firstBad = { m, k, a: v, p }; break; }
      score += s;
    }
    if (ok && score > bestScore) { best = m; bestScore = score; }
  }
  if (!best) {
    const b = firstBad; const m = b.m;
    const sig = `${tname(m.ret || { n: 'void' }) === 'void' && m.isCtor ? '' : (PRIMN[(m.ret || {}).n] || tname(m.ret || { n: 'void' })) + ' '}${who(m)}(${m.params.map(p => (PRIMN[p.type.n] || ctn(p.type)) + (p.mod === 'ref' ? ' &' : '')).join(',')})`;
    this.err('C2664', `'${sig}': cannot convert argument ${b.k + 1} from '${this.ctypeOf(b.a, nd && nd.args && nd.args[b.k] && nd.args[b.k].e)}' to '${PRIMN[b.p.type.n] || ctn(b.p.type)}${b.p.mod === 'ref' ? ' &' : ''}'`, nd);
  }
  for (let k = 0; k < n; k++) {
    const p = best.params[k];
    if (p.mod === 'ref') { const r = args[k]; args[k] = new Ref(r.get, r.set, r.type); continue; }
    if (p.mod === 'in') { // const T& – bez kopii i bez „slicingu”; konwersja tylko gdy typ jest inny
      let v = args[k] instanceof Ref ? args[k].get() : args[k];
      const Cp = this.classes.get(p.type.n);
      if (!(v instanceof Obj && Cp && this.isSub(v.cls, Cp)) && !(v instanceof CVec || v instanceof CMap || v instanceof CSet || v instanceof CStream)) v = this.conv(v, p.type, false, nd);
      const val = v; args[k] = new Ref(() => val, () => this.err('C3892', `'${p.name}': you cannot assign to a variable that is const`, nd), p.type); continue;
    }
    args[k] = unref(args[k]);
  }
  return best;
};
P.crefOk = function (v, t) { // T& wiąże się tylko z obiektem tego samego typu (albo klasy pochodnej)
  if (NUMT.has(t.n)) return v instanceof N && v.t === t.n;
  if (t.n === 'bool') return typeof v === 'boolean';
  if (t.n === 'string') return S(v);
  return this.convScore(v, t) > 0;
};
const _callDelegate = P.callDelegate;
P.callDelegate = function (f, args, nd, name) {
  if (this.cpp) { if (f instanceof Fn) args = args.map((a, k) => (f.params[k] && f.params[k].mod === 'ref' ? a : unref(a))); else args = args.map(unref); }
  return _callDelegate.call(this, f, args, nd, name);
};
const _callBuiltinInst = P.callBuiltinInst;
const _getBuiltinMember = P.getBuiltinMember;
const _invoke = P.invoke;
P.invoke = function (m, self, args, nd, closure, defFr) {
  if (!this.cpp) return _invoke.call(this, m, self, args, nd, closure, defFr);
  if (m.native) args = args.map(unref);
  const prev = this._curCls; this._curCls = m.cls;
  try { return _invoke.call(this, m, self, args, nd, closure, defFr); }
  catch (e) { if (e instanceof CsError && e.code === 'CS0161') { e.code = 'C4716'; e.message = `'${m.cls && m.cls.name !== '__G' ? m.cls.name + '::' : ''}${m.name}': must return a value`; } throw e; }
  finally { this._curCls = prev; }
};

/* ---------- wyrażenia ---------- */
const isC = (e, n) => e && e.k === 'Call' && e.fn.k === 'Member' && e.fn.obj.k === 'Name' && e.fn.obj.n === '__C' && (n === undefined || e.fn.n === n);
const _ev = P.ev;
P.ev = function (e, fr, expect) {
  if (!this.cpp) return _ev.call(this, e, fr, expect);
  switch (e.k) {
    case 'Call': if (isC(e)) return this.cspecial(e, fr, expect); return this.cevCall(e, fr);
    case 'Bin': {
      if (e.op === '&&') { if (!this.truthy(this.ev(e.l, fr), e.l)) return false; return this.truthy(this.ev(e.r, fr), e.r); }
      if (e.op === '||') { if (this.truthy(this.ev(e.l, fr), e.l)) return true; return this.truthy(this.ev(e.r, fr), e.r); }
      if (e.op === '>>') { const a = this.ev(e.l, fr); if (a instanceof CStream && e.r && e.r.n === 'ws' && !fr.sc.find('ws')) { this.cskipws(a); return a; } if (a instanceof CStream) { this.cread(a, e.r, fr); return a; } return this.cbinop('>>', a, this.ev(e.r, fr), e); }
      const a = this.ev(e.l, fr), b = this.ev(e.r, fr);
      if (e.op === '+' && S(a) && e.l.k === 'Lit' && b instanceof N && b.t !== 'char') { const k = Number(cnum(b)); return k <= a.length ? a.slice(k) : ''; }
      if (e.op === '+' && S(a) && S(b) && e.l.k === 'Lit' && e.r.k === 'Lit') this.err('C2110', "'+': cannot add two pointers", e);
      return this.cbinop(e.op, a, b, e);
    }
    case 'Un': {
      if (e.op === '!') return !this.truthy(this.ev(e.e, fr), e);
      const v = this.ev(e.e, fr);
      if (v instanceof Obj) { const r = this.cuserOp(e.op, v, undefined, e); if (r !== NOPE) return r; }
      if (v instanceof CIter) return v;
      if (v instanceof N || typeof v === 'boolean' || v instanceof EnumVal) { let x = this.cpromote(v); if (e.op === '-') return mk(x.t, typeof x.v === 'bigint' ? -x.v : -x.v); if (e.op === '+') return x; if (e.op === '~') return mk(x.t, typeof x.v === 'bigint' ? ~x.v : ~x.v); }
      return _ev.call(this, e, fr, expect);
    }
    case 'Cond': { const c = this.truthy(this.ev(e.c, fr), e.c); return c ? this.ev(e.a, fr, expect) : this.ev(e.b, fr, expect); }
    case 'PreInc': case 'PostInc': {
      const r = this.lval(e.e, fr); const old = r.get();
      if (old instanceof CIter) { const nv = new CIter(old.c, old.i + (e.op === '++' ? 1 : -1), old.ref); r.set(nv); return e.k === 'PreInc' ? nv : old; }
      if (old instanceof Obj) { const u = this.cuserOp(e.op, old, undefined, e); if (u !== NOPE) return e.k === 'PreInc' ? old : u; }
      if (typeof old === 'boolean' && e.op === '++') { r.set(true); return e.k === 'PreInc' ? true : old; }
      if (old instanceof N) { const nv = old.t === 'double' || old.t === 'float' ? mk(old.t, old.v + (e.op === '++' ? 1 : -1)) : mk(old.t, typeof old.v === 'bigint' ? old.v + (e.op === '++' ? 1n : -1n) : old.v + (e.op === '++' ? 1 : -1)); r.set(nv); return e.k === 'PreInc' ? nv : old; }
      return _ev.call(this, e, fr, expect);
    }
    case 'Assign': return this.cevAssign(e, fr);
    case 'Cast': { this.resolveType(e.type, e); const v = this.ev(e.e, fr, e.type); return this.conv(v, e.type, true, e); }
    case 'Index': { const o = this.ev(e.obj, fr); const ix = e.ix.map(x => this.ev(x, fr)); return this.indexRef(o, ix, e, fr).get(); }
    case 'Lambda': return new Fn(e.params, e.body, fr.sc, fr, null);
  }
  return _ev.call(this, e, fr, expect);
};
P.cspecial = function (e, fr, expect) {
  const n = e.fn.n; const nd = e;
  const raw = () => this.evArgs(e.args, fr).map(a => (a instanceof Ref ? a.get() : a));
  switch (n) {
    case 'ctor': if (!expect) this.err('C3535', 'cannot deduce type', nd); return this.cmake(expect, this.evArgs(e.args, fr), nd, false);
    case 'brace': { if (!expect || expect.n === 'var') return new Brace(raw()); return this.cmake(expect, this.evArgs(e.args, fr), nd, true); }
    case 'make': case 'makeb': return this.cmake(e.fn.targs[0], this.evArgs(e.args, fr), nd, n === 'makeb');
    case 'ref': return this.ev(e.args[0].e, fr);
    case 'cst': return this.ev(e.args[0].e, fr, expect);
    case 'sloc': return e.args.length ? this.ev(e.args[0].e, fr, expect) : this.defaultOf(expect);
    case 'deref': { const v = this.ev(e.args[0].e, fr); if (v instanceof CIter) return this.itGet(v, nd); if (v instanceof Obj) return v; this.err('C2100', 'illegal indirection', nd); }
    case 'refs': return this.ev(e.args[0].e, fr);
    case 'arr': { const el = e.fn.targs[0]; this.resolveType(el, nd); const a = raw(); const size = Number(cnum(a[0])); const items = a.slice(1).map(x => this.conv(x, el, false, nd)); if (size >= 0 && items.length > size) this.err('C2078', 'too many initializers', nd); const len = size < 0 ? items.length : size; const out = []; for (let i = 0; i < len; i++) out.push(i < items.length ? items[i] : this.defaultOf(el)); return new Arr(el, out); }
    case 'get': { const a = raw(); const i = Number(cnum(a[0])); const t = a[1]; if (t instanceof Tup) { if (i >= t.items.length) this.err('C2338', 'tuple index out of bounds', nd); return t.items[i]; } if (t instanceof CPair) return i === 0 ? this.pfirst(t) : this.psecond(t); this.err('C2672', "'std::get': no matching overloaded function found", nd); }
    case 'lnk': throw new CsError('LNK2019', `unresolved external symbol "${raw()[0]}" referenced in function`, nd.line, nd.col, nd.file);
  }
  this.err('C2039', `'${n}': is not a member of '__C'`, nd);
};
P.pfirst = p => (p.live ? p.live.get1() : p.first);
P.psecond = p => (p.live ? p.live.get2() : p.second);
// promocja całkowita: bool/char/short -> int, enum bez zakresu -> int
P.cpromote = function (v) {
  if (typeof v === 'boolean') return mk('int', v ? 1 : 0);
  if (v instanceof EnumVal) return mk('int', v.v);
  if (v instanceof N && RANK[v.t] !== undefined && RANK[v.t] < 3) return mk('int', v.t === 'sbyte' ? v.v : v.v);
  return v;
};
// typ wyniku jak „usual arithmetic conversions” w C++
function arith(x, y) {
  if (x === 'double' || y === 'double') return 'double';
  if (x === 'float' || y === 'float') return 'float';
  if (x === y) return x;
  const rx = RANK[x], ry = RANK[y], ux = UNS.has(x), uy = UNS.has(y);
  if (ux === uy) return rx >= ry ? x : y;
  const [u, s] = ux ? [x, y] : [y, x];
  if (RANK[u] >= RANK[s]) return u;
  if (RANK[s] > RANK[u]) return s; // long vs uint -> long
  return s === 'int' ? 'uint' : 'ulong';
}
P.cbinop = function (op, a, b, nd) {
  if (a instanceof Ref) a = a.get(); if (b instanceof Ref) b = b.get();
  // strumienie
  if (op === '<<' && a instanceof CStream) { this.cwrite(a, b, nd); return a; }
  if (op === '<<' && a && a.__gtsink) { a.msg += b instanceof Manip ? (b.k === 'endl' ? '\n' : '') : this.cstr(b, { prec: 6 }, nd); return a; }
  if (a instanceof Obj || b instanceof Obj) {
    if (op === '<<' && b instanceof Obj && a instanceof CStream) { this.cwrite(a, b, nd); return a; }
    const r = this.cuserOp(op, a, b, nd); if (r !== NOPE) return r;
    if (op === '!=') { const q = this.cuserOp('==', a, b, nd); if (q !== NOPE && false) return !this.truthy(q); }
    this.err(a instanceof Obj ? 'C2676' : 'C2677', `binary '${op}': '${this.ctypeOf(a instanceof Obj ? a : b)}' does not define this operator or a conversion to a type acceptable to the predefined operator`, nd);
  }
  if (op === '==' || op === '!=') {
    if ((S(a) || S(b)) && !(S(a) && S(b))) { if (a === null || b === null) return op === '!='; this.err('C2678', `binary '${op}': no operator found which takes a left-hand operand of type '${this.ctypeOf(a, nd && nd.l)}' (or there is no acceptable conversion)`, nd); }
    if (a instanceof CVec || a instanceof CMap || a instanceof CSet || a instanceof CPair || a instanceof Tup || a instanceof CIter || S(a)) { const r = this.ceq(a, b, nd); return op === '==' ? r : !r; }
  }
  if (['<', '>', '<=', '>='].includes(op) && (S(a) || a instanceof CVec || a instanceof CPair || a instanceof Tup)) {
    if (S(a) !== S(b)) this.err('C2678', `binary '${op}': no operator found which takes a left-hand operand of type '${this.ctypeOf(a, nd && nd.l)}' (or there is no acceptable conversion)`, nd);
    const l = this.cless(a, b, nd), g = this.cless(b, a, nd);
    return op === '<' ? l : op === '>' ? g : op === '<=' ? !g : !l;
  }
  if (op === '+' && (S(a) || S(b))) {
    if (S(a) && S(b)) return a + b;
    const s = S(a) ? a : b, o = S(a) ? b : a;
    if (o instanceof N && o.t === 'char') return S(a) ? a + String.fromCharCode(o.v) : String.fromCharCode(o.v) + b;
    this.err('C2676', `binary '+': 'std::string' does not define this operator or a conversion to a type acceptable to the predefined operator`, nd);
  }
  if (a instanceof Arr && (op === '+' || op === '-') && b instanceof N) return new CIter(a, (op === '+' ? 1 : -1) * Number(cnum(b)));
  if (a instanceof CIter && (op === '+' || op === '-') && b instanceof N) return new CIter(a.c, a.i + (op === '+' ? 1 : -1) * Number(cnum(b)), a.ref);
  if (b instanceof CIter && op === '+' && a instanceof N) return new CIter(b.c, b.i + Number(cnum(a)), b.ref);
  if (a instanceof CIter && b instanceof CIter) { if (op === '-') return mk('long', a.i - b.i); if (op === '<') return a.i < b.i; if (op === '>') return a.i > b.i; if (op === '<=') return a.i <= b.i; if (op === '>=') return a.i >= b.i; }
  // liczby (bool, char i enum promowane do int)
  if ((a instanceof N || typeof a === 'boolean' || a instanceof EnumVal) && (b instanceof N || typeof b === 'boolean' || b instanceof EnumVal)) {
    if (a instanceof EnumVal && b instanceof EnumVal && a.e === b.e && this.cscoped(a.e)) { if (['==', '!=', '<', '>', '<=', '>='].includes(op)) return this.binop(op, mk('int', a.v), mk('int', b.v), nd); }
    else if ((a instanceof EnumVal && this.cscoped(a.e)) || (b instanceof EnumVal && this.cscoped(b.e))) this.err('C2676', `binary '${op}': '${this.ctypeOf(a instanceof EnumVal ? a : b)}' does not define this operator or a conversion to a type acceptable to the predefined operator`, nd);
    const x = this.cpromote(a), y = this.cpromote(b);
    if (op === '%' && (FL.has(x.t) || FL.has(y.t))) this.err('C2296', `'%': not valid as left operand has type '${PRIMN[x.t]}'`, nd);
    if ((op === '<<' || op === '>>' || op === '&' || op === '|' || op === '^') && (FL.has(x.t) || FL.has(y.t))) this.err('C2296', `'${op}': not valid as left operand has type '${PRIMN[FL.has(x.t) ? x.t : y.t]}'`, nd);
    if (op === '<<' || op === '>>') { const r = this.binop(op, mk(x.t, x.v), mk('int', Number(cnum(y)) & 63), nd); return r; }
    const t = arith(x.t, y.t);
    const xv = new N(t, this.cconvNum(x, t).v), yv = new N(t, this.cconvNum(y, t).v); // bez znacznika stałej – w C++ nie ma trybu checked
    if ((op === '/' || op === '%') && !FL.has(t) && (typeof yv.v === 'bigint' ? yv.v === 0n : yv.v === 0)) this.crash('divzero', 'Integer division by zero.', nd);
    const r = this.binop(op, xv, yv, nd);
    if (r instanceof N && r.t !== t) return mk(t, r.v);
    return r;
  }
  if (op === '==' || op === '!=') { if (a === null || b === null) return (a === b) === (op === '=='); }
  if (op === '+' && a instanceof CVec) this.err('C2676', `binary '+': '${this.ctypeOf(a)}' does not define this operator or a conversion to a type acceptable to the predefined operator`, nd);
  return this.binop(op, a, b, nd);
};
// operator zdefiniowany przez użytkownika: metoda operator_X w klasie albo funkcja operator_X(a, b) w __G
P.cuserOp = function (op, a, b, nd) {
  const name = 'operator_' + (OPN[op] || 'x');
  const two = b !== undefined;
  if (a instanceof Obj && !a.cls.native) { const ms = this.methodsByName(a.cls, name).filter(m => !m.isStatic && m.params.length === (two ? 1 : (op === '++' || op === '--' ? m.params.length : 0))); if (ms.length) { const args = two ? [b] : []; const m = this.pick(ms, args, nd, name, a.cls); return this.invokeVirtual(m, a, args, nd, false); } }
  const Gc = this.classes.get('__G');
  if (Gc) { const ms = (Gc.methods.get(name) || []).filter(m => m.params.length === (two ? 2 : 1)); if (ms.length) { const args = two ? [a, b] : [a]; const sv = args.slice(); try { const m = this.pick(ms, args, nd, name, Gc); return this.invoke(m, null, args, nd); } catch (e) { if (!(e instanceof CsError) || e.code !== 'C2664') throw e; } } }
  return NOPE;
};
P.cevAssign = function (e, fr) {
  // pole-referencja (T& pole) wiązane w liście inicjalizacyjnej: ten sam obiekt, bez kopii
  if (e.op === '=' && isC(e.r, 'ref') && e.l.k === 'Member' && e.l.obj && e.l.obj.k === 'This') { const o = fr.self; const v = this.ev(e.r.args[0].e, fr); if (o && o.f) { o.f[e.l.n] = v; (o.refF || (o.refF = new Set())).add(e.l.n); return v; } }
  const r = this.lval(e.l, fr, e.op === '=');
  if (e.op === '=') {
    const v = this.ev(e.r, fr, r.type);
    const cur = e.l.k === 'Name' || e.l.k === 'Member' ? null : null;
    r.set(v); return r.get();
  }
  const cur = r.get(); const rv = this.ev(e.r, fr);
  const op = e.op.slice(0, -1);
  if (cur instanceof Obj) { const u = this.cuserOp(e.op, cur, rv, e); if (u !== NOPE) return cur; const b = this.cbinop(op, cur, rv, e); r.set(b); return r.get(); }
  if (S(cur) && op === '+') { const add = S(rv) ? rv : rv instanceof N ? String.fromCharCode(Number(cnum(rv)) & 0xffff) : this.err('C2679', `binary '+=': no operator found which takes a right-hand operand of type '${this.ctypeOf(rv)}'`, e); r.set(cur + add); return r.get(); }
  if (cur instanceof CIter) { r.set(this.cbinop(op, cur, rv, e)); return r.get(); }
  const res = this.cbinop(op, cur, rv, e);
  r.set(r.type && !['var'].includes(r.type.n) ? this.conv(res, r.type, true, e) : res); return r.get();
};
const _lval = P.lval;
P.lval = function (e, fr, isOut) {
  if (!this.cpp) return _lval.call(this, e, fr, isOut);
  if (e.k === 'Index') {
    const base = e.obj;
    let br = null; try { if (lvalKinds.has(base.k)) br = this.lval(base, fr); } catch (er) { if (!(er instanceof CsError)) throw er; }
    const o = br ? br.get() : this.ev(base, fr);
    const ix = e.ix.map(x => this.ev(x, fr));
    if (S(o) && br) return this.strIndexRef(br, o, ix[0], e);
    return this.indexRef(o, ix, e, fr);
  }
  if (e.k === 'Call' && e.fn.k === 'Member' && ['at', 'front', 'back', 'operator_idx'].includes(e.fn.n)) {
    const tr = this.lval(e.fn.obj, fr); const o = tr.get(); const a = this.evArgs(e.args, fr).map(unref);
    if (o instanceof CVec) { const i = e.fn.n === 'front' ? 0 : e.fn.n === 'back' ? o.a.length - 1 : Number(cnum(a[0])); if (i < 0 || i >= o.a.length) { if (e.fn.n === 'at') this.cthrow('out_of_range', 'invalid vector subscript', e); this.crash('assert', `Expression: ${e.fn.n}() called on empty vector`, e); } return new Ref(() => o.a[i], v => { o.a[i] = this.cloneV(this.conv(v, o.el, false, e)); }, o.el); }
    if (o instanceof CMap && e.fn.n === 'at') { const k = this.ckey(this.conv(a[0], o.kt, false, e)); if (!o.m.has(k)) this.cthrow('out_of_range', 'invalid map<K, T> key', e); return new Ref(() => o.m.get(k)[1], v => { o.m.get(k)[1] = this.cloneV(this.conv(v, o.vt, false, e)); }, o.vt); }
    if (S(o)) return this.strIndexRef(tr, o, e.fn.n === 'front' ? mk('int', 0) : e.fn.n === 'back' ? mk('int', o.length - 1) : a[0], e, e.fn.n === 'at');
  }
  if (isC(e, 'deref')) { const v = this.ev(e.args[0].e, fr); if (v instanceof CIter) return new Ref(() => this.itGet(v, e), x => this.itSet(v, x, e)); if (v instanceof Obj) return new Ref(() => v, x => { Object.assign(v.f, this.cloneV(x).f); }); this.err('C2100', 'illegal indirection', e); }
  if (e.k === 'Call' && e.fn.k === 'Name') { const v = this.ev(e, fr); return new Ref(() => v, () => this.err('C2106', "'=': left operand must be l-value", e)); }
  const constM = fr.m && (fr.m.attrs || []).some(a => a.name === 'CppConst');
  const c3490 = (n) => this.err('C3490', `'${n}' cannot be modified because it is being accessed through a const object`, e);
  if (constM && ((e.k === 'Name' && !fr.sc.find(e.n) && fr.cls && this.findField(fr.cls, e.n) && !this.findField(fr.cls, e.n).isStatic) || (e.k === 'Member' && e.obj.k === 'This'))) { const r0 = _lval.call(this, e, fr, isOut); return new Ref(r0.get, () => c3490(e.n), r0.type); }
  if (e.k === 'Name') {
    const en = fr.sc.find(e.n);
    if (en && en.ro === 'cconst') return new Ref(() => en.v, () => this.err('C3892', `'${e.n}': you cannot assign to a variable that is const`, e), en.t);
    if (!en && fr.cls && !this.findField(fr.cls, e.n)) { const Gc = this.classes.get('__G'); const f = Gc && this.findField(Gc, e.n); if (f) return this.fieldRef(null, f, e, fr, true); }
  }
  if (e.k === 'Member') { const T0 = this.evTarget(e.obj, fr); let o = T0.v; if (o instanceof CIter) { o = this.itGet(o, e); T0.v = o; T0.sc = o instanceof Obj ? o.cls : null; } if (o instanceof CPair) return this.pairRef(o, e.n, e); if (o instanceof Tup) { const m = /^Item(\d+)$/.exec(e.n); if (m) return new Ref(() => o.items[m[1] - 1], v => { o.items[m[1] - 1] = v; }); } return this.memberRef(o, e.n, e, fr, T0); }
  return _lval.call(this, e, fr, isOut);
};
P.pairRef = function (p, n, nd) {
  if (n !== 'first' && n !== 'second') this.err('C2039', `'${n}': is not a member of 'std::pair'`, nd);
  if (p.live) return n === 'first' ? new Ref(() => p.live.get1(), () => this.err('C3892', "'first': you cannot assign to a variable that is const", nd)) : new Ref(() => p.live.get2(), v => p.live.set2(v));
  return new Ref(() => p[n], v => { p[n] = this.cloneV(v); });
};
P.strIndexRef = function (sr, s, ix, nd, at) {
  const i = Number(cnum(ix));
  const chk = () => { const cur = sr.get(); if (i < 0 || i >= cur.length + (at ? 0 : 1)) { if (at) this.cthrow('out_of_range', 'invalid string position', nd); this.crash('assert', 'Expression: string subscript out of range', nd); } return cur; };
  return new Ref(() => { const cur = chk(); return mk('char', i < cur.length ? cur.charCodeAt(i) : 0); }, v => { const cur = chk(); const c = String.fromCharCode(Number(cnum(this.conv(v, { n: 'char' }, true, nd))) & 0xffff); sr.set(cur.slice(0, i) + c + cur.slice(i + 1)); }, { n: 'char' });
};
const _indexRef = P.indexRef;
P.indexRef = function (o, ix, nd, fr) {
  if (!this.cpp) return _indexRef.call(this, o, ix, nd, fr);
  if (o instanceof Ref) o = o.get();
  const k0 = ix[0] instanceof Ref ? ix[0].get() : ix[0];
  if (o instanceof CVec) {
    const i = Number(cnum(k0));
    return new Ref(() => { if (i < 0 || i >= o.a.length) this.crash('assert', 'Expression: vector subscript out of range', nd); return o.a[i]; }, v => { if (i < 0 || i >= o.a.length) this.crash('assert', 'Expression: vector subscript out of range', nd); o.a[i] = this.cloneV(this.conv(v, o.el, false, nd)); }, o.el);
  }
  if (o instanceof CMap) {
    const key = this.conv(k0, o.kt, false, nd); const k = this.ckey(key);
    const ensure = () => { if (!o.m.has(k)) o.m.set(k, [this.cloneV(key), this.defaultOf(o.vt)]); return o.m.get(k); };
    return new Ref(() => ensure()[1], v => { ensure()[1] = this.cloneV(this.conv(v, o.vt, false, nd)); }, o.vt);
  }
  if (S(o)) { const i = Number(cnum(k0)); return new Ref(() => { if (i < 0 || i > o.length) this.crash('assert', 'Expression: string subscript out of range', nd); return mk('char', i < o.length ? o.charCodeAt(i) : 0); }, () => this.err('C3892', 'you cannot assign to a variable that is const', nd), { n: 'char' }); }
  if (o instanceof Arr) { const i = Number(cnum(k0)); return new Ref(() => { if (i < 0 || i >= o.a.length) this.crash('overrun', `Run-Time Check Failure #2 - Stack around the variable was corrupted (index ${i} outside array of ${o.a.length})`, nd); return o.a[i]; }, v => { if (i < 0 || i >= o.a.length) this.crash('overrun', `Run-Time Check Failure #2 - Stack around the variable was corrupted (index ${i} outside array of ${o.a.length})`, nd); o.a[i] = this.cloneV(this.conv(v, o.el, false, nd)); }, o.el); }
  if (o instanceof Obj) { const r = this.cuserOp('[]', o, k0, nd); if (r !== NOPE) return new Ref(() => r, () => {}); }
  this.err('C2676', `binary '[': '${this.ctypeOf(o)}' does not define this operator or a conversion to a type acceptable to the predefined operator`, nd);
};
const _iter = P.iter;
P.iter = function* (v, nd) {
  if (!this.cpp) { yield* _iter.call(this, v, nd); return; }
  if (v instanceof Ref) v = v.get();
  if (v instanceof CVec) { const a = v.a; for (let i = 0; i < a.length; i++) yield a[i]; return; }
  if (v instanceof CMap) { for (const e of this.mapEntries(v)) yield this.livePair(v, e); return; }
  if (v instanceof CSet) { yield* this.setItems(v); return; }
  if (S(v)) { for (let i = 0; i < v.length; i++) yield mk('char', v.charCodeAt(i)); return; }
  if (v instanceof Brace) { yield* v.items; return; }
  yield* _iter.call(this, v, nd);
};
P.livePair = function (m, e) { return new CPair(e[0], e[1], { get1: () => e[0], get2: () => e[1], set2: x => { e[1] = this.cloneV(this.conv(x, m.vt, false, null)); } }); };

/* ---------- instrukcje ---------- */
const _exec = P.exec;
P.exec = function (s, fr) {
  if (!this.cpp) return _exec.call(this, s, fr);
  if (s.k === 'Decl' && s.decls.some(d => isC(d.init, 'sloc'))) {
    this.tick(s);
    const S0 = this.slocs || (this.slocs = new Map());
    for (const d of s.decls) {
      if (!isC(d.init, 'sloc')) { _exec.call(this, Object.assign({}, s, { decls: [d] }), fr); continue; }
      let cell = S0.get(d.init);
      const ty = s.type.n === 'var' ? null : this.resolveType(s.type, s);
      if (!cell) {
        const a = d.init.args; let v;
        if (a.length) v = this.ev(a[0].e, fr, ty || undefined); else v = ty ? this.defaultOf(ty) : null;
        if (v instanceof Ref) v = v.get();
        cell = { v: ty ? this.cloneV(this.conv(v, ty, false, d)) : this.cloneV(v), t: ty || this.typeDesc(v) }; S0.set(d.init, cell);
      }
      this.declare(fr, d.name, { t: cell.t, ref: new Ref(() => cell.v, x => { cell.v = this.cloneV(this.conv(x, cell.t, false, d)); }, cell.t) }, d);
    }
    return;
  }
  if (s.k === 'Decl' && s.decls.some(d => isC(d.init, 'ref'))) {
    this.tick(s);
    for (const d of s.decls) {
      if (!isC(d.init, 'ref')) { _exec.call(this, Object.assign({}, s, { decls: [d] }), fr); continue; }
      const r = this.lval(d.init.args[0].e, fr);
      if (s.type.n !== 'var') { const v = r.get(); if (!this.crefOk(v, this.resolveType(s.type, s))) this.err('C2440', `'initializing': cannot convert from '${this.ctypeOf(v)}' to '${ctn(s.type)} &'`, d); }
      this.declare(fr, d.name, { t: s.type.n === 'var' ? this.typeDesc(r.get()) : s.type, ref: r }, d);
    }
    return;
  }
  if (s.k === 'Foreach' && isC(s.coll, 'refs')) {
    this.tick(s);
    const ce = s.coll.args[0].e;
    let cr = null; try { cr = this.lval(ce, fr); } catch (er) { if (!(er instanceof CsError)) throw er; }
    const coll = cr ? cr.get() : this.ev(ce, fr);
    const isVar = s.type.n === 'var'; if (!isVar) this.resolveType(s.type, s);
    const refs = [];
    if (coll instanceof CVec || coll instanceof Arr) { for (let i = 0; i < coll.a.length; i++) refs.push(new Ref(() => coll.a[i], v => { coll.a[i] = this.cloneV(this.conv(v, coll.el, false, s)); }, coll.el)); }
    else if (coll instanceof CMap) { for (const e of this.mapEntries(coll)) { const p = this.livePair(coll, e); refs.push(new Ref(() => p, () => {})); } }
    else if (coll instanceof CSet) { for (const x of this.setItems(coll)) refs.push(new Ref(() => x, () => this.err('C3892', 'you cannot assign to a variable that is const', s))); }
    else if (S(coll) && cr) { for (let i = 0; i < coll.length; i++) refs.push(this.strIndexRef(cr, coll, mk('int', i), s)); }
    else this.err('C3312', `no callable 'begin' function found for type '${this.ctypeOf(coll)}'`, s);
    const prev = fr.sc;
    try {
      for (const r of refs) {
        this.tick(s); fr.sc = new CS.Scope(prev);
        fr.sc.v.set(s.name, { t: isVar ? this.typeDesc(r.get()) : s.type, ref: r });
        const c = this.execSub(s.body, fr); fr.sc = prev;
        if (c === Interp.BRK) break; if (c && c !== Interp.CNT) return c;
      }
    } finally { fr.sc = prev; }
    return;
  }
  if (s.k === 'Foreach') {
    const coll = this.ev(s.coll, fr);
    const isVar = s.type.n === 'var'; if (!isVar) this.resolveType(s.type, s);
    const prev = fr.sc;
    try {
      for (const x of [...this.iter(coll, s.coll)]) {
        this.tick(s); fr.sc = new CS.Scope(prev);
        const v = isVar ? this.cloneV(x) : this.conv(x, s.type, false, s);
        fr.sc.v.set(s.name, { t: isVar ? this.typeDesc(x) : s.type, v: this.cloneV(v) });
        const c = this.execSub(s.body, fr); fr.sc = prev;
        if (c === Interp.BRK) break; if (c && c !== Interp.CNT) return c;
      }
    } finally { fr.sc = prev; }
    return;
  }
  if (s.k === 'Decl' && s.decls.some(d => isC(d.init, 'cst'))) { const r = _exec.call(this, s, fr); for (const d of s.decls) if (isC(d.init, 'cst')) { const en = fr.sc.v.get(d.name); if (en) en.ro = 'cconst'; } return r; }
  return _exec.call(this, s, fr);
};
const _cond = P.cond;
P.cond = function (e, fr) { if (!this.cpp) return _cond.call(this, e, fr); return this.truthy(this.ev(e, fr), e); };
const _run = P.run;
P.run = function () {
  if (!this.cpp) return _run.call(this);
  const Gc = this.classes.get('__G');
  const ms = Gc && Gc.methods.get('main');
  if (!ms || !ms.length) throw new CsError('LNK2019', 'unresolved external symbol main referenced in function "int __cdecl invoke_main(void)"', 1, 1, this.mainFile || 'main.cpp');
  const m = ms[0];
  this.ensureStatic(Gc);
  const r = this.invoke(m, null, [], m);
  this.exitCode = r instanceof N ? Number(r.v) : 0;
};

/* ---------- wywołania funkcji (Name) – kolejność jak w C++: lokalne, składowe klasy, funkcje globalne, std ---------- */
P.cevCall = function (e, fr) {
  this.tick(e);
  const fn = e.fn;
  if (fn.k === 'Name') {
    const en = fr.sc.find(fn.n);
    if (en) { const f = en.ref ? en.ref.get() : en.v; if (f instanceof CRng) return this.rngNext(f); if (f instanceof CDist) return this.distCall(f, this.evArgs(e.args, fr).map(unref), e); if (f instanceof Obj) { const r = this.cuserOp('()', f, undefined, e); if (r !== NOPE) return r; } return this.callDelegate(f, this.evArgs(e.args, fr), e, fn.n); }
    let Cl = fr.cls; let ms = Cl && Cl.name !== '__G' ? this.methodsByName(Cl, fn.n) : [];
    if (!ms.length && Cl && Cl.name !== '__G') { const r = this.classMember(Cl, fn.n, fr, fn); if (r !== NOPE && !(r instanceof MRef)) { if (r instanceof CRng) return this.rngNext(r); return this.callDelegate(r, this.evArgs(e.args, fr), e, fn.n); } }
    if (ms.length) {
      const args = this.evArgs(e.args, fr);
      const m = this.pick(ms, args, e, fn.n, Cl);
      if (!m.isStatic && !fr.self) this.err('C2352', `'${m.cls.name}::${m.name}': a call of a non-static member function requires an object`, fn);
      return this.invokeVirtual(m, m.isStatic ? null : fr.self, args, e, false);
    }
    const Gc = this.classes.get('__G');
    const gms = Gc ? (Gc.methods.get(fn.n) || []) : [];
    if (gms.length) { this.ensureStatic(Gc); const args = this.evArgs(e.args, fr); const m = this.pick(gms, args, e, fn.n, Gc); return this.invoke(m, null, args, e); }
    if (Gc) { const f = this.findField(Gc, fn.n); if (f) { this.ensureStatic(Gc); const v = Gc.sv[fn.n]; if (v instanceof CRng) return this.rngNext(v); if (v instanceof CDist) return this.distCall(v, this.evArgs(e.args, fr).map(unref), e); return this.callDelegate(v, this.evArgs(e.args, fr), e, fn.n); } }
    if (CS.CPPFN[fn.n]) return CS.CPPFN[fn.n].call(this, this.evArgs(e.args, fr), e, fr);
    if (this.host && this.host.global) { const hv = this.host.global(fn.n, this); if (typeof hv === 'function') return hv(this.evArgs(e.args, fr).map(unref), e); }
    if (this.classes.has(fn.n)) return this.cmake({ n: fn.n }, this.evArgs(e.args, fr), e, false);
    this.err('C3861', `'${fn.n}': identifier not found`, fn);
  }
  if (fn.k === 'Member') {
    // metody std::string zmieniające napis (s.push_back('x'), s.erase(…)) – wynik zapisujemy z powrotem do zmiennej
    if (STR_LV.has(fn.n) && lvalKinds.has(fn.obj.k)) {
      let r = null; try { r = this.lval(fn.obj, fr); } catch (er) { if (!(er instanceof CsError)) throw er; }
      if (r) { const o = r.get(); if (S(o)) return this.strMut(r, o, fn.n, this.evArgs(e.args, fr).map(unref), fn); }
    }
    const T0 = this.evTarget(fn.obj, fr); let o = T0.v;
    if (o instanceof TypeVal) return this.callStatic(o.ty.n, fn.n, this.evArgs(e.args, fr), Object.assign({}, fn, { args: e.args }), fr, false, fn.targs);
    if (o instanceof CIter) { o = this.itGet(o, fn); T0.v = o; T0.sc = o instanceof Obj ? o.cls : null; T0.base = false; }
    if (o === null || o === undefined) this.err('C2228', `left of '.${fn.n}' must have class/struct/union`, fn);
    const args = this.evArgs(e.args, fr);
    if (o instanceof Obj && !o.cls.native) {
      const SC = T0.base ? T0.sc : (T0.sc && !T0.sc.native && T0.sc !== o.cls && this.isSub(o.cls, T0.sc) ? T0.sc : o.cls); const ms = this.methodsByName(SC, fn.n);
      if (ms.length) { const m = this.pick(ms, args, fn, fn.n, SC); if (!this.canAccess(m, fr)) this.err('C2248', `'${m.cls.name}::${m.name}': cannot access ${m.access} member declared in class '${m.cls.name}'`, fn); return this.invokeVirtual(m, o, args, fn, T0.base); }
      const f = this.findField(o.cls, fn.n); if (f) { const v = o.f[fn.n]; if (v instanceof CRng) return this.rngNext(v); if (v instanceof CDist) return this.distCall(v, args.map(unref), fn); return this.callDelegate(v, args, fn, fn.n); }
    }
    return this.callBuiltinInst(o, fn.n, args, fn, fr);
  }
  const f = this.ev(fn, fr);
  return this.callDelegate(f, this.evArgs(e.args, fr), e);
};
P.rngNext = function (r) { if (r.bits === 64) { const hi = r.next(), lo = r.next(); return mk('ulong', (BigInt(hi) << 32n) | BigInt(lo)); } return mk('uint', r.next()); };
P.distCall = function (d, a, nd) { // uniform_int_distribution (algorytm jak w MSVC: odrzucanie)
  const g = a[0]; if (!(g instanceof CRng)) this.err('C2064', 'term does not evaluate to a function taking 1 arguments', nd);
  const range = d.b - d.a + 1; const lim = Math.floor(4294967296 / range) * range;
  let x; do { x = g.next(); } while (x >= lim); return mk('int', d.a + (x % range));
};
const STR_LV = new Set(['push_back', 'pop_back', 'append', 'insert', 'erase', 'clear', 'replace', 'resize', 'assign', 'swap', 'begin', 'end', 'rbegin', 'rend', 'operator_addeq']);

/* ---------- metody: string, vector, map, set, pair, strumienie, wyjątki ---------- */
P.callBuiltinInst = function (o, n, args, nd, fr) {
  if (!this.cpp) return _callBuiltinInst.call(this, o, n, args, nd, fr);
  const a = args.map(x => (x instanceof Ref ? x.get() : x));
  if (S(o)) return this.strCall(o, n, a, nd);
  if (o instanceof CVec) return this.vecCall(o, n, a, nd, args);
  if (o instanceof CMap) return this.mapCall(o, n, a, nd);
  if (o instanceof CSet) return this.setCall(o, n, a, nd);
  if (o instanceof CStream) return this.streamCall(o, n, a, nd, args);
  if (o instanceof CRng) { if (n === 'seed') { o.seed(a.length ? Number(cnum(a[0])) >>> 0 : 5489); return; } if (n === 'min') return mk('uint', 0); if (n === 'max') return mk('uint', 4294967295); }
  if (o instanceof CDist) { if (n === 'a' || n === 'min') return mk('int', o.a); if (n === 'b' || n === 'max') return mk('int', o.b); }
  if (o instanceof Obj && isCEx(o) && n === 'what' && !a.length) return o.f.Message;
  if (o instanceof Fn || o instanceof MRef) { if (n === 'operator_call') return this.callDelegate(o, args, nd); }
  this.err('C2039', `'${n}': is not a member of '${this.ctypeOf(o)}'`, nd);
};
P.getBuiltinMember = function (o, n, nd, fr) {
  if (!this.cpp) return _getBuiltinMember.call(this, o, n, nd, fr);
  if (o instanceof CPair) { if (n === 'first') return this.pfirst(o); if (n === 'second') return this.psecond(o); }
  if (o instanceof CIter) { const v = this.itGet(o, nd); return this.getMember(v, n, nd, fr, { v }); }
  if (o instanceof Tup) { const m = /^Item(\d+)$/.exec(n); if (m) return o.items[+m[1] - 1]; }
  if (o instanceof Obj && !o.cls.native) { const f = this.findField(o.cls, n); if (f) return o.f[n]; }
  this.err('C2039', `'${n}': is not a member of '${this.ctypeOf(o)}'`, nd);
};
const npos = () => mk('ulong', 18446744073709551615n);
const idx = (v) => (v instanceof N ? (typeof v.v === 'bigint' ? (v.v >= 18446744073709551615n || v.v < 0n ? -1 : Number(v.v)) : v.v) : Number(v));
P.strCall = function (s, n, a, nd) {
  const need = (lo, hi) => { if (a.length < lo || a.length > hi) this.err('C2661', `'std::basic_string::${n}': no overloaded function takes ${a.length} arguments`, nd); };
  switch (n) {
    case 'size': case 'length': need(0, 0); return mk('ulong', s.length);
    case 'empty': need(0, 0); return s.length === 0;
    case 'c_str': case 'data': case 'str': return s;
    case 'at': { need(1, 1); const i = idx(a[0]); if (i < 0 || i >= s.length) this.cthrow('out_of_range', 'invalid string position', nd); return mk('char', s.charCodeAt(i)); }
    case 'front': if (!s.length) this.crash('assert', 'Expression: front() called on empty string', nd); return mk('char', s.charCodeAt(0));
    case 'back': if (!s.length) this.crash('assert', 'Expression: back() called on empty string', nd); return mk('char', s.charCodeAt(s.length - 1));
    case 'substr': { need(0, 2); const p = a.length ? idx(a[0]) : 0; if (p < 0 || p > s.length) this.cthrow('out_of_range', 'invalid string position', nd); const k = a.length > 1 ? idx(a[1]) : -1; return k < 0 ? s.slice(p) : s.substr(p, k); }
    case 'find': case 'rfind': {
      need(1, 2); const x = a[0]; const pat = S(x) ? x : x instanceof N ? String.fromCharCode(Number(cnum(x))) : this.err('C2664', `cannot convert argument 1 from '${this.ctypeOf(x)}'`, nd);
      const from = a.length > 1 ? idx(a[1]) : (n === 'find' ? 0 : Infinity); const r = n === 'find' ? (from < 0 ? -1 : s.indexOf(pat, from)) : s.lastIndexOf(pat, from === Infinity || from < 0 ? undefined : from);
      return r < 0 ? npos() : mk('ulong', r);
    }
    case 'find_first_of': case 'find_first_not_of': case 'find_last_of': { const set = S(a[0]) ? a[0] : String.fromCharCode(Number(cnum(a[0]))); const from = a.length > 1 ? idx(a[1]) : 0; if (n === 'find_last_of') { for (let i = s.length - 1; i >= 0; i--) if (set.includes(s[i])) return mk('ulong', i); return npos(); } for (let i = from; i < s.length; i++) if (set.includes(s[i]) === (n === 'find_first_of')) return mk('ulong', i); return npos(); }
    case 'compare': { const t = a[0]; return mk('int', s === t ? 0 : this.cless(s, t) ? -1 : 1); }
    case 'starts_with': return s.startsWith(S(a[0]) ? a[0] : String.fromCharCode(num(a[0])));
    case 'ends_with': return s.endsWith(S(a[0]) ? a[0] : String.fromCharCode(num(a[0])));
    case 'operator_idx': return mk('char', s.charCodeAt(idx(a[0])));
  }
  this.err('C2039', `'${n}': is not a member of 'std::basic_string<char,std::char_traits<char>,std::allocator<char>>'`, nd);
};
P.strMut = function (r, s, n, a, nd) {
  const set = v => r.set(v);
  const ch = v => (S(v) ? v : String.fromCharCode(Number(cnum(v)) & 0xffff));
  switch (n) {
    case 'push_back': set(s + ch(a[0])); return;
    case 'pop_back': if (!s.length) this.crash('assert', 'Expression: invalid to pop_back empty string', nd); set(s.slice(0, -1)); return;
    case 'append': case 'operator_addeq': set(s + (a.length === 2 && a[0] instanceof N ? ch(a[1]).repeat(Number(cnum(a[0]))) : ch(a[0]))); return r.get();
    case 'clear': set(''); return;
    case 'insert': { const p = a[0] instanceof CIter ? a[0].i : idx(a[0]); if (p > s.length) this.cthrow('out_of_range', 'invalid string position', nd); const v = a.length === 3 ? ch(a[2]).repeat(Number(cnum(a[1]))) : ch(a[1]); set(s.slice(0, p) + v + s.slice(p)); return r.get(); }
    case 'erase': {
      if (a[0] instanceof CIter) { const p = a[0].i, q = a.length > 1 && a[1] instanceof CIter ? a[1].i : p + 1; set(s.slice(0, p) + s.slice(q)); return new CIter(null, p, r); }
      const p = a.length ? idx(a[0]) : 0; if (p > s.length) this.cthrow('out_of_range', 'invalid string position', nd); const k = a.length > 1 ? idx(a[1]) : -1; set(k < 0 ? s.slice(0, p) : s.slice(0, p) + s.slice(p + k)); return r.get();
    }
    case 'replace': { const p = idx(a[0]), k = idx(a[1]); if (p > s.length) this.cthrow('out_of_range', 'invalid string position', nd); set(s.slice(0, p) + ch(a[2]) + s.slice(k < 0 ? s.length : p + k)); return r.get(); }
    case 'resize': { const k = idx(a[0]); set(k <= s.length ? s.slice(0, k) : s + (a.length > 1 ? ch(a[1]) : '\0').repeat(k - s.length)); return; }
    case 'assign': set(a.length === 2 && a[0] instanceof N ? ch(a[1]).repeat(Number(cnum(a[0]))) : ch(a[0])); return r.get();
    case 'swap': { const o = a[0]; this.err('C2664', 'use std::swap(a, b)', nd); return o; }
    case 'begin': return new CIter(null, 0, r);
    case 'end': return new CIter(null, s.length, r);
    case 'rbegin': case 'rend': this.err('KAPI', 'CappyC++ does not support reverse iterators – use reverse(s.begin(), s.end())', nd);
  }
};
P.vecCall = function (v, n, a, nd, raw) {
  const el = v.el; const len = v.a.length;
  const put = x => this.cloneV(this.conv(x, el, false, nd));
  const pos = it => { if (!(it instanceof CIter) || it.c !== v) this.crash('assert', 'Expression: vector iterator incompatible', nd); if (it.i < 0 || it.i > len) this.crash('assert', 'Expression: vector iterator out of range', nd); return it.i; };
  switch (n) {
    case 'push_back': case 'emplace_back': case 'push': if (n === 'emplace_back' && a.length !== 1) { v.a.push(this.cmake(el, a, nd, false)); return; } v.a.push(put(a[0])); return;
    case 'push_front': v.a.unshift(put(a[0])); return;
    case 'pop_back': case 'pop': if (!len) this.crash('assert', `Expression: ${v.kind === 'stack' ? 'pop' : 'vector'} on empty`, nd); if (v.kind === 'queue') v.a.shift(); else v.a.pop(); return;
    case 'pop_front': if (!len) this.crash('assert', 'Expression: deque empty before pop', nd); v.a.shift(); return;
    case 'size': return mk('ulong', len);
    case 'empty': return len === 0;
    case 'clear': v.a = []; return;
    case 'at': { const i = idx(a[0]); if (i < 0 || i >= len) this.cthrow('out_of_range', 'invalid vector subscript', nd); return v.a[i]; }
    case 'front': if (!len) this.crash('assert', 'Expression: front() called on empty vector', nd); return v.kind === 'queue' ? v.a[0] : v.a[0];
    case 'back': if (!len) this.crash('assert', 'Expression: back() called on empty vector', nd); return v.a[len - 1];
    case 'top': if (!len) this.crash('assert', 'Expression: top() called on empty stack', nd); return v.a[len - 1];
    case 'begin': case 'cbegin': return new CIter(v, 0);
    case 'end': case 'cend': return new CIter(v, len);
    case 'insert': { const p = pos(a[0]); if (a.length === 3 && a[1] instanceof CIter) { const items = this.itRange(a[1], a[2], nd).map(put); v.a.splice(p, 0, ...items); } else if (a.length === 3) { const k = idx(a[1]); const x = put(a[2]); v.a.splice(p, 0, ...Array.from({ length: k }, () => this.cloneV(x))); } else v.a.splice(p, 0, put(a[1])); return new CIter(v, p); }
    case 'erase': { const p = pos(a[0]); if (a.length > 1) { const q = pos(a[1]); v.a.splice(p, q - p); } else { if (p >= len) this.crash('assert', 'Expression: vector erase iterator outside range', nd); v.a.splice(p, 1); } return new CIter(v, p); }
    case 'resize': { const k = idx(a[0]); if (k < len) v.a.length = k; else while (v.a.length < k) v.a.push(a.length > 1 ? put(a[1]) : this.defaultOf(el)); return; }
    case 'reserve': case 'shrink_to_fit': return;
    case 'capacity': return mk('ulong', Math.max(len, 0));
    case 'assign': { const k = idx(a[0]); v.a = Array.from({ length: k }, () => put(a[1])); return; }
    case 'swap': { const o = a[0]; const t = v.a; v.a = o.a; o.a = t; return; }
    case 'data': return v;
    case 'fill': v.a = v.a.map(() => put(a[0])); return;
  }
  this.err('C2039', `'${n}': is not a member of '${this.ctypeOf(v)}'`, nd);
};
P.mapCall = function (m, n, a, nd) {
  const key = () => this.conv(a[0], m.kt, false, nd);
  switch (n) {
    case 'size': return mk('ulong', m.m.size);
    case 'empty': return m.m.size === 0;
    case 'clear': m.m.clear(); return;
    case 'count': return mk('ulong', m.m.has(this.ckey(key())) ? 1 : 0);
    case 'contains': return m.m.has(this.ckey(key()));
    case 'at': { const k = this.ckey(key()); if (!m.m.has(k)) this.cthrow('out_of_range', 'invalid map<K, T> key', nd); return m.m.get(k)[1]; }
    case 'erase': { if (a[0] instanceof CIter) { const e = this.mapEntries(m)[a[0].i]; if (e) m.m.delete(this.ckey(e[0])); return new CIter(m, a[0].i); } const k = this.ckey(key()); const had = m.m.delete(k); return mk('ulong', had ? 1 : 0); }
    case 'insert': case 'emplace': { const p = a.length === 2 ? [a[0], a[1]] : a[0] instanceof CPair ? [this.pfirst(a[0]), this.psecond(a[0])] : a[0] instanceof Brace ? a[0].items : null; if (!p) this.err('C2664', `'std::map::insert': cannot convert argument 1 from '${this.ctypeOf(a[0])}'`, nd); const kv = this.conv(p[0], m.kt, false, nd); const k = this.ckey(kv); const had = m.m.has(k); if (!had) m.m.set(k, [kv, this.cloneV(this.conv(p[1], m.vt, false, nd))]); return new CPair(this.mapIter(m, k), !had); }
    case 'find': { const k = this.ckey(key()); return this.mapIter(m, k); }
    case 'begin': case 'cbegin': return new CIter(m, 0);
    case 'end': case 'cend': return new CIter(m, m.m.size);
  }
  this.err('C2039', `'${n}': is not a member of '${this.ctypeOf(m)}'`, nd);
};
P.mapIter = function (m, k) { if (!m.m.has(k)) return new CIter(m, m.m.size); const es = this.mapEntries(m); return new CIter(m, es.findIndex(e => this.ckey(e[0]) === k)); };
P.setInsert = function (s, x) { if (s.kind === 'multiset') { s.multi.push(x); s.multi.sort((p, q) => (this.cless(p, q) ? -1 : this.cless(q, p) ? 1 : 0)); return true; } const k = this.ckey(x); if (s.m.has(k)) return false; s.m.set(k, x); return true; };
P.setCall = function (s, n, a, nd) {
  const val = () => this.conv(a[0], s.el, false, nd);
  switch (n) {
    case 'insert': case 'emplace': { const x = val(); const ok = this.setInsert(s, x); return new CPair(new CIter(s, this.setItems(s).findIndex(y => this.ceq(y, x))), ok); }
    case 'size': return mk('ulong', s.kind === 'multiset' ? s.multi.length : s.m.size);
    case 'empty': return (s.kind === 'multiset' ? s.multi.length : s.m.size) === 0;
    case 'clear': s.m.clear(); s.multi = []; return;
    case 'count': { const x = val(); if (s.kind === 'multiset') return mk('ulong', s.multi.filter(y => this.ceq(y, x)).length); return mk('ulong', s.m.has(this.ckey(x)) ? 1 : 0); }
    case 'contains': return s.m.has(this.ckey(val()));
    case 'erase': { const x = val(); if (s.kind === 'multiset') { const b = s.multi.length; s.multi = s.multi.filter(y => !this.ceq(y, x)); return mk('ulong', b - s.multi.length); } return mk('ulong', s.m.delete(this.ckey(x)) ? 1 : 0); }
    case 'find': { const x = val(); const it = this.setItems(s); const i = it.findIndex(y => this.ceq(y, x)); return new CIter(s, i < 0 ? it.length : i); }
    case 'begin': return new CIter(s, 0);
    case 'end': return new CIter(s, this.setItems(s).length);
  }
  this.err('C2039', `'${n}': is not a member of '${this.ctypeOf(s)}'`, nd);
};
// iteratory: odczyt, zapis, zakres [a, b)
P.itGet = function (it, nd) {
  const c = it.c;
  if (it.ref) { const s = it.ref.get(); if (it.i < 0 || it.i >= s.length) this.crash('assert', 'Expression: cannot dereference string iterator because it is out of range', nd); return mk('char', s.charCodeAt(it.i)); }
  if (c instanceof CVec) { if (it.i < 0 || it.i >= c.a.length) this.crash('assert', 'Expression: can\'t dereference out of range vector iterator', nd); return c.a[it.i]; }
  if (c instanceof CMap) { const e = this.mapEntries(c)[it.i]; if (!e) this.crash('assert', 'Expression: cannot dereference end map/set iterator', nd); return this.livePair(c, e); }
  if (c instanceof CSet) { const e = this.setItems(c)[it.i]; if (e === undefined) this.crash('assert', 'Expression: cannot dereference end map/set iterator', nd); return e; }
  if (c instanceof Arr) return c.a[it.i];
  this.crash('assert', 'Expression: invalid iterator', nd);
};
P.itSet = function (it, v, nd) { if (it.ref) { const s = it.ref.get(); const ch = String.fromCharCode(Number(cnum(v))); it.ref.set(s.slice(0, it.i) + ch + s.slice(it.i + 1)); return; } const c = it.c; if (c instanceof CVec || c instanceof Arr) { c.a[it.i] = this.cloneV(this.conv(v, c.el, false, nd)); return; } this.err('C3892', 'you cannot assign to a variable that is const', nd); };
P.itRange = function (a, b, nd) {
  if (a instanceof Arr) a = new CIter(a, 0); if (b instanceof Arr) b = new CIter(b, 0);
  if (!(a instanceof CIter) || !(b instanceof CIter)) this.err('C2672', 'no matching overloaded function found (expected iterators: v.begin(), v.end())', nd);
  if (a.c !== b.c || (a.ref && b.ref && a.ref.get() !== b.ref.get())) { if (!(a.ref && b.ref)) this.crash('assert', 'Expression: vector iterators incompatible', nd); }
  if (a.ref) { const s = a.ref.get(); return [...s.slice(a.i, b.i)].map(ch => mk('char', ch.charCodeAt(0))); }
  const c = a.c; const all = c instanceof CVec || c instanceof Arr ? c.a : c instanceof CMap ? this.mapEntries(c).map(e => this.livePair(c, e)) : c instanceof CSet ? this.setItems(c) : [];
  if (a.i > b.i) this.crash('assert', 'Expression: vector iterator range transposed', nd);
  return all.slice(a.i, b.i);
};
P.itWrite = function (a, b, items, nd) { // zapisz items w [a, b)
  if (a instanceof Arr) a = new CIter(a, 0);
  if (a.ref) { const s = a.ref.get(); a.ref.set(s.slice(0, a.i) + items.map(x => String.fromCharCode(Number(cnum(x)))).join('') + s.slice(b.i)); return; }
  const c = a.c; if (!(c instanceof CVec || c instanceof Arr)) this.err('C3892', 'you cannot assign to a variable that is const', nd);
  for (let i = 0; i < items.length; i++) c.a[a.i + i] = items[i];
};

/* ---------- strumienie ---------- */
P.cwrite = function (s, v, nd) {
  if (v instanceof Ref) v = v.get();
  if (s.kind === 'cin' || s.kind === 'iss') this.err('C2676', "binary '<<': 'std::istream' does not define this operator or a conversion to a type acceptable to the predefined operator", nd);
  const f = s.f;
  if (v instanceof Manip) {
    switch (v.k) {
      case 'endl': this.cemit(s, '\n'); return;
      case 'fixed': f.fixed = true; f.sci = false; return; case 'scientific': f.sci = true; f.fixed = false; return; case 'defaultfloat': f.fixed = f.sci = false; return;
      case 'boolalpha': f.alpha = true; return; case 'noboolalpha': f.alpha = false; return;
      case 'setprecision': f.prec = v.v; return; case 'setw': f.width = v.v; return; case 'setfill': f.fill = v.v; return;
      case 'left': f.left = true; return; case 'right': f.left = false; return; case 'flush': return;
    }
  }
  if (v instanceof Obj && !v.cls.native) {
    const Gc = this.classes.get('__G'); const ms = Gc && (Gc.methods.get('operator_shl') || []).filter(m => m.params.length === 2);
    if (ms && ms.length) { const args = [s, v]; const m = this.pick(ms, args, nd, 'operator<<', Gc); this.invoke(m, null, args, nd); return; }
    this.err('C2679', `binary '<<': no operator found which takes a right-hand operand of type '${v.cls.name}' (or there is no acceptable conversion)`, nd);
  }
  let t = this.cstr(v, f, nd);
  if (f.width) { const w = f.width; f.width = 0; if (t.length < w) t = f.left ? t + f.fill.repeat(w - t.length) : f.fill.repeat(w - t.length) + t; }
  this.cemit(s, t);
};
P.cemit = function (s, t) { if (s.kind === 'cout' || s.kind === 'cerr') this.write(t); else { s.buf += t; } };
// cin: dane wejściowe jako jeden tekst; echo wpisanej linii, gdy program po nią sięga (jak w konsoli)
P.cinNeed = function (s, p) { if (s.kind !== 'cin') return; const c = this.cin; while (p >= c.shown && c.shown < c.s.length) { const e = c.s.indexOf('\n', c.shown); const end = e < 0 ? c.s.length : e + 1; if (this.opts.echo) this.write(c.s.slice(c.shown, end) + (e < 0 ? '\n' : '')); c.shown = end; } };
P.csrc = function (s) { return s.kind === 'cin' ? this.cin : s; };
P.cread = function (s, target, fr) {
  const st = this.csrc(s); const text = s.kind === 'cin' ? st.s : st.buf;
  const r = this.lval(target, fr); const t = r.type && r.type.n !== 'var' ? r.type : this.typeDesc(r.get()); const cur = null;
  if (s.fail) return;
  let p = s.kind === 'cin' ? st.p : s.pos;
  for (;;) { this.cinNeed(s, p); if (p < text.length && /\s/.test(text[p])) p++; else break; }
  this.cinNeed(s, p);
  const done = q => { if (s.kind === 'cin') st.p = q; else s.pos = q; };
  if (p >= text.length) { s.fail = true; s.eof = true; done(p); if (t && (NUMT.has(t.n))) r.set(mk(t.n, 0)); return; }
  const n = t && t.n;
  if (n === 'string') { let q = p; while (q < text.length && !/\s/.test(text[q])) q++; r.set(text.slice(p, q)); done(q); if (q >= text.length) s.eof = true; return; }
  if (n === 'char') { r.set(mk('char', text.charCodeAt(p))); done(p + 1); return; }
  if (n === 'bool') { const m = /^[01]/.exec(text.slice(p)); if (!m) { s.fail = true; r.set(false); done(p); return; } r.set(m[0] === '1'); done(p + 1); return; }
  if (n === 'double' || n === 'float') { const m = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(text.slice(p)); if (!m) { s.fail = true; r.set(mk(n, 0)); done(p); return; } r.set(mk(n, Number(m[0]))); done(p + m[0].length); if (p + m[0].length >= text.length) s.eof = true; return; }
  if (NUMT.has(n)) { const m = /^[+-]?\d+/.exec(text.slice(p)); if (!m) { s.fail = true; r.set(mk(n, 0)); done(p); return; } let v = BigInt(m[0]); r.set(mk(n, n === 'long' || n === 'ulong' ? v : Number(v))); done(p + m[0].length); if (p + m[0].length >= text.length) s.eof = true; return; }
  this.err('C2679', `binary '>>': no operator found which takes a right-hand operand of type '${this.ctypeOf(cur)}' (or there is no acceptable conversion)`, target);
};
P.cskipws = function (s) { // std::ws
  const st = this.csrc(s); const text = s.kind === 'cin' ? st.s : st.buf; let p = s.kind === 'cin' ? st.p : s.pos;
  for (;;) { this.cinNeed(s, p); if (p < text.length && /\s/.test(text[p])) p++; else break; }
  if (s.kind === 'cin') st.p = p; else s.pos = p; return s;
};
P.cgetline = function (s, r, delim) {
  const st = this.csrc(s); const text = s.kind === 'cin' ? st.s : st.buf; let p = s.kind === 'cin' ? st.p : s.pos;
  if (s.fail) { return s; }
  this.cinNeed(s, p);
  if (p >= text.length) { s.fail = true; s.eof = true; r.set(''); return s; }
  const d = delim || '\n'; let q = text.indexOf(d, p); this.cinNeed(s, q < 0 ? text.length : q);
  if (q < 0) { r.set(text.slice(p)); q = text.length; s.eof = true; } else { r.set(text.slice(p, q)); q++; }
  if (s.kind === 'cin') st.p = q; else s.pos = q;
  return s;
};
P.streamCall = function (s, n, a, nd, raw) {
  switch (n) {
    case 'str': if (a.length) { s.buf = this.cstr(a[0]); s.pos = 0; s.fail = false; return; } return s.buf;
    case 'fail': return s.fail; case 'good': return !s.fail && !s.eof; case 'eof': return s.eof; case 'bad': return false;
    case 'clear': s.fail = false; s.eof = false; return;
    case 'ignore': { const st = this.csrc(s); const text = s.kind === 'cin' ? st.s : st.buf; let p = s.kind === 'cin' ? st.p : s.pos; const k = a.length ? Number(cnum(a[0])) : 1; const d = a.length > 1 ? String.fromCharCode(Number(cnum(a[1]))) : null; let c = 0; while (p < text.length && c < k) { this.cinNeed(s, p); const ch = text[p++]; c++; if (d !== null && ch === d) break; } if (s.kind === 'cin') st.p = p; else s.pos = p; return s; }
    case 'get': { const st = this.csrc(s); const text = s.kind === 'cin' ? st.s : st.buf; let p = s.kind === 'cin' ? st.p : s.pos; this.cinNeed(s, p); if (p >= text.length) { s.fail = s.eof = true; return mk('int', -1); } const ch = text.charCodeAt(p); if (s.kind === 'cin') st.p = p + 1; else s.pos = p + 1; if (raw[0] instanceof Ref) { raw[0].set(mk('char', ch)); return s; } return mk('int', ch); }
    case 'peek': { const st = this.csrc(s); const text = s.kind === 'cin' ? st.s : st.buf; const p = s.kind === 'cin' ? st.p : s.pos; this.cinNeed(s, p); return p >= text.length ? mk('int', -1) : mk('int', text.charCodeAt(p)); }
    case 'precision': if (a.length) { const o = s.f.prec; s.f.prec = Number(cnum(a[0])); return mk('long', o); } return mk('long', s.f.prec);
    case 'flush': return s; case 'width': if (a.length) s.f.width = Number(cnum(a[0])); return mk('long', s.f.width);
    case 'setf': case 'unsetf': return;
    case 'put': this.cemit(s, String.fromCharCode(Number(cnum(a[0])))); return s;
  }
  this.err('C2039', `'${n}': is not a member of '${this.ctypeOf(s)}'`, nd);
};

/* ---------- globalne obiekty: cout, cin, endl, manipulatory ---------- */
P.cglobal = function (n) {
  const g = this.cg || (this.cg = {});
  switch (n) {
    case 'cout': return g.cout || (g.cout = new CStream('cout'));
    case 'cerr': return g.cerr || (g.cerr = new CStream('cerr'));
    case 'cin': return g.cin || (g.cin = new CStream('cin'));
    case 'endl': case 'ws': case 'fixed': case 'scientific': case 'defaultfloat': case 'boolalpha': case 'noboolalpha': case 'left': case 'right': case 'flush': return new Manip(n);
    case 'npos': return npos();
    case 'string': return undefined;
  }
  return undefined;
};
const _evName = P.evName;
P.evName = function (e, fr) {
  if (!this.cpp) return _evName.call(this, e, fr);
  const en = fr.sc.find(e.n);
  if (en) { if (en.ref) return en.ref.get(); if (en.un) this.err('C4700', `uninitialized local variable '${e.n}' used`, e); return en.v; }
  const r = this.classMember(fr.cls, e.n, fr, e); if (r !== NOPE) return r;
  const Gc = this.classes.get('__G');
  if (Gc && fr.cls !== Gc) { const f = this.findField(Gc, e.n); if (f) { this.ensureStatic(Gc); return Gc.sv[e.n]; } const ms = Gc.methods.get(e.n); if (ms) return new MRef(null, ms, e.n); }
  const g = this.cglobal(e.n); if (g !== undefined) return g;
  const tv = this.typeByName(e.n); if (tv) return tv;
  if (CS.CPPFN[e.n]) return new CppFnRef(e.n);
  if (this.host && this.host.global) { const hv = this.host.global(e.n, this); if (hv !== undefined) return hv; }
  this.err('C2065', `'${e.n}': undeclared identifier`, e);
};
class CppFnRef { constructor(n) { this.n = n; } }
CS.CppFnRef = CppFnRef;
const _getStaticMember = P.getStaticMember;
P.getStaticMember = function (tn, n, e, fr, soft) {
  if (this.cpp) {
    if (tn === 'string' && n === 'npos') return npos();
    if (this.enums.has(tn)) { const E = this.enums.get(tn); if (E.byName.has(n)) return new EnumVal(E, E.byName.get(n)); this.err('C2065', `'${n}': undeclared identifier`, e); }
    const Cl = this.classes.get(tn); if (Cl && !soft) { try { return _getStaticMember.call(this, tn, n, e, fr, soft); } catch (er) { if (er instanceof CsError && er.code === 'CS0117') this.err('C2039', `'${n}': is not a member of '${tn}'`, e); throw er; } }
  }
  return _getStaticMember.call(this, tn, n, e, fr, soft);
};
CS.cppEnumScoped = (it) => { for (const [, E] of it.enums) if (E.decl && E.decl.cppScoped) E.cppScoped = true; };

CS.cppInstall = function (it) { it.cin = { s: (it.opts.stdin || '').replace(/\r/g, ''), p: 0, shown: 0 }; };
// tryb CappyC++: nadpisane metody wspólnego interpretera wywołują oryginał, gdy interpreter nie jest w trybie CappyC++
Object.getOwnPropertyNames(P).forEach(k => { const o = __ORIG_CPP[k], impl = P[k]; if (typeof o === 'function' && typeof impl === 'function' && impl !== o && !impl.__guarded) { const g = function () { return this.cpp ? impl.apply(this, arguments) : o.apply(this, arguments); }; g.__guarded = true; P[k] = g; } });
})(typeof window !== 'undefined' ? window : globalThis);
