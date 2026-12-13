# Phasenplan (`v0.0.1`) & Ideen-Backlog (`v0.1.0+`)

> [!TIP]
> Die Umsetzung folgt dem Prinzip **„Engine First, Validated Data First“**: Bevor die erste Mobile-UI-Komponente entsteht, läuft die gesamte 1900–1935-Simulation deterministisch und ausbalanciert im Headless-Test durch 144 Quartale.

---

## 1. Iterativer Phasenplan bis `v0.0.1` (Spielbarer MVP 1900–1935)

```mermaid
flowchart LR
    P1["Phase 1: Fundament, PWA & Daten-Layer"] --> P2["Phase 2: Deterministische Engine & Worker"]
    P2 --> P3["Phase 3: Mobile Shell, Era-Themes & HQ"]
    P3 --> P4["Phase 4: Fahrzeugbau-Studio & Patente"]
    P4 --> P5["Phase 5: Produktion, 14 Märkte & Konzern"]
    P5 --> P6["Phase 6: Balancing, Mobile-Polish & v0.0.1"]
```

### Phase 1: Fundament, PWA-Setup & Daten-Layer
- **Ziele & Deliverables:**
  - Projekt-Scaffolding mit **Vite 6, React 19, TypeScript (strict), Tailwind CSS v4, Vitest, Zod, Dexie.js** und **`vite-plugin-pwa`**.
  - Einbindung lokaler `@fontsource`-Schriften für den 100 %-Offline-Betrieb.
  - Befüllung aller **11 modularen JSON-Dateien** für den Zeitraum **1900–1935**: alle **14 Weltregionen**, Rohstoffe, Karosserieformen inkl. SVG-Geometrie, Erfindungen, 3-Stufen-Regulierungen, historische Vorstands-Events (inkl. 1914 Weltkrieg & 1929 Krise), historische KI-Marken, historische Zulieferer sowie alle 4 Abteilungsleiter-Archetypen.
  - Aufbau von `schemaValidation.ts` (Zod) zur Build- und Testzeit-Prüfung aller Referenzen (z. B. ob jede Technologie-Voraussetzung und jede Region-ID gültig existiert).
- **Abnahmekriterium:** `npm run build` erzeugt eine gültige installierbare PWA; alle Zod-Daten-Integritätstests unter `tests/data/` laufen fehlerfrei grün.

### Phase 2: Deterministische Simulation Engine (Headless & Web Worker)
- **Ziele & Deliverables:**
  - Implementierung von `mulberry32` PRNG und des 5-Jahres-Makro-Interpolators.
  - Implementierung aller **12 Stufen der Quartalspipeline**: F&E/Baukasten, Make-or-Buy-Zulieferer, Patente/Lizenzen, 4 Abteilungsleiter-Regelsätze, KI-Entscheidungen, 3-Stufen-Regulierungen, Produktion/Retooling/Exportzölle, 14×6-Segment-Nachfrage, Qualität/Rückrufe/Grauzonen-Risikowürfe, Finanzen/Kredite, 4-Ebenen-Markenimage-Drift und Vorstands-Events.
  - Kapselung in `sim.worker.ts` mit typisierter RPC-Bridge (`protocol.ts`, `client.ts`).
- **Abnahmekriterium:**
  - Identischer Seed + identische Befehle liefern bitgenau denselben Endzustand nach 144 Quartalen.
  - **144-Quartale-Soak-Test (1900–1935)** läuft headless in **< 2 Sekunden** ohne `NaN`, ohne unkontrollierte Hyperinflation/Marktzusammenbruch und mit historisch plausiblen Marktanteilen.

### Phase 3: Mobile UI Shell, Dynamisches Epochen-Theming & Zentrale (HQ)
- **Ziele & Deliverables:**
  - **5-Tab-Bottom-Navigation** (`Zentrale`, `Konstruktion`, `Produktion`, `Märkte`, `Konzern`) mit Touch-Targets ≥ 44 px und gestengesteuerten `vaul`-Bottom-Sheets.
  - Implementierung der **3 MVP-Epochen-Themes** über CSS-Tokens (`era-1900s`, `era-1920s`, `era-1930s`) inklusive automatischem Design-Wandel beim Jahreswechsel 1914 und 1929.
  - **New-Game-Wizard** (Firmenname, Startregion, Name-Pack-Wahl), **HQ-Tab** (Rundenwechsel-CTA, Liquidität, Warnungen, News), **Vorstands-Event-Modal** (inkl. Kennzeichnung riskanter Grauzonen-Optionen) und **Quartalsbericht-Sheet**.
  - **IndexedDB-Persistenz** (`saves` + getrennter `quarterHistory`-Store) mit automatischer Speicherung nach jeder Runde.
- **Abnahmekriterium:** Durchgängiger Spielablauf (Neues Spiel → mehrere Quartale → Event-Entscheidung → App-Reload aus IndexedDB) im mobilen Viewport (`390 × 844 px`) ohne horizontales Scrollen.

### Phase 4: Fahrzeugbau-Studio (Baukasten, Live-Radar & 2D-SVG-Silhouetten)
- **Ziele & Deliverables:**
  - **Komponenten-Baukasten** für Motor, Getriebe und Chassis mit Plattform-Sharing.
  - **Make-or-Buy-Integration:** Direkte Auswahl historischer Zulieferer (Bosch, ZF, Delco, Budd, Bendix, etc.) im Baukasten-Sheet.
  - **Modell- & Facelift-Konfigurator:** Sticky Header mit **Custom 6-Achsen-Live-Radar-Chart**, **parametrischer 2D-SVG-Fahrzeug-Silhouette**, Stückkosten, Marge und Compliance-Vorschau.
  - **Technologie- & Patent-Lizenzmarkt:** Forschungsprioritäten und Lizenzvergabe/-nahme mit der KI.
