import { describe, expect, it } from 'vitest';
import { createInitialState, gameReducer } from '../engine';
import { pendingAIAction } from '../ai';
import { allowedRanks } from '../rules';
import type { GameAction, GameState } from '../types';

/** Автоответ человека — точная копия логики useAutoAnswer. */
function autoAnswer(state: GameState): GameAction | null {
  if (state.phase !== 'await-presence' || state.interrogation === null) return null;
  if (state.interrogation.responder !== 0) return null;
  const has = state.players[0].hand.some((card) => card.rank === state.interrogation?.rank);
  return { type: 'ANSWER_PRESENCE', has };
}

/** Клик человека по первой разрешённой карте. */
function humanAsk(state: GameState): GameAction | null {
  if (state.phase !== 'choose-rank' || !state.players[state.active].isHuman) return null;
  const ranks = allowedRanks(state, 0);
  if (ranks.length === 0) return null;
  return { type: 'ASK_PRESENCE', rank: ranks[0] };
}

describe('симуляция полного цикла партии', () => {
  it('200 партий завершаются; ни одно действие не оказывается no-op', () => {
    const problems: string[] = [];
    for (let seed = 1; seed <= 200; seed += 1) {
      let state = createInitialState(seed);
      let steps = 0;
      while (state.phase !== 'finished' && steps < 2000) {
        const action =
          pendingAIAction(state) ?? autoAnswer(state) ?? humanAsk(state);
        if (action === null) {
          problems.push(`seed ${seed}: deadlock на шаге ${steps}, phase=${state.phase}, active=${state.active}`);
          break;
        }
        const next = gameReducer(state, action);
        if (next === state) {
          problems.push(
            `seed ${seed}: NOOP на шаге ${steps}, action=${JSON.stringify(action)}, phase=${state.phase}, active=${state.active}, handAI=${state.players[1].hand.length}`,
          );
          break;
        }
        state = next;
        steps += 1;
      }
      if (steps >= 2000) problems.push(`seed ${seed}: слишком длинная партия`);
      if (state.phase !== 'finished' && problems.length > 5) break;
    }
    if (problems.length > 0) {
      console.error(problems.slice(0, 6).join('\n'));
    }
    expect(problems).toEqual([]);
  });
});