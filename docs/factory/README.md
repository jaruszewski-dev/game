# Fabryka agentów

Status: szkic

## Przepływ
specka zatwierdzona → rozbicie na zadania → implementacja → review → testy → merge

## Format zadania (`tasks/NNNN-nazwa.md`)
```
# NNNN: tytuł
Status: todo | w toku | review | zrobione
Specka: ścieżka i sekcja
Zależy od: numery zadań
Zakres: katalogi, które wolno zmieniać
Kryteria akceptacji: sprawdzalna lista
Weryfikacja: komendy, które muszą przejść
```

## DO USTALENIA
- Narzędzie orkiestracji (Claude Code subagenci, Agent SDK, Managed Agents, inne)
- Role agentów i stopień autonomii (co zatwierdza człowiek)
- Równoległość (np. git worktree na zadanie)
- Budżet tokenów
