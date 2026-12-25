// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QuantityField } from './quantity-field';

afterEach(cleanup);

type Options = { value?: number; max?: number; disabled?: boolean };
type ParentProps = Required<Options> & { onChange: (value: number) => void };

/** Trzyma wybraną liczbę, jak okno rynku. */
function Parent({ value: initial, max, disabled, onChange }: ParentProps) {
  const [value, setValue] = useState(initial);
  return (
    <QuantityField
      label="Ile sztuk"
      value={value}
      max={max}
      disabled={disabled}
      decreaseLabel="Mniej"
      increaseLabel="Więcej"
      maxLabel="Wszystko"
      onChange={(next) => {
        onChange(next);
        setValue(next);
      }}
    />
  );
}

function renderField({ value = 1, max = 12, disabled = false }: Options = {}) {
  const onChange = vi.fn<(value: number) => void>();
  const { container } = render(
    <Parent value={value} max={max} disabled={disabled} onChange={onChange} />,
  );
  return { onChange, container };
}

const slider = () => screen.getByRole<HTMLInputElement>('slider', { name: 'Ile sztuk' });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('QuantityField', () => {
  it('to natywny suwak od 1 do maksimum, a liczbę widać też obok', () => {
    const { container } = renderField({ value: 7 });
    expect(slider().type).toBe('range');
    expect([slider().min, slider().max, slider().value]).toEqual(['1', '12', '7']);
    expect(['', '1']).toContain(slider().step);
    expect(container.textContent).toMatch(/(^|\D)7(\D|$)/);
  });

  it('suwak zgłasza liczbę, a nie napis', () => {
    const { onChange } = renderField();
    fireEvent.change(slider(), { target: { value: '5' } });
    expect(onChange.mock.calls).toEqual([[5]]);
    expect(slider().value).toBe('5');
  });

  it('przyciski zmieniają o jeden, a „Wszystko” ustawia maksimum', () => {
    const { onChange } = renderField({ value: 4 });
    click('Więcej');
    click('Więcej');
    click('Mniej');
    click('Wszystko');
    expect(onChange.mock.calls).toEqual([[5], [6], [5], [12]]);
    expect(slider().value).toBe('12');
  });

  it.each([
    ['od dołu', 1, 12, 'Mniej'],
    ['od góry', 12, 12, 'Więcej'],
    ['przy jednej sztuce od dołu', 1, 1, 'Mniej'],
    ['przy jednej sztuce od góry', 1, 1, 'Więcej'],
  ])('nie wychodzi poza zakres %s', (_name, value, max, button) => {
    const { onChange } = renderField({ value, max });
    click(button);
    expect(onChange.mock.calls.filter(([next]) => next < 1 || next > max)).toEqual([]);
    expect(slider().value).toBe(String(value));
  });

  it('nieaktywne nie reaguje, ale nadal pokazuje liczbę', () => {
    const { onChange } = renderField({ value: 4, disabled: true });
    expect(slider().disabled).toBe(true);
    expect(slider().value).toBe('4');
    const buttons = screen.getAllByRole<HTMLButtonElement>('button');
    expect(buttons).toHaveLength(3);
    for (const button of buttons) {
      expect(button.disabled).toBe(true);
      fireEvent.click(button);
    }
    expect(onChange).not.toHaveBeenCalled();
  });
});
