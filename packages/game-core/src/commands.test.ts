import { describe, expect, it } from 'vitest';
import { commandSchema } from './index';

describe('commandSchema', () => {
  it('przyjmuje anulowanie czynności', () => {
    const command = { type: 'cancelAction', actionId: 1 };
    expect(commandSchema.parse(command)).toEqual(command);
  });

  it.each([
    { type: 'clear', x: 0, y: 31 },
    { type: 'clear', x: -1, y: -32 },
  ])('przyjmuje oczyszczanie pola ($x, $y)', (command) => {
    expect(commandSchema.parse(command)).toEqual(command);
  });

  it.each([
    { type: 'till', x: 0, y: -1 },
    { type: 'sow', x: 0, y: -1, cropId: 'grain' },
    { type: 'sow', x: 31, y: 31, cropId: 'tomato' },
    { type: 'harvest', x: 0, y: -1 },
    { type: 'buySeeds', cropId: 'potato' },
    { type: 'buySeeds', cropId: 'carrot' },
    { type: 'sell', cropId: 'grain', amount: 1 },
    { type: 'sell', cropId: 'tomato', amount: 250 },
  ])('przyjmuje komendę uprawy: $type $cropId', (command) => {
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
    ['oczyszczanie z nadmiarowym polem', { type: 'clear', x: 1, y: 1, energyCost: 0 }],
    ['oczyszczanie bez x', { type: 'clear', y: 1 }],
    ['oczyszczanie bez y', { type: 'clear', x: 1 }],
    ['oczyszczanie z ułamkowym x', { type: 'clear', x: 1.5, y: 1 }],
    ['oczyszczanie z ułamkowym y', { type: 'clear', x: 1, y: 1.5 }],
    ['oczyszczanie ze współrzędną jako tekst', { type: 'clear', x: '1', y: 1 }],
    ['grządka z nadmiarowym polem', { type: 'till', x: 1, y: 1, cropId: 'grain' }],
    ['grządka bez x', { type: 'till', y: 1 }],
    ['grządka z ułamkowym y', { type: 'till', x: 1, y: 1.5 }],
    ['sianie bez uprawy', { type: 'sow', x: 1, y: 1 }],
    ['sianie nieznanej uprawy', { type: 'sow', x: 1, y: 1, cropId: 'pumpkin' }],
    ['sianie z nadmiarowym polem', { type: 'sow', x: 1, y: 1, cropId: 'grain', grownAt: 0 }],
    ['sianie bez y', { type: 'sow', x: 1, cropId: 'grain' }],
    ['zbiór z nadmiarowym polem', { type: 'harvest', x: 1, y: 1, cropId: 'grain' }],
    ['zbiór z ułamkowym x', { type: 'harvest', x: 1.5, y: 1 }],
    ['zakup bez uprawy', { type: 'buySeeds' }],
    ['zakup nieznanej uprawy', { type: 'buySeeds', cropId: 'pumpkin' }],
    ['zakup z ceną od klienta', { type: 'buySeeds', cropId: 'grain', seedPrice: 0 }],
    ['sprzedaż bez uprawy', { type: 'sell', amount: 1 }],
    ['sprzedaż nieznanej uprawy', { type: 'sell', cropId: 'pumpkin', amount: 1 }],
    ['sprzedaż bez liczby sztuk', { type: 'sell', cropId: 'grain' }],
    ['sprzedaż zera sztuk', { type: 'sell', cropId: 'grain', amount: 0 }],
    ['sprzedaż ujemnej liczby sztuk', { type: 'sell', cropId: 'grain', amount: -1 }],
    ['sprzedaż ułamka sztuki', { type: 'sell', cropId: 'grain', amount: 1.5 }],
    ['sprzedaż z liczbą jako tekst', { type: 'sell', cropId: 'grain', amount: '1' }],
    ['sprzedaż z ceną od klienta', { type: 'sell', cropId: 'grain', amount: 1, price: 99 }],
    ['sprzedaż z mnożnikiem od klienta', { type: 'sell', cropId: 'grain', amount: 1, market: {} }],
  ])('odrzuca: %s', (_name, command) => {
    expect(commandSchema.safeParse(command).success).toBe(false);
  });
});
