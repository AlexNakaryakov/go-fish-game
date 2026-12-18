import { describe, expect, it } from 'vitest';
import { gameReducer } from '../engine';
import {
  allowedRanks,
  cardsOfRank,
  countOfRank,
  formChests,
  provablyEmpty,
  questionTarget,
  removeCards,
  winnerIds,
} from '../rules';
import type { Player } from '../types';
import { applyAll, card, makeState } from './utils';

function testPlayer(hand: Player['hand'], chests: Player['chests'] = []): Player {
  return { id: 0, name: 'Т', isHuman: true, hand, chests };
}

describe('базовые операции над рукой', () => {
  it('cardsOfRank и countOfRank считают карты ранга', () => {
    const hand = [card('spades', '7'), card('hearts', '7'), card('clubs', '8')];
    expect(countOfRank(hand, '7')).toBe(2);
    expect(cardsOfRank(hand, '7')).toHaveLength(2);
    expect(countOfRank(hand, 'K')).toBe(0);
  });

  it('removeCards удаляет карты по id и возвращает удалённые', () => {
    const hand = [card('spades', '7'), card('hearts', '7'), card('clubs', '8')];
    const [rest, removed] = removeCards(hand, ['hearts-7']);
    expect(rest).toEqual([card('spades', '7'), card('clubs', '8')]);
    expect(removed).toEqual([card('hearts', '7')]);
  });
});

describe('formChests', () => {
  it('4 карты одного достоинства автоматически уходят в сундук', () => {
    const player = testPlayer([
      card('spades', '7'),
      card('clubs', '7'),
      card('diamonds', '7'),
      card('hearts', '7'),
    ]);
    const { player: result, formed } = formChests(player);
    expect(formed).toHaveLength(1);
    expect(formed[0].rank).toBe('7');
    expect(result.hand).toHaveLength(0);
    expect(result.chests).toHaveLength(1);
  });

  it('3 карты ранга не образуют сундук', () => {
    const player = testPlayer([card('spades', '7'), card('clubs', '7'), card('diamonds', '7')]);
    const { player: result, formed } = formChests(player);
    expect(formed).toHaveLength(0);
    expect(result).toBe(player);
  });
});

describe('winnerIds', () => {
  it('возвращает игрока с максимумом сундучков', () => {
    const players = [testPlayer([], [{ rank: '7', cards: [] }]), testPlayer([])];
    expect(winnerIds(players)).toEqual([0]);
  });

  it('при равном счёте победителей несколько (ничья)', () => {
    const players = [
      testPlayer([], [{ rank: '7', cards: [] }]),
      testPlayer([], [{ rank: '8', cards: [] }]),
    ];
    expect(winnerIds(players)).toEqual([0, 1]);
  });
});

describe('allowedRanks и questionTarget', () => {
  it('разрешены свои ранги и ранги раскрытых карт', () => {
    const state = makeState({
      hands: [[card('spades', '7')], []],
      known: { 'hearts-K': { rank: 'K', holder: 1 } },
    });
    expect(allowedRanks(state, 0)).toEqual(['7', 'K']);
  });

  it('цель вопроса в 1×1 — всегда оппонент активного', () => {
    const state = makeState({ active: 1 });
    expect(questionTarget(state)).toBe(0);
    // «Цепочка» после забора цель не меняет: опрашиваем тот же оппонент.
    expect(questionTarget({ ...state, lastAsked: 0 })).toBe(0);
  });
});

