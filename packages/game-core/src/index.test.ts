import { describe, expect, it } from 'vitest';
import { startTileCount } from './index';

describe('startTileCount', () => {
  it('liczy kafelki mapy startowej 24x24', () => {
    expect(startTileCount()).toBe(576);
  });
});
