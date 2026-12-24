import type { Room } from 'colyseus.js';
import {
  BOT_LEVELS, CROWN, GLAZES, PENALTY, bestDraft, classicGlaze, pendingRows, rackOk, rulesSummary, wallSpots,
  type GameView, type GameState, type Option, type SeatView,
} from '@tessera/rules';
import { forget, net, remember, type ChatLine, type TableInfo } from './net.js';
import { app, seatColors } from './state.js';
import { ghost, slot, tile, tileBtn } from './tiles.js';
import { $, $$, ask, closeModal, esc, initials, toast } from './ui.js';
import { voice } from './voice.js';
import { AvDock } from './av-dock.js';
import { bridge } from './launcher-bridge.js';
import { turnAlerts } from './launcher-turn.js';
import { onLooksChange, shade, styleTag, theme, wantLooks } from './cosmetics.js';
import { rankDelta, rankTag } from './rank-badge.js';

let room: Room | null = null;
let T: TableInfo | null = null;
let chat: ChatLine[] = [];
let ratings: any = null;
let result: any = null;
let resultShown = '';
let voiceTried = '';

/** What this player is about to do. Nothing is sent until they press a rack, the floor or a mosaic spot. */
const ui = {
  sel: null as { src: number; c: number; cnt: number } | null,
  hint: null as Option | null,
  peek: null as number | null,
  flat: localStorage.getItem('ts-flat') === '1',
};

/** Animation clocks. Elements re-rendered while an animation runs get a negative delay so it carries on smoothly. */
const anim = { seq: -1, landAt: 0, land: null as GameView['last'], tilingRound: -1, tileAt: 0, round: -1, dealAt: 0, primed: false };
const ROW_MS = 450;

const V = () => T?.view ?? null;
const you = () => (T?.you ?? null) as number | null;
const playing = () => T?.status === 'playing';
const myDraft = () => { const v = V(); return !!v && playing() && v.phase.k === 'draft' && !!v.you?.canAct; };
const myWall = () => { const v = V(); return !!v && playing() && v.phase.k === 'wall' && !!v.you?.canAct; };
const colors = () => (V() ? seatColors(V()!.players.length, you()) : []);
const motion = () => !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
function put(sel: string, html: string) { const el = $(sel); if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } }
/** Inline style that starts an animation `delay` ms after `since`, or carries on one already running. */
const at = (since: number, delay: number, life = 1600) => { const e = Date.now() - since - delay; return e > life ? null : `animation-delay:${-e}ms`; };

export const currentRoom = () => room;
export const inTable = () => !!room;

/* ------------------------------------------------------------------ joining */

export async function enter(r: Room) {
  if (room && room !== r) await leave(false);
  room = r; T = null; chat = []; ratings = null; result = null; resultShown = ''; voiceTried = '';
  ui.sel = null; ui.hint = null; ui.peek = null; anim.primed = false;
  remember(r);
  r.onMessage('table', (t: TableInfo) => { T = t; render(); });
  r.onMessage('chat', (l: ChatLine) => { chat.push(l); chat = chat.slice(-200); renderChat(); });
  r.onMessage('chatHistory', (ls: ChatLine[]) => { chat = ls; renderChat(); });
  r.onMessage('error', (m: string) => toast(m));
  r.onMessage('notice', (m: string) => toast(m));
  r.onMessage('result', (res: any) => { result = res; setTimeout(showResult, motion() ? 3200 : 300); });
  r.onMessage('ratings', (rr: any) => { ratings = rr; if (resultShown) showResult(true); });
  r.onMessage('pong', () => {});
  r.onLeave(code => {
    if (room !== r) return;
    room = null; T = null; forget(); bridge.setTable(null); void voice.leave();
    if (code === 4001) toast('The host removed you from the table.');
    else if (code > 1000) toast('Disconnected from the table.');
    renderEmpty();
  });
  location.hash = 'play';
}

export async function leave(goLobby = true) {
  turnAlerts.report(null);
  const r = room;
  room = null; T = null; forget(); bridge.setTable(null);
  await voice.leave();
  closeModal();
  if (r) await r.leave(true).catch(() => {});
  renderEmpty();
  if (goLobby) location.hash = 'lobby';
}

export async function tryResume() {
  const r = await net.resume();
  if (r) await enter(r);
  return !!r;
}

