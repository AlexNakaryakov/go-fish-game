import { describe, expect, it } from 'vitest';
import { createInitialState, gameReducer } from '../engine';
import { allowedRanks, questionTarget } from '../rules';
import type { GameState } from '../types';
import { card, makeState } from './utils';

describe('createInitialState', () => {
  it('детерминирована по seed', () => {
    expect(createInitialState(123)).toEqual(createInitialState(123));
  });

  it('разные seed дают разные раздачи', () => {
    expect(createInitialState(1).deck).not.toEqual(createInitialState(2).deck);
  });

  it('раздача 1×1: два игрока по 4 карты, в колоде 28', () => {
    const state = createInitialState(777);
    expect(state.players).toHaveLength(2);
    expect(state.players[0].isHuman).toBe(true);
    expect(state.players[1].isHuman).toBe(false);
    for (const player of state.players) expect(player.hand).toHaveLength(4);
    expect(state.deck).toHaveLength(28);
    expect(state.active).toBe(0);
    expect(state.phase).toBe('choose-rank');
  });
});

describe('NEW_GAME через редьюсер', () => {
  it('пересоздаёт партию; один seed — один результат', () => {
    const old = createInitialState(5);
    const a = gameReducer(old, { type: 'NEW_GAME', seed: 42 });
    const b = gameReducer(old, { type: 'NEW_GAME', seed: 42 });
    expect(a).toEqual(b);
    expect(a.seed).toBe(42);
    expect(a.phase).toBe('choose-rank');
  });
});

describe('сценарии ходов', () => {
  it('ход за ходом: после провала вопроса ход получает оппонент', () => {
    // Колода пуста, у обоих есть карты — провал не даёт добора,
    // ход переходит оппоненту; на 8-м ходу тупик завершает партию.
    const state = makeState({
      hands: [[card('spades', '7')], [card('hearts', '8')]],
      deck: [],
    });
    let s = state;
    const actives: number[] = [];
    for (let turn = 0; turn < 8; turn += 1) {
      actives.push(s.active);
      const rank = s.players[s.active].hand[0].rank;
      s = gameReducer(s, { type: 'ASK_PRESENCE', rank });
      s = gameReducer(s, { type: 'ANSWER_PRESENCE', has: false });
    }
    expect(actives).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
    expect(s.phase).toBe('finished');
    expect(s.staleTurns).toBe(8);
  });

  it('счётчик guessDraws: растёт только от провального вопроса с добором', () => {
    // Ошибочное предположение («нет» при реальной карте у оппонента) с
    // непустой колодой: добор состоялся — guessDraws +1.
    const state = makeState({
      hands: [[card('spades', '7')], [card('hearts', '8')]],
      deck: [card('clubs', '9')],
    });
    let s = gameReducer(state, { type: 'ASK_PRESENCE', rank: '7' });
    s = gameReducer(s, { type: 'ANSWER_PRESENCE', has: false });
    expect(s.guessDraws).toEqual([0]); // ошибся игрок 0
    expect(s.players[0].hand).toHaveLength(2); // исходная карта + добор
    expect(s.deck).toHaveLength(0);

    // Колода пуста: провал вопроса не даёт добора — счётчик не растёт.
    const emptyDeck = makeState({
      hands: [[card('spades', '7')], [card('hearts', '8')]],
      deck: [],
    });
    let e = gameReducer(emptyDeck, { type: 'ASK_PRESENCE', rank: '7' });
    e = gameReducer(e, { type: 'ANSWER_PRESENCE', has: false });
    expect(e.guessDraws).toEqual([]);
  });

  it('автодобор при пустой руке счётчик guessDraws не увеличивает', () => {
    // Игрок 0 спрашивает о «7», у оппонента нет карт (вопрос провален):
    // игрок 0 добирает карту — это ошибочное предположение (guessDraws +1).
    // Затем ход получает оппонент с пустой рукой и добирает автоматически —
    // этот добор счётчиком НЕ считается.
    const state = makeState({
      hands: [[card('spades', '7')], []],
      deck: [card('clubs', '9'), card('diamonds', '6')],
    });
    const s = gameReducer(state, { type: 'ASK_PRESENCE', rank: '7' });
    expect(s.guessDraws).toEqual([0]); // ошибся игрок 0; автодобор его не добавляет
    expect(s.players[0].hand).toHaveLength(2);
    expect(s.players[1].hand).toHaveLength(1); // автодобор без инкремента
    expect(s.deck).toHaveLength(0);
  });

  it('цепочка заборов 1×1: успехи подряд, оппонент всегда цель', () => {
    // Игрок 0 последовательно забирает «7», «8» и «6» у оппонента:
    // каждый забор — ответ «да» на вопрос о достоинстве.
    const state = makeState({
      hands: [
        [card('spades', '7'), card('spades', '8'), card('hearts', '6'), card('clubs', '6')],
        [
          card('hearts', '7'),
          card('clubs', '7'),
          card('diamonds', '7'),
          card('hearts', '8'),
          card('clubs', '8'),
          card('diamonds', '8'),
          card('diamonds', '6'),
          card('spades', '6'),
        ],
      ],
      deck: [],
    });

    let s = gameReducer(state, { type: 'ASK_PRESENCE', rank: '7' });
    expect(s.interrogation?.responder).toBe(1);
    s = gameReducer(s, { type: 'ANSWER_PRESENCE', has: true });
    expect(s.players[0].chests).toHaveLength(1);
    // Забор сохранил ход и цель — оппонент.
    expect(s.active).toBe(0);
    expect(questionTarget(s)).toBe(1);

    s = gameReducer(s, { type: 'ASK_PRESENCE', rank: '8' });
    expect(s.interrogation?.responder).toBe(1);
    s = gameReducer(s, { type: 'ANSWER_PRESENCE', has: true });
    expect(s.players[0].chests).toHaveLength(2);
    expect(s.active).toBe(0);

    // Третий забор собирает последние «6»: руки пусты, колода пуста → финиш.
    s = gameReducer(s, { type: 'ASK_PRESENCE', rank: '6' });
    expect(s.interrogation?.responder).toBe(1);
    s = gameReducer(s, { type: 'ANSWER_PRESENCE', has: true });
    expect(s.players[0].chests).toHaveLength(3);
    expect(s.phase).toBe('finished');
    expect(s.result?.winnerIds).toEqual([0]);
    expect(s.result?.tie).toBe(false);
  });

  it('полная партия: автопилот доводит игру до конца', () => {
    // Симуляция «наугад» по разрешённым рангам с честными ответами.
    // Партия обязана завершиться (доборы сокращают колоду, тупик — закрывает игру).
    let s: GameState = createInitialState(2024);
    let guard = 0;
    while (s.phase !== 'finished' && guard < 500) {
      guard += 1;
      const before = s;
      switch (s.phase) {
        case 'choose-rank': {
          const ranks = allowedRanks(s, s.active);
          expect(ranks.length).toBeGreaterThan(0);
          s = gameReducer(s, { type: 'ASK_PRESENCE', rank: ranks[0] });
          break;
        }
        case 'await-presence': {
          const interrogation = s.interrogation;
          const has =
            interrogation !== null &&
            s.players[interrogation.responder].hand.some((c) => c.rank === interrogation.rank);
          s = gameReducer(s, { type: 'ANSWER_PRESENCE', has });
          break;
        }
      }
      // Если действие не изменило состояние — тупик автопилота, прерываемся.
      if (s === before) break;
    }
    expect(s.phase).toBe('finished');
    expect(s.result).not.toBeNull();
    expect(s.result?.winnerIds.length).toBeGreaterThan(0);
  });
});

