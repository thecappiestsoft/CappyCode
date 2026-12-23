# Lista zmian

Wersje według [SemVer](https://semver.org/lang/pl/). Zmiana wyniku lub komunikatu, od którego zależą zadania w kursach, podnosi co najmniej drugą liczbę.

## 1.0.0 – 2026-12-22

Pierwsze wspólne wydanie. Kod silników jest taki sam jak w KapiPasta-Algorytmy, KapiPasta-Android i KapiPasta-Testy-Jednostkowe. Starsza wersja z KapiPasta-CS i KapiPasta-WPF nie miała żadnej poprawki, której brakowałoby w nowszej.

Dodane: `KapiCode.run` i `KapiCode.test`, ładowanie w Node, `tools/podmien.js`, `tools/pomiar.js`, testy.

Co zyskują KapiPasta-CS i KapiPasta-WPF:

- `DateTime` nie zależy od strefy czasowej ani zmiany czasu,
- `AddMonths` i `AddYears` przycinają dzień (31 stycznia + miesiąc = 29 lutego, a nie 2 marca),
- porównywanie i odejmowanie dat, `TimeOfDay`, `MaxValue`, `Add`, `CompareTo`, `IsLeapYear`, `DaysInMonth`, `TryParse`,
- formaty `dddd` i `MMMM`,
- `new DateTime(2023, 2, 30)` i `DateTime.Parse("abc")` zgłaszają wyjątek jak w .NET,
- `params` w konstruktorach,
- atrybuty i przestrzenie nazw w drzewie składni.
