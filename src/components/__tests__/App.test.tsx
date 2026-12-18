import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';

describe('App', () => {
  it('только 3D-версия: сцена во весь экран, HUD сверху, нижнего текстового блока нет', () => {
    render(<App />);
    // 3D-стол занимает весь экран; в jsdom WebGL недоступен — показываем заглушку.
    expect(screen.getByLabelText('3D-стол: карты, колода и сундучки')).toBeInTheDocument();
    expect(screen.getByText(/3D-стол недоступен/)).toBeInTheDocument();
    // Управление — верхний HUD: новая игра и звук.
    // У кнопки aria-label «Начать новую игру» — он и есть accessible name.
    expect(screen.getByRole('button', { name: /Начать новую игру/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /звук/i })).toBeInTheDocument();
    // Кнопки «Голос» (панель настроек озвучки) больше нет.
    expect(screen.queryByRole('button', { name: 'Настройки озвучки' })).toBeNull();
    // Индикатор хода на месте (человек ходит первым).
    expect(
      screen.getByText('Ваш ход: выберите достоинство для вопроса'),
    ).toBeInTheDocument();
    // 2D-раскладки больше нет: ни шапки, ни руки игрока, ни переключателя вида.
    expect(screen.queryByRole('heading', { name: /Сундучки/ })).toBeNull();
    expect(screen.queryByLabelText(/Ваша рука/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Переключиться/ })).toBeNull();
    // Нижний текстовый блок (сундучки + подсказки действий) убран.
    expect(screen.queryByText(/сундучков:/)).toBeNull();
    expect(screen.queryByText(/Ваш ход\. Нажмите/)).toBeNull();
    // Старые темы не упоминаются.
    expect(screen.queryByText(/Агент|Лис|Сухое|Молоко/)).not.toBeInTheDocument();
  });
});