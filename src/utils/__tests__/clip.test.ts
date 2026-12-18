import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isAudioBusy, playClip, stopClip, whenAudioIdle } from '../clip';

/** Поддельный Audio: фиксирует создание и позволяет «закончить» фрагмент. */
class FakeAudio {
  static instances: FakeAudio[] = [];
  readonly src: string;
  volume = 1;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  paused = false;

  constructor(src: string) {
    this.src = src;
    FakeAudio.instances.push(this);
  }

  play(): Promise<void> {
    return Promise.resolve();
  }

  pause(): void {
    this.paused = true;
  }

  /** Имитация окончания воспроизведения. */
  end(): void {
    this.onended?.();
  }
}

beforeEach(() => {
  FakeAudio.instances = [];
  vi.stubGlobal('Audio', FakeAudio);
});

/** прошло ли не меньше timeoutMs (для проверки страховочного таймаута) */
function resolvedAfter(started: number): boolean {
  return Date.now() - started >= 25;
}

afterEach(() => {
  stopClip();
  vi.unstubAllGlobals();
});

describe('clip queue', () => {
  it('первый фрагмент играет сразу, следующий ждёт в очереди', () => {
    expect(playClip('/voice/talk_a.wav')).toBe(true);
    expect(FakeAudio.instances).toHaveLength(1);
    expect(FakeAudio.instances[0].src).toBe('/voice/talk_a.wav');

    // Второй вызов не создаёт второй Audio — фраза в очереди.
    expect(playClip('/voice/talk_b.wav')).toBe(true);
    expect(FakeAudio.instances).toHaveLength(1);
  });

  it('по окончании первой фрагмент играет следующий (без обрыва)', () => {
    playClip('/voice/talk_a.wav');
    playClip('/voice/talk_b.wav');
    FakeAudio.instances[0].end();
    expect(FakeAudio.instances).toHaveLength(2);
    expect(FakeAudio.instances[1].src).toBe('/voice/talk_b.wav');
    expect(FakeAudio.instances[0].paused).toBe(false);
  });

  it('очередь ограничена: лишние фразы отбрасываются', () => {
    playClip('/voice/talk_a.wav');
    for (let i = 0; i < 10; i += 1) playClip(`/voice/talk_x${i}.wav`);
    // Последовательно завершаем фрагменты, пока не упрёмся в потолок очереди.
    for (let guard = 0; guard < 12; guard += 1) {
      const last = FakeAudio.instances[FakeAudio.instances.length - 1];
      if (last === undefined) break;
      last.end();
    }
    // Максимум: 1 играющий + MAX_QUEUE (3) в очереди = 4 запуска; хвост отброшен.
    expect(FakeAudio.instances.length).toBeLessThanOrEqual(4);
  });

  it('onStarted вызывается, когда фрагмент действительно начал звучать', async () => {
    const started: string[] = [];
    playClip('/voice/talk_a.wav', (path) => started.push(path));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(started).toEqual(['/voice/talk_a.wav']);
  });

  it('whenAudioIdle разрешается сразу, когда эфир свободен', async () => {
    expect(isAudioBusy()).toBe(false);
    await expect(whenAudioIdle()).resolves.toBeUndefined();
  });

  it('whenAudioIdle ждёт, пока закончат звук и очередь', async () => {
    playClip('/voice/talk_a.wav');
    playClip('/voice/talk_b.wav');
    let resolved = false;
    const done = whenAudioIdle().then(() => {
      resolved = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(resolved).toBe(false);

    FakeAudio.instances[0].end(); // a закончился, начался b
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(resolved).toBe(false);

    FakeAudio.instances[1].end(); // b закончился, эфир пуст
    await done;
    expect(resolved).toBe(true);
    expect(isAudioBusy()).toBe(false);
  });

  it('whenAudioIdle имеет страховочный таймаут (звук не смог запуститься)', async () => {
    playClip('/voice/talk_a.wav'); // фрагмент «звучит» и не заканчивается
    const started = Date.now();
    await whenAudioIdle(30);
    expect(resolvedAfter(started)).toBe(true);
  });

  it('stopClip разрешает ожидающих тишины', async () => {
    playClip('/voice/talk_a.wav');
    let resolved = false;
    const done = whenAudioIdle().then(() => {
      resolved = true;
    });
    stopClip();
    await done;
    expect(resolved).toBe(true);
  });

  it('stopClip обрывает текущий фрагмент и чистит очередь', () => {
    playClip('/voice/talk_a.wav');
    playClip('/voice/talk_b.wav');
    stopClip();
    expect(FakeAudio.instances[0].paused).toBe(true);
    // Очередь пуста: новый фрагмент играет сразу, а не после «b».
    playClip('/voice/talk_c.wav');
    expect(FakeAudio.instances).toHaveLength(2);
    expect(FakeAudio.instances[1].src).toBe('/voice/talk_c.wav');
    FakeAudio.instances[1].end();
    expect(FakeAudio.instances).toHaveLength(2);
  });
});