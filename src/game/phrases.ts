/**
 * Каталог реплик игры «Сундучки», собранный из файла go_fish_full.txt
 * (расшифровка озвучки карточной игры). Каждой фразе сопоставлен путь к
 * готовому аудиофрагменту: public/voice/my/talk_*.wav — реплики персонажа
 * игрока (Лис), public/voice/enemy/talk_*.wav — реплики врага (Свин/Борис).
 * Разделение на папки сделано по слуху: каждая фраза звучит от лица той
 * стороны, за которую она назначена в событиях ниже.
 *
 * Модуль чистый: только данные и детерминированный выбор фразы. Звук
 * произносит хук useNarratorVoice (см. utils/clip.ts); если аудио недоступно,
 * текст той же фразы озвучивается через TTS (utils/voices).
 */

import type { VoiceEvent } from './narrator';
import type { Rank } from './types';

/** Говорящий: «my» — персонаж игрока, «enemy» — персонаж соперника. */
export type Speaker = 'my' | 'enemy';

/** Реплика: идентификатор из расшифровки, говорящий, текст и путь к wav. */
export interface Phrase {
  readonly id: string;
  readonly speaker: Speaker;
  readonly text: string;
  readonly audio: string;
}

/**
 * Базовый путь сборки (Vite подставляет base из vite.config.ts): в dev это
 * «/», на GitHub Pages — «/go-fish-game/». Всегда заканчивается на «/».
 */
