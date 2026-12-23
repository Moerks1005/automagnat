import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Lock,
} from 'lucide-react';
import {
  SKILL_MAP,
  SKILLS,
  STAFF_DEPARTMENTS,
  STAFF_TIER_CONFIGS,
  getEraForYear,
  type StaffTier,
} from '../../data/index';
import {
  computeCompanyCapabilities,
  computeStaffQuarterlyWagesUsd,
  getEraStaffExecutionFactor,
  getNormalizedStaffTiers,
} from '../../engine/modules/skillsWorkforce';
import { useGameStore } from '../../store/useGameStore';
import { SkillPlanner } from './SkillPlanner';
import { EraCard, SegmentedTabs, StatPill, formatCurrency } from './UiPrimitives';

export const SkillTreePanel: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const pendingCommands = useGameStore((s) => s.pendingCommands);
  const queueCommand = useGameStore((s) => s.queueCommand);

  const [section, setSection] = useState<'tree' | 'staff'>('tree');

  const currentYear = gameState?.date.year ?? 1900;
  const era = getEraForYear(currentYear);
  const player = gameState?.playerCompany;

  const caps = useMemo(
    () => (player ? computeCompanyCapabilities(player, era, currentYear) : null),
    [player, era, currentYear]
  );

  if (!gameState || !player || !caps) return null;

  const unlockedSet = new Set(player.unlockedSkillIds ?? []);
  const queuedStaffMap = new Map<string, StaffTier>();
  for (const cmd of pendingCommands) {
    if (cmd.type === 'setDepartmentStaffTier') {
      queuedStaffMap.set(cmd.payload.departmentId, cmd.payload.tier);
    }
  }

  const staffTiers = getNormalizedStaffTiers(player);
  const homeWageIndex =
    gameState.regionStates[player.homeRegionId]?.macro.wageIndex ?? 1.0;
  const quarterlyWages = computeStaffQuarterlyWagesUsd(player, homeWageIndex);

  return (
    <div className="flex flex-col gap-3">
      <SegmentedTabs
        value={section}
        onChange={setSection}
        options={[
          { value: 'tree', label: `Kompetenzen ${unlockedSet.size}/${SKILLS.length}` },
          { value: 'staff', label: 'Fachkräfte & Löhne' },
        ]}
      />

      {section === 'tree' && <SkillPlanner gameState={gameState} />}

      {/* ==================== QUALIFIZIERTE FACHKRÄFTE ==================== */}
      {section === 'staff' && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            <StatPill
              label="Löhne pro Quartal"
              value={formatCurrency(quarterlyWages, { compact: true })}
              tone={quarterlyWages >= 10000 ? 'warn' : 'default'}
            />
            <StatPill
              label="Grenze Material / Verarbeitung"
              value={`${caps.maxMaterialQuality} / ${caps.maxWorkmanshipQuality}`}
            />
          </div>
          <EraCard
            title="Abteilungen & Qualifikationsstufen"
            subtitle={`Regionallohn-Faktor: ${Math.round(homeWageIndex * 100)} % · Aktive Ära: ${era.name}. Höhere Epochen stellen höhere Anforderungen an Ihr Personal!`}
          >
            <div className="flex flex-col gap-3">
              {STAFF_DEPARTMENTS.map((dept) => {
                const currentTier = staffTiers[dept.id];
                const queuedTier = queuedStaffMap.get(dept.id);
                const effectiveTier = queuedTier ?? currentTier;
                const execFactor = getEraStaffExecutionFactor(currentTier, era.themeId);
                const execPct = Math.round(execFactor * 100);
                const wageNow = Math.round(
                  STAFF_TIER_CONFIGS[currentTier].quarterlyWageUsd *
                    Math.max(0.65, Math.min(1.55, homeWageIndex))
                );
                const isOutdated = execFactor < 0.85;

                return (
                  <div
                    key={dept.id}
                    className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 space-y-2.5"
                  >
                    <div className="overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[#F5EFE4]">
                      <img
                        src={`${import.meta.env.BASE_URL}staff/dept_${dept.id}.webp`}
                        alt={dept.label}
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                        className="mx-auto block h-auto max-h-48 w-full object-contain sm:max-h-56"
                      />
                    </div>

                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-display text-sm font-bold text-[var(--text-primary)]">
                          {dept.label}
                        </div>
                        <div className="font-ui text-[11px] text-[var(--text-secondary)]">
                          {dept.governedStatsLabel}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                          {formatCurrency(wageNow)} pro Quartal
                        </div>
                        <div className="font-ui text-[10px] text-[var(--text-muted)]">
                          Stufe {currentTier}/4
                          {queuedTier && queuedTier !== currentTier ? ` → ${queuedTier}` : ''}
                        </div>
                      </div>
                    </div>

                    {/* Era-adapted effectiveness bar */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-ui text-[var(--text-secondary)]">
                          Effektivität in der {era.themeId}-Ära
                        </span>
                        <span
                          className={`font-mono-num font-bold ${
                            execPct >= 100
                              ? 'text-[var(--status-green-text)]'
                              : execPct >= 85
                                ? 'text-[var(--accent-text)]'
                                : 'text-[var(--status-red-text)]'
                          }`}
                        >
                          {execPct} %
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.min(100, Math.round((execPct / 120) * 100))}%`,
                            backgroundColor:
                              execPct >= 100
                                ? 'var(--status-green-border)'
                                : execPct >= 85
                                  ? 'var(--accent-primary)'
                                  : 'var(--status-red-border)',
                          }}
                        />
                      </div>
                      {isOutdated && (
                        <div className="font-ui flex items-center gap-1 text-[10px] text-[var(--status-red-text)]">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          <span>
                            Unter dem Zeitstandard! Qualifiziertere Fachkräfte stärken Fahrzeugwerte & Testnoten deutlich.
                          </span>
                        </div>
                      )}
                    </div>

                    {/* 4 Tier Buttons */}
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      {([1, 2, 3, 4] as StaffTier[]).map((t) => {
                        const cfg = STAFF_TIER_CONFIGS[t];
                        const skillReq = cfg.requiredSkillId;
                        const unlocked = !skillReq || unlockedSet.has(skillReq);
                        const isSelected = effectiveTier === t;
                        const eff = Math.round(
                          getEraStaffExecutionFactor(t, era.themeId) * 100
                        );
                        const tierWage = Math.round(
                          cfg.quarterlyWageUsd *
                            Math.max(0.65, Math.min(1.55, homeWageIndex))
                        );
                        const hiringFee =
                          t > currentTier
                            ? Math.max(
                                0,
                                cfg.hiringFeeUsd - STAFF_TIER_CONFIGS[currentTier].hiringFeeUsd
                              )
                            : 0;
                        const skillLabel = skillReq ? SKILL_MAP.get(skillReq)?.name : null;

                        return (
                          <button
                            key={t}
                            type="button"
                            disabled={!unlocked || (t > currentTier && player.cashUsd < hiringFee)}
                            onClick={() => {
                              if (t === currentTier) return;
                              queueCommand({
                                type: 'setDepartmentStaffTier',
                                payload: { departmentId: dept.id, tier: t },
                              });
                            }}
                            title={
                              !unlocked && skillLabel
                                ? `Benötigt Fähigkeit: ${skillLabel}`
                                : cfg.description
                            }
                            className={`flex min-h-[54px] flex-col items-start justify-between rounded-[var(--radius-control)] border p-2 text-left text-[10px] cursor-pointer disabled:cursor-not-allowed disabled:opacity-55 ${
                              isSelected
                                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                            }`}
                          >
                            <div className="flex w-full items-center justify-between gap-1 font-ui font-bold text-[11px]">
                              <span>Stufe {t}</span>
                              {!unlocked ? (
                                <Lock className="h-3 w-3 shrink-0" />
                              ) : (
                                <span className="font-mono-num text-[10px] text-[var(--accent-text)]">
                                  {eff}%
                                </span>
                              )}
                            </div>
                            <div className="font-mono-num text-[10px] opacity-90">
                              {formatCurrency(tierWage, { compact: true })} pro Quartal
                            </div>
                            {!unlocked ? (
                              <div className="font-ui text-[9px] text-[var(--status-red-text)] truncate w-full">
                                {skillLabel ?? 'Gesperrt'}
                              </div>
                            ) : hiringFee > 0 && t !== effectiveTier ? (
                              <div className="font-ui text-[9px] text-[var(--text-muted)]">
                                +{formatCurrency(hiringFee, { compact: true })} Einmalig
                              </div>
                            ) : (
                              <div className="font-ui text-[9px] text-[var(--text-muted)]">
                                {isSelected ? (queuedTier === t ? 'Vorgemerkt' : 'Aktiv') : 'Wählen'}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </EraCard>
        </div>
      )}
    </div>
  );
};
