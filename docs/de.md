# QUB Quimper

## Überblick

Diese Integration bringt **QUB** in Gladys: die Busse von Quimper Bretagne Occidentale (Quimper, Ergué-Gabéric, Briec, Pluguffan, Plomelin…), QUB City und die Überlandbusse BreizhGo des Busbahnhofs. Sie liefert die **nächsten Abfahrten, in Echtzeit korrigiert, mit ihrer Verspätung**, an den Haltestellen deiner Wahl (drei im Formular, bis zu 10 weitere per Schaltfläche), gefiltert nach Linie und Richtung. Sie verfolgt auch die **Verkehrslage** von bis zu sechs Linien (normal, Verkehrsinformation, gestört, stark gestört) nach den Meldungen von QUB: Umleitungen, nicht bediente Haltestellen, Bauarbeiten, Sonderfahrpläne. Jede Haltestelle und jede Linie wird ein Gerät, das du auf einem Dashboard anzeigen und in Szenen nutzen kannst.

Die Daten stammen aus den **offiziellen Open Data von QUB**, veröffentlicht auf `transport.data.gouv.fr` unter der Open Database License (ODbL): kein Konto, kein Schlüssel. Der **Fahrplan** (GTFS) wird einmal am Tag heruntergeladen, wenn er sich geändert hat, und von der Integration gespeichert. Die **Echtzeit** (GTFS-RT) des ganzen Netzes wird in **einer einzigen Anfrage für alle verfolgten Haltestellen** gelesen, standardmäßig jede Minute (alle 10 Minuten, solange keine Haltestelle in der nächsten halben Stunde etwas ankündigt, also nachts). Die Meldungen werden alle 5 Minuten gelesen.

Eine Abfahrt wird **in Echtzeit verfolgt**, bis etwa zwei Stunden bevor sie abfährt: Ihre geschätzte Zeit und ihre Verspätung werden angegeben. Davor gilt der **Fahrplan**, markiert mit „(Fahrplan)“. **Ausgefallene Fahrten** und **nicht bediente Haltestellen** (Umleitungen) werden gemeldet.

Dies ist eine **Cloud**-Integration: Sie kontaktiert `www.data.gouv.fr` / `static.data.gouv.fr` (Fahrplan), `feed-qub-quimper.ratpdev.com` (Echtzeit) und `notify.ratpdev.com` (Meldungen), die Server von RATP Dev, dem Betreiber des Netzes. Sonst verlässt nichts dein Netzwerk.

## Voraussetzungen

- Gladys Assistant 5.3.0 oder neuer.
- Sonst nichts: Die Open Data von QUB brauchen weder Konto noch Schlüssel.

## Konfiguration

| Feld                | Was einzugeben ist                                                                                                           |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Haltestelle 1, 2, 3 | Der Name der Haltestelle, wie er dort steht („Résistance“, „Gare Routière“), oder die Kennung eines Bahnsteigs („qmpresi0“). |
| Linie               | Nur diese Linie: „A“, „3“, „P172“ oder „QUB City“. Leer: alle Linien der Haltestelle.                                        |
| Richtung            | Nur die Ziele, die diese Wörter enthalten: „Kerjestin“, „Gourvily \| Université“. Leer: beide Richtungen.                    |
| Verfolgte Linien    | Die Linien, deren Verkehrslage du verfolgst, höchstens sechs: „A, B, 3, QUB City“.                                           |
| Lesen der Echtzeit  | Alle 30 Sekunden, jede Minute, alle 2 Minuten oder alle 5 Minuten.                                                           |
| Sprache der Texte   | Namen der Geräte, Zusammenfassungen und Ausgaben der Szenen. Haltestellennamen und Verkehrsmeldungen bleiben Französisch.    |

