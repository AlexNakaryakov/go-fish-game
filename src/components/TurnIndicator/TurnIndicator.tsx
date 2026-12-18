import { useGameStore } from '../../store/gameStore';
import styles from './TurnIndicator.module.css';

/** Индикатор хода: кто действует сейчас и что от него требуется. */
export function TurnIndicator() {
  const game = useGameStore((s) => s.game);
  const { phase } = game;

  let text = '';
  switch (phase) {
    case 'finished':
      text = 'Партия окончена';
      break;
    case 'choose-rank':
      text = game.players[game.active].isHuman
        ? 'Ваш ход: выберите достоинство для вопроса'
        : `Ход: ${game.players[game.active].name}`;
      break;
    case 'await-presence': {
      const responder = game.interrogation?.responder ?? -1;
      const responderName = responder >= 0 ? game.players[responder].name : '—';
      text =
        responder >= 0 && game.players[responder].isHuman
          ? 'Вас спрашивают — рука отвечает автоматически'
          : `Отвечает: ${responderName}`;
      break;
    }
  }

  return (
    <div className={styles.indicator} role="status" aria-live="polite">
      <span className={styles.dot} aria-hidden="true" />
      {text}
    </div>
  );
}
