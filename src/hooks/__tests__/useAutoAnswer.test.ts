import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { card, makeState } from '../../game/__tests__/utils';
import { useGameStore } from '../../store/gameStore';
import { playClip, stopClip } from '../../utils/clip';
import { useAutoAnswer } from '../useAutoAnswer';

describe('useAutoAnswer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    stopClip();
    vi.useRealTimers();
  });

  it('карта ранга есть в руке — автоответ «да»: карты уходят забором, ход сохраняется', async () => {
    useGameStore.setState({
      game: {
        ...makeState({
          hands: [[card('spades', '7'), card('hearts', '8')], [card('clubs', '9')]],
          deck: [],
          active: 1,
        }),
        phase: 'await-presence',
        interrogation: { asker: 1, responder: 0, rank: '8' },
      },
    });
    renderHook(() => useAutoAnswer());
    // Асинхронный act: шлюз озвучки разрешается промикрозадачей.
    await act(async () => {
      vi.advanceTimersByTime(800);
    });
    const game = useGameStore.getState().game;
    expect(game.phase).toBe('choose-rank');
    // 8♥ забрана: у игрока осталась только 7♠, карта ушла Борису.
    expect(game.players[0].hand).toEqual([card('spades', '7')]);
    expect(game.players[1].hand.some((c) => c.rank === '8')).toBe(true);
    // Ход сохранил опрашивающий (Борис) — он снова спрашивает.
    expect(game.active).toBe(1);
  });

  it('карты ранга нет — автоответ «нет»: добор из колоды и переход хода опрашиваемому', async () => {
    useGameStore.setState({
      game: {
        ...makeState({
          hands: [[card('spades', '7')], [card('clubs', '9')]],
          deck: [card('diamonds', 'K')],
          active: 1,
        }),
        phase: 'await-presence',
        interrogation: { asker: 1, responder: 0, rank: '8' },
      },
    });
    renderHook(() => useAutoAnswer());
    // Асинхронный act: шлюз озвучки разрешается промикрозадачей.
    await act(async () => {
      vi.advanceTimersByTime(800);
    });
    const game = useGameStore.getState().game;
    expect(game.phase).toBe('choose-rank');
    // Карту добрал опрашивающий (Борис), ход перешёл опрашиваемому (игроку).
    expect(game.players[1].hand.some((c) => c.suit === 'diamonds')).toBe(true);
    expect(game.players[0].hand).toEqual([card('spades', '7')]);
    expect(game.active).toBe(0);
  });

  it('автоответ ждёт окончания озвучки вопроса', async () => {
    // Поддельный Audio: фрагмент «звучит» и не заканчивается сам.
    class StuckAudio {
      static instances: StuckAudio[] = [];
      readonly src: string;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(src: string) {
        this.src = src;
        StuckAudio.instances.push(this);
      }
      play(): Promise<void> {
        return Promise.resolve();
      }
      pause(): void {}
      end(): void {
        this.onended?.();
      }
    }
    vi.stubGlobal('Audio', StuckAudio);
    playClip('/voice/my/talk_02050.wav');
    expect(StuckAudio.instances).toHaveLength(1);

    useGameStore.setState({
      game: {
        ...makeState({
          hands: [[card('spades', '7'), card('hearts', '8')], [card('clubs', '9')]],
          deck: [],
          active: 1,
        }),
        phase: 'await-presence',
        interrogation: { asker: 1, responder: 0, rank: '8' },
      },
    });
    renderHook(() => useAutoAnswer());
    // Задержка прошла, но фраза ещё звучит — ответа нет.
    await act(async () => {
      vi.advanceTimersByTime(800);
    });
    expect(useGameStore.getState().game.phase).toBe('await-presence');

    // Фраза закончилась — автоответ уходит.
    await act(async () => {
      StuckAudio.instances[0].end();
    });
    expect(useGameStore.getState().game.phase).toBe('choose-rank');
    vi.unstubAllGlobals();
  });

  it('когда отвечает не игрок — таймер не ставится', () => {
    useGameStore.setState({
      game: {
        ...makeState({
          hands: [[card('spades', '7')], [card('clubs', '9')]],
          deck: [card('diamonds', 'K')],
          active: 0,
        }),
        phase: 'await-presence',
        interrogation: { asker: 0, responder: 1, rank: '9' },
      },
    });
    renderHook(() => useAutoAnswer());
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    const game = useGameStore.getState().game;
    // Ответ ИИ не трогает: опрос всё ещё активен.
    expect(game.phase).toBe('await-presence');
    expect(game.interrogation?.responder).toBe(1);
  });
});