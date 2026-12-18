import { createInitialState, gameReducer } from '../engine';
import type { Card, GameAction, GameState, Player, Rank, Suit } from '../types';

/** Тестовая карта с предсказуемым id. */
export function card(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

export interface SetupOptions {
  /** Руки игроков: hands[i] — карты игрока i. */
  hands?: Card[][];
  deck?: Card[];
  active?: number;
  /** Пред-set сундучков по рангам: chests[0] = ['7'] и т.п. */
  chests?: Partial<Record<number, readonly Rank[]>>;
  known?: GameState['known'];
  staleTurns?: number;
  /** «Вакуум» рангов по игрокам: players[i] точно без карт этих рангов. */
  voids?: readonly (readonly Rank[])[];
  /** Игроки, чьи провальные вопросы повлекли добор из колоды. */
  guessDraws?: readonly number[];
}

/**
 * Собирает GameState с заданными руками/колодой для точечных проверок правил.
 * База берётся из createInitialState, затем все значимые поля переопределяются.
 */
export function makeState(options: SetupOptions = {}): GameState {
  const base = createInitialState(999);
  const players: Player[] = base.players.map((p, i) => ({
    ...p,
    hand: options.hands?.[i] ?? [],
    chests: (options.chests?.[i] ?? []).map((rank) => ({ rank, cards: [] })),
  }));
  return {
    ...base,
    players,
    deck: options.deck ?? [],
    active: options.active ?? 0,
    phase: 'choose-rank',
    interrogation: null,
    known: options.known ?? {},
    log: [],
    logSeq: 0,
    staleTurns: options.staleTurns ?? 0,
    turnCount: 0,
    lastAsked: null,
    guessDraws: options.guessDraws ?? [],
    voids: options.voids ?? base.voids,
    lastCapture: null,
    result: null,
  };
}

/** Прогоняет список действий через редьюсер подряд. */
export function applyAll(state: GameState, actions: readonly GameAction[]): GameState {
  return actions.reduce((acc, action) => gameReducer(acc, action), state);
}