const BASE_URL = import.meta.env.BASE_URL.endsWith('/')
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`;

/** Путь к аудиофрагменту по идентификатору расшифровки и говорящему. */
function clip(speaker: Speaker, id: string): string {
  return `${BASE_URL}voice/${speaker}/talk_${id}.wav`;
}

function phrase(speaker: Speaker, id: string, text: string): Phrase {
  return { id, speaker, text, audio: clip(speaker, id) };
}

/** События, для которых есть фраза (собственные события + события narrator). */
export type PhraseEvent = VoiceEvent | 'yourTurn' | 'yourDrawCard' | 'opponentDrawCard';

/**
 * Фразы по событиям партии. Каждое событие озвучивает говорящий, который
 * действует в нём: ваш забор/сундучок/победа — реплики «my», забор врага,
 * его сундучок и финальные потёртости — «enemy». «Ваш ход» объявляет враг,
 * добор после ошибочного предположения озвучивает противоположная сторона:
 * ошибся игрок — подзатывает его враг («Берите карту»), ошибся враг —
 * комментирует игрок; брифинг — вводная (голоса смешанные).
 */
export const PHRASES: Record<PhraseEvent, readonly Phrase[]> = {
  briefing: [
    phrase('my', '01943', 'Какая интересная игра!'),
    phrase('enemy', '02082', 'Интересно, кто придумал игру в карты?'),
    phrase('enemy', '02083', 'Игра в карты возбуждает мой аппетит.'),
  ],
  yourTurn: [
    phrase('enemy', '02074', 'Ваш ход, мистер Лис.'),
    phrase('enemy', '02075', 'Ваш ход.'),
  ],
  yourCapture: [
    phrase('my', '01944', 'Я просто возьму это у вас.'),
    phrase('my', '01949', 'А вы говорили, что хорошо играете в карты.'),
    phrase('my', '01951', 'Мне нравится эта игра!'),
  ],
  opponentCapture: [
    phrase('enemy', '01954', 'Берите карту, сэр!'),
    phrase('enemy', '01956', 'Берите карту!'),
    phrase('enemy', '01959', 'Берите карту.'),
    phrase('enemy', '01961', 'Берите карту.'),
  ],
  yourChest: [
    phrase('my', '01950', 'Вот и собран один набор карт.'),
    phrase('my', '01953', 'Ах, как прекрасно!'),
    phrase('my', '02047', 'Я хочу предупредить вас, что раньше был чемпионом по игре в карты.'),
  ],
  opponentChest: [
    phrase('enemy', '01970', 'И я довольно неплохо играю в эту игру.'),
    phrase('enemy', '02085', 'Насколько я помню, я всегда обыгрывал моего младшего брата.'),
    phrase('enemy', '01963', 'Я собрал всю четвёрку.'),
    phrase('enemy', '01964', 'Ох, я отлично играю!'),
    phrase('enemy', '01965', 'Лучше просто не бывает!'),
  ],
  win: [
    phrase('my', '01935', 'Я снова выиграл!'),
    phrase('my', '01936', 'Наверное, это мой счастливый день.'),
    phrase('my', '01940', 'Мне всегда везёт в карточных играх.'),
  ],
  lose: [
    phrase('enemy', '01968', 'Надеюсь, поражение вас не расстроит.'),
    phrase('enemy', '02084', 'Я всегда говорил, что проигрывать тоже надо уметь.'),
    phrase('enemy', '01966', 'О, да!'),
    phrase('enemy', '01967', 'Мне везёт! Это точно!'),
  ],
  draw: [
    phrase('my', '01937', 'Ничья.'),
    phrase('my', '01938', 'Кажется, никто из нас не выиграл эту игру, мистер Свин.'),
  ],
  // Игрок ошибся предположением и берёт карту из колоды — подзатывает враг.
  yourDrawCard: [
    phrase('enemy', '01954', 'Берите карту, сэр!'),
    phrase('enemy', '01956', 'Берите карту!'),
    phrase('enemy', '01959', 'Берите карту.'),
    phrase('enemy', '01961', 'Берите карту.'),
  ],
  // Ошибся враг и берёт карту — комментирует игрок.
  opponentDrawCard: [
    phrase('my', '01939', 'Сначала мне нужно взять карту из колоды.'),
    phrase('my', '01941', 'Карту.'),
    phrase('my', '01948', 'Неплохой ход, но вам придётся взять карту.'),
    phrase('my', '02108', 'Мне нужно взять карту из колоды.'),
    phrase('my', '01945', 'Берите карту.'),
    phrase('my', '01947', 'Берите карту, мистер Свин.'),
  ],
};

/**
 * Вопросы соперника о достоинстве («У вас есть …?»): на каждое достоинство —
 * по две реплики, разложенные по папкам говорящих: «my» — когда спрашивает
 * игрок (клик по стопке), «enemy» — когда спраывает соперник. Рангов 2–5 в
 * игре нет, их фразы не используем. В расшифровке вопрос про королей был
 * искажён («Крэли», 02049/02062) — текст субтитров исправлен на «короли».
 */
export const RANK_QUESTION_PHRASES: Record<Rank, Readonly<Record<Speaker, Phrase>>> = {
  A: {
    my: phrase('my', '02048', 'У вас есть тузы?'),
    enemy: phrase('enemy', '02061', 'У вас есть тузы?'),
  },
  K: {
    my: phrase('my', '02049', 'У вас есть короли?'),
    enemy: phrase('enemy', '02062', 'У вас есть короли?'),
  },
  Q: {
    my: phrase('my', '02050', 'У вас есть дамы?'),
    enemy: phrase('enemy', '02063', 'У вас есть дамы?'),
  },
  J: {
    my: phrase('my', '02051', 'У вас есть валеты?'),
    enemy: phrase('enemy', '02064', 'У вас есть валеты?'),
  },
  '10': {
    my: phrase('my', '02052', 'У вас есть десятки?'),
    enemy: phrase('enemy', '02065', 'У вас есть десятки?'),
  },
  '9': {
    my: phrase('my', '02053', 'У вас есть девятки?'),
    enemy: phrase('enemy', '02066', 'У вас есть девятки?'),
  },
  '8': {
    my: phrase('my', '02054', 'У вас есть восьмёрки?'),
    enemy: phrase('enemy', '02067', 'У вас есть восьмёрки?'),
  },
  '7': {
    my: phrase('my', '02055', 'У вас есть семёрки?'),
    enemy: phrase('enemy', '02068', 'У вас есть семёрки?'),
  },
  '6': {
    my: phrase('my', '02056', 'У вас есть шестёрки?'),
    enemy: phrase('enemy', '02069', 'У вас есть шестёрки?'),
  },
};

/**
 * Детерминированный выбор фразы: roll ∈ [0, 1) (в проде — Math.random(),
 * в тестах — фиксированное значение). Границы зажаты, как в pickNarratorLine.
 */
export function pickPhrase(event: PhraseEvent, roll: number): Phrase {
  const phrases = PHRASES[event];
  const clamped = Math.min(Math.max(roll, 0), 0.999999);
  const index = Math.floor(clamped * phrases.length);
  return phrases[index] ?? phrases[0];
}

/**
 * Реплика-вопрос о достоинстве для спрашивающего: asker === 0 (игрок) —
 * фраза из папки «my», asker === 1 (соперник) — из папки «enemy». На каждый
 * ранг и каждого говорящего ровно одна реплика, выбор детерминирован.
 */
export function pickQuestionPhrase(rank: Rank, asker: number): Phrase {
  const side: Speaker = asker === 0 ? 'my' : 'enemy';
  return RANK_QUESTION_PHRASES[rank][side];
}
