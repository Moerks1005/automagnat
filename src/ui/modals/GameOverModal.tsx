import React from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  RotateCcw,
  Skull,
  Trophy,
} from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { BottomSheet } from '../components/BottomSheet';
import { TimeSeriesChart } from '../components/TimeSeriesChart';
import { StatPill, formatCurrency, formatNumber } from '../components/UiPrimitives';

export interface GameOverModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onStartNewGame: () => void;
}

function computeVictoryGrade(metrics: Record<string, number>): {
  grade: string;
  title: string;
  summary: string;
} {
  const netWorth = (metrics.cashUsd ?? 0) - (metrics.debtUsd ?? 0);
  const share = metrics.globalMarketSharePct ?? 0;
  const units = metrics.totalUnitsSold ?? 0;
  const image = metrics.avgBrandImage ?? 40;

  const score =
    (netWorth >= 500000 ? 35 : netWorth >= 200000 ? 25 : netWorth >= 50000 ? 15 : 5) +
    (share >= 15 ? 30 : share >= 8 ? 22 : share >= 3 ? 14 : 6) +
    (units >= 15000 ? 20 : units >= 5000 ? 14 : units >= 1500 ? 8 : 3) +
    (image >= 75 ? 15 : image >= 60 ? 10 : 5);

  if (score >= 82) {
    return {
      grade: 'S',
      title: 'Legendärer Automobil-Magnat',
      summary: 'Ihr Konzern prägt die globale Automobilgeschichte von 1900 bis 1935 an der Weltspitze.',
    };
  }
  if (score >= 62) {
    return {
      grade: 'A',
      title: 'Führender Industriekonzern',
      summary: 'Mit starker Marke und solider Bilanz haben Sie Weltkriege und Depression glänzend gemeistert.',
    };
  }
  if (score >= 42) {
    return {
      grade: 'B',
      title: 'Etablierter Markenhersteller',
      summary: 'Ihr Unternehmen hat sich dauerhaft auf den internationalen Märkten behauptet.',
    };
  }
  return {
    grade: 'C',
    title: 'Solider Traditionsbetrieb',
    summary: 'Sie haben die stürmischen Gründerjahre bis 1935 erfolgreich überstanden.',
  };
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  open,
  onOpenChange,
  onStartNewGame,
}) => {
  const gameState = useGameStore((s) => s.gameState);
  const historySnapshots = useGameStore((s) => s.historySnapshots);
  const lastReport = useGameStore((s) => s.lastReport);

  if (!gameState || !gameState.gameOver) {
    return null;
  }

  const { gameOver, playerCompany } = gameState;
  const isVictory = gameOver.status === 'victory_1935';
  const metrics = gameOver.summaryMetrics;
  const netWorthUsd = (metrics.cashUsd ?? playerCompany.cashUsd) - (metrics.debtUsd ?? 0);

  // Verlustursachen bei Konkurs ermitteln
  const bankruptcyCauses: string[] = [];
  if (!isVictory) {
    if (playerCompany.insolvencyQuarters >= 3) {
      bankruptcyCauses.push(
        'Drei Quartale in Folge ohne positive Liquiditätsdeckung (Insolvenz-Countdown abgelaufen).'
      );
    }
    const overdraftDebt = playerCompany.loans
      .filter((l) => l.type === 'emergency_overdraft')
      .reduce((s, l) => s + l.remainingUsd, 0);
    if (overdraftDebt > 0) {
      bankruptcyCauses.push(
        `Hohe Notkredit-Last (${formatCurrency(overdraftDebt)}) mit Strafzinsen von über 20 % p.a.`
      );
    }
    const activeModels = playerCompany.models.filter((m) => m.status === 'active');
    if (activeModels.length === 0) {
      bankruptcyCauses.push(
        'Kein serienreifes Fahrzeugmodell im Verkauf — laufende Fixkosten ohne Umsatzeinnahmen.'
      );
    }
    if (playerCompany.factories.some((f) => f.status === 'active' && !f.assignedModelId)) {
      bankruptcyCauses.push(
        'Mindestens ein Werk lief ohne Modellzuweisung im kostspieligen Leerlauf.'
      );
    }
    if ((lastReport?.financialSummary.penaltiesAndRecallsUsd ?? 0) > 0) {
      bankruptcyCauses.push(
        `Empfindliche Straf- und Rückrufkosten im Schlussquartal (${formatCurrency(lastReport?.financialSummary.penaltiesAndRecallsUsd ?? 0)}).`
      );
    }
    if (bankruptcyCauses.length === 0) {
      bankruptcyCauses.push(
        'Laufende Fix-, Zins- und Entwicklungskosten überstiegen die erzielten Fahrzeugmargen.'
      );
    }
  }

  const victoryRating = isVictory ? computeVictoryGrade(metrics) : null;

  const chartDates = historySnapshots.map((h) => `${h.year} Q${h.quarter}`);
  const cashSeries = historySnapshots.map((h) => h.cashUsd);
  const profitSeries = historySnapshots.map((h) => h.netProfitUsd);

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={
        isVictory
          ? 'Historisches Ziel erreicht (1935 Q4)'
          : 'Insolvenzverfahren eröffnet'
      }
      subtitle={`${gameState.companyName} · Nach ${gameOver.quarterIndex} Quartalen`}
      footer={
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="era-btn era-btn-secondary flex-1 min-h-[44px]"
          >
            <BarChart3 className="h-4 w-4" />
            <span>Bilanzen einsehen</span>
          </button>
          <button
            type="button"
            onClick={onStartNewGame}
            className="era-btn era-btn-primary flex-1 min-h-[48px]"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Neues Werk gründen</span>
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-primary)] bg-[#F5EFE4]">
          <img
            src={`${import.meta.env.BASE_URL}endings/${
              isVictory ? 'victory_1935.webp' : 'bankruptcy.webp'
            }`}
            alt={
              isVictory
                ? 'Historische Automobil-Ausstellung 1935'
                : 'Geschlossener Automobil-Showroom'
            }
            loading="lazy"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="mx-auto block h-auto max-h-56 w-full object-contain sm:max-h-64"
          />
        </div>

        {/* Status-Banner */}
        <div
          style={{
            backgroundColor: isVictory
              ? 'var(--status-green-bg)'
              : 'var(--status-red-bg)',
            borderColor: isVictory
              ? 'var(--status-green-border)'
              : 'var(--status-red-border)',
            color: isVictory
              ? 'var(--status-green-text)'
              : 'var(--status-red-text)',
          }}
          className="flex items-start gap-3 rounded-[var(--radius-card)] border p-3.5"
        >
          {isVictory ? (
            <Trophy className="mt-0.5 h-7 w-7 shrink-0" />
          ) : (
            <Skull className="mt-0.5 h-7 w-7 shrink-0" />
          )}
          <div className="min-w-0 flex-1">
            {victoryRating && (
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <span
                  style={{
                    backgroundColor: 'var(--status-green-border)',
                    color: '#FFFFFF',
                  }}
                  className="font-mono-num rounded px-2 py-0.5 text-xs font-bold"
                >
                  Wertung: {victoryRating.grade}
                </span>
                <span className="font-display text-base font-bold">
                  {victoryRating.title}
                </span>
              </div>
            )}
            <p className="font-ui text-xs leading-relaxed">
              {victoryRating ? victoryRating.summary : gameOver.reason}
            </p>
          </div>
        </div>

        {/* Verlustursachen bei Bankrott */}
        {!isVictory && (
          <section className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
            <h4 className="font-display mb-2 flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
              <AlertTriangle className="h-4 w-4 text-[var(--status-red-text)]" />
              <span>Festgestellte Verlust- & Konkursursachen</span>
            </h4>
            <ul className="font-ui flex flex-col gap-1.5 text-xs text-[var(--text-secondary)]">
              {bankruptcyCauses.map((cause, idx) => (
                <li key={idx} className="leading-snug">
                  • {cause}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Historische Konzern-Bilanz (1900–1935) */}
        <section className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
          <h4 className="font-display mb-2.5 flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
            <Award className="h-4 w-4 text-[var(--accent-text)]" />
            <span>
              {isVictory
                ? 'Historische Konzern-Bilanz (1900–1935)'
                : 'Abschlussbilanz bei Konkurs'}
            </span>
          </h4>
          <div className="grid grid-cols-2 gap-2">
            <StatPill
              label="Nettovermögen"
              value={formatCurrency(netWorthUsd, { compact: true, signed: true })}
              tone={netWorthUsd >= 0 ? 'good' : 'bad'}
            />
            <StatPill
              label="Endkapital (Cash)"
              value={formatCurrency(metrics.cashUsd ?? 0, { compact: true })}
            />
            <StatPill
              label="Offene Schulden"
              value={formatCurrency(metrics.debtUsd ?? 0, { compact: true })}
              tone={(metrics.debtUsd ?? 0) > 0 ? 'warn' : 'good'}
            />
            <StatPill
              label="Weltmarktanteil"
              value={`${(metrics.globalMarketSharePct ?? 0).toFixed(2)} %`}
              tone="accent"
            />
            <StatPill
              label="Verkaufte Fahrzeuge"
              value={formatNumber(metrics.totalUnitsSold ?? 0)}
            />
            <StatPill
              label="Gesamtumsatz"
              value={formatCurrency(metrics.totalRevenueUsd ?? 0, { compact: true })}
            />
            <StatPill
              label="Ø Markenimage"
              value={`${(metrics.avgBrandImage ?? 0).toFixed(1)} / 100`}
            />
            <StatPill
              label="Kreditrating"
              value={`${Math.round(playerCompany.creditRatingScore)} / 100`}
            />
          </div>
        </section>

        {/* Zeitverlauf über alle gespielten Quartale */}
        {historySnapshots.length >= 2 && (
          <section className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
            <h4 className="font-display mb-2 text-sm font-bold text-[var(--text-primary)]">
              Kapital- & Ergebnisverlauf
            </h4>
            <TimeSeriesChart
              dates={chartDates}
              height={170}
              formatValue={(v) => formatCurrency(v, { compact: true })}
              series={[
                {
                  label: 'Cash',
                  values: cashSeries,
                  color: 'var(--chart-series-1)',
                  fill: 'var(--chart-primary-fill)',
                },
                {
                  label: 'Quartalsgewinn',
                  values: profitSeries,
                  color: 'var(--chart-series-2)',
                },
              ]}
            />
          </section>
        )}
      </div>
    </BottomSheet>
  );
};
