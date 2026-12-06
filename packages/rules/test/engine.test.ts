import { describe, expect, it } from 'vitest';
import {
  apply, botAction, bonusOf, canAct, classicCol, createGame, floorPenalty, ladderFor, pendingRows, rackOk, tilePoints, viewFor,
  type BotLevel, type GameState, type Glaze,
} from '../src/index.js';

const seats = (n: number, level: BotLevel = 1) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, bot: true, level }));
const game = (n = 3, wall: 'classic' | 'free' = 'classic', seed = 7) => createGame({ rules: { wall, helper: false }, ladder: null, players: seats(n), seed });

function tiles(s: GameState) {
  return s.bag.length + s.lid.length + s.kilns.flat().length + s.center.length +
    s.players.reduce((a, p) => a + p.racks.reduce((b, k) => b + k.n, 0) + p.wall.flat().filter(x => x !== null).length + p.floor.filter(x => x >= 0).length, 0);
}

function playOut(s: GameState, levels: BotLevel[]) {
  for (let i = 0; i < 5000 && s.phase.k !== 'over'; i++) {
    const seat = s.players.findIndex((_, k) => canAct(s, k));
    const a = botAction(s, levels[seat % levels.length], seat)!;
    const r = apply(s, seat, a);
    expect(r).toEqual({ ok: true });
    expect(tiles(s)).toBe(100);
  }
  return s;
}

describe('setup', () => {
  it('deals 4 tiles to 5, 7 or 9 kilns and keeps 100 tiles', () => {
    for (const [n, k] of [[2, 5], [3, 7], [4, 9]]) {
      const s = game(n);
      expect(s.kilns).toHaveLength(k);
      expect(s.kilns.every(x => x.length === 4)).toBe(true);
      expect(tiles(s)).toBe(100);
      expect(s.crownInCenter).toBe(true);
    }
  });
});

describe('drafting', () => {
  it('moves leftovers to the courtyard and gives the crown to the first courtyard taker', () => {
    const s = game(2);
    const seat = s.cur, k = s.kilns[0], c = k[0];
    const same = k.filter(x => x === c).length;
    expect(apply(s, seat, { t: 'take', src: 0, c, row: 4 }).ok).toBe(true);
    expect(s.center).toHaveLength(4 - same);
    expect(s.players[seat].racks[4]).toEqual({ c, n: same });
    if (s.center.length) {
      const other = s.cur, c2 = s.center[0];
      expect(apply(s, other, { t: 'take', src: -1, c: c2, row: -1 }).ok).toBe(true);
      expect(s.crownInCenter).toBe(false);
      expect(s.first).toBe(other);
      expect(s.players[other].floor[0]).toBe(-1);
    }
  });
  it('refuses a rack of another glaze, a full rack, or a glaze already in that mosaic row', () => {
    const s = game(2), p = s.players[0];
    p.racks[2] = { c: 1, n: 1 };
    expect(rackOk(p, 2, 0)).toBe(false);
    expect(rackOk(p, 2, 1)).toBe(true);
    p.racks[0] = { c: 3, n: 1 };
    expect(rackOk(p, 0, 3)).toBe(false);
    p.wall[1][classicCol(1, 4)] = 4;
    expect(rackOk(p, 1, 4)).toBe(false);
  });
  it('rejects moves out of turn', () => {
    const s = game(2), other = (s.cur + 1) % 2;
    expect(apply(s, other, { t: 'take', src: 0, c: s.kilns[0][0], row: -1 }).ok).toBe(false);
  });
});

describe('scoring', () => {
  const empty = () => [0, 1, 2, 3, 4].map(() => [null, null, null, null, null] as (Glaze | null)[]);
  it('scores 1 alone, row length, column length, or both', () => {
    const w = empty();
    w[2][2] = 0; expect(tilePoints(w, 2, 2)).toBe(1);
    w[2][3] = 1; expect(tilePoints(w, 2, 3)).toBe(2);
    w[1][3] = 2; expect(tilePoints(w, 1, 3)).toBe(2);
    w[1][2] = 3; expect(tilePoints(w, 1, 2)).toBe(4);
  });
  it('uses the printed floor penalties', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 9].map(floorPenalty)).toEqual([0, -1, -2, -4, -6, -8, -11, -14, -14]);
  });
  it('gives +2 a row, +7 a column, +10 a full glaze', () => {
    const s = game(2), p = s.players[0];
    for (let c = 0; c < 5; c++) p.wall[0][c] = ((c + 0) % 5) as Glaze;
    for (let r = 0; r < 5; r++) p.wall[r][0] = ((0 - r + 5) % 5) as Glaze;
    expect(bonusOf(p)).toMatchObject({ rows: 1, cols: 1, sets: 0, bonus: 9 });
  });
});

describe('whole games', () => {
  it('bots finish classic games for 2, 3 and 4 players, every level, with all 100 tiles kept', () => {
    for (const n of [2, 3, 4]) for (const seed of [1, 2, 3]) {
      const s = playOut(game(n, 'classic', seed), [0, 1, 2, 3]);
      expect(s.phase.k).toBe('over');
      expect(s.players.some(p => p.wall.some(r => r.every(x => x !== null)))).toBe(true);
      expect(s.final!.some(f => f.place === 1)).toBe(true);
      expect(s.round).toBeGreaterThanOrEqual(5);
    }
  });
  it('free mosaic games finish and never repeat a glaze in a column', () => {
    for (const seed of [4, 5, 6]) {
      const s = playOut(game(3, 'free', seed), [1, 2, 3]);
      expect(s.phase.k).toBe('over');
      for (const p of s.players) for (let col = 0; col < 5; col++) {
        const g = p.wall.map(r => r[col]).filter(x => x !== null);
        expect(new Set(g).size).toBe(g.length);
      }
    }
  });
  it('free mosaic asks for a column with full racks pending', () => {
    const s = game(2, 'free', 9);
    for (let i = 0; i < 500 && s.phase.k === 'draft'; i++) { const a = botAction(s, 1, s.cur)!; apply(s, s.cur, a); }
    if (s.phase.k === 'wall') {
      const seat = s.players.findIndex(p => pendingRows(p).length);
      expect(canAct(s, seat)).toBe(true);
      expect(apply(s, seat, { t: 'place', row: 9, col: 0 }).ok).toBe(false);
    }
  });
  it('Expert beats Easy most of the time', () => {
    let wins = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = playOut(createGame({ rules: { wall: 'classic', helper: false }, ladder: null, seed, players: [{ id: 'e', name: 'E', bot: true, level: 3 }, { id: 'z', name: 'Z', bot: true, level: 0 }] }), [3, 0]);
      if (s.final!.find(f => f.seat === 0)!.place === 1) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(14);
  });
});

describe('table rules', () => {
  it('only the classic mosaic without helper is ranked', () => {
    expect(ladderFor({ wall: 'classic', helper: false })).toBe('classic');
    expect(ladderFor({ wall: 'free', helper: false })).toBeNull();
    expect(ladderFor({ wall: 'classic', helper: true })).toBeNull();
  });
  it('views hide the bag order', () => {
    const v = viewFor(game(3), 1);
    expect(typeof v.bag).toBe('number');
    expect(v.you).toEqual({ seat: 1, canAct: expect.any(Boolean) });
  });
});
