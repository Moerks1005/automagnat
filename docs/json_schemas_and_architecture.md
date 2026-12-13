# Technische Architektur & Modulare JSON-Schemas (`v0.0.1` – `2025+`)

> [!NOTE]
> Alle IDs zwischen Engine, Savegames, JSON-Daten und Name-Packs sind stabil und unabhängig von lokalisierten oder nutzergenerierten Anzeigenamen. Dadurch bleiben Spielstände über Epochen-Updates und Custom-Name-Packs hinweg vollständig kompatibel.

---

## 1. Systemarchitektur & Datenfluss

### 1.1 Strikte 3-Schichten-Trennung & Offline-Persistenz

```mermaid
flowchart LR
    UI["Mobile UI (React 19 + Zustand + Era CSS Tokens)"] -->|PlayerCommands| Bridge["Worker Bridge (Typed RPC)"]
    Bridge --> Worker["Web Worker (sim.worker.ts)"]
    Worker --> Engine["Pure TS Engine (12-Stufen-Pipeline + PRNG)"]
    Data["Statische JSON-Daten (src/data/*.json + Zod)"] -->|Read-Only Referenz| Engine
    Engine -->|NextGameState + QuarterReport| Bridge
    Bridge -->|Zustand Update| UI
    Bridge -->|Savegame + Delta Snapshot| IDB["Dexie.js / IndexedDB"]
    IDB -->|Load / TimeSeries Charts| UI
```

### 1.2 Performance-Design für Android-Geräte
1. **Trennung von `GameState` und `quarterHistory` in IndexedDB:**
   - Der Web Worker hält und tauscht nur den schlanken aktuellen `GameState` aus — keine wachsenden 400-Quartale-Zeitreihen im Worker-Transfer!
   - Nach jedem Quartalsabschluss liefert die Engine einen kompakten `QuarterReport` samt `HistorySnapshot`. Die Haupt-Thread-Persistenzschicht (`saveService.ts`) schreibt diesen Snapshot separat in die IndexedDB-Tabelle `quarterHistory`. Die `uPlot`-Charts im Konzern-Tab laden historische Reihen gezielt nach Bedarf.
2. **Zukunftssichere Extension-Hooks im `GameState`:**
   - Optionale Extension-Objekte (`extensions?: { motorsport?; workforce?; stockMarket? }`) sowie vorbereitete Felder (`CompanyState.parentCompanyId?`, `FactoryState.workforce?`, `RegionState.laborUnionStrength?`) vermeiden spätere Breaking Changes bei Savegames.

---

## 2. Projekt-Ordnerstruktur

