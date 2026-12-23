/**
 * Wygląd postaci: wspólny dla kreatora, serwera i sceny. Bez three i Reacta, bo serwer
 * sprawdza nim dane od klienta.
 */
export const HAIRSTYLES = {
  female: ['braids', 'bun', 'bob'],
  male: ['cropped', 'sideParted', 'curly'],
} as const;

export type Gender = keyof typeof HAIRSTYLES;
export type HairstyleOf<G extends Gender> = (typeof HAIRSTYLES)[G][number];
export type Hairstyle = HairstyleOf<Gender>;

export const GENDERS = Object.keys(HAIRSTYLES) as Gender[];

export type Appearance = {
  [G in Gender]: {
    gender: G;
    hairstyle: HairstyleOf<G>;
    /** `#rrggbb`, wspólny dla włosów i brwi. */
    hairColor: string;
  };
}[Gender];

const HAIR_COLOR = /^#[0-9a-f]{6}$/i;

/** Zwraca czystą kopię bez nadmiarowych pól albo `null`, gdy dane nie opisują postaci. */
export function parseAppearance(value: unknown): Appearance | null {
  if (typeof value !== 'object' || value === null) return null;
  const { gender, hairstyle, hairColor } = value as Record<string, unknown>;
  const known = GENDERS.find((id) => id === gender);
  if (!known || typeof hairColor !== 'string' || !HAIR_COLOR.test(hairColor)) return null;
  const style = HAIRSTYLES[known].find((id) => id === hairstyle);
  if (!style) return null;
  return { gender: known, hairstyle: style, hairColor: hairColor.toLowerCase() } as Appearance;
}
