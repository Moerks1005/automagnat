import {
  buildsModel,
  getPlannedUnits,
  getPlantOrders,
  getUnitsOfModel,
} from '../../engine/productionLines';
import { computeCreditDemandShare, getCarFinance } from '../../engine/modules/carFinance';
import type { CompanyState, FactoryState, GameState } from '../../engine/types/gameState';
import type {
  ModelMarketDiagnostics,
  ModelSalesSummary,
  RegionSalesDiagnostics,
  SalesBottleneck,
} from '../../engine/types/report';
import type { GameTarget } from './navigation';

export interface SalesReason {
  modelId: string;
  headline: string;
  reason: string;
  /** True when buyers were turned away or stayed away in relevant numbers */
  isProblem: boolean;
  missedUnits: number;
  action: { label: string; target: GameTarget };
}

type RegionNamer = (regionId: string) => string;

function lostUnits(region: RegionSalesDiagnostics): number {
  return Math.max(0, region.interestedUnits - region.soldUnits);
}

function findMainBottleneck(diagnostics: ModelMarketDiagnostics): {
  kind: SalesBottleneck;
  region: RegionSalesDiagnostics | null;
  missed: number;
} {
  const lost: Record<SalesBottleneck, number> = { demand: 0, stock: 0, dealers: 0 };
  for (const region of diagnostics.regions) lost[region.bottleneck] += lostUnits(region);
  const kind: SalesBottleneck = lost.dealers > lost.stock ? 'dealers' : 'stock';
  const threshold = Math.max(1, diagnostics.interestedUnits * 0.08);
  const effectiveKind = lost[kind] >= threshold ? kind : 'demand';
  const relevant = diagnostics.regions.filter((r) => r.bottleneck === effectiveKind);
  const region =
    [...relevant].sort((a, b) =>
      effectiveKind === 'demand'
        ? b.marketSizeUnits - a.marketSizeUnits
        : lostUnits(b) - lostUnits(a)
    )[0] ?? null;
  return { kind: effectiveKind, region, missed: effectiveKind === 'demand' ? 0 : lost[kind] };
}

function explainStock(
  summary: ModelSalesSummary,
  diagnostics: ModelMarketDiagnostics,
  company: CompanyState,
  regionName: string
): { reason: string; label: string; target?: GameTarget } {
  const plants = company.factories.filter((f) => buildsModel(f, summary.modelId));
  if (plants.length === 0) {
    return { reason: 'Kein Werk baut dieses Modell.', label: 'Werk zuweisen' };
  }
  if (plants.every((f) => f.status !== 'active')) {
    return { reason: 'Das Werk wird gerade gebaut oder umgerüstet.', label: 'Zum Werk' };
  }
  const leftover = diagnostics.regions.reduce(
    (sum, r) => sum + Math.max(0, r.stockBefore - r.soldUnits),
    0
  );
  if (leftover > 0 && diagnostics.regions.length > 1) {
    return {
      reason: `In ${regionName} waren die Autos ausverkauft, anderswo stehen noch ${leftover} im Lager.`,
      label: 'Verteilung ändern',
    };
  }
  const isInSetup = (f: FactoryState) =>
    getPlantOrders(f).some((o) => o.modelId === summary.modelId && Boolean(o.setupQuarters));
  if (plants.every(isInSetup)) {
    return { reason: 'Die Linie für dieses Modell wird noch eingerichtet.', label: 'Zum Werk' };
  }
  const target = plants.reduce((sum, f) => sum + getUnitsOfModel(f, summary.modelId), 0);
  // What other models leave free in the same plants
  const capacity = plants.reduce(
    (sum, f) =>
      sum + getUnitsOfModel(f, summary.modelId) + f.capacityPerQuarter - getPlannedUnits(f),
    0
  );
  if (target < capacity) {
    return {
      reason: `Zu wenig Autos: Geplant sind ${target.toLocaleString('de-DE')}, möglich wären ${capacity.toLocaleString('de-DE')} pro Quartal.`,
      label: 'Mehr bauen',
    };
  }
  if (diagnostics.interestedUnits >= summary.unitsSold * 1.5) {
    return {
      reason: `Ihre Werke bauen schon so viel sie können (${capacity.toLocaleString('de-DE')} pro Quartal). Bei so viel Andrang bringt ein höherer Preis am schnellsten mehr Gewinn.`,
      label: 'Preis ändern',
      target: { kind: 'sales', modelId: summary.modelId, section: 'pricing' },
    };
  }
  return {
    reason: `Ihre Werke bauen schon so viel sie können (${capacity.toLocaleString('de-DE')} pro Quartal).`,
    label: 'Werke ausbauen',
  };
}

