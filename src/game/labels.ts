import type { Rank, Suit } from './types';

/** Человеческие обозначения рангов (валет/дама/король/туз). */
export const RANK_LABELS: Record<Rank, string> = {
  '6': '6',
  '7': '7',
  '8': '8',
  '9': '9',
  '10': '10',
  J: 'В',
  Q: 'Д',
  K: 'К',
  A: 'Т',
};

export const SUIT_SYMBOLS: Record<Suit, string> = {
  spades: '♠',
  clubs: '♣',
  diamonds: '♦',
  hearts: '♥',
};

export const SUIT_NAMES: Record<Suit, string> = {
  spades: 'пики',
  clubs: 'трефы',
  diamonds: 'бубны',
  hearts: 'черви',
};

/** Короткая запись карты, например «7♠». */
export function cardLabel(suit: Suit, rank: Rank): string {
  return `${RANK_LABELS[rank]}${SUIT_SYMBOLS[suit]}`;
}

export function suitIsRed(suit: Suit): boolean {
  return suit === 'diamonds' || suit === 'hearts';
}

/** Склонение слова «сундучок»: 1 сундучок, 2 сундучка, 5 сундучков. */
export function chestsWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'сундучок';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'сундучка';
  return 'сундучков';
}
