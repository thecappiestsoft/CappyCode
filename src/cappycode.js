/* ===== CappyCode: wspólne API interpreterów C# (CappySharp), Javy (CappyJava) i C++ (CappyC++) =====
   Wczytaj po plikach silników. Działa w przeglądarce, w Web Workerze i w Node.
   CappyCode.run(język, pliki, { main, stdin, data, maxSteps, echo }) -> { ok, out, err, kind, type, file, line, col, raw }
   CappyCode.test(język, pliki, { framework })                       -> { ok, tests, out, err, kind, type, file, line, col, raw }
   język: 'cs' | 'java' | 'cpp';  pliki: tekst programu albo { 'Nazwa.cs': '…' };  kind: null | 'compile' | 'runtime' | 'timeout' | 'internal'
   Starsze funkcje (CS.run, CS.script, CS.mstest, CS.jscript, CS.junit, CS.cppscript, CS.cpptest) działają bez zmian. */
(function (G) {
'use strict';
const VERSION = '1.0.0';
const MAIN = { cs: 'Program.cs', java: 'Main.java', cpp: 'main.cpp' };
const RUN = { cs: 'script', java: 'jscript', cpp: 'cppscript' };
const TEST = { cs: 'mstest', java: 'junit', cpp: 'cpptest' };

function engine(lang, fn) {
  if (!Object.prototype.hasOwnProperty.call(MAIN, lang)) throw new Error(`CappyCode: nieznany język „${lang}” (dostępne: cs, java, cpp)`);
  const f = G.CS && G.CS[fn];
  if (typeof f !== 'function') throw new Error(`CappyCode: brak funkcji CS.${fn} – wczytaj pliki silnika „${lang}” (INTEGRACJA.md)`);
  return f;
}
function kindOf(r) {
  if (!r.err) return null;
  if (r.internal || r.kind === 'internal' || r.etype === 'InternalError') return 'internal';
  if (r.timeout || r.etype === 'Timeout') return 'timeout';
  return r.phase === 'compile' || r.kind === 'compile' ? 'compile' : 'runtime';
}
function result(r) {
  return { ok: !r.err, out: r.out || '', err: r.err || null, kind: kindOf(r), type: r.etype || null, file: r.file || null, line: r.line || null, col: r.col || null, raw: r };
}
function run(lang, files, o = {}) {
  const opts = {}; for (const k of ['maxSteps', 'echo']) if (o[k] !== undefined) opts[k] = o[k];
  const stdin = o.stdin || '';
  if (lang === 'cs') {
    // jeden plik: CS.run – jedyna droga z wirtualnymi plikami danych (File.ReadAllLines…)
    const names = typeof files === 'string' ? null : Object.keys(files);
    if (!names || o.data) {
      if (names && names.length !== 1) throw new Error('CappyCode: opcja data działa tylko z programem w jednym pliku .cs');
      const name = names ? names[0] : MAIN.cs;
      const r = engine('cs', 'run')(names ? files[name] : files, Object.assign(opts, { stdin, files: Object.assign({}, o.data) }));
      const x = result(r); if (x.err) { x.file = name; if (x.kind === 'compile') x.err = `${name}(${r.line},${r.col}): error ${r.etype}: ${r.msg}`; } x.data = r.files || {}; return x;
    }
  } else if (o.data) throw new Error('CappyCode: opcja data działa tylko w C#');
  if (typeof files === 'string') files = { [MAIN[lang] || '?']: files };
  return result(engine(lang, RUN[lang])(files, o.main || (files[MAIN[lang]] !== undefined ? MAIN[lang] : Object.keys(files)[0]), stdin, opts));
}
function test(lang, files, o = {}) {
  const f = engine(lang, TEST[lang]);
  const r = lang === 'cpp' ? f(files, o.framework || 'cppunit') : f(files);
  const x = result(r); x.tests = r.tests || []; x.ok = !r.err && x.tests.length > 0 && x.tests.every(t => t.status === 'pass' || t.status === 'skip');
  return x;
}
G.CappyCode = { version: VERSION, run, test, languages: () => Object.keys(MAIN).filter(l => G.CS && typeof G.CS[l === 'cs' ? 'run' : RUN[l]] === 'function') };
})(typeof window !== 'undefined' ? window : globalThis);
