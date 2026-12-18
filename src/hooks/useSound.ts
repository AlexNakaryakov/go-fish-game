import { useEffect, useRef } from 'react';
import { useGameStore } from '../store/gameStore';
import { getAudioContext } from '../utils/audio';

/**
 * Звуки без внешних файлов и тяжёлых зависимостей: короткие сигналы
 * синтезируются через WebAudio API (вместо Howler.js — см. README).
 * Кнопка mute в шапке отключает звук.
 */

type SoundName = 'draw' | 'capture' | 'chest' | 'finish';

function tone(
  frequency: number,
  startIn: number,
  duration: number,
  gain = 0.06,
  type: OscillatorType = 'sine',
): void {
  // Общий AudioContext из utils/audio: до первого жеста пользователя звук
  // не запускается (политика браузеров) — вместо предупреждений в консоли.
  const ctx = getAudioContext();
  if (ctx === null) return;
  const t0 = ctx.currentTime + startIn;
  const osc = ctx.createOscillator();
  const volume = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, t0);
  volume.gain.setValueAtTime(0.0001, t0);
  volume.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
  volume.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(volume);
  volume.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

const SOUND_PLAYERS: Record<SoundName, () => void> = {
  draw: () => {
    tone(320, 0, 0.09, 0.05, 'triangle');
  },
  capture: () => {
    tone(440, 0, 0.08);
    tone(554, 0.07, 0.08);
    tone(659, 0.14, 0.12);
  },
  chest: () => {
    tone(392, 0, 0.1, 0.05, 'square');
    tone(523, 0.09, 0.1, 0.05, 'square');
    tone(659, 0.18, 0.22, 0.05, 'square');
  },
  finish: () => {
    tone(523, 0, 0.12);
    tone(659, 0.12, 0.12);
    tone(784, 0.24, 0.12);
    tone(1047, 0.36, 0.3);
  },
};

/** Проигрывает звук на новые записи журнала (если звук не выключен). */
export function useGameSounds(muted: boolean): void {
  const game = useGameStore((s) => s.game);
  const lastId = useRef(-1);

  useEffect(() => {
    const last = game.log[game.log.length - 1];
    if (last === undefined || last.id === lastId.current) return;
    const firstRun = lastId.current === -1;
    lastId.current = last.id;
    if (muted || firstRun) return;
    if (
      last.kind === 'draw' ||
      last.kind === 'capture' ||
      last.kind === 'chest' ||
      last.kind === 'finish'
    ) {
      SOUND_PLAYERS[last.kind]();
    }
  }, [game, muted]);
}
