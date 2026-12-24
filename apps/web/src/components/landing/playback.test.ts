import { describe, expect, it } from 'vitest';
import {
  initialPlayback,
  type PlaybackEvent,
  playbackButton,
  playbackReducer,
  shouldPlay,
} from './playback';

const after = (...events: PlaybackEvent[]) => events.reduce(playbackReducer, initialPlayback);

const onScreen = (value: boolean): PlaybackEvent => ({ type: 'onScreen', value });
const tabVisible = (value: boolean): PlaybackEvent => ({ type: 'tabVisible', value });
const reducedMotion = (value: boolean): PlaybackEvent => ({ type: 'reducedMotion', value });
/** Zdarzenia `play` i `pause` elementu wideo. */
const playing = (value: boolean): PlaybackEvent => ({ type: 'playing', value });
const refused = (errorName: string): PlaybackEvent => ({ type: 'refused', errorName });
const toggle: PlaybackEvent = { type: 'toggle' };
const failed: PlaybackEvent = { type: 'failed' };

const normal = [reducedMotion(false), tabVisible(true), onScreen(true)];
const reduced = [reducedMotion(true), tabVisible(true), onScreen(true)];

describe('shouldPlay: start', () => {
  it('samo startuje na ekranie i w widocznej karcie', () => {
    expect(shouldPlay(after(...normal))).toBe(true);
  });

  it('nie startuje, zanim wiadomo, czy animacje są ograniczone', () => {
    expect(shouldPlay(initialPlayback)).toBe(false);
    expect(shouldPlay(after(tabVisible(true), onScreen(true)))).toBe(false);
  });

  it('przy ograniczonych animacjach czeka na przycisk', () => {
    expect(shouldPlay(after(...reduced))).toBe(false);
    expect(shouldPlay(after(...reduced, toggle))).toBe(true);
  });
});

describe.each([
  ['poza ekranem', onScreen],
  ['w ukrytej karcie', tabVisible],
])('shouldPlay: %s', (_where, visible) => {
  it('zatrzymuje się i wraca samo', () => {
    const away = [...normal, playing(true), visible(false), playing(false)];
    expect(shouldPlay(after(...away))).toBe(false);
    expect(shouldPlay(after(...away, visible(true)))).toBe(true);
  });

  it('pauza gracza zostaje po powrocie', () => {
    const state = after(...normal, playing(true), toggle, playing(false), visible(false));
    expect(shouldPlay(playbackReducer(state, visible(true)))).toBe(false);
  });

  it('odtwarzanie włączone przez gracza mimo ograniczonych animacji wraca', () => {
    const state = after(...reduced, toggle, playing(true), visible(false), playing(false));
    expect(shouldPlay(state)).toBe(false);
    expect(shouldPlay(playbackReducer(state, visible(true)))).toBe(true);
  });
});

it('gra tylko, gdy jest i na ekranie, i w widocznej karcie', () => {
  const hidden = after(...normal, onScreen(false), tabVisible(false));
  expect(shouldPlay(playbackReducer(hidden, onScreen(true)))).toBe(false);
  expect(shouldPlay(playbackReducer(hidden, tabVisible(true)))).toBe(false);
});

describe('zmiana ustawienia animacji kasuje wybór gracza', () => {
  it('włączone ograniczenie zatrzymuje wideo puszczone przyciskiem', () => {
    const state = after(...normal, playing(true), toggle, playing(false), toggle, playing(true));
    expect(shouldPlay(state)).toBe(true);
    expect(shouldPlay(playbackReducer(state, reducedMotion(true)))).toBe(false);
  });

  it('wyłączone ograniczenie puszcza wideo zatrzymane przyciskiem', () => {
    const state = after(...reduced, toggle, playing(true), toggle, playing(false));
    expect(shouldPlay(state)).toBe(false);
    expect(shouldPlay(playbackReducer(state, reducedMotion(false)))).toBe(true);
  });
});

describe('playbackButton', () => {
  it('idzie za tym, co wideo naprawdę robi', () => {
    expect(playbackButton(after(...normal))).toBe('play');
    expect(playbackButton(after(...normal, playing(true)))).toBe('pause');
    expect(playbackButton(after(...normal, playing(true), playing(false)))).toBe('play');
  });

  it('przełącza w obie strony', () => {
    const paused = after(...normal, playing(true), toggle, playing(false));
    expect(shouldPlay(paused)).toBe(false);
    expect(playbackButton(paused)).toBe('play');
    expect(shouldPlay(playbackReducer(paused, toggle))).toBe(true);
  });
});

describe('odmowa odtwarzania', () => {
  it('NotAllowedError zostawia przycisk odtwarzania, który działa', () => {
    const state = after(...normal, playing(true), refused('NotAllowedError'));
    expect(playbackButton(state)).toBe('play');
    expect(shouldPlay(playbackReducer(state, toggle))).toBe(true);
  });

  it('AbortError, czyli przerwany start, niczego nie zmienia', () => {
    const state = after(...normal, playing(true));
    expect(playbackReducer(state, refused('AbortError'))).toEqual(state);
  });
});

describe('błąd wideo', () => {
  it('chowa przycisk i niczego już nie odtwarza', () => {
    const state = after(...normal, playing(true), failed);
    expect(playbackButton(state)).toBeNull();
    expect(shouldPlay(state)).toBe(false);
  });

  it('nie mija po przewinięciu, zdarzeniach wideo ani zmianie animacji', () => {
    const later = [playing(false), onScreen(false), onScreen(true), reducedMotion(true)];
    const state = after(...normal, failed, ...later, reducedMotion(false));
    expect(playbackButton(state)).toBeNull();
    expect(shouldPlay(state)).toBe(false);
  });
});
