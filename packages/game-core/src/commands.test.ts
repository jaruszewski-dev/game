import { describe, expect, it } from 'vitest';
import { commandSchema } from './index';

describe('commandSchema', () => {
  it('przyjmuje anulowanie czynności', () => {
    const command = { type: 'cancelAction', actionId: 1 };
    expect(commandSchema.parse(command)).toEqual(command);
  });

  it.each<[string, unknown]>([
    ['null', null],
    ['brak typu', { actionId: 1 }],
    ['nieznany typ', { type: 'work', x: 1, y: 1 }],
    ['nadmiarowe pole', { type: 'cancelAction', actionId: 1, energy: 20 }],
    ['brak actionId', { type: 'cancelAction' }],
    ['zerowe actionId', { type: 'cancelAction', actionId: 0 }],
    ['ujemne actionId', { type: 'cancelAction', actionId: -1 }],
    ['ułamkowe actionId', { type: 'cancelAction', actionId: 1.5 }],
    ['actionId jako tekst', { type: 'cancelAction', actionId: '1' }],
  ])('odrzuca: %s', (_name, command) => {
    expect(commandSchema.safeParse(command).success).toBe(false);
  });
});
