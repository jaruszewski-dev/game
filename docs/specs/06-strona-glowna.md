# Strona główna

Status: zatwierdzony (2026-12-24, zmiany 2026-12-26)

## Cel
Nowy gracz w kilka sekund widzi, jak wygląda gra, i zakłada konto. Powracający od razu się loguje.
Strona rozwija obecny ekran tytułowy pod `/`. Logowanie i rejestracja zostają na swoich ekranach.

## Układ
Przewijana strona w motywie z 05 (Interfejs), na tle ze śniegiem jak na ekranie logowania.

1. **Nagłówek:** zwykły pasek na górze strony, widoczny także przy przewijaniu. Z lewej nazwa gry
   (link na górę strony), z prawej przełącznik języka, „Zaloguj się” i „Załóż konto” (główny).
   Zastępuje wiszący szyld „Osada” z przyciskami.
2. **Wideo:** pod nagłówkiem jedno zdanie o grze i wideo na szerokość treści. Zdanie i początek
   wideo widać bez przewijania przy oknie 1280×720.
3. **Fabuła:** tekst poniżej.
4. **Jak się gra:** cztery kroki z obrazkami.
5. **Galeria:** 4-6 obrazów z gry: osada, karczowanie, uprawy, kreator postaci. Kliknięcie powiększa.
6. **Zachęta:** ponownie „Załóż konto” i „Zaloguj się”.
7. **Stopka:** w motywie gry, na razie tylko nazwa gry i rok. Układ ma miejsce na przyszłe linki
   (warunki korzystania, kontakt); do tego czasu bez pustych linków i zapowiedzi.

- Cała treść, razem z wideo i zawartością nagłówka oraz stopki, mieści się w jednej wspólnej
  szerokości: najwyżej 1200 px, na środku. Sekcje trzymają się tych samych krawędzi.
  Na całą szerokość okna są tylko tło oraz paski nagłówka i stopki.
- Pytań i odpowiedzi na razie nie ma na stronie; teksty czekają niżej.
- Przycisk logowania prowadzi do `/login`, rejestracji do `/register`.
- Zalogowany gracz zamiast nich widzi „Wejdź do gry” i „Wyloguj się”.
- Na razie tylko desktop: poniżej 1280 px zostaje obecny komunikat, także na stronie głównej.
- Nazwa gry: „Osada” (na razie), brana z jednego miejsca w tłumaczeniach, bez wpisywania w wideo.

## Wideo
Wyreżyserowane ujęcia z modeli, palety i świateł gry, nagrane do pliku skryptem z repo, więc po
zmianie modeli da się je odtworzyć. Bez cudzych nagrań. Pokazuje tylko to, co jest w grze lub w MVP.

| Ujęcie | Co widać |
|---|---|
| 1 | przelot nad ośnieżoną osadą, dym z kominów, światło w oknach |
| 2 | postać rąbie drzewo i kosi wysoką trawę, robi się polana |
| 3 | budowa grządki i sianie |
| 4 | uprawy rosną w przyspieszeniu |
| 5 | zbiór, kamera odjeżdża na uprawioną polanę |

- Razem 25-30 s, w pętli, bez dźwięku. Przejścia: podmuch śniegu zasłania i odsłania kadr.
- Bez napisów w obrazie, żeby jeden plik służył obu językom.
- Startuje samo, ma przycisk pauzy. Przy ograniczonych animacjach w systemie: nieruchomy kadr
  i przycisk odtwarzania.
- Najpierw widać nieruchomy kadr; strona działa, zanim wideo się wczyta i gdy się nie wczyta.
- Trzy rozdzielczości: 1280×720, 1920×1080 i 2560×1440. Przeglądarka pobiera jedną, dobraną do
  szerokości wideo na stronie i gęstości pikseli ekranu, najmniejszą, która nie wymaga powiększania.
  Nieruchomy kadr jest dobierany tak samo.
- Obraz ostry, bez widocznych bloków i smużenia. Nowoczesny format (AV1 lub VP9) i zapasowy H.264
  dla przeglądarek, które go nie odtwarzają.
- Najwyżej 8, 12 i 18 MB, zależnie od rozdzielczości. Wideo poza ekranem jest zatrzymane.

Po ukończeniu HUD, sklepu i rynku można dodać ujęcia z prawdziwej rozgrywki.

## Teksty
W grze przez tłumaczenia. Ton: ciepło i z humorem.

### Fabuła
PL, „Zima, która się zasiedziała”:
> Na skraju puszczy stała kiedyś osada. Dymiło z kominów, skrzypiały wozy, a sąsiadka zawsze
> wiedziała, co kto ugotował na obiad. Potem przyszła zima. Miała zostać do marca.
>
> Marzec minął, a zima się rozgościła. Mieszkańcy zniknęli i nikt nie wie dokąd. Zostały
> zaspy, zarośnięte pola i jedna wolna chata z całkiem porządnym piecem.
>
> Teraz jest twoja. Chwyć siekierę, odkop ziemię i zasiej pierwsze zboże. Im więcej życia
> wróci na polanę, tym więcej dowiesz się o tych, którzy tu mieszkali.

EN, „The winter that overstayed”:
> There used to be a settlement at the edge of the forest. Chimneys smoked, carts creaked, and
> the neighbour always knew what everyone was having for dinner. Then winter came. It was
> supposed to leave in March.
>
> March went by and winter made itself at home. The villagers disappeared, and nobody knows
> where to. What is left is snowdrifts, overgrown fields and one empty cottage with a rather
> decent stove.
>
> It is yours now. Grab an axe, dig out the soil and sow your first grain. The more life
> returns to the clearing, the more you will learn about those who lived here.

### Jak się gra
| Krok | PL | EN |
|---|---|---|
| 1 | Karczuj: usuń trawę, krzaki i drzewa, żeby zrobić miejsce. | Clear: remove grass, bushes and trees to make room. |
| 2 | Siej: zrób grządkę i wybierz nasiona. | Sow: build a bed and pick your seeds. |
| 3 | Zbieraj: rośliny rosną także wtedy, gdy cię nie ma. | Harvest: crops keep growing while you are away. |
| 4 | Sprzedawaj: ceny na rynku zmieniają się co godzinę. | Sell: market prices change every hour. |

### Pytania i wymagania
Na później: na razie nie ma ich na stronie.

| Pytanie | PL | EN |
|---|---|---|
| Ile to kosztuje? / How much does it cost? | Nic. W tej wersji gry nie ma płatności. | Nothing. This version of the game has no payments. |
| Na czym zagram? / What can I play on? | Na komputerze, w przeglądarce, w oknie szerokim na co najmniej 1280 px. | On a computer, in a browser window at least 1280 px wide. |
| Czy muszę coś instalować? / Do I need to install anything? | Nie, wystarczy konto. | No, an account is all you need. |
| Czy gram z innymi? / Do I play with others? | Na razie to gra dla jednej osoby. | For now it is a single-player game. |
| W jakich językach? / Which languages? | Po polsku i angielsku. | Polish and English. |

## Jakość
- Tytuł, opis i obraz podglądu strony przy udostępnianiu linku.
- Nagłówki po kolei, obsługa klawiaturą, kontrast WCAG AA, opisy obrazów w obu językach.