function explainDemand(
  modelId: string,
  region: RegionSalesDiagnostics,
  company: CompanyState,
  regionName: string,
  year: number
): { reason: string; label: string; target: GameTarget; weight: number } {
  const { drivers } = region;
  const presence = company.dealerPresence[region.regionId] ?? 0;
  const awareness = company.regionalBrandAwareness?.[region.regionId] ?? 0;

  // Deficit against what an average successful car reaches, all on the scale of the buyer score
  const candidates: Array<{
    weight: number;
    reason: string;
    label: string;
    target: GameTarget;
  }> = [
    {
      weight: -drivers.price * 1.2,
      reason: `Der Preis schreckt Käufer in ${regionName} ab.`,
      label: 'Preis ändern',
      target: { kind: 'sales', modelId, section: 'pricing' },
    },
    {
      weight: (0.42 - presence) * 5,
      reason: `Ihr Händlernetz in ${regionName} erreicht nur wenige Kunden.`,
      label: 'Händlernetz ausbauen',
      target: { kind: 'dealers', regionId: region.regionId },
    },
    {
      weight: (45 - awareness) / 28,
      reason: `Ihre Marke ist in ${regionName} noch kaum bekannt.`,
      label: 'Werbung starten',
      target: { kind: 'sales', modelId, section: 'campaigns' },
    },
    {
      weight:
        getCarFinance(company).mode === 'none'
          ? computeCreditDemandShare(region.regionId, year) * 2
          : 0,
      reason: `Viele Käufer in ${regionName} wollen in Raten zahlen, und das geht bei Ihnen nicht.`,
      label: 'Ratenkauf anbieten',
      target: { kind: 'credit' },
    },
    {
      weight: 2.1 - drivers.quality,
      reason: 'Eigenschaften und Ausstattung überzeugen zu wenig.',
      label: 'Modell verbessern',
      target: { kind: 'models' },
    },
    {
      weight: -drivers.body * 1.1,
      reason: 'Die Karosserieform ist bei Käufern gerade wenig gefragt.',
      label: 'Neues Modell planen',
      target: { kind: 'models' },
    },
    {
      weight: -drivers.age * 1.3,
      reason: 'Das Modell gilt als veraltet.',
      label: 'Modell überarbeiten',
      target: { kind: 'models' },
    },
    {
      weight: -drivers.press * 1.3,
      reason: 'Schlechte Testberichte halten Käufer fern.',
      label: 'Testbericht ansehen',
      target: { kind: 'sales', modelId, section: 'press' },
    },
  ];
  return candidates.sort((a, b) => b.weight - a.weight)[0];
}

/** Why a model sold as it did last quarter, in one sentence with the matching setting */
export function explainModelSales(
  summary: ModelSalesSummary,
  state: GameState,
  nameRegion: RegionNamer
): SalesReason | null {
  const { diagnostics } = summary;
  if (!diagnostics) return null;
  const company = state.playerCompany;
  const model = company.models.find((m) => m.id === summary.modelId);
  if (!model || model.status === 'discontinued') return null;

  const interested = Math.max(diagnostics.interestedUnits, summary.unitsSold);
  const headline = `${interested.toLocaleString('de-DE')} ${interested === 1 ? 'Interessent' : 'Interessenten'} im Quartal, ${summary.unitsSold.toLocaleString('de-DE')} verkauft`;
  const { kind, region, missed } = findMainBottleneck(diagnostics);
  const base = { modelId: summary.modelId, headline, missedUnits: missed };

  if (!region) {
    return {
      ...base,
      reason: 'Das Modell wird in keiner Region angeboten, in der Sie Händler haben.',
      isProblem: true,
      action: { label: 'Regionen freigeben', target: { kind: 'sales', modelId: model.id, section: 'pricing' } },
    };
  }

  const regionName = nameRegion(region.regionId);
  if (kind === 'dealers') {
    return {
      ...base,
      reason: `Ihre Händler in ${regionName} sind ausgelastet: Mehr als ${region.dealerCapacity} Autos pro Quartal schaffen sie nicht.`,
      isProblem: true,
      action: { label: 'Händlernetz ausbauen', target: { kind: 'dealers', regionId: region.regionId } },
    };
  }
  if (kind === 'stock') {
    const { reason, label, target } = explainStock(summary, diagnostics, company, regionName);
    return {
      ...base,
      reason,
      isProblem: true,
      action: { label, target: target ?? { kind: 'production' } },
    };
  }
  const demand = explainDemand(model.id, region, company, regionName, state.date.year);
  const leftover = diagnostics.regions.reduce(
    (sum, r) => sum + Math.max(0, r.stockBefore - r.soldUnits),
    0
  );
  const isProblem = leftover > Math.max(5, summary.unitsSold * 0.25);
  // With more than a quarter's sales unsold, building fewer cars saves the most money
  const plannedUnits = company.factories
    .reduce((sum, f) => sum + getUnitsOfModel(f, summary.modelId), 0);
  if (leftover > Math.max(5, summary.unitsSold) && plannedUnits > summary.unitsSold) {
    return {
      ...base,
      reason: `Sie bauen mehr, als gefragt ist: ${leftover.toLocaleString('de-DE')} Autos stehen unverkauft im Lager. ${demand.reason}`,
      isProblem: true,
      action: { label: 'Weniger bauen', target: { kind: 'production' } },
    };
  }
  return {
    ...base,
    reason: isProblem
      ? `${demand.reason} ${leftover.toLocaleString('de-DE')} Autos stehen unverkauft im Lager.`
      : demand.weight > 0.4
        ? `Fast alle Interessenten haben gekauft. Mehr Interesse fehlt, weil: ${demand.reason}`
        : 'Fast alle Interessenten haben gekauft.',
    isProblem,
    action: { label: demand.label, target: demand.target },
  };
}