- **Abnahmekriterium:** Verzögerungsfreie (< 16 ms) Slider-Reaktion bei Radar-Chart und Silhouette; sichtbare Silhouette-Veränderung über Karosserieformen und Epochen; messbare Lizenzeinnahmen durch Patentvergabe im Integrationstest.

### Phase 5: Produktion, 14 Weltmärkte & Konzernsteuerung
- **Ziele & Deliverables:**
  - **Produktions-Tab:** Bau und Ausbau regionaler Werke, Umstellung auf Fließband (`assembly_line`), Retooling-Fortschritt und Allokation inkl. Fracht- & Zollvorschau.
  - **Märkte-Tab:** Interaktive **14-Regionen-SVG-Touch-Karte** + sortierbare Regionen-Liste mit **Regulierungs-Ampel** (`Grün / Gelb Strafsteuer / Rot Verbot`), angekündigten Gesetzen, 4-Ebenen-Markenimage und Segment-Trends; Option für Grauzonen-Homologation im Compliance-Sheet.
  - **Konzern-Tab:** GuV-Aufschlüsselung, `uPlot`-Zeitreihen-Charts, Kredite/Anleihen, Konfiguration der **4 Abteilungsleiter (Smart Automation)** sowie **Name-Pack-Editor** (Umbenennen & JSON-Import/Export).
- **Abnahmekriterium:** Vollständiger End-to-End-Durchlauf von **1900 Q1 bis 1935 Q4** inklusive historischer Meilensteine (RAC-Steuer-Reaktion, Fließband-Umstieg, Sicherheitsglas-Facelift 1934, Überleben der Weltwirtschaftskrise 1929 mit Hilfe der Manager-Automation).

### Phase 6: Balancing, Mobile-Polish & Offline-PWA-Abnahme (`v0.0.1` Release)
- **Ziele & Deliverables:**
  - Feinjustierung von F&E-Kosten, KI-Aggressivität, Rückruf-Häufigkeit, Grauzonen-Aufdeckungsraten und Krisen-Härte (1914–1918 & 1929–1933).
  - Kontrast- & Lesbarkeits-Audit für alle 3 Epochen-Themes (`1900s`, `1920s`, `1930s`) auf Android-Chrome/PWA.
  - Savegame-Export/-Import (JSON-Backup) und vollständiger **Offline-/Flugmodus-Test** (Service Worker Cache-Check).
- **Abnahmekriterium:** Alle Unit-, Schema- und Soak-Tests grün; PWA startet und simuliert komplett ohne Netzwerkverbindung stabil auf Android-Viewport.

---

## 2. Gespeichertes Ideen-Backlog (für `v0.1.0+` — Post-MVP)

Alle explizit zurückgestellten Ideen sind konzeptionell dokumentiert und durch vorbereitete Hooks im Core-Datenmodell abgesichert, sodass sie ohne Architektur-Umbau nachgerüstet werden können:

| Priorität | Feature-Idee | Geplante Spielmechanik | Bereits vorbereiteter Architektur-Hook |
| :---: | :--- | :--- | :--- |
| **Hoch** | **1. Motorsport-System** *(Werksteam & Kundensport)* | Epochenübergreifende Rennserien (Gordon-Bennett / Grand Prix → Formel 1, Langstrecke/Le Mans, Rallye, Tourenwagen). Zuweisung von Quartalsbudget sowie eigenen Motoren/Chassis. Liefert `sportiness`- & `prestige`-Image, Markenbekanntheit und F&E-/Zuverlässigkeits-Erkenntnisse **ohne** kleinteiliges Renn-Mikromanagement. | `GameState.extensions.motorsport` + reservierter Image-Kanal `'motorsport'` in `image.ts` |
| **Hoch** | **2. Epochen-Erweiterung 1936–2025+** *(Content-Packs)* | Schrittweise Datenpakete für **1936–1949** (Krieg & Wiederaufbau), **1950–1972** (Wirtschaftswunder, Heckflossen, erste Gurte/Knautschzone), **1973–1999** (Ölkrise, Japans Aufstieg, Kat, Euro 1–3, ABS/Airbags/ESP) und **2000–2025+** (Infotainment, Euro 4–7, Abgasskandale, E-Antrieb & Batterie-Lieferketten). | `SubsystemSlot` (`safety`, `emissions`, `electronics`, `ev_battery`), `era-1950s` bis `era-2020s` Themes und zeitlose 5-Jahres-Anker-Schemas |
| **Mittel** | **3. Kapitalmarkt, Börsengang (IPO) & M&A (Übernahmen)** | Börsengang ab Erreichen bestimmter Umsatz-/Bonitätswerte, Aktienkurs-Simulation, Dividenden- und Aktienrückkauf-Politik. Möglichkeit zur **Übernahme angeschlagener KI-Hersteller** inklusive deren Fabriken, Patenten und Markenrechten (Mehrmarken-Konzern & Badge-Engineering). | `CompanyState.parentCompanyId?` (Mehrmarken-Struktur) und `GameState.extensions.stockMarket` |
| **Mittel** | **4. Erweiterte Belegschaft & Arbeitsbeziehungen** | Regionale Fachkräfteverfügbarkeit, Mitarbeiter-Moral, Gewerkschaftseinfluss, Tarifverhandlungen, Werksstreiks (Lieferausfallrisiko), Arbeitssicherheits-Investitionen und langfristiges Reputationsrisiko bei Massenentlassungen oder Werksschließungen. | `RegionDefinition.laborUnionStrength?` + `FactoryState.workforce?` + `GameState.extensions.workforce` |
