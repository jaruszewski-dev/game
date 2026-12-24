/** Tło nie potrzebuje więcej, a karta graficzna ma o połowę mniej pracy. */
const FRAME_MS = 1000 / 30;
/** Ekran 60 Hz podaje klatki co 16,7 ms, nie zawsze równo. */
const TOLERANCE_MS = 6;
/** Kolejne stopnie jakości: ile pikseli obrazu na piksel strony. */
const PIXEL_RATIOS = [1.25, 1, 0.75, 0.5];
const SAMPLE_FRAMES = 12;
/** Średni odstęp klatek, od którego schodzimy o stopień niżej. */
const SLOW_MS = 60;
/** Jeśli nawet najniższa jakość jest wolniejsza, lepszy jest nieruchomy obraz i żywy formularz. */
const TOO_SLOW_MS = 100;
/** Dłuższa przerwa to ukryta karta, a nie wolny komputer. */
const MAX_STEP_MS = 250;

type FrameLoop = {
  /** Rysuje klatkę dla podanego czasu animacji w sekundach. */
  draw: (time: number) => void;
  setPixelRatio: (ratio: number) => void;
  onFirstFrame: () => void;
  /** Komputer nie nadąża; pętla już się zatrzymała. */
  onTooSlow: () => void;
};

/**
 * Rysuje do 30 klatek na sekundę i obniża rozdzielczość, gdy komputer nie nadąża.
 * W ukrytej karcie przeglądarka nie woła `requestAnimationFrame`, więc scena stoi,
 * a czas animacji po powrocie rusza z tego samego miejsca.
 */
export function startFrameLoop({
  draw,
  setPixelRatio,
  onFirstFrame,
  onTooSlow,
}: FrameLoop): () => void {
  const ratios = PIXEL_RATIOS.filter((ratio) => ratio <= Math.max(window.devicePixelRatio, 1));
  let level = 0;
  let time = 0;
  let last: number | undefined;
  let frames = 0;
  let elapsed = 0;
  setPixelRatio(ratios[level] ?? 1);

  const tick = (now: number) => {
    request = requestAnimationFrame(tick);
    if (last === undefined) {
      last = now;
      draw(time);
      onFirstFrame();
      return;
    }
    if (now - last < FRAME_MS - TOLERANCE_MS) return;
    const step = Math.min(now - last, MAX_STEP_MS);
    last = now;
    time += step / 1000;
    elapsed += step;
    frames++;
    if (frames === SAMPLE_FRAMES) {
      const average = elapsed / frames;
      const lower = ratios[level + 1];
      frames = 0;
      elapsed = 0;
      if (average > SLOW_MS && lower) {
        level++;
        setPixelRatio(lower);
      } else if (average > TOO_SLOW_MS) {
        cancelAnimationFrame(request);
        onTooSlow();
        return;
      }
    }
    draw(time);
  };
  let request = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(request);
}
