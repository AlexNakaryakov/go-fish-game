import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { useGameStore } from '../../store/gameStore';

describe('поток с автоответом (реальные таймеры)', () => {
  it('вопрос ИИ → автоответ человека → игра продолжается', async () => {
    render(<App />);

    // Ход человека: в 3D-сцене клик по стопке карт шлёт ASK_PRESENCE —
    // в теста (без WebGL-канваса) делаем то же самое через стор.
    const askRank = (): void => {
      const store = useGameStore.getState();
      const { game } = store;
      if (game.phase !== 'choose-rank' || game.active !== 0) return;
      const rank = game.players[0].hand[0]?.rank;
      if (rank !== undefined) store.dispatch({ type: 'ASK_PRESENCE', rank });
    };
    askRank();

    // Ждём до 20 секунд: пока ход человека — спрашиваем о достоинстве;
    // фиксируем, что человек раз отвечал на вопрос ИИ и автоответ сработал.
    let sawHumanAsked = false;
    let resolvedAfterAsked = false;
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline && !resolvedAfterAsked) {
      const game = useGameStore.getState().game;
      if (game.phase === 'choose-rank' && game.active === 0) askRank();
      if (game.phase === 'await-presence' && game.interrogation?.responder === 0) {
        sawHumanAsked = true;
      }
      if (sawHumanAsked && game.phase !== 'await-presence') {
        resolvedAfterAsked = true;
        break;
      }
      if (game.phase === 'finished') break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    expect(sawHumanAsked, 'человек ни разу не отвечал на вопрос ИИ').toBe(true);
    expect(resolvedAfterAsked, 'автоответ не сработал — игра зависла').toBe(true);
  }, 30_000);
});