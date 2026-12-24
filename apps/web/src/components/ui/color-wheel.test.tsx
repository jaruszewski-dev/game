// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ColorWheel } from './color-wheel';
import { RangeField } from './range-field';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const LABELS = { hue: 'Odcień', saturation: 'Nasycenie', brightness: 'Jasność' };
type SliderId = keyof typeof LABELS;

const slider = (id: SliderId) => screen.getByRole<HTMLInputElement>('slider', { name: LABELS[id] });
const slide = (id: SliderId, value: number) =>
  fireEvent.change(slider(id), { target: { value: String(value) } });
const sliderValues = () => [
  slider('hue').value,
  slider('saturation').value,
  slider('brightness').value,
];

/** Rodzic trzyma kolor tak jak kreator. */
function Parent({ initial, onChange }: { initial: string; onChange: (hex: string) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <ColorWheel
      label="Kolor włosów"
      labels={LABELS}
      value={value}
      onChange={(hex) => {
        onChange(hex);
        setValue(hex);
      }}
    />
  );
}

function renderControlled(initial: string) {
  const onChange = vi.fn<(hex: string) => void>();
  render(<Parent initial={initial} onChange={onChange} />);
  return onChange;
}

describe('RangeField', () => {
  it('jest suwakiem z nazwą, opisem błędu i zgłasza zmianę', () => {
    const onChange = vi.fn();
    render(
      <RangeField
        label="Głośność"
        min={0}
        max={10}
        value={3}
        error="Za cicho"
        onChange={onChange}
      />,
    );
    const input = screen.getByRole<HTMLInputElement>('slider', { name: 'Głośność' });
    expect([input.min, input.max, input.value]).toEqual(['0', '10', '3']);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toBe('Za cicho');
    expect(input.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id);
    fireEvent.change(input, { target: { value: '7' } });
    expect(onChange).toHaveBeenCalledOnce();
  });

  it('bywa nieaktywny', () => {
    render(<RangeField label="Głośność" disabled />);
    expect(screen.getByRole<HTMLInputElement>('slider').disabled).toBe(true);
  });
});

describe('ColorWheel: suwaki', () => {
  it('grupa ma nazwę, a suwaki nazwy, zakresy i wartości koloru', () => {
    renderControlled('#4080c0');
    const group = within(screen.getByRole('group', { name: 'Kolor włosów' }));
    expect(group.getAllByRole('slider')).toHaveLength(3);
    expect([slider('hue').min, slider('hue').max]).toEqual(['0', '359']);
    for (const id of ['saturation', 'brightness'] as const) {
      expect([slider(id).min, slider(id).max]).toEqual(['0', '100']);
    }
    expect(sliderValues()).toEqual(['210', '67', '75']);
  });

  it.each([
    ['hue', 120, '#00ff00'],
    ['saturation', 0, '#ffffff'],
    ['brightness', 20, '#330000'],
  ] as const)('%s ustawiony na %d zgłasza %s', (id, value, hex) => {
    const onChange = renderControlled('#ff0000');
    slide(id, value);
    expect(onChange.mock.calls).toEqual([[hex]]);
    expect(slider(id).value).toBe(String(value));
  });

  it('samo wyświetlenie nie zgłasza zmiany', () => {
    expect(renderControlled('#4080c1')).not.toHaveBeenCalled();
  });

  it('odcień zaokrąglony do 360 pokazuje jako 0', () => {
    renderControlled('#ff0001');
    expect(slider('hue').value).toBe('0');
  });

  it('przejście przez czerń zachowuje odcień i nasycenie', () => {
    const onChange = renderControlled('#4080c0');
    slide('brightness', 0);
    expect(onChange).toHaveBeenLastCalledWith('#000000');
    expect(sliderValues()).toEqual(['210', '67', '0']);
    slide('brightness', 100);
    expect(onChange).toHaveBeenLastCalledWith('#55aaff');
  });

  it('przejście przez szarość zachowuje odcień', () => {
    const onChange = renderControlled('#4080c0');
    slide('saturation', 0);
    expect(onChange).toHaveBeenLastCalledWith('#c0c0c0');
    slide('saturation', 100);
    expect(onChange).toHaveBeenLastCalledWith('#0060c0');
  });

  it('odcień wybrany przy czerni działa po rozjaśnieniu', () => {
    const onChange = renderControlled('#ff0000');
    slide('brightness', 0);
    slide('hue', 240);
    expect(slider('hue').value).toBe('240');
    slide('brightness', 100);
    expect(onChange).toHaveBeenLastCalledWith('#0000ff');
  });
});

