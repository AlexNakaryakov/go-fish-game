/**
 * Воспроизведение готовых аудиофрагментов фраз (public/voice/my|enemy/talk_*.wav)
 * через HTMLAudioElement с очередью: если фрагмент уже звучит, следующий
 * не обрывает его, а становится в очередь и играет после окончания
 * предыдущего (событие ended / error). Громкость берётся из настройки
 * «Голос» (utils/voices). До первого жеста пользователя звук браузер не
 * разрешит — вызывающий код обязан проверить isAudioGestureSeen() до вызова.
 */

import { getVolume } from './voices';

/** Сколько фраз может накопиться в очереди ожидания. */
const MAX_QUEUE = 3;

let current: HTMLAudioElement | null = null;
const queue: string[] = [];
/** Ожидающие «тишина наступила» — разрешаются, когда эфир пуст. */
let idleWaiters: Array<() => void> = [];

/** Разрешает всех ожидающих, если фрагментов не играет и очередь пуста. */
function maybeResolveIdle(): void {
  if (current !== null || queue.length > 0) return;
  if (idleWaiters.length === 0) return;
  const waiters = idleWaiters;
  idleWaiters = [];
  for (const resolve of waiters) resolve();
}

/** Запускает фрагмент; по его окончании берёт следующий из очереди. */
function start(path: string, onStarted?: (path: string) => void): void {
  const audio = new Audio(path);
  audio.volume = getVolume();
  current = audio;
  const finish = (): void => {
    audio.onended = null;
    audio.onerror = null;
    const next = queue.shift();
    if (next === undefined) {
      current = null;
      maybeResolveIdle();
      return;
    }
    start(next, onStarted);
  };
  audio.onended = finish;
  audio.onerror = finish;
  void audio
    .play()
    .then(() => {
      onStarted?.(path);
    })
    .catch(() => {
      // Не удалось запустить (политика автозапуска и т.п.) — идём дальше.
      finish();
    });
}

/**
 * Играет фрагмент по пути (например, «<base>/voice/my/talk_01944.wav», где
 * base — BASE_URL сборки). Если текущий
 * фрагмент ещё звучит, путь ставится в очередь и дождётся своей очереди —
 * реплики не обрываются. Возвращает false, если аудио недоступно вообще
 * (тогда вызывающий код может перейти на TTS). onStarted вызывается, когда
 * фрагмент действительно начал звучать (для синхронных субтитров).
 */
export function playClip(path: string, onStarted?: (path: string) => void): boolean {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;
  if (current !== null) {
    // Очередь ограничена: при переполнении новые фразы отбрасываются, чтобы
    // хвост событий не отставал от игры всё сильнее.
    if (queue.length < MAX_QUEUE) queue.push(path);
    return true;
  }
  try {
    start(path, onStarted);
    return true;
  } catch {
    return false;
  }
}

/** Идёт ли озвучка: фрагмент звучит или в очереди есть ожидание. */
export function isAudioBusy(): boolean {
  return current !== null || queue.length > 0;
}

/**
 * Обещание «тишина наступила»: разрешается, когда закончит звучать текущий
 * фрагмент и опустеет очередь. Если эфир уже свободен — разрешается сразу.
 * Страхующий таймаут (по умолчанию 6 с) разрешает ожидание, даже если звук
 * так и не смог запуститься, чтобы игра никогда не зависала намертво.
 */
export function whenAudioIdle(timeoutMs = 6000): Promise<void> {
  if (!isAudioBusy()) return Promise.resolve();
  return new Promise((resolve) => {
    idleWaiters.push(resolve);
    setTimeout(() => {
      const index = idleWaiters.indexOf(resolve);
      if (index === -1) return; // уже разрешено
      idleWaiters.splice(index, 1);
      resolve();
    }, timeoutMs);
  });
}

/** Останавливает текущий фрагмент и очищает очередь (новая партия, размонтирование). */
export function stopClip(): void {
  queue.length = 0;
  if (current !== null) {
    current.onended = null;
    current.onerror = null;
    current.pause();
    current = null;
  }
  maybeResolveIdle();
}
