import { createStore, type StoreApi } from 'zustand/vanilla';
import { EFFECTS, type EffectId, MAX_VOICES, type SoundId } from './sound-ids';
import { loadSoundSettings, type SoundSettings, saveSoundSettings } from './sound-settings';
import { createSoundSources, type SoundSources } from './sound-sources';

/** Stałe czasowe wygaszania, w sekundach: po pięciu z nich zostaje mniej niż 1%. */
const FADE = 0.05;
const MUSIC_FADE_IN = 0.8;
/** Tyle trwa wyciszenie, zanim dźwięk naprawdę się zatrzyma. */
const FADE_OUT_MS = 300;

export type GameAudio = {
  readonly settings: StoreApi<SoundSettings>;
  toggle(channel: keyof SoundSettings): void;
  /** Odgrywa efekt; nic nie robi, gdy dźwięk jest wyłączony, ukryty albo jeszcze niegotowy. */
  play(effect: EffectId): void;
  /**
   * Gra od razu, jeśli gracz już coś na stronie zrobił, a inaczej od jego pierwszej czynności.
   * Zwraca funkcję, która wszystko wycisza i zatrzymuje.
   */
  start(): () => void;
};

type Browser = {
  createContext(): AudioContext;
  createSources(): SoundSources;
};

const BROWSER: Browser = {
  createContext: () => new AudioContext(),
  createSources: createSoundSources,
};

/** Dźwięk od pierwszej czynności gracza do wyjścia z gry. */
type Session = {
  /** Dopasowuje głośność do ustawień i widoczności strony. */
  refresh(): void;
  play(effect: EffectId): void;
  close(): void;
};

function openSession(settings: StoreApi<SoundSettings>, browser: Browser): Session {
  const context = browser.createContext();
  const sources = browser.createSources();
  const channel = (output: AudioNode) => {
    const node = context.createGain();
    node.gain.value = 0;
    node.connect(output);
    return node;
  };
  const master = channel(context.destination);
  const music = channel(master);
  const effects = channel(master);
  const fade = ({ gain }: GainNode, on: boolean, time = FADE) =>
    gain.setTargetAtTime(on ? 1 : 0, context.currentTime, time);

  const buffers = new Map<EffectId, AudioBuffer[]>();
  const voices = {
    work: new Set<AudioBufferSourceNode>(),
    click: new Set<AudioBufferSourceNode>(),
  };
  const lastVariant = new Map<EffectId, number>();
  let pauseTimer: ReturnType<typeof setTimeout> | undefined;
  let musicWanted = false;
  let closed = false;

  /** Dźwięk, którego nie da się wczytać, po prostu nie gra. */
  const load = async (id: SoundId, use: (variants: AudioBuffer[]) => void) => {
    const variants = await sources.loaders[id](context).catch(() => []);
    if (!closed && variants.length > 0) use(variants);
  };
  for (const id of EFFECTS.toReversed()) void load(id, (variants) => buffers.set(id, variants));

  const startMusic = () => {
    if (musicWanted) return;
    musicWanted = true;
    void load('music', ([buffer = null]) => {
      const source = new AudioBufferSourceNode(context, { buffer, loop: true });
      source.connect(music);
      source.start();
      fade(music, settings.getState().music, MUSIC_FADE_IN);
    });
  };

  return {
    refresh() {
      const wanted = settings.getState();
      const audible = isAudible(wanted);
      clearTimeout(pauseTimer);
      if (audible) {
        if (wanted.music) startMusic();
        void context.resume().catch(() => {});
      } else {
        pauseTimer = setTimeout(() => {
          // Bez tego po powrocie do gry zabrzmiałyby końcówki efektów.
          for (const voice of [...voices.work, ...voices.click]) voice.stop();
          void context.suspend().catch(() => {});
        }, FADE_OUT_MS);
      }
      fade(master, audible);
      fade(music, wanted.music, wanted.music ? MUSIC_FADE_IN : FADE);
      fade(effects, wanted.effects);
    },

    play(id) {
      const variants = buffers.get(id);
      const kind = id === 'click' ? 'click' : 'work';
      if (!variants || context.state !== 'running' || voices[kind].size >= MAX_VOICES[kind]) return;

      let variant = Math.floor(Math.random() * variants.length);
      if (variant === lastVariant.get(id)) variant = (variant + 1) % variants.length;
      lastVariant.set(id, variant);
      const source = new AudioBufferSourceNode(context, {
        buffer: variants[variant] ?? null,
        playbackRate: 0.95 + Math.random() * 0.1,
      });
      // Tylko ciszej: najgłośniejsza odmiana ma już poziom z `PEAKS`.
      const volume = new GainNode(context, { gain: 0.8 + Math.random() * 0.2 });
      source.connect(volume).connect(effects);
      voices[kind].add(source);
      source.onended = () => {
        voices[kind].delete(source);
        volume.disconnect();
      };
      source.start();
    },

    close() {
      closed = true;
      clearTimeout(pauseTimer);
      sources.dispose();
      fade(master, false);
      setTimeout(() => void context.close().catch(() => {}), FADE_OUT_MS);
    },
  };
}

const isAudible = ({ music, effects }: SoundSettings) => !document.hidden && (music || effects);

/** Cały dźwięk gry. Jeden na wejście do gry; przed `start` niczego nie tworzy. */
export function createGameAudio(browser: Browser = BROWSER): GameAudio {
  const settings = createStore<SoundSettings>()(loadSoundSettings);
  let session: Session | null = null;

  const play = (effect: EffectId) => {
    const wanted = settings.getState();
    if (wanted.effects && isAudible(wanted)) session?.play(effect);
  };

  return {
    settings,
    play,

    toggle(channel) {
      settings.setState((state) => ({ [channel]: !state[channel] }));
      saveSoundSettings(settings.getState());
    },

    start() {
      const open = () => {
        if (!isAudible(settings.getState())) return;
        session ??= openSession(settings, browser);
        session.refresh();
      };
      /**
       * Przeglądarka pozwala grać dopiero po czynności gracza, a wcześniejszą próbę wypisuje
       * w konsoli. Niektóre klawisze, np. Escape, się nie liczą.
       */
      const onGesture = () => {
        if (navigator.userActivation?.isActive !== false) open();
      };
      const onChange = () => (session ? session.refresh() : onGesture());
      const onVisibility = () => session?.refresh();
      // Na `window`, więc po obsłudze w Reakcie: wyłączenie efektów już nie klika.
      const onClick = ({ target }: MouseEvent) => {
        // Suwak zgłasza kliknięcie raz, po puszczeniu, a nie przy każdej zmianie.
        const control = 'button, a[href], input[type="range"]';
        if (target instanceof Element && target.closest(control)) play('click');
      };

      const listeners = new AbortController();
      const { signal } = listeners;
      for (const type of ['pointerdown', 'pointerup', 'keydown'] as const) {
        window.addEventListener(type, onGesture, { capture: true, signal });
      }
      window.addEventListener('click', onClick, { signal });
      document.addEventListener('visibilitychange', onVisibility, { signal });
      const unsubscribe = settings.subscribe(onChange);
      if (navigator.userActivation?.hasBeenActive) open();

      return () => {
        listeners.abort();
        unsubscribe();
        session?.close();
        session = null;
      };
    },
  };
}
