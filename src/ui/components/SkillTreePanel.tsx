import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Cog,
  Compass,
  Factory,
  GraduationCap,
  Lock,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  SKILL_BRANCHES,
  SKILL_MAP,
  SKILLS,
  STAFF_DEPARTMENTS,
  STAFF_TIER_CONFIGS,
  getEraForYear,
  type SkillBranchId,
  type StaffTier,
} from '../../data/index';
import {
  canUnlockSkill,
  computeCompanyCapabilities,
  computeStaffQuarterlyWagesUsd,
  getEraStaffExecutionFactor,
  getNormalizedStaffTiers,
} from '../../engine/modules/skillsWorkforce';
import { useGameStore } from '../../store/useGameStore';
import { EraCard, StatPill, TrafficBadge, formatCurrency } from './UiPrimitives';

const BRANCH_ICONS: Record<SkillBranchId, React.ComponentType<{ className?: string }>> = {
  manufacturing: Factory,
  powertrain: Cog,
  chassis_design: Compass,
  organization: GraduationCap,
};

export const SkillTreePanel: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const pendingCommands = useGameStore((s) => s.pendingCommands);
  const queueCommand = useGameStore((s) => s.queueCommand);

  const [section, setSection] = useState<'tree' | 'staff'>('tree');
  const [activeBranch, setActiveBranch] = useState<SkillBranchId>('manufacturing');

  const currentYear = gameState?.date.year ?? 1900;
  const era = getEraForYear(currentYear);
  const player = gameState?.playerCompany;

  const caps = useMemo(
    () => (player ? computeCompanyCapabilities(player, era, currentYear) : null),
    [player, era, currentYear]
  );

  if (!gameState || !player || !caps) return null;

  const unlockedSet = new Set(player.unlockedSkillIds ?? []);
  const queuedSkillIds = new Set(
    pendingCommands
      .filter((c) => c.type === 'unlockSkill')
      .map((c) => c.payload.skillId)
  );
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

  // Rough quarterly KP forecast for display
  const estKpBase = 5;
  const estKpRd = Math.min(12, Math.floor(Math.max(0, player.rdBudgetUsd) / 900));
  const lastProd = player.factories.reduce((s, f) => s + f.lastQuarterProducedUnits, 0);
  const lastSold = player.models.reduce((s, m) => s + m.lastQuarterUnitsSold, 0);
  const estKpPerQ = Math.round(
    (estKpBase +
      estKpRd +
      Math.min(16, Math.floor(Math.sqrt(lastProd) * 0.85)) +
      Math.min(12, Math.floor(Math.sqrt(lastSold) * 0.7))) *
      caps.kpGainMultiplier
  );

  const branchSkills = SKILLS.filter((s) => s.branch === activeBranch);
  const pendingKpSpend = Array.from(queuedSkillIds).reduce(
    (sum, id) => sum + (SKILL_MAP.get(id)?.kpCost ?? 0),
    0
  );
  const availableKpAfterQueue = Math.max(0, (player.skillPoints ?? 0) - pendingKpSpend);

  const unlockableByBranch = new Map<SkillBranchId, number>();
  for (const br of SKILL_BRANCHES) {
    const count = SKILLS.filter(
      (s) =>
        s.branch === br.id &&
        !queuedSkillIds.has(s.id) &&
        canUnlockSkill(
          { ...player, skillPoints: availableKpAfterQueue },
          s.id,
          currentYear
        ).ok
    ).length;
    unlockableByBranch.set(br.id, count);
  }

  return (
    <div className="flex flex-col gap-3">
      {/* KPI Header */}
      <EraCard
        title="Kompetenzen & Fachkräfte"
        subtitle="Fertigungsverfahren, Konstruktions-Know-how und qualifiziertes Personal prägen Qualität, Kosten & Auto-Foto-Testnoten"
        headerRight={<Award className="h-4 w-4 text-[var(--accent-text)]" />}
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatPill
            label="Kompetenzpunkte"
            value={`${player.skillPoints ?? 0} KP`}
            tone="accent"
          />
          <StatPill
            label="Zuwachs / Quartal"
            value={`~+${estKpPerQ} KP`}
            tone="good"
          />
          <StatPill
            label="Fachkräfte-Löhne"
            value={`${formatCurrency(quarterlyWages, { compact: true })}`}
            tone={quarterlyWages >= 10000 ? 'warn' : 'default'}
          />
          <StatPill
            label="Qualitäts-Limits"
            value={`M ${caps.maxMaterialQuality} · V ${caps.maxWorkmanshipQuality}`}
          />
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2 text-[11px] font-ui text-[var(--text-secondary)]">
          <span>
            Obergrenze der Prüfung: <strong className="font-mono-num text-[var(--text-primary)]">{Math.round(caps.maxQaLevel * 100)} %</strong>
            {' · '}
            Testprognose: <strong className="font-mono-num text-[var(--text-primary)]">±{caps.reviewRangeHalfWidth.toFixed(2).replace('.', ',')} Noten</strong>
          </span>
          <span>
            Freigeschaltet: <strong className="font-mono-num text-[var(--text-primary)]">{unlockedSet.size}/{SKILLS.length}</strong>
          </span>
        </div>

        {/* Toggle between Skill-Tree and Staff Departments */}
        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setSection('tree')}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border px-2 text-xs font-ui font-bold cursor-pointer ${
              section === 'tree'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
            }`}
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>Fähigkeitenbaum ({unlockedSet.size}/{SKILLS.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('staff')}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border px-2 text-xs font-ui font-bold cursor-pointer ${
              section === 'staff'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
            }`}
          >
            <Users className="h-4 w-4 shrink-0" />
            <span>Fachkräfte & Löhne</span>
          </button>
        </div>
      </EraCard>

      {/* ==================== SKILL-TREE ==================== */}
      {section === 'tree' && (
        <div className="flex flex-col gap-3">
          {/* 4 Branch Selector Buttons */}
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {SKILL_BRANCHES.map((br) => {
              const Icon = BRANCH_ICONS[br.id];
              const active = activeBranch === br.id;
              const availCount = unlockableByBranch.get(br.id) ?? 0;
              return (
                <button
                  key={br.id}
                  type="button"
                  onClick={() => setActiveBranch(br.id)}
                  className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-[var(--radius-control)] border px-2 py-1.5 text-center cursor-pointer ${
                    active
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  <div className="flex items-center gap-1">
                    <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                    <span className="font-ui text-xs font-bold truncate">{br.shortLabel}</span>
                  </div>
                  {availCount > 0 && (
                    <span className="font-mono-num rounded-full bg-[var(--status-green-bg)] px-1.5 py-0.2 text-[9px] font-bold text-[var(--status-green-text)] border border-[var(--status-green-border)]">
                      {availCount} frei
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <EraCard
            title={SKILL_BRANCHES.find((b) => b.id === activeBranch)?.label ?? ''}
            subtitle={SKILL_BRANCHES.find((b) => b.id === activeBranch)?.description}
          >
            <div className="flex flex-col gap-3">
              <div className="overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[#F5EFE4]">
                <img
                  src={`${import.meta.env.BASE_URL}skills/branch_${activeBranch}.webp`}
                  alt={SKILL_BRANCHES.find((b) => b.id === activeBranch)?.label ?? activeBranch}
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                  className="mx-auto block h-auto max-h-52 w-full object-contain sm:max-h-60"
                />
              </div>
              {([1, 2, 3, 4] as const).map((tier) => {
                const tierSkills = branchSkills.filter((s) => s.tier === tier);
                if (tierSkills.length === 0) return null;
                return (
                  <div key={tier} className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num rounded bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                        Stufe {tier}
                      </span>
                      <div className="h-px flex-1 bg-[var(--border-subtle)]" />
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {tierSkills.map((sk) => {
                        const isUnlocked = unlockedSet.has(sk.id);
                        const isQueued = queuedSkillIds.has(sk.id);
                        const check = canUnlockSkill(
                          { ...player, skillPoints: availableKpAfterQueue },
                          sk.id,
                          currentYear
                        );
                        const prereqNames = sk.prerequisites
                          .map((pId) => SKILL_MAP.get(pId)?.name ?? pId)
                          .join(', ');

                        return (
                          <div
                            key={sk.id}
                            style={
                              isUnlocked
                                ? {
                                    borderColor: 'var(--status-green-border)',
                                    backgroundColor: 'var(--status-green-bg)',
                                  }
                                : isQueued
                                  ? {
                                      borderColor: 'var(--accent-primary)',
                                      backgroundColor: 'var(--accent-soft)',
                                    }
                                  : undefined
                            }
                            className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
                          >
                            {sk.id === 'skill_wind_tunnel_unibody' && (
                              <div className="overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[#F5EFE4]">
                                <img
                                  src={`${import.meta.env.BASE_URL}skills/milestone_wind_tunnel.webp`}
                                  alt="Meilenstein: Windkanal & Stromlinie"
                                  loading="lazy"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                  }}
                                  className="mx-auto block h-auto max-h-44 w-full object-contain sm:max-h-48"
                                />
                              </div>
                            )}
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="font-display text-xs font-bold text-[var(--text-primary)] leading-snug">
                                  {sk.name}
                                </div>
                                <div className="font-mono-num mt-0.5 text-[10px] text-[var(--text-muted)]">
                                  ab {sk.availableFromYear} · {sk.kpCost} KP · {formatCurrency(sk.cashCostUsd)}
                                </div>
                              </div>
                              <TrafficBadge
                                size="sm"
                                status={
                                  isUnlocked
                                    ? 'green'
                                    : isQueued
                                      ? 'yellow'
                                      : check.ok
                                        ? 'green'
                                        : 'red'
                                }
                                label={
                                  isUnlocked
                                    ? 'Erlernt'
                                    : isQueued
                                      ? 'Vorgemerkt'
                                      : check.ok
                                        ? 'Verfügbar'
                                        : 'Gesperrt'
                                }
                              />
                            </div>

                            <p className="font-ui text-[11px] leading-snug text-[var(--text-secondary)]">
                              {sk.description}
                            </p>

                            <ul className="space-y-0.5 font-ui text-[10px] font-semibold text-[var(--text-primary)]">
                              {sk.effectsSummary.map((eff, i) => (
                                <li key={i} className="flex items-center gap-1">
                                  <TrendingUp className="h-3 w-3 shrink-0 text-[var(--accent-text)]" />
                                  <span>{eff}</span>
                                </li>
                              ))}
                            </ul>

                            {prereqNames && !isUnlocked && (
                              <div className="font-ui text-[10px] text-[var(--text-muted)]">
                                Voraussetzung: {prereqNames}
                              </div>
                            )}

                            {!isUnlocked && !isQueued && (
                              <button
                                type="button"
                                disabled={!check.ok}
                                onClick={() =>
                                  queueCommand({
                                    type: 'unlockSkill',
                                    payload: { skillId: sk.id },
                                  })
                                }
                                className={`era-btn mt-auto min-h-[40px] w-full text-xs ${
                                  check.ok ? 'era-btn-primary' : 'era-btn-secondary opacity-70'
                                }`}
                              >
                                {check.ok ? (
                                  <>
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>
                                      Freischalten ({sk.kpCost} KP · {formatCurrency(sk.cashCostUsd, { compact: true })})
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Lock className="h-3.5 w-3.5" />
                                    <span>{check.reason ?? 'Gesperrt'}</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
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

      {/* ==================== QUALIFIZIERTE FACHKRÄFTE ==================== */}
      {section === 'staff' && (
        <div className="flex flex-col gap-3">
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