describe('ветки правил через редьюсер', () => {
  it('«Нет» на достоинство: активный берёт карту, ход получает оппонент', () => {
    const state = makeState({
      hands: [[card('spades', '7')], [card('hearts', '8')]],
      deck: [card('clubs', '6'), card('spades', 'K')],
    });
    let s = gameReducer(state, { type: 'ASK_PRESENCE', rank: '7' });
    expect(s.phase).toBe('await-presence');
    s = gameReducer(s, { type: 'ANSWER_PRESENCE', has: false });

    expect(s.deck).toHaveLength(1);
    expect(s.players[0].hand).toContainEqual(card('clubs', '6'));
    expect(s.active).toBe(1);
    expect(s.phase).toBe('choose-rank');
    expect(s.staleTurns).toBe(0);
  });

  it('«Да» на достоинство: карты сразу забираются, опрашивающий сохраняет ход', () => {
    const state = makeState({
      hands: [[card('spades', '7')], [card('hearts', '7'), card('clubs', '8')]],
    });
    let s = gameReducer(state, { type: 'ASK_PRESENCE', rank: '7' });
    s = gameReducer(s, { type: 'ANSWER_PRESENCE', has: true });
    expect(s.phase).toBe('choose-rank');
    expect(s.interrogation).toBeNull();
    expect(s.players[1].hand).toEqual([card('clubs', '8')]);
    expect(s.players[0].hand).toEqual([card('spades', '7'), card('hearts', '7')]);
    expect(s.active).toBe(0);
  });

  it('забор после «да»: карты уходят опрашивающему, сундучок, ход переходит оппоненту', () => {
    const state = makeState({
      hands: [
        [card('spades', '7'), card('hearts', '7')],
        [card('clubs', '7'), card('diamonds', '7'), card('spades', '8')],
      ],
    });
    const s = applyAll(state, [
      { type: 'ASK_PRESENCE', rank: '7' },
      { type: 'ANSWER_PRESENCE', has: true },
    ]);

    // Карты забраны у оппонента.
    expect(s.players[1].hand).toEqual([card('spades', '8')]);
    // 2 + 2 = 4 карты «7» → сундучок собран автоматически.
    expect(s.players[0].chests).toHaveLength(1);
    expect(s.players[0].chests[0].rank).toBe('7');
    expect(s.players[0].hand).toHaveLength(0);
    // Опрашивающий без карт, колода пуста — ход перешёл оппоненту.
    expect(s.phase).toBe('choose-rank');
    expect(s.active).toBe(1);
    expect(s.lastAsked).toBeNull();
    // Карты, ушедшие в сундук, из памяти игры удалены.
    expect(s.known['clubs-7']).toBeUndefined();
  });

  it('забор без сундучка: карты в руке, опрашивающий продолжает ход', () => {
    const state = makeState({
      hands: [[card('spades', '7')], [card('hearts', '7'), card('clubs', '7')]],
    });
    const s = applyAll(state, [
      { type: 'ASK_PRESENCE', rank: '7' },
      { type: 'ANSWER_PRESENCE', has: true },
    ]);

    expect(s.players[0].hand).toHaveLength(3);
    expect(s.players[0].chests).toHaveLength(0);
    // Забор сохранил ход: опрашивающий снова спрашивает оппонента.
    expect(s.active).toBe(0);
    expect(questionTarget(s)).toBe(1);
    // Забранные карты в памяти: их держит опрашивающий.
    expect(s.known['hearts-7']).toEqual({ rank: '7', holder: 0 });
  });

  it('пустая колода: провал вопроса не даёт добора, ход растрачивается', () => {
    const state = makeState({
      hands: [[card('spades', '7')], [card('hearts', '8')]],
      deck: [],
    });
    let s = gameReducer(state, { type: 'ASK_PRESENCE', rank: '7' });
    s = gameReducer(s, { type: 'ANSWER_PRESENCE', has: false });
    expect(s.deck).toHaveLength(0);
    expect(s.staleTurns).toBe(1);
    expect(s.active).toBe(1);
  });

  it('оппонент без карт: добор и передача хода без вопроса', () => {
    const state = makeState({
      hands: [[card('spades', '7')], []],
      deck: [card('diamonds', '10')],
    });
    const s = gameReducer(state, { type: 'ASK_PRESENCE', rank: '7' });
    expect(s.phase).toBe('choose-rank');
    expect(s.players[0].hand).toContainEqual(card('diamonds', '10'));
    // Игрок 1 без карт и колода пуста — он пропускает ход, ход снова у игрока 0.
    expect(s.active).toBe(0);
    expect(s.log.some((entry) => entry.text.includes('нет карт'))).toBe(true);
  });

  it('игрок без карт в своём ходу добирает и уступает ход оппоненту', () => {
    const state = makeState({
      hands: [[card('spades', '7')], []],
      deck: [card('diamonds', '10'), card('spades', 'K')],
    });
    let s = gameReducer(state, { type: 'ASK_PRESENCE', rank: '7' });
    s = gameReducer(s, { type: 'ANSWER_PRESENCE', has: false });
    // Игрок 0 добрал 10♦, провал → ход у игрока 1 (пусто) — он берёт K♠,
    // ход возвращается игроку 0.
    expect(s.players[1].hand).toContainEqual(card('spades', 'K'));
    expect(s.active).toBe(0);
    expect(s.deck).toHaveLength(0);
  });

  it('конец партии: колода пуста и руки пусты после забора', () => {
    const state = makeState({
      hands: [
        [card('spades', '7')],
        [card('hearts', '7'), card('clubs', '7'), card('diamonds', '7')],
      ],
      deck: [],
    });
    const s = applyAll(state, [
      { type: 'ASK_PRESENCE', rank: '7' },
      { type: 'ANSWER_PRESENCE', has: true },
    ]);
    expect(s.phase).toBe('finished');
    expect(s.result?.winnerIds).toEqual([0]);
    expect(s.result?.tie).toBe(false);
  });

  it('конец партии по тупику: 8 ходов без движения карт при пустой колоде', () => {
    const state = makeState({
      hands: [[card('spades', '7')], [card('hearts', '8')]],
      deck: [],
      staleTurns: 7,
      chests: { 0: ['K'], 1: ['K'] },
    });
    let s = gameReducer(state, { type: 'ASK_PRESENCE', rank: '7' });
    s = gameReducer(s, { type: 'ANSWER_PRESENCE', has: false });
    expect(s.staleTurns).toBe(8);
    expect(s.phase).toBe('finished');
    expect(s.result?.tie).toBe(true);
    expect(s.result?.winnerIds).toEqual([0, 1]);
  });

  it('нечестный ответ засчитывается честно', () => {
    const state = makeState({
      hands: [[card('spades', '7')], [card('hearts', '8')]],
      deck: [card('spades', 'K')],
    });
    let s = gameReducer(state, { type: 'ASK_PRESENCE', rank: '7' });
    // Игрок 1 карт «7» не имеет, но заявляет «да» — движок засчитывает «нет».
    s = gameReducer(s, { type: 'ANSWER_PRESENCE', has: true });
    expect(s.log.some((entry) => entry.text.includes('Засчитывается честный ответ'))).toBe(true);
    expect(s.deck).toHaveLength(0);
    expect(s.players[0].hand).toContainEqual(card('spades', 'K'));
    expect(s.active).toBe(1);
  });

  it('движок не мутирует предыдущее состояние', () => {
    const state = makeState({
      hands: [[card('spades', '7')], [card('hearts', '8')]],
      deck: [card('clubs', '9')],
    });
    const snapshot = JSON.stringify(state);
    gameReducer(state, { type: 'ASK_PRESENCE', rank: '7' });
    expect(JSON.stringify(state)).toBe(snapshot);
  });

  it('запрещённое достоинство — no-op', () => {
    const state = makeState({
      hands: [[card('spades', '7')], [card('hearts', '8')]],
    });
    // Ранга 'K' нет в руке и он не раскрыт — вопрос запрещён.
    expect(gameReducer(state, { type: 'ASK_PRESENCE', rank: 'K' })).toBe(state);
  });
});

