// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameDialog } from './dialog';

/**
 * jsdom nie zna `showModal` ani `close`. Atrapa odtwarza to, co robi Chromium: fokus wchodzi do
 * okna, `close()` oddaje go tylko, gdy okno jest jeszcze w dokumencie, a `close` przychodzi później.
 */
const previousFocus = new WeakMap<HTMLDialogElement, Element | null>();

function showModal(this: HTMLDialogElement) {
  if (this.open) {
    if (previousFocus.has(this)) return;
    throw new DOMException('Okno jest już otwarte', 'InvalidStateError');
  }
  previousFocus.set(this, document.activeElement);
  this.setAttribute('open', '');
  this.querySelector<HTMLElement>('[autofocus], button, a[href], input')?.focus();
}

function close(this: HTMLDialogElement) {
  if (!this.open) return;
  this.removeAttribute('open');
  const previous = previousFocus.get(this);
  previousFocus.delete(this);
  if (this.isConnected && previous instanceof HTMLElement) previous.focus();
  setTimeout(() => this.dispatchEvent(new Event('close')));
}

beforeEach(() => {
  Object.assign(HTMLDialogElement.prototype, { showModal, close });
  // jsdom nie liczy układu: okno zajmuje prostokąt od (100, 100) do (300, 300).
  vi.spyOn(HTMLDialogElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(100, 100, 200, 200),
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
});

/** Czeka na odroczone zdarzenie `close`. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));

const dialog = () => screen.getByRole<HTMLDialogElement>('dialog', { name: 'Karczowanie' });
const closeButton = () => screen.getByRole('button', { name: 'Zamknij' });

/** Esc jak w przeglądarce: klawisz, potem `cancel`, a gdy nikt go nie wstrzyma, zamknięcie. */
function pressEscape() {
  const target = dialog();
  if (!fireEvent.keyDown(document.activeElement ?? target, { key: 'Escape' })) return;
  if (fireEvent(target, new Event('cancel', { cancelable: true }))) act(() => target.close());
}

const WAYS_TO_CLOSE = [
  ['przyciskiem', () => fireEvent.click(closeButton())],
  ['klawiszem Esc', pressEscape],
  ['kliknięciem w tło', () => fireEvent.click(dialog(), { clientX: 10, clientY: 10 })],
] as const;

/** Rodzic pokazuje okno tak jak galeria: tylko gdy coś jest wybrane. */
function Parent({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Powiększ
      </button>
      {open && (
        <GameDialog
          title="Karczowanie"
          closeLabel="Zamknij"
          onClose={() => {
            onClose();
            setOpen(false);
          }}
        >
          <p>Treść okna</p>
        </GameDialog>
      )}
    </>
  );
}

async function openFromButton() {
  const onClose = vi.fn();
  render(<Parent onClose={onClose} />);
  const opener = screen.getByRole('button', { name: 'Powiększ' });
  opener.focus();
  fireEvent.click(opener);
  await settle();
  return { onClose, opener };
}

describe('GameDialog', () => {
  it('otwiera się modalnie, ma nazwę z tytułu i pokazuje treść', async () => {
    const modal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    const { onClose } = await openFromButton();
    expect(modal).toHaveBeenCalled();
    expect(dialog().open).toBe(true);
    expect(screen.getByRole('heading', { name: 'Karczowanie' })).toBeDefined();
    expect(dialog().contains(screen.getByText('Treść okna'))).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('po otwarciu fokus jest na przycisku zamknięcia', async () => {
    await openFromButton();
    expect(document.activeElement).toBe(closeButton());
  });

  it.each(WAYS_TO_CLOSE)('zamyka się %s: raz, i oddaje fokus', async (_way, closeIt) => {
    const { onClose, opener } = await openFromButton();
    closeIt();
    await settle();
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('kliknięcie w treść go nie zamyka', async () => {
    const { onClose } = await openFromButton();
    fireEvent.click(screen.getByText('Treść okna'), { clientX: 200, clientY: 200 });
    await settle();
    expect(onClose).not.toHaveBeenCalled();
    expect(dialog().open).toBe(true);
  });

  it('daje się otworzyć ponownie', async () => {
    const { opener } = await openFromButton();
    fireEvent.click(closeButton());
    await settle();
    fireEvent.click(opener);
    await settle();
    expect(dialog().open).toBe(true);
  });
});
