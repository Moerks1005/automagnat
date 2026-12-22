import { useCallback } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { useUiStore } from '../../store/useUiStore';

/** Ends the quarter and opens the one report that carries everything the player should see */
export function useAdvanceQuarter(): () => Promise<void> {
  const advanceQuarter = useGameStore((s) => s.advanceQuarter);
  const setShowQuarterReportSheet = useUiStore((s) => s.setShowQuarterReportSheet);

  return useCallback(async () => {
    const report = await advanceQuarter();
    if (report && useUiStore.getState().autoOpenReport) {
      setShowQuarterReportSheet(true);
    }
  }, [advanceQuarter, setShowQuarterReportSheet]);
}
