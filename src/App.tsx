import { ErrorBoundary } from './components/ErrorBoundary';
import { ResultModal } from './components/Modal/ResultModal';
import { TurnIndicator } from './components/TurnIndicator/TurnIndicator';
import { useAITurn } from './hooks/useAITurn';
import { useAutoAnswer } from './hooks/useAutoAnswer';
import { useNarratorVoice } from './hooks/useNarratorVoice';
import { useGameSounds } from './hooks/useSound';
import { useGameStore } from './store/gameStore';
import { Table3D } from './three/Table3D';
import styles from './App.module.css';

/**
 * Игра — только 3D-версия: WebGL-сцена стола занимает весь экран, управление —
 * компактный HUD сверху (новая игра, звук, индикатор хода). Вопрос задаётся
 * кликом по стопке карт на столе (см. Table3D).
 */
export function App() {
  useAITurn();
  useAutoAnswer();
  const caption = useNarratorVoice();
  const muted = useGameStore((s) => s.muted);
  const toggleMuted = useGameStore((s) => s.toggleMuted);
  const newGame = useGameStore((s) => s.newGame);
  useGameSounds(muted);

  return (
    <ErrorBoundary>
      <div className={styles.app}>
        {caption !== null && (
          <div className={styles.radioCaption} role="status" aria-live="polite">
            <span className={styles.radioTag} aria-hidden="true">
              📡 Озвучка
            </span>
            <span className={styles.radioText}>{caption}</span>
          </div>
        )}

        <div className={styles.fullscreen3d}>
          <section
            className={styles.table3dCanvas}
            aria-label="3D-стол: карты, колода и сундучки"
          >
            <Table3D />
          </section>

          <div className={styles.hud3dTop}>
            <button
              type="button"
              className={styles.hudButton}
              onClick={() => newGame()}
              aria-label="Начать новую игру"
            >
              Новая игра
            </button>
            <button
              type="button"
              className={styles.hudButton}
              onClick={toggleMuted}
              aria-pressed={muted}
              aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            >
              {muted ? '🔇 Звук выкл.' : '🔊 Звук вкл.'}
            </button>
            <TurnIndicator />
          </div>
        </div>

        <ResultModal />
      </div>
    </ErrorBoundary>
  );
}
