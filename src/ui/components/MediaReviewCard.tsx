import React from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  HelpCircle,
  Newspaper,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import type { SalesDiagnosticItem } from '../../engine/modules/mediaReview';
import type { MediaReview, MediaReviewEstimate } from '../../engine/types/gameState';

export function formatGermanGrade(grade: number): string {
  return Number.isFinite(grade) ? grade.toFixed(1).replace('.', ',') : '—';
}

export function getGradeStyle(grade: number): {
  bg: string;
  border: string;
  text: string;
} {
  if (grade <= 2.2) {
    return {
      bg: 'var(--status-green-bg)',
      border: 'var(--status-green-border)',
      text: 'var(--status-green-text)',
    };
  }
  if (grade <= 3.1) {
    return {
      bg: 'var(--accent-soft)',
      border: 'var(--accent-primary)',
      text: 'var(--accent-text)',
    };
  }
  if (grade <= 4.0) {
    return {
      bg: 'var(--status-yellow-bg)',
      border: 'var(--status-yellow-border)',
      text: 'var(--status-yellow-text)',
    };
  }
  return {
    bg: 'var(--status-red-bg)',
    border: 'var(--status-red-border)',
    text: 'var(--status-red-text)',
  };
}

export interface MediaReviewBadgeProps {
  review?: MediaReview | null;
  grade?: number | null;
  showVerdict?: boolean;
  className?: string;
}

export const MediaReviewBadge: React.FC<MediaReviewBadgeProps> = ({
  review,
  grade,
  showVerdict = false,
  className = '',
}) => {
  const effectiveGrade = review?.overallGrade ?? grade;
  if (effectiveGrade === null || effectiveGrade === undefined) {
    return null;
  }
  const palette = getGradeStyle(effectiveGrade);
  return (
    <span
      style={{
        backgroundColor: palette.bg,
        borderColor: palette.border,
        color: palette.text,
      }}
      className={`font-mono-num inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold leading-none ${className}`}
      title={review ? `${review.publicationName}: ${review.verdictLabel}` : 'Auto-Foto-Note'}
    >
      <span>Note {formatGermanGrade(effectiveGrade)}</span>
      {showVerdict && review && (
        <span className="font-ui font-semibold opacity-90">· {review.verdictLabel}</span>
      )}
    </span>
  );
};

export interface MediaReviewRangeBadgeProps {
  estimate: MediaReviewEstimate;
  className?: string;
}

export const MediaReviewRangeBadge: React.FC<MediaReviewRangeBadgeProps> = ({
  estimate,
  className = '',
}) => {
  const mid = (estimate.overallRange.min + estimate.overallRange.max) / 2;
  const palette = getGradeStyle(mid);
  return (
    <span
      style={{
        backgroundColor: palette.bg,
        borderColor: palette.border,
        color: palette.text,
      }}
      className={`font-mono-num inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold leading-none ${className}`}
      title={`Auto-Foto Prognose (Vertrauen: ${estimate.confidenceLabel}, Ausreißer-Risiko ca. ${estimate.outlierChancePct} %)`}
    >
      <span>
        Schätzung {formatGermanGrade(estimate.overallRange.min)}–
        {formatGermanGrade(estimate.overallRange.max)}
      </span>
    </span>
  );
};

const SUBGRADE_ROWS: Array<{
  key: keyof MediaReview['subGrades'];
  label: string;
}> = [
  { key: 'powertrain', label: 'Antrieb & Fahrleistung' },
  { key: 'comfortStyle', label: 'Komfort & Design' },
  { key: 'quality', label: 'Material & Verarbeitung' },
  { key: 'safetyTech', label: 'Sicherheit & Technik' },
  { key: 'valueForMoney', label: 'Preis-Leistungs-Verhältnis' },
];

export interface MediaReviewEstimateCardProps {
  estimate: MediaReviewEstimate;
  compact?: boolean;
}

