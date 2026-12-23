import React, { useState } from 'react';
import { ArrowUp, Check, ChevronRight, Clock, Lock, Plus, X } from 'lucide-react';
import { EraCard } from './UiPrimitives';

export interface PlanItem {
  id: string;
  name: string;
  /** 0 to 1 */
  progress: number;
  finishLabel: string;
  /** Set when the topic cannot be worked on at the moment */
  blockedNote?: string;
  canMoveUp: boolean;
}

interface ResearchPlanCardProps {
  title: string;
  runningLabel: string;
  items: PlanItem[];
  emptyText: string;
  note?: React.ReactNode;
  onMoveUp: (id: string) => void;
  onRemove: (id: string) => void;
  onOpen: (id: string) => void;
}

const iconButton =
  'flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] cursor-pointer active:scale-95 disabled:cursor-default disabled:opacity-30';

export const ProgressBar: React.FC<{ value: number }> = ({ value }) => (
  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
    <div
      style={{ width: `${Math.min(100, Math.round(value * 100))}%` }}
      className="h-full rounded-full bg-[var(--accent-primary)]"
    />
  </div>
);

export const ResearchPlanCard: React.FC<ResearchPlanCardProps> = ({
  title,
  runningLabel,
  items,
  emptyText,
  note,
  onMoveUp,
  onRemove,
  onOpen,
}) => {
  const runningId = items.find((item) => !item.blockedNote)?.id;
  return (
    <EraCard
      title={title}
      variant="accent"
      headerRight={<Clock className="h-4 w-4 text-[var(--accent-text)]" />}
    >
      {items.length === 0 ? (
        <p className="font-ui text-[13px] leading-snug text-[var(--text-secondary)]">{emptyText}</p>
      ) : (
        <ol className="flex flex-col divide-y divide-[var(--border-subtle)]">
          {items.map((item, index) => (
            <li key={item.id} className="flex items-center gap-1.5 py-1.5 first:pt-0 last:pb-0">
              <span className="font-mono-num w-5 shrink-0 text-center text-sm font-bold text-[var(--accent-text)]">
                {index + 1}
              </span>
              <button
                type="button"
                onClick={() => onOpen(item.id)}
                className="min-h-[44px] min-w-0 flex-1 cursor-pointer py-0.5 text-left"
              >
                <span className="font-display block text-[13px] font-bold leading-tight text-[var(--text-primary)] [overflow-wrap:anywhere]">
                  {item.name}
                </span>
                {(item.id === runningId || item.progress > 0) && (
                  <span className="mt-1 block pr-1">
                    <ProgressBar value={item.progress} />
                  </span>
                )}
                <span className="font-ui mt-0.5 block text-xs leading-snug text-[var(--text-secondary)]">
                  {item.blockedNote ??
                    `${item.id === runningId ? `${runningLabel}, ` : ''}${item.finishLabel}`}
                </span>
              </button>
              <button
                type="button"
                aria-label={`${item.name} vorziehen`}
                disabled={!item.canMoveUp}
                onClick={() => onMoveUp(item.id)}
                className={iconButton}
              >
                <ArrowUp className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label={`${item.name} aus dem Plan nehmen`}
                onClick={() => onRemove(item.id)}
                className={iconButton}
              >
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ol>
      )}
      {note && (
        <p className="font-ui mt-2 text-xs leading-snug text-[var(--text-secondary)]">{note}</p>
      )}
    </EraCard>
  );
};

export type TopicStatus = 'done' | 'open' | 'needs' | 'blocked' | 'later';

export interface TreeTopic {
  id: string;
  name: string;
  groupId: string;
  /** What it builds on; every topic has at most one direct predecessor */
  parentId?: string;
  parentName?: string;
  status: TopicStatus;
  detail: string;
}

export interface TreeGroup {
  id: string;
  label: string;
}

interface ResearchTreeProps {
  groups: TreeGroup[];
  topics: TreeTopic[];
  plan: string[];
  onAdd: (id: string) => void;
  onOpen: (id: string) => void;
  footer?: (groupId: string) => React.ReactNode;
}

const STATUS_STYLE: Record<TopicStatus, string> = {
  done: 'border-[var(--status-green-border)] bg-[var(--status-green-bg)]',
  open: 'border-[var(--accent-primary)] bg-[var(--bg-elevated)]',
  needs: 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]',
  blocked: 'border-[var(--status-red-border)] bg-[var(--status-red-bg)]',
  later: 'border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)]',
};

interface TreeBranchProps extends Omit<ResearchTreeProps, 'groups' | 'footer'> {
  siblings: TreeTopic[];
  nested?: boolean;
}

const TreeBranch: React.FC<TreeBranchProps> = ({ siblings, nested, ...props }) => {
  const { topics, plan, onAdd, onOpen } = props;
  return (
    <ul className={nested ? 'ml-2.5 mt-1.5 flex flex-col gap-1.5' : 'flex flex-col gap-2.5'}>
      {siblings.map((topic, index) => {
        const children = topics.filter((t) => t.parentId === topic.id);
        const position = plan.indexOf(topic.id);
        const foreignParent =
          topic.parentName && !topics.some((t) => t.id === topic.parentId) && topic.status !== 'done';
        return (
          <li key={topic.id} className={nested ? 'relative pl-3.5' : undefined}>
            {nested && (
              <>
                {/* The line runs on to the next sibling and bends into this topic */}
                <span
                  className={`absolute left-0 top-[-6px] w-0.5 bg-[var(--border-primary)] ${
                    index === siblings.length - 1 ? 'h-[34px]' : 'bottom-0'
                  }`}
                />
                <span className="absolute left-0 top-[28px] h-0.5 w-3.5 bg-[var(--border-primary)]" />
              </>
            )}
            <div
              className={`flex items-stretch overflow-hidden rounded-[var(--radius-control)] border-2 ${
                position >= 0
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                  : STATUS_STYLE[topic.status]
              }`}
            >
              <button
                type="button"
                onClick={() => onOpen(topic.id)}
                className="flex min-h-[54px] min-w-0 flex-1 cursor-pointer items-center gap-1.5 px-2.5 py-1.5 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="font-display block text-[13px] font-bold leading-tight text-[var(--text-primary)] [overflow-wrap:anywhere]">
                    {topic.name}
                  </span>
                  <span className="font-ui mt-0.5 block text-xs leading-snug text-[var(--text-secondary)]">
                    {topic.detail}
                    {foreignParent ? ` · braucht ${topic.parentName}` : ''}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
              </button>
              <span className="flex w-12 shrink-0 items-center justify-center border-l border-[var(--border-subtle)]">
                {topic.status === 'done' ? (
                  <Check aria-label="Fertig" className="h-5 w-5 text-[var(--status-green-text)]" />
                ) : position >= 0 ? (
                  <span
                    aria-label={`Platz ${position + 1} im Plan`}
                    className="font-mono-num flex h-7 w-7 items-center justify-center rounded-full bg-[var(--accent-primary)] text-sm font-bold text-[var(--text-on-accent)]"
                  >
                    {position + 1}
                  </span>
                ) : topic.status === 'later' ? (
                  <Lock aria-label="Noch nicht verfügbar" className="h-4 w-4 text-[var(--text-muted)]" />
                ) : (
                  <button
                    type="button"
                    aria-label={`${topic.name} in die Warteschlange`}
                    onClick={() => onAdd(topic.id)}
                    className="flex h-full w-full cursor-pointer items-center justify-center text-[var(--accent-text)] active:scale-95"
                  >
                    <Plus className="h-5 w-5" />
                  </button>
                )}
              </span>
            </div>
            {children.length > 0 && <TreeBranch {...props} siblings={children} nested />}
          </li>
        );
      })}
    </ul>
  );
};

/** A tree that grows downwards: what builds on a topic is indented below it */
export const ResearchTree: React.FC<ResearchTreeProps> = ({
  groups,
  topics,
  plan,
  onAdd,
  onOpen,
  footer,
}) => {
  const countOpen = (groupId: string) =>
    topics.filter((t) => t.groupId === groupId && t.status === 'open' && !plan.includes(t.id)).length;
  const [groupId, setGroupId] = useState(
    () => (groups.find((g) => countOpen(g.id) > 0) ?? groups[0]).id
  );
  const groupTopics = topics.filter((t) => t.groupId === groupId);
  const roots = groupTopics.filter((t) => !groupTopics.some((p) => p.id === t.parentId));

  return (
    <EraCard>
      <div className="mb-3 flex flex-wrap gap-1.5" role="tablist">
        {groups.map((group) => {
          const open = countOpen(group.id);
          const active = group.id === groupId;
          return (
            <button
              key={group.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setGroupId(group.id)}
              className={`font-ui flex min-h-[44px] flex-auto cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-control)] border px-2.5 text-[13px] font-bold ${
                active
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
              }`}
            >
              {group.label}
              {open > 0 && (
                <span
                  aria-label={`${open} verfügbar`}
                  className="font-mono-num rounded-full border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-1.5 text-xs font-bold text-[var(--status-green-text)]"
                >
                  {open}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {roots.length > 0 ? (
        <TreeBranch topics={groupTopics} plan={plan} onAdd={onAdd} onOpen={onOpen} siblings={roots} />
      ) : (
        <p className="font-ui text-[13px] text-[var(--text-secondary)]">
          In diesem Bereich gibt es noch nichts zu erforschen.
        </p>
      )}
      {footer?.(groupId)}
    </EraCard>
  );
};
