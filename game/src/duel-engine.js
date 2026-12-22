/*
 * BotArena duel engine: seeded orders, sealed-bid validation, the two-playing
 * duel runner, the duel-log hash, and JSON export / import of a full log.
 * Pure and deterministic: same seed + same two bots = identical log.
 */
(function (global) {
  'use strict';

  var ORDERS_PER_DUEL = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;
  var MIN_SIZE = 1, MAX_SIZE = 5;
  var MIN_CEILING = 8, MAX_CEILING = 28;
  var LOG_FORMAT = 'botarena-duel-log/v1';

  /* Turn any seed text into a stable 32-bit number. */
  function hashSeedText(seedText) {
    var h = 2166136261 >>> 0;
    var text = String(seedText);
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  /* mulberry32: small deterministic PRNG stream from a numeric seed. */
  function makeSeededRandom(numericSeed) {
    var a = numericSeed >>> 0;
    return function nextRandom() {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* The 30 delivery orders for a seed: size 1-5, ceiling 8-28. */
  function generateOrders(seedText) {
    var random = makeSeededRandom(hashSeedText('orders:' + seedText));
    var orders = [];
    for (var i = 0; i < ORDERS_PER_DUEL; i++) {
      orders.push({
        index: i,
        size: MIN_SIZE + Math.floor(random() * (MAX_SIZE - MIN_SIZE + 1)),
        ceiling: MIN_CEILING + Math.floor(random() * (MAX_CEILING - MIN_CEILING + 1)),
      });
    }
    return orders;
  }

  /*
   * Why a bid counts or not. A bid is valid only if it is an integer above
   * the bot's cost (3 per unit), not above the ceiling, and the bot has
   * enough capacity left. Returns { valid, reason } with a plain reason.
   */
  function judgeBid(bid, order, capacityLeft) {
    var cost = COST_PER_UNIT * order.size;
    if (bid === null || bid === undefined) {
      if (capacityLeft < order.size)
        return { valid: false, reason: 'passed — only ' + capacityLeft +
          ' capacity left, order needs ' + order.size };
      if (cost >= order.ceiling)
        return { valid: false, reason: 'passed — cost ' + cost +
          ' leaves no bid at or under ceiling ' + order.ceiling };
      return { valid: false, reason: 'passed' };
    }
    if (!Number.isInteger(bid)) return { valid: false, reason: 'bid ' + bid + ' is not an integer' };
    if (capacityLeft < order.size)
      return { valid: false, reason: 'only ' + capacityLeft + ' capacity left, order needs ' + order.size };
    if (bid <= cost) return { valid: false, reason: 'bid ' + bid + ' is not above cost ' + cost };
    if (bid > order.ceiling)
      return { valid: false, reason: 'bid ' + bid + ' is above ceiling ' + order.ceiling };
    return { valid: true, reason: 'valid bid' };
  }

  /*
   * One playing of the order sequence. seatBots[0] sits in Seat 1,
   * seatBots[1] in Seat 2. Fixed seat priority: Seat 1 wins equal bids.
   * Each bot sees the order and its own capacity, never the other bid.
   */
  function playSequence(orders, seatBots, seedText, playingNumber) {
    var capacity = [START_CAPACITY, START_CAPACITY];
    var score = [0, 0];
    var randomStreams = seatBots.map(function (bot, seat) {
      return makeSeededRandom(hashSeedText(
        'bot:' + seedText + ':' + playingNumber + ':' + seat + ':' + bot.id));
    });
    var rows = orders.map(function (order, i) {
      var bids = seatBots.map(function (bot, seat) {
        var visibleState = {
          orderIndex: i,
          ordersLeft: ORDERS_PER_DUEL - i,
          size: order.size,
          ceiling: order.ceiling,
          costPerUnit: COST_PER_UNIT,
          cost: COST_PER_UNIT * order.size,
          myCapacity: capacity[seat],
          seat: seat + 1,
          playing: playingNumber,
          random: randomStreams[seat],
        };
        var bid = bot.bid(visibleState);
        return bid === undefined ? null : bid;
      });
      var verdicts = bids.map(function (bid, seat) {
        return judgeBid(bid, order, capacity[seat]);
      });
      var winnerSeat = -1;
      var why;
      if (verdicts[0].valid && verdicts[1].valid) {
        if (bids[0] < bids[1]) { winnerSeat = 0; why = 'lower valid bid (' + bids[0] + ' < ' + bids[1] + ')'; }
        else if (bids[1] < bids[0]) { winnerSeat = 1; why = 'lower valid bid (' + bids[1] + ' < ' + bids[0] + ')'; }
        else { winnerSeat = 0; why = 'equal bids at ' + bids[0] + ' — fixed seat priority: Seat 1 wins ties'; }
      } else if (verdicts[0].valid) {
        winnerSeat = 0; why = 'only Seat 1 bid validly (' + verdicts[1].reason + ')';
      } else if (verdicts[1].valid) {
        winnerSeat = 1; why = 'only Seat 2 bid validly (' + verdicts[0].reason + ')';
      } else {
        why = 'no valid bid — order goes to nobody';
      }
      var earned = 0;
      if (winnerSeat >= 0) {
        earned = bids[winnerSeat] - COST_PER_UNIT * order.size;
        capacity[winnerSeat] -= order.size;
        score[winnerSeat] += earned;
      }
      return {
        playing: playingNumber,
        index: i,
        size: order.size,
        ceiling: order.ceiling,
        cost: COST_PER_UNIT * order.size,
        bids: bids,
        bidReasons: [verdicts[0].reason, verdicts[1].reason],
        winnerSeat: winnerSeat,
        winnerBotId: winnerSeat >= 0 ? seatBots[winnerSeat].id : null,
        earned: earned,
        why: why,
        capacityAfter: capacity.slice(),
        scoreAfter: score.slice(),
      };
    });
    return { rows: rows, score: score, capacityLeft: capacity };
  }

  /*
   * A full duel: the same 30 orders played twice, seats swapped, each bot
   * starting each playing with 24 capacity. Higher total wins; equal = draw.
   */
  function runDuel(botA, botB, seedText) {
    var orders = generateOrders(seedText);
    var first = playSequence(orders, [botA, botB], seedText, 1);
    var second = playSequence(orders, [botB, botA], seedText, 2);
    var totals = [
      first.score[0] + second.score[1],
      first.score[1] + second.score[0],
    ];
    var log = {
      format: LOG_FORMAT,
      seed: String(seedText),
      bots: [
        { id: botA.id, name: botA.name },
        { id: botB.id, name: botB.name },
      ],
      seatPriority: 'Seat 1 wins ties',
      orders: orders,
      playings: [
        { playing: 1, seats: [botA.id, botB.id], rows: first.rows, score: first.score },
        { playing: 2, seats: [botB.id, botA.id], rows: second.rows, score: second.score },
      ],
      totals: totals,
      winnerBotId: totals[0] === totals[1] ? null : (totals[0] > totals[1] ? botA.id : botB.id),
      draw: totals[0] === totals[1],
    };
    log.hash = hashDuelLog(log);
    return log;
  }

  /* Short stable hash of the whole log (seed, bids, winners, totals). */
  function hashDuelLog(log) {
    var canonical = JSON.stringify([
      log.seed, log.bots.map(function (b) { return b.id; }), log.orders,
      log.playings.map(function (p) {
        return p.rows.map(function (r) { return [r.bids, r.winnerSeat, r.earned]; });
      }),
      log.totals,
    ]);
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < canonical.length; i++) {
      var ch = canonical.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return ('0000000' + (h2 >>> 0).toString(16)).slice(-8) +
           ('0000000' + (h1 >>> 0).toString(16)).slice(-8);
  }

  /* Export a full duel log as pretty JSON text for the developer page. */
  function exportDuelLogJson(log) {
    return JSON.stringify(log, null, 2);
  }

  /*
   * Import a duel log from JSON text. Validates the shape and re-checks the
   * hash, so a tampered or truncated log is refused with a plain message.
   */
  function importDuelLogJson(jsonText) {
    var log;
    try { log = JSON.parse(jsonText); }
    catch (e) { throw new Error('That is not valid JSON: ' + e.message); }
    if (!log || log.format !== LOG_FORMAT)
      throw new Error('Expected format "' + LOG_FORMAT + '".');
    if (!Array.isArray(log.orders) || log.orders.length !== ORDERS_PER_DUEL)
      throw new Error('A duel log holds exactly ' + ORDERS_PER_DUEL + ' orders.');
    if (!Array.isArray(log.playings) || log.playings.length !== 2)
      throw new Error('A duel log holds exactly two playings (seats swapped).');
    log.playings.forEach(function (playing, p) {
      if (!Array.isArray(playing.rows) || playing.rows.length !== ORDERS_PER_DUEL)
        throw new Error('Playing ' + (p + 1) + ' must hold ' + ORDERS_PER_DUEL + ' order rows.');
    });
    if (hashDuelLog(log) !== log.hash)
      throw new Error('Hash mismatch: this log was changed after export.');
    return log;
  }

  /* Round-robin leaderboard: each pair duels once (both seat orders inside
   * the duel), 3 points per win, 1 per draw, average total score. */
  function runLeaderboard(bots, seedBase) {
    var table = {};
    bots.forEach(function (bot) {
      table[bot.id] = { bot: bot, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0 };
    });
    var duels = [];
    for (var i = 0; i < bots.length; i++) {
      for (var j = i + 1; j < bots.length; j++) {
        var log = runDuel(bots[i], bots[j], seedBase + '-' + bots[i].id + '-vs-' + bots[j].id);
        duels.push(log);
        var a = table[bots[i].id], b = table[bots[j].id];
        a.played++; b.played++;
        a.scoreSum += log.totals[0]; b.scoreSum += log.totals[1];
        if (log.draw) { a.draws++; b.draws++; a.points += 1; b.points += 1; }
        else if (log.winnerBotId === bots[i].id) { a.wins++; b.losses++; a.points += 3; }
        else { b.wins++; a.losses++; b.points += 3; }
      }
    }
    var rows = bots.map(function (bot) {
      var row = table[bot.id];
      row.averageScore = row.played ? row.scoreSum / row.played : 0;
      return row;
    });
    rows.sort(function (x, y) {
      return y.points - x.points || y.averageScore - x.averageScore ||
        x.bot.name.localeCompare(y.bot.name);
    });
    return { rows: rows, duels: duels };
  }

  /*
   * Version comparison: version X and version Y each duel the same opponents
   * on the same seeds. Returns per-match totals, the score difference, and
   * the orders where the winner changed between the two versions.
   */
  function compareBotVersions(versionX, versionY, opponents, seeds) {
    var matches = [];
    opponents.forEach(function (opponent) {
      seeds.forEach(function (seed) {
        var logX = runDuel(versionX, opponent, seed);
        var logY = runDuel(versionY, opponent, seed);
        var changedOrders = [];
        for (var p = 0; p < 2; p++) {
          for (var i = 0; i < ORDERS_PER_DUEL; i++) {
            var rowX = logX.playings[p].rows[i];
            var rowY = logY.playings[p].rows[i];
            var winnerX = rowX.winnerBotId === versionX.id ? 'version'
              : rowX.winnerBotId === opponent.id ? 'opponent' : 'nobody';
            var winnerY = rowY.winnerBotId === versionY.id ? 'version'
              : rowY.winnerBotId === opponent.id ? 'opponent' : 'nobody';
            if (winnerX !== winnerY) {
              changedOrders.push({
                playing: p + 1, index: i, size: rowX.size, ceiling: rowX.ceiling,
                winnerWithX: winnerX, winnerWithY: winnerY,
                bidX: p === 0 ? rowX.bids[0] : rowX.bids[1],
                bidY: p === 0 ? rowY.bids[0] : rowY.bids[1],
              });
            }
          }
        }
        matches.push({
          opponent: opponent, seed: String(seed),
          totalX: logX.totals[0], totalY: logY.totals[0],
          opponentVsX: logX.totals[1], opponentVsY: logY.totals[1],
          difference: logY.totals[0] - logX.totals[0],
          changedOrders: changedOrders,
          hashX: logX.hash, hashY: logY.hash,
        });
      });
    });
    var sum = function (key) {
      return matches.reduce(function (acc, m) { return acc + m[key]; }, 0);
    };
    return {
      versionX: versionX, versionY: versionY, matches: matches,
      totalX: sum('totalX'), totalY: sum('totalY'),
      difference: sum('difference'),
    };
  }

  global.BotArenaEngine = {
    ORDERS_PER_DUEL: ORDERS_PER_DUEL,
    START_CAPACITY: START_CAPACITY,
    COST_PER_UNIT: COST_PER_UNIT,
    LOG_FORMAT: LOG_FORMAT,
    hashSeedText: hashSeedText,
    makeSeededRandom: makeSeededRandom,
    generateOrders: generateOrders,
    judgeBid: judgeBid,
    runDuel: runDuel,
    hashDuelLog: hashDuelLog,
    exportDuelLogJson: exportDuelLogJson,
    importDuelLogJson: importDuelLogJson,
    runLeaderboard: runLeaderboard,
    compareBotVersions: compareBotVersions,
  };
})(window);
