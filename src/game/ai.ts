import { RANKS } from './deck';
import { allowedRanks, countOfRank, provablyEmpty, questionTarget } from './rules';
import type { GameAction, GameState, Rank } from './types';

/**
 * Стратегия ИИ.
 *
 * Ответы — всегда честные (на основе своей руки).
 * Вопросы — с приоритетами (бесполезные отсеиваются заранее):
 *  0) ранги, у которых цели точно нет карт (provablyEmpty), не спрашиваются:
 *     ответ на такой вопрос известен заранее и ведёт лишь к добору;
 *  1) достоинство, которым можно «добить» сундучок: своих карт + известных
 *     карт оппонента ровно на 4 (после забора соберётся полный набор);
 *  2) достоинство, карты которого известны у оппонента;
 *  3) достоинство, которых у ИИ больше всего.
 *
 * Упрощение: память о раскрытых картах общая для всех ИИ (в реальной игре
 * знания были бы у каждого игрока свои). Это принято сознательно — см. README.
 */

export function chooseAIQuestion(state: GameState, aiIndex: number): Rank {
  const allowed = allowedRanks(state, aiIndex);
  if (allowed.length === 0) return RANKS[0];

  const target = questionTarget(state);
  const hand = state.players[aiIndex].hand;

  // Бесполезные вопросы (цель точно без карт ранга — ответ заведомо «нет»)
  // отсеиваются. Если бесполезны все разрешённые ранги, любой вопрос работает
  // как добор с переходом хода — тогда берём первый из разрешённых.
  const useful = allowed.filter((rank) => !provablyEmpty(state, aiIndex, target, rank));
  const candidates = useful.length > 0 ? useful : allowed;

  let best = candidates[0];
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const rank of candidates) {
    const own = countOfRank(hand, rank);
    let atTarget = 0;
    let elsewhere = 0;
    for (const info of Object.values(state.known)) {
      if (info.rank !== rank || info.holder === aiIndex) continue;
      if (info.holder === target) atTarget += 1;
      else elsewhere += 1;
    }
    const completable = own + atTarget + elsewhere >= 4;
    const score = own * 10 + atTarget * 6 + elsewhere * 3 + (completable ? 25 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = rank;
    }
  }
  return best;
}

/** Честный ответ «есть ли карты достоинства X». */
export function aiAnswerPresence(state: GameState, playerIndex: number, rank: Rank): boolean {
  return countOfRank(state.players[playerIndex].hand, rank) > 0;
}

/**
 * Какое действие должен выполнить ИИ прямо сейчас.
 * Возвращает null, если сейчас ход человека или партия окончена.
 * Используется хуком useAITurn для хода ИИ с задержкой.
 */
export function pendingAIAction(state: GameState): GameAction | null {
  switch (state.phase) {
    case 'choose-rank': {
      const actor = state.active;
      if (state.players[actor].isHuman) return null;
      return { type: 'ASK_PRESENCE', rank: chooseAIQuestion(state, actor) };
    }
    case 'await-presence': {
      if (state.interrogation === null) return null;
      const responder = state.interrogation.responder;
      if (state.players[responder].isHuman) return null;
      return {
        type: 'ANSWER_PRESENCE',
        has: aiAnswerPresence(state, responder, state.interrogation.rank),
      };
    }
    case 'finished':
      return null;
  }
}
