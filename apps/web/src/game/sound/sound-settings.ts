/** Co jest włączone. Muzykę i efekty wycisza się osobno. */
export type SoundSettings = { music: boolean; effects: boolean };

export const SOUND_SETTINGS_KEY = 'osada.sound';

/** Ustawienia z przeglądarki; brak dostępu do nich albo zły zapis znaczy: wszystko włączone. */
export function loadSoundSettings(): SoundSettings {
  let saved: unknown;
  try {
    saved = JSON.parse(localStorage.getItem(SOUND_SETTINGS_KEY) ?? 'null');
  } catch {
    // Na serwerze i przy zablokowanych danych stron nie ma `localStorage`.
  }
  const { music, effects } = (saved ?? {}) as Partial<Record<keyof SoundSettings, unknown>>;
  return { music: music !== false, effects: effects !== false };
}

export function saveSoundSettings({ music, effects }: SoundSettings): void {
  try {
    localStorage.setItem(SOUND_SETTINGS_KEY, JSON.stringify({ music, effects }));
  } catch {
    // Ustawienie działa wtedy do zamknięcia strony.
  }
}