describe('ColorWheel: wartość z zewnątrz', () => {
  const wheel = (value: string, onChange = vi.fn()) => (
    <ColorWheel label="Kolor włosów" labels={LABELS} value={value} onChange={onChange} />
  );

  it('nowa wartość przestawia suwaki bez zgłaszania zmiany', () => {
    const onChange = vi.fn();
    const { rerender } = render(wheel('#ff0000', onChange));
    rerender(wheel('#4080c0', onChange));
    expect(sliderValues()).toEqual(['210', '67', '75']);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('przyjmuje zapis wielkimi literami', () => {
    render(wheel('#4080C0'));
    expect(sliderValues()).toEqual(['210', '67', '75']);
  });
});

describe('ColorWheel: wskaźnik', () => {
  const captured = new Set<number>();

  beforeEach(() => {
    captured.clear();
    // jsdom nie liczy układu i nie zna przechwytywania wskaźnika.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(100, 50, 200, 200),
    );
    Object.assign(Element.prototype, {
      setPointerCapture: (id: number) => captured.add(id),
      releasePointerCapture: (id: number) => captured.delete(id),
      hasPointerCapture: (id: number) => captured.has(id),
    });
  });

  /** Koło ma środek w (200, 150) i promień 100. Jest pierwszym elementem ukrytym przed czytnikiem. */
  function surface() {
    const element = screen.getByRole('group').querySelector('[aria-hidden="true"]');
    if (!element) throw new Error('Brak powierzchni koła');
    return element;
  }
  const at = (clientX: number, clientY: number) => ({ clientX, clientY, pointerId: 1 });

  it('naciśnięcie i przeciąganie, także poza koło, zmienia odcień i nasycenie, nie jasność', () => {
    const onChange = renderControlled('#4080c0');
    fireEvent.pointerDown(surface(), { ...at(300, 150), button: 0, buttons: 1 });
    expect(onChange).toHaveBeenLastCalledWith('#60c000');
    fireEvent.pointerMove(surface(), { ...at(200, 900), button: -1, buttons: 1 });
    expect(onChange).toHaveBeenLastCalledWith('#00c0c0');
    fireEvent.pointerMove(surface(), { ...at(200, 150), button: -1, buttons: 1 });
    expect(onChange).toHaveBeenLastCalledWith('#c0c0c0');
  });

  it('po puszczeniu ruch nic nie zmienia', () => {
    const onChange = renderControlled('#4080c0');
    fireEvent.pointerDown(surface(), { ...at(300, 150), button: 0, buttons: 1 });
    fireEvent.pointerUp(surface(), { ...at(300, 150), button: 0, buttons: 0 });
    // Przeglądarka sama zwalnia przechwycenie po puszczeniu.
    captured.clear();
    fireEvent.lostPointerCapture(surface(), { pointerId: 1 });
    onChange.mockClear();
    fireEvent.pointerMove(surface(), { ...at(200, 200), button: -1, buttons: 0 });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('nieaktywne nie reaguje na wskaźnik, a suwaki są wyłączone', () => {
    const onChange = vi.fn();
    render(
      <ColorWheel
        label="Kolor włosów"
        labels={LABELS}
        value="#4080c0"
        onChange={onChange}
        disabled
      />,
    );
    fireEvent.pointerDown(surface(), { ...at(300, 150), button: 0, buttons: 1 });
    fireEvent.pointerMove(surface(), { ...at(200, 200), button: -1, buttons: 1 });
    expect(onChange).not.toHaveBeenCalled();
    expect(slider('hue').matches(':disabled')).toBe(true);
  });

  it('prawy przycisk nic nie zmienia', () => {
    const onChange = renderControlled('#4080c0');
    fireEvent.pointerDown(surface(), { ...at(300, 150), button: 2, buttons: 2 });
    expect(onChange).not.toHaveBeenCalled();
  });
});
