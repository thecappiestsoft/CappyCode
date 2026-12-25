# Integracja CappyCode z aplikacją

Aplikacja ma własną kopię plików, więc działa offline i z `file://`. O wersję kopii dba `tools/podmien.js`.

## Pierwsze podłączenie

W folderze CappyCode:

```bash
node tools/podmien.js ../CappyPasta-Nowa --katalog=js/engines --czesci=cs,mstest,java
```

Skrypt kopiuje pliki do `js/engines/cs/`, `js/engines/java/` i zapisuje w aplikacji `cappycode.json` (wersja, części, skróty plików). Ten plik trzeba dodać do repozytorium.

Jeśli w aplikacji jest już inna kopia tych plików, skrypt odmówi. Sprawdź różnice i dodaj `--wymus`.

W `index.html` wczytaj pliki w kolejności z `czesci.json`: najpierw `cs`, potem `mstest`, `java`, `cpp`, a na końcu `api`:

```html
<script src="js/engines/cs/lexer.js"></script>
<script src="js/engines/cs/parser.js"></script>
<script src="js/engines/cs/runtime.js"></script>
<script src="js/engines/cs/builtins.js"></script>
<script src="js/engines/cs/check.js"></script>
```

To zwykłe skrypty, nie moduły ES, bo moduły nie działają z `file://`. W Web Workerze użyj `importScripts` z tą samą listą.

## Nowa wersja

```bash
node tools/podmien.js ../CappyPasta-CS              # podmiana
node tools/podmien.js ../CappyPasta-CS --sprawdz    # tylko sprawdzenie; kod wyjścia 1 = kopia inna niż w CappyCode
```

Ustawienia są brane z `cappycode.json`. Gdy ktoś poprawił plik silnika bezpośrednio w aplikacji, skrypt wskaże go i niczego nie zmieni. Przenieś wtedy poprawkę do CappyCode. `--wymus` nadpisuje takie pliki.

Po zmianie `--czesci` skrypt usuwa pliki części, z których aplikacja rezygnuje. Innych plików nie rusza.

## Porównanie wyników przed i po

Samo „OK” z `tools/build.js --check` nie pokaże każdej różnicy. `tools/pomiar.js` zapisuje skrót argumentów i wyniku każdego uruchomienia interpretera w trakcie budowania kursu:

```bash
TRACE_OUT=przed.trace node --require ./tools/pomiar.js ../CappyPasta-CS/tools/build.js --check
node tools/podmien.js ../CappyPasta-CS
TRACE_OUT=po.trace node --require ./tools/pomiar.js ../CappyPasta-CS/tools/build.js --check
node tools/pomiar.js przed.trace po.trace
```

W PowerShellu zmienną ustawia się osobno: `$env:TRACE_OUT = 'przed.trace'`.

- Czas testu (`ms`) nie wchodzi do skrótu.
- Program, który używa losowości albo zegara, może różnić się między dwoma przebiegami tej samej wersji. Zmierz „przed” dwa razy, żeby poznać ten szum.
- `TRACE_FULL=1` zapisuje pełne wyniki, a nie tylko skróty.

Sprawdź też, że `node tools/build.js` nie zmienił `js/data/course.js`.
