import { useEffect, useMemo, useRef, useState } from 'react';
import type { ModelSalesForecast } from '../../engine/modules/forecast';
import type { PlayerCommand } from '../../engine/types/commands';
import type { GameState } from '../../engine/types/gameState';
import { simWorkerClient } from '../../worker/client';

/** Wait until the player stops typing or dragging before the quarter is played through */
const DEBOUNCE_MS = 350;

export interface ModelForecastState {
  forecast: ModelSalesForecast | null;
  failed: boolean;
  isStale: boolean;
}

/** Sales forecast for the coming quarter, refreshed whenever the planned orders change */
export function useModelForecast(
  gameState: GameState,
  commands: PlayerCommand[],
  modelId: string,
  priceFactors: number[]
): ModelForecastState {
  const [forecast, setForecast] = useState<ModelSalesForecast | null>(null);
  const [failed, setFailed] = useState(false);
  const [isStale, setIsStale] = useState(true);
  const requestRef = useRef(0);
  const commandsKey = useMemo(() => JSON.stringify(commands), [commands]);
  const factorsKey = priceFactors.join(',');

  useEffect(() => {
    const requestNo = ++requestRef.current;
    setIsStale(true);
    const timer = window.setTimeout(() => {
      simWorkerClient
        .forecastModelSales({
          state: gameState,
          commands: JSON.parse(commandsKey) as PlayerCommand[],
          modelId,
          priceFactors: factorsKey.split(',').map(Number),
        })
        .then((result) => {
          if (requestRef.current !== requestNo) return;
          setForecast(result);
          setFailed(false);
          setIsStale(false);
        })
        .catch(() => {
          if (requestRef.current === requestNo) setFailed(true);
        });
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [gameState, commandsKey, modelId, factorsKey]);

  return { forecast, failed, isStale };
}
