<!-- cappysoft.pl: NIE PUBLIKOWAĆ na stronie cappysoft.pl (decyzja właściciela). Pomiń przy dodawaniu aplikacji. -->
# CappyCode

Interpretery **C#**, **Javy** i **C++** w czystym JavaScripcie, wspólne dla kursów CappyPasta. Działają bez serwera, bez bibliotek i bez internetu, także po otwarciu strony z `file://`.

*Pure JavaScript interpreters for teaching subsets of C#, Java and C++. No server, no dependencies, works offline. Error messages follow .NET, javac and MSVC.*

| Część | Pliki | Co robi | Wymaga |
|---|---|---|---|
| `cs` | `src/cs/` (lexer, parser, runtime, builtins, check) | CappySharp: podzbiór C# 12 | – |
| `mstest` | `src/cs/mstest.js` | projekty z wielu plików (`CS.script`) i MSTest | `cs` |
| `java` | `src/java/` | CappyJava: Java i JUnit 5 | `cs` |
| `cpp` | `src/cpp/` | CappyC++: C++, CppUnitTest i GoogleTest | `cs` |
| `api` | `src/cappycode.js` | jedno API dla wszystkich języków (opcjonalne) | `cs` |

Java i C++ są tłumaczone na drzewo składni CappySharp, dlatego zawsze potrzebują części `cs`. Lista plików w kolejności wczytywania jest w `czesci.json`.

## Użycie

```js
const CappyCode = require('./CappyCode');            // Node; w przeglądarce: window.CappyCode

const r = CappyCode.run('cs', 'int n = int.Parse(Console.ReadLine()); Console.WriteLine(n * 2);', { stdin: '21' });
// { ok, out, err, kind, type, file, line, col, raw }

CappyCode.run('java', { 'Main.java': '…', 'Punkt.java': '…' }, { main: 'Main.java' });
CappyCode.run('cs', 'Console.Write(File.ReadAllText("a.txt"));', { data: { 'a.txt': 'raz' } });   // wirtualne pliki
CappyCode.test('cpp', { 'KTest.cpp': '…' }, { framework: 'gtest' }).tests;                        // albo 'cppunit'
```

- `kind`: `null`, `compile`, `runtime`, `timeout` (przekroczony limit kroków) albo `internal` (błąd interpretera).
- `out` zawiera też wczytane dane, tak jak w konsoli. Wyłącza to `echo: false`.
- `maxSteps` ogranicza długość programu (domyślnie 3 mln kroków), więc pętla bez końca nie zawiesza strony na stałe.
- `data` (wirtualne pliki) działa w C# z programem w jednym pliku. Pliki po uruchomieniu są w `r.data`.
- `raw` to pełny wynik silnika.

Dotychczasowe funkcje działają bez zmian i to z nich korzystają kursy: `CS.run`, `CS.script`, `CS.mstest`, `CS.jscript`, `CS.junit`, `CS.cppscript`, `CS.cpptest`.

## Kto używa

| Aplikacja | Katalog | Części |
|---|---|---|
| CappyPasta-CS, CappyPasta-WPF | `js/cs/` | `cs` |
| CappyPasta-Algorytmy, CappyPasta-Testy-Jednostkowe | `js/engines/` | `cs`, `mstest`, `java`, `cpp` |
| CappyPasta-Android | `js/engines/` | `cs`, `java` (kopia nie jest wczytywana) |
| CappyPasta-Matura-Z-Informatyki | `vendor/kapisharp/` | te same pliki silników, jeszcze bez `cappycode.json` |

Każda aplikacja trzyma własną kopię plików. Jak ją podmienić, opisuje [INTEGRACJA.md](INTEGRACJA.md).

## Praca nad modułem

```bash
npm test
```

Poprawki wprowadza się tylko tutaj. Po zmianie: podnieś wersję w `package.json` i `src/cappycode.js`, opisz ją w `CHANGELOG.md`, uruchom testy, a potem podmień kopie w aplikacjach i porównaj wyniki kursów.

## Znane błędy

Były już w kursach i wersja 1.0.0 ich nie zmienia:

- C#: `DateTime.MinValue.AddMonths(1)` daje rok 1901 zamiast 1.
- C#: `TimeOfDay` dla lat 1–99 daje błędną wartość.

To interpretery do nauki, nie pełne kompilatory. Program spoza zakresu kursów może zgłosić nieobsługiwaną konstrukcję.

Licencja MIT. © 2026 [CappySoft.pl](https://cappysoft.pl)
