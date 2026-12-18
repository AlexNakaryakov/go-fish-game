import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { card, makeState } from '../../game/__tests__/utils';
import { useGameStore } from '../../store/gameStore';
import { playClip, stopClip } from '../../utils/clip';
import { useAITurn } from '../useAITurn';

/**
 * Ход ИИ отвечает на вопрос игрока (asker=0, responder=1 — ИИ).
 * Проверяется шлюз озвучки: ответ не уходит, пока фраза ещё звучит.
 */
function setStateWithPlayerQuestion(): void {
  useGameStore.setState({
    game: {
      ...makeState({
        hands: [[card('spades', '7')], [card('clubs', '9'), card('hearts', '8')]],
        deck: [],
        active: 0,
      }),
      phase: 'await-presence',
      interrogation: { asker: 0, responder: 1, rank: '8' },
    },
  });
}

describe('useAITurn', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    stopClip();
    vi.useRealTimers();
  });

  it('ответ ИИ уходит после задержки, когда эфир свободен', async () => {
    setStateWithPlayerQuestion();
    renderHook(() => useAITurn());
    // Асинхронный act: задержка ИИ + промикрозадачи шлюза озвучки.
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    const game = useGameStore.getState().game;
    // ИИ честно ответил «да»: 8♥ забрана игроком, опрашивающий сохранил ход.
    expect(game.phase).toBe('choose-rank');
    expect(game.players[1].hand.some((c) => c.rank === '8')).toBe(false);
    expect(game.players[0].hand.some((c) => c.rank === '8')).toBe(true);
    expect(game.active).toBe(0);
  });

  it('ответ ИИ ждёт окончания озвучки вопроса игрока', async () => {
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
    playClip('/voice/my/talk_02056.wav');
    expect(StuckAudio.instances).toHaveLength(1);

    setStateWithPlayerQuestion();
    renderHook(() => useAITurn());
    // Задержка прошла, но фраза ещё звучит — ответа ИИ нет.
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    expect(useGameStore.getState().game.phase).toBe('await-presence');

    // Фраза закончилась — ответ ИИ уходит.
    await act(async () => {
      StuckAudio.instances[0].end();
    });
    expect(useGameStore.getState().game.phase).toBe('choose-rank');
    vi.unstubAllGlobals();
  });
});