function renderEmpty() {
  turnAlerts.report(null);
  $('#empty').hidden = false; $('#waiting').hidden = true; $('#game').classList.add('idle');
  document.body.classList.remove('talk');
}

/* ------------------------------------------------------------------ voice */

/** The table's voice key while this player is seated at a game in progress. */
const voiceSeat = () => (T && !T.spectator && T.you !== null && T.status === 'playing' ? `table:${T.roomId}` : null);
let dock: AvDock | null = null;

async function syncVoice() {
  if (!T || T.spectator || T.you === null) { if (voice.key.startsWith('table:')) await voice.leave(); renderMic(); return; }
  const key = `table:${T.roomId}`;
  if (T.status === 'playing' && voice.key !== key && voiceTried !== key) {
    voiceTried = key;
    await dock?.connect(false); // the MIC and CAM buttons try again
  }
  renderMic();
}

function renderMic() { dock?.render(); }

/* ------------------------------------------------------------------ render */

// The host's table theme from the launcher Locker colours the felt and its rim.
function applyTheme() {
  if (!T) return;
  const host = T.seats.find(s => s.host && !s.bot)?.id;
  wantLooks([host]);
  const t = theme(host);
  styleTag('tableTheme', t && `.felt { background: radial-gradient(circle at 50% 45%, ${shade(t.table, 0.18)}, ${t.table} 70%, ${shade(t.table, -0.3)}); box-shadow: inset 0 0 0 6px ${t.rim}, inset 0 0 0 9px ${t.accent}55, 0 14px 0 ${shade(t.rim, -0.45)}, 0 24px 40px rgba(0,0,0,.35); }`);
}
onLooksChange(() => applyTheme());

function render() {
  if (!T) return renderEmpty();
  $('#empty').hidden = true;
  renderWaiting();
  applyTheme();
  const v = V();
  $('#game').classList.toggle('idle', !v);
  void syncVoice();
  if (!v) return;
  clock(v);
  if (!myDraft()) ui.sel = null;
  if (ui.hint && !myDraft()) ui.hint = null;
  document.body.classList.toggle('flat', ui.flat);
  document.body.classList.toggle('cb', !!app.settings.game.colorHelp);
  sizes();
  renderTop(v);
  renderTable(v);
  renderOpps(v);
  renderMe(v);
  renderHelp(v);
  renderLog(v);
}

/** Notice new moves, finished rounds and fresh deals so their animations start now. */
function clock(v: GameView) {
  const now = Date.now();
  if (!anim.primed) {
    anim.primed = true;
    anim.seq = v.last?.seq ?? 0; anim.tilingRound = v.tilingRound; anim.round = v.round;
    anim.dealAt = !v.last && v.round === 1 ? now : 0;
    return;
  }
  if (v.last && v.last.seq !== anim.seq) { anim.seq = v.last.seq; anim.land = v.last; anim.landAt = now; }
  if (v.tilingRound !== anim.tilingRound) { anim.tilingRound = v.tilingRound; anim.tileAt = now + 500; }
  if (v.round !== anim.round) { anim.round = v.round; anim.dealAt = now + (motion() ? 500 + 5 * ROW_MS : 0); }
}

function sizes() {
  const w = $('#tableWrap'), W = w.clientWidth, H = w.clientHeight;
  const S = Math.max(220, Math.min(W * 0.97, ui.flat ? H * 0.97 : H * 1.08));
  const n = V()?.kilns.length ?? 7;
  const t = Math.round(S * (n > 7 ? 0.056 : 0.062));
  const plane = $('#plane');
  plane.style.width = plane.style.height = `${S}px`;
  plane.style.margin = `${-S / 2}px 0 0 ${-S / 2}px`;
  plane.style.transform = ui.flat ? 'scale(.94)' : `translateY(-${Math.round(S * 0.02)}px) rotateX(42deg)`;
  plane.style.setProperty('--t', `${t}px`);
  plane.style.setProperty('--p', `${Math.round(t * 0.75)}px`);
  plane.dataset.s = String(S);
  // your board: racks (5 tiles) + arrows + mosaic (5 tiles) across the panel, 7 rows of tiles down
  const side = $('#side'), sw = side.clientWidth - 20, sh = side.clientHeight;
  const big = matchMedia('(min-width: 1100px) and (min-height: 640px)').matches;
  const b = Math.max(16, Math.min(big ? 44 : 34, Math.floor((sw - 34) / 12.3), Math.floor((big ? sh * 0.6 : sh - 90) / 8.6)));
  side.style.setProperty('--b', `${b}px`);
}

