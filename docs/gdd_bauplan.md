# Game Design Document (GDD): Mobile Automobil-Wirtschaftssimulation (`v0.0.1` Bauplan)

> [!IMPORTANT]
> Dieses Dokument bildet das abgestimmte Konzept-Fundament für **v0.0.1 (1900 Q1 – 1935 Q4)** und definiert gleichzeitig alle Datenstrukturen sowie Erweiterungs-Hooks für die nahtlose Langzeit-Skalierung bis **2025+**.

---

## 1. Vision, Scope & MVP-Abgrenzung (`v0.0.1`)

### 1.1 Spielziel & Kernerlebnis
Wir entwickeln eine historische Automobil-Wirtschafts- und Konstruktionssimulation für **Android-Smartphones** (umgesetzt als **Offline-First PWA**). Sie kombiniert die mathematisch-historische Tiefe von *GearCity* (reale Erfindungen, Makro-Krisen, Baukasten-Entwicklung, regionale Märkte) mit einer konsequent **daumenfreundlichen Mobile-UX** (5-Tab-Navigation, Bottom Sheets, Live-Radar-Charts und parametrische Fahrzeug-Silhouetten statt überladener Desktop-Tabellen).

### 1.2 Zeitrahmen & Epochen im MVP (`v0.0.1`)
- **Spielbarer MVP-Zeitraum:** **1900 Q1 – 1935 Q4** (36 Jahre = **144 Quartalsrunden**).
- **Langzeit-Kompatibilität:** Alle JSON-Schemas, Normalisierungsformeln und CSS-Themes sind von Tag 1 an auf **1900 – 2025+ (500+ Quartale)** ausgelegt.

| Epoche | Zeitraum | Theme-ID | Visuelle Anmutung | Freigeschaltete Kernthemen & Subsysteme |
| :--- | :--- | :--- | :--- | :--- |
| **1. Pionier- & Manufaktur-Ära** | 1900–1913 | `era-1900s` | Pergament/Blaupause, Serif & Schreibmaschine, Messing- & Tinten-Akzente | Kern-Quartett: **Motor, Getriebe, Chassis, Karosserie**; Manufaktur & erste Serienfertigung; frühe Steuer-PS-Gesetze (RAC 1910) |
| **2. Krieg, Fließband & Goldene Zwanziger** | 1914–1928 | `era-1920s` | Industrielle Werkskarte / früher Art-Déco-Übergang, Stahlblau & Ocker | **Fließbandfertigung**, Rüstungs-/Kriegswirtschaft (1914–18), Elektrostarter, Vierradbremse, geschlossene Limousinen, frühes **Sicherheits-Subsystem** |
| **3. Weltwirtschaftskrise & Stromlinie** | 1929–1935 | `era-1930s` | Strenges Art Déco (Chrom, Schiefer, Gold/Kupfer, geometrische Display-Typo) | Ganzstahlkarosserie, **Aerodynamik/Stromlinie**, Pflicht-Sicherheitsglas, Überkapazitäten & Krisen-Restrukturierung nach dem Crash 1929 |
| *Zukunft (Post-MVP)* | *1936–2025+* | *`era-1950s` bis `era-2020s`* | *Mid-Century → Analog-Tech → Retro-Digital → Modern CAD/Glassmorphism* | *Subsysteme: `safety` (Gurte/ABS/Airbags/ESP), `emissions` (Kat/Euro 1–7), `electronics` (Infotainment/ADAS), `ev_battery` (E-Antrieb)* |

### 1.3 Funktionsumfang bereits in `v0.0.1`
Im MVP sind bewusst **alle zentralen Spielmechaniken** in schlanker, geschliffener Form enthalten:
1. Alle **14 historischen Weltregionen** (mit 5-Jahres-Fakten-Ankern und Quartals-Interpolation).
2. **Baukasten-Konstruktion & Plattform-Sharing** inkl. parametrischer **2D-SVG-Silhouetten** und Live-6-Achsen-Radar.
3. **3-Stufen-Regulierungssystem** (Verbote, Strafsteuern, Sicherheitsrating), **Rückrufaktionen** und **riskante Grauzonen-Entscheidungen**.
4. **Regionale Fabriken** (Fertigungsstufen, Retooling, Zölle/Fracht) + **Make-or-Buy-Zulieferer** (historische Vorbilder).
5. **Patente & Lizenzmarkt** (Exklusiv vs. Lizenzvergabe an KI / Lizenznahme von KI).
6. **Historische Vorstands-Events** mit echten Trade-offs.
7. Alle **4 Abteilungsleiter (Smart Automation)** mit konfigurierbaren Wenn-Dann-Regeln.
8. **Historisch inspirierte KI-Marken** (mit originalen Vorbildern) + **Custom-Name-Pack-System** für eigene/nutzergenerierte Namen.

---

## 2. Core Loop & Deterministische 12-Stufen-Quartalspipeline

Die Simulation Engine läuft als **reine TypeScript-Funktion im Web Worker**:
`(GameState, PlayerCommands) -> (NextGameState, QuarterReport)`.
Alle Zufallszahlen stammen aus einem deterministischen Seeded PRNG (`mulberry32`), dessen Zustand im `GameState` mitgespeichert wird.

