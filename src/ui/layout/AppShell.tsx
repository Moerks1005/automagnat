import React, { useEffect } from 'react';
import {
  AlertTriangle,
  Ban,
  FolderOpen,
  ListChecks,
  Newspaper,
  Trophy,
} from 'lucide-react';
import { getEraForYear } from '../../data/index';
import { useGameStore } from '../../store/useGameStore';
import { useUiStore } from '../../store/useUiStore';
import { formatCurrency } from '../components/UiPrimitives';
import { CorpTab } from '../tabs/CorpTab';
import { HqTab } from '../tabs/HqTab';
import { MarketsTab } from '../tabs/MarketsTab';
import { ProductionTab } from '../tabs/ProductionTab';
import { RdTab } from '../tabs/RdTab';
import { BottomNav } from './BottomNav';

export interface AppShellProps {
  onOpenNewGame: () => void;
  onOpenGameOver?: () => void;
}

export const AppShell: React.FC<AppShellProps> = ({
  onOpenNewGame,
  onOpenGameOver,
}) => {
  const gameState = useGameStore((s) => s.gameState);
  const pendingCommands = useGameStore((s) => s.pendingCommands);
  const activeTab = useUiStore((s) => s.activeTab);
  const setShowAutoFotoModal = useUiStore((s) => s.setShowAutoFotoModal);
  const lastReadMagazineQuarter = useUiStore((s) => s.lastReadMagazineQuarter);

  // Every page starts at the top, also right after founding a company
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [activeTab]);

  if (!gameState) {
    return null;
  }

  const { playerCompany, date } = gameState;
  const era = getEraForYear(date.year);
  const hasUnreadMagazine =
    Boolean(gameState.magazine) &&
    date.totalQuartersElapsed > lastReadMagazineQuarter;

  let bannedCount = 0;
  let penalizedCount = 0;
  for (const model of playerCompany.models) {
    if (model.status === 'discontinued') continue;
    for (const [regionId, comp] of Object.entries(model.complianceByRegion)) {
      const relevant =
        Boolean(model.regionalSalesEnabled[regionId]) ||
        regionId === playerCompany.homeRegionId;
      if (!relevant) continue;
      if (comp.status === 'banned') bannedCount += 1;
      else if (comp.status === 'penalized') penalizedCount += 1;
    }
  }

  const hasOverdraft = playerCompany.loans.some(
    (l) => l.type === 'emergency_overdraft' && l.remainingUsd > 0
  );
  const showLastProfit = date.totalQuartersElapsed > 0;
  const lastProfitPositive = playerCompany.lastQuarterProfitUsd >= 0;

  return (
    <div className="flex min-h-dvh w-full max-w-full flex-col overflow-x-hidden">
      {/* Kompakter 2-zeiliger Mobile-First Top-Header */}
      <header
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border-primary)',
          boxShadow: 'var(--shadow-card)',
        }}
        className="sticky top-0 z-30 w-full border-b px-3 py-1.5"
      >
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-0.5 overflow-hidden">
          {/* Zeile 1: Firmenname + Cash + Saldo + Auto Foto + Spielstände-Button */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <h1 className="font-display min-w-0 flex-1 truncate text-sm font-bold leading-tight text-[var(--text-primary)] sm:text-base">
              {gameState.companyName}
            </h1>

            <div className="flex shrink-0 items-center gap-1.5">
              <div className="flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1">
                <span className="font-mono-num text-xs font-bold text-[var(--text-primary)] sm:text-sm">
                  {formatCurrency(playerCompany.cashUsd, { compact: true })}
                </span>
                {showLastProfit && (
                  <span
                    style={{
                      backgroundColor: lastProfitPositive
                        ? 'var(--status-green-bg)'
                        : 'var(--status-red-bg)',
                      color: lastProfitPositive
                        ? 'var(--status-green-text)'
                        : 'var(--status-red-text)',
                      borderColor: lastProfitPositive
                        ? 'var(--status-green-border)'
                        : 'var(--status-red-border)',
                    }}
                    className="font-mono-num rounded border px-1 py-0.5 text-[10px] font-bold leading-none"
                    title="Ergebnis des letzten Quartals"
                  >
                    {formatCurrency(playerCompany.lastQuarterProfitUsd, {
                      compact: true,
                      signed: true,
                    })}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowAutoFotoModal(true, 'tests')}
                aria-label="Magazin Auto Foto öffnen"
                title="Magazin Auto Foto"
                className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--accent-text)] active:scale-95 cursor-pointer"
              >
                <Newspaper className="h-4 w-4" />
                {hasUnreadMagazine && (
                  <span
                    aria-hidden="true"
                    className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[var(--status-red-border)]"
                  />
                )}
              </button>

              <button
                type="button"
                onClick={onOpenNewGame}
                aria-label="Spielstände und Neues Spiel"
                title="Spielstände & Neues Spiel"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] active:scale-95 cursor-pointer"
              >
                <FolderOpen className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Zeile 2: Datum + Epoche + kompakte Warn-/Status-Badges */}
          <div className="flex items-center justify-between gap-2 min-w-0 text-[11px] leading-tight">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 truncate">
              <span className="font-mono-num shrink-0 font-bold text-[var(--accent-text)]">
                {date.quarter}. Quartal {date.year}
              </span>
              <span className="text-[var(--text-muted)]" aria-hidden="true">
                ·
              </span>
              <span className="font-ui truncate text-[var(--text-secondary)]">
                {era.name}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {gameState.gameOver && (
                <span
                  style={{
                    backgroundColor:
                      gameState.gameOver.status === 'victory_1935'
                        ? 'var(--status-green-bg)'
                        : 'var(--status-red-bg)',
                    borderColor:
                      gameState.gameOver.status === 'victory_1935'
                        ? 'var(--status-green-border)'
                        : 'var(--status-red-border)',
                    color:
                      gameState.gameOver.status === 'victory_1935'
                        ? 'var(--status-green-text)'
                        : 'var(--status-red-text)',
                  }}
                  className="font-ui inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold"
                >
                  <Trophy className="h-3 w-3 shrink-0" />
                  <span>
                    {gameState.gameOver.status === 'victory_1935'
                      ? 'Abschluss'
                      : 'Konkurs'}
                  </span>
                </span>
              )}

              {(playerCompany.insolvencyQuarters > 0 || hasOverdraft) && (
                <span
                  style={{
                    backgroundColor: 'var(--status-red-bg)',
                    borderColor: 'var(--status-red-border)',
                    color: 'var(--status-red-text)',
                  }}
                  className="font-mono-num inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold"
                  title="Insolvenz-Countdown / Notkredit"
                >
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  <span>
                    {playerCompany.insolvencyQuarters > 0
                      ? `Insolv. ${playerCompany.insolvencyQuarters}/3`
                      : 'Notkredit'}
                  </span>
                </span>
              )}

              {bannedCount > 0 ? (
                <span
                  style={{
                    backgroundColor: 'var(--status-red-bg)',
                    borderColor: 'var(--status-red-border)',
                    color: 'var(--status-red-text)',
                  }}
                  className="font-ui inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold"
                >
                  <Ban className="h-3 w-3 shrink-0" />
                  <span>{bannedCount} Verbot</span>
                </span>
              ) : penalizedCount > 0 ? (
                <span
                  style={{
                    backgroundColor: 'var(--status-yellow-bg)',
                    borderColor: 'var(--status-yellow-border)',
                    color: 'var(--status-yellow-text)',
                  }}
                  className="font-ui inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold"
                >
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  <span>{penalizedCount} Steuer</span>
                </span>
              ) : null}

              {pendingCommands.length > 0 && (
                <span
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--border-primary)',
                    color: 'var(--text-primary)',
                  }}
                  className="font-mono-num inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold"
                  title="Vorgemerkte Befehle in der Zentrale"
                >
                  <ListChecks className="h-3 w-3 shrink-0" />
                  <span>{pendingCommands.length}</span>
                </span>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Aktiver Tab-Inhalt */}
      <main className="mx-auto w-full max-w-3xl flex-1 px-3 pt-3 pb-[calc(9rem+env(safe-area-inset-bottom))] overflow-x-hidden">
        {activeTab === 'hq' && <HqTab onOpenGameOver={onOpenGameOver} />}
        {activeTab === 'rd' && <RdTab />}
        {activeTab === 'production' && <ProductionTab />}
        {activeTab === 'markets' && <MarketsTab />}
        {activeTab === 'corp' && <CorpTab onStartNewGame={onOpenNewGame} />}
      </main>

      <BottomNav />
    </div>
  );
};