export const MediaReviewEstimateCard: React.FC<MediaReviewEstimateCardProps> = ({
  estimate,
  compact = false,
}) => {
  const midOverall = (estimate.overallRange.min + estimate.overallRange.max) / 2;
  const palette = getGradeStyle(midOverall);

  return (
    <div className="rounded-[var(--radius-card)] border border-[var(--border-primary)] bg-[var(--bg-surface)] p-3 space-y-2.5">
      <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
        <div className="min-w-0 flex-1">
          <div className="font-ui flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent-text)]">
            <HelpCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{estimate.publicationName} · Vorab-Schätzung</span>
          </div>
          <div className="font-ui mt-0.5 text-[11px] text-[var(--text-secondary)] leading-snug">
            Die endgültige Testnote erscheint erst nach Entwicklungsende. Sicherheit:{' '}
            <strong className="text-[var(--text-primary)]">{estimate.confidenceLabel}</strong>
          </div>
        </div>

        <div
          style={{
            backgroundColor: palette.bg,
            borderColor: palette.border,
            color: palette.text,
          }}
          className="flex shrink-0 flex-col items-center justify-center rounded-[var(--radius-control)] border px-2.5 py-1 text-center"
        >
          <span className="font-mono-num text-sm font-black leading-tight whitespace-nowrap">
            {formatGermanGrade(estimate.overallRange.min)}–
            {formatGermanGrade(estimate.overallRange.max)}
          </span>
          <span className="font-ui text-[9px] font-bold uppercase tracking-tight">
            Prognose
          </span>
        </div>
      </div>

      <div className={`grid gap-1.5 ${compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
        {SUBGRADE_ROWS.map((row) => {
          const range = estimate.subGradeRanges[row.key];
          const mid = (range.min + range.max) / 2;
          const subStyle = getGradeStyle(mid);
          // Map 6.0 -> 0%, 1.0 -> 100%
          const rightEnd = Math.max(0, Math.min(100, ((6 - range.min) / 5) * 100));
          const leftStart = Math.max(0, Math.min(100, ((6 - range.max) / 5) * 100));
          const widthPct = Math.max(6, rightEnd - leftStart);

          return (
            <div
              key={row.key}
              className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5"
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-ui font-medium text-[var(--text-secondary)] truncate">
                  {row.label}
                </span>
                <span
                  style={{ color: subStyle.text }}
                  className="font-mono-num shrink-0 font-bold whitespace-nowrap"
                >
                  {formatGermanGrade(range.min)} – {formatGermanGrade(range.max)}
                </span>
              </div>
              <div className="relative mt-1 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="absolute top-0 bottom-0 rounded-full opacity-90"
                  style={{
                    left: `${leftStart}%`,
                    width: `${widthPct}%`,
                    backgroundColor: subStyle.border,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div
        style={{
          backgroundColor: 'var(--status-yellow-bg)',
          borderColor: 'var(--status-yellow-border)',
          color: 'var(--status-yellow-text)',
        }}
        className="flex items-start gap-1.5 rounded-[var(--radius-control)] border px-2.5 py-1.5 text-[10px] font-ui leading-snug"
      >
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          Hinweis: In Ausnahmefällen (ca. {estimate.outlierChancePct} % pro Kriterium) kann
          der tatsächliche Testwert im Magazin <strong>Auto Foto</strong> positiv oder negativ
          außerhalb der geschätzten Range liegen. Teststrecke & Prüf-Ingenieure erhöhen die
          Vorhersagegenauigkeit.
        </span>
      </div>
    </div>
  );
};

export interface MediaReviewCardProps {
  review: MediaReview;
  modelName?: string;
  isPreview?: boolean;
  diagnostics?: SalesDiagnosticItem[];
  compact?: boolean;
}

export const MediaReviewCard: React.FC<MediaReviewCardProps> = ({
  review,
  modelName,
  isPreview = false,
  diagnostics,
  compact = false,
}) => {
  const palette = getGradeStyle(review.overallGrade);
  const impactPositive = review.salesImpactPct >= 0;
  const isPositiveOutlier = review.outlierHighlight?.startsWith('Positive');

  return (
    <div className="rounded-[var(--radius-card)] border border-[var(--border-primary)] bg-[var(--bg-surface)] p-3.5 space-y-3">
      {/* Press Masthead & Grade Stamp */}
      <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-2.5">
        <div className="min-w-0 flex-1">
          <div className="font-ui flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
            <Newspaper className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{review.publicationName}</span>
          </div>
          {modelName && (
            <h4 className="font-display mt-0.5 text-sm font-bold text-[var(--text-primary)] truncate">
              {modelName}
            </h4>
          )}
          <div className="font-ui mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <span>
              {isPreview
                ? 'Vorab-Testprognose'
                : `Testbericht ${review.reviewedYear} Q${review.reviewedQuarter}`}
            </span>
            {review.estimatedRange && (
              <>
                <span>·</span>
                <span className="font-mono-num">
                  Prognose: {formatGermanGrade(review.estimatedRange.min)}–
                  {formatGermanGrade(review.estimatedRange.max)}
                </span>
              </>
            )}
            <span>·</span>
            <span
              className="font-mono-num font-semibold"
              style={{
                color: impactPositive
                  ? 'var(--status-green-text)'
                  : 'var(--status-red-text)',
              }}
            >
              Nachfrage {impactPositive ? `+${review.salesImpactPct}` : review.salesImpactPct} %
            </span>
          </div>
        </div>

        <div
          style={{
            backgroundColor: palette.bg,
            borderColor: palette.border,
            color: palette.text,
          }}
          className="flex shrink-0 flex-col items-center justify-center rounded-[var(--radius-control)] border-2 px-3 py-1.5 text-center"
        >
          <span className="font-mono-num text-xl font-black leading-none">
            {formatGermanGrade(review.overallGrade)}
          </span>
          <span className="font-ui mt-0.5 text-[10px] font-bold uppercase tracking-tight">
            {review.verdictLabel}
          </span>
        </div>
      </div>

      {/* Outlier Callout */}
      {review.outlierHighlight && (
        <div
          style={
            isPositiveOutlier
              ? {
                  backgroundColor: 'var(--status-green-bg)',
                  borderColor: 'var(--status-green-border)',
                  color: 'var(--status-green-text)',
                }
              : {
                  backgroundColor: 'var(--status-yellow-bg)',
                  borderColor: 'var(--status-yellow-border)',
                  color: 'var(--status-yellow-text)',
                }
          }
          className="flex items-start gap-2 rounded-[var(--radius-control)] border px-2.5 py-2 text-[11px] font-ui font-semibold leading-snug"
        >
          <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{review.outlierHighlight}</span>
        </div>
      )}

      {/* Editorial Verdict Summary */}
      <p className="font-ui text-xs leading-relaxed text-[var(--text-primary)]">
        {review.summary}
      </p>

      {/* 5 Subgrades */}
      <div className={`grid gap-1.5 ${compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
        {SUBGRADE_ROWS.map((row) => {
          const val = review.subGrades[row.key];
          const subStyle = getGradeStyle(val);
          const pct = Math.max(8, Math.min(100, Math.round(((6 - val) / 5) * 100)));
          return (
            <div
              key={row.key}
              className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5"
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-ui font-medium text-[var(--text-secondary)] truncate">
                  {row.label}
                </span>
                <span
                  style={{ color: subStyle.text }}
                  className="font-mono-num shrink-0 font-bold"
                >
                  {formatGermanGrade(val)}
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: subStyle.border,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Pros & Cons */}
      {(review.pros.length > 0 || review.cons.length > 0) && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {review.pros.length > 0 && (
            <div className="rounded-[var(--radius-control)] border border-[var(--status-green-border)] bg-[var(--status-green-bg)] p-2">
              <div className="font-ui mb-1 flex items-center gap-1 text-[11px] font-bold text-[var(--status-green-text)]">
                <ThumbsUp className="h-3 w-3 shrink-0" />
                <span>Stärken</span>
              </div>
              <ul className="font-ui space-y-0.5 text-[11px] text-[var(--status-green-text)]">
                {review.pros.map((p, idx) => (
                  <li key={idx}>+ {p}</li>
                ))}
              </ul>
            </div>
          )}

          {review.cons.length > 0 && (
            <div className="rounded-[var(--radius-control)] border border-[var(--status-red-border)] bg-[var(--status-red-bg)] p-2">
              <div className="font-ui mb-1 flex items-center gap-1 text-[11px] font-bold text-[var(--status-red-text)]">
                <ThumbsDown className="h-3 w-3 shrink-0" />
                <span>Kritikpunkte</span>
              </div>
              <ul className="font-ui space-y-0.5 text-[11px] text-[var(--status-red-text)]">
                {review.cons.map((c, idx) => (
                  <li key={idx}>− {c}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Concrete Sales Drivers Diagnostic */}
      {diagnostics && diagnostics.length > 0 && (
        <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 space-y-2">
          <div className="font-ui flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
            <Award className="h-3.5 w-3.5 text-[var(--accent-text)]" />
            <span>Warum verkauft sich dieses Modell so?</span>
          </div>
          <div className="space-y-1.5">
            {diagnostics.map((item, idx) => {
              const toneStyle =
                item.tone === 'good'
                  ? {
                      bg: 'var(--status-green-bg)',
                      text: 'var(--status-green-text)',
                      border: 'var(--status-green-border)',
                    }
                  : item.tone === 'warn'
                    ? {
                        bg: 'var(--status-yellow-bg)',
                        text: 'var(--status-yellow-text)',
                        border: 'var(--status-yellow-border)',
                      }
                    : item.tone === 'bad'
                      ? {
                          bg: 'var(--status-red-bg)',
                          text: 'var(--status-red-text)',
                          border: 'var(--status-red-border)',
                        }
                      : {
                          bg: 'var(--bg-subtle)',
                          text: 'var(--text-secondary)',
                          border: 'var(--border-subtle)',
                        };

              return (
                <div
                  key={idx}
                  className="flex flex-col gap-0.5 rounded-[var(--radius-control)] border px-2.5 py-1.5 text-[11px]"
                  style={{
                    backgroundColor: toneStyle.bg,
                    borderColor: toneStyle.border,
                    color: toneStyle.text,
                  }}
                >
                  <div className="font-ui flex items-center gap-1 font-bold">
                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                    <span>{item.label}</span>
                  </div>
                  <div className="font-ui leading-snug opacity-95">{item.detail}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
