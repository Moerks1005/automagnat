import React, { useState } from 'react';
import { Award, FlaskConical, ListPlus, X } from 'lucide-react';
import { MANUFACTURER_MAP, STATIC_DATASET, TECH_MAP } from '../../data/index';
import {
  TECH_LEAD_YEARS,
  estimateQuarters,
  getTechPlan,
  isTechBlockedByPatent,
} from '../../engine/modules/researchPlan';
import { getTechApplicationInfo } from '../../engine/modules/techApplication';
import type { TechnologyDefinition } from '../../engine/types/dataSchemas';
import type { GameState } from '../../engine/types/gameState';
import { resolveManufacturerName } from '../../storage/namePackService';
import { useGameStore } from '../../store/useGameStore';
import { useNamePackStore } from '../../store/useNamePackStore';
import {
  appendToPlan,
  estimateTechPointsPerQuarter,
  formatFinish,
  formatQuarters,
  getPlannedTechIds,
  getTechProgress,
  moveUpInPlan,
  putFirstInPlan,
  scheduleTechPlan,
  techPrerequisites,
  withPrerequisites,
} from '../lib/researchPlanView';
import { BottomSheet } from './BottomSheet';
import {
  ProgressBar,
  ResearchPlanCard,
  ResearchTree,
  type TopicStatus,
  type TreeTopic,
} from './ResearchPlanner';
import { formatCurrency } from './UiPrimitives';

const LAST_YEAR = 1935;

const GROUPS = [
  { id: 'engine', label: 'Motor' },
  { id: 'transmission', label: 'Getriebe' },
  { id: 'chassis', label: 'Fahrgestell' },
  { id: 'body', label: 'Karosserie' },
  { id: 'safety', label: 'Sicherheit' },
];

const STAT_LABELS: Record<string, string> = {
  performance: 'Leistung',
  comfort: 'Komfort',
  reliability: 'Zuverlässigkeit',
  safety: 'Sicherheit',
  efficiency: 'Sparsamkeit',
  style: 'Stil',
};

interface TechPlannerProps {
  gameState: GameState;
  /** The budget as set on the slider, so its effect on the plan shows at once */
  rdBudgetUsd: number;
}

