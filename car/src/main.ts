// Tessera on a car screen: take every tile of one glaze from a kiln, fill your racks, set your mosaic.
import { apply, botAction, classicGlaze, CROWN, createGame, floorPenalty, GLAZES, rackOk, type BotLevel, type GameState, type PlayerState } from '../../packages/rules/src/index';
import { $, esc, run, seatsBar, sleep, type Ctx, type Game } from './kit';

const HEX = ['#2f6bff', '#ffc83d', '#ff6a3d', '#3a3d52', '#f2efe6'];
const LEVEL: Record<string, BotLevel> = { easy: 0, normal: 1, hard: 2 };
let ctx: Ctx<GameState>;
let pick: { src: number; c: number } | null = null;

const tile = (c: number, attrs = '', cls = '') => c === CROWN ? `<span class="t crown ${cls}" ${attrs}>👑</span>` : `<span class="t ${cls}" style="--g:${HEX[c]}" ${attrs}></span>`;

function boardHtml(p: PlayerState, i: number, me: boolean) {
  const racks = p.racks.map((r, row) => {
    const ok = me && pick && rackOk(p, row, pick.c);
    const cells = Array.from({ length: row + 1 }, (_, k) => (k < r.n ? tile(r.c!) : '<span class="t empty"></span>')).reverse().join('');
    return `<div class="rack ${ok ? 'ok' : ''}" ${ok ? `data-row="${row}"` : ''}>${cells}</div>`;
  }).join('');
  const wall = p.wall.map((row, r) => `<div class="wrow">${row.map((c, col) => c !== null ? tile(c) : `<span class="t ghost" style="--g:${HEX[classicGlaze(r, col)]}"></span>`).join('')}</div>`).join('');
  const floor = Array.from({ length: 7 }, (_, k) => `<span class="fl">${p.floor[k] !== undefined ? tile(p.floor[k]) : ''}<small>${floorPenalty(k + 1) - floorPenalty(k)}</small></span>`).join('');
  return `<div class="board ${me ? 'mine' : ''}" style="--sc:${ctx.seats[i].color}">
    <div class="bhead"><b>${esc(p.name)}</b><span>${p.score} pts</span></div>
    <div class="bmain"><div class="racks">${racks}</div><div class="wall">${wall}</div></div>
    <div class="floor ${me && pick ? 'ok' : ''}" ${me && pick ? 'data-row="-1"' : ''}>${floor}</div>
  </div>`;
}

function render(s: GameState, me: number | null) {
  const over = s.phase.k === 'over';
  const showSeat = me ?? s.cur;
  const can = me !== null && !over;
  const kilns = s.kilns.map((k, src) => `<div class="kiln">${k.map((c) => tile(c, can ? `data-src="${src}" data-c="${c}"` : '', pick && pick.src === src && pick.c === c ? 'sel' : '')).join('')}</div>`).join('');
  const center = (s.crownInCenter ? tile(CROWN) : '') + s.center.map((c) => tile(c, can ? `data-src="-1" data-c="${c}"` : '', pick && pick.src === -1 && pick.c === c ? 'sel' : '')).join('');
  const msg = over ? `<b>${esc(s.phase.k === 'over' ? s.phase.reason : '')}</b>`
    : !can ? `${esc(s.players[s.cur].name)} is picking tiles…`
    : pick ? `Now tap a glowing rack for the ${GLAZES[pick.c]} tiles, or the floor.`
    : `<b>${esc(s.players[me].name)}</b>, tap a tile in a kiln or the courtyard. You take every tile of that glaze.`;
  document.body.innerHTML = `
    <div class="k-top"><div class="k-title">🟦 Tessera</div><span class="rnd">Round ${s.round}</span>${seatsBar(ctx.seats, over ? null : s.cur, (i) => `<b>${s.players[i].score}</b>`)}</div>
    <div class="k-main">
      <div class="k-stage tess">
        <div class="kilns n${s.kilns.length}">${kilns}</div>
        <div class="court">${center || '<span class="muted">Courtyard</span>'}</div>
        ${boardHtml(s.players[showSeat], showSeat, can)}
      </div>
      <div class="k-side">
        <div class="k-msg">${msg}</div>
        <div class="others">${s.players.map((p, i) => (i === showSeat ? '' : boardHtml(p, i, false))).join('')}</div>
        <div class="k-log">${s.log.slice(-4).map((l) => `<div>${esc(l.text)}</div>`).join('')}</div>
      </div>
    </div>`;
  if (!can) return;
  document.querySelectorAll<HTMLElement>('[data-src]').forEach((b) => b.addEventListener('click', () => {
    pick = { src: Number(b.dataset.src), c: Number(b.dataset.c) };
    render(s, me);
  }));
  document.querySelectorAll<HTMLElement>('[data-row]').forEach((b) => b.addEventListener('click', () => take(me, Number(b.dataset.row))));
  void $;
}

async function take(seat: number, row: number) {
  if (ctx.busy || !pick) return;
  const r = apply(ctx.state, seat, { t: 'take', src: pick.src, c: pick.c, row });
  pick = null;
  if (!r.ok) { window.BackseatGames.toast(r.error); render(ctx.state, seat); return; }
  ctx.busy = true;
  render(ctx.state, seat);
  await sleep(800);
  ctx.busy = false;
  await ctx.done();
}

const game: Game<GameState> = {
  ready: (c) => { ctx = c; },
  create: (m) => createGame({ rules: { wall: 'classic', helper: true }, ladder: null, players: m.seats.map((x) => ({ id: `seat${x.seat}`, name: x.name, bot: x.bot, level: LEVEL[x.level || 'normal'] ?? 1 })) }),
  turn: (s) => (s.phase.k === 'draft' ? s.cur : null),
  result(s) {
    const places = s.players.map((_, i) => s.final!.find((f) => f.seat === i)!.place);
    const stats = s.players.map((_, i) => { const f = s.final!.find((x) => x.seat === i)!; return { finalScore: f.total, rows: f.rows, cols: f.cols, sets: f.sets, tilesSet: f.tilesSet }; });
    return { places, stats, endReason: s.phase.k === 'over' ? s.phase.reason : '', rounds: s.round };
  },
  status: (s) => `${s.players[s.cur].name}’s turn · round ${s.round}`,
  render,
  async bot(s, seat, level) {
    const a = botAction(s, LEVEL[level || 'normal'] ?? 1, seat);
    if (a && a.t === 'take') { pick = { src: a.src, c: a.c }; render(s, null); await sleep(700); pick = null; }
    if (a) apply(s, seat, a);
    render(s, null);
    await sleep(700);
  },
  coverNote(s, seat) {
    const l = s.log[s.log.length - 1];
    return `${l ? l.text + ' ' : ''}Pass the screen to ${s.players[seat].name}.`;
  },
};
void run(game);
