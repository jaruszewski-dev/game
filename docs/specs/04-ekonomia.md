# Ekonomia (MVP)

Status: zatwierdzony (2026-12-23); pozycje „PROPOZYCJA” przyjęte

Start: 50 monet, 20 energii.

## Uprawy
15/20/25/30 to ceny nasion. „Sprzedaż” to cena bazowa, od której rynek liczy cenę bieżącą.

| Uprawa | Nasiona | Wzrost | Sprzedaż | XP za zbiór | Od poziomu |
|---|---|---|---|---|---|
| zboże | 15 | 10 min | 20 | 3 | 1 |
| ziemniaki | 20 | 20 min | 28 | 5 | 2 |
| marchew | 25 | 30 min | 36 | 7 | 3 |
| pomidory | 30 | 40 min | 45 | 9 | 4 |

W sklepie na poziomie 1 są tylko nasiona zboża.

## Poziomy
XP za oczyszczanie = wydana energia. W uprawie XP daje tylko zbiór,
budowa grządki i sianie nie. Awans uzupełnia energię.

| Poziom | XP łącznie | Odblokowuje |
|---|---|---|
| 1 | 0 | zboże |
| 2 | 30 | ziemniaki |
| 3 | 80 | marchew |
| 4 | 150 | pomidory |
| 5 | 250 | (po MVP) |

## Energia
- Odnawianie: 1 energia co 3 minuty, maksimum 20. Awans uzupełnia do pełna.
- Zwrot energii po anulowaniu czynności nie może przekroczyć maksimum; nadwyżka przepada.

## Rynek
Gracz sprzedaje plony grze, nie innym graczom. Rynek ma wymagać decyzji: co siać, kiedy
i ile sprzedać. Liczby są startowe, do sprawdzenia w grze.

`cena = max(15, zaokrąglenie(cena bazowa × (wahanie × wydarzenie − nasycenie)))`

- **Wahanie:** zmienia się co godzinę, osobno dla każdej uprawy. To średnia losowań z bieżącej
  i poprzedniej godziny, każde od 0,6 do 1,4.
- **Wydarzenie:** co godzinę najwyżej jedno, dla jednej losowej uprawy: 10% szans na duży popyt
  (1,5) albo 10% na nadmiar towaru (0,7). Bez wydarzenia: 1.
- **Nasycenie:** każda sprzedana sztuka obniża cenę kolejnych sztuk tej uprawy o 0,05,
  najwyżej o 0,5. Co 10 minut znika wpływ jednej sztuki. Sztuki sprzedane ponad
  ten limit (10) nie wydłużają powrotu: pełna cena wraca najpóźniej po 100 minutach.
  Liczone osobno dla każdego gracza.
- **Cena minimalna:** 15 monet, czyli koszt nasion zboża, żeby gracz nie utknął bez monet.

Zakres ceny przed nasyceniem i wydarzeniami: zboże 15–28, ziemniaki 17–39, marchew 22–50,
pomidory 27–63. Sprzedaż poniżej kosztu nasion jest zamierzona.

Przykład: 5 zbóż przy cenie 20 to 20 + 19 + 18 + 17 + 16 = 90 monet.

- Wahania i wydarzenia są wspólne dla wszystkich graczy. Serwer wylicza je z godziny i tajnego
  ziarna, bez crona; ziarno nie trafia do klienta.
- Gracz widzi bieżącą cenę, strzałkę zmiany i czas do następnej. Gra nie podpowiada, czy czekać.

## DO USTALENIA
- Wydatki poza nasionami.
