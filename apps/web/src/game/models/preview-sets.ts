/** Zestawy modeli na stronie podglądu; pierwszy jest domyślny. */
export const PREVIEW_SETS = ['vegetation', 'crops', 'settlement'] as const;
export type PreviewSet = (typeof PREVIEW_SETS)[number];
