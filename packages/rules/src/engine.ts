import { KILNS, PENALTY, type LadderId, type Rules } from './modes.js';
import { CROWN, GLAZES, type BotLevel, type Glaze } from './types.js';

/* ------------------------------------------------------------------ state */

export interface Rack { c: Glaze | null; n: number }
/** The parts of a player's area the placement rules look at (a seat's view has them too). */
export type BoardLike = Pick<PlayerState, 'racks' | 'wall'>;

export interface PlayerState {
  id: string;
  name: string;
  bot: boolean;
  level: BotLevel;
  /** Five racks (pattern lines); rack r holds r + 1 tiles. */
  racks: Rack[];
  /** 5×5 mosaic: the glaze set in each cell, or null. */
  wall: (Glaze | null)[][];
  /** Floor line, left to right. -1 is the crown token. */
  floor: number[];
  score: number;
  /** Running totals for the result. */
  stats: { tilesSet: number; floorLost: number; bestTile: number; turns: number };
}

export type Phase =
  | { k: 'draft' }
  /** Free mosaic only: players with full racks pick a column, top rack first, all at once. */
  | { k: 'wall' }
  | { k: 'over'; reason: string };

export interface LogLine { at: number; seat: number; text: string }

/** The last draft, for the client's animation. */
export interface LastMove { seat: number; src: number; c: Glaze; row: number; got: number; placed: number; crown: boolean; seq: number }
/** One tile set into a mosaic at the end of a round. */
export interface Tiling { seat: number; row: number; col: number; pts: number }

export interface FinalSeat {
  seat: number;
  place: number;
  total: number;
  /** Points from setting tiles, after floor penalties, before bonuses. */
  wallPoints: number;
  rows: number;
  cols: number;
  sets: number;
  bonus: number;
  floorLost: number;
  tilesSet: number;
  bestTile: number;
}

export interface GameState {
  v: 1;
  rules: Rules;
  ladder: LadderId | null;
  seed: number;
  rs: number;
  players: PlayerState[];
  bag: Glaze[];
  lid: Glaze[];
  kilns: Glaze[][];
  center: Glaze[];
  crownInCenter: boolean;
  cur: number;
  /** Who took the crown this round (starts next round). */
  first: number;
  round: number;
  phase: Phase;
  log: LogLine[];
  last: LastMove | null;
  /** Tiles set at the end of the latest round, and the floor penalties taken then. */
  tiling: Tiling[];
  tilingRound: number;
  penalties: Record<number, number>;
  final: FinalSeat[] | null;
  startedAt: number;
  endedAt: number | null;
}

export type Action =
  /** src: kiln index, or -1 for the courtyard. row: rack 0–4, or -1 for the floor. */
  | { t: 'take'; src: number; c: number; row: number }
  /** Free mosaic: set the tile from your top full rack `row` into column `col`. */
  | { t: 'place'; row: number; col: number };

export type Result = { ok: true } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const OK: Result = { ok: true };

/* ------------------------------------------------------------------ helpers */

/** Classic mosaic: column of glaze c in row r. */
export const classicCol = (r: number, c: number) => (c + r) % 5;
/** Classic mosaic: glaze printed at row r, column col. */
export const classicGlaze = (r: number, col: number) => ((col - r + 5) % 5) as Glaze;

