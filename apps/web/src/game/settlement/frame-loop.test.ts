import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startFrameLoop } from './frame-loop';

let pending: Map<number, FrameRequestCallback>;
let now: number;

/** Kolejne wywołania `requestAnimationFrame`, każde o `interval` ms później. */
function run(count: number, interval: number) {
  for (let i = 0; i < count; i++) {
    now += interval;
    const callbacks = [...pending.values()];
    pending.clear();
    for (const callback of callbacks) callback(now);
  }
}

function start() {
  const calls = {
    draw: vi.fn<(time: number) => void>(),
    setPixelRatio: vi.fn<(ratio: number) => void>(),
    onFirstFrame: vi.fn<() => void>(),
    onTooSlow: vi.fn<() => void>(),
  };
  return { ...calls, stop: startFrameLoop(calls) };
}

beforeEach(() => {
  pending = new Map();
  now = 0;
  let id = 0;
  vi.stubGlobal('window', { devicePixelRatio: 1 });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    pending.set(++id, callback);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (handle: number) => pending.delete(handle));
});
afterEach(() => vi.unstubAllGlobals());

describe('pętla klatek tła', () => {
  it.each([60, 144])('na ekranie %i Hz rysuje najwyżej ok. 30 klatek na sekundę', (rate) => {
    const { draw, onFirstFrame } = start();
    run(rate * 2, 1000 / rate);
    expect(draw.mock.calls.length).toBeGreaterThan(50);
    expect(draw.mock.calls.length).toBeLessThan(75);
    expect(onFirstFrame).toHaveBeenCalledOnce();
  });

  it('po powrocie z ukrytej karty animacja nie przeskakuje i jakość nie spada', () => {
    const { draw, setPixelRatio } = start();
    run(5, 33);
    const before = draw.mock.lastCall?.[0] ?? 0;
    run(1, 600_000);
    expect((draw.mock.lastCall?.[0] ?? 0) - before).toBeLessThanOrEqual(0.25);
    run(100, 33);
    expect(setPixelRatio.mock.calls).toEqual([[1]]);
  });

  it('wolny komputer dostaje niższą rozdzielczość, ale scena działa', () => {
    const { draw, setPixelRatio, onTooSlow } = start();
    run(100, 80);
    expect(setPixelRatio.mock.calls).toEqual([[1], [0.75], [0.5]]);
    expect(onTooSlow).not.toHaveBeenCalled();
    expect(draw).toHaveBeenCalledTimes(100);
  });

  it('za wolny komputer kończy animację', () => {
    const { draw, onTooSlow } = start();
    run(200, 150);
    expect(onTooSlow).toHaveBeenCalledOnce();
    expect(pending.size).toBe(0);
    expect(draw.mock.calls.length).toBeLessThan(40);
  });

  it('zatrzymana nic już nie rysuje', () => {
    const { draw, stop } = start();
    run(3, 33);
    stop();
    run(10, 33);
    expect(draw).toHaveBeenCalledTimes(3);
  });
});
