import { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { chestsWord } from '../../game/labels';
import { useGameStore } from '../../store/gameStore';
import styles from './ResultModal.module.css';

/**
 * Модалка итогов партии: появление — spring. Закрывается по Esc
 * и кнопкой «Закрыть»; «Сыграть ещё» начинает новую партию.
 */
export function ResultModal() {
  const game = useGameStore((s) => s.game);
  const dismissed = useGameStore((s) => s.resultDismissed);
  const newGame = useGameStore((s) => s.newGame);
  const dismissResult = useGameStore((s) => s.dismissResult);
  const reduced = useReducedMotion();

  const result = game.result;
  const open = game.phase === 'finished' && result !== null && !dismissed;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismissResult();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, dismissResult]);

  return (
    <AnimatePresence>
      {open && result !== null && (
        <motion.div
          className={styles.overlay}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Итоги партии"
            className={styles.modal}
            initial={reduced ? false : { scale: 0.8, y: 48, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={reduced ? undefined : { scale: 0.9, opacity: 0 }}
            transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 300, damping: 24 }}
          >
            <h2 className={styles.heading}>Итоги партии</h2>
            <ul className={styles.results}>
              {game.players.map((player) => {
                const isWinner = result.winnerIds.includes(player.id);
                return (
                  <li
                    key={player.id}
                    className={`${styles.row} ${isWinner ? styles.winnerRow : ''}`}
                  >
                    <span>
                      {player.name}
                      {isWinner ? ' 🏆' : ''}
                    </span>
                    <span>
                      {player.chests.length} {chestsWord(player.chests.length)}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className={styles.winner}>
              {result.tie
                ? 'Ничья — у нескольких игроков по столько же сундучков!'
                : `Победитель: ${game.players[result.winnerIds[0]].name}!`}
            </p>
            <div className={styles.actions}>
              <button type="button" onClick={dismissResult}>
                Закрыть
              </button>
              <button type="button" autoFocus onClick={() => newGame()}>
                Сыграть ещё
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