export const TechPlanner: React.FC<TechPlannerProps> = ({ gameState, rdBudgetUsd }) => {
  const pendingCommands = useGameStore((s) => s.pendingCommands);
  const queueCommand = useGameStore((s) => s.queueCommand);
  const replaceCommands = useGameStore((s) => s.replaceCommands);
  const activePack = useNamePackStore((s) => s.activePack);
  const [openId, setOpenId] = useState<string | null>(null);

  const player = gameState.playerCompany;
  const { year } = gameState.date;
  const currentQ = gameState.date.totalQuartersElapsed;
  const unlocked = player.unlockedTechIds;

  const plan = getPlannedTechIds(gameState, pendingCommands);
  const pointsPerQuarter = estimateTechPointsPerQuarter(gameState, pendingCommands, rdBudgetUsd);
  const isBlocked = (id: string) =>
    isTechBlockedByPatent(id, player.id, gameState.patents, currentQ);
  /** The topic itself or something it builds on that a foreign patent holds up */
  const findBlocker = (id: string) =>
    withPrerequisites(id, techPrerequisites, unlocked).find(isBlocked);
  const workable = plan.filter((id) => !findBlocker(id));
  const schedule = scheduleTechPlan(player, workable, pointsPerQuarter);

  const savePlan = (techIds: string[]) => {
    const unchanged = techIds.join() === getTechPlan(player).join();
    replaceCommands(
      ['setTechQueue', 'startTechResearch'],
      unchanged ? null : { type: 'setTechQueue', payload: { techIds } }
    );
  };
  const removeFromPlan = (id: string) =>
    savePlan(
      plan.filter((p) => !withPrerequisites(p, techPrerequisites, unlocked).includes(id))
    );
  const chainOf = (id: string) => withPrerequisites(id, techPrerequisites, unlocked);

  const quartersNeeded = (id: string): number | null => {
    const { progress, effort } = getTechProgress(player, id);
    return estimateQuarters(effort, progress, pointsPerQuarter);
  };
  const durationLabel = (id: string): string => {
    const quarters = quartersNeeded(id);
    return quarters === null ? 'ohne Entwicklungsgeld kein Fortschritt' : formatQuarters(quarters);
  };

  const getPatent = (techId: string) =>
    gameState.patents.find((p) => p.techId === techId && p.expiresQuarter > currentQ);
  const resolveMfr = (id: string) => {
    const company = gameState.aiCompanies.find((c) => c.id === id);
    const fallback = company?.name ?? MANUFACTURER_MAP.get(id)?.defaultName ?? id;
    return resolveManufacturerName(id, activePack, fallback);
  };
  const isLicensePending = (id: string) =>
    pendingCommands.some((c) => c.type === 'licensePatent' && c.payload.techId === id);

  const allTechs = STATIC_DATASET.technologies.filter((t) => t.historicalYear <= LAST_YEAR);
  const visibleTechs = allTechs
    .filter((t) => unlocked.includes(t.id) || year >= t.historicalYear - TECH_LEAD_YEARS)
    .sort((a, b) => a.historicalYear - b.historicalYear || a.id.localeCompare(b.id));
  const hiddenCount = allTechs.length - visibleTechs.length;

  const statusOf = (tech: TechnologyDefinition): TopicStatus => {
    if (unlocked.includes(tech.id)) return 'done';
    if (isBlocked(tech.id)) return 'blocked';
    return tech.prerequisites.every((p) => unlocked.includes(p)) ? 'open' : 'needs';
  };

  const topics: TreeTopic[] = visibleTechs.map((tech) => {
    const status = statusOf(tech);
    const patent = getPatent(tech.id);
    let detail = `${tech.historicalYear} · ${durationLabel(tech.id)}`;
    if (status === 'done') detail = 'Erforscht';
    else if (isLicensePending(tech.id)) detail = 'Lizenz vorgemerkt';
    else if (status === 'blocked') detail = 'Durch ein Patent gesperrt';
    else if (patent && patent.ownerCompanyId !== player.id) detail += ' · Lizenz möglich';
    else if (year < tech.historicalYear) detail += ' · Vorsprung möglich';
    const parentId = tech.prerequisites[0];
    return {
      id: tech.id,
      name: tech.name,
      groupId: tech.category === 'emissions' ? 'safety' : tech.category,
      parentId,
      parentName: parentId ? TECH_MAP.get(parentId)?.name : undefined,
      status,
      detail,
    };
  });

  const planItems = plan.map((id, index) => {
    const { progress, effort } = getTechProgress(player, id);
    const blocker = findBlocker(id);
    let blockedNote: string | undefined;
    if (blocker === id) blockedNote = 'Wartet, bis das fremde Patent ausläuft';
    else if (blocker) blockedNote = `Wartet auf ${TECH_MAP.get(blocker)?.name ?? blocker}`;
    return {
      id,
      name: TECH_MAP.get(id)?.name ?? id,
      progress: progress / effort.points,
      finishLabel: formatFinish(gameState.date, schedule.get(id)),
      blockedNote,
      canMoveUp: index > 0 && !techPrerequisites(id).includes(plan[index - 1]),
    };
  });

  const selected = openId ? TECH_MAP.get(openId) : undefined;

  return (
    <>
      <ResearchPlanCard
        title="Forschungsplan"
        runningLabel="Läuft"
        items={planItems}
        emptyText="Es wird gerade nichts erforscht. Tippen Sie unten bei einer Technik auf das Plus. Mehrere Techniken werden der Reihe nach abgearbeitet."
        note={
          plan.length > 0
            ? 'Jede Technik braucht eine Mindestzeit, die auch mehr Geld nicht verkürzt. Zurückgestellte Techniken behalten ihren Fortschritt.'
            : undefined
        }
        onMoveUp={(id) => savePlan(moveUpInPlan(plan, id))}
        onRemove={removeFromPlan}
        onOpen={setOpenId}
      />

      <ResearchTree
        groups={GROUPS}
        topics={topics}
        plan={plan}
        onAdd={(id) => savePlan(appendToPlan(plan, chainOf(id)))}
        onOpen={setOpenId}
        footer={() =>
          hiddenCount > 0 && (
            <p className="font-ui mt-3 text-xs leading-snug text-[var(--text-muted)]">
              Weitere {hiddenCount} Techniken erscheinen jeweils drei Jahre vor ihrer historischen
              Einführung.
            </p>
          )
        }
      />

      {selected && (
        <TechDetailSheet
          tech={selected}
          status={statusOf(selected)}
          planPosition={plan.indexOf(selected.id)}
          onClose={() => setOpenId(null)}
          durationLabel={durationLabel(selected.id)}
          finishLabel={
            schedule.has(selected.id)
              ? formatFinish(gameState.date, schedule.get(selected.id))
              : undefined
          }
          progress={getTechProgress(player, selected.id)}
          missing={chainOf(selected.id)
            .filter((id) => id !== selected.id && !plan.includes(id))
            .map((id) => TECH_MAP.get(id)?.name ?? id)}
          patentNote={describePatent(selected.id)}
          licenseLabel={licenseLabel(selected.id)}
          leadYears={
            gameState.aiCompanies.some((c) => c.unlockedTechIds.includes(selected.id))
              ? 0
              : selected.historicalYear - year
          }
          onStartNow={() => savePlan(putFirstInPlan(plan, chainOf(selected.id)))}
          onAppend={() => savePlan(appendToPlan(plan, chainOf(selected.id)))}
          onRemove={() => removeFromPlan(selected.id)}
          onLicense={() =>
            queueCommand({ type: 'licensePatent', payload: { techId: selected.id } })
          }
        />
      )}
    </>
  );

  function describePatent(techId: string): string | undefined {
    const patent = getPatent(techId);
    if (!patent || patent.ownerCompanyId === player.id) return undefined;
    const owner = resolveMfr(patent.ownerCompanyId);
    return patent.policy === 'exclusive'
      ? `${owner} hält das Patent noch ${formatQuarters(patent.expiresQuarter - currentQ)} und vergibt keine Lizenz.`
      : `${owner} hält das Patent. Eine Lizenz kostet ${formatCurrency(patent.royaltyPerUnitUsd)} pro Auto.`;
  }

  function licenseLabel(techId: string): string | undefined {
    const patent = getPatent(techId);
    if (!patent || patent.ownerCompanyId === player.id || patent.policy === 'exclusive') {
      return undefined;
    }
    const owner = gameState.aiCompanies.find((c) => c.id === patent.ownerCompanyId);
    const refused =
      patent.policy === 'regional_exclusive' && owner?.homeRegionId === player.homeRegionId;
    if (refused || unlocked.includes(techId) || isLicensePending(techId)) return undefined;
    return `Lizenz nehmen (${formatCurrency(patent.royaltyPerUnitUsd)} pro Auto)`;
  }
};