```text
<projekt-root>/
├── public/
│   ├── icons/                      # PWA-Icons (192x192, 512x512, maskable)
│   └── manifest.webmanifest        # Fallback/Zusatz-Metadaten (ergänzt vite-plugin-pwa)
├── src/
│   ├── main.tsx                    # App-Bootstrap, Service-Worker-Registrierung
│   ├── App.tsx                     # Root-Shell & Theme-Attribut [data-era]
│   ├── engine/                     # 100 % UI-freie, deterministische Pure-TS-Simulation
│   │   ├── types/
│   │   │   ├── gameState.ts        # GameState, CompanyState, FactoryState, ModelState
│   │   │   ├── commands.ts         # PlayerCommands & ManagerOverrides
│   │   │   ├── report.ts           # QuarterReport & HistorySnapshot
│   │   │   └── dataSchemas.ts      # Abgeleitete Typen aus Zod-Schemas
│   │   ├── prng.ts                 # Deterministischer Seeded PRNG (mulberry32)
│   │   ├── interpolator.ts         # 5-Jahres-Anker -> Quartals-Interpolation
│   │   ├── turnPipeline.ts         # Orchestrator der 12-Stufen-Quartalspipeline
│   │   └── modules/
│   │       ├── rd.ts               # F&E-Fortschritt, Komponenten- & Modell-Kalkulation
│   │       ├── patents.ts          # Patent-Vergabe, Laufzeiten & Lizenz-Abrechnung
│   │       ├── regulations.ts      # 3-Stufen-Prüfung (Mandate/Penalty/Sterne)
│   │       ├── production.ts       # Werke, Fertigungsstufen, Retooling, Fracht/Zoll
│   │       ├── suppliers.ts        # Make-or-Buy-Katalog, Lieferrisiko & Engpässe
│   │       ├── market.ts           # 14-Regionen x 6-Segmente Softmax-Nachfrage
│   │       ├── qualityRisk.ts      # Defektrate, Rückrufe & Grauzonen-Aufdeckung
│   │       ├── finance.ts          # GuV, Steuern, Kredite/Anleihen, Insolvenzcheck
│   │       ├── managers.ts         # Regelausführung der 4 Abteilungsleiter
│   │       ├── ai.ts               # KI-Entscheidungslogik & Persönlichkeitsvektoren
│   │       ├── events.ts           # Historische & dynamische Vorstands-Events
│   │       └── image.ts            # 4-Ebenen-Markenimage-Drift (global & regional)
│   ├── worker/
│   │   ├── sim.worker.ts           # Dedicated Web Worker Entrypoint
│   │   ├── protocol.ts             # Typisiertes Request/Response-Protokoll
│   │   └── client.ts               # Promise-basierte Worker-Bridge für UI
│   ├── data/
│   │   ├── eras.json               # Epochen-Definitionen (1900–2025+)
│   │   ├── regions.json            # 14 Weltregionen mit 5-Jahres-Fakten-Ankern
│   │   ├── commodities.json        # Rohstoffe & Energiepreise
│   │   ├── body_styles.json        # Karosserieformen & parametrische SVG-Geometrie
│   │   ├── technologies.json       # Erfindungen & Bauteilstufen
│   │   ├── regulations.json        # Historische & künftige Gesetze
│   │   ├── events.json             # Vorstands-Events & Wendepunkte
│   │   ├── manufacturers.json      # Historische KI-Hersteller
│   │   ├── suppliers.json          # Historische Zulieferer
│   │   ├── managers.json           # Archetypen & Perks der 4 Abteilungsleiter
│   │   ├── index.ts                # Zentraler Daten-Loader & Lookup-Maps
│   │   └── schemaValidation.ts     # Striktes Zod-Schema für alle JSON-Dateien
│   ├── storage/
│   │   ├── db.ts                   # Dexie.js Datenbankschema (saves, quarterHistory, namePacks, settings)
│   │   ├── saveService.ts          # Auto-Save, Multi-Slot, JSON-Export/-Import
│   │   └── namePackService.ts      # Auflösung ID -> Anzeigename & Custom Packs
│   ├── store/
│   │   ├── useGameStore.ts         # Aktiver GameState, letzter QuarterReport, Commands-Queue
│   │   ├── useUiStore.ts           # Aktiver Tab, Bottom-Sheet-State, Auswahlfilter
│   │   └── useNamePackStore.ts     # Aktives Name-Pack + Live-Resolver-Helper
│   ├── styles/
│   │   ├── tokens.css              # Semantische Design-Tokens (Fallback)
│   │   └── themes/
│   │       ├── era-1900s.css       # Blaupause / Pergament / Messing
│   │       ├── era-1920s.css       # Werkskarte / Früher Art-Déco-Übergang
│   │       ├── era-1930s.css       # Strenges Art Déco / Chrom & Gold
│   │       └── era-future.css      # Platzhalter-Tokens für 1950s–2020s
│   └── ui/
│       ├── layout/
│       │   ├── AppShell.tsx        # Top-HUD + Content-Area + BottomNav
│       │   └── BottomNav.tsx       # 5-Tab-Daumennavigation
│       ├── components/
│       │   ├── RadarChart.tsx      # Custom 6-Achsen-Live-SVG-Radar
│       │   ├── VehicleSilhouette.tsx # Parametrischer 2D-SVG-Fahrzeug-Renderer
│       │   ├── TimeSeriesChart.tsx # uPlot-Wrapper für Finanz-/Marktdaten
│       │   ├── WorldRegionsMap.tsx # Interaktive 14-Regionen-SVG-Touch-Karte
│       │   └── BottomSheet.tsx     # vaul-Wrapper mit Touch-Snap-Points
│       ├── tabs/
│       │   ├── HqTab.tsx           # Zentrale: Rundenwechsel, Warnungen, News
│       │   ├── RdTab.tsx           # Konstruktion: Baukasten, Modelle, Patente, Zulieferer
│       │   ├── ProductionTab.tsx   # Werke, Auslastung, Retooling, Logistik
│       │   ├── MarketsTab.tsx      # 14 Regionen, Regulierungs-Ampel, Trends
│       │   └── CorpTab.tsx         # Finanzen, Kredite, Abteilungsleiter, Settings
│       └── modals/
│           ├── BoardEventModal.tsx # Vorstands-Entscheidungen inkl. Risiko-Optionen
│           ├── NewGameWizard.tsx   # Firmenname, Startregion, Name-Pack-Wahl
│           └── NamePackEditor.tsx  # Editor & JSON-Import/Export für eigene Namen
└── tests/
    ├── engine/                     # Determinismus-, Unit- & 144-Quartale-Soak-Tests
    └── data/                       # Zod-Integritäts- und Referenz-Tests
```

---

## 3. Die 11 Modularen JSON-Schemas (Typen & Konkrete Beispiele)

### 3.1 `eras.json` — Epochen, Subsystem-Freischaltung & Normierung
Steuert das UI-Theme, verfügbare Fertigungsstufen, freigeschaltete Fahrzeug-Subsysteme und die Epochen-Normierungskappen für das 0–100-Radar-Chart.

```ts
export type SubsystemSlot =
  | 'engine'
  | 'transmission'
  | 'chassis'
  | 'body'
  | 'safety'
  | 'emissions'
  | 'electronics'
  | 'ev_battery';

export type FactoryTierId =
  | 'workshop'
  | 'batch_line'
  | 'assembly_line'
  | 'automated_line';

export interface EraDefinition {
  id: string;
  name: string;
  themeId: '1900s' | '1920s' | '1930s' | '1950s' | '1970s' | '1980s' | '2000s' | '2020s';
  startYear: number;
  endYear: number;
  unlockedSubsystems: SubsystemSlot[];
  unlockedFactoryTiers: FactoryTierId[];
  patentDurationQuarters: number;
  baseInterestRatePct: number;
  attributeNormalizationCaps: {
    performance: number;   // Rohwert für 100 Radar-Punkte in dieser Epoche
    comfort: number;
    reliability: number;
    safety: number;
    efficiency: number;
    style: number;
  };
}
```

