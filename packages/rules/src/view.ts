import { canAct, type FinalSeat, type GameState, type LastMove, type LogLine, type Phase, type Rack, type Tiling } from './engine.js';
import type { LadderId, Rules } from './modes.js';
import type { Glaze } from './types.js';

export interface SeatView {
  id: string; name: string; bot: boolean; level: number;
  racks: Rack[]; wall: (Glaze | null)[][]; floor: number[]; score: number;
}
export interface GameView {
  rules: Rules;
  ladder: LadderId | null;
  players: SeatView[];
  you: { seat: number; canAct: boolean } | null;
  kilns: Glaze[][];
  center: Glaze[];
  crownInCenter: boolean;
  bag: number;
  lid: number;
  cur: number;
  first: number;
  round: number;
  phase: Phase;
  last: LastMove | null;
  tiling: Tiling[];
  tilingRound: number;
  penalties: Record<number, number>;
  log: LogLine[];
  final: FinalSeat[] | null;
}

/** Everything in this game is on the table for all to see; only the bag order stays hidden. */
export function viewFor(s: GameState, seat: number | null): GameView {
  return {
    rules: s.rules,
    ladder: s.ladder,
    players: s.players.map(p => ({ id: p.id, name: p.name, bot: p.bot, level: p.level, racks: p.racks.map(k => ({ ...k })), wall: p.wall.map(r => r.slice()), floor: p.floor.slice(), score: p.score })),
    you: seat !== null ? { seat, canAct: canAct(s, seat) } : null,
    kilns: s.kilns.map(k => k.slice()),
    center: s.center.slice(),
    crownInCenter: s.crownInCenter,
    bag: s.bag.length,
    lid: s.lid.length,
    cur: s.cur,
    first: s.first,
    round: s.round,
    phase: s.phase,
    last: s.last,
    tiling: s.tiling.slice(),
    tilingRound: s.tilingRound,
    penalties: { ...s.penalties },
    log: s.log.slice(-60),
    final: s.final,
  };
}
