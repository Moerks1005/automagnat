import React, { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useGameStore } from './store/useGameStore';
import { useUiStore } from './store/useUiStore';
import { ModelSalesMarketingSheet } from './ui/components/ModelSalesMarketingSheet';
import { AppShell } from './ui/layout/AppShell';
import { AnnualTop10Modal } from './ui/modals/AnnualTop10Modal';
import { AutoFotoMagazineModal } from './ui/modals/AutoFotoMagazineModal';
import { BoardEventModal } from './ui/modals/BoardEventModal';
import { GameOverModal } from './ui/modals/GameOverModal';
import { NewGameWizard } from './ui/modals/NewGameWizard';
import { QuarterReportSheet } from './ui/modals/QuarterReportSheet';
import { RaceEntrySheet } from './ui/modals/RaceEntrySheet';

export const App: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const error = useGameStore((s) => s.error);
  const resetError = useGameStore((s) => s.resetError);
  const initStorageAndLoadLatest = useGameStore((s) => s.initStorageAndLoadLatest);

  const salesSheetModelId = useUiStore((s) => s.salesSheetModelId);
  const salesSheetSection = useUiStore((s) => s.salesSheetSection);
  const closeSalesSheet = useUiStore((s) => s.closeSalesSheet);

  const [hasInitialized, setHasInitialized] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [gameOverOpen, setGameOverOpen] = useState(false);

  useEffect(() => {
    let active = true;
    initStorageAndLoadLatest().finally(() => {
      if (active) {
        setHasInitialized(true);
      }
    });
    return () => {
      active = false;
    };
  }, [initStorageAndLoadLatest]);

  useEffect(() => {
    const handleOpenNewGame = () => setWizardOpen(true);
    window.addEventListener('automagnat:open-new-game', handleOpenNewGame);
    return () => {
      window.removeEventListener('automagnat:open-new-game', handleOpenNewGame);
    };
  }, []);

  const gameOverKey = gameState?.gameOver
    ? `${gameState.gameOver.status}_${gameState.gameOver.quarterIndex}`
    : null;

  useEffect(() => {
    if (gameOverKey) {
      setGameOverOpen(true);
    } else {
      setGameOverOpen(false);
    }
  }, [gameOverKey]);

  if (!hasInitialized) {
    return (
      <div className="flex min-h-dvh w-full flex-col items-center justify-center gap-3 px-4 text-center">
        <div
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-primary)',
            boxShadow: 'var(--shadow-card)',
          }}
          className="rounded-[var(--radius-card)] border px-6 py-5"
        >
          <div className="font-mono-num text-[11px] font-bold uppercase tracking-widest text-[var(--accent-text)]">
            Automagnat · 1900–1935
          </div>
          <h1 className="font-display mt-1 text-xl font-bold text-[var(--text-primary)]">
            Werksarchiv wird geladen…
          </h1>
        </div>
      </div>
    );
  }

  if (gameState === null || wizardOpen) {
    return (
      <NewGameWizard
        canCancel={gameState !== null}
        onCancel={() => setWizardOpen(false)}
        onComplete={() => setWizardOpen(false)}
      />
    );
  }

  return (
    <>
      {error && (
        <div
          role="alert"
          style={{
            backgroundColor: 'var(--status-red-bg)',
            borderColor: 'var(--status-red-border)',
            color: 'var(--status-red-text)',
          }}
          className="sticky top-0 z-50 flex items-center justify-between gap-2 border-b px-3 py-2 text-xs font-ui"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span className="break-words">{error}</span>
          </div>
          <button
            type="button"
            onClick={resetError}
            className="min-h-[44px] min-w-[44px] shrink-0 px-2 font-bold underline cursor-pointer"
          >
            Schließen
          </button>
        </div>
      )}

      <AppShell
        onOpenNewGame={() => setWizardOpen(true)}
        onOpenGameOver={() => setGameOverOpen(true)}
      />

      <BoardEventModal />
      <AnnualTop10Modal />
      <AutoFotoMagazineModal />
      <QuarterReportSheet />
      <RaceEntrySheet />
      <ModelSalesMarketingSheet
        model={gameState.playerCompany.models.find((m) => m.id === salesSheetModelId) ?? null}
        initialTab={salesSheetSection}
        onClose={closeSalesSheet}
      />
      <GameOverModal
        open={Boolean(gameState.gameOver) && gameOverOpen}
        onOpenChange={setGameOverOpen}
        onStartNewGame={() => {
          setGameOverOpen(false);
          setWizardOpen(true);
        }}
      />
    </>
  );
};

export default App;
