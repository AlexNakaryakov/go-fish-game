import { createDeck, dealCards, mulberry32, shuffle, PLAYERS_COUNT, HAND_SIZE } from './deck';
import { cardLabel, RANK_LABELS } from './labels';
import {
  allowedRanks,
  cardsOfRank,
  countOfRank,
  formChests,
  questionTarget,
  removeCards,
  winnerIds,
} from './rules';
import type { Card, GameAction, GameState, LogKind, Player, Rank } from './types';

/**
 * Игровая машина состояний. Все переходы — чистые функции от GameState:
 * никаких мутаций, никаких зависимостей от React. UI и ИИ лишь шлют действия.
 */

const PLAYER_NAMES = ['Вы', 'Борис'] as const;

/**
 * Сколько ходов подряд без движения карт считается тупиком.
 * Срабатывает только при пустой колоде: 8 ходов = два полного круга,
 * за который ни один игрок не смог ни добрать, ни забрать карты.
 */
const STALE_LIMIT = 8;

/** Защита от бесконечных циклов в авто-ходах (добор/пропуск без карт). */
const MAX_AUTO_TURNS = 40;

function log(state: GameState, kind: LogKind, text: string): GameState {
  return {
    ...state,
    log: [...state.log, { id: state.logSeq, kind, text }],
    logSeq: state.logSeq + 1,
  };
}

function replacePlayer(state: GameState, index: number, player: Player): GameState {
  return {
    ...state,
    players: state.players.map((p, i) => (i === index ? player : p)),
  };
}

/** Начальное состояние партии: тасовка с seed, раздача по 4 карты по кругу. */
export function createInitialState(seed: number = Date.now()): GameState {
  const rng = mulberry32(seed);
  const shuffled = shuffle(createDeck(), rng);
  const deal = dealCards(shuffled);
  const players: Player[] = deal.hands.map((hand, i) => ({
    id: i,
    name: PLAYER_NAMES[i] ?? `Игрок ${i + 1}`,
    isHuman: i === 0,
    hand,
    chests: [],
  }));

  let state: GameState = {
    seed,
    players,
    deck: deal.deck,
    active: 0,
    phase: 'choose-rank',
    interrogation: null,
    known: {},
    log: [],
    logSeq: 0,
    staleTurns: 0,
    turnCount: 0,
    lastAsked: null,
    guessDraws: [],
    voids: deal.hands.map(() => [] as readonly Rank[]),
    lastCapture: null,
    result: null,
  };
  state = log(
    state,
    'info',
    `Игра началась: роздано по ${HAND_SIZE} карты, в колоде ${state.deck.length} карт.`,
  );
  return ensureActiveCanAct(state);
}

/**
 * Выдаёт карты игроку в руку и тут же проверяет сундучки.
 * Карты, ушедшие в сундук, удаляются из памяти «known» (их уже не существует в игре).
 */
function giveCards(state: GameState, playerIndex: number, cards: readonly Card[]): GameState {
  const player = state.players[playerIndex];
  const merged: Player = { ...player, hand: [...player.hand, ...cards] };
  const { player: chested, formed } = formChests(merged);
  // Полученные карты снимают «вакуум» соответствующих достоинств: теперь
  // карты этого ранга у игрока есть, вопрос о них больше не заведомо провальный.
  const voids = state.voids.map((list, i) =>
    i === playerIndex ? list.filter((rank) => !cards.some((card) => card.rank === rank)) : list,
  );
  let next: GameState = { ...replacePlayer(state, playerIndex, chested), voids, staleTurns: 0 };

  if (formed.length > 0) {
    const known = { ...next.known };
    for (const chest of formed) {
      for (const card of chest.cards) delete known[card.id];
      next = log(
        next,
        'chest',
        player.isHuman
          ? `Вы собрали сундучок достоинства ${RANK_LABELS[chest.rank]}!`
          : `${player.name}: сундучок достоинства ${RANK_LABELS[chest.rank]} собран!`,
      );
    }
    next = { ...next, known };
  }
  return next;
}

/**
 * Авто-ходы: если у активного игрока нет карт, он берёт из колоды (если она
 * не пуста) и уступает ход; если колода пуста — просто пропускает ход.
 * Цикл крутится, пока у активного есть карты или партия не закончилась.
 */