describe('provablyEmpty', () => {
  it(' ранг в «вакууме» цели — вопрос заведомо бесполезен', () => {
    const state = makeState({
      hands: [[card('spades', '7')], [card('hearts', '8')]],
      voids: [[], ['7']],
    });
    expect(provablyEmpty(state, 0, 1, '7')).toBe(true);
    expect(provablyEmpty(state, 0, 1, '8')).toBe(false);
  });

  it('все 4 копии в сундучке цели — у цели точно нет ранга', () => {
    const state = makeState({
      hands: [[card('spades', '7')], []],
      chests: { 0: ['7'] },
    });
    expect(provablyEmpty(state, 1, 0, '7')).toBe(true);
  });

  it('все 4 копии в руке спрашивающего — у цели точно нет ранга', () => {
    const state = makeState({
      hands: [
        [card('spades', '7'), card('hearts', '7'), card('clubs', '7'), card('diamonds', '7')],
        [],
      ],
    });
    expect(provablyEmpty(state, 0, 1, '7')).toBe(true);
  });

  it('часть копий не видна — вопрос осмысленный', () => {
    const state = makeState({
      hands: [[card('spades', '7')], [card('hearts', '7')]],
    });
    // 7♠ у спрашивающего, ещё одна 7 может быть в колоде или у цели.
    expect(provablyEmpty(state, 0, 1, '7')).toBe(false);
  });
});
