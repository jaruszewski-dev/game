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
Wymaga Node 24, pnpm i Dockera.

```sh
pnpm install
cp .env.example .env
docker compose up -d --wait
pnpm db:migrate
pnpm dev
```

Postgres działa na `127.0.0.1:5433` i jest wspólny dla wszystkich worktree.

## Wideo i obrazy strony głównej
Po zmianie modeli nagrywa je od nowa jedna komenda. Wymaga `ffmpeg` i przeglądarki Playwrighta
(`pnpm --filter web exec playwright install chromium`):

```sh
pnpm --filter web record:video
```

Wynik trafia do `apps/web/public/video` i `apps/web/public/gallery`. Najlepszą jakość (1080p) daje
ffmpeg z `libx264`; bez niego skrypt używa `libopenh264` i nagrywa w 720p. Przebieg ujęć podgląda
się pod `/dev/video`, a pozostałe opcje są na początku `apps/web/scripts/record-video.ts`.

## Dźwięki
Efekty i muzyka powstają w kodzie (`apps/web/src/game/sound`). Odsłuch pod `/dev/sound`, a pliki
WAV zapisuje:

```sh
pnpm --filter web export:audio <katalog>
```
