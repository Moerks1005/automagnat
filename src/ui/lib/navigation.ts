import { useUiStore, type ModelSalesSection } from '../../store/useUiStore';

/** A place in the game a hint can lead to */
export type GameTarget =
  | { kind: 'sales'; modelId: string; section: ModelSalesSection }
  | { kind: 'dealers'; regionId: string }
  | { kind: 'credit' }
  | { kind: 'markets' }
  | { kind: 'production' }
  | { kind: 'models' }
  | { kind: 'components' }
  | { kind: 'suppliers' }
  | { kind: 'research' }
  | { kind: 'skills' }
  | { kind: 'loans' }
  | { kind: 'finance' };

export function goToTarget(target: GameTarget): void {
  const ui = useUiStore.getState();
  ui.setShowQuarterReportSheet(false);
  switch (target.kind) {
    case 'sales':
      ui.openSalesSheet(target.modelId, target.section);
      return;
    case 'dealers':
      ui.setSelectedRegionId(target.regionId);
      ui.setDealerSection('network');
      ui.setMarketsSubTab('dealerships');
      ui.setActiveTab('markets');
      break;
    case 'credit':
      ui.setDealerSection('credit');
      ui.setMarketsSubTab('dealerships');
      ui.setActiveTab('markets');
      break;
    case 'markets':
      ui.setMarketsSubTab('regions');
      ui.setActiveTab('markets');
      break;
    case 'production':
      ui.setActiveTab('production');
      break;
    case 'models':
    case 'components':
    case 'suppliers':
    case 'skills':
      ui.setRdSubTab(target.kind);
      ui.setActiveTab('rd');
      break;
    case 'research':
      ui.setRdSubTab('patents');
      ui.setActiveTab('rd');
      break;
    case 'loans':
    case 'finance':
      ui.setCorpSubTab(target.kind);
      ui.setActiveTab('corp');
      break;
  }
  window.scrollTo({ top: 0 });
}
