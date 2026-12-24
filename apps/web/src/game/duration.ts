/** Czas jako `m:ss`, zaokrąglony w górę: `0:00` znaczy koniec, a minuty nie przechodzą w godziny. */
export function formatDuration(ms: number): string {
  const seconds = Math.ceil(Math.max(ms, 0) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
