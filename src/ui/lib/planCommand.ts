import type { PlayerCommand } from '../../engine/types/commands';
import { useGameStore } from '../../store/useGameStore';

type CommandOf<T extends PlayerCommand['type']> = Extract<PlayerCommand, { type: T }>;

/** The planned order of a kind that can only be given once per quarter */
export function findPlanned<T extends PlayerCommand['type']>(
  commands: PlayerCommand[],
  type: T
): CommandOf<T> | undefined {
  return commands.find((c): c is CommandOf<T> => c.type === type);
}

/** Replaces the planned order of the same kind; null only takes it back */
export function planCommand<T extends PlayerCommand['type']>(
  type: T,
  next: CommandOf<T> | null
): void {
  useGameStore.getState().replaceCommands([type], next);
}
