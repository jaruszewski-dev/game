// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGameAudio, type GameAudio } from './game-audio';
import { EFFECTS, MAX_VOICES, SOUND_IDS } from './sound-ids';
import { loadSoundSettings, SOUND_SETTINGS_KEY } from './sound-settings';
import type { SoundLoader } from './sound-sources';

class FakeNode {
  gain = {
    value: 1,
    setTargetAtTime(value: number) {
      this.value = value;
    },
  };
  connect<T>(target: T) {
    return target;
  }
  disconnect() {}
}

class FakeSource extends FakeNode {
  static started: FakeSource[] = [];
  onended: (() => void) | null = null;
  start = vi.fn(() => FakeSource.started.push(this));
  stop = vi.fn();
  constructor(
    _context: unknown,
    readonly options: { buffer: { id: string }; loop?: boolean; playbackRate?: number },
  ) {
    super();
  }
}

class FakeContext {
  state = 'suspended';
  currentTime = 0;
  destination = new FakeNode();
  gains: FakeNode[] = [];
  createGain() {
    const node = new FakeNode();
    this.gains.push(node);
    return node;
  }
  private async become(state: string) {
    this.state = state;
  }
  resume = vi.fn(() => this.become('running'));
  suspend = vi.fn(() => this.become('suspended'));
  close = vi.fn(() => this.become('closed'));
}

let contexts: FakeContext[] = [];
let disposed = 0;
let hidden = false;

function createAudio(): GameAudio {
  const loader =
    (id: string): SoundLoader =>
    async () =>
      [1, 2, 3].map((variant) => ({ id, variant }) as unknown as AudioBuffer);
  return createGameAudio({
    createContext() {
      const context = new FakeContext();
      contexts.push(context);
      return context as unknown as AudioContext;
    },
    createSources: () => ({
      loaders: Object.fromEntries(SOUND_IDS.map((id) => [id, loader(id)])) as Record<
        (typeof SOUND_IDS)[number],
        SoundLoader
      >,
      dispose: () => {
        disposed += 1;
      },
    }),
  });
}

/** Czynność gracza razem z wczytaniem dźwięków. */
async function interact() {
  window.dispatchEvent(new Event('pointerdown'));
  await vi.advanceTimersByTimeAsync(0);
}

async function setHidden(value: boolean) {
  hidden = value;
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(0);
}

const playing = (id: string) =>
  FakeSource.started.filter(({ options }) => options.buffer.id === id);
/** Głośności: całość, muzyka, efekty. */
const levels = () => contexts.at(-1)?.gains.map(({ gain }) => gain.value);

let stop = () => {};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('AudioBufferSourceNode', FakeSource);
  vi.stubGlobal('GainNode', FakeNode);
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  contexts = [];
  disposed = 0;
  hidden = false;
  FakeSource.started = [];
  localStorage.clear();
});

afterEach(() => {
  stop();
  stop = () => {};
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('ustawienia', () => {
  it('na początku wszystko gra', () => {
    expect(loadSoundSettings()).toEqual({ music: true, effects: true });
  });

  it.each(['music', 'effects'] as const)('%s wycisza się osobno i na stałe', (channel) => {
    createAudio().toggle(channel);
    const expected = { music: true, effects: true, [channel]: false };
    expect(loadSoundSettings()).toEqual(expected);
    expect(createAudio().settings.getState()).toEqual(expected);
  });

  it.each(['{', 'null', '7', '[]', '{"music":"tak"}'])('zły zapis %s: wszystko gra', (saved) => {
    localStorage.setItem(SOUND_SETTINGS_KEY, saved);
    expect(loadSoundSettings()).toEqual({ music: true, effects: true });
  });

  it('bez dostępu do pamięci przeglądarki działa do końca wizyty', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      clear: () => {},
    });
    const audio = createAudio();
    audio.toggle('music');
    expect(audio.settings.getState()).toEqual({ music: false, effects: true });
  });
});

