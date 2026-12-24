/** Oś czasu wideo. Wszystko w kadrze wynika z numeru klatki, a nie z zegara. */
export const VIDEO = { fps: 30, width: 1920, height: 1080 } as const;

/** Długości ujęć w sekundach, w kolejności z tabeli w `docs/specs/06-strona-glowna.md`. */
export const SHOTS = {
  flyover: 5.6,
  clearing: 7.6,
  sowing: 6.4,
  growth: 4.2,
  harvest: 5.8,
} as const;
export type ShotId = keyof typeof SHOTS;
const SHOT_IDS = Object.keys(SHOTS) as ShotId[];

const DURATION = SHOT_IDS.reduce((sum, id) => sum + SHOTS[id], 0);
export const FRAMES = Math.round(DURATION * VIDEO.fps);

/**
 * Plik zaczyna się w środku przelotu, a kończy na jego początku. Dzięki temu miejsce zapętlenia
 * wypada w ciągłym ruchu, a pierwszy kadr (plakat) nie jest zasłonięty śniegiem.
 */
export const START = 1.6;

/** Ile sekund przed cięciem i po nim widać podmuch. */
export const GUST = 0.7;

export type Cue = { shot: ShotId /** Sekundy od początku ujęcia. */; time: number };

/** Klatki spoza zakresu są zawijane, więc `FRAMES` to znowu klatka 0. */
export function cueAt(frame: number): Cue {
  const shifted = Math.round(frame + START * VIDEO.fps);
  let time = (((shifted % FRAMES) + FRAMES) % FRAMES) / VIDEO.fps;
  for (const shot of SHOT_IDS) {
    if (time < SHOTS[shot] - 1e-6) return { shot, time };
    time -= SHOTS[shot];
  }
  throw new Error(`Klatka ${frame} poza osią czasu`);
}

/** Faza podmuchu: -1 początek, 0 cięcie przy całkiem białym kadrze, 1 koniec, `null` brak. */
export function gustPhase({ shot, time }: Cue): number | null {
  if (time < GUST) return time / GUST;
  const left = SHOTS[shot] - time;
  return left < GUST ? -left / GUST : null;
}
