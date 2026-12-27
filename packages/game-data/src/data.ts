import type {
  Action,
  ActionId,
  Crop,
  CropId,
  Energy,
  Inventory,
  Level,
  Obstacle,
  ObstacleId,
  Start,
} from './schemas';

/** XP za oczyszczenie przeszkody jest równe `energyCost`. */
export const OBSTACLES: Readonly<Record<ObstacleId, Readonly<Obstacle>>> = {
  tallGrass: { nameKey: 'obstacles.tallGrass', energyCost: 1, durationMs: 120_000 },
  bush: { nameKey: 'obstacles.bush', energyCost: 2, durationMs: 150_000 },
  deadTree: { nameKey: 'obstacles.deadTree', energyCost: 2, durationMs: 300_000 },
  smallTree: { nameKey: 'obstacles.smallTree', energyCost: 4, durationMs: 600_000 },
  largeTree: { nameKey: 'obstacles.largeTree', energyCost: 6, durationMs: 900_000 },
};

export const CROPS: Readonly<Record<CropId, Readonly<Crop>>> = {
  grain: {
    nameKey: 'crops.grain',
    seedPrice: 15,
    growthMs: 600_000,
    harvestXp: 3,
    unlockLevel: 1,
  },
  potato: {
    nameKey: 'crops.potato',
    seedPrice: 20,
    growthMs: 1_200_000,
    harvestXp: 5,
    unlockLevel: 2,
  },
  carrot: {
    nameKey: 'crops.carrot',
    seedPrice: 25,
    growthMs: 1_800_000,
    harvestXp: 7,
    unlockLevel: 3,
  },
  tomato: {
    nameKey: 'crops.tomato',
    seedPrice: 30,
    growthMs: 2_400_000,
    harvestXp: 9,
    unlockLevel: 4,
  },
};

export const ACTIONS: Readonly<Record<ActionId, Readonly<Action>>> = {
  till: { nameKey: 'actions.till', energyCost: 1, durationMs: 300_000 },
  sow: { nameKey: 'actions.sow', energyCost: 1, durationMs: 30_000 },
  harvest: { nameKey: 'actions.harvest', energyCost: 0, durationMs: 10_000 },
};

/** `totalXp` to łączne XP od początku gry. */
export const LEVELS: readonly Readonly<Level>[] = [
  { level: 1, totalXp: 0 },
  { level: 2, totalXp: 30 },
  { level: 3, totalXp: 80 },
  { level: 4, totalXp: 150 },
  { level: 5, totalXp: 250 },
];

/** `queueLimit` liczy także trwającą czynność. */
export const START: Readonly<Start> = { energy: 20, coins: 50, queueLimit: 3 };

export const ENERGY: Readonly<Energy> = { max: 20, regenIntervalMs: 180_000 };

/** `stackSize` to najwięcej sztuk jednego rodzaju w slocie. */
export const INVENTORY: Readonly<Inventory> = { slots: 5, stackSize: 30 };

/** Liczba sztuk produktu z jednego zbioru. */
export const HARVEST_YIELD = 1;

/** Bok kwadratowej mapy startowej w kafelkach. */
export const START_MAP_SIZE = 24;
