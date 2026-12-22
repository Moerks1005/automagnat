import type {
  EraDefinition,
  StaticGameDataset,
  TechnologyDefinition,
} from '../types/dataSchemas';
import type { GameState, PatentRecord } from '../types/gameState';

/** One-off fee for taking a licence, on top of the royalty per car */
export function computePatentLicenseFeeUsd(tech: TechnologyDefinition | undefined): number {
  return tech ? Math.max(500, Math.round((tech.rdPointsCost * 8) / 100) * 100) : 500;
}

export function getMissingPrerequisites(
  tech: TechnologyDefinition | undefined,
  unlockedTechIds: string[],
  dataset: StaticGameDataset,
): string[] {
  return (tech?.prerequisites ?? [])
    .filter((id) => !unlockedTechIds.includes(id))
    .map((id) => dataset.technologies.find((t) => t.id === id)?.name ?? id);
}

export function grantPatentIfEligible(
  techId: string,
  ownerCompanyId: string,
  state: GameState,
  era: EraDefinition,
  dataset?: StaticGameDataset,
): PatentRecord | null {
  if (dataset) {
    const techDef = dataset.technologies.find((t) => t.id === techId);
    if (techDef && !techDef.patentable) {
      return null;
    }
  }

  const alreadyPatented = state.patents.some((p) => p.techId === techId);
  if (alreadyPatented) {
    return null;
  }

  const allCompanies = [state.playerCompany, ...state.aiCompanies];
  const unlockedByCompetitor = allCompanies.some(
    (c) => c.id !== ownerCompanyId && c.unlockedTechIds.includes(techId),
  );
  if (unlockedByCompetitor) {
    return null;
  }

  let defaultRoyalty = 18;
  if (dataset) {
    const techDef = dataset.technologies.find((t) => t.id === techId);
    if (techDef) {
      defaultRoyalty = Math.max(10, Math.round(Math.abs(techDef.unitCostDeltaUsd) * 0.55));
    }
  }

  const patent: PatentRecord = {
    techId,
    ownerCompanyId,
    grantedQuarter: state.date.totalQuartersElapsed,
    expiresQuarter: state.date.totalQuartersElapsed + era.patentDurationQuarters,
    policy: ownerCompanyId === state.playerCompany.id ? 'exclusive' : 'open_license',
    royaltyPerUnitUsd: defaultRoyalty,
    licenseeCompanyIds: [],
  };

  state.patents.push(patent);
  return patent;
}

export function expirePatents(state: GameState, dataset?: StaticGameDataset): string[] {
  const currentQ = state.date.totalQuartersElapsed;
  const active: PatentRecord[] = [];
  const news: string[] = [];

  for (const patent of state.patents) {
    if (currentQ >= patent.expiresQuarter) {
      const name =
        dataset?.technologies.find((t) => t.id === patent.techId)?.name ?? patent.techId;
      news.push(`Patent abgelaufen: „${name}“ darf jetzt jeder ohne Lizenz nutzen.`);
    } else {
      active.push(patent);
    }
  }

  state.patents = active;
  return news;
}

export function settlePatentRoyalties(
  state: GameState,
  dataset: StaticGameDataset,
  producedByCompanyModel: Record<string, Record<string, number>>,
): { netByCompanyId: Record<string, number>; news: string[] } {
  const allCompanies = [state.playerCompany, ...state.aiCompanies];
  const companyMap = new Map(allCompanies.map((c) => [c.id, c]));
  const techMap = new Map(dataset.technologies.map((t) => [t.id, t]));

  const netByCompanyId: Record<string, number> = {};
  for (const company of allCompanies) {
    netByCompanyId[company.id] = 0;
  }

  const news: string[] = [];

  for (const patent of state.patents) {
    if (patent.policy === 'exclusive' || patent.royaltyPerUnitUsd <= 0) {
      continue;
    }

    const owner = companyMap.get(patent.ownerCompanyId);
    if (!owner) {
      continue;
    }

    const techDef = techMap.get(patent.techId);
    const techTags = new Set(techDef?.complianceTags ?? []);
    let patentRevenueThisQuarter = 0;

    for (const licenseeId of patent.licenseeCompanyIds) {
      if (licenseeId === patent.ownerCompanyId) {
        continue;
      }

      const licensee = companyMap.get(licenseeId);
      if (!licensee) {
        continue;
      }

      const producedModels = producedByCompanyModel[licenseeId] ?? {};
      for (const [modelId, units] of Object.entries(producedModels)) {
        if (units <= 0) {
          continue;
        }

        const model = licensee.models.find((m) => m.id === modelId);
        if (!model) {
          continue;
        }

        let usesTech = model.subsystemTechIds.includes(patent.techId);
        if (!usesTech && patent.techId === 'tech_all_steel_body' && model.bodyMaterial === 'all_steel') {
          usesTech = true;
        }
        if (
          !usesTech &&
          patent.techId === 'tech_cellulose_lacquer' &&
          (model.paintFinish === 'two_tone_lacquer' || model.paintFinish === 'coachbuilt_gloss')
        ) {
          usesTech = true;
        }
        if (
          !usesTech &&
          patent.techId === 'tech_assembly_line_methods' &&
          licensee.unlockedTechIds.includes('tech_assembly_line_methods')
        ) {
          usesTech = true;
        }
        if (
          !usesTech &&
          patent.techId === 'tech_modular_variants' &&
          Boolean(model.parentModelId)
        ) {
          usesTech = true;
        }
        if (!usesTech && techTags.size > 0) {
          const componentIds = [model.engineId, model.transmissionId, model.chassisId];
          usesTech = componentIds.some((compId) => {
            const comp = licensee.components.find((c) => c.id === compId);
            return comp ? comp.complianceTags.some((tag) => techTags.has(tag)) : false;
          });
        }

        if (!usesTech) {
          continue;
        }

        const rpu = patent.royaltyPerUnitUsd;
        const tier1 = Math.min(units, 150) * rpu;
        const tier2 = Math.max(0, Math.min(units - 150, 350)) * rpu * 0.45;
        const tier3 = Math.max(0, units - 500) * rpu * 0.15;
        const fee = Math.min(12000, Math.round(tier1 + tier2 + tier3));
        if (fee > 0) {
          netByCompanyId[licenseeId] = (netByCompanyId[licenseeId] ?? 0) - fee;
          netByCompanyId[patent.ownerCompanyId] = (netByCompanyId[patent.ownerCompanyId] ?? 0) + fee;
          patentRevenueThisQuarter += fee;
        }
      }
    }

    if (patentRevenueThisQuarter > 0) {
      const techLabel = techDef?.name ?? patent.techId;
      const ownerLabel = owner.name ?? owner.id;
      news.push(
        `Lizenzgebühren „${techLabel}“: ${ownerLabel} erhält $${patentRevenueThisQuarter.toLocaleString('de-DE')}.`,
      );
    }
  }

  return { netByCompanyId, news };
}
