import { useEffect } from 'react';
import { countOfRank } from '../game/rules';
import { useGameStore } from '../store/gameStore';
import { whenAudioIdle } from '../utils/clip';

const ANSWER_DELAY = 700;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Автоответ на вопрос соперника. Диалога «Да/Нет» больше нет: как только
 * оппонент спросил о достоинстве, рука отвечает честно и автоматически —
 * «да», если карты ранга есть (они уходят забором), иначе «нет» (добор из
 * колоды). Задержка 700 мс синхронизирует темп с ответами ИИ.
 *
 * Ответ также ждёт окончания озвучки вопроса (whenAudioIdle): рука не
 * отвечает, пока фраза соперника ещё звучит. Шлюз проверяется ПОСЛЕ
 * задержки: фраза-вопрос запускается хуком озвучки в том же кадре, поэтому
 * проверять тишину в начале эффекта рано — она разрешится мгновенно, а
 * вопрос ещё не прозвучал.
 */
export function useAutoAnswer(): void {
  const game = useGameStore((s) => s.game);
  const dispatch = useGameStore((s) => s.dispatch);

  useEffect(() => {
    if (game.phase !== 'await-presence' || game.interrogation === null) return;
    if (game.interrogation.responder !== 0) return;
    let cancelled = false;
    const has = countOfRank(game.players[0].hand, game.interrogation.rank) > 0;
    void (async () => {
      await sleep(ANSWER_DELAY);
      await whenAudioIdle();
      if (!cancelled) dispatch({ type: 'ANSWER_PRESENCE', has });
    })();
    return () => {
      cancelled = true;
    };
  }, [game, dispatch]);
}
