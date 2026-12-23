/* KapiCode w Node. Każdy język działa we własnym kontekście vm: silniki dzielą obiekt CS, a w Node często używa się
   kilku języków w jednym procesie.
     const KapiCode = require('./KapiCode');
     KapiCode.run('java', 'class Main { … }').out                                                                    */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const SRC = path.join(__dirname, 'src');
const PARTS = require('./czesci.json');
const NEED = { cs: ['cs', 'mstest', 'api'], java: ['cs', 'mstest', 'java', 'api'], cpp: ['cs', 'mstest', 'cpp', 'api'] };

/** Wczytuje podane części do nowego kontekstu i zwraca jego obiekt globalny ({ CS, KapiCode }). */
function load(parts) {
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, TextEncoder, TextDecoder });
  for (const f of parts.flatMap(p => PARTS[p])) { const p = path.join(SRC, f); vm.runInContext(fs.readFileSync(p, 'utf8'), ctx, { filename: p }); }
  return ctx;
}
const ctxs = {};
const api = lang => { if (!Object.prototype.hasOwnProperty.call(NEED, lang)) throw new Error(`KapiCode: nieznany język „${lang}” (dostępne: cs, java, cpp)`); return (ctxs[lang] = ctxs[lang] || load(NEED[lang])).KapiCode; };

module.exports = {
  version: require('./package.json').version, parts: PARTS, load, languages: () => Object.keys(NEED),
  run: (lang, files, opts) => api(lang).run(lang, files, opts),
  test: (lang, files, opts) => api(lang).test(lang, files, opts),
};
