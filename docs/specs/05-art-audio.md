# Art i audio

Status: zatwierdzony (2026-12-23); pozycje „PROPOZYCJA” przyjęte

## Klimat (ustalony)
Zima, śnieg na ziemi, padające płatki, cartoon low-poly. Chłodne światło z ciepłymi akcentami.
Setting: sowiecka zima, ciepło i z humorem. Bez prawdziwych symboli państwowych i partyjnych
(np. sierpa i młota), wizerunków przywódców i kopiowania istniejących plakatów.

## Interfejs
Ekrany od pierwszej wersji powstają w motywie gry, nie w domyślnym wyglądzie przeglądarki.

- **Materiały:** emaliowane tabliczki, malowana blacha, nity, lekko zużyte krawędzie;
  na górnych krawędziach okien i przycisków czapy śniegu, przy krawędziach szron.
- **Kolory:** przygaszona czerwień, kremowa biel, stalowy granat, musztardowy akcent.
  Zdefiniowane raz, spójne z paletą sceny.
- **Litery:** nagłówki plakatowe, blokowe; zwykły tekst prostą, czytelną czcionką.
  Czcionki z polskimi znakami, na wolnej licencji zapisanej w repo, serwowane lokalnie.
- **Komponenty:** przycisk, pole tekstowe, lista wyboru, okno, pasek postępu, licznik, ikona,
  komunikat błędu. Ekrany używają tylko ich; brakujący dodaje się do wspólnego zestawu.
- **Stany:** zwykły, najechany, wciśnięty, fokus, nieaktywny, błąd.
- **Czytelność:** ozdoby nie zasłaniają treści, kontrast tekstu WCAG AA, obsługa klawiaturą.
- Ozdoby w CSS i SVG tworzonych w repo. Strona podglądu komponentów do akceptacji przez właściciela.

## Tło logowania
- Pod formularzem logowania i rejestracji zapętlona, zimowa animacja bez dźwięku: ośnieżona
  osada na skraju puszczy, padający śnieg, dym z komina, ciepłe światło w oknach.
- Zbudowana z modeli i palety gry: scena na żywo albo film z niej nagrany. Bez cudzych nagrań.
- Pętla bez widocznego przeskoku. Formularz działa od razu, zanim tło się wczyta.
- Nieruchomy obraz, gdy użytkownik ogranicza animacje w systemie albo tło się nie wczyta.

## Otoczenie mapy
Mapa nie leży na białej równinie i nie lewituje. Krawędzie wynikają z krajobrazu:

- **Zachód i południe (przód kadru):** nieregularny, ziemisty brzeg z kamieniami, suchą trawą
  i krzakami, niżej zamarznięte jezioro w odcieniach błękitu: pęknięcia, kry, przeręble,
  drewniany pomost i czerwona łódka.
- **Północ i wschód (tył kadru):** gęsta puszcza, ciemniejąca w głębi, i dwie chaty z dymem
  z komina i światłem w oknach. Ziemia między drzewami jest ciemna, z płatami śniegu.
- Nic w otoczeniu nie zasłania pól ani nie wygląda jak przeszkoda do usunięcia: granica mapy
  jest czytelna, a tło spokojniejsze i ciemniejsze niż mapa.
- Świat wypełnia cały ekran przy każdym dozwolonym położeniu kamery.

## Domek gracza i pickup
- **Domek:** chata z bali z niebieskimi okiennicami i śniegiem na dachu, ciepłe światło w oknach,
  dym z komina. Okna i ganek od strony kamery. Inny wariant niż chaty w puszczy.
- **Pickup:** zielony, obły, w stylu dawnych aut dostawczych, przodem do kamery. Czerwone kołpaki,
  jasne reflektory, śnieg na dachu, masce i burtach, na pace skrzynki z plonami i worek.
  Projekt własny: bez marek, znaczków i kopiowania istniejącego modelu.
- Dym nie porusza się, gdy użytkownik ogranicza animacje w systemie.

## Modele (PROPOZYCJA: generowane w kodzie)
- Geometria budowana w three.js: trawa, krzaki, trzy rodzaje drzew, grządki, etapy wzrostu upraw.
- Postać z prostych brył, z wymiennymi fryzurami i kolorem włosów (RGB); proste animacje w kodzie.
- Wspólna paleta kolorów w jednym pliku. Warianty drzew i krzaków z ziarna losowości.
- Każdy model za wspólnym interfejsem, żeby dało się go podmienić na `.glb`.
- Strona podglądu modeli do akceptacji przez właściciela.

## Audio (PROPOZYCJA: syntezowane)
- Efekty (koszenie, rąbanie, sianie, zbiór, klik) i spokojna zimowa pętla muzyczna przez Web Audio.
- Osobne wyciszanie muzyki i efektów.
- Ocenia właściciel; co brzmi źle, zastępujemy nagraniami CC0.