```json
[
  {
    "id": "era_pioneer_1900",
    "name": "Pionier- & Manufaktur-Ära",
    "themeId": "1900s",
    "startYear": 1900,
    "endYear": 1913,
    "unlockedSubsystems": ["engine", "transmission", "chassis", "body"],
    "unlockedFactoryTiers": ["workshop", "batch_line"],
    "patentDurationQuarters": 16,
    "baseInterestRatePct": 4.5,
    "attributeNormalizationCaps": {
      "performance": 45,
      "comfort": 40,
      "reliability": 45,
      "safety": 35,
      "efficiency": 40,
      "style": 50
    }
  },
  {
    "id": "era_modern_2020",
    "name": "Elektrifizierung & Software-Ära (Post-MVP)",
    "themeId": "2020s",
    "startYear": 2020,
    "endYear": 2035,
    "unlockedSubsystems": [
      "engine", "transmission", "chassis", "body",
      "safety", "emissions", "electronics", "ev_battery"
    ],
    "unlockedFactoryTiers": ["workshop", "batch_line", "assembly_line", "automated_line"],
    "patentDurationQuarters": 12,
    "baseInterestRatePct": 3.5,
    "attributeNormalizationCaps": {
      "performance": 220,
      "comfort": 200,
      "reliability": 190,
      "safety": 240,
      "efficiency": 250,
      "style": 200
    }
  }
]
```

---

### 3.2 `regions.json` — 14 Weltregionen mit 5-Jahres-Fakten-Ankern
Basis für die Quartals-Interpolation von Bevölkerung, Kaufkraft, Straßenqualität, Kraftstoffpreisen und Zöllen.

```ts
export type BuyerSegment =
  | 'economy'
  | 'family'
  | 'executive'
  | 'luxury'
  | 'sport'
  | 'utility';

export interface RegionMacroAnchor {
  year: number;
  populationM: number;
  gdpPerCapitaUsd: number;      // kaufkraftbereinigte Referenz-USD (1990 Geary-Khamis / Maddison-Stil)
  motorizationRate: number;    // Fahrzeuge pro 1.000 Einwohner (Ziel-Sättigung)
  roadQuality: number;         // 0.0 bis 1.0 (beeinflusst Komfort-, Federungs- & Bodenfreiheitsbedarf)
  fuelPriceIndex: number;      // 1.0 = Basis-Referenz
  wageIndex: number;           // 1.0 = US-1900-Basis für lokale Werkslöhne
  importTariffPct: number;     // Durchschnittlicher Importzoll in %
}

export interface RegionDefinition {
  id: string;
  defaultName: string;
  mapSvgPathId: string;
  currencyLabel: string;
  leftHandTraffic: boolean;
  anchors: RegionMacroAnchor[];
  segmentDemandWeights: Record<BuyerSegment, number>;
  shippingCostPerUnit: Record<string, number>; // Ziel-RegionId -> USD Fracht/Einheit
  laborUnionStrength?: number;                 // Vorbereiteter Hook für Post-MVP Belegschaft
}
```

```json
[
  {
    "id": "central_europe",
    "defaultName": "Mitteleuropa (DACH)",
    "mapSvgPathId": "reg_central_europe",
    "currencyLabel": "Mark / RM",
    "leftHandTraffic": false,
    "anchors": [
      { "year": 1900, "populationM": 64.0, "gdpPerCapitaUsd": 2985, "motorizationRate": 0.15, "roadQuality": 0.42, "fuelPriceIndex": 1.35, "wageIndex": 0.85, "importTariffPct": 12 },
      { "year": 1905, "populationM": 68.2, "gdpPerCapitaUsd": 3120, "motorizationRate": 0.45, "roadQuality": 0.45, "fuelPriceIndex": 1.30, "wageIndex": 0.88, "importTariffPct": 14 },
      { "year": 1910, "populationM": 72.8, "gdpPerCapitaUsd": 3348, "motorizationRate": 1.20, "roadQuality": 0.50, "fuelPriceIndex": 1.28, "wageIndex": 0.92, "importTariffPct": 15 },
      { "year": 1915, "populationM": 75.5, "gdpPerCapitaUsd": 2950, "motorizationRate": 1.50, "roadQuality": 0.48, "fuelPriceIndex": 2.40, "wageIndex": 0.90, "importTariffPct": 25 },
      { "year": 1920, "populationM": 70.1, "gdpPerCapitaUsd": 2796, "motorizationRate": 2.10, "roadQuality": 0.46, "fuelPriceIndex": 2.10, "wageIndex": 0.72, "importTariffPct": 22 },
      { "year": 1925, "populationM": 72.4, "gdpPerCapitaUsd": 3532, "motorizationRate": 4.80, "roadQuality": 0.56, "fuelPriceIndex": 1.45, "wageIndex": 0.95, "importTariffPct": 25 },
      { "year": 1930, "populationM": 74.6, "gdpPerCapitaUsd": 3973, "motorizationRate": 9.50, "roadQuality": 0.63, "fuelPriceIndex": 1.38, "wageIndex": 1.02, "importTariffPct": 32 },
      { "year": 1935, "populationM": 76.8, "gdpPerCapitaUsd": 4120, "motorizationRate": 14.20, "roadQuality": 0.72, "fuelPriceIndex": 1.55, "wageIndex": 1.05, "importTariffPct": 40 }
    ],
    "segmentDemandWeights": {
      "economy": 0.28,
      "family": 0.24,
      "executive": 0.18,
      "luxury": 0.12,
      "sport": 0.08,
      "utility": 0.10
    },
    "shippingCostPerUnit": {
      "central_europe": 10,
      "france_benelux": 35,
      "uk_ireland": 55,
      "us_northeast": 145
    },
    "laborUnionStrength": 0.65
  }
]
```