function renderTop(v: GameView) {
  const me = you(), cur = v.players[v.cur];
  let txt: string;
  if (v.phase.k === 'over') txt = 'Game over';
  else if (v.phase.k === 'wall') txt = myWall() ? 'Set your tiles' : 'Setting the mosaics…';
  else if (v.cur === me) txt = ui.sel ? 'Pick a rack' : 'Your turn';
  else txt = `${cur.name}'s turn`;
  $('#turnTxt').textContent = txt;
  $('#turnTxt').classList.toggle('go', myDraft() || myWall());
  turnAlerts.report(playing() && v.phase.k === 'draft' && cur ? { key: `${v.round}:${v.cur}`, isMe: myDraft(), name: cur.name } : null);
  $('#roundTxt').textContent = `Round ${v.round} · ${v.players.length} players · ${v.kilns.length} kilns${v.rules.wall === 'free' ? ' · free mosaic' : ''}${T?.ladder ? ' · ranked' : ''}`;
  const hint = $<HTMLButtonElement>('#hintBtn');
  hint.hidden = !!T?.ladder || !!T?.spectator;
  hint.disabled = !myDraft();
  $('#viewBtn').textContent = ui.flat ? '3D' : 'Flat';
}

function renderTable(v: GameView) {
  const S = +($('#plane').dataset.s ?? 330), n = v.kilns.length;
  const t = parseFloat($('#plane').style.getPropertyValue('--t')) || 20;
  const FD = t * 2 + t * 0.25 + t * 0.9, R = S / 2 - FD / 2 - S * 0.035;
  const sel = ui.sel ?? ui.hint;
  const deal = (i: number, k: number) => anim.dealAt ? at(anim.dealAt, i * 70 + k * 40, 700) : null;
  const can = myDraft();
  const kilns = v.kilns.map((k, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const x = S / 2 + R * Math.cos(a) - FD / 2, y = S / 2 + R * Math.sin(a) - FD / 2;
    const isSel = !!sel && sel.src === i;
    const tiles = k.map((c, j) => {
      const d = deal(i, j), cls = (isSel ? (sel!.c === c ? 'lift' : 'dim') : '') + (d ? ' a-deal' : '');
      return can ? tileBtn(c, `data-src="${i}" data-c="${c}"`, `Take ${GLAZES[c]} from kiln ${i + 1}`, cls, d ?? '') : tile(c, cls, d ?? '');
    }).join('');
    return `<div class="kiln${isSel ? ' sel' : ''}" style="left:${x}px;top:${y}px;width:${FD}px;height:${FD}px">${tiles}</div>`;
  }).join('');
  const pr = R - FD / 2 - 8;
  const groups = [0, 1, 2, 3, 4].map(c => ({ c, cnt: v.center.filter(x => x === c).length })).filter(g => g.cnt);
  const court = (v.crownInCenter ? tile(CROWN) : '') + groups.map(g => {
    const on = !!sel && sel.src === -1 && sel.c === g.c;
    const inner = Array.from({ length: Math.min(g.cnt, 4) }, () => tile(g.c)).join('') + `<b>${g.cnt}</b>`;
    return can ? `<button class="grp${on ? ' lift' : ''}" data-src="-1" data-c="${g.c}" aria-label="Take ${g.cnt} ${GLAZES[g.c]} from the courtyard">${inner}</button>` : `<span class="grp${on ? ' lift' : ''}">${inner}</span>`;
  }).join('') + (!groups.length && !v.crownInCenter ? '<span class="empty">Courtyard</span>' : '');
  put('#plane', `<div class="felt"></div>${kilns}<div class="court" style="left:${S / 2 - pr}px;top:${S / 2 - pr}px;width:${pr * 2}px;height:${pr * 2}px">${court}</div>`);
}

/** While a bot "thinks" nothing is highlighted; its move shows through the landing animation instead. */

