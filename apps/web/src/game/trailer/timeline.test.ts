import { describe, expect, it } from 'vitest';
import { actorAt, CAMERA, LIVE_PROPS } from './choreography';
import { cueAt, FRAMES, gustPhase, SHOTS, type ShotId, VIDEO } from './timeline';

const frames = Array.from({ length: FRAMES }, (_, frame) => cueAt(frame));

describe('oś czasu wideo', () => {
  it('trwa 25-30 s i pokazuje wszystkie ujęcia w kolejności', () => {
    expect(FRAMES / VIDEO.fps).toBeGreaterThanOrEqual(25);
    expect(FRAMES / VIDEO.fps).toBeLessThanOrEqual(30);
    const order = frames.map(({ shot }) => shot).filter((shot, i, all) => shot !== all[i - 1]);
    expect(order).toEqual([...Object.keys(SHOTS), 'flyover']);
  });

  it('zapętla się w środku ujęcia, o jedną klatkę dalej', () => {
    const last = cueAt(FRAMES - 1);
    const first = cueAt(FRAMES);
    expect(first).toEqual(cueAt(0));
    expect(last.shot).toBe(first.shot);
    expect(first.time - last.time).toBeCloseTo(1 / VIDEO.fps);
    expect(gustPhase(first)).toBeNull();
  });

  it('każde cięcie wypada w środku podmuchu', () => {
    const cuts = frames.filter((cue, i) => i > 0 && cue.shot !== frames[i - 1]?.shot);
    expect(cuts).toHaveLength(5);
    for (const cue of cuts) expect(Math.abs(gustPhase(cue) ?? 1)).toBeLessThan(0.05);
  });
});

describe('ruch w ujęciach', () => {
  it.each(Object.keys(SHOTS) as ShotId[])('%s: kamera i postać nie przeskakują', (shot) => {
    const cues = frames.filter((cue) => cue.shot === shot).sort((a, b) => a.time - b.time);
    for (const [i, cue] of cues.entries()) {
      const previous = cues[i - 1];
      if (!previous) continue;
      const moved = CAMERA[shot](cue.time).position.distanceTo(
        CAMERA[shot](previous.time).position,
      );
      expect(moved).toBeGreaterThan(0.002);
      expect(moved).toBeLessThan(0.2);
      const [now, before] = [actorAt(cue), actorAt(previous)];
      if (now && before) expect(Math.hypot(now.x - before.x, now.z - before.z)).toBeLessThan(0.05);
    }
  });

  it('na uprawionej polanie nie ma już zarośli', () => {
    const obstacles = LIVE_PROPS.filter(({ id }) => /Tree|Grass|bush/.test(id));
    expect(obstacles.length).toBeGreaterThan(0);
    for (const { pose } of obstacles) expect(pose({ shot: 'harvest', time: 3 })).toBeNull();
  });
});
