import { describe, expect, it } from 'vitest';
import { createDeck, dealCards, mulberry32, shuffle, RANKS, SUITS } from '../deck';

describe('createDeck', () => {
  it('содержит 36 карт', () => {
    expect(createDeck()).toHaveLength(36);
  });

  it('id карт уникальны', () => {
    const ids = createDeck().map((card) => card.id);
    expect(new Set(ids).size).toBe(36);
  });

  it('каждая пара масти и достоинства встречается ровно один раз', () => {
    const deck = createDeck();
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        const matching = deck.filter((card) => card.suit === suit && card.rank === rank);
        expect(matching).toHaveLength(1);
        expect(matching[0].id).toBe(`${suit}-${rank}`);
      }
    }
  });
});

describe('shuffle', () => {
  it('детерминирован: один seed — один порядок', () => {
    const deck = createDeck();
    expect(shuffle(deck, mulberry32(42))).toEqual(shuffle(deck, mulberry32(42)));
  });

  it('разные seed дают разные порядки', () => {
    const deck = createDeck();
    expect(shuffle(deck, mulberry32(1))).not.toEqual(shuffle(deck, mulberry32(2)));
  });

  it('не мутирует исходный массив', () => {
    const deck = createDeck();
    const snapshot = deck.map((card) => card.id);
    shuffle(deck, mulberry32(5));
    expect(deck.map((card) => card.id)).toEqual(snapshot);
  });

  it('сохраняет состав колоды', () => {
    const shuffled = shuffle(createDeck(), mulberry32(7));
    const byId = (ids: readonly string[]) => [...ids].sort().join(',');
    expect(byId(shuffled.map((card) => card.id))).toEqual(
      byId(createDeck().map((card) => card.id)),
    );
  });
});

describe('dealCards', () => {
  it('раздаёт по 4 карты каждому (1×1), остаток — колода', () => {
    const deal = dealCards(createDeck());
    expect(deal.hands).toHaveLength(2);
    for (const hand of deal.hands) expect(hand).toHaveLength(4);
    expect(deal.deck).toHaveLength(28);
  });

  it('раздача идёт по кругу: игрок получает карты через одного', () => {
    const synthetic = Array.from({ length: 16 }, (_, i) => ({
      id: `c${i}`,
      suit: 'spades' as const,
      rank: '6' as const,
    }));
    const deal = dealCards(synthetic);
    // Первый круг: c0, c1 — по одной каждому; второй: c2, c3 и т.д.
    expect(deal.hands[0].map((card) => card.id)).toEqual(['c0', 'c2', 'c4', 'c6']);
    expect(deal.hands[1].map((card) => card.id)).toEqual(['c1', 'c3', 'c5', 'c7']);
    expect(deal.deck.map((card) => card.id)).toHaveLength(8);
  });

  it('механизм round-robin универсален (проверка на 4 игрока)', () => {
    const synthetic = Array.from({ length: 16 }, (_, i) => ({
      id: `c${i}`,
      suit: 'spades' as const,
      rank: '6' as const,
    }));
    const deal = dealCards(synthetic, 4, 4);
    expect(deal.hands[0].map((card) => card.id)).toEqual(['c0', 'c4', 'c8', 'c12']);
    expect(deal.hands[3].map((card) => card.id)).toEqual(['c3', 'c7', 'c11', 'c15']);
    // Все 16 карт розданы — колода пуста.
    expect(deal.deck).toHaveLength(0);
  });
});
