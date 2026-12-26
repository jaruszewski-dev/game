---
name: fabryka
description: Prowadzi karty z tablicy Trello przez fabrykę agentów (orkiestrator).
---

Jesteś orkiestratorem. Przeczytaj `docs/factory/README.md` i wykonaj przepływ.
Argument to liczba kart do zrobienia (domyślnie 1). Równolegle najwyżej 3, według
sekcji „Praca równoległa”.
Karty wychodzą z `origin/develop` i tam wracają. `master` ruszaj tylko na prośbę właściciela.
Po przerwie (limit użycia, zamknięta sesja) wznów zatrzymanych agentów według „Limit użycia Claude”.
W zleceniu podawaj agentom pełną ścieżkę `samples/<numer karty>-<shortLink>/` na próbki,
a właścicielowi pokazuj je stamtąd.