```mermaid
flowchart TD
    UI["Mobile UI: Spieler-Befehle & Regler"] --> W["Web Worker: Quartal berechnen"]
    W --> S1["1. Zeit, Makro-Interpolation & Epochen-Check"]
    S1 --> S2["2. F&E-Fortschritt, Erfindungen & Patente"]
    S2 --> S3["3. Abteilungsleiter (Smart Automation)"]
    S3 --> S4["4. KI-Konkurrenz-Züge"]
    S4 --> S5["5. Regulierungen & 1-5 Sterne Sicherheit"]
    S5 --> S6["6. Produktion, Zulieferer & Logistik"]
    S6 --> S7["7. Regionale Marktnachfrage & Verkäufe"]
    S7 --> S8["8. Qualität, Rückrufe & Risiko-Checks"]
    S8 --> S9["9. Patent- & Lizenzabrechnung"]
    S9 --> S10["10. Finanzen, Steuern & Kreditdienst"]
    S10 --> S11["11. Markenimage-Drift (4 Ebenen)"]
    S11 --> S12["12. Vorstands-Events & QuarterReport"]
    S12 --> IDB["IndexedDB Auto-Save & History-Snapshot"]
    IDB --> UI
```

### Detailbeschreibung der 12 Pipeline-Stufen

1. **Zeit-, Makro- & Epochen-Update:** Fortschreibung `(year, quarter)`. Lineare/hermitesche Interpolation aller 5-Jahres-Anker (`populationM`, `gdpPerCapitaUsd`, `motorizationRate`, `roadQuality`, `fuelPriceIndex`, `wageIndex`, `importTariffPct`, Rohstoffpreise) auf exakte Quartalswerte. Überlagerung durch aktive Krisen-/Event-Modifikatoren. Prüft Epochenwechsel (z. B. 1914 Q1 → `era-1920s`).
2. **F&E, Erfindungen & Patente:** Berechnung des F&E-Fortschritts für aktive Technologie-, Bauteil-, Modell- und Facelift-Projekte (abhängig vom F&E-Budget, CTO-Perk und Plattform-Wiederverwendungs-Bonus). Wer eine `patentable`-Technologie als Erster abschließt, erhält ein Patent (Standardlaufzeit: 16 Quartale = 4 Jahre) und wählt die Lizenzstrategie.
3. **Abteilungsleiter (Smart Automation):** Ausführung aktiver Manager-Regeln für Preisgestaltung, Produktionsmengen, F&E-Zuweisung, Compliance-Warnungen und Cash-Reserven. **Vorrang-Prinzip:** Manuelle Spieler-Befehle desselben Quartals überschreiben stets die jeweilige Manager-Regel. Jede Aktion wird protokolliert.
4. **KI-Konkurrenz-Entscheidungen:** Aktive KI-Marken bewerten regionale Segment-Lücken anhand ihrer Persönlichkeitsvektoren (`massMarket`, `luxuryFocus`, `innovation`, `aggressiveness`, `riskAppetite`), starten eigene F&E oder kaufen Zulieferer-Komponenten / KI-Patente ein, passen Preise und Fertigungsstufen an.
5. **Regulierungs-, Zulassungs- & Sicherheitsprüfung:** Jedes zum Verkauf vorgesehene Modell wird gegen alle in jeder Zielregion aktiven Regulierungen geprüft → Ergebnis je `(Modell, Region)`: `compliant`, `penalized` (mit Zusatzsteuer/Strafe pro Fahrzeug) oder `banned` (Verkaufsverbot). Zudem Neuberechnung des **1–5-Sterne-Sicherheitsratings**.
6. **Produktion, Zulieferer & Logistik:** Fortschreibung laufender Werksbauten und Umrüstzeiten (`retooling`). Ermittlung der verfügbaren Stückzahl pro Werk unter Berücksichtigung der Rohstoffindizes und der Lieferzuverlässigkeit externer Zulieferer (bei Lieferengpass greift Kapazitäts-Cap). Zuteilung auf Zielregionen inkl. Transport- und Zollkosten; Lagerzu/-abgang.
7. **Regionale Marktnachfrage & Verkäufe:** Berechnung des regionalen Marktvolumens pro Käufersegment (`economy`, `family`, `executive`, `luxury`, `sport`, `utility`) und Aufteilung über ein gewichtetes Nutzwert-/Softmax-Modell (Details in Kapitel 5). Verkäufe sind durch das regional allozierte Angebot gedeckelt; unverkaufte Einheiten wandern ins Lager (mit Lagerkosten und Wertverlust nach 4+ Quartalen).
8. **Qualität, Rückrufe & Riskante Entscheidungen:** Aus `reliability`, Qualitätsbudget und etwaigen Sparmaßnahmen ergibt sich die quartalsweise Defektquote. Überschreitet sie einen Schwellenwert, droht eine **Rückrufaktion** (Rückrufkosten × aktive Flotte auf der Straße + Image-Schaden). Aktive **Grauzonen-Tricks** würfeln gegen ihre Aufdeckungswahrscheinlichkeit (`quarterlyDetectionChance`); ein Skandal löst hohe Bußgelder, Zwangs-Nachrüstung und einen herben Vertrauensverlust aus.
9. **Patent- & Lizenzabrechnung:** Berechnung und Buchung aller Stück-Lizenzgebühren zwischen Lizenznehmern und Patentinhabern. Ablaufende Patente gehen in den freien Stand der Technik über.
10. **Finanzen, Steuern & Kreditdienst:** Vollständige Quartals-GuV (Umsatz, Material-/Zuliefererkosten, Werk-Fixkosten, F&E, Marketing, Zölle/Fracht, Manager-Gehälter, Strafen/Rückrufe, Lizenzsaldo, Kreditzinsen nach historischem Leitzins + Bonitäts-Spread, Unternehmenssteuer). Bei negativem Cashbestand: Inanspruchnahme eines teureren Notkredits oder Insolvenz-Warnung (2 Quartale Frist vor Bankrott).
11. **Markenimage-Drift (4 Ebenen):** Gleitende Anpassung von `prestige`, `sportiness`, `reliability` und `innovation` (je 0–100) je Region und global – gespeist durch verkaufte Modelle, Sicherheitsratings, Patent-Erstveröffentlichungen, Marketing-Ausrichtung sowie Rückrufe/Skandale.
12. **Vorstands-Events & Quartalsbericht:** Prüft historische Datums-Trigger sowie zustandsabhängige Trigger (z. B. Marktanteil-Meilensteine, Liquiditätskrise). Erzeugt den `QuarterReport` und schreibt den kompakten Zeitreihen-Snapshot in IndexedDB.