interface TechDetailSheetProps {
  tech: TechnologyDefinition;
  status: TopicStatus;
  planPosition: number;
  durationLabel: string;
  finishLabel?: string;
  progress: { progress: number; effort: { points: number } };
  missing: string[];
  patentNote?: string;
  licenseLabel?: string;
  leadYears: number;
  onClose: () => void;
  onStartNow: () => void;
  onAppend: () => void;
  onRemove: () => void;
  onLicense: () => void;
}

const TechDetailSheet: React.FC<TechDetailSheetProps> = ({
  tech,
  status,
  planPosition,
  durationLabel,
  finishLabel,
  progress,
  missing,
  patentNote,
  licenseLabel,
  leadYears,
  onClose,
  onStartNow,
  onAppend,
  onRemove,
  onLicense,
}) => {
  const application = getTechApplicationInfo(tech.id);
  const done = status === 'done';
  const inPlan = planPosition >= 0;
  const act = (action: () => void) => () => {
    action();
    onClose();
  };
  return (
    <BottomSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={tech.name}
      subtitle={
        done
          ? 'Erforscht'
          : inPlan
            ? `Platz ${planPosition + 1} im Forschungsplan${finishLabel ? `, ${finishLabel}` : ''}`
            : `Forschungsdauer: ${durationLabel}`
      }
      footer={
        done ? undefined : (
          <PlanActions
            inPlan={inPlan}
            isFirst={planPosition === 0}
            startLabel="Sofort erforschen"
            onStartNow={act(onStartNow)}
            onAppend={act(onAppend)}
            onRemove={act(onRemove)}
            extra={
              licenseLabel && (
                <button
                  type="button"
                  onClick={act(onLicense)}
                  className="era-btn era-btn-secondary w-full text-[13px]"
                >
                  <Award className="h-4 w-4" />
                  <span>{licenseLabel}</span>
                </button>
              )
            }
          />
        )
      }
    >
      <div className="font-ui flex flex-col gap-3 text-[13px] leading-snug text-[var(--text-secondary)]">
        {!done && progress.progress > 0 && (
          <div>
            <ProgressBar value={progress.progress / progress.effort.points} />
            <p className="mt-1 text-xs">
              {Math.round(progress.progress)} von {progress.effort.points} Entwicklungspunkten
            </p>
          </div>
        )}
        <p>{tech.description}</p>
        <p>
          <strong className="text-[var(--text-primary)]">{application.badgeLabel}: </strong>
          {application.usageHint}
        </p>
        <TagList
          tags={[
            ...Object.entries(tech.attributeEffects).map(
              ([key, value]) => `${STAT_LABELS[key] ?? key} ${value > 0 ? `+${value}` : value}`
            ),
            `Kosten pro Auto ${formatCurrency(tech.unitCostDeltaUsd, { signed: true })}`,
            `Historisch ${tech.historicalYear}`,
          ]}
        />
        {!done && missing.length > 0 && (
          <p>
            Davor nötig: <strong className="text-[var(--text-primary)]">{missing.join(', ')}</strong>
            . Kommt automatisch mit in den Plan.
          </p>
        )}
        {!done && leadYears > 0 && (
          <p>
            Die Konkurrenz beginnt damit frühestens {tech.historicalYear}.
            {tech.patentable ? ' Sind Sie vorher fertig, erhalten Sie das Patent.' : ''}
          </p>
        )}
        {!done && patentNote && (
          <p className="rounded-[var(--radius-control)] border border-[var(--status-yellow-border)] bg-[var(--status-yellow-bg)] px-2.5 py-2 text-[var(--status-yellow-text)]">
            {patentNote}
          </p>
        )}
      </div>
    </BottomSheet>
  );
};

