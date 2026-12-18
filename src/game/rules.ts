import { PLAYERS_COUNT, RANKS } from './deck';
import type { Card, Chest, GameState, Player, Rank } from './types';

/** Карты заданного достоинства в руке (в порядке руки). */
export function cardsOfRank(hand: readonly Card[], rank: Rank): Card[] {
  return hand.filter((card) => card.rank === rank);
}

export function countOfRank(hand: readonly Card[], rank: Rank): number {
  let count = 0;
  for (const card of hand) {
    if (card.rank === rank) count += 1;
  }
  return count;
}

/** Удаляет карты по id. Возвращает [оставшаяся рука, удалённые карты]. */
export function removeCards(hand: readonly Card[], ids: readonly string[]): [Card[], Card[]] {
  const idSet = new Set(ids);
  const removed: Card[] = [];
  const rest: Card[] = [];
  for (const card of hand) {
    if (idSet.has(card.id)) removed.push(card);
    else rest.push(card);
  }
  return [rest, removed];
}

/**
 * «Сундучки»: каждая полная группа из 4 карт одного достоинства
 * автоматически уходит в сундук. Остаток руки сортируется по рангам.
 */
export function formChests(player: Player): { player: Player; formed: Chest[] } {
  const byRank = new Map<Rank, Card[]>();
  for (const card of player.hand) {
    const list = byRank.get(card.rank) ?? [];
    list.push(card);
    byRank.set(card.rank, list);
  }

  const formed: Chest[] = [];
  const remaining: Card[] = [];
  for (const [rank, cards] of byRank) {
    if (cards.length >= 4) {
      formed.push({ rank, cards: cards.slice(0, 4) });
      remaining.push(...cards.slice(4));
    } else {
      remaining.push(...cards);
    }
  }

  if (formed.length === 0) return { player, formed };

  const order = new Map(RANKS.map((rank, index) => [rank, index] as const));
  remaining.sort((a, b) => (order.get(a.rank) ?? 0) - (order.get(b.rank) ?? 0));

  return {
    player: { ...player, hand: remaining, chests: [...player.chests, ...formed] },
    formed,
  };
}

/** Индексы игроков с максимальным числом сундучков (возможна ничья). */
export function winnerIds(players: readonly Player[]): number[] {
  let max = -1;
  const winners: number[] = [];
  players.forEach((player, index) => {
    const count = player.chests.length;
    if (count > max) {
      max = count;
      winners.length = 0;
      winners.push(index);
    } else if (count === max) {
      winners.push(index);
    }
  });
  return winners;
}

/**
 * Достоинства, о которых игрок вправе спрашивать:
 * свои ранги + ранги ранее раскрытых карт (память «known»).
 * Спросить о чём-то полностью неизвестном правило не разрешает.
 */
export function allowedRanks(state: GameState, playerIndex: number): Rank[] {
  const allowed = new Set<Rank>();
  for (const card of state.players[playerIndex].hand) allowed.add(card.rank);
  for (const info of Object.values(state.known)) allowed.add(info.rank);
  return RANKS.filter((rank) => allowed.has(rank));
}

/**
 * Точно ли у цели нет карт данного достоинства — ответ на вопрос «есть ли у
 * тебя X?» заведомо «нет», и такой вопрос бесполезен (только добор и переход
 * хода). Достоверные признаки:
 *  - игрок ранее передал все карты ранга X и с тех пор не мог их вернуть
 *    (отметка «вакуума» в state.voids);
 *  - все 4 копии X уже вне руки цели: в сундучках или в руке спрашивающего
 *    (в колоде и у цели карт ранга X быть уже не может).
 */
export function provablyEmpty(
  state: GameState,
  asker: number,
  target: number,
  rank: Rank,
): boolean {
  if (state.voids[target].includes(rank)) return true;
  const own = countOfRank(state.players[asker].hand, rank);
  const inChests =
    4 *
    (state.players[asker].chests.filter((chest) => chest.rank === rank).length +
      state.players[target].chests.filter((chest) => chest.rank === rank).length);
  return own + inChests >= 4;
}

/**
 * Кому сейчас адресзуется вопрос.
 * В игре один на один это всегда оппонент активного игрока: «цепочка»
 * после удачного забора цель не меняет — опрашивающий продолжает
 * спрашивать оппонента, пока заборы удаются.
 */
export function questionTarget(state: GameState): number {
  return (state.active + 1) % PLAYERS_COUNT;
}