---

## 3. Fahrzeugkonstruktion: Baukastenprinzip, Sharing & 2D-SVG-Silhouetten

### 3.1 Zweistufiges Baukasten- & Plattform-Sharing-Prinzip
Wie in *GearCity* trennen wir **wiederverwendbare Antriebs-/Fahrwerkskomponenten** von der **Endmontage des Fahrzeugmodells**:

1. **Stufe 1 — Kernkomponenten (Eigenbau ODER Zulieferer-Einkauf):**
   - **Motor:** Zylinderzahl (1, 2, 4, 6, 8, später 3/5/12/E-Antrieb), Bauform (Reihe, V, Boxer), Hubraum (Bohrung × Hub — direkt relevant für Hubraumsteuern wie das britische RAC-Rating!), Kühlung (Luft/Wasser), Ventilsteuerung (SV, OHV, OHC), Zündung (Magnet, Spule/Batterie) und E-Starter-Integration.
     - *Konstruktions-Slider:* Leistung vs. Haltbarkeit vs. Verbrauch/Stückkosten.
   - **Getriebe:** Ganganzahl (2–4 Gänge im MVP, später bis 8+ / CVT), Schaltart (Schubrad → Synchrongetriebe → später Automatik/DSG), Übersetzungsfokus (Anzug/Steigung vs. Höchstgeschwindigkeit).
   - **Chassis / Plattform:** Rahmenbauart (Holz-Leiterrahmen → Stahl-Leiterrahmen → Zentralrohr → selbsttragend), Radstand/Spurweite, Federung (Blattfeder → Schraubenfeder/Einzelradaufhängung), Bremsen (Hinterrad → Vierrad mechanisch → Hydraulik).

2. **Stufe 2 — Fahrzeugmodell & Facelifts:**
   - Auswahl eines entwickelten oder zugekauften **Motors + Getriebes + Chassis**.
   - **Plattform-Sharing-Vorteil:** Wer denselben Motor und dasselbe Chassis in *Touring*, *Limousine* und *Leicht-Lkw* verbaut, spart **40–65 % F&E-Kosten & -Zeit**, reduziert Ersatzteil-/Werk-Umrüstkosten und erzielt höhere Zulieferer-Rabatte durch größere Stückzahlen.
   - Wahl der **Karosserieform**, Innenraum-Ausstattung (Basis bis Chauffeur-Luxus), Karosseriematerial (Holz/Blech-Mix vs. Ganzstahl) und Qualitätssicherungs-Level.
   - **Subsystem-Slots:**
     - Im MVP startet das Kern-Quartett (`engine`, `transmission`, `chassis`, `body`), ab den 1920ern schaltet sich das erste **Sicherheits-Subsystem** frei (Verbund-Sicherheitsglas, Stoßfänger, elektrische Scheinwerfer).
     - Das Datenmodell reserviert bereits Slots für `emissions` (Abgasreinigung), `electronics` (Infotainment/ADAS) und `ev_battery` für spätere Epochen.
   - **Facelift (Modellpflege):** Günstiges Update (2–3 Quartale, ca. 25 % der Neuentwicklungskosten), um das Modellalter zurückzusetzen, einen stärkeren Motor einzuhängen oder neue **Regulierungen** (z. B. Sicherheitsglas-Pflicht 1934) schnell nachzurüsten.

