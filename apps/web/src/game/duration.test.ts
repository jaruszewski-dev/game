import { describe, expect, it } from 'vitest';
import { formatDuration } from './duration';

describe('czas w grze', () => {
  it.each([
    [0, '0:00'],
    [10_000, '0:10'],
    [30_000, '0:30'],
    [150_000, '2:30'],
    [900_000, '15:00'],
    [2_400_000, '40:00'],
  ])('%i ms to %s', (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });

  it('zaokrągla w górę: 0:00 znaczy koniec', () => {
    expect(formatDuration(1)).toBe('0:01');
    expect(formatDuration(59_001)).toBe('1:00');
  });
});
