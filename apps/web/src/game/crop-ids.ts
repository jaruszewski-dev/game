import { CROPS, type CropId } from '@osada/game-data';

/** Wszystkie uprawy w kolejności z tabeli w specce. */
export const CROP_IDS = Object.keys(CROPS) as CropId[];
