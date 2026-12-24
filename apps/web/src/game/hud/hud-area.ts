const EDGE = 16;

/** Kolumna paneli przy lewej krawędzi, w px. Zaczyna się poniżej górnego paska. */
export const HUD_COLUMN = { left: EDGE, top: 92, width: 264 };

/** Na prawo od kolumny i pod górnym paskiem panele nie zasłaniają mapy. */
export const HUD_FREE_FROM = { x: HUD_COLUMN.left + HUD_COLUMN.width, y: 80 };
