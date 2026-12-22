/*
 * BotArena screens, all driven by the real duel engine:
 * Arena (live duel), Replay (from seed, why won/lost), Leaderboard
 * (round-robin), Version comparison (X vs Y, changed orders) and
 * Developer (bot interface, duel-log JSON export / import).
 */
(function () {
  'use strict';
  var E = window.BotArenaEngine;
  var BOTS = window.BotArenaBots.BUILT_IN_BOTS;
  var botById = window.BotArenaBots.botById;
  var app = document.getElementById('app');

  var params = new URLSearchParams(window.location.search);
  var state = {
    screen: params.get('shot') || 'arena',
    arena: { a: 'taktik', b: 'sprint', seed: '42', step: 37, playing: false, timer: null },
    replay: { a: 'marge', b: 'taktik', seed: '7', step: 13, log: null, imported: false },
    leaderboardSeed: 'arena-2026',
    compare: { x: 'taktik', y: 'taktik-v2' },
    devMessage: '', devMessageOk: true,
  };
  if (!document.querySelector('[data-screen="' + state.screen + '"]')) state.screen = 'arena';

  function esc(text) {
    return String(text).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function botOptions(selectedId) {
    return BOTS.map(function (bot) {
      return '<option value="' + bot.id + '"' + (bot.id === selectedId ? ' selected' : '') +
        '>' + esc(bot.name) + '</option>';
    }).join('');
  }
  function flatRows(log) {
    return log.playings[0].rows.concat(log.playings[1].rows);
  }
  function seatBot(log, row, seat) {
    return botById(log.playings[row.playing - 1].seats[seat]);
  }
  /* Running totals per bot (A first) after a given flat step. */
  function totalsAfterStep(log, step) {
    var totals = [0, 0];
    flatRows(log).slice(0, step).forEach(function (row) {
      if (row.winnerBotId === log.bots[0].id) totals[0] += row.earned;
      else if (row.winnerBotId === log.bots[1].id) totals[1] += row.earned;
    });
    return totals;
  }
  function seedStrip(log) {
    return '<div class="seed-strip">' +
      '<span class="label">Seed</span><span class="big seed-val">' + esc(log.seed) + '</span>' +
      '<span class="label">Log hash</span><span class="big hash-val">' + esc(log.hash.slice(0, 12)) + '</span>' +
      '<span class="priority">Fixed seat priority: Seat 1 wins ties</span></div>';
  }
  function seatCard(log, row, seat, totals) {
    var bot = seatBot(log, row, seat);
    var bid = row.bids[seat];
    var capacity = row.capacityAfter[seat];
    var isWinner = row.winnerSeat === seat;
    var bidHtml = bid === null
      ? '<div class="bid pass">PASS</div>'
      : '<div class="bid">' + bid + ' <small>pts bid</small></div>';
    return '<div class="card seat' + (seat + 1) + '">' +
      '<div class="seat-tag">SEAT ' + (seat + 1) + (seat === 0 ? ' · WINS TIES' : '') +
      (isWinner ? ' · ★ WON THIS ORDER +' + row.earned : '') + '</div>' +
      '<div class="bot-name">' + esc(bot.name) + '</div>' +
      '<div class="bot-style">' + esc(bot.style) + '</div>' + bidHtml +
      '<div class="bid-note">' + esc(row.bidReasons[seat]) +
      (bid !== null && row.bidReasons[seat] === 'valid bid'
        ? ' · margin if it wins: ' + (bid - row.cost) : '') + '</div>' +
      '<div class="cap-row"><span>Capacity left</span><b>' + capacity + ' / 24 units</b></div>' +
      '<div class="cap-bar"><div class="cap-fill" style="width:' + (capacity / 24 * 100) + '%"></div></div>' +
      '<div class="cap-row"><span>Duel total so far</span>' +
      '<span class="score">' + totals[log.bots[0].id === bot.id ? 0 : 1] + '</span></div></div>';
  }
  function duelView(log, step, transportHtml) {
    var rows = flatRows(log);
    step = Math.max(1, Math.min(rows.length, step));
    var row = rows[step - 1];
    var totals = totalsAfterStep(log, step);
    var winnerName = row.winnerSeat >= 0 ? seatBot(log, row, row.winnerSeat).name : 'Nobody';
    return seedStrip(log) +
      '<div class="grid">' + seatCard(log, row, 0, totals) +
      '<div class="card order-card">' +
      '<div class="order-title">Playing ' + row.playing + ' of 2 · Order ' + (row.index + 1) +
      ' of 30 · step ' + step + ' / 60</div>' +
      '<div class="order-big">' + row.size + ' units · ceiling <span class="ceil">' +
      row.ceiling + '</span></div>' +
      '<div class="sub">Cost ' + row.cost + ' pts (3/unit) · valid bid: above ' + row.cost +
      ', at most ' + row.ceiling + ', enough capacity · lowest valid bid wins</div>' +
      '<div class="why"><b>' + esc(winnerName) + '</b> — ' + esc(row.why) +
      (row.winnerSeat >= 0 ? '. Earned bid − cost = <b>+' + row.earned + ' pts</b>.' : '.') + '</div>' +
      '<div class="progress"><div class="progress-fill" style="width:' +
      (step / 60 * 100) + '%"></div></div>' +
      '<div class="sub">Totals: ' + esc(log.bots[0].name) + ' ' + totals[0] + ' — ' +
      totals[1] + ' ' + esc(log.bots[1].name) +
      (step === 60 ? ' · Final: ' + (log.draw ? 'draw' :
        esc(botById(log.winnerBotId).name) + ' wins the duel') : '') + '</div>' +
      transportHtml + '</div>' +
      seatCard(log, row, 1, totals) + '</div>';
  }
  function transport(prefix, step, isPlaying) {
    return '<div class="transport">' +
      '<button class="btn" data-act="' + prefix + '-back"' + (step <= 1 ? ' disabled' : '') + '>◀ Step back</button>' +
      '<button class="btn primary" data-act="' + prefix + '-play">' +
      (isPlaying ? '⏸ Pause' : '▶ Play') + '</button>' +
      '<button class="btn" data-act="' + prefix + '-fwd"' + (step >= 60 ? ' disabled' : '') + '>Step forward ▶</button>' +
      '<button class="btn" data-act="' + prefix + '-restart">↺ Restart</button></div>';
  }
  function duelControls(prefix, cfg) {
    return '<div class="controls">' +
      '<label>Bot A<select id="' + prefix + '-a">' + botOptions(cfg.a) + '</select></label>' +
      '<label>Bot B<select id="' + prefix + '-b">' + botOptions(cfg.b) + '</select></label>' +
      '<label>Seed<input id="' + prefix + '-seed" value="' + esc(cfg.seed) + '" size="10"></label>' +
      '<button class="btn primary" data-act="' + prefix + '-run">Run duel</button>' +
      '<span class="sub">Same seed + same bots = identical log, every time.</span></div>';
  }

  function renderArena() {
    var cfg = state.arena;
    var log = E.runDuel(botById(cfg.a), botById(cfg.b), cfg.seed);
    app.innerHTML = duelControls('arena', cfg) +
      duelView(log, cfg.step, transport('arena', cfg.step, cfg.playing)) +
      '<div class="footer-note">Live duel: both bids are sealed until the order resolves. ' +
      'Playing 2 swaps the seats; each bot restarts with 24 capacity.</div>';
  }
  function renderReplay() {
    var cfg = state.replay;
    var log = cfg.log || E.runDuel(botById(cfg.a), botById(cfg.b), cfg.seed);
    cfg.log = log;
    app.innerHTML = duelControls('replay', cfg) +
      duelView(log, cfg.step, transport('replay', cfg.step, false)) +
      '<div class="footer-note">' + (cfg.imported
        ? 'Imported duel log — hash verified on import. '
        : 'Replay rebuilt from the seed alone. ') +
      'Step through every order to see why it was won or lost.</div>';
  }
  function renderLeaderboard() {
    var result = E.runLeaderboard(BOTS, state.leaderboardSeed);
    var rows = result.rows.map(function (row, i) {
      return '<tr' + (i === 0 ? ' class="leader"' : '') + '><td>' + (i + 1) + '</td>' +
      '<td><b>' + esc(row.bot.name) + '</b><div class="sub">' + esc(row.bot.style) + '</div></td>' +
      '<td class="num">' + row.played + '</td><td class="num">' + row.wins + '</td>' +
      '<td class="num">' + row.draws + '</td><td class="num">' + row.losses + '</td>' +
      '<td class="num"><b>' + row.points + '</b></td>' +
      '<td class="num">' + row.averageScore.toFixed(1) + '</td></tr>';
    }).join('');
    var duelLines = result.duels.map(function (log) {
      return '<tr><td>' + esc(log.bots[0].name) + ' vs ' + esc(log.bots[1].name) + '</td>' +
        '<td class="num">' + log.totals[0] + ' — ' + log.totals[1] + '</td>' +
        '<td>' + (log.draw ? 'draw' : esc(botById(log.winnerBotId).name)) + '</td>' +
        '<td class="num">' + esc(log.hash.slice(0, 8)) + '</td></tr>';
    }).join('');
    app.innerHTML = '<h2>Leaderboard — round-robin, both seat orders</h2>' +
      '<p class="sub">Every pair duels on a fixed seed (30 orders, twice, seats swapped). ' +
      '3 points per win, 1 per draw. League seed: <b>' + esc(state.leaderboardSeed) + '</b></p>' +
      '<div class="two-col"><div class="card"><table><tr><th>#</th><th>Bot</th>' +
      '<th class="num">Played</th><th class="num">W</th><th class="num">D</th><th class="num">L</th>' +
      '<th class="num">Points</th><th class="num">Avg score</th></tr>' + rows + '</table></div>' +
      '<div class="card"><h2>Every duel</h2><table><tr><th>Pair</th><th class="num">Totals</th>' +
      '<th>Winner</th><th class="num">Log hash</th></tr>' + duelLines + '</table></div></div>';
  }
  function renderCompare() {
    var cfg = state.compare;
    var opponents = [botById('sprint'), botById('marge'), botById('zufall-fix')];
    var seeds = ['11', '42', '97'];
    var result = E.compareBotVersions(botById(cfg.x), botById(cfg.y), opponents, seeds);
    var rows = result.matches.map(function (m) {
      return '<tr><td><b>' + esc(m.opponent.name) + '</b></td><td class="num">' + esc(m.seed) + '</td>' +
        '<td class="num">' + m.totalX + ' <span class="sub">(opp ' + m.opponentVsX + ')</span></td>' +
        '<td class="num">' + m.totalY + ' <span class="sub">(opp ' + m.opponentVsY + ')</span></td>' +
        '<td class="num ' + (m.difference >= 0 ? 'pos' : 'neg') + '">' +
        (m.difference >= 0 ? '+' : '') + m.difference + '</td>' +
        '<td class="num">' + m.changedOrders.length + '</td></tr>';
    }).join('');
    var changed = [];
    result.matches.forEach(function (m) {
      m.changedOrders.forEach(function (c) {
        changed.push('<li>vs <b>' + esc(m.opponent.name) + '</b> seed ' + esc(m.seed) +
          ', playing ' + c.playing + ' order ' + (c.index + 1) + ' (' + c.size +
          ' units, ceiling ' + c.ceiling + '): with X the <b>' + c.winnerWithX +
          '</b> won (bid ' + (c.bidX === null ? 'pass' : c.bidX) + '), with Y the <b>' +
          c.winnerWithY + '</b> won (bid ' + (c.bidY === null ? 'pass' : c.bidY) + ').</li>');
      });
    });
    app.innerHTML = '<h2>Version comparison — same opponents, same seeds</h2>' +
      '<div class="controls"><label>Version X<select id="compare-x">' + botOptions(cfg.x) + '</select></label>' +
      '<label>Version Y<select id="compare-y">' + botOptions(cfg.y) + '</select></label>' +
      '<span class="sub">Opponents: Sprint, Marge, Zufall-fix · seeds 11, 42, 97 · ' +
      'identical tasks for both versions.</span></div>' +
      '<div class="two-col"><div class="card"><table><tr><th>Opponent</th><th class="num">Seed</th>' +
      '<th class="num">' + esc(result.versionX.name) + ' total</th>' +
      '<th class="num">' + esc(result.versionY.name) + ' total</th>' +
      '<th class="num">Difference (Y−X)</th><th class="num">Changed orders</th></tr>' + rows +
      '<tr class="leader"><td colspan="2">All matches</td><td class="num">' + result.totalX +
      '</td><td class="num">' + result.totalY + '</td><td class="num ' +
      (result.difference >= 0 ? 'pos' : 'neg') + '">' +
      (result.difference >= 0 ? '+' : '') + result.difference + '</td><td></td></tr>' +
      '</table><p class="sub">' + esc(result.versionY.name) + ' scores ' +
      Math.abs(result.difference) + ' points ' + (result.difference >= 0 ? 'more' : 'fewer') +
      ' than ' + esc(result.versionX.name) + ' across the same 9 duels.</p></div>' +
      '<div class="card"><h2>Orders where the result changed (' + changed.length + ')</h2>' +
      '<ul class="changed">' + (changed.join('') || '<li>None — identical outcomes.</li>') +
      '</ul></div></div>';
  }
  function renderDeveloper() {
    var cfg = state.arena;
    var log = E.runDuel(botById(cfg.a), botById(cfg.b), cfg.seed);
    var code = [
      '// A bot is a JavaScript function of the visible state.',
      '// It returns an integer bid, or null to pass.',
      'function myBot(state) {',
      '  // state.orderIndex, state.ordersLeft',
      '  // state.size, state.ceiling, state.cost (3/unit)',
      '  // state.myCapacity, state.seat, state.playing',
      '  // state.random() — seeded, deterministic',
      '  if (state.myCapacity < state.size) return null;',
      '  var bid = state.cost + 2;',
      '  return bid <= state.ceiling ? bid : null;',
      '}',
      '',
      '// Register it in game/src/bots.js:',
      "// { id: 'my-bot', name: 'MyBot',",
      "//   style: 'what it does', bid: myBot }",
    ].join('\n');
    app.innerHTML = '<h2>Developer — bot interface &amp; duel-log JSON</h2>' +
      '<p class="sub">Bots see the order size, ceiling and their own capacity — never the ' +
      'other bid. Valid: integer, above cost, at most the ceiling, enough capacity. ' +
      'Lowest valid bid wins; Seat 1 wins ties.</p>' +
      '<div class="two-col"><div class="card"><h2>Bot interface</h2>' +
      '<pre class="code">' + esc(code) + '</pre></div>' +
      '<div class="card"><h2>Export / import a full duel log</h2>' +
      '<p class="sub">Current Arena duel: ' + esc(log.bots[0].name) + ' vs ' +
      esc(log.bots[1].name) + ', seed ' + esc(log.seed) + ', hash ' + esc(log.hash) + '</p>' +
      '<textarea class="log" id="dev-log" spellcheck="false">' +
      esc(E.exportDuelLogJson(log)) + '</textarea>' +
      '<div class="transport" style="justify-content:flex-start">' +
      '<button class="btn primary" data-act="dev-export">⬇ Export JSON</button>' +
      '<button class="btn" data-act="dev-import">Import into Replay</button></div>' +
      '<div class="msg ' + (state.devMessageOk ? 'ok' : 'err') + '">' +
      esc(state.devMessage) + '</div></div></div>';
  }

  function render() {
    document.querySelectorAll('#tabs button').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.screen === state.screen);
    });
    if (state.screen === 'arena') renderArena();
    else if (state.screen === 'replay') renderReplay();
    else if (state.screen === 'leaderboard') renderLeaderboard();
    else if (state.screen === 'compare') renderCompare();
    else renderDeveloper();
  }
  function stopArenaTimer() {
    if (state.arena.timer) { clearInterval(state.arena.timer); state.arena.timer = null; }
    state.arena.playing = false;
  }
  function readDuelControls(prefix, cfg) {
    cfg.a = document.getElementById(prefix + '-a').value;
    cfg.b = document.getElementById(prefix + '-b').value;
    cfg.seed = document.getElementById(prefix + '-seed').value.trim() || '42';
    cfg.step = 1;
  }

  document.getElementById('tabs').addEventListener('click', function (event) {
    var screen = event.target.dataset && event.target.dataset.screen;
    if (!screen) return;
    stopArenaTimer();
    state.screen = screen;
    render();
  });
  app.addEventListener('click', function (event) {
    var act = event.target.dataset && event.target.dataset.act;
    if (!act) return;
    var arena = state.arena, replay = state.replay;
    if (act === 'arena-run') { stopArenaTimer(); readDuelControls('arena', arena); }
    else if (act === 'arena-fwd') arena.step = Math.min(60, arena.step + 1);
    else if (act === 'arena-back') arena.step = Math.max(1, arena.step - 1);
    else if (act === 'arena-restart') { stopArenaTimer(); arena.step = 1; }
    else if (act === 'arena-play') {
      if (arena.playing) stopArenaTimer();
      else {
        if (arena.step >= 60) arena.step = 1;
        arena.playing = true;
        arena.timer = setInterval(function () {
          if (arena.step >= 60) { stopArenaTimer(); render(); return; }
          arena.step++; render();
        }, 700);
      }
    }
    else if (act === 'replay-run') {
      readDuelControls('replay', replay); replay.log = null; replay.imported = false;
    }
    else if (act === 'replay-fwd') replay.step = Math.min(60, replay.step + 1);
    else if (act === 'replay-back') replay.step = Math.max(1, replay.step - 1);
    else if (act === 'replay-restart') replay.step = 1;
    else if (act === 'replay-play') replay.step = replay.step >= 60 ? 1 : 60;
    else if (act === 'dev-export') {
      var text = document.getElementById('dev-log').value;
      var blob = new Blob([text], { type: 'application/json' });
      var link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'botarena-duel-log.json';
      link.click();
      URL.revokeObjectURL(link.href);
      state.devMessage = 'Exported the full duel log as JSON.';
      state.devMessageOk = true;
    }
    else if (act === 'dev-import') {
      try {
        var imported = E.importDuelLogJson(document.getElementById('dev-log').value);
        replay.log = imported; replay.imported = true; replay.step = 1;
        replay.a = imported.bots[0].id; replay.b = imported.bots[1].id;
        replay.seed = imported.seed;
        state.screen = 'replay';
      } catch (err) {
        state.devMessage = 'Import refused: ' + err.message;
        state.devMessageOk = false;
      }
    }
    render();
  });
  app.addEventListener('change', function (event) {
    if (event.target.id === 'compare-x') state.compare.x = event.target.value;
    else if (event.target.id === 'compare-y') state.compare.y = event.target.value;
    else return;
    render();
  });

  render();
})();
