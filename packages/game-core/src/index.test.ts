import { describe, expect, it } from 'vitest';
import { startTileCount } from './index';

describe('startTileCount', () => {
  it('liczy kafelki mapy startowej 32x32', () => {
    expect(startTileCount()).toBe(1024);
  });
});
