import { describe, expect, it } from 'vitest';
import { NARRATOR_LINES, pickNarratorLine, type VoiceEvent } from '../narrator';

const EVENTS: readonly VoiceEvent[] = [
  'briefing',
  'yourCapture',
  'opponentCapture',
  'yourChest',
  'opponentChest',
  'win',
  'lose',
  'draw',
];

describe('narrator', () => {
  it('pickNarratorLine детерминирован и выбирает из списка', () => {
    for (const event of EVENTS) {
      const lines = NARRATOR_LINES[event];
      expect(pickNarratorLine(event, 0)).toBe(lines[0]);
      expect(pickNarratorLine(event, 0.9999)).toBe(lines[lines.length - 1]);
    }
  });

  it('pickNarratorLine зажимает границы roll', () => {
    expect(pickNarratorLine('win', -5)).toBe(NARRATOR_LINES.win[0]);
    expect(pickNarratorLine('win', 5)).toBe(NARRATOR_LINES.win[NARRATOR_LINES.win.length - 1]);
  });

  it('у каждого события есть непустые реплики без упоминаний агентов и операций', () => {
    for (const event of EVENTS) {
      const lines = NARRATOR_LINES[event];
      expect(lines.length).toBeGreaterThan(0);
      for (const line of lines) {
        expect(line.trim().length).toBeGreaterThan(0);
        expect(line).not.toMatch(/агент|лис|сухое|молоко|операция/i);
      }
    }
  });
});