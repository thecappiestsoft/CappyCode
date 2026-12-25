/* ===== CappyJava: biblioteka standardowa Javy na interpreterze CappySharp =====
   Włączana flagą it.java (opts.java). Nadpisuje: formatowanie wartości (5.0, true, [1, 2], {a=1}), metody String/List/Map/Set,
   Math/Integer/Character/Arrays/Collections, Scanner, Random (ten sam algorytm co java.util.Random), LocalDate, wyjątki Javy
   (java.lang.ArithmeticException: / by zero …), System.out.println/printf i String.format. */
(function (G) {
'use strict';
const CS = G.CS;
const { N, Obj, Arr, Coll, EnumVal, KVP, Fn, MRef, TypeObj, TypeVal, Ref, CsThrow, Interp, mk, I, num, BObj, EXC } = CS;
const P = Interp.prototype;
// Metody nadpisywane przez ten plik działają tylko w trybie it.java – inne języki (C#, C++) w tej samej stronie
// muszą dostać oryginał. Bez tego np. string.Substring w C# przestawał działać po załadowaniu silnika.
const __ORIG_JAVA = {}; Object.getOwnPropertyNames(P).forEach(k => { __ORIG_JAVA[k] = P[k]; });
const NOPE = Interp.NOPE;
const S = v => typeof v === 'string';

/* ---------- wyjątki Javy ---------- */
const JEXC = {};
const JPKG = {};
function defJ(name, base, pkg) {
  const B = base ? JEXC[base] : null;
  const C = { name, native: true, ns: pkg || 'java.lang', base: B, kind: 'class', fields: new Map(), props: new Map(), methods: new Map(), ctors: [], ops: new Map(), ifaces: [], sv: {}, sinit: true, java: true,
    nget: { Message: o => o.f.Message },
    nctor(o, args) {
      const a = args.map(x => (x instanceof Ref ? x.get() : x));
      if (a[0] instanceof Obj) { o.f.InnerException = a[0]; o.f.Message = this.jstr(a[0]); return; }
      o.f.Message = a[0] === undefined || a[0] === null ? null : this.jstr(a[0]);
      o.f.InnerException = a[1] instanceof Obj ? a[1] : null;
    },
    nativeToString(o) { return jExToString(this, o); } };
  JEXC[name] = C; return C;
}
defJ('Throwable'); defJ('Exception', 'Throwable'); defJ('Error', 'Throwable'); defJ('RuntimeException', 'Exception');
['IllegalArgumentException', 'IllegalStateException', 'ArithmeticException', 'NullPointerException', 'IndexOutOfBoundsException', 'UnsupportedOperationException', 'ClassCastException'].forEach(n => defJ(n, 'RuntimeException'));
defJ('NumberFormatException', 'IllegalArgumentException'); defJ('ArrayIndexOutOfBoundsException', 'IndexOutOfBoundsException'); defJ('StringIndexOutOfBoundsException', 'IndexOutOfBoundsException');
defJ('NoSuchElementException', 'RuntimeException', 'java.util'); defJ('InputMismatchException', 'NoSuchElementException', 'java.util'); defJ('ConcurrentModificationException', 'RuntimeException', 'java.util');
defJ('DateTimeException', 'RuntimeException', 'java.time'); defJ('IOException', 'Exception', 'java.io'); defJ('StackOverflowError', 'Error'); defJ('AssertionError', 'Error');
defJ('AssertionFailedError', 'AssertionError', 'org.opentest4j');
CS.JEXC = JEXC;
function fqcn(it, o) {
  let c = o.cls; if (c.native) return (c.ns ? c.ns + '.' : '') + c.name;
  const ns = c.decl && c.decl.ns; return (ns ? ns + '.' : '') + c.name;
}
function jExToString(it, o) { const m = o.f.Message; return fqcn(it, o) + (m === null || m === undefined ? '' : ': ' + m); }
CS.jfqcn = fqcn;
// wyjątki rzucane przez CappySharp -> odpowiedniki z Javy
function mapEx(name, msg, info) {
  switch (name) {
    case 'DivideByZeroException': return ['ArithmeticException', '/ by zero'];
    case 'IndexOutOfRangeException': return info && info.str ? ['StringIndexOutOfBoundsException', `Index ${info.index} out of bounds for length ${info.length}`] : ['ArrayIndexOutOfBoundsException', info ? `Index ${info.index} out of bounds for length ${info.length}` : msg];
    case 'NullReferenceException': return ['NullPointerException', msg && /^Cannot /.test(msg) ? msg : null];
    case 'FormatException': return ['NumberFormatException', msg];
    case 'InvalidCastException': return ['ClassCastException', msg];
    case 'InvalidOperationException': return ['NoSuchElementException', null];
    case 'ArgumentOutOfRangeException': return ['IndexOutOfBoundsException', msg];
    case 'StackOverflowException': return ['StackOverflowError', null];
    case 'KeyNotFoundException': return ['NoSuchElementException', null];
    case 'OverflowException': return ['ArithmeticException', 'integer overflow'];
    case 'ArgumentNullException': return ['NullPointerException', null];
    case 'ArgumentException': return ['IllegalArgumentException', msg];
  }
  return JEXC[name] ? [name, msg] : ['RuntimeException', msg];
}

/* ---------- formatowanie wartości jak w Javie ---------- */
function jdouble(v, isFloat) {
  if (Number.isNaN(v)) return 'NaN';
  if (v === Infinity) return 'Infinity'; if (v === -Infinity) return '-Infinity';
  if (v === 0) return Object.is(v, -0) ? '-0.0' : '0.0';
  let s;
  if (isFloat) { for (let p = 1; p <= 9; p++) { const t = Number(v.toPrecision(p)); if (Math.fround(t) === v) { s = String(t); break; } } if (!s) s = String(v); }
  else s = String(v);
  const a = Math.abs(v);
  if (a >= 1e-3 && a < 1e7) {
    if (/e/.test(s)) s = Number(s).toFixed(20).replace(/0+$/, '');
    if (!s.includes('.')) s += '.0';
    return s;
  }
  // notacja naukowa: 1.0E7, 1.234E-5
  let [m, e] = Number(s).toExponential().split('e');
  if (isFloat) { const t = Number(s); for (let p = 1; p <= 9; p++) { const x = t.toExponential(p - 1); if (Math.fround(Number(x)) === v) { [m, e] = x.split('e'); break; } } }
  if (!m.includes('.')) m += '.0';
  return m + 'E' + Number(e);
}
P.jstr = function (v) {
  if (v instanceof Ref) v = v.get();
  if (v === null || v === undefined) return 'null';
  if (S(v)) return v;
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (v instanceof N) {
    if (v.t === 'char') return String.fromCharCode(v.v);
    if (v.t === 'double') return jdouble(v.v, false);
    if (v.t === 'float') return jdouble(v.v, true);
    return String(v.v);
  }
  if (v instanceof EnumVal) { const m = v.e.members.find(x => x.v === v.v); return m ? m.name : String(v.v); }
  if (v instanceof Coll) {
    if (v.kind === 'Dictionary') return '{' + this.jentries(v).map(([k, x]) => this.jstr(k) + '=' + this.jstr(x)).join(', ') + '}';
    return '[' + this.jitems(v).map(x => this.jstr(x)).join(', ') + ']';
  }
  if (v instanceof KVP) return this.jstr(v.Key) + '=' + this.jstr(v.Value);
  if (v instanceof Arr) return '[' + ({ int: 'I', double: 'D', char: 'C', bool: 'Z', long: 'J', string: 'Ljava.lang.String;' }[v.el && v.el.n] || 'Ljava.lang.Object;') + '@' + (0x1b6d3586 + v.id).toString(16);
  if (v instanceof BObj) return this.jbobjStr(v);
  if (v instanceof Obj) {
    const ts = this.findMethod(v.cls, 'toString', 0); if (ts) return this.jstr(this.invokeVirtual(ts, v, [], null, false));
    let c = v.cls; while (c) { if (c.java) return jExToString(this, v); c = c.base; }
    return fqcn(this, v) + '@' + (0x4554617c + v.id).toString(16);
  }
  if (v instanceof Fn || v instanceof MRef) return 'Lambda$' + (v.id || 1) + '@' + (0x74a14482 + (v.id || 0)).toString(16);
  if (v instanceof TypeObj) return 'class ' + (v.cls && v.cls.native ? fqcn(this, { cls: v.cls }) : v.ty.n);
  return String(v);
};
// kolejność elementów HashMap/HashSet jak w Javie (kubełki wg hashCode), TreeMap – posortowana
function jhash(it, k) {
  if (S(k)) { let h = 0; for (let i = 0; i < k.length; i++) h = (Math.imul(h, 31) + k.charCodeAt(i)) | 0; return h; }
  if (k instanceof N) { if (k.t === 'double') { const b = new DataView(new ArrayBuffer(8)); b.setFloat64(0, k.v); return (b.getInt32(0) ^ b.getInt32(4)) | 0; } if (typeof k.v === 'bigint') return Number(BigInt.asIntN(32, k.v ^ (k.v >> 32n))); return k.v | 0; }
  if (typeof k === 'boolean') return k ? 1231 : 1237;
  if (k instanceof EnumVal) return k.v * 31 + 7;
  if (k instanceof Obj) { const hm = it.findMethod(k.cls, 'hashCode', 0); if (hm) return num(it.invoke(hm, k, [], null)) | 0; return (0x4554617c + k.id) | 0; }
  return 0;
}
// kolejność w kubełku: put dopisuje na końcu, merge/compute/computeIfAbsent wstawiają na początek (jak HashMap w JDK)
function hashOrder(it, entries, keyOf, ordOf) {
  let cap = 16; while (entries.length > cap * 0.75) cap *= 2;
  return entries.map((e, i) => { const h = jhash(it, keyOf(e)); return { e, i: ordOf ? ordOf(e, i) : i, b: (h ^ (h >>> 16)) & (cap - 1) }; }).sort((a, b) => a.b - b.b || a.i - b.i).map(x => x.e);
}
P.jentries = function (c) {
  const e = [...c.m.entries()];
  if (c.sorted) return e.map(x => x[1]).sort((x, y) => this.jcmp(x[0], y[0]));
  if (c.linked) return e.map(x => x[1]);
  const ord = c.ord;
  return hashOrder(this, e, x => x[1][0], ord ? (x, i) => (ord.has(x[0]) ? ord.get(x[0]) : i) : null).map(x => x[1]);
};
const setOrd = (c, k, head) => { if (!c.ord) { c.ord = new Map(); c.seq = 0; let i = 0; for (const kk of c.m.keys()) if (kk !== k) c.ord.set(kk, i++); c.seq = i; } c.seq++; c.ord.set(k, head ? -c.seq : c.seq); };
P.jitems = function (c) {
  if (c.kind === 'HashSet') { const e = [...c.m.values()]; if (c.sorted) return e.sort((x, y) => this.jcmp(x, y)); if (c.linked) return e; return hashOrder(this, e, x => x); }
  if (c.kind === 'Dictionary') return this.jentries(c).map(([k, v]) => new KVP(k, v));
  return c.a.slice();
};
P.jcmp = function (a, b) {
  if (S(a) && S(b)) { const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) if (a.charCodeAt(i) !== b.charCodeAt(i)) return a.charCodeAt(i) - b.charCodeAt(i); return a.length - b.length; }
  if (a instanceof Obj) { const m = this.findMethod(a.cls, 'compareTo', 1); if (m) return num(this.invoke(m, a, [b], null)); }
  return this.cmp(a, b);
};
P.jeq = function (a, b) {
  if (a instanceof Ref) a = a.get(); if (b instanceof Ref) b = b.get();
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  if (a instanceof N && b instanceof N) { if ((a.t === 'char') !== (b.t === 'char')) return false; const fa = a.t === 'double' || a.t === 'float', fb = b.t === 'double' || b.t === 'float'; if (fa !== fb) return false; return typeof a.v === 'bigint' || typeof b.v === 'bigint' ? BigInt(a.v) === BigInt(b.v) : a.v === b.v; }
  if (a instanceof Coll && b instanceof Coll) {
    if (a.kind === 'Dictionary' || b.kind === 'Dictionary') { if (a.kind !== b.kind || a.m.size !== b.m.size) return false; for (const [k, kv] of a.m) { const o = b.m.get(k); if (!o || !this.jeq(kv[1], o[1])) return false; } return true; }
    if (a.kind === 'HashSet' || b.kind === 'HashSet') { if (a.kind !== b.kind || a.m.size !== b.m.size) return false; for (const k of a.m.keys()) if (!b.m.has(k)) return false; return true; }
    if (a.a.length !== b.a.length) return false; return a.a.every((x, i) => this.jeq(x, b.a[i]));
  }
  if (a instanceof KVP && b instanceof KVP) return this.jeq(a.Key, b.Key) && this.jeq(a.Value, b.Value);
  if (a instanceof BObj && b instanceof BObj) return a.kind === b.kind && this.jbobjEq(a, b);
  if (a instanceof Obj && !a.cls.native) { const m = this.findMethod(a.cls, 'equals', 1); if (m) return !!this.invokeVirtual(m, a, [b], null, false); }
  return a === b;
};
// klucz do Map/Set: equals/hashCode z Javy (rekordy wartości, obiekty z equals)
P.jkey = function (v, nd) {
  if (v instanceof Obj && !v.cls.native && this.findMethod(v.cls, 'equals', 1)) {
    const h = jhash(this, v); return 'J' + h;
  }
  if (v === null) return 'null';
  return this.key(v, nd);
};

/* ---------- formatowanie printf / String.format ---------- */
P.jformat = function (fmt, args, nd) {
  let ai = 0;
  return String(fmt).replace(/%(-)?(0)?(,)?(\d+)?(?:\.(\d+))?([dfsScxXbBne%])/g, (m, left, zero, comma, width, prec, conv) => {
    if (conv === '%') return '%'; if (conv === 'n') return '\n';
    if (ai >= args.length) this.jthrow('MissingFormatArgumentException', `Format specifier '${m}'`, nd);
    let v = args[ai++]; if (v instanceof Ref) v = v.get();
    let s;
    switch (conv) {
      case 'd': if (!(v instanceof N) || v.t === 'double' || v.t === 'float') this.jthrow('IllegalFormatConversionException', `d != ${this.jtypeName(v)}`, nd); s = String(v.v); if (comma) s = s.replace(/\B(?=(\d{3})+(?!\d))/g, ','); break;
      case 'f': if (!(v instanceof N) || (v.t !== 'double' && v.t !== 'float')) this.jthrow('IllegalFormatConversionException', `f != ${this.jtypeName(v)}`, nd); s = jfixed(num(v), prec === undefined ? 6 : +prec); if (comma) { const [ip, fp] = s.split('.'); s = ip.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (fp !== undefined ? '.' + fp : ''); } break;
      case 'e': s = num(v).toExponential(prec === undefined ? 6 : +prec).replace(/e([+-])(\d)$/, 'e$10$2'); break;
      case 's': case 'S': s = this.jstr(v); if (prec !== undefined) s = s.slice(0, +prec); if (conv === 'S') s = s.toUpperCase(); break;
      case 'c': s = v instanceof N ? String.fromCharCode(v.v) : this.jstr(v); break;
      case 'x': case 'X': s = (num(v) >>> 0).toString(16); if (conv === 'X') s = s.toUpperCase(); break;
      case 'b': case 'B': s = v === null ? 'false' : typeof v === 'boolean' ? String(v) : 'true'; break;
    }
    if (width && s.length < +width) s = left ? s.padEnd(+width) : (zero ? (s[0] === '-' ? '-' + s.slice(1).padStart(+width - 1, '0') : s.padStart(+width, '0')) : s.padStart(+width));
    return s;
  });
};
// Java: HALF_UP na wartości dziesiętnej liczby double
function jfixed(v, p) {
  if (!Number.isFinite(v)) return v > 0 ? 'Infinity' : v < 0 ? '-Infinity' : 'NaN';
  const neg = v < 0 || Object.is(v, -0); let a = Math.abs(v);
  // dokładna reprezentacja dziesiętna liczby double
  // Java (Formatter) zaokrągla HALF_UP najkrótszy zapis dziesiętny liczby (jak Double.toString), np. 2.675 -> 2.68
  let s = String(a); if (/e/.test(s)) s = a.toFixed(Math.min(100, p + 25)); let [ip, fp] = s.split('.'); fp = (fp || '').padEnd(p + 1, '0');
  let keep = ip + fp.slice(0, p); const nextD = +fp[p];
  let digits = keep.split('').map(Number);
  if (nextD >= 5) { let k = digits.length - 1; while (k >= 0) { if (digits[k] === 9) { digits[k] = 0; k--; } else { digits[k]++; break; } } if (k < 0) digits.unshift(1); }
  const str = digits.join(''); const il = str.length - p;
  const res = p ? str.slice(0, il) + '.' + str.slice(il) : str;
  return (neg && /[1-9]/.test(res) ? '-' : '') + res;
}
CS.jfixed = jfixed;
P.jtypeName = function (v) {
  if (v === null) return 'null'; if (S(v)) return 'java.lang.String'; if (typeof v === 'boolean') return 'java.lang.Boolean';
  if (v instanceof N) return 'java.lang.' + ({ int: 'Integer', long: 'Long', double: 'Double', float: 'Float', char: 'Character', short: 'Short', sbyte: 'Byte' }[v.t] || v.t);
  if (v instanceof Obj) return fqcn(this, v); if (v instanceof Coll) return 'java.util.' + ({ List: 'ArrayList', Dictionary: 'HashMap', HashSet: 'HashSet' }[v.kind] || v.kind);
  return this.typeOf(v);
};
P.jthrow = function (name, msg, nd) {
  if (!JEXC[name]) defJ(name, 'IllegalArgumentException', 'java.util');
  const o = new Obj(JEXC[name]); o.f.Message = msg; o.f.InnerException = null;
  const t = new CsThrow(o, nd ? nd.line : this.line); if (nd && nd.file) t.file = nd.file; throw t;
};

/* ---------- java.util.Random (LCG 48-bit, identyczny z Javą) ---------- */
const MULT = 0x5DEECE66Dn, ADD = 0xBn, MASK = (1n << 48n) - 1n;
function jrandom(seed) { const r = { seed: (BigInt.asIntN(64, BigInt(seed)) ^ MULT) & MASK }; return r; }
function jnext(r, bits) { r.seed = (r.seed * MULT + ADD) & MASK; return Number(BigInt.asIntN(32, r.seed >> BigInt(48 - bits))); }
function jnextInt(r, bound) {
  if (bound === undefined) return jnext(r, 32);
  let rr = jnext(r, 31); const m = bound - 1;
  if ((bound & m) === 0) return Number((BigInt(bound) * BigInt(rr)) >> 31n);
  for (let u = rr; u - (rr = u % bound) + m < 0 || u - (rr = u % bound) + m > 2147483647; u = jnext(r, 31));
  return rr;
}
function jnextIntFix(r, bound) { // dokładnie: for (int u = r; u - (r = u % bound) + m < 0; u = next(31))
  let u = jnext(r, 31); const m = bound - 1;
  if ((bound & m) === 0) return Number((BigInt(bound) * BigInt(u)) >> 31n);
  let res = u % bound; while (((u - res + m) | 0) < 0) { u = jnext(r, 31); res = u % bound; } return res;
}
function jnextDouble(r) { return Number((BigInt(jnext(r, 26)) << 27n) + BigInt(jnext(r, 27))) * 2 ** -53; }
CS.jrandom = { make: jrandom, nextInt: jnextIntFix, nextDouble: jnextDouble, next: jnext };
let seedUniq = 8682522807148012n;
function freshSeed() { seedUniq = BigInt.asIntN(64, seedUniq * 1181783497276652981n); return seedUniq ^ BigInt(Date.now()) * 1000000n ^ BigInt(Math.floor(Math.random() * 2 ** 40)); }

/* ---------- java.time.LocalDate ---------- */
const DOW = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
const JDOW = { name: 'DayOfWeek', kind: 'enum', members: DOW.map((n, k) => ({ name: n, v: k + 1 })), byName: new Map(DOW.map((n, k) => [n, k + 1])), builtin: true };
const JCHRONO = { name: 'ChronoUnit', kind: 'enum', members: ['DAYS', 'WEEKS', 'MONTHS', 'YEARS'].map((n, k) => ({ name: n, v: k })), byName: new Map(['DAYS', 'WEEKS', 'MONTHS', 'YEARS'].map((n, k) => [n, k])), builtin: true };
const leap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const dim = (y, m) => [31, leap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
const epochDay = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 864e5);
const fromEpoch = e => { const x = new Date(e * 864e5); const r = { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate() }; if (r.y < 100) r.y = x.getUTCFullYear(); return r; };
function mkDate(it, y, m, d, nd) {
  if (m < 1 || m > 12) it.jthrow('DateTimeException', `Invalid value for MonthOfYear (valid values 1 - 12): ${m}`, nd);
  if (d < 1 || d > 31) it.jthrow('DateTimeException', `Invalid value for DayOfMonth (valid values 1 - 28/31): ${d}`, nd);
  if (d > dim(y, m)) it.jthrow('DateTimeException', d === 29 ? `Invalid date 'February 29' as '${y}' is not a leap year` : `Invalid date '${['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'][m - 1]} ${d}'`, nd);
  return new BObj('LocalDate', { y, m, d });
}
const plusMonths = (it, o, k) => { const t = o.y * 12 + (o.m - 1) + k; const y = Math.floor(t / 12), m = t - y * 12 + 1; return new BObj('LocalDate', { y, m, d: Math.min(o.d, dim(y, m)) }); };
const ld = o => epochDay(o.y, o.m, o.d);
function period(a, b) { // jak Period.between
  let tm = (b.y * 12 + b.m) - (a.y * 12 + a.m); let days = b.d - a.d;
  if (tm > 0 && days < 0) { tm--; const c = plusMonths(null, a, tm); days = ld(b) - ld(c); }
  else if (tm < 0 && days > 0) { tm++; days -= dim(b.y, b.m); }
  return new BObj('Period', { years: Math.trunc(tm / 12), months: tm % 12, days });
}
P.jbobjStr = function (o) {
  const p2 = x => String(x).padStart(2, '0');
  switch (o.kind) {
    case 'LocalDate': return `${String(o.y).padStart(4, '0')}-${p2(o.m)}-${p2(o.d)}`;
    case 'Period': return (o.years || o.months || o.days) ? 'P' + (o.years ? o.years + 'Y' : '') + (o.months ? o.months + 'M' : '') + (o.days ? o.days + 'D' : '') : 'P0D';
    case 'StringBuilder': return o.s;
    case 'Random': return 'java.util.Random@' + (0x7a81197d).toString(16);
    case 'Scanner': return 'java.util.Scanner';
  }
  return o.kind;
};
P.jbobjEq = function (a, b) { if (a.kind === 'LocalDate') return a.y === b.y && a.m === b.m && a.d === b.d; if (a.kind === 'Period') return a.years === b.years && a.months === b.months && a.days === b.days; if (a.kind === 'StringBuilder') return a === b; return a === b; };

/* ---------- metody instancji ---------- */
const jl = (it, x) => (x === null ? 'null' : it.jstr(x));
P.jcallInst = function (o, n, a, nd, fr) {
  const A = k => a[k];
  const need = (lo, hi = lo) => { if (a.length < lo || a.length > hi) this.jnoMethod(o, n, a, nd); };
  const bad = () => this.jnoMethod(o, n, a, nd);
  const int = k => { const v = A(k); if (!(v instanceof N) || !CS.INTS.has(v.t) && v.t !== 'char') bad(); return num(v); };
  if (o === null || o === undefined) this.throwEx('NullReferenceException', '', nd);
  // String
  if (S(o)) {
    const s = o; const oob = (i, len) => this.jthrow('StringIndexOutOfBoundsException', `Index ${i} out of bounds for length ${len}`, nd);
    switch (n) {
      case 'length': need(0); return I(s.length);
      case 'charAt': { need(1); const i = int(0); if (i < 0 || i >= s.length) oob(i, s.length); return mk('char', s.charCodeAt(i)); }
      case 'substring': { need(1, 2); const b = int(0), e = a.length > 1 ? int(1) : s.length; if (b < 0 || e > s.length || b > e) this.jthrow('StringIndexOutOfBoundsException', a.length > 1 ? `begin ${b}, end ${e}, length ${s.length}` : `begin ${b}, end ${s.length}, length ${s.length}`, nd); return s.slice(b, e); }
      case 'indexOf': case 'lastIndexOf': { need(1, 2); const x = A(0) instanceof N ? String.fromCharCode(num(A(0))) : A(0); if (!S(x)) bad(); const from = a.length > 1 ? int(1) : undefined; return I(n === 'indexOf' ? s.indexOf(x, from) : (from === undefined ? s.lastIndexOf(x) : s.lastIndexOf(x, from))); }
      case 'contains': need(1); if (!S(A(0))) bad(); return s.includes(A(0));
      case 'startsWith': need(1, 2); return a.length > 1 ? s.startsWith(A(0), int(1)) : s.startsWith(A(0));
      case 'endsWith': need(1); return s.endsWith(A(0));
      case 'equals': need(1); return S(A(0)) && A(0) === s;
      case 'equalsIgnoreCase': need(1); return S(A(0)) && A(0).toLowerCase() === s.toLowerCase();
      case 'compareTo': need(1); if (!S(A(0))) bad(); return I(this.jcmp(s, A(0)));
      case 'compareToIgnoreCase': need(1); return I(this.jcmp(s.toLowerCase(), A(0).toLowerCase()));
      case 'toUpperCase': need(0); return s.toUpperCase();
      case 'toLowerCase': need(0); return s.toLowerCase();
      case 'trim': need(0); return s.replace(/^[\x00-\x20]+|[\x00-\x20]+$/g, '');
      case 'strip': need(0); return s.trim();
      case 'isEmpty': need(0); return s.length === 0;
      case 'isBlank': need(0); return s.trim().length === 0;
      case 'split': { need(1, 2); let parts = s.split(new RegExp(A(0), 'u')); if (a.length < 2) { while (parts.length > 1 && parts[parts.length - 1] === '') parts.pop(); if (s === '') parts = ['']; } if (parts.length > 1 && parts[0] === '' && s.length && new RegExp('^(?:' + A(0) + ')', 'u').exec(s) && new RegExp('^(?:' + A(0) + ')', 'u').exec(s)[0] === '') parts.shift(); return new Arr({ n: 'string' }, parts); }
      case 'replace': { need(2); const f = A(0) instanceof N ? String.fromCharCode(num(A(0))) : A(0), t = A(1) instanceof N ? String.fromCharCode(num(A(1))) : A(1); return s.split(f).join(t); }
      case 'replaceAll': need(2); return s.replace(new RegExp(A(0), 'gu'), A(1).replace(/\$(\d)/g, '$$$1'));
      case 'matches': need(1); return new RegExp('^(?:' + A(0) + ')$', 'u').test(s);
      case 'toCharArray': need(0); return new Arr({ n: 'char' }, [...s].map(c => mk('char', c.charCodeAt(0))));
      case 'repeat': need(1); return s.repeat(Math.max(0, int(0)));
      case 'concat': need(1); return s + A(0);
      case 'hashCode': need(0); return I(jhash(this, s));
      case 'toString': case 'intern': need(0); return s;
      case 'chars': need(0); return this.jlist([...s].map(c => I(c.charCodeAt(0))), { n: 'int' });
      case 'isUpperCase': bad();
    }
    bad();
  }
  if (o instanceof N) {
    switch (n) {
      case 'equals': return o.t === (A(0) instanceof N ? A(0).t : '') && this.jeq(o, A(0));
      case 'compareTo': return I(Math.sign(num(o) - num(A(0))));
      case 'intValue': return I(num(o)); case 'doubleValue': return mk('double', num(o)); case 'longValue': return mk('long', BigInt(Math.trunc(num(o))));
      case 'toString': return this.jstr(o); case 'hashCode': return I(jhash(this, o));
    }
    bad();
  }
  if (typeof o === 'boolean') { if (n === 'equals') return A(0) === o; if (n === 'toString') return String(o); bad(); }
  if (o instanceof Arr) { if (n === 'clone') return new Arr(o.el, o.a.slice()); if (n === 'equals') return o === A(0); if (n === 'hashCode') return I(o.id); if (n === 'toString') return this.jstr(o); bad(); }
  if (o instanceof Fn || o instanceof MRef) {
    if (['get', 'apply', 'test', 'accept', 'run', 'applyAsInt', 'applyAsDouble', 'compare', 'execute', 'call'].includes(n)) return this.callDelegate(o, a, nd, n);
    bad();
  }
  if (o instanceof KVP) { if (n === 'getKey') return o.Key; if (n === 'getValue') return o.Value; if (n === 'toString') return this.jstr(o); bad(); }
  if (o instanceof EnumVal) {
    switch (n) {
      case 'name': case 'toString': return this.jstr(o);
      case 'ordinal': return I(o.e.members.findIndex(m => m.v === o.v));
      case 'getValue': return I(o.v);
      case 'equals': return A(0) instanceof EnumVal && A(0).e === o.e && A(0).v === o.v;
      case 'compareTo': return I(o.v - A(0).v);
      case 'between': if (o.e === JCHRONO) { const x = A(0), y = A(1); const k = this.jenumName(o); if (k === 'DAYS') return mk('long', BigInt(ld(y) - ld(x))); if (k === 'WEEKS') return mk('long', BigInt(Math.trunc((ld(y) - ld(x)) / 7))); const p = period(x, y); const mm = p.years * 12 + p.months; return mk('long', BigInt(k === 'MONTHS' ? mm : Math.trunc(mm / 12))); } break;
    }
    bad();
  }
  if (o instanceof Coll) return this.jcoll(o, n, a, nd, fr);
  if (o instanceof BObj) return this.jbobj(o, n, a, nd, fr);
  if (o instanceof Obj) {
    if (o.cls.native || (() => { let c = o.cls; while (c) { if (c.java) return true; c = c.base; } return false; })()) {
      switch (n) {
        case 'getMessage': case 'getLocalizedMessage': return o.f.Message === undefined ? null : o.f.Message;
        case 'getCause': return o.f.InnerException || null;
        case 'toString': return jExToString(this, o);
        case 'printStackTrace': this.write(jExToString(this, o) + '\n'); return;
      }
    }
    switch (n) {
      case 'equals': return o === A(0);
      case 'hashCode': return I((0x4554617c + o.id) | 0);
      case 'toString': return this.jstr(o);
      case 'getClass': return new TypeObj({ n: o.cls.name }, o.cls);
    }
  }
  if (o instanceof TypeObj) { if (n === 'getSimpleName') return o.cls ? o.cls.name : o.ty.n; if (n === 'getName') return o.cls ? fqcn(this, { cls: o.cls }) : o.ty.n; }
  bad();
};
P.jenumName = function (e) { const m = e.e.members.find(x => x.v === e.v); return m ? m.name : ''; };
P.jnoMethod = function (o, n, a, nd) {
  const tn = this.jdeclName(o);
  this.err('JAVA', `cannot find symbol\n  symbol:   method ${n}(${a.map(x => this.jdeclName(x)).join(',')})\n  location: class ${tn}`, nd);
};
P.jdeclName = function (v) {
  if (v === null || v === undefined) return 'Object'; if (S(v)) return 'String'; if (typeof v === 'boolean') return 'boolean';
  if (v instanceof N) return v.t === 'bool' ? 'boolean' : v.t; if (v instanceof Arr) return this.jdeclName(v.a[0]) + '[]';
  if (v instanceof Coll) return ({ List: 'ArrayList', Dictionary: 'HashMap', HashSet: 'HashSet' }[v.kind] || v.kind);
  if (v instanceof BObj) return v.kind; if (v instanceof Obj) return v.cls.name; if (v instanceof EnumVal) return v.e.name; return 'Object';
};
P.jlist = function (items, el) { const c = new Coll('List', [el || this.elType(items)]); c.a = items; return c; };
const immutable = (it, c, nd) => { if (c.immutable) it.jthrow('UnsupportedOperationException', null, nd); };
P.jcoll = function (o, n, a, nd, fr) {
  const A = k => a[k];
  const bad = () => this.jnoMethod(o, n, a, nd);
  const isIdx = v => v instanceof N && (v.t === 'int' || v.t === 'short' || v.t === 'sbyte' || v.t === 'char') && !v.boxed;
  const ioob = (i, len) => this.jthrow('IndexOutOfBoundsException', `Index ${i} out of bounds for length ${len}`, nd);
  const call = (f, args) => this.callDelegate(f, args, nd);
  const touch = () => { o.ver++; };
  if (o.kind === 'List') {
    const L = o.a;
    switch (n) {
      case 'add': case 'addLast': case 'offer': case 'offerLast':
        immutable(this, o, nd);
        if (a.length === 2 && n === 'add') { const i = num(A(0)); if (i < 0 || i > L.length) ioob(i, L.length); L.splice(i, 0, A(1)); touch(); return; }
        L.push(A(0)); touch(); return n === 'addLast' ? undefined : true;
      case 'addFirst': case 'offerFirst': case 'push': immutable(this, o, nd); L.unshift(A(0)); touch(); return;
      case 'get': { const i = num(A(0)); if (i < 0 || i >= L.length) { if (o.listOf && (L.length === 1 || L.length === 2)) this.jthrow('IndexOutOfBoundsException', `Index: ${i} Size: ${L.length}`, nd); if (o.listOf) this.jthrow('ArrayIndexOutOfBoundsException', `Index ${i} out of bounds for length ${L.length}`, nd); ioob(i, L.length); } return L[i]; }
      case 'set': { immutable(this, o, nd); const i = num(A(0)); if (i < 0 || i >= L.length) ioob(i, L.length); const old = L[i]; L[i] = A(1); return old; }
      case 'getFirst': case 'element': if (!L.length) this.jthrow('NoSuchElementException', null, nd); return L[0];
      case 'getLast': if (!L.length) this.jthrow('NoSuchElementException', null, nd); return L[L.length - 1];
      case 'peek': case 'peekFirst': return L.length ? L[0] : null;
      case 'peekLast': return L.length ? L[L.length - 1] : null;
      case 'poll': case 'pollFirst': if (!L.length) return null; touch(); return L.shift();
      case 'pollLast': if (!L.length) return null; touch(); return L.pop();
      case 'pop': case 'removeFirst': if (!L.length) this.jthrow('NoSuchElementException', null, nd); touch(); return L.shift();
      case 'removeLast': if (!L.length) this.jthrow('NoSuchElementException', null, nd); touch(); return L.pop();
      case 'remove': {
        immutable(this, o, nd);
        if (!a.length) { if (!L.length) this.jthrow('NoSuchElementException', null, nd); touch(); return L.shift(); }
        if (isIdx(A(0))) { const i = num(A(0)); if (i < 0 || i >= L.length) ioob(i, L.length); touch(); return L.splice(i, 1)[0]; }
        const k = L.findIndex(x => this.jeq(x, A(0))); if (k < 0) return false; L.splice(k, 1); touch(); return true;
      }
      case 'size': return I(L.length);
      case 'isEmpty': return L.length === 0;
      case 'contains': return L.some(x => this.jeq(x, A(0)));
      case 'indexOf': return I(L.findIndex(x => this.jeq(x, A(0))));
      case 'lastIndexOf': { for (let k = L.length - 1; k >= 0; k--) if (this.jeq(L[k], A(0))) return I(k); return I(-1); }
      case 'clear': immutable(this, o, nd); L.length = 0; touch(); return;
      case 'addAll': immutable(this, o, nd); for (const x of this.jiter(A(a.length - 1), nd)) L.push(x); touch(); return true;
      case 'removeIf': { immutable(this, o, nd); const before = L.length; const keep = L.filter(x => !call(A(0), [x])); L.length = 0; L.push(...keep); touch(); return keep.length !== before; }
      case 'sort': immutable(this, o, nd); this.jsortArr(L, A(0), nd); touch(); return;
      case 'forEach': for (const x of L.slice()) call(A(0), [x]); return;
      case 'equals': return this.jeq(o, A(0));
      case 'hashCode': { let h = 1; for (const x of L) h = (Math.imul(31, h) + (x === null ? 0 : jhash(this, x))) | 0; return I(h); }
      case 'toString': return this.jstr(o);
      case 'subList': { const b = num(A(0)), e = num(A(1)); if (b < 0 || e > L.length || b > e) ioob(b, L.length); return this.jlist(L.slice(b, e), o.ta[0]); }
      case 'toArray': return new Arr(o.ta[0] || { n: 'object' }, L.slice());
      case 'stream': return this.jlist(L.slice(), o.ta[0]);
      case 'iterator': break;
    }
    return this.jstream(o, n, a, nd, fr) ?? bad();
  }
  if (o.kind === 'Dictionary') {
    const M = o.m; const key = k => this.jkey(k, nd);
    switch (n) {
      case 'put': { immutable(this, o, nd); const k = key(A(0)); const old = M.get(k); M.set(k, [A(0), A(1)]); if (!old && o.ord) setOrd(o, k, false); touch(); return old ? old[1] : null; }
      case 'computeIfAbsent': { const k = key(A(0)); const e = M.get(k); if (e && e[1] !== null) return e[1]; const v = call(A(1), [A(0)]); if (v !== null) { M.set(k, [A(0), v]); if (!e) setOrd(o, k, true); touch(); } return v; }
      case 'get': { const e = M.get(key(A(0))); return e ? e[1] : null; }
      case 'getOrDefault': { const e = M.get(key(A(0))); return e ? e[1] : A(1); }
      case 'containsKey': return M.has(key(A(0)));
      case 'containsValue': return [...M.values()].some(e => this.jeq(e[1], A(0)));
      case 'remove': { immutable(this, o, nd); const k = key(A(0)); const e = M.get(k); if (!e) return null; M.delete(k); if (o.ord) o.ord.delete(k); touch(); return e[1]; }
      case 'putIfAbsent': { const k = key(A(0)); const e = M.get(k); if (e && e[1] !== null) return e[1]; M.set(k, [A(0), A(1)]); if (!e && o.ord) setOrd(o, k, false); touch(); return null; }
      case 'merge': { const k = key(A(0)); const e = M.get(k); const v = e && e[1] !== null ? call(A(2), [e[1], A(1)]) : A(1); if (v === null) M.delete(k); else { M.set(k, [A(0), v]); if (!e) setOrd(o, k, true); } touch(); return v; }
      case 'size': return I(M.size);
      case 'isEmpty': return M.size === 0;
      case 'clear': immutable(this, o, nd); M.clear(); touch(); return;
      case 'keySet': { const c = new Coll('HashSet', [o.ta[0]]); for (const [k, e] of M) c.m.set(k, e[0]); c.sorted = o.sorted; c.view = o; c.order = this.jentries(o).map(e => e[0]); return c; }
      case 'values': return this.jlist(this.jentries(o).map(e => e[1]), o.ta[1]);
      case 'entrySet': return this.jlist(this.jentries(o).map(e => new KVP(e[0], e[1])), { n: 'KeyValuePair' });
      case 'forEach': for (const e of this.jentries(o)) call(A(0), [e[0], e[1]]); return;
      case 'equals': return this.jeq(o, A(0));
      case 'toString': return this.jstr(o);
    }
    bad();
  }
  if (o.kind === 'HashSet') {
    const M = o.m; const key = k => this.jkey(k, nd);
    switch (n) {
      case 'add': { immutable(this, o, nd); const k = key(A(0)); if (M.has(k)) return false; M.set(k, A(0)); touch(); return true; }
      case 'remove': { immutable(this, o, nd); const k = key(A(0)); const had = M.delete(k); if (had) touch(); return had; }
      case 'contains': return M.has(key(A(0)));
      case 'size': return I(M.size);
      case 'isEmpty': return M.size === 0;
      case 'clear': immutable(this, o, nd); M.clear(); touch(); return;
      case 'addAll': { immutable(this, o, nd); let ch = false; for (const x of this.jiter(A(0), nd)) { const k = key(x); if (!M.has(k)) { M.set(k, x); ch = true; } } touch(); return ch; }
      case 'retainAll': { immutable(this, o, nd); const other = new Set([...this.jiter(A(0), nd)].map(key)); let ch = false; for (const k of [...M.keys()]) if (!other.has(k)) { M.delete(k); ch = true; } touch(); return ch; }
      case 'removeAll': { immutable(this, o, nd); let ch = false; for (const x of this.jiter(A(0), nd)) if (M.delete(key(x))) ch = true; touch(); return ch; }
      case 'containsAll': return [...this.jiter(A(0), nd)].every(x => M.has(key(x)));
      case 'equals': return this.jeq(o, A(0));
      case 'toString': return this.jstr(o);
      case 'stream': return this.jlist(this.jitems(o), o.ta[0]);
      case 'forEach': for (const x of this.jitems(o)) call(A(0), [x]); return;
    }
    bad();
  }
  bad();
};
// proste strumienie (stream().filter/map/sum/count/collect)
P.jstream = function (o, n, a, nd) {
  const L = o.a; const call = (f, args) => this.callDelegate(f, args, nd);
  switch (n) {
    case 'filter': return this.jlist(L.filter(x => call(a[0], [x])), o.ta[0]);
    case 'map': case 'mapToInt': case 'mapToDouble': { const r = L.map(x => call(a[0], [x])); return this.jlist(r, this.elType(r)); }
    case 'sum': { let s = 0, d = false; for (const x of L) { s += num(x); if (x.t === 'double') d = true; } return d ? mk('double', s) : I(s); }
    case 'count': return mk('long', BigInt(L.length));
    case 'toList': return Object.assign(this.jlist(L.slice(), o.ta[0]), { immutable: true });
    case 'collect': return this.jlist(L.slice(), o.ta[0]);
    case 'sorted': { const c = L.slice(); this.jsortArr(c, a[0], nd); return this.jlist(c, o.ta[0]); }
    case 'distinct': { const seen = new Set(), r = []; for (const x of L) { const k = this.jkey(x, nd); if (!seen.has(k)) { seen.add(k); r.push(x); } } return this.jlist(r, o.ta[0]); }
    case 'anyMatch': return L.some(x => call(a[0], [x]));
    case 'allMatch': return L.every(x => call(a[0], [x]));
    case 'noneMatch': return !L.some(x => call(a[0], [x]));
  }
  return undefined;
};
P.jsortArr = function (L, cmp, nd) {
  const c = (cmp === null || cmp === undefined) ? (x, y) => this.jcmp(x, y) : (x, y) => num(this.callDelegate(cmp, [x, y], nd));
  // sortowanie stabilne (jak TimSort)
  const idx = L.map((x, i) => [x, i]); idx.sort((p, q) => c(p[0], q[0]) || p[1] - q[1]); for (let i = 0; i < L.length; i++) L[i] = idx[i][0];
};
P.jiter = function (v, nd) { if (v instanceof Coll) return this.jitems(v); if (v instanceof Arr) return v.a; return [...this.iter(v, nd)]; };
P.jbobj = function (o, n, a, nd) {
  const A = k => a[k]; const bad = () => this.jnoMethod(o, n, a, nd);
  switch (o.kind) {
    case 'StringBuilder':
      switch (n) {
        case 'append': o.s += this.jstr(A(0)); return o;
        case 'toString': return o.s;
        case 'length': return I(o.s.length);
        case 'reverse': o.s = [...o.s].reverse().join(''); return o;
        case 'charAt': { const i = num(A(0)); if (i < 0 || i >= o.s.length) this.jthrow('StringIndexOutOfBoundsException', `index ${i},length ${o.s.length}`, nd); return mk('char', o.s.charCodeAt(i)); }
        case 'insert': { const i = num(A(0)); o.s = o.s.slice(0, i) + this.jstr(A(1)) + o.s.slice(i); return o; }
        case 'deleteCharAt': { const i = num(A(0)); if (i < 0 || i >= o.s.length) this.jthrow('StringIndexOutOfBoundsException', `index ${i},length ${o.s.length}`, nd); o.s = o.s.slice(0, i) + o.s.slice(i + 1); return o; }
        case 'setCharAt': { const i = num(A(0)); o.s = o.s.slice(0, i) + String.fromCharCode(num(A(1))) + o.s.slice(i + 1); return; }
        case 'indexOf': return I(o.s.indexOf(A(0)));
        case 'isEmpty': return o.s.length === 0;
      }
      break;
    case 'Random': {
      const r = o.r;
      switch (n) {
        case 'nextInt':
          if (!a.length) return I(jnext(r, 32));
          if (a.length === 1) { const b = num(A(0)); if (b <= 0) this.jthrow('IllegalArgumentException', 'bound must be positive', nd); return I(jnextIntFix(r, b)); }
          { const lo = num(A(0)), hi = num(A(1)); if (lo >= hi) this.jthrow('IllegalArgumentException', 'bound must be greater than origin', nd); const bound = hi - lo; if (bound > 0) return I(lo + jnextIntFix(r, bound)); let x; do { x = jnext(r, 32); } while (x < lo || x >= hi); return I(x); }
        case 'nextDouble': return mk('double', jnextDouble(r));
        case 'nextBoolean': return jnext(r, 1) !== 0;
        case 'setSeed': o.r = jrandom(num(A(0))); return;
      }
      break;
    }
    case 'Scanner': return this.jscanner(o, n, a, nd);
    case 'LocalDate': {
      const ep = ld(o);
      switch (n) {
        case 'getYear': return I(o.y); case 'getMonthValue': return I(o.m); case 'getDayOfMonth': return I(o.d);
        case 'getDayOfYear': return I(ep - epochDay(o.y, 1, 1) + 1);
        case 'getDayOfWeek': { const w = ((ep % 7) + 7 + 3) % 7 + 1; return new EnumVal(JDOW, w); }
        case 'isLeapYear': return leap(o.y);
        case 'lengthOfMonth': return I(dim(o.y, o.m));
        case 'lengthOfYear': return I(leap(o.y) ? 366 : 365);
        case 'plusDays': case 'minusDays': { const k = num(A(0)) * (n === 'plusDays' ? 1 : -1); const r = fromEpoch(ep + k); return new BObj('LocalDate', r); }
        case 'plusWeeks': case 'minusWeeks': { const k = num(A(0)) * 7 * (n === 'plusWeeks' ? 1 : -1); return new BObj('LocalDate', fromEpoch(ep + k)); }
        case 'plusMonths': case 'minusMonths': return plusMonths(this, o, num(A(0)) * (n === 'plusMonths' ? 1 : -1));
        case 'plusYears': case 'minusYears': return plusMonths(this, o, 12 * num(A(0)) * (n === 'plusYears' ? 1 : -1));
        case 'isBefore': return ep < ld(A(0)); case 'isAfter': return ep > ld(A(0)); case 'isEqual': case 'equals': return A(0) instanceof BObj && A(0).kind === 'LocalDate' && ep === ld(A(0));
        case 'compareTo': return I(o.y !== A(0).y ? o.y - A(0).y : o.m !== A(0).m ? o.m - A(0).m : o.d - A(0).d);
        case 'toString': return this.jbobjStr(o);
        case 'withDayOfMonth': return mkDate(this, o.y, o.m, num(A(0)), nd);
        case 'hashCode': return I((o.y & 0xFFFFF800) ^ ((o.y << 11) + (o.m << 6) + o.d));
      }
      break;
    }
    case 'Period': switch (n) { case 'getYears': return I(o.years); case 'getMonths': return I(o.months); case 'getDays': return I(o.days); case 'toString': return this.jbobjStr(o); case 'toTotalMonths': return mk('long', BigInt(o.years * 12 + o.months)); } break;
  }
  if (n === 'toString') return this.jstr(o); if (n === 'equals') return this.jeq(o, A(0));
  bad();
};
// Scanner(System.in): nextInt / nextLine / next / nextDouble / hasNext…
P.jscanner = function (o, n, a, nd) {
  const st = o.st;
  const src = st.text;
  const skipWs = () => { while (st.pos < src.length && /\s/.test(src[st.pos])) st.pos++; };
  const echoTo = p => { if (this.opts.echo) { while (st.echoed < p) { const nl = src.indexOf('\n', st.echoed); const end = nl < 0 ? src.length : nl + 1; const f = this.fg; this.fg = 'in'; this.write(src.slice(st.echoed, end) + (nl < 0 ? '\n' : '')); this.fg = f; st.echoed = end; } } };
  const token = () => { skipWs(); if (st.pos >= src.length) this.jthrow('NoSuchElementException', null, nd); const b = st.pos; while (st.pos < src.length && !/\s/.test(src[st.pos])) st.pos++; echoTo(st.pos); return src.slice(b, st.pos); };
  switch (n) {
    case 'nextLine': { if (st.pos >= src.length) this.jthrow('NoSuchElementException', 'No line found', nd); const nl = src.indexOf('\n', st.pos); const end = nl < 0 ? src.length : nl; const line = src.slice(st.pos, end); st.pos = nl < 0 ? src.length : nl + 1; echoTo(st.pos); return line; }
    case 'next': return token();
    case 'nextInt': case 'nextLong': { const save = st.pos; const t = token(); if (!/^[+-]?\d+$/.test(t)) { st.pos = save; this.jthrow('InputMismatchException', `For input string: "${t}"`, nd); } return n === 'nextInt' ? I(+t) : mk('long', BigInt(t)); }
    case 'nextDouble': { const save = st.pos; const t = token(); const v = Number(t.replace(',', '.')); if (t === '' || Number.isNaN(v)) { st.pos = save; this.jthrow('InputMismatchException', `For input string: "${t}"`, nd); } return mk('double', v); }
    case 'hasNextLine': return st.pos < src.length;
    case 'hasNext': { const p = st.pos; skipWs(); const r = st.pos < src.length; st.pos = p; return r; }
    case 'hasNextInt': { const p = st.pos; skipWs(); const b = st.pos; let e = b; while (e < src.length && !/\s/.test(src[e])) e++; st.pos = p; return /^[+-]?\d+$/.test(src.slice(b, e)); }
    case 'close': return;
  }
  this.jnoMethod(o, n, a, nd);
};

/* ---------- metody i pola statyczne ---------- */
P.jstatic = function (tn, n, a, nd, fr, targs) {
  const A = k => a[k]; const bad = () => this.err('JAVA', `cannot find symbol\n  symbol:   method ${n}(${a.map(x => this.jdeclName(x)).join(',')})\n  location: class ${jcls(tn)}`, nd);
  const d = k => num(A(k));
  const nf = s => this.jthrow('NumberFormatException', s === null ? 'Cannot parse null string: null' : `For input string: "${s}"`, nd);
  switch (tn) {
    case 'JavaIO':
      switch (n) {
        case 'println': this.write((a.length ? this.jstr(A(0)) : '') + '\n'); return;
        case 'print': this.write(this.jstr(A(0))); return;
        case 'printf': case 'format': this.write(this.jformat(A(0), a.slice(1), nd)); return;
        case 'currentTimeMillis': return mk('long', BigInt(Date.now()));
        case 'lineSeparator': return '\n';
      }
      break;
    case 'Math':
      switch (n) {
        case 'abs': { const v = A(0); if (v.t === 'int' || v.t === 'long') return mk(v.t, typeof v.v === 'bigint' ? (v.v < 0n ? -v.v : v.v) : Math.abs(v.v)); return mk('double', Math.abs(num(v))); }
        case 'max': case 'min': { const x = A(0), y = A(1); const t = [x.t, y.t].includes('double') ? 'double' : [x.t, y.t].includes('float') ? 'float' : [x.t, y.t].includes('long') ? 'long' : 'int'; const r = n === 'max' ? Math.max(num(x), num(y)) : Math.min(num(x), num(y)); return t === 'long' ? mk('long', BigInt(r)) : mk(t, r); }
        case 'pow': return mk('double', Math.pow(d(0), d(1)));
        case 'sqrt': return mk('double', Math.sqrt(d(0))); case 'cbrt': return mk('double', Math.cbrt(d(0)));
        case 'floor': return mk('double', Math.floor(d(0))); case 'ceil': return mk('double', Math.ceil(d(0)));
        case 'round': { const v = A(0); const r = Math.floor(num(v) + 0.5); return v.t === 'float' ? I(r) : mk('long', BigInt(r)); }
        case 'random': return mk('double', Math.random());
        case 'hypot': return mk('double', Math.hypot(d(0), d(1)));
        case 'log': return mk('double', Math.log(d(0))); case 'log10': return mk('double', Math.log10(d(0))); case 'exp': return mk('double', Math.exp(d(0)));
        case 'sin': return mk('double', Math.sin(d(0))); case 'cos': return mk('double', Math.cos(d(0)));
        case 'floorDiv': return I(Math.floor(d(0) / d(1))); case 'floorMod': return I(((d(0) % d(1)) + d(1)) % d(1));
        case 'signum': return mk('double', Math.sign(d(0)));
      }
      break;
    case 'int': case 'long': case 'short':
      switch (n) {
        case 'parseInt': case 'valueOf': case 'parseLong': {
          const s = A(0); if (s instanceof N) { const r = mk(tn, num(s)); if (n === 'valueOf') r.boxed = true; return r; } if (s === null) nf(null);
          if (!/^[+-]?\d+$/.test(s)) nf(s);
          const b = BigInt(s); if (n !== 'parseLong' && tn === 'int' && (b > 2147483647n || b < -2147483648n)) nf(s);
          if (tn === 'long' || n === 'parseLong') return mk('long', b); const r = I(Number(b)); if (n === 'valueOf') { const q = mk('int', num(r)); q.boxed = true; return q; } return r;
        }
        case 'toString': return this.jstr(A(0));
        case 'compare': return I(Math.sign(d(0) - d(1)));
        case 'sum': return I(d(0) + d(1)); case 'max': return I(Math.max(d(0), d(1))); case 'min': return I(Math.min(d(0), d(1)));
        case 'toBinaryString': return (d(0) >>> 0).toString(2);
      }
      break;
    case 'double': case 'float':
      switch (n) {
        case 'parseDouble': case 'valueOf': case 'parseFloat': { const s = A(0); if (s instanceof N) return mk('double', num(s)); if (s === null) this.jthrow('NullPointerException', null, nd); const t = s.trim(); const v = Number(t); if (t === '' || Number.isNaN(v) && t !== 'NaN' || /^0x/i.test(t)) nf(s); return mk(tn, v); }
        case 'compare': return I(Math.sign(d(0) - d(1)));
        case 'toString': return this.jstr(A(0));
        case 'isNaN': return Number.isNaN(d(0));
      }
      break;
    case 'bool': if (n === 'parseBoolean') return S(A(0)) && A(0).toLowerCase() === 'true'; if (n === 'toString' || n === 'valueOf') return S(A(0)) ? A(0).toLowerCase() === 'true' : String(A(0)); break;
    case 'char': {
      const c = A(0) instanceof N ? String.fromCharCode(num(A(0))) : '';
      switch (n) {
        case 'isDigit': return /\p{Nd}/u.test(c); case 'isLetter': return /\p{L}/u.test(c); case 'isLetterOrDigit': return /[\p{L}\p{Nd}]/u.test(c);
        case 'isUpperCase': return /\p{Lu}/u.test(c); case 'isLowerCase': return /\p{Ll}/u.test(c); case 'isWhitespace': return /\s/.test(c) && c !== ' ';
        case 'toUpperCase': return mk('char', c.toUpperCase().charCodeAt(0)); case 'toLowerCase': return mk('char', c.toLowerCase().charCodeAt(0));
        case 'getNumericValue': return I(/[0-9]/.test(c) ? +c : /[a-z]/i.test(c) ? c.toLowerCase().charCodeAt(0) - 87 : -1);
        case 'toString': case 'valueOf': return c;
      }
      break;
    }
    case 'string':
      switch (n) {
        case 'valueOf': case 'copyValueOf': return A(0) instanceof Arr ? A(0).a.map(x => String.fromCharCode(num(x))).join('') : this.jstr(A(0));
        case 'format': return this.jformat(A(0), a.slice(1), nd);
        case 'join': { const items = a.length === 2 && (A(1) instanceof Coll || A(1) instanceof Arr) ? this.jiter(A(1), nd) : a.slice(1); return items.map(x => this.jstr(x)).join(A(0)); }
      }
      break;
    case 'Arrays':
      switch (n) {
        case 'toString': return A(0) === null ? 'null' : '[' + A(0).a.map(x => this.jstr(x)).join(', ') + ']';
        case 'sort': { const arr = A(0); if (a.length === 3) { const part = arr.a.slice(d(1), d(2)); this.jsortArr(part, null, nd); arr.a.splice(d(1), part.length, ...part); return; } this.jsortArr(arr.a, a[1] || null, nd); return; }
        case 'equals': { const x = A(0), y = A(1); if (x === y) return true; if (!x || !y || x.a.length !== y.a.length) return false; return x.a.every((v, i) => this.jeq(v, y.a[i])); }
        case 'fill': A(0).a.fill(A(1)); return;
        case 'copyOf': { const src = A(0); const len = d(1); const r = src.a.slice(0, len); while (r.length < len) r.push(this.defaultOf(src.el)); return new Arr(src.el, r); }
        case 'copyOfRange': { const src = A(0); return new Arr(src.el, src.a.slice(d(1), d(2))); }
        case 'asList': { const items = a.length === 1 && A(0) instanceof Arr ? A(0).a : a; return Object.assign(this.jlist(items.slice()), { fixed: true }); }
        case 'stream': return this.jlist(A(0).a.slice());
        case 'deepToString': return this.jstr(A(0));
        case 'binarySearch': { const L = A(0).a; let lo = 0, hi = L.length - 1; while (lo <= hi) { const mid = (lo + hi) >>> 1; const c = this.jcmp(L[mid], A(1)); if (c < 0) lo = mid + 1; else if (c > 0) hi = mid - 1; else return I(mid); } return I(-(lo + 1)); }
      }
      break;
    case 'Collections':
      switch (n) {
        case 'sort': immutable(this, A(0), nd); this.jsortArr(A(0).a, a[1] || null, nd); A(0).ver++; return;
        case 'reverse': immutable(this, A(0), nd); A(0).a.reverse(); return;
        case 'max': case 'min': { const L = this.jiter(A(0), nd); if (!L.length) this.jthrow('NoSuchElementException', null, nd); return L.reduce((m, x) => (n === 'max' ? this.jcmp(x, m) > 0 : this.jcmp(x, m) < 0) ? x : m); }
        case 'shuffle': { immutable(this, A(0), nd); const L = A(0).a; const r = a[1] ? a[1].r : jrandom(freshSeed()); for (let i = L.length; i > 1; i--) { const j = jnextIntFix(r, i); [L[i - 1], L[j]] = [L[j], L[i - 1]]; } return; }
        case 'frequency': return I(this.jiter(A(0), nd).filter(x => this.jeq(x, A(1))).length);
        case 'swap': { immutable(this, A(0), nd); const L = A(0).a; const i = d(1), j = d(2); [L[i], L[j]] = [L[j], L[i]]; return; }
        case 'unmodifiableList': case 'unmodifiableSet': case 'unmodifiableMap': { const c = Object.assign(Object.create(Object.getPrototypeOf(A(0))), A(0)); c.immutable = true; return c; }
        case 'emptyList': return Object.assign(this.jlist([], { n: 'object' }), { immutable: true });
      }
      break;
    case 'List': if (n === 'of' || n === 'copyOf') { const items = n === 'copyOf' ? this.jiter(A(0), nd) : a; if (items.some(x => x === null)) this.jthrow('NullPointerException', null, nd); return Object.assign(this.jlist(items.slice(), targs && targs[0]), { immutable: true, listOf: n === 'of' || n === 'copyOf' }); } break;
    case 'HashSet': if (n === 'of' || n === 'copyOf') { const items = n === 'copyOf' ? this.jiter(A(0), nd) : a; const c = new Coll('HashSet', [this.elType(items)]); for (const x of items) { const k = this.jkey(x, nd); if (c.m.has(k) && n === 'of') this.jthrow('IllegalArgumentException', 'duplicate element: ' + this.jstr(x), nd); c.m.set(k, x); } c.immutable = true; return c; } break;
    case 'Dictionary': if (n === 'of') { const c = new Coll('Dictionary', [this.elType(a.filter((_, i) => i % 2 === 0)), this.elType(a.filter((_, i) => i % 2 === 1))]); for (let i = 0; i < a.length; i += 2) c.m.set(this.jkey(a[i], nd), [a[i], a[i + 1]]); c.immutable = true; return c; } break;
    case 'Objects':
      switch (n) {
        case 'equals': return this.jeq(A(0), A(1));
        case 'isNull': return A(0) === null; case 'nonNull': return A(0) !== null;
        case 'requireNonNull': if (A(0) === null) this.jthrow('NullPointerException', a.length > 1 ? A(1) : null, nd); return A(0);
        case 'hash': { let h = 1; for (const x of a) h = (Math.imul(31, h) + (x === null ? 0 : jhash(this, x))) | 0; return I(h); }
        case 'toString': return this.jstr(A(0));
      }
      break;
    case 'LocalDate':
      switch (n) {
        case 'of': return mkDate(this, d(0), A(1) instanceof EnumVal ? A(1).v : d(1), d(2), nd);
        case 'now': { const x = new Date(); return new BObj('LocalDate', { y: x.getFullYear(), m: x.getMonth() + 1, d: x.getDate() }); }
        case 'parse': { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(A(0)); if (!m) this.jthrow('DateTimeParseException', `Text '${A(0)}' could not be parsed at index 0`, nd); return mkDate(this, +m[1], +m[2], +m[3], nd); }
      }
      break;
    case 'Period': if (n === 'between') return period(A(0), A(1)); if (n === 'ofDays') return new BObj('Period', { years: 0, months: 0, days: d(0) }); break;
    case 'Thread': if (n === 'sleep') return; break;
    case 'IEnumerable': if (n === 'of') return this.jlist(a.slice()); if (n === 'range' || n === 'rangeClosed') { const r = []; for (let k = d(0); k < d(1) + (n === 'rangeClosed' ? 1 : 0); k++) r.push(I(k)); return this.jlist(r, { n: 'int' }); } break;
    case 'IntStream': if (n === 'range' || n === 'rangeClosed') { const r = []; for (let k = d(0); k < d(1) + (n === 'rangeClosed' ? 1 : 0); k++) r.push(I(k)); return this.jlist(r, { n: 'int' }); } break;
    case 'Arguments': if (n === 'of' || n === 'arguments') return new Arr({ n: 'object' }, a.slice()); break;
  }
  return NOPE;
};
const jcls = tn => ({ int: 'Integer', long: 'Long', double: 'Double', float: 'Float', char: 'Character', bool: 'Boolean', string: 'String', List: 'List', Dictionary: 'Map', HashSet: 'Set' }[tn] || tn);
P.jstaticField = function (tn, n) {
  switch (tn) {
    case 'Math': if (n === 'PI') return mk('double', Math.PI); if (n === 'E') return mk('double', Math.E); break;
    case 'int': if (n === 'MAX_VALUE') return I(2147483647); if (n === 'MIN_VALUE') return I(-2147483648); break;
    case 'long': if (n === 'MAX_VALUE') return mk('long', 9223372036854775807n); if (n === 'MIN_VALUE') return mk('long', -9223372036854775808n); break;
    case 'double': { const m = { MAX_VALUE: Number.MAX_VALUE, MIN_VALUE: 5e-324, POSITIVE_INFINITY: Infinity, NEGATIVE_INFINITY: -Infinity, NaN: NaN }; if (n in m) return mk('double', m[n]); break; }
    case 'JavaIO': if (n === 'stdin' || n === 'in') return new BObj('InputStream', {}); break;
  }
  return NOPE;
};
P.jnew = function (t, a, nd) {
  const A = k => a[k];
  switch (t.n) {
    case 'Scanner': { if (!(A(0) instanceof BObj && A(0).kind === 'InputStream') && !S(A(0))) break; const text = S(A(0)) ? A(0) : this.stdin.join('\n') + (this.stdin.length ? '\n' : ''); return new BObj('Scanner', { st: { text, pos: 0, echoed: 0 } }); }
    case 'Random': return new BObj('Random', { r: jrandom(a.length ? num(A(0)) : freshSeed()) });
    case 'StringBuilder': return new BObj('StringBuilder', { s: a.length && S(A(0)) ? A(0) : '' });
    case 'string': if (!a.length) return ''; if (S(A(0))) return A(0); if (A(0) instanceof Arr) return A(0).a.map(x => String.fromCharCode(num(x))).join(''); break;
  }
  return NOPE;
};
/* ---------- komunikaty NullPointerException (JEP 358) ---------- */
const JLANG = { string: 'String', object: 'Object', int: 'int', double: 'double', bool: 'boolean', char: 'char', long: 'long', float: 'float', short: 'short', sbyte: 'byte' };
const JUTIL = { List: 'List', Dictionary: 'Map', HashSet: 'Set', SortedDictionary: 'TreeMap', LinkedHashMap: 'LinkedHashMap', LinkedHashSet: 'LinkedHashSet', TreeSet: 'TreeSet', Scanner: 'Scanner', Random: 'Random' };
P.jtypeFq = function (t) {
  if (!t) return 'Object';
  if (t.n === '[]') return this.jtypeFq(t.el) + '[]';
  const jn = t.jn;
  if (JLANG[t.n]) return t.jn && !['String', 'Object'].includes(t.jn) ? 'java.lang.' + t.jn : JLANG[t.n];
  if (t.n === 'StringBuilder') return 'java.lang.StringBuilder';
  if (JUTIL[t.n]) return 'java.util.' + (jn || JUTIL[t.n]);
  if (t.n === 'LocalDate') return 'java.time.LocalDate';
  const C = this.classes.get(t.n); if (C) return (C.decl && C.decl.ns ? C.decl.ns + '.' : '') + C.name;
  const E = this.enums.get(t.n); if (E && E.decl) return (E.decl.ns ? E.decl.ns + '.' : '') + E.name;
  return t.n;
};
// statyczny typ i opis wyrażenia: { t, d } – d to tekst w cudzysłowie albo „the return value of …”
P.jexprInfo = function (e, fr) {
  if (!e) return null;
  if (e.k === 'Paren') return this.jexprInfo(e.e, fr);
  if (e.k === 'Name') {
    const en = fr && fr.sc && fr.sc.find(e.n); if (en) return { t: en.t, d: `"${e.n}"` };
    let c = fr && fr.cls; while (c) { const f = c.fields && c.fields.get(e.n); if (f) return { t: f.type, d: f.isStatic ? `"${this.jtypeFq({ n: c.name })}.${e.n}"` : `"this.${e.n}"` }; c = c.base; }
    return null;
  }
  if (e.k === 'This') return { t: { n: fr.cls.name }, d: '"this"' };
  if (e.k === 'Member') {
    const inner = e.obj.k === 'This' ? { t: { n: fr.cls.name }, d: '"this"' } : this.jexprInfo(e.obj, fr);
    let C = null, isType = false;
    if (inner && inner.t) C = this.classes.get(inner.t.n);
    else if (e.obj.k === 'Name' && this.classes.has(e.obj.n)) { C = this.classes.get(e.obj.n); isType = true; }
    if (!C) return null;
    let c = C; while (c) { const f = c.fields && c.fields.get(e.n); if (f) { const pre = isType ? this.jtypeFq({ n: C.name }) : inner.d.slice(1, -1); return { t: f.type, d: `"${pre}.${e.n}"` }; } c = c.base; }
    return null;
  }
  if (e.k === 'Call') {
    const m = this.jresolveCall(e, fr); if (!m) return null;
    return { t: m.ret, d: `the return value of "${m.desc}"` };
  }
  if (e.k === 'Index') { const a = this.jexprInfo(e.obj, fr); if (!a || !a.t || a.t.n !== '[]') return null; const ix = e.ix[0]; const is = ix.k === 'Lit' ? String(ix.num !== undefined ? ix.num.raw : ix.v) : ix.k === 'Name' ? ix.n : '...'; return { t: a.t.el, d: `"${a.d.slice(1, -1)}[${is}]"` }; }
  return null;
};
const BMETH = { string: { length: '', charAt: 'int', isEmpty: '', trim: '', toUpperCase: '', toLowerCase: '', equals: 'Object', contains: 'java.lang.CharSequence', split: 'String', startsWith: 'String', endsWith: 'String', indexOf: 'String', isBlank: '', strip: '', toCharArray: '', compareTo: 'String', equalsIgnoreCase: 'String', replace: 'java.lang.CharSequence, java.lang.CharSequence', repeat: 'int' },
  List: { size: '', get: 'int', add: 'Object', isEmpty: '', contains: 'Object', clear: '', iterator: '', remove: 'Object', indexOf: 'Object' }, Dictionary: { get: 'Object', put: 'Object, Object', containsKey: 'Object', size: '', isEmpty: '', getOrDefault: 'Object, Object', keySet: '', values: '', entrySet: '' }, HashSet: { add: 'Object', contains: 'Object', size: '', isEmpty: '', remove: 'Object', iterator: '' } };
P.jmethodDesc = function (t, name, argc) {
  if (!t) return null;
  const C = this.classes.get(t.n);
  if (C) { let c = C; while (c) { const l = c.methods.get(name); const m = l && (l.find(x => x.params.length === argc) || l[0]); if (m) return { desc: `${this.jtypeFq({ n: c.name })}.${name}(${m.params.map(p => this.jtypeFq(p.type)).join(', ')})`, ret: m.ret }; c = c.base; } return null; }
  const B = BMETH[t.n]; const ps = B && B[name];
  return { desc: `${this.jtypeFq(t)}.${name}(${ps !== undefined ? ps : ''})`, ret: null };
};
P.jresolveCall = function (e, fr) {
  const fn = e.fn; if (!fn) return null;
  if (fn.k === 'Member') {
    let t = null;
    if (fn.obj.k === 'Name' && !(fr.sc && fr.sc.find(fn.obj.n)) && this.classes.has(fn.obj.n)) t = { n: fn.obj.n };
    else { const inf = this.jexprInfo(fn.obj, fr); t = inf && inf.t; }
    return this.jmethodDesc(t, fn.n, e.args.length);
  }
  if (fn.k === 'Name' && fr.cls) return this.jmethodDesc({ n: fr.cls.name }, fn.n, e.args.length);
  return null;
};
P.jnpe = function (kind, nd, fr, args) {
  try {
    const obj = kind === 'iter' ? nd : nd.obj;
    const inf = this.jexprInfo(obj, fr); if (!inf) return null;
    const why = ` because ${inf.d} is null`;
    switch (kind) {
      case 'invoke': { const m = this.jmethodDesc(inf.t, nd.n, args ? args.length : 0); return m ? `Cannot invoke "${m.desc}"${why}` : null; }
      case 'field': return `Cannot read field "${nd.n}"${why}`;
      case 'alen': return inf.t && inf.t.n === '[]' ? `Cannot read the array length${why}` : `Cannot read field "length"${why}`;
      case 'aload': return inf.t && inf.t.n === '[]' ? `Cannot load from ${inf.t.el.n === '[]' || !JLANG[inf.t.el.n] || inf.t.el.n === 'string' || inf.t.el.n === 'object' ? 'object' : this.jtypeFq(inf.t.el)} array${why}` : null;
      case 'iter': return inf.t && inf.t.n === '[]' ? `Cannot read the array length${why}` : `Cannot invoke "${this.jtypeFq(inf.t)}.iterator()"${why}`;
    }
  } catch (e) { if (e instanceof CS.CsError || e instanceof CsThrow) throw e; }
  return null;
};
CS.java = CS.java || {};
Object.assign(CS.java, { JDOW, JCHRONO, jdouble });

/* ---------- podpięcie do interpretera (tylko gdy it.java) ---------- */
const wrap = (name, fn) => { const orig = P[name]; P[name] = function (...args) { return this.java ? fn.call(this, orig, ...args) : orig.apply(this, args); }; };
wrap('str', function (orig, v) { return this.jstr(v); });
wrap('nativeClass', function (orig, n) { return JEXC[n] || (this.host && this.host.nativeClass ? this.host.nativeClass(n) : null); });
wrap('knownType', function (orig, n) { return ['Scanner', 'LocalDate', 'Period', 'ChronoUnit', 'Arrays', 'Collections', 'Objects', 'JavaIO', 'LinkedHashMap', 'LinkedHashSet', 'TreeSet', 'InputStream', 'DayOfWeek', 'Stream', 'IntStream', 'Arguments', 'Thread', 'StringBuilder', 'Random', 'Math', 'List', 'Dictionary', 'HashSet', 'SortedDictionary', 'IEnumerable', 'Func', 'Action', 'Predicate', 'Comparison', 'KeyValuePair', 'Object', 'Environment', 'Character'].includes(n) || !!JEXC[n] || !!(this.host && this.host.knownType && this.host.knownType(n)); });
wrap('makeEx', function (orig, clsName, msg, extra) {
  const [jn, jm] = JEXC[clsName] ? [clsName, msg] : mapEx(clsName, msg, extra);
  const o = new Obj(JEXC[jn]); o.f.Message = jm; o.f.InnerException = null; return o;
});
wrap('throwEx', function (orig, clsName, msg, nd, info) {
  const [jn, jm] = mapEx(clsName, msg, info);
  const o = new Obj(JEXC[jn]); o.f.Message = jm; o.f.InnerException = null;
  throw new CsThrow(o, nd ? nd.line : this.line);
});
wrap('callBuiltinInst', function (orig, o, n, args, nd, fr) { return this.jcallInst(o, n, this.deref(args), nd, fr); });
wrap('getBuiltinMember', function (orig, o, n, nd, fr) {
  if (o instanceof Arr && n === 'length') return I(o.a.length);
  if (o instanceof EnumVal || o instanceof TypeVal) return orig.call(this, o, n, nd, fr);
  this.err('JAVA', `cannot find symbol\n  symbol:   variable ${n}\n  location: class ${this.jdeclName(o)}`, nd);
});
wrap('callStatic', function (orig, tn, n, args, nd, fr, soft, targs) {
  if (this.host && this.host.callStatic) { const r = this.host.callStatic(tn, n, args, nd, this, targs, fr); if (r !== NOPE) return r; }
  if (this.classes.has(tn)) return orig.call(this, tn, n, args, nd, fr, soft, targs);
  if (this.enums.has(tn)) {
    const E = this.enums.get(tn); const a = this.deref(args);
    if (n === 'values') return new Arr({ n: E.name }, E.members.map(m => new EnumVal(E, m.v)));
    if (n === 'valueOf') { if (a[0] === null) this.jthrow('NullPointerException', 'Name is null', nd); if (!E.byName.has(a[0])) this.jthrow('IllegalArgumentException', `No enum constant ${(E.decl && E.decl.ns ? E.decl.ns + '.' : '') + E.name}.${a[0]}`, nd); return new EnumVal(E, E.byName.get(a[0])); }
  }
  const r = this.jstatic(tn, n, this.deref(args), nd, fr, targs);
  if (r !== NOPE) return r;
  if (tn === 'Environment' && n === 'Exit') return orig.call(this, tn, 'Exit', args, nd, fr, soft, targs);
  if (soft) return NOPE;
  this.err('JAVA', `cannot find symbol\n  symbol:   method ${n}\n  location: class ${jcls(tn)}`, nd);
});
wrap('getBuiltinStatic', function (orig, tn, n, nd, fr, soft) {
  const r = this.jstaticField(tn, n); if (r !== NOPE) return r;
  if (tn === 'ChronoUnit' || tn === 'DayOfWeek') { const E = tn === 'ChronoUnit' ? JCHRONO : JDOW; if (E.byName.has(n)) return new EnumVal(E, E.byName.get(n)); }
  if (soft) return NOPE;
  this.err('JAVA', `cannot find symbol\n  symbol:   variable ${n}\n  location: class ${jcls(tn)}`, nd);
});
wrap('newBuiltin', function (orig, t, args, nd, fr) {
  const a = this.deref(args);
  if (JEXC[t.n]) { const o = new Obj(JEXC[t.n]); JEXC[t.n].nctor.call(this, o, a, nd); return o; }
  if (t.n === 'object') return new Obj(EXC.object);
  const r = this.jnew(t, a, nd); if (r !== NOPE) return r;
  if (JKIND[t.n]) { const [kind, flag] = JKIND[t.n]; const c = P.newBuiltin.call(this, Object.assign({}, t, { n: kind }), args, nd, fr); c[flag] = true; if (flag === 'sorted' && a[0] instanceof Coll && a[0].kind === kind) { /* kopia */ } return c; }
  if (['List', 'Dictionary', 'HashSet'].includes(t.n)) {
    if (!t.a || !t.a.length) t = Object.assign({}, t, { a: t.n === 'Dictionary' || t.n === 'SortedDictionary' ? [{ n: 'object' }, { n: 'object' }] : [{ n: 'object' }] });
    if (a.length === 1 && a[0] instanceof N) args = [];
    if (a.length === 1 && a[0] instanceof Coll && t.n !== 'Dictionary' && t.n !== 'SortedDictionary') { const c = orig.call(this, t, [], nd, fr); for (const x of this.jitems(a[0])) this.jcoll(c, 'add', [x], nd, fr); return c; }
    if (a.length === 1 && a[0] instanceof Coll) { const c = orig.call(this, t, [], nd, fr); for (const [k, e] of a[0].m) c.m.set(k, e.slice()); return c; }
  }
  return orig.call(this, t, args, nd, fr);
});
const JKIND = { LinkedHashMap: ['Dictionary', 'linked'], LinkedHashSet: ['HashSet', 'linked'], TreeSet: ['HashSet', 'sorted'], SortedDictionary: ['Dictionary', 'sorted'] };
wrap('convBuiltin', function (orig, v, t, explicit) {
  const n = t.n;
  if (v === null && (JKIND[n] || ['Scanner', 'LocalDate', 'Period', 'Random', 'StringBuilder', 'InputStream'].includes(n))) return null;
  if (JKIND[n]) return v instanceof Coll && v.kind === JKIND[n][0] ? v : NOPE;
  if (n === 'Dictionary' || n === 'HashSet') { if (v instanceof Coll && v.kind === n) return v; }
  if (n === 'List' && v instanceof Coll && v.kind === 'List') return v;
  if (['Scanner', 'LocalDate', 'Period', 'InputStream'].includes(n)) return v instanceof BObj && v.kind === n ? v : NOPE;
  if (n === 'IEnumerable' && v instanceof Coll) return v;
  return orig.call(this, v, t, explicit);
});
wrap('eq2', function (orig, a, b) { return this.jeq(a, b); });
wrap('typeOf', function (orig, v) { if (v === null) return 'null'; return orig.call(this, v); });
wrap('installEnumsJava', function () { });
P.jinstall = function () { this.enums.set('DayOfWeek', JDOW); this.enums.set('ChronoUnit', JCHRONO); };
// tryb CappyJava: nadpisane metody wspólnego interpretera wywołują oryginał, gdy interpreter nie jest w trybie CappyJava
Object.getOwnPropertyNames(P).forEach(k => { const o = __ORIG_JAVA[k], impl = P[k]; if (typeof o === 'function' && typeof impl === 'function' && impl !== o && !impl.__guarded) { const g = function () { return this.java ? impl.apply(this, arguments) : o.apply(this, arguments); }; g.__guarded = true; P[k] = g; } });
})(typeof window !== 'undefined' ? window : globalThis);
