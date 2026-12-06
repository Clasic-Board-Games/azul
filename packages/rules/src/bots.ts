import { apply as applyMove, classicCol, pendingRows, rackOk, tilePoints, wallSpots, type Action, type GameState, type PlayerState } from './engine.js';
import { PENALTY } from './modes.js';
import type { BotLevel, Glaze } from './types.js';

export interface Option { src: number; c: number; row: number; cnt: number }

/** Every legal draft for a seat: each glaze in each kiln or the courtyard, onto each allowed rack or the floor. */
export function draftOptions(s: GameState, seat: number): Option[] {
  const p = s.players[seat], out: Option[] = [];
  const pools: [number, Glaze[]][] = s.kilns.map((k, i) => [i, k] as [number, Glaze[]]).filter(([, k]) => k.length);
  if (s.center.length) pools.push([-1, s.center]);
  for (const [src, pool] of pools) {
    for (const c of new Set(pool)) {
      const cnt = pool.filter(x => x === c).length;
      for (let row = -1; row < 5; row++) if (row < 0 || rackOk(p, row, c)) out.push({ src, c, row, cnt });
    }
  }
  return out;
}

function noise(s: GameState) {
  let t = (s.rs = (s.rs + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Points the tile from rack r would score if set now (best column in the free mosaic). */
function wallValue(s: GameState, p: PlayerState, r: number, c: number) {
  const W = p.wall.map(x => x.slice());
  const spots = s.rules.wall === 'classic' ? [classicCol(r, c)] : wallSpots(s, p, r, c);
  let best = 0, col = spots[0] ?? -1;
  for (const k of spots) { W[r][k] = c as Glaze; const v = tilePoints(W, r, k); if (v > best) { best = v; col = k; } W[r][k] = null; }
  return { pts: best, col };
}

/** How good a draft looks to a bot of this level. Higher is better. */
export function scoreOption(s: GameState, p: PlayerState, o: Option, level: BotLevel): number {
  let placed = 0, done = false, need = 0;
  if (o.row >= 0) { const k = p.racks[o.row]; placed = Math.min(o.row + 1 - k.n, o.cnt); done = k.n + placed === o.row + 1; need = o.row + 1 - k.n - placed; }
  const crown = o.src === -1 && s.crownInCenter;
  let fl = p.floor.length, pen = 0;
  if (crown) { if (fl < 7) pen += PENALTY[fl]; fl++; }
  for (let k = 0; k < o.cnt - placed; k++) { if (fl < 7) pen += PENALTY[fl]; fl++; }
  const floorW = [1.2, 1.3, 1.4, 1.6][level];
  let v = placed * 0.6 + pen * floorW;
  if (o.row < 0) return v - 1 + noise(s) * [4, 0.9, 0.3, 0.05][level];
  if (level === 0) return v + (done ? 1 : 0) + noise(s) * 4;
  const wv = level >= 2 ? wallValue(s, p, o.row, o.c) : { pts: 1, col: -1 };
  if (done) v += 1.5 + wv.pts * (level >= 2 ? 1 : 0.3);
  else v -= need * (level >= 2 ? 0.45 : 0.2);
  return v + noise(s) * [4, 0.9, 0.3, 0.05][level];
}

export function bestDraft(s: GameState, seat: number, level: BotLevel): Option | null {
  const opts = draftOptions(s, seat).map(o => ({ o, v: scoreOption(s, s.players[seat], o, level) })).sort((a, b) => b.v - a.v);
  if (!opts.length) return null;
  if (level < 3) return opts[0].o;
  // Expert: look one move ahead and avoid handing the next player a big turn.
  let best = opts[0].o, bv = -Infinity;
  for (const { o, v } of opts.slice(0, 10)) {
    const t = structuredClone(s);
    applyDraft(t, seat, o);
    let reply = 0;
    if (t.phase.k === 'draft' && t.cur !== seat) {
      const next = t.cur, ro = draftOptions(t, next);
      for (const r of ro) reply = Math.max(reply, scoreOption(t, t.players[next], r, 2));
    }
    const total = v - reply * 0.5;
    if (total > bv) { bv = total; best = o; }
  }
  return best;
}

/** Free mosaic: column for the top pending rack. Easy picks any; others take the most points, then the middle. */
export function bestSpot(s: GameState, seat: number, level: BotLevel): { row: number; col: number } | null {
  const p = s.players[seat], r = pendingRows(p)[0];
  if (r === undefined) return null;
  const c = p.racks[r].c!, spots = wallSpots(s, p, r, c);
  if (!spots.length) return null;
  if (level === 0) return { row: r, col: spots[Math.floor(noise(s) * spots.length)] };
  let best = spots[0], bv = -Infinity;
  for (const col of spots) {
    const W = p.wall.map(x => x.slice()); W[r][col] = c;
    const v = tilePoints(W, r, col) + (level >= 2 ? p.wall.filter(x => x[col] !== null).length * 0.3 : 0) - Math.abs(col - 2) * 0.05;
    if (v > bv) { bv = v; best = col; }
  }
  return { row: r, col: best };
}

export function botAction(s: GameState, level: BotLevel, seat: number): Action | null {
  if (s.phase.k === 'draft') { const o = bestDraft(s, seat, level); return o ? { t: 'take', src: o.src, c: o.c, row: o.row } : null; }
  if (s.phase.k === 'wall') { const m = bestSpot(s, seat, level); return m ? { t: 'place', row: m.row, col: m.col } : null; }
  return null;
}

function applyDraft(s: GameState, seat: number, o: Option) { applyMove(s, seat, { t: 'take', src: o.src, c: o.c, row: o.row }); }