function ensureActiveCanAct(state: GameState): GameState {
  let current = state;
  let guard = 0;
  while (
    current.phase !== 'finished' &&
    current.players[current.active].hand.length === 0 &&
    guard < MAX_AUTO_TURNS
  ) {
    // Все карты в сундучках и колода пуста — дальше были бы лишь пустые проходы.
    if (current.deck.length === 0 && current.players.every((player) => player.hand.length === 0)) {
      break;
    }
    guard += 1;
    const actor = current.active;
    const actorPlayer = current.players[actor];
    if (current.deck.length > 0) {
      const [card, ...rest] = current.deck;
      current = log(
        { ...current, deck: rest },
        'draw',
        actorPlayer.isHuman
          ? 'Вы берёте карту из колоды (карт на руках нет).'
          : `${actorPlayer.name} берёт карту из колоды (карт на руках нет).`,
      );
      current = giveCards(current, actor, [card]);
    } else {
      current = log(
        { ...current, staleTurns: current.staleTurns + 1 },
        'pass',
        actorPlayer.isHuman
          ? 'Вы пропускаете ход: нет карт, колода пуста.'
          : `${actorPlayer.name} пропускает ход: нет карт, колода пуста.`,
      );
    }
    current = {
      ...current,
      active: (actor + 1) % PLAYERS_COUNT,
      lastAsked: null,
      turnCount: current.turnCount + 1,
    };
  }
  return checkGameOver(current);
}

/**
 * Куда уходит ход после провала вопроса («дальше»):
 * в игре один на один «дальше» — это опрашиваемый, он и получает ход.
 */
function nextActiveAfterFail(target: number): number {
  return PLAYERS_COUNT === 2 ? target : (target + 1) % PLAYERS_COUNT;
}

/**
 * Провал вопроса («нет», опрашиваемый без карт):
 * активный берёт карту из колоды (если колода не пуста), затем ход
 * переходит дальше (в 1×1 — опрашиваемому).
 */
function failQuestion(state: GameState, reason: 'no' | 'zero' | 'no-cards'): GameState {
  const asker = state.interrogation?.asker ?? state.active;
  const target = state.lastAsked ?? (state.active + 1) % PLAYERS_COUNT;

  let next: GameState = { ...state, interrogation: null, phase: 'choose-rank', lastAsked: null };

  if (next.deck.length > 0) {
    const [card, ...rest] = next.deck;
    // Провальный вопрос — ошибочное предположение: запоминаем, кто его
    // сделал, чтобы озвучка «берите карту» прозвучала ответом на него.
    next = {
      ...next,
      deck: rest,
      staleTurns: 0,
      turnCount: next.turnCount + 1,
      guessDraws: [...next.guessDraws, asker],
    };
    next = log(
      next,
      'draw',
      next.players[asker].isHuman
        ? 'Вы берёте карту из колоды.'
        : `${next.players[asker].name} берёт карту из колоды.`,
    );
    next = giveCards(next, asker, [card]);
  } else {
    next = { ...next, staleTurns: next.staleTurns + 1, turnCount: next.turnCount + 1 };
    next = log(next, 'pass', 'Колода пуста — карта не добирается.');
  }

  next = log(
    next,
    'info',
    reason === 'no-cards'
      ? `${next.players[target].name}: нет карт — опрашивать некого. Ход переходит дальше.`
      : 'Ход переходит дальше.',
  );
  next = { ...next, active: nextActiveAfterFail(target) };
  return ensureActiveCanAct(next);
}

/** Шаг 1: вопрос о наличии («Есть ли у тебя карты достоинства X?»). */
function askPresence(state: GameState, rank: Rank): GameState {
  if (state.phase !== 'choose-rank' || state.result !== null) return state;

  const asker = state.active;
  const target = questionTarget(state);

  // Валидация: спросить можно только о «разрешённом» достоинстве.
  if (!allowedRanks(state, asker).includes(rank)) return state;

  // У опрашиваемого нет карт — некого спрашивать: добор и переход хода.
  if (state.players[target].hand.length === 0) {
    return failQuestion({ ...state, lastAsked: target }, 'no-cards');
  }

  let next: GameState = {
    ...state,
    phase: 'await-presence',
    interrogation: { asker, responder: target, rank },
    lastAsked: target,
  };
  const questionText = `«Есть ли у тебя карты достоинства ${RANK_LABELS[rank]}?»`;
  next = log(
    next,
    'question',
    state.players[asker].isHuman
      ? `Вы спрашиваете ${state.players[target].name}: ${questionText}`
      : `${state.players[asker].name} спрашивает ${state.players[target].name}: ${questionText}`,
  );
  return next;
}