describe('start', () => {
  it('niczego nie tworzy przed pierwszą czynnością, potem gra jedną pętlę', async () => {
    const audio = createAudio();
    stop = audio.start();
    audio.play('chop');
    await setHidden(true);
    await setHidden(false);
    expect(contexts).toHaveLength(0);

    await interact();
    await interact();
    expect(contexts).toHaveLength(1);
    expect(contexts[0]?.state).toBe('running');
    expect(playing('music')).toHaveLength(1);
    expect(playing('music')[0]?.options.loop).toBe(true);
    expect(levels()).toEqual([1, 1, 1]);
  });

  it('klawisz, którego przeglądarka nie uznaje za czynność, niczego nie tworzy', async () => {
    vi.stubGlobal('navigator', { userActivation: { isActive: false } });
    stop = createAudio().start();
    window.dispatchEvent(new Event('keydown'));
    expect(contexts).toHaveLength(0);
  });

  it('czynność sprzed startu się liczy, także po przerwie', async () => {
    vi.stubGlobal('navigator', { userActivation: { isActive: false, hasBeenActive: true } });
    const audio = createAudio();
    for (const visit of [1, 2]) {
      const leave = audio.start();
      await vi.advanceTimersByTimeAsync(0);
      expect(contexts).toHaveLength(visit);
      expect(playing('music')).toHaveLength(visit);
      leave();
    }
  });

  it('gdy wszystko jest wyciszone, czeka na włączenie', async () => {
    const audio = createAudio();
    audio.toggle('music');
    audio.toggle('effects');
    stop = audio.start();
    await interact();
    expect(contexts).toHaveLength(0);

    audio.toggle('effects');
    await vi.advanceTimersByTimeAsync(0);
    expect(contexts).toHaveLength(1);
    expect(playing('music')).toHaveLength(0);
    expect(levels()).toEqual([1, 0, 1]);
  });
});

describe('efekty', () => {
  it('każdy gra ze zmienną odmianą i wysokością, nigdy dwa razy ta sama odmiana', async () => {
    const audio = createAudio();
    stop = audio.start();
    await interact();
    for (const id of EFFECTS) {
      for (let i = 0; i < 20; i++) {
        audio.play(id);
        playing(id).at(-1)?.onended?.();
      }
      const options = playing(id).map((source) => source.options);
      expect(options).toHaveLength(20);
      for (const [i, { buffer, playbackRate }] of options.entries()) {
        expect(buffer).not.toEqual(options[i - 1]?.buffer);
        expect(playbackRate).toBeGreaterThanOrEqual(0.95);
        expect(playbackRate).toBeLessThanOrEqual(1.05);
      }
    }
  });

  it('naraz gra najwyżej tyle, ile zakłada zapas głośności', async () => {
    const audio = createAudio();
    stop = audio.start();
    await interact();
    for (let i = 0; i < 5; i++) {
      audio.play('chop');
      audio.play('mow');
      audio.play('click');
    }
    expect([...playing('chop'), ...playing('mow')]).toHaveLength(MAX_VOICES.work);
    expect(playing('click')).toHaveLength(MAX_VOICES.click);
  });

  it('klikają przyciski i linki, ale nie mapa', async () => {
    stop = createAudio().start();
    await interact();
    document.body.innerHTML = '<button><i></i></button><a href="#x"></a><canvas></canvas>';
    const click = (selector: string) =>
      document
        .querySelector(selector)
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    click('canvas');
    expect(playing('click')).toHaveLength(0);
    click('i');
    click('a');
    expect(playing('click')).toHaveLength(2);
  });

  it('wyciszone nie grają, a muzyka tak', async () => {
    const audio = createAudio();
    stop = audio.start();
    await interact();
    audio.toggle('effects');
    audio.play('till');
    expect(playing('till')).toHaveLength(0);
    expect(levels()).toEqual([1, 1, 0]);
  });
});

describe('koniec dźwięku', () => {
  it('ukryta strona cichnie i staje, a po powrocie gra dalej ta sama pętla', async () => {
    const audio = createAudio();
    stop = audio.start();
    await interact();
    audio.play('mow');
    await setHidden(true);
    expect(levels()?.[0]).toBe(0);
    expect(contexts[0]?.suspend).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(contexts[0]?.state).toBe('suspended');
    expect(playing('mow')[0]?.stop).toHaveBeenCalled();
    audio.play('chop');
    expect(playing('chop')).toHaveLength(0);

    await setHidden(false);
    expect(contexts[0]?.state).toBe('running');
    expect(levels()?.[0]).toBe(1);
    expect(playing('music')).toHaveLength(1);
  });

  it('szybki powrót nie zatrzymuje dźwięku', async () => {
    stop = createAudio().start();
    await interact();
    await setHidden(true);
    await setHidden(false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(contexts[0]?.state).toBe('running');
  });

  it('wielokrotne wejście i wyjście zamyka wszystko', async () => {
    const audio = createAudio();
    for (let visit = 1; visit <= 5; visit++) {
      const leave = audio.start();
      await interact();
      leave();
      leave();
      await vi.advanceTimersByTimeAsync(500);
      expect(contexts).toHaveLength(visit);
      expect(disposed).toBe(visit);
      expect(contexts.every(({ state }) => state === 'closed')).toBe(true);
    }
    await interact();
    audio.toggle('music');
    expect(contexts).toHaveLength(5);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('wyjście przed końcem wczytywania niczego nie odtwarza', async () => {
    const leave = createAudio().start();
    window.dispatchEvent(new Event('pointerdown'));
    leave();
    await vi.advanceTimersByTimeAsync(500);
    expect(FakeSource.started).toHaveLength(0);
  });
});
