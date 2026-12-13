import { create } from 'zustand';

export type MainTab = 'hq' | 'rd' | 'production' | 'markets' | 'corp';
export type RdSubTab = 'models' | 'components' | 'suppliers' | 'patents';
export type CorpSubTab = 'finance' | 'loans' | 'managers' | 'settings';

export interface UiStoreState {
  activeTab: MainTab;
  rdSubTab: RdSubTab;
  corpSubTab: CorpSubTab;
  selectedRegionId: string | null;
  showQuarterReportSheet: boolean;
  setActiveTab: (tab: MainTab) => void;
  setRdSubTab: (subTab: RdSubTab) => void;
  setCorpSubTab: (subTab: CorpSubTab) => void;
  setSelectedRegionId: (regionId: string | null) => void;
  setShowQuarterReportSheet: (open: boolean) => void;
}

export const useUiStore = create<UiStoreState>((set) => ({
  activeTab: 'hq',
  rdSubTab: 'models',
  corpSubTab: 'finance',
  selectedRegionId: null,
  showQuarterReportSheet: false,

  setActiveTab: (activeTab) => set({ activeTab }),
  setRdSubTab: (rdSubTab) => set({ rdSubTab }),
  setCorpSubTab: (corpSubTab) => set({ corpSubTab }),
  setSelectedRegionId: (selectedRegionId) => set({ selectedRegionId }),
  setShowQuarterReportSheet: (showQuarterReportSheet) => set({ showQuarterReportSheet }),
}));