function rand(s: GameState) {
  let t = (s.rs = (s.rs + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle<T>(s: GameState, a: T[]) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand(s) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const name = (s: GameState, seat: number) => s.players[seat].name;
function log(s: GameState, seat: number, text: string, now = Date.now()) {
  s.log.push({ at: now, seat, text });
  if (s.log.length > 200) s.log.splice(0, s.log.length - 200);
}

export const rowHas = (p: BoardLike, r: number, c: number) => p.wall[r].includes(c as Glaze);
export const colHas = (p: BoardLike, col: number, c: number) => p.wall.some(row => row[col] === c);

/** Can glaze c go on rack r? */
export function rackOk(p: BoardLike, r: number, c: number) {
  const k = p.racks[r];
  return k.n < r + 1 && (k.c === null || k.c === c) && !rowHas(p, r, c);
}

/** Free columns where the tile from rack r (glaze c) may be set. */
export function wallSpots(s: Pick<GameState, 'rules'>, p: BoardLike, r: number, c: number): number[] {
  if (s.rules.wall === 'classic') { const col = classicCol(r, c); return p.wall[r][col] === null ? [col] : []; }
  return [0, 1, 2, 3, 4].filter(col => p.wall[r][col] === null && !colHas(p, col, c));
}

/** Points for a tile just set at (r, col): 1 alone, else the length of each line it joins. */
export function tilePoints(wall: (Glaze | null)[][], r: number, col: number) {
  let h = 1, v = 1;
  for (let x = col - 1; x >= 0 && wall[r][x] !== null; x--) h++;
  for (let x = col + 1; x < 5 && wall[r][x] !== null; x++) h++;
  for (let y = r - 1; y >= 0 && wall[y][col] !== null; y--) v++;
  for (let y = r + 1; y < 5 && wall[y][col] !== null; y++) v++;
  return (h > 1 ? h : 0) + (v > 1 ? v : 0) || 1;
}

/** Racks that are full and still waiting to be set (free mosaic phase). */
export function pendingRows(p: BoardLike) {
  return p.racks.map((k, r) => (k.n === r + 1 ? r : -1)).filter(r => r >= 0);
}

export function floorPenalty(n: number) {
  let t = 0;
  for (let i = 0; i < Math.min(n, PENALTY.length); i++) t += PENALTY[i];
  return t;
}

/* ------------------------------------------------------------------ setup */

export interface NewGame { rules: Rules; ladder: LadderId | null; players: { id: string; name: string; bot: boolean; level: BotLevel }[]; seed?: number }

export function createGame(o: NewGame, now = Date.now()): GameState {
  const seed = o.seed ?? Math.floor(Math.random() * 2 ** 31);
  const s: GameState = {
    v: 1, rules: o.rules, ladder: o.ladder, seed, rs: seed,
    players: o.players.map(p => ({
      ...p, racks: [0, 1, 2, 3, 4].map(() => ({ c: null, n: 0 })), wall: [0, 1, 2, 3, 4].map(() => [null, null, null, null, null]),
      floor: [], score: 0, stats: { tilesSet: 0, floorLost: 0, bestTile: 0, turns: 0 },
    })),
    bag: [], lid: [], kilns: [], center: [], crownInCenter: true,
    cur: 0, first: 0, round: 1, phase: { k: 'draft' }, log: [], last: null, tiling: [], tilingRound: 0, penalties: {}, final: null,
    startedAt: now, endedAt: null,
  };
  for (let c = 0; c < 5; c++) for (let i = 0; i < 20; i++) s.bag.push(c as Glaze);
  shuffle(s, s.bag);
  s.cur = s.first = Math.floor(rand(s) * s.players.length);
  fillKilns(s);
  log(s, s.cur, `Round 1. ${name(s, s.cur)} goes first.`, now);
  return s;
}

function fillKilns(s: GameState) {
  s.kilns = [];
  for (let k = 0; k < KILNS[s.players.length]; k++) {
    const t: Glaze[] = [];
    for (let i = 0; i < 4; i++) {
      if (!s.bag.length) { s.bag = shuffle(s, s.lid); s.lid = []; }
      if (!s.bag.length) break;
      t.push(s.bag.pop()!);
    }
    s.kilns.push(t);
  }
  s.center = [];
  s.crownInCenter = true;
}

/* ------------------------------------------------------------------ whose move */

/** The seat expected to move in the draft, or -1 in the wall phase (several may) or at the end. */
export function actor(s: GameState) { return s.phase.k === 'draft' ? s.cur : -1; }

export function canAct(s: GameState, seat: number): boolean {
  if (s.phase.k === 'draft') return seat === s.cur;
  if (s.phase.k === 'wall') return pendingRows(s.players[seat]).length > 0;
  return false;
}

/* ------------------------------------------------------------------ actions */

export function apply(s: GameState, seat: number, a: Action, now = Date.now()): Result {
  if (!a || typeof a !== 'object') return fail('Bad move');
  if (!canAct(s, seat)) return fail('It is not your turn');
  if (a.t === 'take') return take(s, seat, a, now);
  if (a.t === 'place') return place(s, seat, a, now);
  return fail('Unknown move');
}

function take(s: GameState, seat: number, a: { src: number; c: number; row: number }, now: number): Result {
  if (s.phase.k !== 'draft') return fail('Not the time to take tiles');
  const c = Number(a.c), src = Number(a.src), row = Number(a.row);
  if (!Number.isInteger(c) || c < 0 || c > 4) return fail('Pick a glaze');
  if (!Number.isInteger(row) || row < -1 || row > 4) return fail('Pick a rack or the floor');
  const pool = src === -1 ? s.center : s.kilns[src];
  if (!pool) return fail('No such kiln');
  const got = pool.filter(x => x === c).length;
  if (!got) return fail(`No ${GLAZES[c]} there`);
  const p = s.players[seat];
  if (row >= 0 && !rackOk(p, row, c)) return fail(`Rack ${row + 1} can't take ${GLAZES[c]}`);

  let crown = false;
  if (src === -1) {
    s.center = s.center.filter(x => x !== c);
    if (s.crownInCenter) { s.crownInCenter = false; s.first = seat; crown = true; p.floor.push(CROWN); }
  } else {
    s.center.push(...pool.filter(x => x !== c));
    s.kilns[src] = [];
  }
  let placed = 0;
  if (row >= 0) {
    const k = p.racks[row];
    placed = Math.min(row + 1 - k.n, got);
    k.c = c as Glaze; k.n += placed;
  }
  for (let i = placed; i < got; i++) toFloor(s, p, c as Glaze);
  p.stats.turns++;
  s.last = { seat, src, c: c as Glaze, row, got, placed, crown, seq: (s.last?.seq ?? 0) + 1 };
  const broke = got - placed;
  log(s, seat, `${name(s, seat)} took ${got} ${GLAZES[c]} from ${src === -1 ? 'the courtyard' : `kiln ${src + 1}`}${row >= 0 ? ` to rack ${row + 1}` : ' to the floor'}${row >= 0 && broke ? ` (${broke} broke)` : ''}${crown ? ' and the crown' : ''}.`, now);

  if (s.kilns.every(k => !k.length) && !s.center.length) endDraft(s, now);
  else s.cur = (s.cur + 1) % s.players.length;
  return OK;
}

function toFloor(s: GameState, p: PlayerState, c: Glaze) {
  if (p.floor.length < PENALTY.length) p.floor.push(c);
  else s.lid.push(c);
}

function setTile(s: GameState, seat: number, r: number, col: number) {
  const p = s.players[seat], k = p.racks[r], c = k.c!;
  p.wall[r][col] = c;
  const pts = tilePoints(p.wall, r, col);
  p.score += pts;
  p.stats.tilesSet++;
  p.stats.bestTile = Math.max(p.stats.bestTile, pts);
  for (let i = 0; i < r; i++) s.lid.push(c);
  k.c = null; k.n = 0;
  s.tiling.push({ seat, row: r, col, pts });
}

/** A full rack with nowhere to go (free mosaic) breaks onto the floor. */
function breakRack(s: GameState, p: PlayerState, r: number) {
  const k = p.racks[r];
  for (let i = 0; i < k.n; i++) toFloor(s, p, k.c!);
  k.c = null; k.n = 0;
}

function endDraft(s: GameState, now: number) {
  s.tiling = [];
  s.tilingRound = s.round;
  s.penalties = {};
  if (s.rules.wall === 'classic') {
    for (let r = 0; r < 5; r++) s.players.forEach((p, seat) => { const k = p.racks[r]; if (k.n === r + 1) setTile(s, seat, r, classicCol(r, k.c!)); });
    return endRound(s, now);
  }
  s.phase = { k: 'wall' };
  log(s, -1, 'Kilns are empty. Everyone sets their full racks.', now);
  settleStuck(s);
}

/** Free mosaic: break racks that can't be placed; finish the round when nobody has a choice left. */
function settleStuck(s: GameState, now = Date.now()) {
  s.players.forEach(p => {
    for (;;) {
      const rows = pendingRows(p);
      if (!rows.length) break;
      const r = rows[0];
      if (wallSpots(s, p, r, p.racks[r].c!).length) break;
      breakRack(s, p, r);
    }
  });
  if (s.players.every(p => !pendingRows(p).length)) endRound(s, now);
}

function place(s: GameState, seat: number, a: { row: number; col: number }, now: number): Result {
  if (s.phase.k !== 'wall') return fail('Not the time to set tiles');
  const p = s.players[seat], rows = pendingRows(p), r = Number(a.row), col = Number(a.col);
  if (r !== rows[0]) return fail(`Set rack ${rows[0] + 1} first`);
  if (!wallSpots(s, p, r, p.racks[r].c!).includes(col)) return fail('That spot is not allowed');
  setTile(s, seat, r, col);
  settleStuck(s, now);
  return OK;
}

function endRound(s: GameState, now: number) {
  s.players.forEach((p, seat) => {
    const pen = floorPenalty(p.floor.length);
    if (pen) {
      const before = p.score;
      p.score = Math.max(0, p.score + pen);
      p.stats.floorLost += before - p.score;
      s.penalties[seat] = p.score - before;
    }
    p.floor.forEach(c => { if (c !== CROWN) s.lid.push(c as Glaze); });
    p.floor = [];
  });
  const done = s.players.some(p => p.wall.some(row => row.every(x => x !== null)));
  if (done) return finish(s, 'A row of the mosaic is complete', now);
  s.round++;
  s.cur = s.first;
  s.phase = { k: 'draft' };
  fillKilns(s);
  log(s, s.cur, `Round ${s.round}. ${name(s, s.cur)} has the crown and goes first.`, now);
}

/* ------------------------------------------------------------------ end */

export function bonusOf(p: PlayerState) {
  const rows = p.wall.filter(r => r.every(x => x !== null)).length;
  let cols = 0, sets = 0;
  for (let col = 0; col < 5; col++) if (p.wall.every(r => r[col] !== null)) cols++;
  for (let c = 0; c < 5; c++) if (p.wall.flat().filter(x => x === c).length === 5) sets++;
  return { rows, cols, sets, bonus: rows * 2 + cols * 7 + sets * 10 };
}

export function finish(s: GameState, reason: string, now = Date.now()) {
  const rows = s.players.map((p, seat) => {
    const b = bonusOf(p), wallPoints = p.score;
    p.score += b.bonus;
    return { seat, place: 0, total: p.score, wallPoints, ...b, floorLost: p.stats.floorLost, tilesSet: p.stats.tilesSet, bestTile: p.stats.bestTile };
  });
  const order = [...rows].sort((a, b) => b.total - a.total || b.rows - a.rows);
  order.forEach((f, i) => {
    const prev = order[i - 1];
    f.place = prev && prev.total === f.total && prev.rows === f.rows ? prev.place : i + 1;
  });
  s.final = rows;
  s.phase = { k: 'over', reason };
  s.endedAt = now;
  const win = order.filter(f => f.place === 1).map(f => name(s, f.seat));
  log(s, -1, `Game over. ${win.join(' and ')} ${win.length > 1 ? 'share the win' : 'wins'} with ${order[0].total}.`, now);
}

export const places = (s: GameState) => s.final?.map(f => ({ seat: f.seat, place: f.place, total: f.total })) ?? [];