### 3.2 Live-Radar-Chart (6 Attribute)
Während der Spieler an den Slidern dreht, aktualisieren sich in Echtzeit die **6 normierten Fahrzeug-Attribute (0–100)**:
- **Leistung (`performance`):** Leistungsgewicht, Getriebeübersetzung, Endgeschwindigkeit.
- **Komfort (`comfort`):** Federung, Radstand, Laufruhe (Zylinderzahl), geschlossene Karosserie, Innenraum.
- **Zuverlässigkeit (`reliability`):** Thermische/mechanische Belastungsreserven, QS-Level, erprobte Komponenten-Generationen.
- **Sicherheit (`safety`):** Bremsverzögerung (Hinterrad vs. 4-Rad-Hydraulik), Rahmensteifigkeit, Sicherheitsglas und spätere Schutzsysteme.
- **Effizienz (`efficiency`):** Kraftstoffverbrauch, Aerodynamik-Faktor, Wartungs- und Steuerfreundlichkeit.
- **Stil (`style`):** Karosserieform-Trendpassung, Epochen-Modernität (z. B. Stromlinie ab 1933), Finish-Qualität.

> [!NOTE]
> Die Werte werden gegen epochenspezifische `attributeNormalizationCaps` normiert. Ein Top-Fahrzeug von 1910 erreicht 90+ Punkte; bleibt es unverändert bis 1930 am Markt, sinkt seine relative Bewertung automatisch gegenüber modernen Konkurrenten.

### 3.3 Parametrische 2D-SVG-Silhouetten (`VehicleSilhouette`)
Jede Karosserieform besitzt ein kompaktes Vektor-Geometrie-Profil im JSON (`body_styles.json`), das sich dynamisch an **Radstand, Motorhauben-Länge (Hubraum/Zylinder)**, **Epochen-Styling** (1900er: offene Kutschenfront & Speichenräder; 1920er: steile Kühlermaske & Trittbretter; 1930er: geschwungene Kotflügel & geneigtes Heck) und an das **aktive Epochen-CSS-Theme** (z. B. weiße Linien auf Blaupause 1900 vs. Silber-Chrom auf Art-Déco-Schiefer 1930) anpasst.

---

## 4. Regulierungen (3-Stufen-System), Sicherheit & Riskante Entscheidungen

### 4.1 Vorankündigung & 3 Durchsetzungsstufen
Regulierungen erscheinen zunächst mit Vorlauf (4–8 Quartale vor Inkrafttreten) als **angekündigte Gesetze** im Märkte-Tab und News-Ticker, damit Spieler rechtzeitig reagieren können.

| Stufe | Typ-ID | Mechanik | Historische Beispiele (MVP 1900–1935) & Ausblick |
| :--- | :--- | :--- | :--- |
| **1. Harte Zulassung** | `mandate` | Fehlt das Pflicht-Feature, wird das Modell in den betroffenen Regionen ab Stichtag **gesperrt (`banned`)**. Ein Facelift hebt die Sperre auf. | Elektrische Beleuchtungspflicht (ab 1920er in Kernregionen), **Verbund-Sicherheitsglas-Pflicht** (UK 1931 / US-Ostküste 1934); *später: Gurte, Kat, ABS.* |
| **2. Steuern & Strafen** | `penalty` | Modell bleibt verkaufbar, erhält aber pro Einheit eine **Strafabgabe / Sondersteuer**, die Marge oder Endpreis belastet. | **UK RAC Horsepower Tax (ab 1910):** Bestraft große Zylinderbohrungen progressiv; *Luxus-Importzölle / Flotten-CO2-Strafen.* |
| **3. Sicherheits-Rating** | `rating_factor` | Berechnet **1–5 Sicherheitssterne** aus Bremsweg, Chassis-Struktur und Sicherheitsfeatures. Beeinflusst Kaufentscheidung (v. a. `family`, `executive`, `luxury`) und `reliability`-Image. | Frühe Automobilclub- & Behördenprüfungen (1920er+); *später Euro NCAP / NHTSA Crashtests.* |

### 4.2 Rückrufe & Riskante „Grauzonen“-Entscheidungen
Um wirtschaftlichen Druck und moralische Trade-offs greifbar zu machen, unterstützt die Engine gezielt riskante Abkürzungen — sowohl über **Vorstands-Events** als auch direkt im **Modell-Compliance-Sheet**:
- **Qualitätssicherung drosseln / Billig-Zulieferung:** Senkt Material-/Prüfkosten um bis zu **15 %**, erhöht aber die quartalsweise Defektrate und das Risiko einer kostspieligen **Rückrufaktion**.
- **Grauzonen-Homologation / Prüfstands-Trickserei:** Ermöglicht das temporäre Umgehen einer Strafsteuer (z. B. manipulierte Leistungs-/Steuer-PS-Angaben) oder schummelt über Grenzwertprüfungen hinweg. Jedes Quartal läuft ein verdeckter Aufdeckungscheck (`quarterlyDetectionChance`). Bei Enttarnung folgen **hohe Strafzahlungen, Zwangs-Rückruf und massiver Image-Verlust** über mehrere Jahre.
- **Politisches Lobbying:** Einsatz von Kapital (in Demokratien/Verbänden), um angekündigte Regulierungen um 4–8 Quartale zu verzögern oder abzuschwächen — mit Skandalrisiko bei öffentlichem Auffliegen.
- **Kriegswirtschafts-Sonderaufträge (1914–1918):** Hohe garantierte Staatsmargen und volle Werksauslastung durch Lkw-/Stabswagen-Produktion, aber Exportverlust in gegnerische Regionen und möglicher Nachfrage-Knick bei Kriegsende.

