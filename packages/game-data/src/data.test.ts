import { describe, expect, it } from 'vitest';
import {
  ACTIONS,
  actionSchema,
  actionsSchema,
  CROPS,
  cropSchema,
  cropsSchema,
  ENERGY,
  energySchema,
  HARVEST_YIELD,
  INVENTORY,
  inventorySchema,
  LEVELS,
  levelsSchema,
  OBSTACLES,
  obstacleSchema,
  obstaclesSchema,
  START,
  START_MAP_SIZE,
  startSchema,
} from './index';

// Wartości oczekiwane przepisane z docs/specs/01-rozgrywka.md i 04-ekonomia.md.
const SECOND = 1000;
const MINUTE = 60 * SECOND;

const validObstacle = { nameKey: 'obstacles.bush', energyCost: 2, durationMs: 1000 };
const validCrop = {
  nameKey: 'crops.grain',
  seedPrice: 1,
  growthMs: 1000,
  harvestXp: 1,
  unlockLevel: 1,
};
const validAction = { nameKey: 'actions.till', energyCost: 1, durationMs: 1000 };
const validStart = { energy: 1, coins: 1, queueLimit: 1 };
const validEnergy = { max: 1, regenIntervalMs: 1000 };
const validInventory = { slots: 1, stackSize: 1 };

describe('wartości ze specek', () => {
  it('przeszkody: energia i czas oczyszczania', () => {
    expect(OBSTACLES).toEqual({
      tallGrass: { nameKey: 'obstacles.tallGrass', energyCost: 1, durationMs: 2 * MINUTE },
      bush: { nameKey: 'obstacles.bush', energyCost: 2, durationMs: 2 * MINUTE + 30 * SECOND },
      deadTree: { nameKey: 'obstacles.deadTree', energyCost: 2, durationMs: 5 * MINUTE },
      smallTree: { nameKey: 'obstacles.smallTree', energyCost: 4, durationMs: 10 * MINUTE },
      largeTree: { nameKey: 'obstacles.largeTree', energyCost: 6, durationMs: 15 * MINUTE },
    });
  });

  it('uprawy: cena nasion, wzrost, XP i poziom odblokowania', () => {
    expect(CROPS).toEqual({
      grain: {
        nameKey: 'crops.grain',
        seedPrice: 15,
        growthMs: 10 * MINUTE,
        harvestXp: 3,
        unlockLevel: 1,
      },
      potato: {
        nameKey: 'crops.potato',
        seedPrice: 20,
        growthMs: 20 * MINUTE,
        harvestXp: 5,
        unlockLevel: 2,
      },
      carrot: {
        nameKey: 'crops.carrot',
        seedPrice: 25,
        growthMs: 30 * MINUTE,
        harvestXp: 7,
        unlockLevel: 3,
      },
      tomato: {
        nameKey: 'crops.tomato',
        seedPrice: 30,
        growthMs: 40 * MINUTE,
        harvestXp: 9,
        unlockLevel: 4,
      },
    });
  });

  it('czynności: grządka, sianie i zbiór', () => {
    expect(ACTIONS).toEqual({
      till: { nameKey: 'actions.till', energyCost: 1, durationMs: 5 * MINUTE },
      sow: { nameKey: 'actions.sow', energyCost: 1, durationMs: 30 * SECOND },
      harvest: { nameKey: 'actions.harvest', energyCost: 0, durationMs: 10 * SECOND },
    });
  });

  it('poziomy: progi łącznego XP', () => {
    expect(LEVELS).toEqual([
      { level: 1, totalXp: 0 },
      { level: 2, totalXp: 30 },
      { level: 3, totalXp: 80 },
      { level: 4, totalXp: 150 },
      { level: 5, totalXp: 250 },
    ]);
  });

  it('start, energia, plon i rozmiar mapy', () => {
    expect(START).toEqual({ energy: 20, coins: 50, queueLimit: 3 });
    expect(ENERGY).toEqual({ max: 20, regenIntervalMs: 3 * MINUTE });
    expect(HARVEST_YIELD).toBe(1);
    expect(START_MAP_SIZE).toBe(24);
  });

  it('ekwipunek: 5 slotów po 30 sztuk', () => {
    expect(INVENTORY).toEqual({ slots: 5, stackSize: 30 });
  });
});

