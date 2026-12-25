'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const TOOL = path.join(__dirname, '..', 'tools', 'podmien.js'), SRC = path.join(__dirname, '..', 'src');
const run = (...a) => { const r = cp.spawnSync(process.execPath, [TOOL, ...a], { encoding: 'utf8' }); return { code: r.status, txt: r.stdout + r.stderr }; };
const app = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cappycode-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const FIRST = ['--katalog=js', '--czesci=cs'];
const lexer = d => path.join(d, 'js', 'cs', 'lexer.js');

test('pierwsze podłączenie, sprawdzenie i powtórka bez zmian', t => {
  const d = app(t); assert.equal(run(d).code, 2);
  assert.equal(run(d, ...FIRST).code, 0); assert.equal(run(d, '--sprawdz').code, 0);
  assert.equal(fs.readFileSync(lexer(d), 'utf8'), fs.readFileSync(path.join(SRC, 'cs/lexer.js'), 'utf8'));
  assert.ok(!fs.existsSync(path.join(d, 'js', 'java')));
  assert.match(run(d).txt, /do zmiany: 0/);
});
test('CRLF z Gita na Windows nie jest zmianą', t => {
  const d = app(t); run(d, ...FIRST); fs.writeFileSync(lexer(d), fs.readFileSync(lexer(d), 'utf8').replace(/\n/g, '\r\n'));
  assert.equal(run(d, '--sprawdz').code, 0);
});
test('ręczna poprawka w aplikacji zatrzymuje podmianę i nic nie ginie', t => {
  const d = app(t); run(d, ...FIRST); fs.appendFileSync(lexer(d), '// moja poprawka\n'); fs.unlinkSync(path.join(d, 'js/cs/parser.js'));
  assert.equal(run(d, '--sprawdz').code, 1);
  const r = run(d); assert.equal(r.code, 2); assert.match(r.txt, /cs\/lexer\.js/);
  assert.match(fs.readFileSync(lexer(d), 'utf8'), /moja poprawka/); assert.ok(!fs.existsSync(path.join(d, 'js/cs/parser.js')));
  assert.equal(run(d, '--wymus').code, 0); assert.equal(run(d, '--sprawdz').code, 0);
});
test('stara kopia zapisana w cappycode.json jest podmieniana bez --wymus', t => {
  const d = app(t); run(d, ...FIRST); const m = path.join(d, 'cappycode.json'), j = JSON.parse(fs.readFileSync(m, 'utf8'));
  fs.writeFileSync(lexer(d), '// stara wersja\n'); j.wersja = '0.9.0'; j.pliki['cs/lexer.js'] = require('crypto').createHash('sha256').update('// stara wersja\n').digest('hex'); fs.writeFileSync(m, JSON.stringify(j));
  assert.equal(run(d).code, 0); assert.equal(run(d, '--sprawdz').code, 0);
});
test('rezygnacja z części usuwa tylko jej pliki', t => {
  const d = app(t); run(d, '--katalog=js', '--czesci=cs,java'); fs.writeFileSync(path.join(d, 'js/java/moje.js'), '');
  assert.equal(run(d, '--czesci=cs').code, 0);
  assert.deepEqual(fs.readdirSync(path.join(d, 'js/java')), ['moje.js']); assert.equal(run(d, '--sprawdz').code, 0);
});
test('odmawia zapisu poza aplikacją i nieznanych opcji', t => {
  const d = app(t); assert.equal(run(d, '--katalog=..', '--czesci=cs').code, 2); assert.equal(run(d, '--sprawdź').code, 2);
  assert.ok(!fs.existsSync(path.join(path.dirname(d), 'cs', 'lexer.js')));
});
test('ostrzega, gdy index.html nie wczytuje plików', t => {
  const d = app(t); fs.writeFileSync(path.join(d, 'index.html'), '<script src="js/cs/lexer.js"></script>');
  const r = run(d, ...FIRST); assert.match(r.txt, /nie wczytuje: cs\/parser\.js/);
});
