/* Pomiar wyników kursu przed zmianą silnika i po niej (opis: INTEGRACJA.md).
   Zapis:       TRACE_OUT=plik node --require ./tools/pomiar.js <kurs>/tools/build.js --check
   Porównanie:  node tools/pomiar.js przed.trace po.trace      (kod wyjścia 1, gdy coś się różni)                    */
'use strict';
const fs = require('fs'), vm = require('vm'), crypto = require('crypto');

if (require.main === module) {
  const [a, b] = process.argv.slice(2).map(f => fs.readFileSync(f, 'utf8').trim().split('\n').map(l => l.split('\t')));
  let args = 0, res = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i][0] !== b[i][0] || a[i][1] !== b[i][1]) args++;
    else if (a[i][2] !== b[i][2]) { res++; if (res <= 20) console.log(`  wynik inny: #${i + 1} ${a[i][0]}${a[i][3] ? '\n    przed: ' + JSON.parse(a[i][3])[1].slice(0, 300) + '\n    po:    ' + JSON.parse(b[i][3] || '["",""]')[1].slice(0, 300) : ''}`); }
  }
  console.log(`uruchomień: ${a.length} / ${b.length}, inny program lub dane: ${args}, inny wynik: ${res}`);
  process.exitCode = args || res || a.length !== b.length ? 1 : 0;
} else {
  const OUT = process.env.TRACE_OUT; if (!OUT) throw new Error('pomiar.js: ustaw TRACE_OUT=plik');
  fs.writeFileSync(OUT, '');
  const NAMES = ['run', 'script', 'mstest', 'jscript', 'junit', 'cppscript', 'cpptest'], wrapped = new WeakSet();
  let buf = [], n = 0, depth = 0;
  const flush = () => { fs.appendFileSync(OUT, buf.join('')); buf = []; };
  const sha = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);
  // ms = czas testu; steps przy przepełnieniu stosu zależy od stosu przeglądarki / Node – oba pomijamy
  const js = v => { const seen = new WeakSet(); const so = v && v.etype === 'StackOverflowException'; return JSON.stringify(v, (k, x) => { if (typeof x === 'bigint') return x + 'n'; if (typeof x === 'function' || k === 'ms' || k === 'it' || (so && k === 'steps')) return undefined; if (x && typeof x === 'object') { if (seen.has(x)) return '~'; seen.add(x); } return x; }) || ''; };
  const rec = (name, a, r) => { n++; buf.push([name, sha(a), sha(r), process.env.TRACE_FULL ? JSON.stringify([a, r]) : ''].join('\t') + '\n'); if (buf.length > 500) flush(); };
  const wrap = g => {
    const CS = g && g.CS, W = g && g.WPF;
    if (CS) for (const k of NAMES) if (typeof CS[k] === 'function' && !wrapped.has(CS[k])) {
      const f = CS[k], w = function (...a) { const as = js(a); let r; depth++; try { r = f.apply(this, a); } finally { depth--; } if (!depth) rec(k, as, js(r)); return r; };
      wrapped.add(w); CS[k] = w;
    }
    // CappyWPF używa CS.Interp bezpośrednio: zapisujemy start okna i teksty odczytane przez testy zadań
    if (W && W.App && !wrapped.has(W.App)) {
      wrapped.add(W.App); const P = W.App.prototype, start = P.start, ui = P.ui;
      P.start = function (...a) { let e = null; try { return start.apply(this, a); } catch (x) { e = x; throw x; } finally { e = e || this.error; rec('wpf.start', js(this.files || ''), e ? js([e.code, e.message, e.line, e.col, e.ex && e.ex.cls && e.ex.cls.name, e.ex && e.ex.f && e.ex.f.Message]) : 'ok'); } };
      P.ui = function (...a) { const o = ui.apply(this, a), t = o && o.text; if (typeof t === 'function') o.text = function (...b) { const r = t.apply(this, b); rec('wpf.text', js(b), js(r)); return r; }; return o; };
    }
  };
  for (const k of ['runInThisContext', 'runInContext']) { const f = vm[k]; vm[k] = function (src, a) { const r = f.apply(this, arguments); wrap(k === 'runInThisContext' ? globalThis : a); return r; }; }
  process.on('exit', () => { flush(); console.log(`pomiar: ${n} uruchomień`); });
}
