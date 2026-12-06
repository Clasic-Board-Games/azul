import type { BotLevel, WallMode } from './types.js';

/** Everything the host can set for a table. */
export interface Rules {
  /** classic: each glaze has its printed spot in every row. free: any column, never the same glaze twice in a column. */
  wall: WallMode;
  /** Kids helper: glowing racks and a warning before tiles fall to the floor. Client-side help only. */
  helper: boolean;
}
export interface TableSettings extends Rules { name: string; players: number; ranked: boolean }

export type LadderId = 'classic';
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
/** Kilns (factory displays) by player count. */
export const KILNS: Record<number, number> = { 2: 5, 3: 7, 4: 9 };
export const PENALTY = [-1, -1, -2, -2, -2, -3, -3] as const;
export const BOT_LEVELS = ['Easy', 'Normal', 'Hard', 'Expert'] as const;
export const BOT_BLURB: Record<BotLevel, string> = { 0: 'Easy: grabs tiles at random', 1: 'Normal: fills racks, avoids the floor', 2: 'Hard: chases big lines', 3: 'Expert: plans columns and sets' };
export const MODE_LABEL: Record<WallMode, string> = { classic: 'Classic mosaic', free: 'Free mosaic' };

export const PRESETS: Record<LadderId, { label: string; desc: string; rules: Rules }> = {
  classic: { label: 'Classic', desc: 'The standard rules on the classic mosaic.', rules: { wall: 'classic', helper: false } },
};

/** Ranked titles shown in the client, by rating. */
export const TITLES = [
  { min: 0, name: 'Apprentice' },
  { min: 1150, name: 'Glazer' },
  { min: 1400, name: 'Master Glazer' },
  { min: 1650, name: 'Grandmaster' },
] as const;
export const titleFor = (rating: number) => [...TITLES].reverse().find(t => rating >= t.min)!.name;

const clamp = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d;
};

export function sanitizeRules(input: any): Rules {
  const i = input ?? {};
  return { wall: i.wall === 'free' ? 'free' : 'classic', helper: i.helper === true };
}

export function sanitizeTable(input: any): TableSettings {
  const rules = sanitizeRules(input);
  const name = String(input?.name ?? 'My table').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40) || 'My table';
  return { ...rules, name, players: clamp(input?.players, MIN_PLAYERS, MAX_PLAYERS, 3), ranked: input?.ranked !== false };
}

/** Ranked only with the standard rules: classic mosaic, no helper. */
export function ladderFor(r: Rules): LadderId | null {
  return r.wall === 'classic' && !r.helper ? 'classic' : null;
}

export function rulesSummary(r: Rules & { players?: number }): string[] {
  const out = [
    `${MODE_LABEL[r.wall]}. ${r.players ? `${r.players} players, ${KILNS[r.players]} kilns.` : '5, 7 or 9 kilns for 2, 3 or 4 players.'} 100 tiles, 20 of each glaze.`,
    'On your turn take every tile of one glaze from one kiln (the rest slide to the courtyard) or from the courtyard. First into the courtyard takes the crown: first next round, but −1 on your floor.',
    'Put them on one rack (rows hold 1 to 5) of a single glaze that is not already in that row of your mosaic. Extras break on the floor: −1, −1, −2, −2, −2, −3, −3.',
    'When the tiles run out, each full rack sets one tile in the mosaic and scores 1, or the length of the lines it joins.',
    'The game ends after the round where someone completes a row. Bonuses: +2 per row, +7 per column, +10 per glaze with all 5 placed.',
  ];
  if (r.wall === 'free') out.push('Free mosaic: you choose the column for each tile, but a column can hold each glaze only once. A tile with no legal spot breaks on the floor.');
  if (r.helper) out.push('Kids helper on: racks glow where tiles fit and you are warned before tiles hit the floor.');
  return out;
}