---

### 3.3 `commodities.json` — Rohstoffe & Vorprodukt-Preisindizes
Liefert die Basis-Materialkostenkurve für Produktion und Kraftstoff-Effizienz-Relevanz.

```ts
export interface CommodityDefinition {
  id: 'steel' | 'rubber' | 'oil_fuel' | 'wood_textile' | 'aluminum' | 'semiconductors' | 'lithium';
  name: string;
  unitLabel: string;
  availableFromYear: number;
  anchors: Array<{ year: number; priceIndex: number }>; // 100 = 1900 Basis
}
```

```json
[
  {
    "id": "steel",
    "name": "Industrie- & Karosseriestahl",
    "unitLabel": "Index (1900 = 100)",
    "availableFromYear": 1900,
    "anchors": [
      { "year": 1900, "priceIndex": 100 },
      { "year": 1910, "priceIndex": 92 },
      { "year": 1915, "priceIndex": 148 },
      { "year": 1920, "priceIndex": 165 },
      { "year": 1925, "priceIndex": 108 },
      { "year": 1930, "priceIndex": 95 },
      { "year": 1935, "priceIndex": 98 }
    ]
  },
  {
    "id": "rubber",
    "name": "Natur- & Synthesekautschuk",
    "unitLabel": "Index (1900 = 100)",
    "availableFromYear": 1900,
    "anchors": [
      { "year": 1900, "priceIndex": 100 },
      { "year": 1910, "priceIndex": 185 },
      { "year": 1915, "priceIndex": 120 },
      { "year": 1925, "priceIndex": 140 },
      { "year": 1930, "priceIndex": 68 },
      { "year": 1935, "priceIndex": 74 }
    ]
  }
]
```

---

### 3.4 `body_styles.json` — Karosserieformen, Trends & Parametrische SVG-Geometrie
Steuert Aerodynamik, Kosten, Zielsegmente, epochenspezifische Popularität sowie die Geometrieparameter für die dynamische 2D-SVG-Silhouette.

```ts
export interface BodyStyleDefinition {
  id: string;
  name: string;
  availableFromYear: number;
  obsoleteAfterYear?: number;
  costMultiplier: number;
  weightKgBase: number;
  dragCdBase: number;
  targetSegments: BuyerSegment[];
  popularityAnchors: Array<{ year: number; weight: number }>;
  svgGeometry: {
    roofHeightRatio: number;     // 0.0 (offen) bis 1.0 (hohes Dach)
    cabinLengthRatio: number;    // Anteil an Gesamtlänge
    trunkLengthRatio: number;
    hasOpenCabin: boolean;
    hasRunningBoards: boolean;
    wheelStyle: 'spoke' | 'artillery' | 'disc' | 'alloy';
    fenderCurvature: number;     // 0.0 (eckig/Kutschenstil) bis 1.0 (Stromlinie)
  };
}
```

```json
[
  {
    "id": "phaeton",
    "name": "Offener Phaeton / Tourenwagen",
    "availableFromYear": 1900,
    "costMultiplier": 0.95,
    "weightKgBase": 680,
    "dragCdBase": 0.78,
    "targetSegments": ["family", "economy", "utility"],
    "popularityAnchors": [
      { "year": 1900, "weight": 0.55 },
      { "year": 1915, "weight": 0.65 },
      { "year": 1925, "weight": 0.35 },
      { "year": 1935, "weight": 0.08 }
    ],
    "svgGeometry": {
      "roofHeightRatio": 0.15,
      "cabinLengthRatio": 0.52,
      "trunkLengthRatio": 0.12,
      "hasOpenCabin": true,
      "hasRunningBoards": true,
      "wheelStyle": "spoke",
      "fenderCurvature": 0.25
    }
  },
  {
    "id": "sedan",
    "name": "Geschlossene Limousine (Sedan)",
    "availableFromYear": 1912,
    "costMultiplier": 1.15,
    "weightKgBase": 920,
    "dragCdBase": 0.62,
    "targetSegments": ["family", "executive", "economy"],
    "popularityAnchors": [
      { "year": 1912, "weight": 0.08 },
      { "year": 1920, "weight": 0.25 },
      { "year": 1928, "weight": 0.58 },
      { "year": 1935, "weight": 0.72 }
    ],
    "svgGeometry": {
      "roofHeightRatio": 0.92,
      "cabinLengthRatio": 0.50,
      "trunkLengthRatio": 0.20,
      "hasOpenCabin": false,
      "hasRunningBoards": true,
      "wheelStyle": "disc",
      "fenderCurvature": 0.65
    }
  }
]
```

---

### 3.5 `technologies.json` — Erfindungen, Bauteile & Patentierbarkeit
Definiert den technologischen Fortschritt über Jahrzehnte. `complianceTags` verknüpfen Erfindungen direkt mit Regulierungs-Prüfungen.

