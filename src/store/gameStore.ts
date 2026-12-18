import { create } from 'zustand';
import { createInitialState, gameReducer } from '../game/engine';
import type { GameAction, GameState } from '../game/types';

/**
 * Zustand-стор — тонкая обёртка над чистой машиной состояний (engine.ts).
 * Все изменения состояния проходят только через gameReducer: стор не
 * содержит игровой логики, лишь хранит GameState и рассылает действия.
 *
 * Почему Zustand, а не Redux Toolkit: для одного стора с простыми
 * действиями RTK добавляет много бойлерплейта (slice, dispatch, hooks),
 * а Zustand даёт компактный API без него и весит меньше.
 */

export interface GameStore {
  game: GameState;
  muted: boolean;
  resultDismissed: boolean;
  dispatch: (action: GameAction) => void;
  newGame: (seed?: number) => void;
  toggleMuted: () => void;
  dismissResult: () => void;
}

export const useGameStore = create<GameStore>((set) => ({
  game: createInitialState(),
  muted: false,
  resultDismissed: false,

  dispatch: (action) =>
    set((state) => ({ game: gameReducer(state.game, action) })),

  newGame: (seed) =>
    set({
      game: createInitialState(seed ?? Date.now()),
      resultDismissed: false,
    }),

  toggleMuted: () => set((state) => ({ muted: !state.muted })),

  dismissResult: () => set({ resultDismissed: true }),
}));
