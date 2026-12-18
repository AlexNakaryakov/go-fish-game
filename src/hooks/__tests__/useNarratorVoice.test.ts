import { describe, expect, it } from 'vitest';
import { card, makeState } from '../../game/__tests__/utils';
import type { GameState } from '../../game/types';
import { detectExtraEvent, detectVoiceEvent } from '../useNarratorVoice';

function withResult(state: GameState, winnerIds: number[], tie: boolean): GameState {
  return { ...state, result: { winnerIds, tie } };
}

describe('detectVoiceEvent', () => {
  it('первый запуск и новая игра — брифинг', () => {
    const state = makeState({ hands: [[card('spades', '7')], []] });
    expect(detectVoiceEvent(null, state)).toBe('briefing');
    expect(detectVoiceEvent(state, { ...state, seed: state.seed + 1 })).toBe('briefing');
  });

  it('финал: победа, поражение, ничья', () => {
    const state = makeState({ hands: [[], []], deck: [] });
    expect(detectVoiceEvent(state, withResult(state, [0], false))).toBe('win');
    expect(detectVoiceEvent(state, withResult(state, [1], false))).toBe('lose');
    expect(detectVoiceEvent(state, withResult(state, [0, 1], true))).toBe('draw');
  });

  it('сундучок важнее забора в том же переходе', () => {
    const prev = makeState({ hands: [[card('spades', '7')], [card('hearts', '7')]], deck: [] });
    const next: GameState = {
      ...prev,
      players: [
        { ...prev.players[0], hand: [], chests: [{ rank: '7', cards: [] }] },
        prev.players[1],
      ],
      lastCapture: { from: 1, rank: '7', cardIds: ['hearts-7'] },
    };
    expect(detectVoiceEvent(prev, next)).toBe('yourChest');
  });

  it('забор без сундучка: yourCapture, если забрал человек', () => {
    const prev = makeState({ hands: [[card('spades', '7')], [card('hearts', '7')]], deck: [] });
    const playerCaptured: GameState = {
      ...prev,
      lastCapture: { from: 1, rank: '7', cardIds: ['hearts-7'] },
    };
    expect(detectVoiceEvent(prev, playerCaptured)).toBe('yourCapture');
  });

  it('забор без сундучка: opponentCapture, если карты ушли от человека', () => {
    const prev = makeState({ hands: [[card('spades', '7')], [card('hearts', '7')]], deck: [] });
    const aiCaptured: GameState = {
      ...prev,
      lastCapture: { from: 0, rank: '7', cardIds: ['spades-7'] },
    };
    expect(detectVoiceEvent(prev, aiCaptured)).toBe('opponentCapture');
  });

  it('без изменений состояние — тишина (null)', () => {
    const state = makeState({ hands: [[card('spades', '7')], []] });
    expect(detectVoiceEvent(state, { ...state })).toBeNull();
  });
});

describe('detectExtraEvent', () => {
  it('вопрос соперника о достоинстве — событие question с рангом', () => {
    const prev = makeState({ hands: [[card('spades', '7')], []] });
    const next = {
      ...prev,
      phase: 'await-presence' as const,
      interrogation: { asker: 1, responder: 0, rank: '9' as const },
    };
    expect(detectExtraEvent(prev, next)).toEqual({ event: 'question', rank: '9', asker: 1 });
  });

  it('вопрос, заданный игроком (клик по стопке), тоже озвучивается', () => {
    const prev = makeState({ hands: [[card('spades', '7')], []] });
    const next = {
      ...prev,
      interrogation: { asker: 0, responder: 1, rank: '9' as const },
    };
    expect(detectExtraEvent(prev, next)).toEqual({ event: 'question', rank: '9', asker: 0 });
  });

  it('ошибочное предположение игрока с добором — событие drawCard (drawer 0)', () => {
    // Провальный вопрос: карта ушла из колоды, guessDraws вырос; ошибся игрок.
    const prev = makeState({ hands: [[card('spades', '7')], []], deck: [card('hearts', '6')] });
    const next = { ...prev, deck: [], guessDraws: [0] };
    expect(detectExtraEvent(prev, next)).toEqual({ event: 'drawCard', drawer: 0 });
  });

  it('ошибочное предположение врага — событие drawCard (drawer 1)', () => {
    const prev = makeState({ hands: [[card('spades', '7')], []], deck: [card('hearts', '6')] });
    const next = { ...prev, deck: [], guessDraws: [1] };
    expect(detectExtraEvent(prev, next)).toEqual({ event: 'drawCard', drawer: 1 });
  });

  it('автодобор при пустой руке (без предположения) — тишина', () => {
    // Колода уменьшилась, но guessDraws не вырос: добор не ответ на
    // ошибочное предположение, реплика «берите карту» не звучит.
    const prev = makeState({ hands: [[], [card('hearts', '6')]], deck: [card('spades', '7')] });
    const next = {
      ...prev,
      deck: [],
      players: [
        { ...prev.players[0], hand: [card('spades', '7')] },
        prev.players[1],
      ],
    };
    expect(detectExtraEvent(prev, next)).toBeNull();
  });

  it('колода пуста и добора не было — тишина', () => {
    const prev = makeState({ hands: [[card('spades', '7')], []], deck: [] });
    expect(detectExtraEvent(prev, { ...prev })).toBeNull();
  });

  it('ход возвращается игроку — событие yourTurn', () => {
    const prev = makeState({ hands: [[card('spades', '7')], []], active: 1 });
    const next = { ...prev, active: 0 };
    expect(detectExtraEvent(prev, next)).toEqual({ event: 'yourTurn' });
  });

  it('новая партия и без изменений — тишина', () => {
    const state = makeState({ hands: [[card('spades', '7')], []] });
    expect(detectExtraEvent(null, state)).toBeNull();
    expect(detectExtraEvent(state, { ...state, seed: state.seed + 1 })).toBeNull();
    expect(detectExtraEvent(state, { ...state })).toBeNull();
  });
});
