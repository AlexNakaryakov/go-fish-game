import { useEffect } from 'react';
import { pendingAIAction } from '../game/ai';
import { useGameStore } from '../store/gameStore';
import { whenAudioIdle } from '../utils/clip';

const MIN_DELAY = 600;
const MAX_DELAY = 1000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Запускает ход ИИ с задержкой 600–1000 мс, чтобы игрок успевал читать
 * журнал. Пока действие ИИ не «дозрело», состояние не меняется, поэтому
 * эффект безопасен: при любом изменении игры таймер сбрасывается.
 *
 * Ход также ждёт окончания озвучки (whenAudioIdle): если фраза ещё звучит,
 * ИИ не действует, пока реплика не закончится — игра не убегает вперёд от голоса.
 * Шлюз проверяется ПОСЛЕ задержки: фраза-вопрос запускается хуком озвучки в
 * том же кадре, поэтому проверять тишину в начале эффекта рано — она разрешится
 * мгновенно, а вопрос ещё не прозвучал.
 */
export function useAITurn(): void {
  const game = useGameStore((s) => s.game);
  const dispatch = useGameStore((s) => s.dispatch);

  useEffect(() => {
    const action = pendingAIAction(game);
    if (action === null) return;
    let cancelled = false;
    const delay = MIN_DELAY + Math.random() * (MAX_DELAY - MIN_DELAY);
    void (async () => {
      await sleep(delay);
      await whenAudioIdle();
      if (!cancelled) dispatch(action);
    })();
    return () => {
      cancelled = true;
    };
  }, [game, dispatch]);
}
