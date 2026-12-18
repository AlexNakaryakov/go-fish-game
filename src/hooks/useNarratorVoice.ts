import { useEffect, useRef, useState } from 'react';
import { pickPhrase, pickQuestionPhrase, type Phrase, type PhraseEvent } from '../game/phrases';
import type { VoiceEvent } from '../game/narrator';
import type { GameState, Rank } from '../game/types';
import { useGameStore } from '../store/gameStore';
import { getAudioContext, isAudioGestureSeen } from '../utils/audio';
import { playClip, stopClip } from '../utils/clip';
import { speakLine } from '../utils/voices';

/**
 * Озвучка игры: следит за состоянием партии и на ключевые события (старт,
 * забор карт, сундучок, вопрос о достоинстве, добор, ход, финал)
 * воспроизводит фразу из каталога game/phrases.ts (голосовые фрагменты
 * public/voice/my|enemy/talk_*.wav — реплики игрока и врага; вопрос
 * озвучивается голосом спрашивающего) и показывает её текст субтитром.
 * Если аудио недоступно — та же фраза озвучивается через Web
 * Speech API (TTS) + короткий радиосоп. Кнопка mute отключает звук
 * (субтитры остаются). До первого жеста пользователя звук не запускается
 * (политика браузеров) — см. utils/audio.
 */

const CAPTION_MS = 3800;

/** Короткий радиосоп (передача), синтезируем через WebAudio. */
function radioBeep(): void {
  // До первого жеста пользователя браузер звук не разрешит — молчим.
  const audioCtx = getAudioContext();
  if (audioCtx === null) return;
  const t0 = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(920, t0);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(0.035, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(t0);
  osc.stop(t0 + 0.12);
}

/** Определяет, какое событие озвучить при переходе prev -> next. */
export function detectVoiceEvent(prev: GameState | null, next: GameState): VoiceEvent | null {
  if (prev === null || next.seed !== prev.seed) return 'briefing';
  if (next.result !== null && prev.result === null) {
    if (next.result.tie) return 'draw';
    return next.result.winnerIds.includes(0) ? 'win' : 'lose';
  }
  const myChestsGrew = next.players[0].chests.length > prev.players[0].chests.length;
  const aiChestsGrew = next.players[1].chests.length > prev.players[1].chests.length;
  if (myChestsGrew || aiChestsGrew) return myChestsGrew ? 'yourChest' : 'opponentChest';
  if (next.lastCapture !== null && next.lastCapture !== prev.lastCapture) {
    // 1×1: карты ушли от игрока с индексом `from`; если это оппонент — забрал человек.
    return next.lastCapture.from === 1 ? 'yourCapture' : 'opponentCapture';
  }
  return null;
}

/** Дополнительные события озвучки между крупными (когда основного нет). */
export type ExtraNarration =
  | { readonly event: 'question'; readonly rank: Rank; readonly asker: number }
  | { readonly event: 'drawCard'; readonly drawer: number }
  | { readonly event: 'yourTurn' };

/**
 * Ищет событие из каталога фраз, которого нет среди основных: вопрос
 * о достоинстве (задаёт любая сторона — клик игрока по стопке тоже
 * озвучивается репликой «У вас есть …?»), добор карты из колоды и начало
 * хода игрока. Приоритет: вопрос > добор > ход.
 *
 * Реплика «Берите карту» про добор звучит только как ответ на ошибочное
 * предположение: провальный вопрос о достоинстве, из-за которого игрок
 * берёт карту из общей колоды, пока она не пуста (растёт список guessDraws
 * ошибшихся). Говорящий выбирается по тому, кто ошибся: ошибся игрок —
 * подзатывает враг, ошибся враг — комментирует игрок. Автодобор при
 * пустой руке (ensureActiveCanAct) фразу не даёт.
 */
export function detectExtraEvent(prev: GameState | null, next: GameState): ExtraNarration | null {
  if (prev === null || next.seed !== prev.seed) return null;
  if (next.interrogation !== null && prev.interrogation === null) {
    return { event: 'question', rank: next.interrogation.rank, asker: next.interrogation.asker };
  }
  // Провальный вопрос (ошибочное предположение) с реальным добором из
  // колоды: guessDraws вырос, добор состоялся; drawer — кто ошибся.
  if (next.guessDraws.length > prev.guessDraws.length && next.deck.length < prev.deck.length) {
    return { event: 'drawCard', drawer: next.guessDraws[next.guessDraws.length - 1] };
  }
  if (next.active === 0 && prev.active !== 0 && next.phase === 'choose-rank' && next.result === null) {
    return { event: 'yourTurn' };
  }
  return null;
}

/** Подбирает фразу для события (основное или дополнительное). */
function phraseForEvent(
  main: VoiceEvent | null,
  extra: ExtraNarration | null,
  roll: number,
): Phrase | null {
  if (main !== null) return pickPhrase(main, roll);
  if (extra === null) return null;
  if (extra.event === 'question') return pickQuestionPhrase(extra.rank, extra.asker);
  if (extra.event === 'drawCard') {
    // Ошибочное предположение игрока подзатывает враг («Берите карту»);
    // ошибся враг — комментирует игрок.
    return pickPhrase(extra.drawer === 0 ? 'yourDrawCard' : 'opponentDrawCard', roll);
  }
  return pickPhrase(extra.event as PhraseEvent, roll);
}

/** Возвращает текущий субтитр-реплику (или null, если тишина). */
export function useNarratorVoice(): string | null {
  const game = useGameStore((s) => s.game);
  const [caption, setCaption] = useState<string | null>(null);
  const prevRef = useRef<GameState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = game;
    const main = detectVoiceEvent(prev, game);
    const extra = main === null ? detectExtraEvent(prev, game) : null;
    const phrase = phraseForEvent(main, extra, Math.random());
    if (phrase === null) return;

    const showCaption = (): void => {
      setCaption(phrase.text);
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCaption(null), CAPTION_MS);
    };

    // Новая партия обрывает всё предыдущее: очередь фраз и текущий фрагмент.
    if (main === 'briefing') stopClip();

    const audioWanted = !useGameStore.getState().muted && isAudioGestureSeen();
    if (audioWanted && playClip(phrase.audio, showCaption)) {
      // Фраза в эфире или в очереди: субтитр покажется, когда она начнёт
      // звучать, — текст и голос не расходятся, реплики не обрываются.
      return;
    }

    // Аудио недоступно (или звук выключен) — субтитр сразу; при активном
    // звуке деградируем до TTS тем же текстом (+ радиосоп).
    showCaption();
    if (audioWanted) {
      radioBeep();
      // speakLine сам дождётся загрузки голосов; если их нет — промолчит.
      void speakLine(phrase.text);
    }
  }, [game]);

  useEffect(
    () => () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      stopClip();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    },
    [],
  );

  return caption;
}
