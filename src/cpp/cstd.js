/* ===== CappyC++: funkcje biblioteki standardowej (<algorithm>, <numeric>, <cmath>, <string>, <cctype>, <iomanip>, <utility>) ===== */
(function (G) {
'use strict';
const CS = G.CS;
const { N, Obj, Arr, Fn, MRef, Ref, Tup, CsError, mk, num } = CS;
const { CVec, CMap, CSet, CPair, CIter, CStream, Manip, Brace, CRng, CppFnRef } = CS;
const S = v => typeof v === 'string';
const un = a => a.map(x => (x instanceof Ref ? x.get() : x));
const cn = v => (typeof v === 'boolean' ? (v ? 1 : 0) : v instanceof CS.EnumVal ? v.v : typeof v.v === 'bigint' ? Number(v.v) : v.v);
class CCmp { constructor(op) { this.op = op; } }
CS.CCmp = CCmp;

function need(it, a, lo, hi, name, nd) { if (a.length < lo || a.length > hi) it.err('C2660', `'std::${name}': function does not take ${a.length} arguments`, nd); }
// wywołanie funkcji przekazanej jako argument (lambda, funkcja, greater<int>())
function call(it, f, args, nd) {
  if (f instanceof CCmp) return it.cbinop(f.op, args[0], args[1], nd);
  if (f instanceof CppFnRef) return CS.CPPFN[f.n].call(it, args, nd);
  return it.callDelegate(f, args, nd);
}
const truthy = (it, v, nd) => it.truthy(v, nd);
const range = (it, a, b, nd) => it.itRange(a, b, nd);
const less = (it, cmp, nd) => (x, y) => (cmp ? truthy(it, call(it, cmp, [x, y], nd), nd) : it.cless(x, y, nd));
const ord = (lt) => (x, y) => (lt(x, y) ? -1 : lt(y, x) ? 1 : 0);
const dbl = v => mk('double', v);
const intRes = (v, x) => (x instanceof N && x.t !== 'double' && x.t !== 'float' ? mk(x.t === 'char' || x.t === 'short' || x.t === 'bool' ? 'int' : x.t, v) : mk('double', v));
const numArg = (it, a, k, nd, name) => { const v = a[k]; if (!(v instanceof N) && typeof v !== 'boolean') it.err('C2665', `'std::${name}': no overloaded function could convert all the argument types (argument ${k + 1} is '${it.ctypeOf(v)}')`, nd); return cn(v); };

const F = {
  // ----- <algorithm> -----
  sort(args, nd) { const a = un(args); need(this, a, 2, 3, 'sort', nd); const xs = range(this, a[0], a[1], nd); xs.sort(ord(less(this, a[2], nd))); this.itWrite(a[0], a[1], xs, nd); },
  stable_sort(args, nd) { return F.sort.call(this, args, nd); },
  reverse(args, nd) { const a = un(args); need(this, a, 2, 2, 'reverse', nd); const xs = range(this, a[0], a[1], nd).reverse(); this.itWrite(a[0], a[1], xs, nd); },
  find(args, nd) { const a = un(args); need(this, a, 3, 3, 'find', nd); const xs = range(this, a[0], a[1], nd); const i = xs.findIndex(x => this.ceq(x, a[2], nd)); return new CIter(a[0].c, a[0].i + (i < 0 ? xs.length : i), a[0].ref); },
  find_if(args, nd) { const a = un(args); need(this, a, 3, 3, 'find_if', nd); const xs = range(this, a[0], a[1], nd); const i = xs.findIndex(x => truthy(this, call(this, a[2], [x], nd), nd)); return new CIter(a[0].c, a[0].i + (i < 0 ? xs.length : i), a[0].ref); },
  count(args, nd) { const a = un(args); need(this, a, 3, 3, 'count', nd); return mk('long', range(this, a[0], a[1], nd).filter(x => this.ceq(x, a[2], nd)).length); },
  count_if(args, nd) { const a = un(args); need(this, a, 3, 3, 'count_if', nd); return mk('long', range(this, a[0], a[1], nd).filter(x => truthy(this, call(this, a[2], [x], nd), nd)).length); },
  all_of(args, nd) { const a = un(args); return range(this, a[0], a[1], nd).every(x => truthy(this, call(this, a[2], [x], nd), nd)); },
  any_of(args, nd) { const a = un(args); return range(this, a[0], a[1], nd).some(x => truthy(this, call(this, a[2], [x], nd), nd)); },
  none_of(args, nd) { const a = un(args); return !range(this, a[0], a[1], nd).some(x => truthy(this, call(this, a[2], [x], nd), nd)); },
  for_each(args, nd) { const a = un(args); const c = a[0].c; for (let i = a[0].i; i < a[1].i; i++) { if (c instanceof CVec || c instanceof Arr) { const r = new Ref(() => c.a[i], v => { c.a[i] = v; }); r.auto = true; call(this, a[2], [r], nd); } else call(this, a[2], [this.itGet(new CIter(c, i, a[0].ref), nd)], nd); } return a[2]; },
  transform(args, nd) { const a = un(args); const xs = range(this, a[0], a[1], nd); const ys = xs.map(x => call(this, a[3], [x], nd)); const out = a[2]; const c = out.c; if (out.ref) { this.itWrite(out, new CIter(null, out.i + ys.length, out.ref), ys, nd); return; } for (let i = 0; i < ys.length; i++) { if (out.i + i >= c.a.length) this.crash('assert', 'Expression: vector iterator out of range (transform)', nd); c.a[out.i + i] = this.conv(ys[i], c.el, false, nd); } return new CIter(c, out.i + ys.length); },
  fill(args, nd) { const a = un(args); const c = a[0].c; for (let i = a[0].i; i < a[1].i; i++) c.a[i] = this.cloneV(this.conv(a[2], c.el, false, nd)); },
  iota(args, nd) { const a = un(args); const c = a[0].c; let v = a[2]; for (let i = a[0].i; i < a[1].i; i++) { c.a[i] = this.conv(v, c.el, false, nd); v = this.cbinop('+', v, mk('int', 1), nd); } },
  max_element(args, nd) { const a = un(args); const xs = range(this, a[0], a[1], nd); const lt = less(this, a[2], nd); let b = 0; for (let i = 1; i < xs.length; i++) if (lt(xs[b], xs[i])) b = i; return new CIter(a[0].c, a[0].i + (xs.length ? b : 0), a[0].ref); },
  min_element(args, nd) { const a = un(args); const xs = range(this, a[0], a[1], nd); const lt = less(this, a[2], nd); let b = 0; for (let i = 1; i < xs.length; i++) if (lt(xs[i], xs[b])) b = i; return new CIter(a[0].c, a[0].i + (xs.length ? b : 0), a[0].ref); },
  binary_search(args, nd) { const a = un(args); const xs = range(this, a[0], a[1], nd); return xs.some(x => this.ceq(x, a[2], nd)); },
  is_sorted(args, nd) { const a = un(args); const xs = range(this, a[0], a[1], nd); const lt = less(this, a[2], nd); for (let i = 1; i < xs.length; i++) if (lt(xs[i], xs[i - 1])) return false; return true; },
  unique(args, nd) { const a = un(args); const xs = range(this, a[0], a[1], nd); const ys = xs.filter((x, i) => i === 0 || !this.ceq(x, xs[i - 1], nd)); this.itWrite(a[0], new CIter(a[0].c, a[0].i + ys.length, a[0].ref), ys, nd); return new CIter(a[0].c, a[0].i + ys.length, a[0].ref); },
  remove(args, nd) { const a = un(args); const xs = range(this, a[0], a[1], nd); const ys = xs.filter(x => !this.ceq(x, a[2], nd)); this.itWrite(a[0], new CIter(a[0].c, a[0].i + ys.length, a[0].ref), ys, nd); return new CIter(a[0].c, a[0].i + ys.length, a[0].ref); },
  remove_if(args, nd) { const a = un(args); const xs = range(this, a[0], a[1], nd); const ys = xs.filter(x => !truthy(this, call(this, a[2], [x], nd), nd)); this.itWrite(a[0], new CIter(a[0].c, a[0].i + ys.length, a[0].ref), ys, nd); return new CIter(a[0].c, a[0].i + ys.length, a[0].ref); },
  equal(args, nd) { const a = un(args); const xs = range(this, a[0], a[1], nd); const c = a[2].c; for (let i = 0; i < xs.length; i++) if (!this.ceq(xs[i], c.a[a[2].i + i], nd)) return false; return true; },
  copy(args, nd) { const a = un(args); const xs = range(this, a[0], a[1], nd); const c = a[2].c; for (let i = 0; i < xs.length; i++) c.a[a[2].i + i] = this.cloneV(xs[i]); return new CIter(c, a[2].i + xs.length); },
  max(args, nd) { const a = un(args); if (a.length === 1 && a[0] instanceof Brace) { const xs = a[0].items; return xs.reduce((m, x) => (this.cless(m, x, nd) ? x : m)); } need(this, a, 2, 3, 'max', nd); this.ctypeSame(a, nd, 'max'); return (a[2] ? truthy(this, call(this, a[2], [a[0], a[1]], nd)) : this.cless(a[0], a[1], nd)) ? a[1] : a[0]; },
  min(args, nd) { const a = un(args); if (a.length === 1 && a[0] instanceof Brace) { const xs = a[0].items; return xs.reduce((m, x) => (this.cless(x, m, nd) ? x : m)); } need(this, a, 2, 3, 'min', nd); this.ctypeSame(a, nd, 'min'); return (a[2] ? truthy(this, call(this, a[2], [a[1], a[0]], nd)) : this.cless(a[1], a[0], nd)) ? a[1] : a[0]; },
  swap(args, nd) { need(this, args, 2, 2, 'swap', nd); if (!(args[0] instanceof Ref) || !(args[1] instanceof Ref)) this.err('C2665', "'std::swap': no overloaded function could convert all the argument types", nd); const x = args[0].get(), y = args[1].get(); args[0].set(y); args[1].set(x); },
  iter_swap(args, nd) { const a = un(args); const x = this.itGet(a[0], nd), y = this.itGet(a[1], nd); this.itSet(a[0], y, nd); this.itSet(a[1], x, nd); },
  move(args) { return un(args)[0]; },
  distance(args, nd) { const a = un(args); return mk('long', a[1].i - a[0].i); },
  next(args, nd) { const a = un(args); return new CIter(a[0].c, a[0].i + (a.length > 1 ? cn(a[1]) : 1), a[0].ref); },
  prev(args, nd) { const a = un(args); return new CIter(a[0].c, a[0].i - (a.length > 1 ? cn(a[1]) : 1), a[0].ref); },
  begin(args, nd) { const a = args[0]; const v = a instanceof Ref ? a.get() : a; if (v instanceof Arr) return new CIter(v, 0); if (S(v)) return new CIter(null, 0, a); return this.callBuiltinInst(v, 'begin', [], nd); },
  end(args, nd) { const a = args[0]; const v = a instanceof Ref ? a.get() : a; if (v instanceof Arr) return new CIter(v, v.a.length); if (S(v)) return new CIter(null, v.length, a); return this.callBuiltinInst(v, 'end', [], nd); },
  size(args, nd) { const v = un(args)[0]; if (v instanceof Arr) return mk('ulong', v.a.length); return this.callBuiltinInst(v, 'size', [], nd); },
  // ----- <numeric> -----
  accumulate(args, nd) { const a = un(args); need(this, a, 3, 4, 'accumulate', nd); let acc = a[2]; for (const x of range(this, a[0], a[1], nd)) { const r = a[3] ? call(this, a[3], [acc, x], nd) : this.cbinop('+', acc, x, nd); acc = this.conv(r, this.typeDesc(a[2]), true, nd); } return acc; },
  // ----- <cmath> / <cstdlib> -----
  abs(args, nd) { const a = un(args); need(this, a, 1, 1, 'abs', nd); const x = a[0]; if (x instanceof N && typeof x.v === 'bigint') return mk(x.t, x.v < 0n ? -x.v : x.v); const v = numArg(this, a, 0, nd, 'abs'); return intRes(Math.abs(v), this.cpromote(x)); },
  fabs(args, nd) { return dbl(Math.abs(numArg(this, un(args), 0, nd, 'fabs'))); },
  sqrt(args, nd) { return dbl(Math.sqrt(numArg(this, un(args), 0, nd, 'sqrt'))); },
  cbrt(args, nd) { return dbl(Math.cbrt(numArg(this, un(args), 0, nd, 'cbrt'))); },
  pow(args, nd) { const a = un(args); need(this, a, 2, 2, 'pow', nd); return dbl(Math.pow(numArg(this, a, 0, nd, 'pow'), numArg(this, a, 1, nd, 'pow'))); },
  exp(args, nd) { return dbl(Math.exp(numArg(this, un(args), 0, nd, 'exp'))); },
  log(args, nd) { return dbl(Math.log(numArg(this, un(args), 0, nd, 'log'))); },
  log10(args, nd) { return dbl(Math.log10(numArg(this, un(args), 0, nd, 'log10'))); },
  log2(args, nd) { return dbl(Math.log2(numArg(this, un(args), 0, nd, 'log2'))); },
  sin(args, nd) { return dbl(Math.sin(numArg(this, un(args), 0, nd, 'sin'))); },
  cos(args, nd) { return dbl(Math.cos(numArg(this, un(args), 0, nd, 'cos'))); },
  tan(args, nd) { return dbl(Math.tan(numArg(this, un(args), 0, nd, 'tan'))); },
  atan(args, nd) { return dbl(Math.atan(numArg(this, un(args), 0, nd, 'atan'))); },
  atan2(args, nd) { const a = un(args); return dbl(Math.atan2(numArg(this, a, 0, nd, 'atan2'), numArg(this, a, 1, nd, 'atan2'))); },
  hypot(args, nd) { const a = un(args); return dbl(Math.hypot(numArg(this, a, 0, nd, 'hypot'), numArg(this, a, 1, nd, 'hypot'))); },
  floor(args, nd) { return dbl(Math.floor(numArg(this, un(args), 0, nd, 'floor'))); },
  ceil(args, nd) { return dbl(Math.ceil(numArg(this, un(args), 0, nd, 'ceil'))); },
  trunc(args, nd) { return dbl(Math.trunc(numArg(this, un(args), 0, nd, 'trunc'))); },
  round(args, nd) { const x = numArg(this, un(args), 0, nd, 'round'); return dbl(Math.sign(x) * Math.round(Math.abs(x))); },
  lround(args, nd) { const x = numArg(this, un(args), 0, nd, 'lround'); return mk('int', Math.sign(x) * Math.round(Math.abs(x))); },
  fmod(args, nd) { const a = un(args); return dbl(numArg(this, a, 0, nd, 'fmod') % numArg(this, a, 1, nd, 'fmod')); },
  isnan(args, nd) { return Number.isNaN(numArg(this, un(args), 0, nd, 'isnan')); },
  isinf(args, nd) { const x = numArg(this, un(args), 0, nd, 'isinf'); return x === Infinity || x === -Infinity; },
  rand(args, nd) { // rand() z MSVC (LCG), srand(seed)
    const st = this.crand || (this.crand = { s: 1 }); st.s = (Math.imul(st.s, 214013) + 2531011) >>> 0; return mk('int', (st.s >>> 16) & 0x7fff);
  },
  srand(args, nd) { const a = un(args); (this.crand || (this.crand = { s: 1 })).s = Number(BigInt.asUintN(32, BigInt(Math.trunc(cn(a[0]))))); },
  time(args, nd) { return mk('long', Math.floor(Date.now() / 1000)); },
  // ----- <string> -----
  to_string(args, nd) { const a = un(args); need(this, a, 1, 1, 'to_string', nd); const x = a[0]; if (!(x instanceof N) && typeof x !== 'boolean') this.err('C2665', `'std::to_string': no overloaded function could convert all the argument types`, nd); if (x instanceof N && (x.t === 'double' || x.t === 'float')) return CS.cfmt.fmtFixed(x.v, 6); return String(cn(x)); },
  to_wstring(args, nd) { return F.to_string.call(this, args, nd); },
  stoi(args, nd) { return parseIntC(this, un(args), nd, 'stoi', 'int'); },
  stol(args, nd) { return parseIntC(this, un(args), nd, 'stol', 'int'); },
  stoll(args, nd) { return parseIntC(this, un(args), nd, 'stoll', 'long'); },
  stod(args, nd) { const s = un(args)[0]; const m = /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s); if (!m) this.cthrow('invalid_argument', 'invalid stod argument', nd); return dbl(Number(m[0])); },
  stof(args, nd) { const s = un(args)[0]; const m = /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s); if (!m) this.cthrow('invalid_argument', 'invalid stof argument', nd); return mk('float', Number(m[0])); },
  getline(args, nd) { if (args.length < 2) this.err('C2660', "'std::getline': function does not take 1 arguments", nd); const s = args[0] instanceof Ref ? args[0].get() : args[0]; if (!(s instanceof CStream)) this.err('C2784', "'std::getline': could not deduce template argument for 'std::basic_istream' from '" + this.ctypeOf(s) + "'", nd); if (!(args[1] instanceof Ref)) this.err('C2665', "'std::getline': cannot bind argument 2", nd); const d = args[2] ? String.fromCharCode(cn(args[2] instanceof Ref ? args[2].get() : args[2])) : '\n'; return this.cgetline(s, args[1], d); },
  // ----- <cctype> -----
  toupper(args, nd) { const c = cn(un(args)[0]); return mk('int', c >= 97 && c <= 122 ? c - 32 : c); },
  tolower(args, nd) { const c = cn(un(args)[0]); return mk('int', c >= 65 && c <= 90 ? c + 32 : c); },
  isdigit(args, nd) { const c = cn(un(args)[0]); return mk('int', c >= 48 && c <= 57 ? 4 : 0); },
  isalpha(args, nd) { const c = cn(un(args)[0]); return mk('int', (c >= 65 && c <= 90) ? 1 : (c >= 97 && c <= 122) ? 2 : 0); },
  isupper(args, nd) { const c = cn(un(args)[0]); return mk('int', c >= 65 && c <= 90 ? 1 : 0); },
  islower(args, nd) { const c = cn(un(args)[0]); return mk('int', c >= 97 && c <= 122 ? 2 : 0); },
  isspace(args, nd) { const c = cn(un(args)[0]); return mk('int', c === 32 || (c >= 9 && c <= 13) ? 8 : 0); },
  isalnum(args, nd) { const c = cn(un(args)[0]); return mk('int', (c >= 48 && c <= 57) ? 4 : (c >= 65 && c <= 90) ? 1 : (c >= 97 && c <= 122) ? 2 : 0); },
  ispunct(args, nd) { const c = cn(un(args)[0]); return mk('int', (c >= 33 && c <= 47) || (c >= 58 && c <= 64) || (c >= 91 && c <= 96) || (c >= 123 && c <= 126) ? 16 : 0); },
  // ----- <iomanip> -----
  setprecision(args, nd) { return new Manip('setprecision', cn(un(args)[0])); },
  setw(args, nd) { return new Manip('setw', cn(un(args)[0])); },
  setfill(args, nd) { return new Manip('setfill', String.fromCharCode(cn(un(args)[0]))); },
  // ----- <utility> / <tuple> -----
  make_pair(args, nd) { const a = un(args); need(this, a, 2, 2, 'make_pair', nd); return new CPair(this.cloneV(a[0]), this.cloneV(a[1])); },
  make_tuple(args, nd) { return new Tup(un(args).map(x => this.cloneV(x))); },
};
function parseIntC(it, a, nd, name, t) {
  const s = a[0]; if (!S(s)) it.err('C2664', `'int std::${name}(const std::string &,size_t *,int)': cannot convert argument 1 from '${it.ctypeOf(s)}' to 'const std::string &'`, nd);
  const base = a.length > 2 ? cn(a[2]) : 10;
  const m = (base === 16 ? /^\s*[+-]?(0[xX])?[0-9a-fA-F]+/ : base === 2 ? /^\s*[+-]?[01]+/ : /^\s*[+-]?\d+/).exec(s);
  if (!m) it.cthrow('invalid_argument', `invalid ${name} argument`, nd);
  const v = parseInt(m[0], base);
  if (t === 'int' && (v > 2147483647 || v < -2147483648)) it.cthrow('out_of_range', `${name} argument out of range`, nd);
  return t === 'long' ? mk('long', BigInt(m[0].trim().replace(/^\+/, ''))) : mk('int', v);
}
CS.CPPFN = F;
// max(a, b) wymaga argumentów tego samego typu (szablon)
CS.Interp.prototype.ctypeSame = function (a, nd, name) {
  const t = v => (v instanceof N ? v.t : S(v) ? 'string' : typeof v);
  if (a[0] instanceof N && a[1] instanceof N && a[0].t !== a[1].t) this.err('C2672', `'std::${name}': no matching overloaded function found (template parameter '_Ty' is ambiguous: could be '${CS.ctn({ n: a[0].t })}' or '${CS.ctn({ n: a[1].t })}')`, nd);
};
})(typeof window !== 'undefined' ? window : globalThis);
