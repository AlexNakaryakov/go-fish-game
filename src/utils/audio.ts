/**
 * AudioContext с «жестовой» защитой. Браузеры (Chrome/Safari/Firefox) разрешают
 * запускать звук только после действия пользователя на странице (клик,
 * нажатие клавиши). До первого жеста getAudioContext() намеренно возвращает
 * null: ни предупреждения «The AudioContext was not allowed to start» в
 * консоли, ни беззвучных отказов. После первого жеста звук работает.
 */

let audioCtx: AudioContext | null = null;
let gestureSeen = false;

function markGesture(): void {
  gestureSeen = true;
}

/** Подписывается на первое действие пользователя (один раз на тип события). */
function attachGestureListener(): void {
  if (typeof window === 'undefined' || gestureSeen) return;
  window.addEventListener('pointerdown', markGesture, { once: true, capture: true });
  window.addEventListener('keydown', markGesture, { once: true, capture: true });
  window.addEventListener('touchstart', markGesture, { once: true, capture: true });
}

/** Был ли хотя бы один жест пользователя (для шлюза TTS/субтитров). */
export function isAudioGestureSeen(): boolean {
  return gestureSeen;
}

/**
 * Общий AudioContext или null: до первого жеста пользователя, если WebAudio
 * недоступен или создание контекста не удалось. При необходимости будит
 * приостановленный контекст (resume после жеста разрешён).
 */
export function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Impl: typeof AudioContext | undefined = window.AudioContext;
  if (Impl === undefined) return null;
  attachGestureListener();
  // Браузер не даст звуку стартовать без жеста — не создаём контекст зря.
  if (!gestureSeen) return null;
  if (audioCtx === null) {
    try {
      audioCtx = new Impl();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => undefined);
  }
  return audioCtx;
}