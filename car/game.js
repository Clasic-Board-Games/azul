// Built by car/build.mjs from car/src (npm run build:car). Do not edit.
"use strict";
(() => {
  // packages/rules/src/types.ts
  var GLAZES = ["Cobalt", "Saffron", "Ember", "Onyx", "Pearl"];
  var CROWN = -1;

  // packages/rules/src/modes.ts
  var KILNS = { 2: 5, 3: 7, 4: 9 };
  var PENALTY = [-1, -1, -2, -2, -2, -3, -3];

  // packages/rules/src/engine.ts
  var fail = (error) => ({ ok: false, error });
  var OK = { ok: true };
  var classicCol = (r, c) => (c + r) % 5;
  var classicGlaze = (r, col) => (col - r + 5) % 5;
  function rand(s) {
    let t = s.rs = s.rs + 1831565813 | 0;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  function shuffle(s, a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand(s) * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  var name = (s, seat) => s.players[seat].name;
  function log(s, seat, text, now = Date.now()) {
    s.log.push({ at: now, seat, text });
    if (s.log.length > 200) s.log.splice(0, s.log.length - 200);
  }
  var rowHas = (p, r, c) => p.wall[r].includes(c);
  var colHas = (p, col, c) => p.wall.some((row) => row[col] === c);
  function rackOk(p, r, c) {
    const k = p.racks[r];
    return k.n < r + 1 && (k.c === null || k.c === c) && !rowHas(p, r, c);
  }
  function wallSpots(s, p, r, c) {
    if (s.rules.wall === "classic") {
      const col = classicCol(r, c);
      return p.wall[r][col] === null ? [col] : [];
    }
    return [0, 1, 2, 3, 4].filter((col) => p.wall[r][col] === null && !colHas(p, col, c));
  }
  function tilePoints(wall, r, col) {
    let h = 1, v = 1;
    for (let x = col - 1; x >= 0 && wall[r][x] !== null; x--) h++;
    for (let x = col + 1; x < 5 && wall[r][x] !== null; x++) h++;
    for (let y = r - 1; y >= 0 && wall[y][col] !== null; y--) v++;
    for (let y = r + 1; y < 5 && wall[y][col] !== null; y++) v++;
    return (h > 1 ? h : 0) + (v > 1 ? v : 0) || 1;
  }
  function pendingRows(p) {
    return p.racks.map((k, r) => k.n === r + 1 ? r : -1).filter((r) => r >= 0);
  }
  function floorPenalty(n) {
    let t = 0;
    for (let i = 0; i < Math.min(n, PENALTY.length); i++) t += PENALTY[i];
    return t;
  }
  function createGame(o, now = Date.now()) {
    const seed = o.seed ?? Math.floor(Math.random() * 2 ** 31);
    const s = {
      v: 1,
      rules: o.rules,
      ladder: o.ladder,
      seed,
      rs: seed,
      players: o.players.map((p) => ({
        ...p,
        racks: [0, 1, 2, 3, 4].map(() => ({ c: null, n: 0 })),
        wall: [0, 1, 2, 3, 4].map(() => [null, null, null, null, null]),
        floor: [],
        score: 0,
        stats: { tilesSet: 0, floorLost: 0, bestTile: 0, turns: 0 }
      })),
      bag: [],
      lid: [],
      kilns: [],
      center: [],
      crownInCenter: true,
      cur: 0,
      first: 0,
      round: 1,
      phase: { k: "draft" },
      log: [],
      last: null,
      tiling: [],
      tilingRound: 0,
      penalties: {},
      final: null,
      startedAt: now,
      endedAt: null
    };
    for (let c = 0; c < 5; c++) for (let i = 0; i < 20; i++) s.bag.push(c);
    shuffle(s, s.bag);
    s.cur = s.first = Math.floor(rand(s) * s.players.length);
    fillKilns(s);
    log(s, s.cur, `Round 1. ${name(s, s.cur)} goes first.`, now);
    return s;
  }
  function fillKilns(s) {
    s.kilns = [];
    for (let k = 0; k < KILNS[s.players.length]; k++) {
      const t = [];
      for (let i = 0; i < 4; i++) {
        if (!s.bag.length) {
          s.bag = shuffle(s, s.lid);
          s.lid = [];
        }
        if (!s.bag.length) break;
        t.push(s.bag.pop());
      }
      s.kilns.push(t);
    }
    s.center = [];
    s.crownInCenter = true;
  }
  function canAct(s, seat) {
    if (s.phase.k === "draft") return seat === s.cur;
    if (s.phase.k === "wall") return pendingRows(s.players[seat]).length > 0;
    return false;
  }
  function apply(s, seat, a, now = Date.now()) {
    if (!a || typeof a !== "object") return fail("Bad move");
    if (!canAct(s, seat)) return fail("It is not your turn");
    if (a.t === "take") return take(s, seat, a, now);
    if (a.t === "place") return place(s, seat, a, now);
    return fail("Unknown move");
  }
  function take(s, seat, a, now) {
    if (s.phase.k !== "draft") return fail("Not the time to take tiles");
    const c = Number(a.c), src = Number(a.src), row = Number(a.row);
    if (!Number.isInteger(c) || c < 0 || c > 4) return fail("Pick a glaze");
    if (!Number.isInteger(row) || row < -1 || row > 4) return fail("Pick a rack or the floor");
    const pool = src === -1 ? s.center : s.kilns[src];
    if (!pool) return fail("No such kiln");
    const got = pool.filter((x) => x === c).length;
    if (!got) return fail(`No ${GLAZES[c]} there`);
    const p = s.players[seat];
    if (row >= 0 && !rackOk(p, row, c)) return fail(`Rack ${row + 1} can't take ${GLAZES[c]}`);
    let crown = false;
    if (src === -1) {
      s.center = s.center.filter((x) => x !== c);
      if (s.crownInCenter) {
        s.crownInCenter = false;
        s.first = seat;
        crown = true;
        p.floor.push(CROWN);
      }
    } else {
      s.center.push(...pool.filter((x) => x !== c));
      s.kilns[src] = [];
    }
    let placed = 0;
    if (row >= 0) {
      const k = p.racks[row];
      placed = Math.min(row + 1 - k.n, got);
      k.c = c;
      k.n += placed;
    }
    for (let i = placed; i < got; i++) toFloor(s, p, c);
    p.stats.turns++;
    s.last = { seat, src, c, row, got, placed, crown, seq: (s.last?.seq ?? 0) + 1 };
    const broke = got - placed;
    log(s, seat, `${name(s, seat)} took ${got} ${GLAZES[c]} from ${src === -1 ? "the courtyard" : `kiln ${src + 1}`}${row >= 0 ? ` to rack ${row + 1}` : " to the floor"}${row >= 0 && broke ? ` (${broke} broke)` : ""}${crown ? " and the crown" : ""}.`, now);
    if (s.kilns.every((k) => !k.length) && !s.center.length) endDraft(s, now);
    else s.cur = (s.cur + 1) % s.players.length;
    return OK;
  }
  function toFloor(s, p, c) {
    if (p.floor.length < PENALTY.length) p.floor.push(c);
    else s.lid.push(c);
  }
  function setTile(s, seat, r, col) {
    const p = s.players[seat], k = p.racks[r], c = k.c;
    p.wall[r][col] = c;
    const pts = tilePoints(p.wall, r, col);
    p.score += pts;
    p.stats.tilesSet++;
    p.stats.bestTile = Math.max(p.stats.bestTile, pts);
    for (let i = 0; i < r; i++) s.lid.push(c);
    k.c = null;
    k.n = 0;
    s.tiling.push({ seat, row: r, col, pts });
  }
  function breakRack(s, p, r) {
    const k = p.racks[r];
    for (let i = 0; i < k.n; i++) toFloor(s, p, k.c);
    k.c = null;
    k.n = 0;
  }
  function endDraft(s, now) {
    s.tiling = [];
    s.tilingRound = s.round;
    s.penalties = {};
    if (s.rules.wall === "classic") {
      for (let r = 0; r < 5; r++) s.players.forEach((p, seat) => {
        const k = p.racks[r];
        if (k.n === r + 1) setTile(s, seat, r, classicCol(r, k.c));
      });
      return endRound(s, now);
    }
    s.phase = { k: "wall" };
    log(s, -1, "Kilns are empty. Everyone sets their full racks.", now);
    settleStuck(s);
  }
  function settleStuck(s, now = Date.now()) {
    s.players.forEach((p) => {
      for (; ; ) {
        const rows = pendingRows(p);
        if (!rows.length) break;
        const r = rows[0];
        if (wallSpots(s, p, r, p.racks[r].c).length) break;
        breakRack(s, p, r);
      }
    });
    if (s.players.every((p) => !pendingRows(p).length)) endRound(s, now);
  }
  function place(s, seat, a, now) {
    if (s.phase.k !== "wall") return fail("Not the time to set tiles");
    const p = s.players[seat], rows = pendingRows(p), r = Number(a.row), col = Number(a.col);
    if (r !== rows[0]) return fail(`Set rack ${rows[0] + 1} first`);
    if (!wallSpots(s, p, r, p.racks[r].c).includes(col)) return fail("That spot is not allowed");
    setTile(s, seat, r, col);
    settleStuck(s, now);
    return OK;
  }
  function endRound(s, now) {
    s.players.forEach((p, seat) => {
      const pen = floorPenalty(p.floor.length);
      if (pen) {
        const before = p.score;
        p.score = Math.max(0, p.score + pen);
        p.stats.floorLost += before - p.score;
        s.penalties[seat] = p.score - before;
      }
      p.floor.forEach((c) => {
        if (c !== CROWN) s.lid.push(c);
      });
      p.floor = [];
    });
    const done = s.players.some((p) => p.wall.some((row) => row.every((x) => x !== null)));
    if (done) return finish(s, "A row of the mosaic is complete", now);
    s.round++;
    s.cur = s.first;
    s.phase = { k: "draft" };
    fillKilns(s);
    log(s, s.cur, `Round ${s.round}. ${name(s, s.cur)} has the crown and goes first.`, now);
  }
  function bonusOf(p) {
    const rows = p.wall.filter((r) => r.every((x) => x !== null)).length;
    let cols = 0, sets = 0;
    for (let col = 0; col < 5; col++) if (p.wall.every((r) => r[col] !== null)) cols++;
    for (let c = 0; c < 5; c++) if (p.wall.flat().filter((x) => x === c).length === 5) sets++;
    return { rows, cols, sets, bonus: rows * 2 + cols * 7 + sets * 10 };
  }
  function finish(s, reason, now = Date.now()) {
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
    s.phase = { k: "over", reason };
    s.endedAt = now;
    const win = order.filter((f) => f.place === 1).map((f) => name(s, f.seat));
    log(s, -1, `Game over. ${win.join(" and ")} ${win.length > 1 ? "share the win" : "wins"} with ${order[0].total}.`, now);
  }

  // packages/rules/src/bots.ts
  function draftOptions(s, seat) {
    const p = s.players[seat], out = [];
    const pools = s.kilns.map((k, i) => [i, k]).filter(([, k]) => k.length);
    if (s.center.length) pools.push([-1, s.center]);
    for (const [src, pool] of pools) {
      for (const c of new Set(pool)) {
        const cnt = pool.filter((x) => x === c).length;
        for (let row = -1; row < 5; row++) if (row < 0 || rackOk(p, row, c)) out.push({ src, c, row, cnt });
      }
    }
    return out;
  }
  function noise(s) {
    let t = s.rs = s.rs + 1831565813 | 0;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  function wallValue(s, p, r, c) {
    const W = p.wall.map((x) => x.slice());
    const spots = s.rules.wall === "classic" ? [classicCol(r, c)] : wallSpots(s, p, r, c);
    let best = 0, col = spots[0] ?? -1;
    for (const k of spots) {
      W[r][k] = c;
      const v = tilePoints(W, r, k);
      if (v > best) {
        best = v;
        col = k;
      }
      W[r][k] = null;
    }
    return { pts: best, col };
  }
  function scoreOption(s, p, o, level) {
    let placed = 0, done = false, need = 0;
    if (o.row >= 0) {
      const k = p.racks[o.row];
      placed = Math.min(o.row + 1 - k.n, o.cnt);
      done = k.n + placed === o.row + 1;
      need = o.row + 1 - k.n - placed;
    }
    const crown = o.src === -1 && s.crownInCenter;
    let fl = p.floor.length, pen = 0;
    if (crown) {
      if (fl < 7) pen += PENALTY[fl];
      fl++;
    }
    for (let k = 0; k < o.cnt - placed; k++) {
      if (fl < 7) pen += PENALTY[fl];
      fl++;
    }
    const floorW = [1.2, 1.3, 1.4, 1.6][level];
    let v = placed * 0.6 + pen * floorW;
    if (o.row < 0) return v - 1 + noise(s) * [4, 0.9, 0.3, 0.05][level];
    if (level === 0) return v + (done ? 1 : 0) + noise(s) * 4;
    const wv = level >= 2 ? wallValue(s, p, o.row, o.c) : { pts: 1, col: -1 };
    if (done) v += 1.5 + wv.pts * (level >= 2 ? 1 : 0.3);
    else v -= need * (level >= 2 ? 0.45 : 0.2);
    return v + noise(s) * [4, 0.9, 0.3, 0.05][level];
  }
  function bestDraft(s, seat, level) {
    const opts = draftOptions(s, seat).map((o) => ({ o, v: scoreOption(s, s.players[seat], o, level) })).sort((a, b) => b.v - a.v);
    if (!opts.length) return null;
    if (level < 3) return opts[0].o;
    let best = opts[0].o, bv = -Infinity;
    for (const { o, v } of opts.slice(0, 10)) {
      const t = structuredClone(s);
      applyDraft(t, seat, o);
      let reply = 0;
      if (t.phase.k === "draft" && t.cur !== seat) {
        const next = t.cur, ro = draftOptions(t, next);
        for (const r of ro) reply = Math.max(reply, scoreOption(t, t.players[next], r, 2));
      }
      const total = v - reply * 0.5;
      if (total > bv) {
        bv = total;
        best = o;
      }
    }
    return best;
  }
  function bestSpot(s, seat, level) {
    const p = s.players[seat], r = pendingRows(p)[0];
    if (r === void 0) return null;
    const c = p.racks[r].c, spots = wallSpots(s, p, r, c);
    if (!spots.length) return null;
    if (level === 0) return { row: r, col: spots[Math.floor(noise(s) * spots.length)] };
    let best = spots[0], bv = -Infinity;
    for (const col of spots) {
      const W = p.wall.map((x) => x.slice());
      W[r][col] = c;
      const v = tilePoints(W, r, col) + (level >= 2 ? p.wall.filter((x) => x[col] !== null).length * 0.3 : 0) - Math.abs(col - 2) * 0.05;
      if (v > bv) {
        bv = v;
        best = col;
      }
    }
    return { row: r, col: best };
  }
  function botAction(s, level, seat) {
    if (s.phase.k === "draft") {
      const o = bestDraft(s, seat, level);
      return o ? { t: "take", src: o.src, c: o.c, row: o.row } : null;
    }
    if (s.phase.k === "wall") {
      const m = bestSpot(s, seat, level);
      return m ? { t: "place", row: m.row, col: m.col } : null;
    }
    return null;
  }
  function applyDraft(s, seat, o) {
    apply(s, seat, { t: "take", src: o.src, c: o.c, row: o.row });
  }

  // car/src/kit.ts
  var sdk = () => window.BackseatGames;
  var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  var esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  var $ = (sel) => document.querySelector(sel);
  async function run(game2) {
    const m = await sdk().start();
    const ctx2 = {
      state: m.state ?? game2.create(m),
      seats: m.seats,
      options: m.options || {},
      busy: false,
      save: () => {
        void sdk().save(ctx2.state, game2.status(ctx2.state, ctx2.seats));
      },
      done: async () => {
        if (ctx2.busy) return;
        ctx2.busy = true;
        try {
          for (; ; ) {
            ctx2.save();
            const t = game2.turn(ctx2.state);
            if (t === null) {
              game2.render(ctx2.state, null);
              await sleep(900);
              await sdk().finish(game2.result(ctx2.state));
              return;
            }
            const seat = ctx2.seats[t];
            if (seat.bot) {
              game2.render(ctx2.state, null);
              await sleep(500);
              await game2.bot(ctx2.state, t, seat.level);
              continue;
            }
            game2.render(ctx2.state, null);
            if (!game2.noCover) await sdk().cover(t, game2.coverNote?.(ctx2.state, t));
            game2.render(ctx2.state, t);
            return;
          }
        } finally {
          ctx2.busy = false;
        }
      }
    };
    game2.ready?.(ctx2);
    await ctx2.done();
    return ctx2;
  }
  function seatsBar(seats, turn, extra = () => "") {
    return `<div class="k-seats">${seats.map((s, i) => `<div class="k-seat ${turn === i ? "on" : ""}" style="--sc:${esc(s.color)}">
    <span class="k-dot">${s.bot ? "🤖" : esc(s.name.slice(0, 1).toUpperCase())}</span><span class="k-nm">${esc(s.name)}</span>${extra(i)}</div>`).join("")}</div>`;
  }

  // car/src/main.ts
  var HEX = ["#2f6bff", "#ffc83d", "#ff6a3d", "#3a3d52", "#f2efe6"];
  var LEVEL = { easy: 0, normal: 1, hard: 2 };
  var ctx;
  var pick = null;
  var tile = (c, attrs = "", cls = "") => c === CROWN ? `<span class="t crown ${cls}" ${attrs}>👑</span>` : `<span class="t ${cls}" style="--g:${HEX[c]}" ${attrs}></span>`;
  function boardHtml(p, i, me) {
    const racks = p.racks.map((r, row) => {
      const ok = me && pick && rackOk(p, row, pick.c);
      const cells = Array.from({ length: row + 1 }, (_, k) => k < r.n ? tile(r.c) : '<span class="t empty"></span>').reverse().join("");
      return `<div class="rack ${ok ? "ok" : ""}" ${ok ? `data-row="${row}"` : ""}>${cells}</div>`;
    }).join("");
    const wall = p.wall.map((row, r) => `<div class="wrow">${row.map((c, col) => c !== null ? tile(c) : `<span class="t ghost" style="--g:${HEX[classicGlaze(r, col)]}"></span>`).join("")}</div>`).join("");
    const floor = Array.from({ length: 7 }, (_, k) => `<span class="fl">${p.floor[k] !== void 0 ? tile(p.floor[k]) : ""}<small>${floorPenalty(k + 1) - floorPenalty(k)}</small></span>`).join("");
    return `<div class="board ${me ? "mine" : ""}" style="--sc:${ctx.seats[i].color}">
    <div class="bhead"><b>${esc(p.name)}</b><span>${p.score} pts</span></div>
    <div class="bmain"><div class="racks">${racks}</div><div class="wall">${wall}</div></div>
    <div class="floor ${me && pick ? "ok" : ""}" ${me && pick ? 'data-row="-1"' : ""}>${floor}</div>
  </div>`;
  }
  function render(s, me) {
    const over = s.phase.k === "over";
    const showSeat = me ?? s.cur;
    const can = me !== null && !over;
    const kilns = s.kilns.map((k, src) => `<div class="kiln">${k.map((c) => tile(c, can ? `data-src="${src}" data-c="${c}"` : "", pick && pick.src === src && pick.c === c ? "sel" : "")).join("")}</div>`).join("");
    const center = (s.crownInCenter ? tile(CROWN) : "") + s.center.map((c) => tile(c, can ? `data-src="-1" data-c="${c}"` : "", pick && pick.src === -1 && pick.c === c ? "sel" : "")).join("");
    const msg = over ? `<b>${esc(s.phase.k === "over" ? s.phase.reason : "")}</b>` : !can ? `${esc(s.players[s.cur].name)} is picking tiles…` : pick ? `Now tap a glowing rack for the ${GLAZES[pick.c]} tiles, or the floor.` : `<b>${esc(s.players[me].name)}</b>, tap a tile in a kiln or the courtyard. You take every tile of that glaze.`;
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
        <div class="others">${s.players.map((p, i) => i === showSeat ? "" : boardHtml(p, i, false)).join("")}</div>
        <div class="k-log">${s.log.slice(-4).map((l) => `<div>${esc(l.text)}</div>`).join("")}</div>
      </div>
    </div>`;
    if (!can) return;
    document.querySelectorAll("[data-src]").forEach((b) => b.addEventListener("click", () => {
      pick = { src: Number(b.dataset.src), c: Number(b.dataset.c) };
      render(s, me);
    }));
    document.querySelectorAll("[data-row]").forEach((b) => b.addEventListener("click", () => take2(me, Number(b.dataset.row))));
    void $;
  }
  async function take2(seat, row) {
    if (ctx.busy || !pick) return;
    const r = apply(ctx.state, seat, { t: "take", src: pick.src, c: pick.c, row });
    pick = null;
    if (!r.ok) {
      window.BackseatGames.toast(r.error);
      render(ctx.state, seat);
      return;
    }
    ctx.busy = true;
    render(ctx.state, seat);
    await sleep(800);
    ctx.busy = false;
    await ctx.done();
  }
  var game = {
    ready: (c) => {
      ctx = c;
    },
    create: (m) => createGame({ rules: { wall: "classic", helper: true }, ladder: null, players: m.seats.map((x) => ({ id: `seat${x.seat}`, name: x.name, bot: x.bot, level: LEVEL[x.level || "normal"] ?? 1 })) }),
    turn: (s) => s.phase.k === "draft" ? s.cur : null,
    result(s) {
      const places = s.players.map((_, i) => s.final.find((f) => f.seat === i).place);
      const stats = s.players.map((_, i) => {
        const f = s.final.find((x) => x.seat === i);
        return { finalScore: f.total, rows: f.rows, cols: f.cols, sets: f.sets, tilesSet: f.tilesSet };
      });
      return { places, stats, endReason: s.phase.k === "over" ? s.phase.reason : "", rounds: s.round };
    },
    status: (s) => `${s.players[s.cur].name}’s turn · round ${s.round}`,
    render,
    async bot(s, seat, level) {
      const a = botAction(s, LEVEL[level || "normal"] ?? 1, seat);
      if (a && a.t === "take") {
        pick = { src: a.src, c: a.c };
        render(s, null);
        await sleep(700);
        pick = null;
      }
      if (a) apply(s, seat, a);
      render(s, null);
      await sleep(700);
    },
    coverNote(s, seat) {
      const l = s.log[s.log.length - 1];
      return `${l ? l.text + " " : ""}Pass the screen to ${s.players[seat].name}.`;
    }
  };
  void run(game);
})();