---

## 5. Weltmärkte (14 Regionen), Markenimage & Design-Trends

### 5.1 Die 14 historischen Weltregionen (ab `v0.0.1`)
Statt hunderten Städten simuliert das Spiel **14 klar profilierte Großregionen**, jede mit 5-Jahres-Fakten-Ankern für Kaufkraft, Bevölkerung, Motorisierungsgrad, Straßenqualität, Kraftstoffpreis, Lohnniveau und Zöllen:

| # | Regions-ID | Name (DE) | Historisches Marktprofil (1900–1935) |
| :-: | :--- | :--- | :--- |
| 1 | `us_northeast` | **US-Ostküste** | Frühe Kaufkraftspitze, dichtes Stadtnetz, Luxus- & Executive-Nachfrage |
| 2 | `us_midwest` | **US-Mittlerer Westen** | Industrieherz (Detroit), Fließband-Wiege, hohe Massenmarkt- & Utility-Nachfrage |
| 3 | `us_west_south` | **US-Westen & Süden** | Weite Distanzen, unbefestigte Straßen → Bedarf an robuster Bodenfreiheit & Reichweite |
| 4 | `uk_ireland` | **Großbritannien & Irland** | Früher Markt, Linksverkehr, ab 1910 RAC-Hubraumsteuer (begünstigt Langhuber & Kleinwagen) |
| 5 | `central_europe` | **Mitteleuropa (DACH)** | Hoher Ingenieursanspruch, starkes Luxus-/Sport- & Qualitätsbewusstsein, Hyperinflation 1923 |
| 6 | `france_benelux` | **Frankreich & Benelux** | Frühester Pioniermarkt der 1900er, starkes Design-/Stilbewusstsein, hohe Pferdestärken-Steuern |
| 7 | `southern_europe` | **Südeuropa (IT/ES/PT)** | Niedrigere Kaufkraft, schlechtere Bergstraßen → Fokus auf wendige, günstige Kleinwagen & Sportwagen |
| 8 | `nordics` | **Skandinavien** | Kaltes Klima, lange Schotterpisten → Zuverlässigkeit, geschlossene Kabinen, Heizung |
| 9 | `eastern_europe` | **Osteuropa & Balkan** | Geringe Motorisierung, harte Straßenbedingungen, Importabhängigkeit, politischer Wandel ab 1917 |
| 10 | `canada` | **Kanada** | US-nahe Fahrzeugpräferenzen, starke Kälteresistenz, Commonwealth-Zollpräferenzen |
| 11 | `latin_america` | **Lateinamerika** | Reine Exportmärkte in `v0.0.1`, hohe Zölle, schlechte Straßen, hohe Robustheitsanforderung |
| 12 | `east_asia` | **Ostasien (JP/CN)** | Sehr frühe Import-/Regierungsflotten-Phase in `v0.0.1`; Grundlage für Japans Aufstieg in späteren Epochen |
| 13 | `south_se_asia` | **Süd- & Südostasien** | Kolonialverwaltungen & Plantagen-Utility, extrem hohe Zoll-/Frachthürden, Naturkautschuk-Quelle |
| 14 | `oceania_africa` | **Ozeanien & Afrika** | Extrem weite Distanzen & schlechte Straßen (Commonwealth), hohe Nachfrage nach robusten Tourern/Nutzfahrzeugen |

### 5.2 Markenimage auf 4 Ebenen
Das Markenimage existiert **global und regional** auf vier unabhängigen Skalen (0–100), sodass ein Hersteller z. B. in Mitteleuropa als zuverlässiger Mittelklasse-Anbieter gilt, während er in den US-Märkten für Sportlichkeit steht:
1. **Prestige / Luxus (`prestige`):** Gewichtet in `luxury` & `executive`. Steigt durch teure, komfortable Modelle und Exklusivität.
2. **Sportlichkeit (`sportiness`):** Gewichtet in `sport` & Coupé-/Roadster-Verkäufen. Steigt durch leistungsstarke Motoren und sportliche Karosserien *(später stark durch Motorsport)*.
3. **Zuverlässigkeit (`reliability`):** Wichtigster Multiplikator für `family` & `utility`. Steigt über langlebige Modelle im Straßenbestand; stürzt bei Rückrufen drastisch ab.
4. **Fortschritt / Innovation (`innovation`):** Wichtig bei Technik-Affinen & `executive`. Steigt durch Erstpatente und frühe Übernahme moderner Sicherheits-/Antriebstechnik.

