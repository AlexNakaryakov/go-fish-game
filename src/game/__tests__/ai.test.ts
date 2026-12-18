import { describe, expect, it } from 'vitest';
import { aiAnswerPresence, chooseAIQuestion, pendingAIAction } from '../ai';
import type { GameState } from '../types';
import { card, makeState } from './utils';

describe('chooseAIQuestion', () => {
  it('приоритет — достоинство, которым можно добить сундучок', () => {
    // ИИ (игрок 1) имеет 7♠ 7♥ 8♠; оппоненту (игрок 0 — цель вопроса)
    // известны 7♣ и 7♦. Итого 4 карты → забор даёт сундучок.
    const state = makeState({
      hands: [[], [card('spades', '7'), card('hearts', '7'), card('spades', '8')]],
      known: {
        'clubs-7': { rank: '7', holder: 0 },
        'diamonds-7': { rank: '7', holder: 0 },
      },
      active: 1,
    });
    expect(chooseAIQuestion(state, 1)).toBe('7');
  });

  it('без полной информации — берёт достоинство, которого у ИИ больше', () => {
    const state = makeState({
      hands: [
        [],
        [card('spades', 'Q'), card('hearts', 'Q'), card('clubs', 'Q'), card('spades', 'K')],
      ],
      active: 1,
    });
    expect(chooseAIQuestion(state, 1)).toBe('Q');
  });

  it('предпочитаёт ранг, карты которого известны у оппонента', () => {
    // У ИИ по одной «6» и «K»; известна карта «K» у оппонента.
    const state = makeState({
      hands: [[], [card('spades', '6'), card('spades', 'K')]],
      known: { 'hearts-K': { rank: 'K', holder: 0 } },
      active: 1,
    });
    expect(chooseAIQuestion(state, 1)).toBe('K');
  });

  it('не задаёт заведомо бесполезный вопрос: ранг в «вакууме» цели', () => {
    // ИИ (игрок 1) имеет 7♠ и 8♥; у цели (игрок 0) точно нет семерок —
    // она передавала все. Вопрос «7» заведомо провальный, ИИ берёт «8».
    const state = makeState({
      hands: [[], [card('spades', '7'), card('hearts', '8')]],
      voids: [['7'], []],
      active: 1,
    });
    expect(chooseAIQuestion(state, 1)).toBe('8');
  });

  it('не спрашивает о ранге, все копии которого уже в сундучке', () => {
    // У цели (игрок 0) сундучок «7»: все 4 семёрки в сундуке, в руке цели
    // их нет. ИИ имеет 7♥ и 8♥ — вопрос «7» бесполезен, выбирает «8».
    const state = makeState({
      hands: [[], [card('hearts', '7'), card('hearts', '8')]],
      chests: { 0: ['7'] },
      active: 1,
    });
    expect(chooseAIQuestion(state, 1)).toBe('8');
  });

  it('если бесполезны все ранги — вопрос всё равно задаётся (это добор)', () => {
    // Единственный разрешённый ранг цели пуст — ИИ спрашивает его: провал
    // вопроса даёт добор из колоды и переход хода (легальный ход игры).
    const state = makeState({
      hands: [[], [card('spades', '7')]],
      voids: [['7'], []],
      active: 1,
    });
    expect(chooseAIQuestion(state, 1)).toBe('7');
  });
});

describe('честные ответы ИИ', () => {
  const state = makeState({
    hands: [[], [card('spades', '7'), card('hearts', '7'), card('clubs', '8')]],
  });

  it('aiAnswerPresence: «да», когда карты есть', () => {
    expect(aiAnswerPresence(state, 1, '7')).toBe(true);
    expect(aiAnswerPresence(state, 1, 'K')).toBe(false);
  });
});

describe('pendingAIAction', () => {
  it('ход человека — null', () => {
    const state = makeState({ hands: [[card('spades', '7')], []], active: 0 });
    expect(pendingAIAction(state)).toBeNull();
  });

  it('ход ИИ в choose-rank — ASK_PRESENCE с выбранным рангом', () => {
    const state = makeState({ hands: [[], [card('spades', '7')]], active: 1 });
    const action = pendingAIAction(state);
    expect(action).toEqual({ type: 'ASK_PRESENCE', rank: '7' });
  });

  it('ожидание ответа: ИИ-респондент отвечает честно, человек — null', () => {
    const base = makeState({ hands: [[card('spades', '7')], [card('hearts', '7')]] });
    const asking: GameState = {
      ...base,
      phase: 'await-presence',
      interrogation: { asker: 0, responder: 1, rank: '7' },
      lastAsked: 1,
    };
    expect(pendingAIAction(asking)).toEqual({ type: 'ANSWER_PRESENCE', has: true });

    const askingHuman: GameState = {
      ...asking,
      interrogation: { asker: 1, responder: 0, rank: '7' },
    };
    expect(pendingAIAction(askingHuman)).toBeNull();
  });

  it('завершённая партия — null', () => {
    const state: GameState = {
      ...makeState(),
      phase: 'finished',
      result: { winnerIds: [0], tie: false },
    };
    expect(pendingAIAction(state)).toBeNull();
  });
});
