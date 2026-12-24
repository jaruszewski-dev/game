// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button, ButtonLink } from './button';
import { CostButton } from './cost-button';
import { Counter } from './counter';
import { ErrorMessage } from './error-message';
import { GameWindow } from './game-window';
import { ICON_NAMES, Icon } from './icon';
import { ProgressBar } from './progress-bar';
import { SelectField } from './select-field';
import { TextField } from './text-field';

afterEach(cleanup);

/** Treść elementów wskazanych przez `aria-describedby`. */
const descriptionOf = (element: HTMLElement) =>
  (element.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent);

describe('Button', () => {
  it('ma nazwę z treści i nie wysyła formularza bez type="submit"', () => {
    render(<Button icon="coin">Kup</Button>);
    expect(screen.getByRole('button', { name: 'Kup' }).getAttribute('type')).toBe('button');
  });

  it('z samą ikoną bierze nazwę z aria-label', () => {
    render(<Button icon="close" aria-label="Zamknij" />);
    expect(screen.getByRole('button', { name: 'Zamknij' })).toBeDefined();
  });

  it('nieaktywny nie reaguje na kliknięcie', () => {
    const onClick = vi.fn();
    render(
      <>
        <Button onClick={onClick}>Tak</Button>
        <Button onClick={onClick} disabled>
          Nie
        </Button>
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Nie' }));
    expect(onClick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Tak' }));
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe('ButtonLink', () => {
  it('jest linkiem z nazwą z treści', () => {
    render(
      <ButtonLink href="/login" icon="house">
        Zaloguj się
      </ButtonLink>,
    );
    const link = screen.getByRole('link', { name: 'Zaloguj się' });
    expect(link.getAttribute('href')).toBe('/login');
    expect(link.className).toContain('ui-button');
  });
});

describe('CostButton', () => {
  it('ma nazwę z czynności i kosztu, a nieaktywny nie reaguje', () => {
    const onClick = vi.fn();
    const costs = [{ icon: 'energy', label: 'Energia', value: 2 }] as const;
    const { rerender } = render(
      <CostButton costs={costs} onClick={onClick}>
        Oczyść
      </CostButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Oczyść Energia: 2' }));
    expect(onClick).toHaveBeenCalledOnce();
    rerender(
      <CostButton costs={costs} onClick={onClick} disabled>
        Oczyść
      </CostButton>,
    );
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe('TextField', () => {
  it('łączy etykietę i podpowiedź z polem', () => {
    render(<TextField label="Hasło" hint="Co najmniej 8 znaków" type="password" />);
    const input = screen.getByLabelText('Hasło');
    expect(input.getAttribute('type')).toBe('password');
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(descriptionOf(input)).toEqual(['Co najmniej 8 znaków']);
  });

  it('w stanie błędu jest oznaczone i opisane błędem', () => {
    render(<TextField label="E-mail" hint="Podpowiedź" error="Brak znaku @" />);
    const input = screen.getByRole('textbox', { name: 'E-mail' });
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(descriptionOf(input)).toEqual(['Podpowiedź', 'Brak znaku @']);
    expect(screen.getByRole('alert').textContent).toBe('Brak znaku @');
  });

  it('bywa nieaktywne', () => {
    render(<TextField label="Imię" disabled />);
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Imię' }).disabled).toBe(true);
  });
});

describe('SelectField', () => {
  it('ma nazwę, zgłasza wybór i błąd', () => {
    const onChange = vi.fn();
    render(
      <SelectField label="Uprawa" error="Wybierz" onChange={onChange}>
        <option value="wheat">Zboże</option>
        <option value="carrots">Marchew</option>
      </SelectField>,
    );
    const select = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Uprawa' });
    fireEvent.change(select, { target: { value: 'carrots' } });
    expect(onChange).toHaveBeenCalledOnce();
    expect(select.value).toBe('carrots');
    expect(select.getAttribute('aria-invalid')).toBe('true');
    expect(descriptionOf(select)).toEqual(['Wybierz']);
  });
});

describe('GameWindow', () => {
  it('ma nazwę z tytułu i zamyka się przyciskiem', () => {
    const onClose = vi.fn();
    render(
      <GameWindow title="Sklep" onClose={onClose} closeLabel="Zamknij">
        Treść
      </GameWindow>,
    );
    expect(screen.getByRole('region', { name: 'Sklep' })).toBeDefined();
    expect(screen.getByRole('heading', { level: 2, name: 'Sklep' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Zamknij' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('bez onClose nie ma przycisku', () => {
    render(<GameWindow title="Sklep" headingLevel={1} />);
    expect(screen.getByRole('heading', { level: 1 })).toBeDefined();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('ProgressBar', () => {
  it('podaje nazwę i wartości', () => {
    render(<ProgressBar label="Energia" value={13} max={20} valueText="13/20" />);
    const bar = screen.getByRole('progressbar', { name: 'Energia' });
    expect(bar.getAttribute('aria-valuenow')).toBe('13');
    expect(bar.getAttribute('aria-valuemax')).toBe('20');
    expect(bar.getAttribute('aria-valuetext')).toBe('13/20');
  });

  it.each([
    [-5, '0'],
    [150, '100'],
  ])('przycina %d do zakresu', (value, expected) => {
    render(<ProgressBar label="Wzrost" value={value} />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(expected);
  });
});

describe('Counter', () => {
  const renderCounter = (locale: string, value: number, max?: number) =>
    render(
      <NextIntlClientProvider locale={locale} timeZone="UTC">
        <Counter icon="coin" label="Monety" value={value} max={max} />
      </NextIntlClientProvider>,
    );

  it('czytnik dostaje całą liczbę w formacie języka, bębenki są ozdobą', () => {
    const { container } = renderCounter('en', 12450);
    expect(screen.getByText('12,450')).toBeDefined();
    expect(container.querySelectorAll('.ui-counter-drum')).toHaveLength(5);
    expect(container.querySelector('.ui-counter-drums')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('z limitem pokazuje „wartość/maksimum”', () => {
    renderCounter('pl', 13, 20);
    expect(screen.getByText('13/20')).toBeDefined();
  });
});

describe('Icon', () => {
  it.each(ICON_NAMES)('%s: z etykietą jest obrazem, bez niej ozdobą', (name) => {
    const { container } = render(<Icon name={name} />);
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    render(<Icon name={name} label="Opis" />);
    expect(screen.getByRole('img', { name: 'Opis' })).toBeDefined();
  });

  it('ma różne rysunki odtwarzania i pauzy', () => {
    expect(ICON_NAMES).toEqual(expect.arrayContaining(['play', 'pause']));
    const drawings = ICON_NAMES.map(
      (name) => render(<Icon name={name} />).container.querySelector('svg')?.innerHTML,
    );
    expect(new Set(drawings).size).toBe(ICON_NAMES.length);
  });
});

describe('ErrorMessage', () => {
  it('jest ogłaszany i może mieć przycisk', () => {
    render(
      <ErrorMessage title="Brak połączenia" action={<Button>Ponów</Button>}>
        Sprawdź sieć
      </ErrorMessage>,
    );
    expect(screen.getByRole('alert').textContent).toContain('Brak połączenia');
    expect(screen.getByRole('alert').textContent).toContain('Sprawdź sieć');
    expect(screen.getByRole('button', { name: 'Ponów' })).toBeDefined();
  });
});
