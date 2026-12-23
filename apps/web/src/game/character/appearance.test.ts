import { describe, expect, it } from 'vitest';
import { GENDERS, HAIRSTYLES, parseAppearance } from './appearance';

const valid = { gender: 'female', hairstyle: 'bun', hairColor: '#a1b2c3' };

describe('wygląd postaci', () => {
  it('dwie płcie po trzy różne fryzury', () => {
    expect(GENDERS).toHaveLength(2);
    for (const gender of GENDERS) expect(new Set(HAIRSTYLES[gender]).size).toBe(3);
  });

  it('przyjmuje poprawny wygląd, ujednolica kolor i odrzuca nadmiarowe pola', () => {
    expect(parseAppearance({ ...valid, hairColor: '#A1B2C3', admin: true })).toEqual(valid);
  });

  it.each([
    ['nie obiekt', 'female'],
    ['null', null],
    ['brak pól', {}],
    ['nieznana płeć', { ...valid, gender: 'toString' }],
    ['nieznana fryzura', { ...valid, hairstyle: 'mohawk' }],
    ['fryzura drugiej płci', { ...valid, hairstyle: 'curly' }],
    ['kolor słowem', { ...valid, hairColor: 'red' }],
    ['skrócony kolor', { ...valid, hairColor: '#abc' }],
    ['kolor z dopiskiem', { ...valid, hairColor: '#a1b2c3\n' }],
    ['kolor liczbą', { ...valid, hairColor: 0xa1b2c3 }],
  ])('odrzuca: %s', (_, value) => {
    expect(parseAppearance(value)).toBeNull();
  });
});