describe('валидация действий', () => {
  it('ASK_PRESENCE в фазе await-presence — no-op', () => {
    const state: GameState = {
      ...makeState({ hands: [[card('spades', '7')], [card('hearts', '8')]] }),
      phase: 'await-presence',
      interrogation: { asker: 0, responder: 1, rank: '7' },
    };
    expect(gameReducer(state, { type: 'ASK_PRESENCE', rank: '8' })).toBe(state);
  });

  it('ANSWER_PRESENCE без активного опроса — no-op', () => {
    const state = makeState({ hands: [[card('spades', '7')], []] });
    expect(gameReducer(state, { type: 'ANSWER_PRESENCE', has: true })).toBe(state);
  });

  it('после завершения партии действия игнорируются', () => {
    const state: GameState = {
      ...makeState({ hands: [[], []] }),
      phase: 'finished',
      result: { winnerIds: [0], tie: false },
    };
    expect(gameReducer(state, { type: 'ASK_PRESENCE', rank: '7' })).toBe(state);
  });
});

describe('«вакуум» рангов (voids)', () => {
  it('забор отмечает у отдавшего «вакуум» ранга', () => {
    const state = makeState({
      hands: [[card('spades', '7')], [card('hearts', '7'), card('clubs', '9')]],
      deck: [],
    });
    let s = gameReducer(state, { type: 'ASK_PRESENCE', rank: '7' });
    s = gameReducer(s, { type: 'ANSWER_PRESENCE', has: true });
    // Boris отдал все семёрки — у него точно нет карт ранга '7'.
    expect(s.voids[1]).toContain('7');
    expect(s.voids[0]).not.toContain('7');
  });

  it('забор карт ранга снимает «вакуум» у забирающего', () => {
    const state = makeState({
      hands: [[card('hearts', '7'), card('spades', '9')], [card('spades', '8')]],
      known: { 'hearts-7': { rank: '7', holder: 0 } },
      voids: [[], ['7']],
      active: 1,
    });
    // Игрок 1 спрашивает «7» (ранг раскрыт в known) и забирает 7♥ у игрока 0:
    // полученная карта снимает «вакуум» ранга у игрока 1.
    let s = gameReducer(state, { type: 'ASK_PRESENCE', rank: '7' });
    s = gameReducer(s, { type: 'ANSWER_PRESENCE', has: true });
    expect(s.players[1].hand.map((c) => c.id)).toContain('hearts-7');
    expect(s.voids[1]).not.toContain('7');
  });

  it('начальное состояние: вакуумов нет', () => {
    const state = createInitialState(7);
    expect(state.voids).toEqual([[], []]);
  });
});