function miniBoard(p: SeatView, rules: GameView['rules'], fresh: (r: number, c: number) => string | null) {
  const racks = p.racks.map((k, r) => `<div>${Array.from({ length: r + 1 }, (_, i) => (i >= r + 1 - k.n ? tile(k.c!) : slot())).join('')}</div>`).join('');
  const wall = p.wall.flatMap((row, r) => row.map((c, col) => {
    if (c !== null) { const f = fresh(r, col); return tile(c, f ? 'a-slam' : '', f ?? ''); }
    return rules.wall === 'classic' ? ghost(classicGlaze(r, col)) : slot();
  })).join('');
  return `<div class="mracks">${racks}</div><div class="mwall">${wall}</div>`;
}

function tilingFor(v: GameView, seat: number) {
  const list = v.tiling.filter(x => x.seat === seat);
  return (r: number, col: number) => {
    const x = list.find(q => q.row === r && q.col === col);
    return x && anim.tileAt ? at(anim.tileAt, r * ROW_MS, 900) : null;
  };
}
function roundPoints(v: GameView, seat: number) {
  if (!anim.tileAt || Date.now() - anim.tileAt > 6 * ROW_MS + 1600) return null;
  const pts = v.tiling.filter(x => x.seat === seat).reduce((a, x) => a + x.pts, 0) + (v.penalties[seat] ?? 0);
  return pts ? pts : null;
}

function renderOpps(v: GameView) {
  const cols = colors(), me = you();
  const html = v.players.map((p, i) => {
    if (i === me) return '';
    const cur = v.phase.k === 'draft' && v.cur === i && playing();
    const pts = roundPoints(v, i);
    const sub = cur ? 'thinking…' : `${p.bot ? `${BOT_LEVELS[p.level]} bot` : 'Family'}${p.floor.length ? ` · floor ${p.floor.length}` : ''}`;
    return `<button class="opp${cur ? ' cur' : ''}${ui.peek === i ? ' on' : ''}" data-peek="${i}" aria-label="See ${esc(p.name)}'s board">
      <span class="hd"><span class="avt" style="background:${cols[i]}">${esc(initials(p.name))}</span><span class="nm"><b>${rankTag(p.bot ? null : p.id)}${esc(p.name)}</b><small>${esc(sub)}</small></span><b class="sc">${p.score}</b></span>
      <span class="mini">${miniBoard(p, v.rules, tilingFor(v, i))}${pts ? `<span class="pop ${pts < 0 ? 'neg' : ''}" style="${at(anim.tileAt, 5 * ROW_MS, 2200) ?? ''}">${pts > 0 ? '+' : ''}${pts}</span>` : ''}</span></button>`;
  }).join('');
  put('#opps', html);
}

