/** Kiedy wideo ma grać i co pokazuje przycisk. Bez dostępu do przeglądarki. */
type Playback = {
  onScreen: boolean;
  tabVisible: boolean;
  /** `undefined`, dopóki przeglądarka nie poda ustawienia: do tego czasu nic nie rusza. */
  reducedMotion: boolean | undefined;
  /** Ostatnia decyzja gracza; bez niej decyduje ustawienie animacji. */
  choice: 'play' | 'pause' | undefined;
  /** Co wideo naprawdę robi, według jego zdarzeń. */
  playing: boolean;
  failed: boolean;
};

export type PlaybackEvent =
  | { type: 'onScreen' | 'tabVisible' | 'reducedMotion' | 'playing'; value: boolean }
  | { type: 'refused'; errorName: string }
  | { type: 'toggle' | 'failed' };

export const initialPlayback: Playback = {
  onScreen: false,
  tabVisible: false,
  reducedMotion: undefined,
  choice: undefined,
  playing: false,
  failed: false,
};

export function playbackReducer(state: Playback, event: PlaybackEvent): Playback {
  switch (event.type) {
    case 'reducedMotion':
      return { ...state, reducedMotion: event.value, choice: undefined };
    case 'toggle':
      return { ...state, choice: state.playing ? 'pause' : 'play' };
    case 'refused':
      // Przeglądarka blokuje samoczynny start: czekamy na przycisk. Inne odmowy to przerwany
      // start (`AbortError`) albo zepsuty plik, który zgłasza osobne zdarzenie `error`.
      return event.errorName === 'NotAllowedError'
        ? { ...state, playing: false, choice: 'pause' }
        : state;
    case 'failed':
      return { ...state, playing: false, failed: true };
    default:
      return { ...state, [event.type]: event.value };
  }
}

export function shouldPlay({ onScreen, tabVisible, reducedMotion, choice, failed }: Playback) {
  const wanted = choice ? choice === 'play' : reducedMotion === false;
  return wanted && onScreen && tabVisible && !failed;
}

/** `null`: wideo nie działa, więc przycisku nie ma. */
export function playbackButton({ playing, failed }: Playback): 'play' | 'pause' | null {
  if (failed) return null;
  return playing ? 'pause' : 'play';
}
