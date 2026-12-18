import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeState } from '../../game/__tests__/utils';
import { useGameStore } from '../../store/gameStore';
import { ResultModal } from '../Modal/ResultModal';

describe('ResultModal', () => {
  beforeEach(() => {
    const base = makeState({ hands: [[], [], [], []] });
    useGameStore.setState({
      game: {
        ...base,
        phase: 'finished',
        players: base.players.map((player, i) =>
          i === 1 ? { ...player, chests: [{ rank: '7' as const, cards: [] }] } : player,
        ),
        result: { winnerIds: [1], tie: false },
      },
      resultDismissed: false,
    });
  });

  it('показывает итоги партии с победителем', () => {
    render(<ResultModal />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Итоги партии')).toBeInTheDocument();
    expect(screen.getByText(/Победитель: Борис/)).toBeInTheDocument();
  });

  it('кнопка «Закрыть» скрывает модалку (store-флаг)', () => {
    render(<ResultModal />);
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(useGameStore.getState().resultDismissed).toBe(true);
  });

  it('кнопка «Сыграть ещё» начинает новую партию', () => {
    render(<ResultModal />);
    fireEvent.click(screen.getByRole('button', { name: 'Сыграть ещё' }));
    const game = useGameStore.getState().game;
    expect(game.phase).toBe('choose-rank');
    expect(useGameStore.getState().resultDismissed).toBe(false);
  });
});
