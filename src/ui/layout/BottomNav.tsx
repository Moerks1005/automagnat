import React from 'react';
import {
  Briefcase,
  Building2,
  Factory,
  FastForward,
  Globe2,
  Wrench,
} from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { useUiStore, type MainTab } from '../../store/useUiStore';
import { useAdvanceQuarter } from '../hooks/useAdvanceQuarter';

interface NavTabConfig {
  id: MainTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_TABS: NavTabConfig[] = [
  { id: 'hq', label: 'Zentrale', icon: Building2 },
  { id: 'rd', label: 'Konstruktion', icon: Wrench },
  { id: 'production', label: 'Produktion', icon: Factory },
  { id: 'markets', label: 'Märkte', icon: Globe2 },
  { id: 'corp', label: 'Konzern', icon: Briefcase },
];

export const BottomNav: React.FC = () => {
  const activeTab = useUiStore((s) => s.activeTab);
  const setActiveTab = useUiStore((s) => s.setActiveTab);
  const gameState = useGameStore((s) => s.gameState);
  const pendingCommands = useGameStore((s) => s.pendingCommands);
  const isProcessing = useGameStore((s) => s.isProcessing);
  const handleAdvanceQuarter = useAdvanceQuarter();

  const inRdCount = gameState
    ? gameState.playerCompany.components.filter((c) => c.status === 'in_rd').length +
      gameState.playerCompany.models.filter(
        (m) => m.status === 'in_rd' || m.status === 'facelift'
      ).length +
      (gameState.playerCompany.activeTechProject ? 1 : 0)
    : 0;

  const hasBannedMarket = gameState
    ? gameState.playerCompany.models.some(
        (m) =>
          m.status !== 'discontinued' &&
          Object.entries(m.complianceByRegion).some(
            ([rId, res]) => m.regionalSalesEnabled[rId] && res.status === 'banned'
          )
      )
    : false;

  const hasFinanceDanger = gameState
    ? gameState.playerCompany.insolvencyQuarters > 0 ||
      gameState.playerCompany.loans.some(
        (l) => l.type === 'emergency_overdraft' && l.remainingUsd > 0
      )
    : false;

  const hasOpenWageDemand =
    Boolean(gameState?.playerCompany.wageDemand) &&
    !pendingCommands.some((c) => c.type === 'answerWageDemand');

  return (
    <nav
      aria-label="Hauptnavigation"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        borderColor: 'var(--border-primary)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
      className="fixed inset-x-0 bottom-0 z-30 border-t shadow-[0_-4px_14px_rgba(0,0,0,0.12)]"
    >
      {gameState && !gameState.gameOver && (
        <div className="mx-auto flex w-full max-w-3xl items-center gap-2 px-3 pt-2 pb-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('hq')}
            className="font-ui min-w-0 flex-1 cursor-pointer text-left text-xs leading-tight text-[var(--text-secondary)]"
          >
            <span className="font-mono-num block font-bold text-[var(--text-primary)]">
              {gameState.date.quarter}. Quartal {gameState.date.year}
            </span>
            {pendingCommands.length === 0
              ? 'Noch nichts geplant'
              : `${pendingCommands.length} ${pendingCommands.length === 1 ? 'Entscheidung' : 'Entscheidungen'} geplant`}
          </button>
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => void handleAdvanceQuarter()}
            className="era-btn era-btn-primary min-h-[44px] shrink-0 px-4 text-sm"
          >
            <FastForward className="h-4 w-4 shrink-0" />
            <span>{isProcessing ? 'Wird berechnet …' : 'Quartal beenden'}</span>
          </button>
        </div>
      )}
      <div className="mx-auto grid w-full max-w-3xl grid-cols-5 overflow-hidden">
        {NAV_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;

          let badgeText: string | null = null;
          let badgeTone: 'accent' | 'warn' | 'bad' = 'accent';

          if (tab.id === 'hq' && pendingCommands.length > 0) {
            badgeText = String(pendingCommands.length);
            badgeTone = 'accent';
          } else if (tab.id === 'rd' && inRdCount > 0) {
            badgeText = String(inRdCount);
            badgeTone = 'accent';
          } else if (tab.id === 'production' && hasOpenWageDemand) {
            badgeText = '!';
            badgeTone = 'bad';
          } else if (tab.id === 'markets' && hasBannedMarket) {
            badgeText = '!';
            badgeTone = 'bad';
          } else if (tab.id === 'corp' && hasFinanceDanger) {
            badgeText = '!';
            badgeTone = 'bad';
          }

          const badgeStyle: React.CSSProperties =
            badgeTone === 'bad'
              ? {
                  backgroundColor: 'var(--status-red-border)',
                  color: '#FFFFFF',
                }
              : {
                  backgroundColor: 'var(--accent-secondary)',
                  color: 'var(--text-on-accent)',
                };

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex min-h-[52px] min-w-[44px] flex-col items-center justify-center gap-1 px-0.5 py-1.5 transition-colors cursor-pointer select-none ${
                isActive
                  ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                  className="absolute inset-x-2 top-0 h-[3px] rounded-b-full"
                />
              )}

              <div className="relative flex items-center justify-center">
                <Icon className="h-5 w-5 shrink-0" />
                {badgeText && (
                  <span
                    style={badgeStyle}
                    className="font-mono-num absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none shadow-xs"
                  >
                    {badgeText}
                  </span>
                )}
              </div>

              <span
                className={`font-ui max-w-full truncate text-[10px] sm:text-[11px] leading-none ${
                  isActive ? 'font-bold text-[var(--text-primary)]' : 'font-medium'
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