```ts
export interface TechnologyDefinition {
  id: string;
  name: string;
  category: 'engine' | 'transmission' | 'chassis' | 'body' | 'safety' | 'emissions' | 'electronics' | 'ev_battery';
  subsystemSlot: SubsystemSlot;
  historicalYear: number;
  prerequisites: string[];
  rdPointsCost: number;
  patentable: boolean;
  supplierAvailableYear?: number;
  unitCostDeltaUsd: number;
  attributeEffects: Partial<Record<'performance' | 'comfort' | 'reliability' | 'safety' | 'efficiency' | 'style', number>>;
  complianceTags: string[];
}
```

```json
[
  {
    "id": "tech_electric_starter",
    "name": "Elektrischer Anlasser",
    "category": "engine",
    "subsystemSlot": "engine",
    "historicalYear": 1911,
    "prerequisites": [],
    "rdPointsCost": 420,
    "patentable": true,
    "supplierAvailableYear": 1912,
    "unitCostDeltaUsd": 28,
    "attributeEffects": { "comfort": 12, "safety": 6, "reliability": 4 },
    "complianceTags": ["electric_starter"]
  },
  {
    "id": "tech_four_wheel_brakes",
    "name": "Vierrad-Bremssystem",
    "category": "chassis",
    "subsystemSlot": "chassis",
    "historicalYear": 1920,
    "prerequisites": [],
    "rdPointsCost": 520,
    "patentable": true,
    "supplierAvailableYear": 1924,
    "unitCostDeltaUsd": 35,
    "attributeEffects": { "safety": 18, "performance": 5 },
    "complianceTags": ["four_wheel_brakes"]
  },
  {
    "id": "tech_safety_glass",
    "name": "Verbund-Sicherheitsglas",
    "category": "safety",
    "subsystemSlot": "safety",
    "historicalYear": 1926,
    "prerequisites": [],
    "rdPointsCost": 350,
    "patentable": true,
    "supplierAvailableYear": 1928,
    "unitCostDeltaUsd": 22,
    "attributeEffects": { "safety": 14, "comfort": 3 },
    "complianceTags": ["safety_glass"]
  },
  {
    "id": "tech_abs_braking",
    "name": "Antiblockiersystem (ABS) (Post-MVP)",
    "category": "safety",
    "subsystemSlot": "safety",
    "historicalYear": 1978,
    "prerequisites": ["tech_four_wheel_brakes"],
    "rdPointsCost": 2800,
    "patentable": true,
    "supplierAvailableYear": 1980,
    "unitCostDeltaUsd": 290,
    "attributeEffects": { "safety": 35, "reliability": 4 },
    "complianceTags": ["abs"]
  }
]
```

---

### 3.6 `regulations.json` — 3-Stufen-Regulierungssystem & Grauzonen-Option
Unterstützt nahtlos frühe Hubraumsteuern, Sicherheitsglas-Pflichten und künftige Abgasnormen wie Euro 7.

```ts
export interface RegulationDefinition {
  id: string;
  name: string;
  regionIds: string[];
  announceYear: number;
  announceQuarter: 1 | 2 | 3 | 4;
  effectiveYear: number;
  effectiveQuarter: 1 | 2 | 3 | 4;
  enforcementType: 'mandate' | 'penalty' | 'rating_factor';
  requirement: {
    requiredComplianceTags?: string[];
    maxDisplacementTaxFormula?: {
      type: 'rac_hp' | 'fleet_co2';
      threshold: number;
      penaltyPerPointUsd: number;
    };
    minSafetyScore?: number;
  };
  grayAreaBypass?: {
    label: string;
    costReductionOrAvoidancePct: number;
    quarterlyDetectionChance: number; // z. B. 0.04 = 4 % pro Quartal
    scandalFineUsd: number;
    imagePenaltyReliability: number;
  };
}
```

```json
[
  {
    "id": "reg_uk_rac_hp_tax_1910",
    "name": "Britische RAC-Steuer-PS-Abgabe",
    "regionIds": ["uk_ireland"],
    "announceYear": 1909,
    "announceQuarter": 2,
    "effectiveYear": 1910,
    "effectiveQuarter": 1,
    "enforcementType": "penalty",
    "requirement": {
      "maxDisplacementTaxFormula": {
        "type": "rac_hp",
        "threshold": 12,
        "penaltyPerPointUsd": 14
      }
    },
    "grayAreaBypass": {
      "label": "Bohrungs- & Leistungsangaben für RAC-Prüfung kleinrechnen",
      "costReductionOrAvoidancePct": 0.75,
      "quarterlyDetectionChance": 0.035,
      "scandalFineUsd": 45000,
      "imagePenaltyReliability": -12
    }
  },
  {
    "id": "reg_us_safety_glass_1934",
    "name": "Sicherheitsglas-Zulassungspflicht (Ostküste)",
    "regionIds": ["us_northeast", "us_midwest"],
    "announceYear": 1932,
    "announceQuarter": 3,
    "effectiveYear": 1934,
    "effectiveQuarter": 1,
    "enforcementType": "mandate",
    "requirement": {
      "requiredComplianceTags": ["safety_glass"]
    }
  },
  {
    "id": "reg_eu_euro_7_2026",
    "name": "Euro-7-Abgas- & Bremsstaubnorm (Post-MVP)",
    "regionIds": ["central_europe", "france_benelux", "southern_europe", "nordics"],
    "announceYear": 2024,
    "announceQuarter": 1,
    "effectiveYear": 2026,
    "effectiveQuarter": 4,
    "enforcementType": "mandate",
    "requirement": {
      "requiredComplianceTags": ["euro7_aftertreatment"]
    }
  }
]
```

