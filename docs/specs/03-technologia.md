# Technologia

Status: zatwierdzony (2026-12-23); pozycje „PROPOZYCJA” przyjęte

## Założenia MVP
- Gra dla każdego, konto na e-mail i hasło. Bez wysyłania e-maili. Facebook/Google później.
- Solo, bez interakcji między graczami, bez płatności.
- Tylko desktop, minimalna szerokość okna 1280 px. Poniżej: komunikat zamiast gry.
- Dwa języki: polski i angielski, przełączane w grze.
- Mapa 24×24 kafelki, w przyszłości dokupowanie terenów.
- Działa lokalnie. Hosting do ustalenia.
- Świat w 3D: cartoon low-poly, kamera ze stałym kierunkiem.

## Architektura
Jedna aplikacja Next.js w TypeScripcie. Uzasadnienie: `docs/decisions/0002-next-bez-osobnego-backendu.md`.

```
apps/web              Next.js: strony, UI, scena 3D, API, auth
packages/game-core    reguły gry: czysty TypeScript, bez React, Next, three i bazy
packages/game-data    definicje upraw, budynków, questów (dane + schematy zod)
packages/db           schemat Drizzle, migracje, dostęp do danych
```

Zależności tylko w jedną stronę: `web → db → game-core → game-data`.

## Stack
Wersje sprawdzone 2026-12-23; dokładne przypina lockfile.

| Obszar | Wybór |
|---|---|
| Runtime, paczki | Node 24, pnpm 11, Turborepo 2 |
| Język | TypeScript, `strict` |
| Aplikacja | Next.js 16 (App Router), React 19.3 |
| 3D | three 0.188, @react-three/fiber 9, @react-three/drei 10 |
| Stan klienta, UI | zustand 5, Tailwind CSS 4 |
| Tłumaczenia | next-intl 4 |
| Baza | PostgreSQL w Docker Compose, Drizzle ORM |
| Auth | Better Auth |
| Walidacja | zod 4 |
| Testy | Vitest (jednostkowe, integracyjne), Playwright (e2e) |
| Lint i format | Biome |

## Model gry
Serwer jest autorytatywny. Klient nigdy nie przysyła wyniku, tylko komendę.

1. Klient wysyła np. `{ commandId, revision, command: { type: "harvest", x, y } }`.
2. Klient od razu pokazuje przewidywany wynik, licząc go przez `game-core`.
3. `POST /api/commands` sprawdza sesję i schemat zod, blokuje wiersz farmy, wywołuje
   `applyCommand(state, command, now)` i zapisuje stan w jednej transakcji.
4. Odmowa lub niezgodna `revision`: klient pobiera stan z serwera i nadpisuje swój.

Komendy jednego klienta idą po kolei. Powtórzony `commandId` nie działa drugi raz.

Czas: uprawy, budowy i energia mają znaczniki czasu serwera, liczone przy odczycie, bez crona.
`game-core` nie czyta zegara ani bazy; `now` i ziarno losowości dostaje z zewnątrz.

Nazwy i opisy w `game-data` to klucze tłumaczeń.

## Dane
- `user`, `session`, `account`: zarządzane przez Better Auth; `user` ma dodatkowe pola
  `locale` i `appearance` (JSONB, wygląd postaci). `appearance` jest puste do czasu kreatora, zapisuje je
  raz `POST /api/character`, a Better Auth o nim nie wie
- `farm`: `user_id`, `revision`, `schema_version`, `state` (JSONB), `updated_at`
- `command_log`: `farm_id`, `command_id` (unikalne w farmie), `payload`, `result`, `created_at`;
  `result` (JSONB) to sprzedane sztuki i zarobione monety, puste dla innych komend. Dzięki niemu
  powtórzona sprzedaż zwraca ten sam wynik

Stan farmy to jeden dokument, walidowany zod. Zmiana jego kształtu podbija `schema_version`
i wymaga migracji w `game-core`, bo farmy są zapisane w bazie.

## Mapa
- Start: 24×24 kafelki.
- Osie: `x` rośnie na wschód, `y` na południe; `(0, 0)` to północno-zachodni róg mapy startowej.
  W scenie 3D `worldX = x`, `worldZ = y`.
- Stan przechowuje listę odblokowanych prostokątów, a współrzędne mogą być ujemne,
  więc dokupienie terenu nie przesuwa istniejących obiektów.
- Samo kupowanie terenu jest poza MVP. Nowe tereny najłatwiej dodać od strony puszczy
  (północ i wschód), bo tam nie ma jeziora.
- Farmy zapisane na mapie 32×32 (`schema_version` poniżej 3) zakładamy od nowa przy pierwszym
  odczycie lub komendzie: nowa farma 24×24, 50 monet, pełna energia, poziom 1, pusta kolejka
  i ekwipunek; konto i postać zostają.

## Auth
- E-mail i hasło (Better Auth), bez weryfikacji adresu, sesja w ciasteczku httpOnly.
- Limit prób logowania i rejestracji włączony.
- Brak resetu hasła w MVP.
- Adresy są niezweryfikowane: przy podpięciu Facebook/Google nie łączymy kont
  automatycznie po samym e-mailu.

## Języki
- `pl` i `en`; domyślnie z przeglądarki, wybór zapisany na koncie.
- Żadnych tekstów na sztywno w komponentach. API zwraca kody błędów, nie zdania.
- Test sprawdza, że oba pliki tłumaczeń mają te same klucze.

## Scena 3D
- Teren to siatka kafelków; logika zna tylko współrzędne siatki.
- Kamera w grze ma stały kierunek i nachylenie: patrzy po skosie, z południowego zachodu na
  północny wschód, ok. 42° w dół. Nie da się jej obrócić ani pochylić.
- Gracz przesuwa widok w każdą stronę ekranu (góra, dół, lewo, prawo) i przybliża albo oddala
  kółkiem. Największe oddalenie pokazuje całą mapę z brzegiem jeziora i skrajem puszczy.
- Punkt, na który patrzy kamera, nie wychodzi poza mapę (sama kamera może stać za jej krawędzią).
- Podglądy modeli i kreator postaci mają własną kamerę i zachowują obrót.
- Modele generowane w kodzie (patrz 05), z możliwością podmiany na `.glb`; powtarzalne przez instancing.
- Klikanie przez raycasting. Menu i HUD to HTML nad canvasem.
- Scena ładowana tylko po stronie klienta.
- Cel: 60 FPS, poniżej 200 draw calls przy typowej farmie.
- Zewnętrzne assety tylko CC0 (lub równie swobodne), z licencją zapisaną w repo.

## Lokalne uruchomienie
`docker compose up -d` (Postgres), `pnpm db:migrate`, `pnpm dev` (Next.js).
Konfiguracja w `.env`, wzór w `.env.example`. Wymaga Node 24 i Dockera.

## Testy i bramka jakości
Zadanie jest skończone, gdy przechodzą `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.
Każda komenda gry ma testy w `game-core`, w tym przypadki odmowy. E2E: rejestracja, logowanie, zebranie plonu.

## Poza MVP
Telefony i dotyk, sąsiedzi, płatności, logowanie społecznościowe, wysyłka e-maili,
kupowanie terenu, realtime, hosting.

## Ryzyka
- TypeScript 7 jest nowy; zgodności z Next.js nie sprawdzono. Pierwsze zadanie to weryfikuje, w razie problemów zostajemy przy 6.
- @react-three/fiber 9.8 wymaga React poniżej 19.4.