Eine Haltestelle fasst die Bahnsteige eines Namens an einem Ort zusammen: „Résistance“ liefert beide Richtungen der Linien, die dort halten. Die Bahnsteige des Busbahnhofs ergeben eine Haltestelle, „Gare Routière“. Gibt es denselben Namen an mehreren Orten („Ty Nevez“ in Guengat, Landrévarzec und Plogonnec), ergibt das mehrere Haltestellen: Gib dann die Kennung eines ihrer Bahnsteige ein. Die Schaltfläche **Haltestelle suchen** liefert die Haltestellen mit einigen Wörtern, mit den Kennungen ihrer Bahnsteige und ihren Linien („Gare Routière [qmpgrou3, qmpgrou4] → 943, 951, 953“). Einige Wörter genügen, wenn nur eine Haltestelle sie enthält. **Verbindung testen** fragt den Fahrplan erneut ab und liest jede Haltestelle und jede Linie sofort.

Eine Linie wird geschrieben wie auf dem Bus: „A“, „3“, „12“, „D1“ (sonntags), „P172“ (Schulfahrten), „951“ (Überlandbusse BreizhGo des Busbahnhofs). Der Stadtbus heißt „QUB City“ („city“ geht auch).

Mehr Haltestellen als die drei des Formulars (Zuhause, Arbeit, Schule…): **Haltestelle hinzufügen** nimmt dieselben drei Felder — Haltestelle, Linie, Richtung — und verfolgt bis zu 10 weitere Haltestellen. **Haltestellen auflisten** zeigt alle verfolgten Haltestellen, nummeriert; **Haltestelle entfernen** nimmt diese Nummer (oder den Namen). Die hinzugefügten Haltestellen werden in der Konfiguration von Gladys gespeichert und sind so in seinen Sicherungen enthalten.

## Verwendung

### Geräte

Lege im Tab **Entdecken** die gewünschten Geräte an:

- **QUB \<Haltestelle\>**: die nächste Abfahrt als Text („A → Kerjestin · 3 Min. (+2 Min. Verspätung)“), die Wartezeit der nächsten Abfahrt und der folgenden (Minuten) und die Verspätung der nächsten (Minuten, nur veröffentlicht, wenn sie in Echtzeit verfolgt wird);
- **QUB Linie A**, **QUB Linie 3**, **QUB City**…: die Verkehrslage als Text („Gestörter Betrieb: Ligne 3 - travaux 09/12“) und die Zahl der laufenden Verkehrsmeldungen.

Nachts, ohne Abfahrt in den nächsten drei Stunden, zeigt das Gerät die erste Abfahrt am Morgen.

### Verkehrslage

QUB veröffentlicht **Meldungen**: einen Titel, einen Text, die betroffenen Linien und ihre Zeiträume. Der Zustand einer Linie ergibt sich aus ihrer schwersten laufenden Meldung: **stark gestört** bei einer Unterbrechung, **gestört** bei einer Umleitung, nicht bedienten Haltestellen, eingeschränktem Betrieb oder Verspätungen, sonst **Verkehrsinformation** (neue Haltestelle, Sonderfahrplan); **normal** ohne Meldung. Eine Meldung, die in den nächsten drei Tagen beginnt, wird als „demnächst“ gezeigt. Die Zeiträume sind die, die QUB veröffentlicht: Eine Meldung „dienstags, freitags und samstags vormittags“ zählt über ihre ganze Dauer.

### Dashboard-Widgets