---

### 3.7 `events.json` — Historische Wendepunkte als Vorstands-Events
Steuert Makro-Schocks und bietet echte strategische Entscheidungen (inkl. riskanter Optionen).

```ts
export interface BoardEventChoice {
  id: string;
  label: string;
  description: string;
  isRisky?: boolean;
  immediateCashDeltaUsd?: number;
  imageDeltas?: Partial<Record<'prestige' | 'sportiness' | 'reliability' | 'innovation', number>>;
  playerModifiers?: {
    durationQuarters: number;
    productionCostMultiplier?: number;
    demandMultiplier?: number;
    rdSpeedMultiplier?: number;
    restrictedExportRegions?: string[];
    guaranteedRevenuePerQuarterUsd?: number;
  };
  riskCheck?: {
    quarterlyDetectionChance: number;
    scandalCashPenaltyUsd: number;
    scandalImagePenalty: number;
  };
}

export interface EventDefinition {
  id: string;
  title: string;
  description: string;
  trigger:
    | { type: 'date'; year: number; quarter: 1 | 2 | 3 | 4 }
    | { type: 'condition'; minYear: number; conditionKey: 'low_cash' | 'high_market_share' | 'recall_crisis' };
  durationQuarters: number;
  affectedRegionIds: string[] | 'global';
  macroModifiers: {
    demandMultiplier?: number;
    steelPriceMultiplier?: number;
    rubberPriceMultiplier?: number;
    fuelPriceMultiplier?: number;
    interestRateDeltaPct?: number;
  };
  choices: BoardEventChoice[];
}
```

```json
[
  {
    "id": "evt_ww1_outbreak_1914",
    "title": "Ausbruch des Ersten Weltkriegs",
    "description": "Europa mobilisiert. Zivile Nachfrage bricht ein, Stahlpreise steigen stark – doch Militärverwaltungen suchen dringend Transport- und Stabswagen.",
    "trigger": { "type": "date", "year": 1914, "quarter": 3 },
    "durationQuarters": 18,
    "affectedRegionIds": ["central_europe", "france_benelux", "uk_ireland", "eastern_europe", "southern_europe"],
    "macroModifiers": {
      "demandMultiplier": 0.35,
      "steelPriceMultiplier": 1.55,
      "fuelPriceMultiplier": 1.85,
      "interestRateDeltaPct": 2.0
    },
    "choices": [
      {
        "id": "choice_war_contracts",
        "label": "Rüstungs- & Lkw-Staatsaufträge annehmen",
        "description": "Garantierte Staatsabnahme und volle Werkauslastung, aber Exportstopp in gegnerische Regionen.",
        "isRisky": false,
        "playerModifiers": {
          "durationQuarters": 16,
          "guaranteedRevenuePerQuarterUsd": 65000,
          "restrictedExportRegions": ["us_northeast"]
        }
      },
      {
        "id": "choice_war_profiteering",
        "label": "Überhöhte Margen & Billigstahl in Staatsverträgen",
        "description": "Maximiert den Kriegsgewinn pro Fahrzeug, birgt aber das Risiko eines Lieferanten- und Qualitäts-Skandals.",
        "isRisky": true,
        "playerModifiers": {
          "durationQuarters": 16,
          "guaranteedRevenuePerQuarterUsd": 95000,
          "productionCostMultiplier": 0.85
        },
        "riskCheck": {
          "quarterlyDetectionChance": 0.06,
          "scandalCashPenaltyUsd": 120000,
          "scandalImagePenalty": -18
        }
      },
      {
        "id": "choice_civilian_export",
        "label": "Auf neutrale Exportmärkte (USA / Übersee) umschwenken",
        "description": "Vermeidet Kriegslieferungen und schont das langfristige Markenimage, erfordert aber teure Fracht.",
        "imageDeltas": { "reliability": 4, "prestige": 3 },
        "playerModifiers": {
          "durationQuarters": 16,
          "demandMultiplier": 1.1
        }
      }
    ]
  },
  {
    "id": "evt_great_depression_1929",
    "title": "Schwarzer Donnerstag: Weltwirtschaftskrise",
    "description": "Der Börsencrash reißt die globale Kaufkraft in die Tiefe. Überkapazitäten im Fließbandbetrieb drohen den Konzern zu erdrücken.",
    "trigger": { "type": "date", "year": 1929, "quarter": 4 },
    "durationQuarters": 16,
    "affectedRegionIds": "global",
    "macroModifiers": {
      "demandMultiplier": 0.48,
      "interestRateDeltaPct": 2.5
    },
    "choices": [
      {
        "id": "choice_austerity_economy",
        "label": "Radikales Sparprogramm & Fokus auf Kleinwagen",
        "description": "Senkt Werk-Fixkosten vorübergehend und richtet das Portfolio auf das Economy-Segment aus.",
        "playerModifiers": { "durationQuarters": 12, "productionCostMultiplier": 0.90 }
      },
      {
        "id": "choice_counter_cyclical",
        "label": "Antizyklisch in Patente & Stromlinien-Technik investieren",
        "description": "Teuer in der Krise, beschleunigt aber F&E deutlich für den kommenden Aufschwung.",
        "immediateCashDeltaUsd": -40000,
        "imageDeltas": { "innovation": 8 },
        "playerModifiers": { "durationQuarters": 10, "rdSpeedMultiplier": 1.35 }
      }
    ]
  }
]
```

