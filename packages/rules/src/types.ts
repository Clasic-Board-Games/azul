/** The five glazes, in the order of the classic mosaic's first row. Stored as numbers 0–4. */
export const GLAZES = ['Cobalt', 'Saffron', 'Ember', 'Onyx', 'Pearl'] as const;
export type Glaze = 0 | 1 | 2 | 3 | 4;
/** -1 on the floor line is the crown token (first-player marker). */
export const CROWN = -1;
export type BotLevel = 0 | 1 | 2 | 3;
export type WallMode = 'classic' | 'free';
