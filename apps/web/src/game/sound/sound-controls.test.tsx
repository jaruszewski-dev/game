// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { messages } from '../../messages';
import { createGameAudio } from './game-audio';
import { SoundControls } from './sound-controls';

let width = 1280;
let resized = new Set<() => void>();

/** Rozumie tylko `min-width`. */
const matchMedia = (query: string) => ({
  get matches() {
    return width >= Number(/min-width: (\d+)px/.exec(query)?.[1]);
  },
  addEventListener: (_type: string, listener: () => void) => resized.add(listener),
  removeEventListener: (_type: string, listener: () => void) => resized.delete(listener),
});

const resize = (next: number) =>
  act(() => {
    width = next;
    for (const listener of resized) listener();
  });

function renderControls() {
  const audio = createGameAudio();
  const stop = vi.fn();
  const start = vi.spyOn(audio, 'start').mockReturnValue(stop);
  const view = render(
    <NextIntlClientProvider locale="pl" messages={messages.pl} timeZone="UTC">
      <SoundControls audio={audio} />
    </NextIntlClientProvider>,
  );
  return { audio, start, stop, ...view };
}

beforeEach(() => {
  width = 1280;
  resized = new Set();
  vi.stubGlobal('matchMedia', matchMedia);
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('wyłączniki dźwięku', () => {
  it('dźwięk działa od ich pokazania do zniknięcia', () => {
    const { start, stop, unmount } = renderControls();
    expect(start).toHaveBeenCalledTimes(1);
    expect(stop).not.toHaveBeenCalled();
    unmount();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('milknie, gdy okno jest za wąskie na grę, i wraca po poszerzeniu', () => {
    const { start, stop } = renderControls();
    resize(1279);
    expect(stop).toHaveBeenCalledTimes(1);
    resize(1280);
    expect(start).toHaveBeenCalledTimes(2);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('w wąskim oknie nie startuje', () => {
    width = 1000;
    expect(renderControls().start).not.toHaveBeenCalled();
  });

  it('przełączenie nie zaczyna dźwięku od nowa', () => {
    const { audio, start } = renderControls();
    const music = screen.getByRole('button', { name: 'Muzyka' });
    fireEvent.click(music);
    expect(music.getAttribute('aria-pressed')).toBe('false');
    expect(audio.settings.getState()).toEqual({ music: false, effects: true });
    expect(start).toHaveBeenCalledTimes(1);
  });
});