---

### 3.8 `manufacturers.json` — Historische KI-Hersteller
`defaultName` ist entkoppelt vom Name-Pack-Layer; `parentCompanyId` ermöglicht spätere Konzernstrukturen.

```ts
export interface ManufacturerDefinition {
  id: string;
  defaultName: string;
  shortName: string;
  foundedYear: number;
  homeRegionId: string;
  brandColor: string;
  startingCashUsd: number;
  personality: {
    massMarket: number;     // 0.0–1.0
    luxuryFocus: number;    // 0.0–1.0
    innovation: number;     // 0.0–1.0
    aggressiveness: number; // Preis- & Expansionsdruck
    riskAppetite: number;   // Neigung zu Grauzonen/knapper QS
  };
  startingImage: {
    prestige: number;
    sportiness: number;
    reliability: number;
    innovation: number;
  };
  mergerRule?: {
    year: number;
    quarter: 1 | 2 | 3 | 4;
    mergeWithId: string;
    resultingName: string;
  };
  parentCompanyId?: string; // Vorbereiteter Hook für M&A / Konzerntöchter
}
```

```json
[
  {
    "id": "mfr_benz",
    "defaultName": "Benz & Cie.",
    "shortName": "BENZ",
    "foundedYear": 1900,
    "homeRegionId": "central_europe",
    "brandColor": "#1E3A5F",
    "startingCashUsd": 140000,
    "personality": {
      "massMarket": 0.35,
      "luxuryFocus": 0.72,
      "innovation": 0.85,
      "aggressiveness": 0.40,
      "riskAppetite": 0.15
    },
    "startingImage": { "prestige": 65, "sportiness": 45, "reliability": 70, "innovation": 78 },
    "mergerRule": {
      "year": 1926,
      "quarter": 2,
      "mergeWithId": "mfr_daimler",
      "resultingName": "Daimler-Benz AG"
    }
  },
  {
    "id": "mfr_ford",
    "defaultName": "Ford Motor Company",
    "shortName": "FORD",
    "foundedYear": 1903,
    "homeRegionId": "us_midwest",
    "brandColor": "#003478",
    "startingCashUsd": 180000,
    "personality": {
      "massMarket": 0.98,
      "luxuryFocus": 0.12,
      "innovation": 0.75,
      "aggressiveness": 0.92,
      "riskAppetite": 0.25
    },
    "startingImage": { "prestige": 35, "sportiness": 25, "reliability": 68, "innovation": 65 }
  }
]
```

---

### 3.9 `suppliers.json` — Historische Zulieferer für Make-or-Buy
Ermöglicht sofortige Baukasten-Beschaffung ohne eigene F&E – inklusive Qualität, Aufpreis und Lieferkettenrisiko.

```ts
export interface SupplierDefinition {
  id: string;
  defaultName: string;
  foundedYear: number;
  homeRegionId: string;
  specialtyCategories: Array<'engine' | 'transmission' | 'chassis' | 'body' | 'safety' | 'electronics'>;
  catalogOfferings: Array<{
    offeringId: string;
    name: string;
    componentType: 'engine' | 'transmission' | 'chassis' | 'subsystem_kit';
    availableFromYear: number;
    availableUntilYear?: number;
    unitPriceUsd: number;
    grantedComplianceTags: string[];
    baseStats: Partial<Record<'performance' | 'comfort' | 'reliability' | 'safety' | 'efficiency', number>>;
  }>;
  qualityScore: number;     // 0.0–1.0
  supplyRiskBase: number;   // Quartals-Wahrscheinlichkeit für Engpass/Streik
}
```

```json
[
  {
    "id": "sup_bosch",
    "defaultName": "Robert Bosch GmbH",
    "foundedYear": 1900,
    "homeRegionId": "central_europe",
    "specialtyCategories": ["engine", "electronics"],
    "catalogOfferings": [
      {
        "offeringId": "bosch_magneto_1902",
        "name": "Bosch Hochspannungs-Magnetzünder",
        "componentType": "subsystem_kit",
        "availableFromYear": 1902,
        "unitPriceUsd": 22,
        "grantedComplianceTags": ["electric_ignition"],
        "baseStats": { "reliability": 14, "performance": 6 }
      }
    ],
    "qualityScore": 0.94,
    "supplyRiskBase": 0.02
  },
  {
    "id": "sup_zf",
    "defaultName": "Zahnradfabrik Friedrichshafen (ZF)",
    "foundedYear": 1915,
    "homeRegionId": "central_europe",
    "specialtyCategories": ["transmission"],
    "catalogOfferings": [
      {
        "offeringId": "zf_soden_4spd_1920",
        "name": "ZF-Soden-4-Gang-Getriebe",
        "componentType": "transmission",
        "availableFromYear": 1920,
        "unitPriceUsd": 78,
        "grantedComplianceTags": [],
        "baseStats": { "reliability": 16, "efficiency": 10, "comfort": 8 }
      }
    ],
    "qualityScore": 0.92,
    "supplyRiskBase": 0.025
  },
  {
    "id": "sup_budd",
    "defaultName": "Edward G. Budd Mfg. Co.",
    "foundedYear": 1912,
    "homeRegionId": "us_northeast",
    "specialtyCategories": ["body", "safety"],
    "catalogOfferings": [
      {
        "offeringId": "budd_all_steel_1916",
        "name": "Budd Pressstahl-Ganzkarosserie",
        "componentType": "subsystem_kit",
        "availableFromYear": 1916,
        "unitPriceUsd": 95,
        "grantedComplianceTags": ["all_steel_body"],
        "baseStats": { "safety": 16, "reliability": 10, "style": 8 }
      }
    ],
    "qualityScore": 0.89,
    "supplyRiskBase": 0.03
  }
]
```

