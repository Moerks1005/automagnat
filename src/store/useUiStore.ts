import { create } from 'zustand';

export type MainTab = 'hq' | 'rd' | 'production' | 'markets' | 'corp';
export type RdSubTab = 'models' | 'components' | 'suppliers' | 'patents';
export type CorpSubTab = 'finance' | 'loans' | 'managers' | 'settings';
export type MarketsSubTab = 'regions' | 'models';

export interface UiStoreState {
  activeTab: MainTab;
  rdSubTab: RdSubTab;
  corpSubTab: CorpSubTab;
  marketsSubTab: MarketsSubTab;
  selectedRegionId: string | null;
  showQuarterReportSheet: boolean;
  showAnnualTop10Modal: boolean;
  annualTop10Year: number | null;
  setActiveTab: (tab: MainTab) => void;
  setRdSubTab: (subTab: RdSubTab) => void;
  setCorpSubTab: (subTab: CorpSubTab) => void;
  setMarketsSubTab: (subTab: MarketsSubTab) => void;
  setSelectedRegionId: (regionId: string | null) => void;
  setShowQuarterReportSheet: (open: boolean) => void;
  setShowAnnualTop10Modal: (open: boolean, year?: number | null) => void;
}

export const useUiStore = create<UiStoreState>((set) => ({
  activeTab: 'hq',
  rdSubTab: 'models',
  corpSubTab: 'finance',
  marketsSubTab: 'regions',
  selectedRegionId: null,
  showQuarterReportSheet: false,
  showAnnualTop10Modal: false,
  annualTop10Year: null,

  setActiveTab: (activeTab) => set({ activeTab }),
  setRdSubTab: (rdSubTab) => set({ rdSubTab }),
  setCorpSubTab: (corpSubTab) => set({ corpSubTab }),
  setMarketsSubTab: (marketsSubTab) => set({ marketsSubTab }),
  setSelectedRegionId: (selectedRegionId) => set({ selectedRegionId }),
  setShowQuarterReportSheet: (showQuarterReportSheet) => set({ showQuarterReportSheet }),
  setShowAnnualTop10Modal: (showAnnualTop10Modal, year) =>
    set((prev) => ({
      showAnnualTop10Modal,
      annualTop10Year: year !== undefined ? year : showAnnualTop10Modal ? prev.annualTop10Year : null,
    })),
}));