/**
 * Ответ на вопрос о наличии. «Нет» — добор и переход хода.
 * «Да» — сразу забираем все карты этого достоинства у отвечающего;
 * опрашивающий сохраняет ход и снова спрашивает оппонента.
 */
function answerPresence(state: GameState, has: boolean): GameState {
  if (state.phase !== 'await-presence' || state.interrogation === null) return state;

  const { asker, responder, rank } = state.interrogation;
  const responderPlayer = state.players[responder];
  const actual = countOfRank(responderPlayer.hand, rank) > 0;

  let current = state;
  // Честность: при расхождении засчитывается фактический ответ.
  if (has !== actual) {
    current = log(
      current,
      'info',
      `Заявлено «${has ? 'да' : 'нет'}», но по руке — «${actual ? 'да' : 'нет'}». Засчитывается честный ответ.`,
    );
  }

  if (!actual) {
    const failed = log(current, 'answer', `${responderPlayer.name}: «Нет».`);
    return failQuestion(failed, 'no');
  }

  // «Да»: забираем все карты этого достоинства у отвечающего.
  const owned = cardsOfRank(responderPlayer.hand, rank);
  const [restHand, taken] = removeCards(
    responderPlayer.hand,
    owned.map((card) => card.id),
  );
  current = replacePlayer(current, responder, { ...responderPlayer, hand: restHand });
  // Опрашиваемый передал все карты ранга — у него точно нет карт этого ранга
  // (отметка «вакуума»: повторный вопрос об этом ранге был бы заведомо провальным).
  const voids = current.voids.map((list, i) =>
    i === responder && !list.includes(rank) ? [...list, rank] : list,
  );
  current = { ...current, voids };

  const takenText = taken.map((card) => cardLabel(card.suit, card.rank)).join(', ');
  current = log(current, 'answer', `${responderPlayer.name}: «Да, есть».`);
  current = log(
    current,
    'capture',
    current.players[asker].isHuman
      ? `Вы забираете ${takenText} у ${responderPlayer.name}.`
      : `${current.players[asker].name} забирает ${takenText} у ${responderPlayer.name}.`,
  );

  const known = { ...current.known };
  for (const card of taken) known[card.id] = { rank, holder: asker };
  current = { ...current, known };

  current = giveCards(current, asker, taken);
  current = {
    ...current,
    lastCapture: { from: responder, rank, cardIds: taken.map((card) => card.id) },
    interrogation: null,
    phase: 'choose-rank',
    lastAsked: responder,
  };
  return ensureActiveCanAct(current);
}

/**
 * Конец партии: колода пуста и (все карты разобраны по рукам/сундукам —
 * руки пусты — или наступил тупик из STALE_LIMIT ходов без движения карт).
 */
function checkGameOver(state: GameState): GameState {
  if (state.phase === 'finished') return state;
  const deckEmpty = state.deck.length === 0;
  const allHandsEmpty = state.players.every((player) => player.hand.length === 0);
  if (!deckEmpty || (!allHandsEmpty && state.staleTurns < STALE_LIMIT)) return state;

  const winners = winnerIds(state.players);
  const tie = winners.length > 1;
  const summary = state.players
    .map((player) => `${player.name}: ${player.chests.length}`)
    .join(', ');

  let next: GameState = {
    ...state,
    phase: 'finished',
    interrogation: null,
    lastAsked: null,
    result: { winnerIds: winners, tie },
  };
  next = log(
    next,
    'finish',
    `Игра окончена. Сундучки — ${summary}.${tie ? ' Ничья!' : ` Победитель: ${state.players[winners[0]].name}!`}`,
  );
  return next;
}

/** Единственная точка входа: чистый редьюсер всех игровых действий. */
export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'NEW_GAME':
      return createInitialState(action.seed ?? Date.now());
    case 'ASK_PRESENCE':
      return askPresence(state, action.rank);
    case 'ANSWER_PRESENCE':
      return answerPresence(state, action.has);
    default:
      return state;
  }
}