function renderMe(v: GameView) {
  const me = you(), seat = ui.peek ?? me ?? 0, p = v.players[seat], cols = colors();
  const peeking = ui.peek !== null && ui.peek !== me;
  const canDraft = myDraft() && !peeking, canWall = myWall() && !peeking;
  const sel = ui.sel, land = anim.land && anim.land.seat === seat ? anim.land : null;
  const landing = land && Date.now() - anim.landAt < 1200;
  const top = canWall ? pendingRows(p)[0] : undefined;
  const racks = p.racks.map((k, r) => {
    const ok = canDraft && !!sel && rackOk(p, r, sel.c);
    const cls = (ok ? 'ok' : canDraft && sel ? 'no' : '') + (ui.hint && ui.hint.row === r && !sel ? ' hint' : '') + (top === r ? ' ok' : '');
    const cells = Array.from({ length: r + 1 }, (_, i) => {
      const filled = i >= r + 1 - k.n, fromRight = r - i;
      if (!filled) return slot();
      const isNew = landing && land!.row === r && fromRight >= k.n - land!.placed && fromRight < k.n;
      const st = isNew ? at(anim.landAt, (fromRight - (k.n - land!.placed)) * 70, 700) : null;
      return tile(k.c!, st ? 'a-land' : '', st ?? '');
    }).join('');
    return `<button class="${cls}" data-rack="${r}" aria-label="Rack ${r + 1}${k.n ? `, ${k.n} ${GLAZES[k.c!]}` : ', empty'}">${cells}</button>`;
  }).join('');
  const fresh = tilingFor(v, seat);
  const spots = top !== undefined ? wallSpots({ rules: v.rules }, p, top, p.racks[top].c!) : [];
  const tiling = v.tiling.filter(x => x.seat === seat);
  const wall = p.wall.flatMap((row, r) => row.map((c, col) => {
    let inner: string;
    if (c !== null) {
      const f = fresh(r, col), x = tiling.find(q => q.row === r && q.col === col);
      const pop = x && f ? `<span class="pop" style="${f}">+${x.pts}</span>` : '';
      inner = tile(c, f ? 'a-slam' : '', f ?? '') + pop;
    } else if (top === r && spots.includes(col)) {
      inner = `<button class="spot" data-spot="${col}" aria-label="Set ${GLAZES[p.racks[r].c!]} in column ${col + 1}">${ghost(p.racks[r].c!)}</button>`;
    } else inner = v.rules.wall === 'classic' ? ghost(classicGlaze(r, col)) : slot();
    return `<span class="cell">${inner}</span>`;
  })).join('');
  const sm = landing && land!.got - land!.placed + (land!.crown ? 1 : 0) > 0;
  const smashFrom = sm ? p.floor.length - (land!.got - land!.placed) - (land!.crown ? 1 : 0) : 99;
  const floorOk = canDraft && !!sel;
  const pen = roundPoints(v, seat) !== null ? v.penalties[seat] : undefined;
  const floor = PENALTY.map((n, i) => {
    const c = p.floor[i];
    const st = c !== undefined && i >= smashFrom ? at(anim.landAt, (i - smashFrom) * 60, 700) : null;
    const tl = c === undefined ? slot() : tile(c, st ? 'a-smash' : '', `${st ? st + ';' : ''}transform:rotate(${i % 2 ? 8 : -8}deg)`);
    return `<span>${tl}<i>${String(n).replace('-', '−')}</i></span>`;
  }).join('');
  const avCur = v.phase.k === 'draft' && v.cur === seat && playing();
  put('#me', `<div class="mehd"><span class="avt${avCur ? ' cur' : ''}" style="background:${cols[seat]}">${esc(initials(p.name))}</span>
      <span class="nm"><b>${rankTag(p.bot ? null : p.id)}${esc(seat === me ? 'You' : p.name)}</b><small>${peeking ? `${p.bot ? BOT_LEVELS[p.level] + ' bot' : 'Family'}` : v.first === seat && !v.crownInCenter && v.phase.k === 'draft' ? 'You hold the crown' : 'Your palace'}</small></span>
      <span class="pt"><b>${p.score}</b><small>points</small></span></div>
    ${peeking ? `<button class="peek" data-peek="${ui.peek}">Looking at ${esc(p.name)}'s board. Tap to go back to yours</button>` : ''}
    <div class="board"><div class="racks">${racks}</div><div class="arrows">${'<span>›</span>'.repeat(5)}</div><div class="wall">${wall}</div></div>
    <button class="floor${floorOk ? ' ok' : ''}${ui.hint && ui.hint.row < 0 && !sel ? ' hint' : ''}" data-floor aria-label="Floor line: broken tiles cost points">${floor}${pen ? `<span class="pop neg" style="${at(anim.tileAt, 5 * ROW_MS, 2200) ?? ''}">${pen}</span>` : ''}</button>`);
}

function renderHelp(v: GameView) {
  let txt: string;
  const cur = v.players[v.cur];
  if (T?.spectator) txt = 'You are watching. Tap a player to see their board.';
  else if (ui.peek !== null && ui.peek !== you()) txt = `${v.players[ui.peek].name}'s board.`;
  else if (v.phase.k === 'over') txt = (v.phase as any).reason + '.';
  else if (v.phase.k === 'wall') txt = myWall() ? `Choose a column for rack ${pendingRows(v.players[you()!])[0] + 1}. A column holds each glaze once.` : 'Waiting for everyone to set their tiles.';
  else if (!myDraft()) txt = `Waiting for ${cur.name}. Tap a player to see their board.`;
  else if (ui.sel) txt = `${ui.sel.cnt} ${GLAZES[ui.sel.c]} from ${ui.sel.src < 0 ? 'the courtyard' : `kiln ${ui.sel.src + 1}`}. Tap a glowing rack, or the floor.`;
  else if (ui.hint) txt = `Hint: ${ui.hint.cnt} ${GLAZES[ui.hint.c]} from ${ui.hint.src < 0 ? 'the courtyard' : `kiln ${ui.hint.src + 1}`}${ui.hint.row >= 0 ? ` to rack ${ui.hint.row + 1}` : ' to the floor'}.`;
  else txt = 'Tap a tile in a kiln or the courtyard to take every tile of that glaze.';
  put('#help', `<span>${esc(txt)}</span>${ui.sel ? '<button data-cancel>Cancel</button>' : ''}`);
}

function renderLog(v: GameView) {
  const last = v.log.at(-1);
  $('#logLine').textContent = last?.text ?? '';
  const f = $('#log');
  put('#log', v.log.slice().reverse().map(l => `<div>${esc(l.text)}</div>`).join(''));
  void f;
}

function renderChat() {
  const f = $('#gchat');
  f.innerHTML = chat.map(m => m.sys ? `<div class="sys">${esc(m.text)}</div>` : voice.blocked.has(m.id) ? '<div class="sys">Message from a blocked player hidden.</div>' : `<div><b>${esc(m.name)}${m.spectator ? ' (watching)' : ''}</b> ${esc(m.text)}</div>`).join('');
  f.scrollTop = f.scrollHeight;
}

/** Tell the launcher which table you sit at, so friends you invite land here and show up in the waiting room. */
function reportTable() {
  const t = T;
  if (!t || t.spectator || t.you === null) { bridge.setTable(null); return; }
  const people = t.seats.filter(s => !s.bot).length;
  bridge.setTable({ id: t.roomId, name: t.settings.name, status: t.status === 'waiting' ? 'waiting' : 'playing', openSeats: Math.max(0, t.settings.players - people) });
}

function renderWaiting() {
  const t = T!;
  reportTable();
  const w = $('#waiting');
  w.hidden = t.status !== 'waiting';
  if (w.hidden) return;
  const invited = bridge.invited(t.roomId, t.seats.map(s => s.id)).filter(i => i.status !== 'declined').length;
  const host = t.seats[t.you ?? -1]?.host;
  $('#wTitle').textContent = `${t.settings.name}: waiting for players`;
  put('#wSeats', t.seats.map((s, i) => `<div class="seatrow"><span class="lb-who"><span class="dot ${s.connected ? '' : 'off'}"></span>${s.bot ? '' : bridge.avatarImg(s.id, s.name) + rankTag(s.id)}${esc(s.name)}${s.bot ? ` <span class="note">${s.level} bot</span>` : ''}${s.host ? ' <span class="tag">host</span>' : ''}</span>${host && s.bot ? `<button class="pm" data-rm="${i}">Remove</button>` : ''}</div>`).join('') +
    bridge.invitedHtml(t.roomId, t.seats.map(s => s.id)) +
    Array.from({ length: Math.max(0, t.settings.players - t.seats.length - invited) }, () => '<div class="seatrow note">Empty seat: a bot fills it at the start</div>').join(''));
  $('#wRules').innerHTML = t.summary.slice(0, 5).map(x => `<li>${esc(x)}</li>`).join('');
  $('#wHost').hidden = !host;
  put('#wInvite', t.spectator ? '' : bridge.inviteButtonHtml('Invite friends'));
  $('#wNote').textContent = host ? 'Family members can join from the lobby. Start now and bots fill the empty seats.' : t.spectator ? 'You will watch once the host starts.' : 'Waiting for the host to start the game.';
  $('#wRank').textContent = t.ladder ? 'Ranked. Ranks move when two or more people play.' : 'Casual game: ranks do not change.';
}

/* ------------------------------------------------------------------ results */

function showResult(update = false) {
  const v = V();
  if (!result || !T || !v?.final) return;
  if (resultShown === result.matchId && !update) return;
  resultShown = result.matchId;
  const cols = colors();
  const order = [...v.final].sort((a, b) => a.place - b.place);
  const mine = order.find(f => f.seat === T!.you);
  const delta = (seat: number) => { const pid = result.seats.find((s: any) => s.seat === seat)?.playerId; const r = ratings?.ratings?.find((x: any) => x.playerId === pid); return rankDelta(r); };
  const ord = ['', '1st', '2nd', '3rd', '4th'];
  const title = T.spectator ? `${esc(v.players[order[0].seat].name)} wins` : mine?.place === 1 ? 'You win!' : `You finished ${ord[mine?.place ?? 0] ?? ''}`;
  const note = T.spectator ? 'You watched as a spectator, so your record does not change.' : result.ranked ? (!ratings ? 'Sending the result to your launcher…' : ratings.ratings?.length ? 'Ranks updated by your launcher.' : (result.seats.filter((x: any) => !x.bot).length < 2 ? 'Saved as a win or loss. Ranks only move when two or more people play.' : 'Saved by your launcher.')) : 'Casual game: wins and losses count, ranks do not change.';
  const head = `<tr><th>Player</th><th class="num">Mosaic</th><th class="num">Rows</th><th class="num">Cols</th><th class="num">Sets</th><th class="num">Total</th>${result.ranked ? '<th class="num">Rank</th>' : ''}</tr>`;
  const rows = order.map(f => {
    const p = v.players[f.seat], d = delta(f.seat);
    return `<tr class="${f.seat === T!.you ? 'me' : ''}"><td><span class="sw" style="background:${cols[f.seat]}"></span>${f.place}. ${rankTag(p.bot ? null : p.id)}${esc(f.seat === T!.you ? 'You' : p.name)}${p.bot ? ' <span class="note">bot</span>' : ''}</td><td class="num">${f.wallPoints}</td><td class="num">${f.rows} <small>+${f.rows * 2}</small></td><td class="num">${f.cols} <small>+${f.cols * 7}</small></td><td class="num">${f.sets} <small>+${f.sets * 10}</small></td><td class="num"><b>${f.total}</b></td>${result.ranked ? `<td class="num ${d === null ? '' : d >= 0 ? 'pos' : 'neg'}">${d === null ? '' : (d >= 0 ? '+' : '') + d}</td>` : ''}</tr>`;
  }).join('');
  const host = T.seats[T.you ?? -1]?.host;
  void ask(title, `<p>${esc((v.phase as any).reason ?? result.endReason)} after ${v.round} rounds.</p><div class="scroll"><table class="res">${head}${rows}</table></div><p class="note">${note}</p>
    <div class="row">${host ? '<button class="pri" data-v="again">Rematch</button>' : ''}<button data-v="ranks">See rankings</button><button data-v="lobby">Back to lobby</button><button data-v="stay">Look at the table</button></div>`)
    .then(r => { if (r === 'again') room?.send('rematch'); else if (r === 'ranks') location.hash = 'ranks'; else if (r === 'lobby') void leave(); });
}

/* ------------------------------------------------------------------ input */

const act = (a: object) => room?.send('act', a);

async function take(row: number) {
  const v = V(), s = ui.sel;
  if (!v || !s || !myDraft()) return;
  const p = v.players[you()!];
  if (row >= 0 && !rackOk(p, row, s.c)) return toast(`Rack ${row + 1} can't take ${GLAZES[s.c]}`);
  if (v.rules.helper) {
    const fits = row >= 0 ? Math.min(row + 1 - p.racks[row].n, s.cnt) : 0;
    const broke = s.cnt - fits + (s.src === -1 && v.crownInCenter ? 1 : 0);
    const better = row < 0 && [0, 1, 2, 3, 4].some(r => rackOk(p, r, s.c));
    if (broke > 0 && (better || row >= 0)) {
      const ok = await ask('Tiles will break', `<p>${broke} tile${broke > 1 ? 's' : ''} will land on your floor and cost points.${better ? ' A rack still has room for them.' : ''}</p><div class="row"><button class="pri" data-v="go">Do it anyway</button><button data-v="x">Pick again</button></div>`);
      if (ok !== 'go') return;
    }
  }
  act({ t: 'take', src: s.src, c: s.c, row });
  ui.sel = null; ui.hint = null;
  render();
}

function hint() {
  const v = V();
  if (!v || !myDraft()) return;
  const s = { ...structuredClone(v), rs: Date.now() | 0, bag: [], lid: [] } as unknown as GameState;
  ui.hint = bestDraft(s, you()!, 3);
  ui.sel = null;
  render();
}

function showRules() {
  const v = V();
  const list = rulesSummary({ ...(v?.rules ?? { wall: 'classic', helper: false }), players: v?.players.length });
  void ask('How to play', `<ol id="rulesBox">${list.map(x => `<li>${esc(x)}</li>`).join('')}</ol><p class="note">Each glaze has its own shape: ${GLAZES.map((g, i) => `${g} ${['diamond', 'sun', 'triangle', 'ring', 'star'][i]}`).join(', ')}.</p><div class="row"><button class="pri" data-v="x">Got it</button></div>`);
}

export function initTable() {
  dock = new AvDock({
    game: 'azul', strip: true, toast,
    seat: voiceSeat,
    join: async () => { const k = voiceSeat(); if (k) await voice.join(k, { mic: false, cam: true }); },
    corner: 'bl', phoneCorner: 'tl', offset: { x: 0, y: 0, px: 0, py: 236, lx: 160 },
  });
  bridge.onChange(() => { if (T && T.status === 'waiting') renderWaiting(); });
  $('#plane').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-src]');
    const v = V();
    if (!b || !v || !myDraft()) return;
    const src = +b.dataset.src!, c = +b.dataset.c!;
    const pool = src < 0 ? v.center : v.kilns[src];
    if (ui.sel && ui.sel.src === src && ui.sel.c === c) ui.sel = null;
    else ui.sel = { src, c, cnt: pool.filter(x => x === c).length };
    ui.hint = null; ui.peek = null;
    render();
  });
  $('#me').addEventListener('click', e => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-peek]')) { ui.peek = null; return render(); }
    const spot = t.closest<HTMLElement>('[data-spot]');
    if (spot && myWall()) { const v = V()!; act({ t: 'place', row: pendingRows(v.players[you()!])[0], col: +spot.dataset.spot! }); return; }
    const r = t.closest<HTMLElement>('[data-rack]');
    if (r) return void take(+r.dataset.rack!);
    if (t.closest('[data-floor]')) return void take(-1);
  });
  $('#opps').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-peek]');
    if (!b) return;
    const i = +b.dataset.peek!;
    ui.peek = ui.peek === i ? null : i;
    render();
  });
  $('#help').addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-cancel]')) { ui.sel = null; render(); } });
  $('#hintBtn').addEventListener('click', hint);
  $('#viewBtn').addEventListener('click', () => { ui.flat = !ui.flat; localStorage.setItem('ts-flat', ui.flat ? '1' : '0'); render(); });
  $('#rulesBtn').addEventListener('click', showRules);
  $('#chatBtn').addEventListener('click', () => document.body.classList.toggle('talk'));
  $('#chatTop').addEventListener('click', () => document.body.classList.toggle('talk'));
  $('#talkClose').addEventListener('click', () => document.body.classList.remove('talk'));
  $('#gsay').addEventListener('submit', e => { e.preventDefault(); const i = $<HTMLInputElement>('#gmsg'); if (i.value.trim()) room?.send('chat', { text: i.value }); i.value = ''; });
  $('#gemo').addEventListener('click', e => { const b = e.target as HTMLElement; if (b.tagName === 'BUTTON') room?.send('chat', { text: b.textContent }); });
  $('#talkTabs').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-t]'); if (!b) return;
    $$('#talkTabs button').forEach(x => x.classList.toggle('on', x === b));
    $('#chatPane').hidden = b.dataset.t !== 'chat'; $('#logPane').hidden = b.dataset.t !== 'log';
  });
  $('#leaveBtn').addEventListener('click', async () => {
    if (T?.status === 'playing' && !T.spectator && (await ask('Leave the game?', '<p>An Easy bot finishes the game for you. In a ranked game this counts as your result.</p><div class="row"><button class="pri" data-v="go">Leave</button><button data-v="x">Stay</button></div>')) !== 'go') return;
    void leave();
  });
  $('#wLeave').addEventListener('click', () => void leave());
  $('#wStart').addEventListener('click', () => room?.send('start'));
  $('#wBot').addEventListener('click', () => room?.send('addBot', {}));
  $('#wSeats').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-rm]'); if (b) room?.send('removeSeat', { seat: +b.dataset.rm! }); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && ui.sel) { ui.sel = null; render(); } });
  new ResizeObserver(() => { if (V()) render(); }).observe($('#game'));
  // Re-render a few times after each change so animation classes drop off once they finish.
  setInterval(() => { if (V() && Date.now() - Math.max(anim.landAt, anim.tileAt, anim.dealAt) < 6000) render(); }, 700);
  voice.onChange(renderMic);
  renderEmpty();
}