export const TagList: React.FC<{ tags: string[] }> = ({ tags }) => (
  <ul className="flex flex-wrap gap-1.5">
    {tags.map((tag) => (
      <li
        key={tag}
        className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-semibold text-[var(--text-primary)]"
      >
        {tag}
      </li>
    ))}
  </ul>
);

interface PlanActionsProps {
  inPlan: boolean;
  isFirst: boolean;
  startLabel: string;
  onStartNow: () => void;
  onAppend: () => void;
  onRemove: () => void;
  extra?: React.ReactNode;
}

export const PlanActions: React.FC<PlanActionsProps> = ({
  inPlan,
  isFirst,
  startLabel,
  onStartNow,
  onAppend,
  onRemove,
  extra,
}) => (
  <div className="flex flex-col gap-2">
    <div className="flex gap-2">
      <button
        type="button"
        onClick={inPlan ? onRemove : onAppend}
        className={`era-btn flex-1 text-[13px] ${inPlan ? 'era-btn-secondary' : 'era-btn-primary'}`}
      >
        {inPlan ? <X className="h-4 w-4" /> : <ListPlus className="h-4 w-4" />}
        <span>{inPlan ? 'Aus dem Plan nehmen' : 'In die Warteschlange'}</span>
      </button>
      {!isFirst && (
        <button
          type="button"
          onClick={onStartNow}
          className="era-btn era-btn-secondary flex-1 text-[13px]"
        >
          <FlaskConical className="h-4 w-4" />
          <span>{startLabel}</span>
        </button>
      )}
    </div>
    {extra}
  </div>
);
