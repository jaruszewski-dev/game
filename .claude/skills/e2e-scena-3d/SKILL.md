---
name: e2e-scena-3d
description: Sprawdzone sposoby testowania sceny 3D w Playwright. Użyj przy testach mapy, kamery, postaci i modeli w grze, przy zrzutach ekranu z gry i przy pomiarze draw calls.
---

# Testy e2e sceny 3D

Testy są w `apps/web/e2e`. Nie kopiuj kodu pomocników, importuj je:

- `player.ts`: konta (`registerPlayer`, `registerAccount`, `createCharacter`).
- `sparse-farm.ts`: farma, otwieranie gry, klikanie pól, odczyt sceny, zrzuty, draw calls.

Nowy plik zacznij od początku `camera.spec.ts`: timeout, `test.use` i zbieranie błędów konsoli,
które `afterEach` porównuje z pustą listą.

## Logowanie i farma

Sesja zostaje w `page.request`, więc przeglądarka jest od razu zalogowana. Wybierz jedno:

- `registerWithFarm(page, changes)`: prawie pusta mapa, najszybsza. Domyślny wybór.
  `changes` to pola `FarmState`, np. `{ coins: 99, objects: [...] }`. Stoi na niej domek, pickup
  i wysoka trawa na `GRASS`; `EMPTY` to puste pole.
- `registerPlayer(page.request)`: pełna mapa startowa, wolniejsza. Do draw calls i wyglądu całości.
- `registerPlayer`, a potem `storeFarm(email, { schemaVersion, revision, state })`: dosłowny zapis,
  także w starej wersji. Tylko przed `openGame`, bo gracz ma jedną farmę, a gra tworzy ją przy
  pierwszym otwarciu.
- `registerAccount(page.request)`: konto bez postaci, `/game` przenosi je do `/character`.

## Czekanie na scenę

- `openGame(page)` otwiera `/game` i czeka na etykietę mapy, czyli na narysowaną scenę.
  Po angielsku podaj etykietę: `openGame(page, 'Winter map of the settlement')`.
- Potem czekaj zawsze na warunek: `await expect.poll(() => selectedTile(page), SLOW).toEqual(EMPTY)`.
  `SLOW` to 60 s, bo programowy WebGL rysuje wolno. Nie używaj `waitForTimeout`.
- Gdy sprawdzasz, że nic się nie zmieniło, najpierw `twoFrames(page)`, potem odczyt.
- W `test.use`: `contextOptions: { reducedMotion: 'reduce' }` i niskie okno, np. 1280×480.
  W `test.describe.configure`: `timeout` od 180 000 ms.
  Do sklepu, rynku i HUD zostaw domyślne 1280×720: w niskim oknie ich przyciski są poza ekranem.

## Hak testowy

`window.__farmTest` istnieje tylko przy `DEV_PREVIEW=1`, co ustawia `playwright.config.ts`.
Typ jest w `src/game/scene/test-hook.tsx`. Hak tylko czyta scenę; klikaj prawdziwą myszą.

| Potrzeba | Użyj |
|---|---|
| środek pola na ekranie | `tileToScreen(page, tile)` |
| kliknięcie pola | `clickTile(page, tile)` |
| pole i czynność z menu | `choose(page, tile, 'Oczyść Energia: 1 Czas: 2:00')` |
| wybrane pole | `selectedTile(page)` |
| podświetlone pole | `hoverFrame(page)` |
| liczba modeli | `modelCounts(page)`, z domkiem i pickupem z `BUILDING_COUNTS` |
| postać: miejsce i animacja | `character(page)` |
| pasek czynności | `bar(page, 'Oczyszczanie')` |
| zapis na serwerze | `readFarm(page, offset)` |
| kamera | `page.evaluate(() => window.__farmTest?.view())` |

## Przesuwanie czasu

`page.clock.install()` przed `openGame`. Potem najpierw serwer, dopiero po nim przeglądarka:
`page.setExtraHTTPHeaders(clockHeader(offset))`, `page.clock.fastForward(ms)`.
`offset` to suma wszystkich przesunięć, `ms` tylko ostatnie. Wzór: `skip` w `full-loop.spec.ts`.

## Zrzuty i draw calls

- Do obejrzenia: tymczasowy `e2e/zz-<temat>.spec.ts` z `saveShot(page, 'nazwa')`. Zapisuje PNG
  w `SAMPLES_DIR` (pełna ścieżka `samples/...` ze zlecenia). Obejrzyj plik, a potem usuń test
  i sprawdź `git status`.
- `drawCalls(page)` czeka dwie klatki i czyta licznik razem z mapą cieni. Mierz na pełnej mapie,
  z bliska i po oddaleniu (wzór w `full-loop.spec.ts`). Limit: poniżej 200. Wynik 5 lub mniej
  oznacza zepsuty pomiar.

## Uruchamianie

Playwright sam nie buduje, więc po każdej zmianie kodu gry najpierw build. Z głównego katalogu
worktree, z portem i folderem na próbki ze zlecenia:

```sh
pnpm --filter web build
cd apps/web
PORT=<port> SAMPLES_DIR=<samples> pnpm exec playwright test e2e/camera.spec.ts \
  --workers=2 --output=<samples>/work/results
```

- Zawsze podaj `--workers`: 1 do zrzutów, pomiarów i `full-loop.spec.ts`, 2 do reszty, najwyżej 3.
- Nie używaj tu `pnpm e2e`: Turbo nie przekazuje `SAMPLES_DIR`.

## Pułapki

- Filtr to wzorzec całej ścieżki: `home` pasuje do wszystkiego w `/home/...`. Pisz `home.spec.ts`.
- Przekroczony czas pod obciążeniem to jeszcze nie błąd gry. Sprawdź `/proc/loadavg` i powtórz sam
  ten test z `--workers=1`.
- Ten sam obrazek może dać kilka odpowiedzi: nazwy plików zbieraj w `Set`.
- `[e2e] Waiting` oznacza, że blokadę trzyma inny worktree. Nie zatrzymuj go, swój przebieg
  uruchom odłączony (`setsid nohup`). Szczegóły: „Praca równoległa” w `docs/factory/README.md`.
