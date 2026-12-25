# Lista zmian

Wersje według [SemVer](https://semver.org/lang/pl/). Zmiana wyniku lub komunikatu, od którego zależą zadania w kursach, podnosi co najmniej drugą liczbę.

## 1.0.0 – 2026-12-22

Pierwsze wspólne wydanie. Kod silników jest taki sam jak w CappyPasta-Algorytmy, CappyPasta-Android i CappyPasta-Testy-Jednostkowe. Starsza wersja z CappyPasta-CS i CappyPasta-WPF nie miała żadnej poprawki, której brakowałoby w nowszej.

Dodane: `CappyCode.run` i `CappyCode.test`, ładowanie w Node, `tools/podmien.js`, `tools/pomiar.js`, testy.

Co zyskują CappyPasta-CS i CappyPasta-WPF:

- `DateTime` nie zależy od strefy czasowej ani zmiany czasu,
- `AddMonths` i `AddYears` przycinają dzień (31 stycznia + miesiąc = 29 lutego, a nie 2 marca),
- porównywanie i odejmowanie dat, `TimeOfDay`, `MaxValue`, `Add`, `CompareTo`, `IsLeapYear`, `DaysInMonth`, `TryParse`,
- formaty `dddd` i `MMMM`,
- `new DateTime(2023, 2, 30)` i `DateTime.Parse("abc")` zgłaszają wyjątek jak w .NET,
- `params` w konstruktorach,
- atrybuty i przestrzenie nazw w drzewie składni.
