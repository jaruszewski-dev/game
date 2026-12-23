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
