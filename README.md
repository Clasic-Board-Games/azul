# Tessera

An online tile-drafting game for family play. Take glazed tiles from the kilns or the courtyard, fill your racks, and
set one tile per finished rack into your palace mosaic at the end of each round. Score for neighbouring tiles, finished
rows, columns and full sets of a glaze, and watch out for broken tiles on your floor. Two to four players, with bots at
four levels to fill empty seats. Works on phones (sideways or upright), tablets and computers.

Everything here is original: the name, the glazes and their symbols, the art and the rules text. Tile drafting is a
classic game mechanic; no other game's name, artwork or wording is used.

## How a round works

| Step | What happens |
| --- | --- |
| Fill the kilns | 5, 7 or 9 kilns (2, 3 or 4 players) get 4 tiles each from the bag. When the bag runs out, broken tiles go back in. |
| Draft | On your turn take every tile of one glaze from a kiln (the rest slide to the courtyard) or from the courtyard. The first to take from the courtyard also takes the crown token, which costs 1 point and makes them start next round. Put the tiles on one rack; extras fall to the floor. |
| Set | When all kilns and the courtyard are empty, each full rack sets one tile into its mosaic row and scores 1 point plus 1 for every touching tile in a line across and down. |
| Floor | Floor spaces cost -1, -1, -2, -2, -2, -3, -3. |
| End | The game ends after the round in which someone completes a row. Bonuses: +2 per full row, +7 per full column, +10 per glaze set five times. Most points wins; a tie goes to the most full rows, then it is shared. |

The five glazes are Cobalt (diamond), Saffron (sun), Ember (triangle), Onyx (ring) and Pearl (star). Each has its own
symbol, so the game works for colour-blind players.

## Table options

| Option | What it does | Ranked? |
| --- | --- | --- |
| **Classic mosaic** | Each glaze has its fixed place in every row. | Yes (the `classic` ladder) |
| **Free mosaic** | Pick any column for a tile, as long as that row and column don't already have that glaze. | Casual only |
| **Kids helper** | Highlights good moves and asks before tiles would fall to the floor. | Casual only |

Ranked titles: Apprentice, Glazer (1150), Master Glazer (1400) and Grandmaster (1650).

## What's in the repo

The layout follows Skyline Syndicate (Clasic-Board-Games/Acquire) and Iron Horizon, so the games deploy and talk to
the launcher the same way.

| Package | What it is |
| --- | --- |
| `packages/rules` | The whole game as one pure TypeScript module: setup, drafting, setting tiles, scoring, bonuses, the free mosaic option, what each player may see, ranked-preset matching and the four bot levels. |
| `packages/server` | The game server (Node.js + [Colyseus](https://colyseus.io) 0.16): lobby with live table list and chat, tables with bots, reconnects, spectators, host kick, reports. Sends signed match results to the launcher and hands out LiveKit voice tokens. No turn timers. |
| `packages/client` | The web client (Vite + plain TypeScript): lobby with quick match, create-table screen, the tilted 3D table with kilns and courtyard, your board, opponents' boards, animations for taking, setting and breaking tiles, results, rankings and profile. Installs as a web app. |
| `packages/launcher-mock` | A stand-in for the Game Launcher, for local play. It implements the launcher side of the contract, including OpenSkill ratings. |
| `docs/launcher-sync.md` | **The contract between this game and the Game Launcher**: player tokens, settings, stats, match results, reports. |
| `deploy/` | One Dockerfile for game server plus client, and a LiveKit config for self-hosting voice. |

## Run it locally

You need Node.js 20 or newer.

```bash
npm install
npm run dev
```

This starts the dev launcher on :4000, the game server on :2567 and the client on http://localhost:5173. Type a name
to sign in through the dev launcher, then tap Quick match. Open a private window with another name to play against
yourself. Bots fill any empty seats.

The game server reads its dev defaults from `packages/server/dev.env` (they match the dev launcher). Copy
`packages/server/.env.example` to `packages/server/.env` to change them. Voice needs a LiveKit server; without one the
game runs fine and the mic button stays hidden.

## Test

```bash
npm run build
npm test
```

The rules tests check setup, drafting, the crown token, floor penalties, adjacency scoring and end bonuses, play whole
bot games for 2, 3 and 4 players at every level and check that all 100 tiles are always accounted for, check the free
mosaic option, and check that Expert beats Easy. The server test plays a ranked quick match with people and bots and
checks the signed result reaches the launcher.

## Deploy behind the Game Launcher

Tessera runs as its own container behind the launcher's proxy at `/play/tessera/`, the same way as Skyline Syndicate.

```bash
docker build -f deploy/Dockerfile --build-arg VITE_BASE=/play/tessera/ -t tessera .
```

The container serves the client and the WebSocket on port 2567 and keeps undelivered results in `/data`. Set
`LAUNCHER_JWKS_URL` (or `LAUNCHER_JWT_SECRET`), `LAUNCHER_API_URL`, `LAUNCHER_RESULT_SECRET` and, for voice,
`LIVEKIT_URL` / `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET`. See `docs/launcher-sync.md` for the full list.

## Bots

| Level | How it plays |
| --- | --- |
| Easy | Picks fairly random tiles and doesn't mind breaking a few. |
| Normal | Fills racks it can finish and avoids the floor. |
| Hard | Plans rows for adjacency points and bonuses, and times the crown token. |
| Expert | Like Hard, plus it looks one move ahead and avoids leaving good tiles for the next player. |
