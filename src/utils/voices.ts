/**
 * Надёжный доступ к синтезу речи (Web Speech API):
 * - кэш и ожидание списка голосов (Chrome отдаёт голоса асинхронно, через
 *   событие voiceschanged — без ожидания getVoices() часто возвращает []);
 * - выбор голоса и громкость с сохранением в localStorage;
 * - speakLine с понятной деградацией: если голосов нет, молчим, но UI
 *   (панель «Голос») показывает диагностику, почему озвучка не звучит.
 */

const VOICE_KEY = 'chest.voiceURI';
const VOLUME_KEY = 'chest.volume';

function readLS(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLS(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* приватный режим и т.п. — не критично */
  }
}

/** Поддерживает ли браузер синтез речи. */
export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/** Текущий список голосов (может быть пуст, пока браузер их не загрузил). */
export function getVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSupported()) return [];
  return window.speechSynthesis.getVoices();
}

/**
 * Ждёт появления голосов: сразу, если они уже есть, иначе подписывается на
 * voiceschanged (с таймаутом, чтобы не ждать вечно). Разрешается фактическим
 * списком голосов (возможно, пустым).
 */
export function waitForVoices(timeoutMs = 2500): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    if (!isSpeechSupported()) {
      resolve([]);
      return;
    }
    const current = getVoices();
    if (current.length > 0) {
      resolve(current);
      return;
    }
    let settled = false;
    const finish = (): void => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener('voiceschanged', onVoices);
      clearTimeout(timer);
      resolve(getVoices());
    };
    const onVoices = (): void => finish();
    const timer = setTimeout(finish, timeoutMs);
    window.speechSynthesis.addEventListener('voiceschanged', onVoices);
  });
}

/** Сохранённый выбор голоса (voiceURI) или null (авто-выбор). */
export function getSelectedVoiceURI(): string | null {
  if (typeof window === 'undefined') return null;
  return readLS(VOICE_KEY);
}

export function setSelectedVoiceURI(uri: string | null): void {
  if (typeof window === 'undefined') return;
  if (uri === null) {
    try {
      window.localStorage.removeItem(VOICE_KEY);
    } catch {
      /* ignore */
    }
    return;
  }
  writeLS(VOICE_KEY, uri);
}

/** Громкость озвучки 0..1 (по умолчанию 1), сохраняется в localStorage. */
export function getVolume(): number {
  if (typeof window === 'undefined') return 1;
  const raw = readLS(VOLUME_KEY);
  const value = raw === null ? NaN : Number(raw);
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
}

export function setVolume(value: number): void {
  writeLS(VOLUME_KEY, String(Math.min(1, Math.max(0, value))));
}

/**
 * Выбор голоса: сохранённый (если он ещё есть в списке), затем русский
 * (preferRu-RU), затем голос по умолчанию, затем любой. Пустой список — null.
 */
export function pickBestVoice(
  voices: readonly SpeechSynthesisVoice[],
  preferredURI: string | null = getSelectedVoiceURI(),
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  if (preferredURI !== null) {
    const preferred = voices.find((voice) => voice.voiceURI === preferredURI);
    if (preferred !== undefined) return preferred;
  }
  const russian = voices.filter((voice) => voice.lang.toLowerCase().startsWith('ru'));
  const exactRuRu = russian.find((voice) => voice.lang.replace('_', '-').toLowerCase() === 'ru-ru');
  return exactRuRu ?? russian[0] ?? voices.find((voice) => voice.default) ?? voices[0] ?? null;
}

/**
 * Произносит реплику. Асинхронный: ждёт загрузки голосов (см. waitForVoices).
 * Если синтез недоступен или голосов нет — тихо возвращаются; диагностика
 * показывается в панели «Голос».
 */
export async function speakLine(text: string): Promise<void> {
  if (!isSpeechSupported()) return;
  const voices = await waitForVoices();
  if (voices.length === 0) return;
  const voice = pickBestVoice(voices);
  const utterance = new SpeechSynthesisUtterance(text);
  if (voice !== null) {
    utterance.voice = voice;
    utterance.lang = voice.lang;
  } else {
    utterance.lang = 'ru-RU';
  }
  utterance.volume = getVolume();
  utterance.rate = 1.04;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}