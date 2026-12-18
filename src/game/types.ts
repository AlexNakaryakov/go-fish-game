/**
 * Доменные типы игры «Сундучки» («Дипломат»).
 * Здесь только типы — без исполняемого кода, чтобы модуль оставлся «чистым».
 */

/** Масти: пики, трефы, бубны, черви. */
export type Suit = 'spades' | 'clubs' | 'diamonds' | 'hearts';

/** Достоинства: от 6 до туза (9 рангов × 4 масти = 36 карт). */
export type Rank = '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K' | 'A';

export interface Card {
  readonly id: string;
  readonly suit: Suit;
  readonly rank: Rank;
}

/** Сундучок — собранный набор из 4 карт одного достоинства. */
export interface Chest {
  readonly rank: Rank;
  readonly cards: readonly Card[];
}

export interface Player {
  readonly id: number;
  readonly name: string;
  readonly isHuman: boolean;
  readonly hand: readonly Card[];
  readonly chests: readonly Chest[];
}

/**
 * Фаза ходового цикла:
 * - choose-rank: опрашивающий выбирает достоинство для вопроса о наличии;
 * - await-presence: ждём ответ «есть/нет»; на «да» карты сразу забираются;
 * - finished: партия окончена.
 */
export type Phase = 'choose-rank' | 'await-presence' | 'finished';

/** Текущий опрос: кто спрашивает, у кого спрашивает и о каком достоинстве. */
export interface Interrogation {
  readonly asker: number;
  readonly responder: number;
  readonly rank: Rank;
}

export type LogKind =
  'info' | 'question' | 'answer' | 'draw' | 'capture' | 'chest' | 'pass' | 'finish';

export interface LogEntry {
  readonly id: number;
  readonly kind: LogKind;
  readonly text: string;
}

export interface GameResult {
  /** Индексы победителей (максимум сундучков); при ничьих их несколько. */
  readonly winnerIds: readonly number[];
  readonly tie: boolean;
}

/** Память о раскрытых картах: cardId -> { ранг, у кого сейчас карта }. */
export interface KnownCardInfo {
  readonly rank: Rank;
  readonly holder: number;
}

export interface GameState {
  readonly seed: number;
  readonly players: readonly Player[];
  /** Резервная колода (верх — начало массива). */
  readonly deck: readonly Card[];
  /** Индекс игрока, чей сейчас ход. */
  readonly active: number;
  readonly phase: Phase;
  readonly interrogation: Interrogation | null;
  readonly known: Readonly<Record<string, KnownCardInfo>>;
  readonly log: readonly LogEntry[];
  readonly logSeq: number;
  /**
   * Счётчик ходов подряд без движения карт (добор/забор).
   * Нужен, чтобы завершить партию при пустой колоде, когда все «пасуют».
   */
  readonly staleTurns: number;
  readonly turnCount: number;
  /** Кого опросили последним — нужен для «цепочки» после удачного забора. */
  readonly lastAsked: number | null;
  /**
   * Игроки, чьи провальные вопросы («ошибочное предположение» о
   * достоинстве) повлекли добор карты из общей колоды. Растёт только
   * когда добор реально состоялся (колода не пуста); автодобор при
   * пустой руке его не трогает. Счётчик ведётся правилами игры;
   * озвучки добора больше нет — реплики «берите карту» удалены как
   * не бьющиеся с персонажами.
   */
  readonly guessDraws: readonly number[];
  /**
   * Достоинства, которых у игрока точно нет карт: он передал все карты этого
   * ранга оппоненту (забор) и с тех пор не мог их вернуть. Нужны, чтобы
   * отсеивать заведомо бесполезные вопросы — ответ на них известен заранее.
   */
  readonly voids: readonly (readonly Rank[])[];
  /** Последнее действие для анимаций: какие карты и от кого прилетели. */
  readonly lastCapture: {
    readonly from: number;
    readonly rank: Rank;
    readonly cardIds: readonly string[];
  } | null;
  readonly result: GameResult | null;
}

/**
 * Действия игры. Ответы носят честный характер: движок сверяет их с рукой
 * отвечающего и при расхождении засчитывает фактический (см. engine.ts).
 */
export type GameAction =
  | { readonly type: 'NEW_GAME'; readonly seed?: number }
  | { readonly type: 'ASK_PRESENCE'; readonly rank: Rank }
  | { readonly type: 'ANSWER_PRESENCE'; readonly has: boolean };
