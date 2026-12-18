import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PHRASES,
  RANK_QUESTION_PHRASES,
  pickPhrase,
  pickQuestionPhrase,
  type Phrase,
  type PhraseEvent,
} from '../phrases';
import type { Rank } from '../types';

const EVENTS = Object.keys(PHRASES) as PhraseEvent[];
const RANKS = Object.keys(RANK_QUESTION_PHRASES) as Rank[];

describe('каталог фраз go_fish_full', () => {
  it('у каждого события есть фразы, у каждой — id, говорящий и путь к wav', () => {
    for (const event of EVENTS) {
      const phrases = PHRASES[event];
      expect(phrases.length).toBeGreaterThan(0);
      for (const phrase of phrases) {
        expect(phrase.id).toMatch(/^\d{5}$/);
        expect(['my', 'enemy']).toContain(phrase.speaker);
        expect(phrase.audio).toBe(
          `${import.meta.env.BASE_URL}voice/${phrase.speaker}/talk_${phrase.id}.wav`,
        );
        expect(phrase.text.length).toBeGreaterThan(0);
      }
    }
  });

  it('события озвучивает говорящий по смыслу события', () => {
    // Забор/сундучок/победа игрока — его реплики; забор и сундучок врага — его.
    for (const event of ['yourCapture', 'yourChest', 'win', 'draw'] as const) {
      expect(PHRASES[event].every((p) => p.speaker === 'my'), event).toBe(true);
    }
    for (const event of ['opponentChest', 'lose', 'yourTurn'] as const) {
      expect(PHRASES[event].every((p) => p.speaker === 'enemy'), event).toBe(true);
    }
  });

  it('реплики про взять карту удалены: соответствующих событий нет в каталоге', () => {
    // Реплики «берите карту…» не бьются с персонажами — события озвучки
    // добора и забора соперника удалены из каталога.
    const events = Object.keys(PHRASES);
    expect(events).not.toContain('opponentCapture');
    expect(events).not.toContain('yourDrawCard');
    expect(events).not.toContain('opponentDrawCard');
    for (const phrases of Object.values(PHRASES)) {
      for (const phrase of phrases) {
        expect(phrase.text.toLowerCase()).not.toMatch(
          /(берите|взять|взят)\s+карту|карту\b.*колод/i,
        );
      }
    }
  });

  it('вопросы покрывают все ранги игры (6…A) и есть у обоих говорящих', () => {
    expect(RANKS.sort()).toEqual(['10', '6', '7', '8', '9', 'A', 'J', 'K', 'Q']);
    for (const rank of RANKS) {
      const pair = RANK_QUESTION_PHRASES[rank];
      expect(pair.my.speaker).toBe('my');
      expect(pair.enemy.speaker).toBe('enemy');
      expect(pair.my.text.length).toBeGreaterThan(0);
      expect(pair.enemy.text.length).toBeGreaterThan(0);
    }
  });

  it('все referenced wav-файлы лежат в public/voice/my|enemy', () => {
    const dir = resolve(__dirname, '../../../public/voice');
    const available = new Set<string>();
    for (const side of ['my', 'enemy']) {
      for (const file of readdirSync(resolve(dir, side))) available.add(`${side}/${file}`);
    }
    const referenced = new Set<string>();
    const collect = (phrase: Phrase): void => {
      // Отбрасываем базовый путь сборки, оставляем «<speaker>/talk_*.wav».
      referenced.add(phrase.audio.replace(/^.*\/voice\//, ''));
    };
    for (const phrases of Object.values(PHRASES)) phrases.forEach(collect);
    for (const rank of RANKS) {
      collect(RANK_QUESTION_PHRASES[rank].my);
      collect(RANK_QUESTION_PHRASES[rank].enemy);
    }
    for (const audio of referenced) {
      expect(available.has(audio), audio).toBe(true);
    }
  });

  it('pickPhrase детерминирован и зажимает границы', () => {
    expect(pickPhrase('win', 0)).toBe(PHRASES.win[0]);
    expect(pickPhrase('win', 0.9999)).toBe(PHRASES.win[PHRASES.win.length - 1]);
    expect(pickPhrase('win', -5)).toBe(PHRASES.win[0]);
    expect(pickPhrase('win', 5)).toBe(PHRASES.win[PHRASES.win.length - 1]);
  });

  it('pickQuestionPhrase берёт реплику спрашивающего', () => {
    // Игрок спрашивает — его реплика; соперник — его.
    expect(pickQuestionPhrase('7', 0)).toBe(RANK_QUESTION_PHRASES['7'].my);
    expect(pickQuestionPhrase('7', 1)).toBe(RANK_QUESTION_PHRASES['7'].enemy);
    expect(pickQuestionPhrase('Q', 0).id).toBe('02050');
    expect(pickQuestionPhrase('Q', 1).id).toBe('02063');
  });
});
