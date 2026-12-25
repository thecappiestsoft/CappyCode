'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), cp = require('child_process');
const K = require('..');
const ROOT = path.join(__dirname, '..');
const out = (l, src, o) => { const r = K.run(l, src, o); assert.equal(r.err, null); return r.out; };

test('wersja jest taka sama w package.json, API i liście zmian', () => {
  assert.equal(K.load(['cs', 'api']).CappyCode.version, K.version);
  assert.match(fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8'), new RegExp('^## ' + K.version.replace(/\./g, '\\.') + ' ', 'm'));
});
test('czesci.json opisuje dokładnie pliki z src/', () => {
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.relative(path.join(ROOT, 'src'), path.join(d, e.name)).replace(/\\/g, '/')]));
  assert.deepEqual(walk(path.join(ROOT, 'src')).sort(), Object.values(K.parts).flat().sort());
});
test('każda część działa z samym „cs”', () => {
  assert.deepEqual([...K.load(['cs', 'api']).CappyCode.languages()], ['cs']);
  assert.deepEqual([...K.load(['cs', 'java', 'api']).CappyCode.languages()], ['cs', 'java']);
  assert.deepEqual([...K.load(['cs', 'cpp', 'api']).CappyCode.languages()], ['cs', 'cpp']);
});

test('C#: program, wejście i pliki danych', () => {
  assert.equal(out('cs', 'int n = int.Parse(Console.ReadLine()); Console.WriteLine($"{n * 2:F2}");', { stdin: '21', echo: false }), '42.00\n');
  const r = K.run('cs', 'File.WriteAllText("b.txt", File.ReadAllLines("a.txt").Length.ToString());', { data: { 'a.txt': 'raz\ndwa' } });
  assert.equal(r.err, null); assert.equal(r.data['b.txt'], '2');
});
test('C#: poprawki, których brakowało w starszej wersji (kursy CS i WPF)', () => {
  assert.equal(out('cs', 'Console.WriteLine(new DateTime(2024, 1, 31).AddMonths(1).ToString("yyyy-MM-dd"));'), '2024-02-29\n');
  assert.equal(out('cs', 'Console.WriteLine(new DateTime(2024, 5, 1) < new DateTime(2024, 5, 2)); Console.WriteLine((new DateTime(2024, 5, 3) - new DateTime(2024, 5, 1)).Days);'), 'True\n2\n');
  assert.equal(out('cs', 'Console.WriteLine(new DateTime(2024, 5, 1).ToString("dddd"));'), 'Wednesday\n');
  assert.equal(out('cs', 'Console.WriteLine(DateTime.IsLeapYear(2024)); Console.WriteLine(DateTime.TryParse("abc", out DateTime d));'), 'True\nFalse\n');
  assert.equal(out('cs', 'var a = new P(1, 2, 3); Console.WriteLine(a.N); class P { public int N; public P(params int[] x) { N = x.Length; } }'), '3\n');
  assert.equal(K.run('cs', 'var d = new DateTime(2023, 2, 30);').type, 'ArgumentOutOfRangeException');
});
test('C#: daty nie zależą od strefy czasowej komputera', () => {
  const code = `const K=require(${JSON.stringify(ROOT)});process.stdout.write(K.run('cs','var d = new DateTime(2026,3,28,2,30,0); for (int i = 0; i < 3; i++) Console.WriteLine(d.AddDays(i).ToString("yyyy-MM-dd HH:mm")); Console.WriteLine((new DateTime(2026,3,30) - new DateTime(2026,3,28)).TotalHours);').out)`;
  for (const TZ of ['Europe/Warsaw', 'America/New_York', 'Pacific/Auckland']) assert.equal(cp.execFileSync(process.execPath, ['-e', code], { env: { ...process.env, TZ }, encoding: 'utf8' }), '2026-03-28 02:30\n2026-03-29 02:30\n2026-03-30 02:30\n48\n', TZ);
});
test('Java i C++: program', () => {
  assert.equal(out('java', 'public class Main { public static void main(String[] a) { System.out.println(7 / 2 + " " + 5.0); } }'), '3 5.0\n');
  assert.equal(out('cpp', '#include <iostream>\nusing namespace std;\nint main() { int n; cin >> n; cout << n * 2 << endl; }', { stdin: '21', echo: false }), '42\n');
});
test('błędy mają rodzaj, plik i linię', () => {
  const pick = r => [r.ok, r.kind, r.type, r.file, r.line];
  assert.deepEqual(pick(K.run('cs', 'int x = 1;\nint y = "a";')), [false, 'compile', 'CS0029', 'Program.cs', 2]);
  assert.deepEqual(pick(K.run('cs', { 'A.cs': 'int[] t = new int[1];\nt[1] = 5;' })), [false, 'runtime', 'IndexOutOfRangeException', 'A.cs', 2]);
  assert.deepEqual(pick(K.run('java', 'public class Main { public static void main(String[] a) {\n int[] t = new int[1]; t[1] = 5; } }')), [false, 'runtime', 'ArrayIndexOutOfBoundsException', 'Main.java', 2]);
  assert.deepEqual(pick(K.run('cpp', 'int main() {\n x = 1; }')), [false, 'compile', 'C2065', 'main.cpp', 2]);
});
test('pętla bez końca kończy się limitem kroków we wszystkich językach', () => {
  const o = { maxSteps: 5000 };
  assert.equal(K.run('cs', 'while (true) { }', o).kind, 'timeout');
  assert.equal(K.run('java', 'public class Main { public static void main(String[] a) { while (true) { } } }', o).kind, 'timeout');
  assert.equal(K.run('cpp', 'int main() { while (true) { } }', o).kind, 'timeout');
});
test('testy jednostkowe: MSTest, JUnit, GoogleTest, CppUnitTest', () => {
  const st = r => [r.ok, r.tests.map(t => t.status).join()];
  assert.deepEqual(st(K.test('cs', { 'T.cs': 'using Microsoft.VisualStudio.TestTools.UnitTesting;\n[TestClass]\npublic class T { [TestMethod] public void A() { Assert.AreEqual(5, 2 + 3); } [TestMethod] public void B() { Assert.AreEqual(6, 2 + 3); } }' })), [false, 'pass,fail']);
  assert.deepEqual(st(K.test('java', { 'KTest.java': 'import org.junit.jupiter.api.Test;\nimport static org.junit.jupiter.api.Assertions.*;\nclass KTest { @Test void a() { assertEquals(5, 2 + 3); } }' })), [true, 'pass']);
  assert.deepEqual(st(K.test('cpp', { 'KTest.cpp': '#include <gtest/gtest.h>\nTEST(K, A) { EXPECT_EQ(2 + 3, 5); }' }, { framework: 'gtest' })), [true, 'pass']);
  assert.deepEqual(st(K.test('cpp', { 'KTest.cpp': '#include "CppUnitTest.h"\nusing namespace Microsoft::VisualStudio::CppUnitTestFramework;\nTEST_CLASS(KTest) { public: TEST_METHOD(A) { Assert::AreEqual(5, 2 + 3); } };' })), [true, 'pass']);
});
test('złe użycie API daje czytelny błąd', () => {
  assert.throws(() => K.run('php', ''), /nieznany język/); assert.throws(() => K.run('toString', ''), /nieznany język/);
  assert.throws(() => K.run('java', '', { data: {} }), /tylko w C#/);
  assert.throws(() => K.load(['cs', 'api']).CappyCode.run('java', ''), /wczytaj pliki silnika/);
});