describe('dane przechodzą walidację schematami', () => {
  it('przeszkody', () => {
    expect(obstaclesSchema.parse(OBSTACLES)).toEqual(OBSTACLES);
  });

  it('uprawy', () => {
    expect(cropsSchema.parse(CROPS)).toEqual(CROPS);
  });

  it('czynności', () => {
    expect(actionsSchema.parse(ACTIONS)).toEqual(ACTIONS);
  });

  it('poziomy', () => {
    expect(levelsSchema.parse(LEVELS)).toEqual(LEVELS);
  });

  it('start, energia i ekwipunek', () => {
    expect(startSchema.parse(START)).toEqual(START);
    expect(energySchema.parse(ENERGY)).toEqual(ENERGY);
    expect(inventorySchema.parse(INVENTORY)).toEqual(INVENTORY);
  });
});

describe('spójność danych', () => {
  it('nazwy są unikalnymi kluczami tłumaczeń w postaci <grupa>.<id>', () => {
    const groups = { obstacles: OBSTACLES, crops: CROPS, actions: ACTIONS };
    const keys: string[] = [];
    for (const [group, entries] of Object.entries(groups)) {
      for (const [id, entry] of Object.entries(entries)) {
        expect(entry.nameKey).toBe(`${group}.${id}`);
        keys.push(entry.nameKey);
      }
    }
    expect(keys).toHaveLength(12);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('każda uprawa odblokowuje się na istniejącym poziomie', () => {
    const levels = LEVELS.map(({ level }) => level);
    for (const crop of Object.values(CROPS)) {
      expect(levels).toContain(crop.unlockLevel);
    }
  });

  it('na poziomie 1 dostępne jest tylko zboże', () => {
    const available = Object.entries(CROPS)
      .filter(([, crop]) => crop.unlockLevel <= 1)
      .map(([id]) => id);
    expect(available).toEqual(['grain']);
  });

  it('energia startowa nie przekracza maksimum', () => {
    expect(START.energy).toBeLessThanOrEqual(ENERGY.max);
  });
});

describe('schematy odrzucają błędne dane', () => {
  it('przyjmują poprawne obiekty wzorcowe', () => {
    expect(obstacleSchema.safeParse(validObstacle).success).toBe(true);
    expect(cropSchema.safeParse(validCrop).success).toBe(true);
    expect(actionSchema.safeParse(validAction).success).toBe(true);
    expect(startSchema.safeParse(validStart).success).toBe(true);
    expect(energySchema.safeParse(validEnergy).success).toBe(true);
    expect(inventorySchema.safeParse(validInventory).success).toBe(true);
  });

  it('brakujące id', () => {
    const { bush: _bush, ...obstacles } = OBSTACLES;
    const { grain: _grain, ...crops } = CROPS;
    const { till: _till, ...actions } = ACTIONS;
    expect(obstaclesSchema.safeParse(obstacles).success).toBe(false);
    expect(cropsSchema.safeParse(crops).success).toBe(false);
    expect(actionsSchema.safeParse(actions).success).toBe(false);
  });

  it('nieznane id', () => {
    expect(obstaclesSchema.safeParse({ ...OBSTACLES, rock: validObstacle }).success).toBe(false);
    expect(cropsSchema.safeParse({ ...CROPS, pumpkin: validCrop }).success).toBe(false);
    expect(actionsSchema.safeParse({ ...ACTIONS, sell: validAction }).success).toBe(false);
  });

  it('nadmiarowe pole', () => {
    expect(cropSchema.safeParse({ ...validCrop, sellPrice: 10 }).success).toBe(false);
    expect(obstacleSchema.safeParse({ ...validObstacle, extra: 1 }).success).toBe(false);
    expect(actionSchema.safeParse({ ...validAction, extra: 1 }).success).toBe(false);
    expect(startSchema.safeParse({ ...validStart, extra: 1 }).success).toBe(false);
    expect(energySchema.safeParse({ ...validEnergy, extra: 1 }).success).toBe(false);
    expect(inventorySchema.safeParse({ ...validInventory, extra: 1 }).success).toBe(false);
  });

  it.each([0, -1, 1.5])('ekwipunek: %s slotów albo sztuk w stosie', (value) => {
    expect(inventorySchema.safeParse({ ...validInventory, slots: value }).success).toBe(false);
    expect(inventorySchema.safeParse({ ...validInventory, stackSize: value }).success).toBe(false);
  });

  it.each([0, -1000, 1.5])('czas %s', (time) => {
    expect(obstacleSchema.safeParse({ ...validObstacle, durationMs: time }).success).toBe(false);
    expect(actionSchema.safeParse({ ...validAction, durationMs: time }).success).toBe(false);
    expect(cropSchema.safeParse({ ...validCrop, growthMs: time }).success).toBe(false);
    expect(energySchema.safeParse({ ...validEnergy, regenIntervalMs: time }).success).toBe(false);
  });

  it('ujemna energia', () => {
    expect(obstacleSchema.safeParse({ ...validObstacle, energyCost: -1 }).success).toBe(false);
    expect(actionSchema.safeParse({ ...validAction, energyCost: -1 }).success).toBe(false);
    expect(startSchema.safeParse({ ...validStart, energy: -1 }).success).toBe(false);
    expect(energySchema.safeParse({ ...validEnergy, max: -1 }).success).toBe(false);
  });

  it('zerowy koszt energii jest dozwolony dla czynności, ale nie dla przeszkody', () => {
    expect(actionSchema.safeParse({ ...validAction, energyCost: 0 }).success).toBe(true);
    expect(obstacleSchema.safeParse({ ...validObstacle, energyCost: 0 }).success).toBe(false);
  });

  it('kolejka bez miejsc', () => {
    expect(startSchema.safeParse({ ...validStart, queueLimit: 0 }).success).toBe(false);
  });

  it.each(['Wysoka trawa', 'grain', ''])('nazwa "%s" niebędąca kluczem tłumaczenia', (nameKey) => {
    expect(obstacleSchema.safeParse({ ...validObstacle, nameKey }).success).toBe(false);
    expect(cropSchema.safeParse({ ...validCrop, nameKey }).success).toBe(false);
    expect(actionSchema.safeParse({ ...validAction, nameKey }).success).toBe(false);
  });

  it.each([
    { name: 'pusta lista', levels: [] },
    { name: 'pierwszy próg różny od 0', levels: [{ level: 1, totalXp: 10 }] },
    {
      name: 'numeracja nie od 1',
      levels: [
        { level: 2, totalXp: 0 },
        { level: 3, totalXp: 30 },
      ],
    },
    {
      name: 'luka w numeracji',
      levels: [
        { level: 1, totalXp: 0 },
        { level: 3, totalXp: 30 },
      ],
    },
    {
      name: 'progi równe',
      levels: [
        { level: 1, totalXp: 0 },
        { level: 2, totalXp: 30 },
        { level: 3, totalXp: 30 },
      ],
    },
    {
      name: 'progi malejące',
      levels: [
        { level: 1, totalXp: 0 },
        { level: 2, totalXp: 30 },
        { level: 3, totalXp: 20 },
      ],
    },
  ])('poziomy: $name', ({ levels }) => {
    expect(levelsSchema.safeParse(levels).success).toBe(false);
  });
});
