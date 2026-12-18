import type { Card, Rank, Suit } from './types';

export const SUITS: readonly Suit[] = ['spades', 'clubs', 'diamonds', 'hearts'];

export const RANKS: readonly Rank[] = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

/** Игра один на один: человек против ИИ. */
export const PLAYERS_COUNT = 2;
export const HAND_SIZE = 4;

/** Полная колода: 36 карт (9 рангов × 4 масти). */
export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ id: `${suit}-${rank}`, suit, rank });
    }
  }
  return deck;
}

/**
 * Детерминированный PRNG (mulberry32): один и тот же seed
 * всегда даёт одну и ту же последовательность. Нужен для тестов;
 * в проде seed = Date.now().
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Фишер–Йетес. Не мутирует исходный массив, возвращает новую копию. */
export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

export interface Deal {
  readonly hands: Card[][];
  readonly deck: Card[];
}

/** Раздача по кругу: по `perPlayer` карт каждому, остаток — колода (резерв). */
export function dealCards(
  deck: readonly Card[],
  playersCount: number = PLAYERS_COUNT,
  perPlayer: number = HAND_SIZE,
): Deal {
  const hands: Card[][] = Array.from({ length: playersCount }, () => []);
  let cursor = 0;
  for (let round = 0; round < perPlayer; round += 1) {
    for (let p = 0; p < playersCount; p += 1) {
      hands[p].push(deck[cursor]);
      cursor += 1;
    }
  }
  return { hands, deck: deck.slice(cursor) };
}
