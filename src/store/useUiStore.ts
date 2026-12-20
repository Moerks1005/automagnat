import { create } from 'zustand';

export type MainTab = 'hq' | 'rd' | 'production' | 'markets' | 'corp';
export type RdSubTab = 'models' | 'components' | 'skills' | 'suppliers' | 'patents';
export type CorpSubTab = 'finance' | 'loans' | 'managers' | 'settings';
export type MarketsSubTab = 'regions' | 'dealerships' | 'models';
export type AutoFotoSection = 'tests' | 'comparisons' | 'awards' | 'rankings';

export interface UiStoreState {
  activeTab: MainTab;
  rdSubTab: RdSubTab;
  corpSubTab: CorpSubTab;
  marketsSubTab: MarketsSubTab;
  selectedRegionId: string | null;
  showQuarterReportSheet: boolean;
  showAnnualTop10Modal: boolean;
  annualTop10Year: number | null;
  showAutoFotoModal: boolean;
  autoFotoInitialSection: AutoFotoSection;
  lastReadMagazineQuarter: number;
  setActiveTab: (tab: MainTab) => void;
  setRdSubTab: (subTab: RdSubTab) => void;
  setCorpSubTab: (subTab: CorpSubTab) => void;
  setMarketsSubTab: (marketsSubTab: MarketsSubTab) => void;
  setSelectedRegionId: (regionId: string | null) => void;
  setShowQuarterReportSheet: (open: boolean) => void;
  setShowAnnualTop10Modal: (open: boolean, year?: number | null) => void;
  setShowAutoFotoModal: (open: boolean, section?: AutoFotoSection) => void;
  markMagazineRead: (quarterIndex: number) => void;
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
  showAutoFotoModal: false,
  autoFotoInitialSection: 'tests',
  lastReadMagazineQuarter: -1,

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
  setShowAutoFotoModal: (showAutoFotoModal, section) =>
    set((prev) => ({
      showAutoFotoModal,
      autoFotoInitialSection: section ?? prev.autoFotoInitialSection,
    })),
  markMagazineRead: (quarterIndex) =>
    set((prev) => ({
      lastReadMagazineQuarter: Math.max(prev.lastReadMagazineQuarter, quarterIndex),
    })),
}));
