import { create } from 'zustand';

export type MainTab = 'hq' | 'rd' | 'production' | 'markets' | 'corp';
export type RdSubTab = 'models' | 'components' | 'skills' | 'suppliers' | 'patents';
export type CorpSubTab = 'finance' | 'loans' | 'managers' | 'settings';
export type MarketsSubTab = 'regions' | 'dealerships' | 'models';
export type AutoFotoSection = 'tests' | 'comparisons' | 'awards' | 'rankings' | 'races';
export type DealerSection = 'network' | 'models' | 'promotion' | 'warranty' | 'credit';

const AUTO_OPEN_REPORT_KEY = 'automagnat.autoOpenReport';

function readAutoOpenReport(): boolean {
  try {
    return localStorage.getItem(AUTO_OPEN_REPORT_KEY) !== 'false';
  } catch {
    return true;
  }
}

export type ModelSalesSection = 'pricing' | 'campaigns' | 'press';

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
  autoOpenReport: boolean;
  /** Model whose price and marketing sheet is open, reachable from every tab */
  salesSheetModelId: string | null;
  salesSheetSection: ModelSalesSection;
  dealerSection: DealerSection;
  showRaceSheet: boolean;
  setActiveTab: (tab: MainTab) => void;
  setRdSubTab: (subTab: RdSubTab) => void;
  setCorpSubTab: (subTab: CorpSubTab) => void;
  setMarketsSubTab: (marketsSubTab: MarketsSubTab) => void;
  setSelectedRegionId: (regionId: string | null) => void;
  setShowQuarterReportSheet: (open: boolean) => void;
  setShowAnnualTop10Modal: (open: boolean, year?: number | null) => void;
  setShowAutoFotoModal: (open: boolean, section?: AutoFotoSection) => void;
  markMagazineRead: (quarterIndex: number) => void;
  setAutoOpenReport: (enabled: boolean) => void;
  openSalesSheet: (modelId: string, section?: ModelSalesSection) => void;
  closeSalesSheet: () => void;
  setDealerSection: (section: DealerSection) => void;
  setShowRaceSheet: (open: boolean) => void;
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
  autoOpenReport: readAutoOpenReport(),
  salesSheetModelId: null,
  salesSheetSection: 'pricing',
  dealerSection: 'network',
  showRaceSheet: false,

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
  setAutoOpenReport: (autoOpenReport) => {
    try {
      localStorage.setItem(AUTO_OPEN_REPORT_KEY, String(autoOpenReport));
    } catch {
      // Private mode without storage: the setting then lasts until reload
    }
    set({ autoOpenReport });
  },
  openSalesSheet: (salesSheetModelId, salesSheetSection = 'pricing') =>
    set({ salesSheetModelId, salesSheetSection }),
  closeSalesSheet: () => set({ salesSheetModelId: null }),
  setDealerSection: (dealerSection) => set({ dealerSection }),
  setShowRaceSheet: (showRaceSheet) => set({ showRaceSheet }),
  markMagazineRead: (quarterIndex) =>
    set((prev) => ({
      lastReadMagazineQuarter: Math.max(prev.lastReadMagazineQuarter, quarterIndex),
    })),
}));