### 5.3 Dynamische Karosserieform- & Segment-Trends
Regionale Käuferpräferenzen verändern sich automatisch über die Jahrzehnte:
- **1900–1915:** Offene `runabout`- und `phaeton`-Modelle dominieren; geschlossene Wagen sind extrem teure Chauffeur-Sonderanfertigungen.
- **1918–1928:** Durch Ganzstahlkarosserien und Fließband kippt der Trend massiv zur wetterfesten **geschlossenen Limousine (`sedan`)** und dem leichten Nutzfahrzeug (`light_truck`).
- **1929–1935:** Wirtschaftskrise verstärkt das `economy`-Segment; gleichzeitig entstehen erste **Stromlinien-Trends** im `style`-Gewicht.

---

## 6. Fabriken, Lieferketten, Make-or-Buy & Historische Zulieferer

### 6.1 Regionale Werke & Logistik
- **Werksbau je Region:** Jede Fabrik hat eine Kapazität (Einheiten/Quartal), feste Betriebskosten, einen Lohnkosten-Multiplikator der Region sowie eine **Fertigungsstufe**:
  - `workshop` (Manufaktur, ab 1900): Geringe Fixkosten, kleine Kapazität, baut beliebig viele Modelle nebeneinander ohne Umrüstung.
  - `batch_line` (Gruppenfertigung, ab 1908): Mittlere Stückkosten-Senkung, 2 Quartale Umrüstzeit, Platz für 2 Linien.
  - `assembly_line` (Fließbandfertigung, ab 1913 freischaltbar): Massive Stückkosten-Degression (-35 % Arbeitszeit) und hohes Volumen, aber hohe Fixkosten und lange Umrüstung (3–4 Quartale *Retooling*) — gefährlich in Absatzkrisen wie 1929! Platz für 3 Linien.
  - *(Später `automated_line` ab 1970er)*
- **Linien:** Jede Linie baut eine Modellfamilie (Basismodell und Varianten), alle Linien teilen sich die Kapazität des Werks. Jeder Hallenausbau schafft Platz für eine weitere. Eine zusätzliche Linie kostet 8 % des Werkswerts, dauert so lange wie eine Umrüstung und erhöht die Fixkosten um 5 %; die übrigen Linien laufen weiter. Beim Modellwechsel steht nur die betroffene Linie still. Rivalen bauen weiterhin ein Modell je Werk.
- **Export, Fracht & Zölle:** Beliefert ein Werk eine andere Region, fallen pro Fahrzeug entfernungsabhängige Frachtkosten sowie der aktuelle regionale Importzoll (`importTariffPct`) an. Lokale Werke umgehen Zölle und Transportkosten.

### 6.2 Make-or-Buy & Historische Zulieferer-Landschaft
Für **Motor, Getriebe, Chassis** und **Schlüsselkomponenten** (Zündung, Elektrostarter, Bremsen, Stahlkarosserie) gilt durchgängig das **Make-or-Buy-Prinzip**:
- **Make (Eigenentwicklung & -fertigung):** Erfordert F&E-Zeit und -Budget, ermöglicht aber **Patente** und optimale Abstimmung auf die eigenen Modelle sowie niedrigste Stückkosten bei großer Serie.
- **Buy (Zulieferer-Vertrag):** Sofortige Einsatzbereitschaft ohne eigene F&E-Kapazität zu binden; sinnvoll für kleine Hersteller oder zur schnellen Überbrückung neuer Technologien (z. B. Elektrostarter von Delco oder Ganzstahl-Pressung von Budd). Nachteil: Höhere Stückkosten (Zulieferer-Marge), geringere Differenzierung und Abhängigkeit vom **Lieferrisiko** des Zulieferers (Streiks, Engpässe, Kriegsembargos).

**Historisch orientierte Zulieferer (ab `v0.0.1`):**
- **Robert Bosch GmbH** (*Mitteleuropa, ab 1900*): Hochwertige Magnetzündungen, später Lichtmaschinen & Scheinwerfer.
- **Continental AG** (*Mitteleuropa, ab 1900*) & **Michelin** (*Frankreich/Benelux, ab 1900*): Reifen & Gummikomponenten.
- **Delco (Dayton Engineering Laboratories)** (*US-Mittlerer Westen, ab 1909*): Elektrische Anlasser & Zündsysteme.
- **Edward G. Budd Mfg. Co.** (*US-Ostküste, ab 1912*): Pressstahl- & Ganzstahlkarosserien.
- **Zahnradfabrik Friedrichshafen (ZF)** (*Mitteleuropa, ab 1915*): Präzisions- und Synchrongetriebe.
- **Joseph Lucas Ltd.** (*Großbritannien, ab 1900*): Britische Fahrzeugelektrik & Beleuchtung.
- **Bendix Corporation** (*US-Mittlerer Westen, ab 1924*): Vierrad-Bremssysteme & Anlasser-Ritzel.
- **Borg-Warner** (*US-Mittlerer Westen, ab 1928*): Kupplungen & Seriengetriebe.

---

## 7. Patente, KI-Konkurrenz & Name-Pack-System