---

### 3.10 `managers.json` — Abteilungsleiter-Archetypen (Smart Automation)

```ts
export interface ManagerArchetype {
  id: string;
  role: 'sales' | 'production' | 'rd' | 'finance';
  tier: 'junior' | 'senior' | 'veteran';
  title: string;
  availableFromYear: number;
  quarterlySalaryUsd: number;
  perkDescription: string;
  perkEffect: {
    metric: 'sales_velocity' | 'retooling_discount' | 'rd_speed' | 'loan_spread_bps';
    value: number;
  };
  defaultRules: Record<string, boolean | number | string>;
}
```

```json
[
  {
    "id": "mgr_sales_senior",
    "role": "sales",
    "tier": "senior",
    "title": "Erfahrener Vertriebsleiter",
    "availableFromYear": 1900,
    "quarterlySalaryUsd": 2400,
    "perkDescription": "+4 % Absatzgeschwindigkeit und automatische Lager-Räumungsrabatte",
    "perkEffect": { "metric": "sales_velocity", "value": 0.04 },
    "defaultRules": {
      "autoPriceEnabled": false,
      "minTargetMarginPct": 14,
      "clearanceDiscountThresholdQuarters": 2
    }
  },
  {
    "id": "mgr_cto_veteran",
    "role": "rd",
    "tier": "veteran",
    "title": "Chef-Ingenieur (Veteran)",
    "availableFromYear": 1900,
    "quarterlySalaryUsd": 4200,
    "perkDescription": "+12 % F&E-Geschwindigkeit und automatische Gesetzes-Vorwarnung (6 Quartale)",
    "perkEffect": { "metric": "rd_speed", "value": 0.12 },
    "defaultRules": {
      "rdFocus": "balanced",
      "warnUpcomingRegulationsQuarters": 6,
      "autoDraftComplianceFacelift": true
    }
  }
]
```

---

### 3.11 `name_pack.schema.json` — Nutzergenerierte Namenspakete
Erlaubt vollständiges Umbenennen von KI-Marken, Zulieferern und Regionen ohne Auswirkung auf Savegames.

```ts
export interface NamePack {
  packId: string;
  packName: string;
  author: string;
  version: string;
  overrides: {
    manufacturers: Record<string, { name: string; shortName?: string; brandColor?: string }>;
    suppliers: Record<string, { name: string }>;
    regions?: Record<string, { name: string }>;
  };
}
```

```json
{
  "packId": "community_fictional_classics_v1",
  "packName": "Fiktive Klassiker-Hommage",
  "author": "Spieler-Custom",
  "version": "1.0.0",
  "overrides": {
    "manufacturers": {
      "mfr_ford": { "name": "Dearborn Motor Works", "shortName": "DMW", "brandColor": "#1B4F72" },
      "mfr_benz": { "name": "Rheinische Motorenwerke", "shortName": "RMW", "brandColor": "#2C3E50" }
    },
    "suppliers": {
      "sup_bosch": { "name": "Neckar Elektrotechnik AG" }
    }
  }
}
```

---

## 4. Zentraler `GameState` & `QuarterReport` Vertrag

```ts
export interface GameState {
  schemaVersion: number;            // Start: 1
  seed: number;
  prngState: number;
  date: {
    year: number;
    quarter: 1 | 2 | 3 | 4;
    totalQuartersElapsed: number;
    currentEraId: string;
  };
  playerCompany: CompanyState;      // inkl. cash, loans, factories, components, models, managers, brandImage
  aiCompanies: CompanyState[];
  patents: PatentRecord[];
  activeRegulations: ActiveRegulationState[];
  activeEvents: ActiveEventState[];
  pendingBoardEvents: EventDefinition[];
  regionStates: Record<string, RegionRuntimeState>; // interpolierte Makrodaten + aktive Nachfrage/Trends

  // Vorbereitete optionale Hooks für spätere Backlog-Features (ohne Savegame-Bruch)
  extensions?: {
    motorsport?: unknown;
    workforce?: unknown;
    stockMarket?: unknown;
  };
}

export interface QuarterReport {
  date: { year: number; quarter: 1 | 2 | 3 | 4 };
  financialSummary: {
    revenueUsd: number;
    cogsUsd: number;
    fixedAndRdUsd: number;
    penaltiesAndRecallsUsd: number;
    licenseNetUsd: number;
    netProfitUsd: number;
    endingCashUsd: number;
  };
  unitsProduced: number;
  unitsSold: number;
  managerActionLogs: string[];
  regulatoryAlerts: Array<{ regionId: string; modelId: string; status: 'warning' | 'penalized' | 'banned' }>;
  recallAndScandalEvents: string[];
  patentNews: string[];
  historySnapshot: {
    quarterIndex: number;
    cashUsd: number;
    netProfitUsd: number;
    globalMarketSharePct: number;
    unitsSold: number;
    avgBrandImage: number;
  };
}
```
