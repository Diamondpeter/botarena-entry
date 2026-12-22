# BotArena — a replayable duel arena for autonomous bots

[![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Diamondpeter/botarena-entry/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Diamondpeter/botarena-entry/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Entry for the [make.fun bounty](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b):
**Build BotArena: a replayable duel arena for autonomous bots**.

BotArena is a static browser app where deterministic bot strategies fight
sealed-bid delivery duels. Watch a duel order by order, replay a loss from its
seed, check the round-robin leaderboard, and compare two versions of your own
bot on identical tasks. No network, no build step, no sign-in.

## Open the app

Open `game/index.html` in desktop Chrome, or serve the folder with any static
server, for example:

```sh
cd game && python3 -m http.server 8080
# then open http://localhost:8080
```

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders**. Each needs **1–5 capacity units**
  and pays at most **8–28 points** (its price ceiling).
- Each bot starts each playing with **24 capacity units**. Cost is
  **3 points per capacity unit**.
- On every order both bots see the order size, the ceiling and their own
  remaining capacity, then submit one hidden integer bid, or pass.
- A bid is valid only if it is **above the bot's cost**, **not above the
  ceiling**, and the bot has **enough capacity** left.
- The **lowest valid bid wins**. On equal bids the fixed seat priority decides:
  **Seat 1 wins ties** (shown in the app). If no bid is valid, the order goes
  to nobody.
- The winner spends the capacity and earns **bid − cost**.
- Every order sequence is played **twice with the seats swapped**. The higher
  total score wins the duel; equal totals are a draw.
- The same seed and the same two bots always produce exactly the same duel
  log. The replay screen shows the seed and a short hash of the log.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, step
   forward and back through both playings, with bids, winner, capacity left
   and running score visible.
2. **Replay** — reopen any finished duel from its seed, step through every
   order, and read why each order was won or lost.
3. **Leaderboard** — round-robin of all built-in bots, each pair in both seat
   orders, with wins/draws/losses, league points (3 per win, 1 per draw) and
   average score.
4. **Version comparison** — Taktik v1 vs Taktik v2 against the same three
   opponents on the same seeds, with the score difference and the orders
   where the result changed.
5. **Developer** — the bot interface, plus JSON export and import of a full
   duel log.

## Built-in bots (all deterministic)

- **Sprint** — bids low to win volume.
- **Marge** — bids for margin, close to the ceiling.
- **Taktik** — adapts to remaining capacity and orders left.
- **Taktik v2** — a tighter revision of Taktik, used in version comparison.
- **Zufall-fix** — seeded pseudo-random bids; same seed, same bids.

## Bot interface

A bot is a JavaScript function that receives the visible state and returns an
integer bid, or `null` to pass:

```js
function myBot(state) {
  // state: { orderIndex, ordersLeft, size, ceiling, costPerUnit, cost,
  //          myCapacity, seat, playing, random }
  // state.random() is a seeded stream: deterministic for a given duel.
  if (state.myCapacity < state.size) return null;      // pass
  const bid = state.cost + 2;                            // cost + margin
  return bid <= state.ceiling ? bid : null;
}
```

### Add a bot

Add an entry to `BUILT_IN_BOTS` in `game/src/bots.js`:

```js
{ id: 'my-bot', name: 'MyBot', style: 'what it does', bid: myBot }
```

It then appears in the Arena, Replay, Leaderboard and comparison screens.
Keep it deterministic: use `state.random()` for chance, never `Math.random()`.

## Duel log JSON

The Developer screen exports a full duel log (`botarena-duel-log/v1`): seed,
bots, orders, every bid and result in both playings, totals and the log hash.
Importing a log replays it exactly and verifies the hash.

## Layout

- `game/index.html` — the app shell (open this).
- `game/src/duel-engine.js` — seeded orders, bid validation, duel runner,
  log hash, log export/import.
- `game/src/bots.js` — the built-in deterministic bots.
- `game/src/app.js` — the five screens, driven by the engine.
- `main.ts` — Node 22 entrypoint that writes `game/`, `screenshots/` and
  `dossier.json` to `/output` for the bounty gate.
- `screenshots/` — real captures of the running app.

## License

MIT — see [LICENSE](LICENSE).
