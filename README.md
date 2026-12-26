# Osada (nazwa robocza)

Webowa gra o budowaniu osady na pograniczu, w gatunku znanym z gier społecznościowych z Facebooka.
Oryginalny świat, postacie, grafika i muzyka.

## Układ
- `apps/` – aplikacje (klient gry, serwer, narzędzia)
- `packages/` – współdzielone biblioteki (logika gry, typy, dane)
- `docs/specs/` – specyfikacje, źródło prawdy
- `docs/decisions/` – decyzje architektoniczne (ADR)
- `docs/factory/` – przepływ fabryki agentów (zadania są na Trello)

## Uruchomienie lokalne
Wymaga Node 24, pnpm 11 (np. przez `corepack enable`) i Dockera z Compose. W katalogu sklonowanego repo:

```sh
pnpm install
cp .env.example .env
docker compose up -d --wait
pnpm db:migrate
pnpm dev
```

Gra działa pod `http://localhost:3000`: załóż konto (adres nie musi istnieć), stwórz postać i wejdź
na farmę. Okno przeglądarki musi mieć co najmniej 1280 px szerokości.

- **Inny port gry:** `PORT=3001 pnpm dev` i ten sam port w `BETTER_AUTH_URL` w `.env`; bez tego
  logowanie nie działa.
- **Baza:** Postgres działa na `127.0.0.1:5433` i jest wspólny dla wszystkich worktree. Zajęty port
  zmień w `.env` w obu liniach: `POSTGRES_PORT` i `DATABASE_URL`.
- **Zatrzymanie:** `Ctrl+C`, potem `docker compose down`. Dane zostają w wolumenie; z `-v` znikają.

## Testy
Baza musi działać; testy zakładają w niej własne, osobne bazy.

```sh
pnpm check
pnpm --filter web exec playwright install chromium
pnpm e2e
```

`pnpm check` to lint, typy, testy i build. Testy e2e same budują i uruchamiają grę na porcie 3100
(inny: `PORT=3101 pnpm e2e`). Rysują scenę bez karty graficznej, więc całość trwa długo; jeden plik
uruchamia `pnpm e2e -- full-loop`.

## Wideo i obrazy strony głównej
Po zmianie modeli nagrywa je od nowa jedna komenda. Wymaga `ffmpeg`, Dockera i przeglądarki
Playwrighta (`pnpm --filter web exec playwright install chromium`):

```sh
pnpm --filter web record:video
```

Wynik trafia do `apps/web/public/video` i `apps/web/public/gallery`. Scena rysuje się w 2560×1440,
a mniejsze rozdzielczości powstają z tego samego bezstratnego filmu. Każda ma trzy pliki:

| Plik | Co to jest |
|---|---|
| `game-<wysokość>p.av1.mp4` | AV1, 10 bitów |
| `game-<wysokość>p.h264.mp4` | zapasowy H.264 |
| `poster-<wysokość>p.webp` | pierwsza klatka |

`ffmpeg` musi mieć `libsvtav1`, a Docker musi działać: H.264 koduje `libx264` z kontenera, więc nie
trzeba go instalować. Skrypt dobiera jakość tak, żeby pliki zmieściły się w limicie ze specki.
Kodowanie trwa dłużej niż nagrywanie, a repozytorium pamięta każdą wersję plików, więc commituj je
dopiero, gdy jakość jest ustalona.
Próby kodowania bez nagrywania od nowa: najpierw `KEEP_FRAMES=1`, potem `FRAMES=plik.mkv`,
a `ONLY=h264` lub `ONLY=av1` ogranicza je do jednego formatu.

Przebieg ujęć podgląda się pod `/dev/video`, a pozostałe opcje są na początku
`apps/web/scripts/record-video.ts`.

## Dźwięki
Efekty i muzyka powstają w kodzie (`apps/web/src/game/sound`). Odsłuch pod `/dev/sound`, a pliki
WAV zapisuje:

```sh
pnpm --filter web export:audio <katalog>
```
