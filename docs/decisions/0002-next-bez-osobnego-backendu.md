# 0002: Next.js bez osobnego backendu, całość w TypeScripcie

Status: przyjęta

## Kontekst
MVP jest solo, bez realtime, lokalne. Konta są dostępne dla każdego.
Rozważany był backend w Go; wybrano TypeScript.

## Decyzja
API w route handlerach Next.js, dane w PostgreSQL. Reguły gry w `packages/game-core`,
niezależnym od frameworka. Serwer weryfikuje każdą komendę.

## Skutki
Jeden język, jedna aplikacja, reguły współdzielone przez klienta i serwer. Gdy pojawi się
realtime lub zadania w tle, dokładamy `apps/server` korzystający z tych samych paczek.
