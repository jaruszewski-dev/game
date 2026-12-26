# Rozgrywka (MVP)

Status: zatwierdzony (2026-12-23); pozycje „PROPOZYCJA” przyjęte

## Start
- Po pierwszym logowaniu kreator postaci: płeć, podstawowa fryzura, kolor włosów z koła RGB (brwi w tym samym).
- 20 energii, 50 monet, jedna postać (jedyny robotnik).

## Robotnik
- Wykonuje jedną czynność naraz; w trakcie nie może zacząć innej.
- Wzrost roślin nie zajmuje robotnika.
- Kolejka: 3 czynności, licząc trwającą. Po MVP więcej miejsc za mikropłatność, więc limit jest parametrem gracza.
- PROPOZYCJA: energia schodzi przy dodaniu do kolejki, anulowanie ją zwraca (najwyżej do maksimum).

## Mapa
- 24×24, identyczna dla każdego gracza (stała definicja w `game-data`).
- Ok. 3/4 zarośnięte, od jednej strony (północny wschód); postać startuje po przeciwnej, nie na środku.
- Blisko startu trawa, krzaki i małe drzewa; duże drzewa głównie z tyłu, pojedyncze też blisko.
- Każda przeszkoda zajmuje 1×1.
- Leży na cyplu: od zachodu i południa zamarznięte jezioro, od północy i wschodu puszcza.
  Otoczenie to dekoracja, nie da się na nim niczego robić.

### Domek gracza i pickup
- Stoją na mapie od początku, blisko startu, u każdego gracza w tym samym miejscu. Na razie są
  dekoracją: nie da się ich kliknąć, przesunąć ani usunąć.
- Domek zajmuje 3×3 pola przy zachodnim brzegu, a pickup 2×3 pola na południe od niego, z jednym
  rzędem wolnych pól pomiędzy. Przy starcie na `(4, 21)` to pola `x` 0–2, `y` 15–17 i `x` 0–1, `y` 19–21.
- Na zajętych polach nie ma przeszkód i nie da się nic zrobić: ani oczyszczać, ani budować
  grządki, ani siać. Nie da się ich też zaznaczyć. Pilnują tego reguły gry, nie tylko ekran.
- Postać obchodzi domek i pickup. Droga nie zmienia czasu czynności.
- Miejsce na grządki przy starcie zostaje wolne.
- Farma zapisana, zanim się pojawiły: obiekty z zajętych pól znikają, a zaplanowane tam czynności
  są anulowane ze zwrotem energii (najwyżej do maksimum).

## Oczyszczanie
| Przeszkoda | Energia | Czas |
|---|---|---|
| wysoka trawa | 1 | 2:00 |
| krzaki | 2 | 2:30 |
| uschnięte drzewo | 2 | 5:00 |
| małe drzewo | 4 | 10:00 |
| duże drzewo | 6 | 15:00 |

## Uprawa
1. Grządka (1×1) na oczyszczonym polu: 1 energia, 5:00.
2. Zasianie (tylko na grządce): 1 energia, 0:30, koszt nasion.
3. Wzrost (czasy w 04-ekonomia).
4. Zbiór: 1 sztuka produktu.
- Zbiór: 0 energii, 0:10. Grządka zostaje, rośliny nie więdną.

## Poza MVP
Samouczek, questy i postacie niezależne.

## Postać i sklep
- Po 3 fryzury na płeć.
- Nasiona kupuje się w sklepie do ekwipunku; sianie zużywa jedno. Plon trafia do ekwipunku.
- Plony sprzedaje się na rynku po zmiennej cenie (zasady w 04-ekonomia).

## Ekwipunek
- 5 slotów. W slocie jest jeden rodzaj przedmiotu: nasiona albo plon jednej uprawy, najwyżej 30 sztuk.
- Powyżej 30 sztuk ten sam przedmiot zajmuje kolejny slot.
- Kolejność jest stała: najpierw nasiona, potem plony, w kolejności upraw. Pusty slot jest na końcu.
- Gdy coś się nie mieści, gra odmawia z komunikatem: nie da się kupić nasion ani zlecić zbioru.
  Nic nie przepada, bo plony nie więdną i czekają na grządce.
- Zaplanowane i trwające czynności rezerwują miejsce: zbiór na swój plon, sianie na nasiono, które
  wróci po anulowaniu. Dzięki temu zbiór i anulowanie zawsze się udają.
- Farma zapisana wcześniej, której rzeczy zajmują więcej niż 5 slotów, niczego nie traci. Widać
  wszystkie jej sloty, a dokładać można dopiero, gdy zrobi się miejsce.
- Slot na razie tylko pokazuje opis. Sieje się z menu pola.

## Pogoda
Zima: śnieg na ziemi i padające płatki.