### 7.1 Patente & Lizenzmarkt
Erfindet ein Hersteller (Spieler oder KI) als Erster eine `patentable`-Technologie bis zur Serienreife, erhält er ein zeitlich begrenztes Patent (Standard: **16 Quartale**). Der Patentinhaber wählt aus drei Modellen:
1. **Exklusiv halten:** Wettbewerber müssen die Technologie umgehen oder eigene teurere Workarounds entwickeln.
2. **Offene Lizenzierung:** Jeder Hersteller darf gegen eine definierte **Stück-Lizenzgebühr** (z. B. 3–6 % des Bauteilwerts) die Technik sofort einsetzen → planbare Cashflow-Quelle für forschungsstarke Kleinserienhersteller!
3. **Selektives Veto / Regional-Exklusiv:** Nutzung außerhalb der eigenen Kernregionen gegen Lizenz freigeben.

### 7.2 KI-Konkurrenz nach realen historischen Vorbildern
Die KI-Hersteller orientieren sich an realen historischen Unternehmen mit authentischem Gründungsjahr, Heimatregion, Startkapital und strategischem Persönlichkeitsprofil:
- **1900 aktiv:** *Benz & Cie.*, *Daimler-Motoren-Gesellschaft* (historische Fusionsoption 1926 zu *Daimler-Benz* als Event!), *Renault*, *Peugeot*, *Fiat*, *Opel*, *Olds Motor Works / GM* (ab 1908 *General Motors*), *Cadillac* (ab 1902), *Laurin & Klement* (später *Škoda*), *Wolseley / Austin* (ab 1905).
- **Spätere historische Eintritte (1903–1935):** *Ford Motor Company* (1903, extrem aggressiver Fließband-/Massenmarkt-Fokus), *Rolls-Royce* (1904, Ultra-Luxus & Zuverlässigkeit), *Packard* (1900/1903 US-Luxus), *Dodge Brothers* (1914), *Citroën* (1919), *Chrysler Corporation* (1925), *Morris* (1913).

### 7.3 Nutzergenerierte Namen (Custom Name Packs)
Alle Spiel-Logiken, Speichereinträge und JSON-Referenzen arbeiten ausschließlich mit **stabilen technischen IDs** (z. B. `mfr_ford`, `sup_bosch`, `central_europe`). Sämtliche sichtbaren Namen, Kürzel und Markenfarben werden über ein auflösbares **Name-Pack-Layer** bezogen:
- Standardmäßig ist das Paket **„Historische Originale“** aktiv.
- Spieler können ein **eigenes Name-Pack erstellen**, ein **Community-/Fiktiv-Pack importieren/exportieren (JSON)** oder einzelne Marken-/Zulieferernamen direkt im UI überschreiben — **ohne Savegames zu brechen**.

---

## 8. Abteilungsleiter (Smart Automation) ab `v0.0.1`

Um wiederkehrende Routine-Klicks auf dem Smartphone zu vermeiden, lassen sich bereits in `v0.0.1` **4 Abteilungsleiter** einstellen. Jeder Manager besitzt eine Kompetenzstufe (*Junior*, *Erfahren*, *Veteran* mit kleinem passiven Bonus und Gehalt) sowie schaltbare Wenn-Dann-Regeln:

| Rolle | Kernaufgaben & Automatisierungsregeln | Passiver Kompetenz-Perk (Beispiel) |
| :--- | :--- | :--- |
| **Vertriebsleiter (VP Sales)** | Automatische Preisanpassung an Zielmarge (z. B. `min 12%`) oder Wettbewerber; automatische Preisreduktion bei Lagerüberhang (`> 2 Quartale Bestand`). | +2 % bis +6 % Absatzgeschwindigkeit in überfüllten Märkten |
| **Produktionsleiter (COO)** | Passt Produktionsziele pro Quartal automatisch an Vorquartals-Absatz + Sicherheitsbestand (z. B. `+15%`) an; balanciert Zuteilung nach geringsten Fracht-/Zollkosten. | -2 % bis -5 % Retooling- & Verschwendungskosten |
| **Technischer Direktor (CTO)** | Verteilt F&E-Budget gemäß Schwerpunkt (*Ausgewogen / Patente jagen / Qualität*); **warnt automatisch 4 Quartale vor neuen Gesetzen** und kann Facelift-Entwürfe vorbereiten. | +5 % bis +12 % F&E-Effizienz |
| **Finanzvorstand (CFO)** | Hält eiserne Liquiditätsreserve; tilgt automatisch teure Kredite bei Überschuss; warnt vor kritischer Runway (< 3 Quartale) und verwaltet Lizenz-Preisempfehlungen. | -0,5 % bis -1,25 % Kreditzins-Spread |

---

## 9. Mobile UX (Android-First) & Dynamisches Epochen-Theming