![Das Widget der QUB-Abfahrten an Résistance und das Widget der QUB-Verkehrslage der Linien (generierte Illustration, kein Screenshot)](https://raw.githubusercontent.com/William-De71/gladys-qub-quimper/main/docs/assets/widgets.de.png)

- **QUB Abfahrten**: die nächsten Abfahrten einer Haltestelle, kompakt. Eine Zeile pro Linie und Ziel, mit ihren nächsten zwei Abfahrten, jeweils mit Einheit („2 Min. · 17 Min.“; die Uhrzeit ab einer Stunde Wartezeit: „23:55 · 00:05“). Eine Abfahrt an einem anderen Tag nennt ihren Tag („morgen 05:30“) und steht dann allein. Die in der nächsten Stunde ausgefallenen Fahrten und die nicht bedienten Haltestellen werden angezeigt („7 Min. · entfällt 22:58 · 22 Min.“) und färben die Zeile orange, wie eine Verspätung ab 5 Minuten. Ist eine Zeile zu lang, fällt zuerst die übernächste Abfahrt weg, dann die Ausfälle: Die nächste Abfahrt bleibt immer. Die Einstellung **Angezeigte Fahrten** legt die Zahl der Zeilen fest. Wähle eine verfolgte Haltestelle oder gib in den Widget-Einstellungen eine beliebige Haltestelle (und eine Linie) ein. Mit **Mehrere Haltestellen** zeigt ein Widget mehrere Haltestellengeräte: Die einer Haltestelle werden unter ihrem Namen zusammengefasst; bei verschiedenen Haltestellen beginnt jede mit einer Zeile mit ihrem Namen.
- **QUB Verkehrslage**: der Zustand jeder Linie, dann die laufenden Meldungen und die der nächsten drei Tage, mit ihrem Zeitraum. Tippe auf eine Karte für den vollen Text. Die verfolgten Linien, die in den Einstellungen eingegebenen oder die Linien A, B und C, wenn du keine verfolgst.

### Szenen

Auslöser, einmal pro Änderung (das erste Lesen dient nur als Ausgangswert):

- **QUB: Abfahrt bald**: Eine Abfahrt an einer verfolgten Haltestelle fährt in 2, 3, 5, 10, 15 oder 20 Minuten, gezählt nach der Echtzeit-Schätzung.
- **QUB: Abfahrt entfällt**: Eine Fahrt der nächsten Stunde an einer verfolgten Haltestelle entfällt oder bedient die Haltestelle nicht.
- **QUB: Linie gestört**: Eine verfolgte Linie wird gestört oder stark gestört.
- **QUB: wieder normal**: Keine laufende Störung mehr auf der Linie.
- **QUB: neue Verkehrsmeldung**: QUB veröffentlicht eine Meldung zu einer verfolgten Linie, aktuell oder demnächst.

Jeder liefert einen fertigen Satz, `{{triggerEvent.data.summary}}`, und seine Werte (Linie, Ziel, Uhrzeit, Verspätung, Titel, Text, Beginn und Ende…). Die Aktionen **QUB: nächste Abfahrten** und **QUB: Verkehrslage einer Linie** liefern dieselbe Art von Werten, für eine Nachricht oder eine Bedingung.

Beispiele:

- Wenn der Bus A Richtung Kerjestin in 10 Minuten an Résistance abfährt → die Flurlampe grün schalten.
- Wenn eine Abfahrt deiner Haltestelle entfällt oder Linie A umgeleitet wird → die Zusammenfassung vor dem Losgehen an dein Telefon schicken.
- Jeden Werktag um 7:30 → die nächsten Abfahrten deiner Haltestelle lesen und vom Küchenlautsprecher ansagen lassen.

### Transport

Nur Cloud: Die Daten kommen aus dem Internet. Der Fahrplan einmal am Tag, die Echtzeit des ganzen Netzes in einer Anfrage, die Meldungen alle 5 Minuten.

## Fehlerbehebung

- **„Unbekannt oder mehrdeutig“**: Nutze **Haltestelle suchen** und kopiere den genauen Namen oder eine Bahnsteigkennung (ein Name an mehreren Orten braucht eine Bahnsteigkennung); bei einer Linie ihren Namen wie auf dem Bus („A“, „3“, „QUB City“).
- **„(Fahrplan)“ bei einer Abfahrt**: Die Fahrt wird noch nicht in Echtzeit verfolgt, oder QUB verfolgt sie nicht (die Überlandbusse BreizhGo, manche Schulfahrten); die Zeit ist die des Fahrplans.
- **Keine Abfahrt in der eingegebenen Richtung**: Die Ziele sind die auf den Fahrzeugen („Kerjestin“, „Petit Guelen“, „QUIMPER Résistance“); leere die Richtung, um alle zu sehen.
- **„Die Open Data von QUB antworten nicht“**: Die Integration versucht es bei jedem Lesen erneut; bis dahin kommen die Abfahrten aus dem gespeicherten Fahrplan.
- **Ein Problem melden**: Drücke **Diagnose**, kopiere dann die Zeilen, die mit „QUB diagnostic“ beginnen, aus dem Tab Protokolle in ein GitHub-Issue oder eine Antwort im Forum, mit den Versionen von Gladys und der Integration.