### 9.1 Informationsarchitektur: 5-Tab-Bottom-Navigation
Alle Primärfunktionen liegen komfortabel in der unteren Daumenzone (Touch-Targets **mindestens 44 × 44 px**, kein horizontales Scrollen):
1. **`Zentrale` (HQ):** Nächstes-Quartal-Button (primärer FAB/CTA), aktuelles Datum/Epoche, Cash & Quartalssaldo, Warnungen (z. B. drohende Regulierungen, Rückrufe, niedrige Liquidität), kompakte News & Vorstands-Entscheidungen.
2. **`Konstruktion` (F&E):** Sub-Tabs für *Modelle*, *Komponenten-Baukasten (Motor/Getriebe/Chassis)*, *Zulieferer-Katalog* und *Technologien/Patente*. Im Konfigurator fixiert ein kompakter Sticky-Header die **Live-SVG-Silhouette + 6-Achsen-Radar-Chart + Stückkosten/Marge**, während darunter daumenfreundliche Slider & Chips scrollen.
3. **`Produktion`:** Übersicht aller Werke (Kapazitätsauslastung, Fertigungsstufe, laufendes Retooling), Modell-Zuteilung per Slider und Export-Logistik-Sheet.
4. **`Märkte`:** Interaktive, vereinfachte **14-Regionen-Weltkarte** (Touch-Zonen) + sortierbare Regionen-Liste mit **Regulierungs-Ampel** (`Grün / Gelb Strafsteuer / Rot Verbot`), Segment-Nachfrage und regionalem Markenimage.
5. **`Konzern`:** GuV & `uPlot`-Zeitreihen-Charts, Kredite/Anleihen, die **4 Abteilungsleiter (Regel-Konfiguration)** sowie Einstellungen (Spielstände, **Name-Pack-Editor**, Export/Import).

### 9.2 Progressive Disclosure & Epochen-Designsystem
- Detailanalysen (z. B. GuV-Aufschlüsselung eines Modells, Zulieferervertrag, Regionen-Tiefgang) öffnen sich als **gestengesteuerte Bottom Sheets (`vaul`)** statt neuer Vollbildseiten oder modaler Desktop-Tabellen.
- Das Styling schaltet über `data-era="1900s" | "1920s" | "1930s"` zur Laufzeit **CSS Custom Properties** um (Hintergrundtextur, Rahmenradien, Akzentfarben, Chart-Linienstil, lokal gebündelte `@fontsource`-Schriften für 100 % Offline-Betrieb).

---

## 10. Finanzielle Grundlagen (`v0.0.1`)

- **Quartals-GuV:** Umsatzerlöse minus variable Herstellungskosten (Material + Zulieferteile), Zölle & Fracht, Werk-Fixkosten, F&E-Ausgaben, Marketing, Manager-Gehälter, Strafzahlungen/Rückrufe, Zinsaufwand und Steuern plus/minus Lizenzgebühren.
- **Fremdfinanzierung:** Bankkredite (variabler historischer Leitzins + Bonitäts-Spread) und feste Unternehmensanleihen (feste Laufzeit z. B. 16 oder 24 Quartale).
- **Krisen- & Insolvenzschutz:** Fällt der Cashbestand unter 0, greift ein Notkredit mit hohem Strafzins und einer 2-Quartals-Sanierungsfrist (bei anhaltender Zahlungsunfähigkeit folgt Game Over mit detaillierter Unternehmenschronik). *(Börsengang & Firmenübernahmen sind im Ideen-Backlog vorgemerkt.)*

---

## 11. Finale Tech-Stack-Entscheidung

| Schicht | Technologie-Wahl | Begründung für Android-First Offline PWA |
| :--- | :--- | :--- |
| **UI-Framework** | **React 19 + TypeScript (strict) + Vite 6** | Stabiles Ökosystem, erstklassige Mobile-Bottom-Sheet- & PWA-Integration, sehr schnelle Builds. |
| **State Management** | **Zustand** (mit selektiven Selektoren) | Minimaler Overhead, keine unnötigen Re-Renders bei schnellen Slider-Bewegungen. |
| **Styling & UX** | **Tailwind CSS v4** + CSS Tokens + **`vaul`** + **`lucide-react`** | Native Touch-Gesten für Bottom Sheets (`vaul`), epochenabhängiges Theming über semantische CSS-Variablen. |
| **Simulation Engine** | **Pure TypeScript im Dedicated Web Worker** (`mulberry32` PRNG) | 0 ms UI-Blockade beim Quartalswechsel; Engine vollständig headless & unit-testbar. |
| **Visualisierung** | **Custom SVG (Live-Radar + Fahrzeug-Silhouette)** + **`uPlot`** | SVG-Komponenten reagieren in < 16 ms auf Slider und nutzen Epochen-CSS-Tokens; `uPlot` ist extrem leichtgewichtig (~45 KB) und ideal für Mobile-Zeitreihen. |
| **Offline & Speicher** | **`Dexie.js`** (IndexedDB) + **`vite-plugin-pwa`** (Workbox) + **`@fontsource`** | Zuverlässiges Offline-Caching aller Assets inkl. Schriften; getrennte IndexedDB-Tables für Spielstände, Historien-Snapshots und Name-Packs. |
| **Validierung & Tests** | **`Zod`** + **`Vitest`** | Build-Time-Validierung aller historischen JSON-Dateien gegen strikte Schemas; deterministische 144-Quartale-Soak-Tests. |
