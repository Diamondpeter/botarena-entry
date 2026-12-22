/*
 * Built-in deterministic bots. A bot is a function of the visible state:
 *   state = { orderIndex, ordersLeft, size, ceiling, costPerUnit, cost,
 *             myCapacity, seat, playing, random }
 * It returns an integer bid, or null to pass. state.random() is a seeded
 * stream, so every bot here is deterministic for a given duel seed.
 */
(function (global) {
  'use strict';

  /* Clamp a wanted bid into the valid window, or pass if none exists. */
  function validBidOrPass(state, wanted) {
    if (state.myCapacity < state.size) return null;
    var lowest = state.cost + 1;
    if (lowest > state.ceiling) return null;
    return Math.max(lowest, Math.min(state.ceiling, Math.round(wanted)));
  }

  /* Sprint: bids just above cost to win volume early. */
  function sprintBot(state) {
    var margin = state.ordersLeft > 18 ? 1 : 2;
    return validBidOrPass(state, state.cost + margin);
  }

  /* Marge: bids for margin, close to the ceiling, passes on thin orders. */
  function margeBot(state) {
    var headroom = state.ceiling - state.cost;
    if (headroom < 4) return null;
    return validBidOrPass(state, state.ceiling - Math.max(1, Math.floor(headroom * 0.18)));
  }

  /*
   * Taktik v1: adapts to remaining capacity and orders left. Spends freely
   * while capacity per remaining order is high, guards it when scarce, and
   * discounts big orders that eat capacity.
   */
  function taktikBot(state) {
    var capacityPerOrder = state.myCapacity / Math.max(1, state.ordersLeft);
    var headroom = state.ceiling - state.cost;
    if (headroom < 1) return null;
    var share;
    if (capacityPerOrder >= 1.6) share = 0.30;       // plenty: bid keenly
    else if (capacityPerOrder >= 1.0) share = 0.48;  // balanced
    else if (capacityPerOrder >= 0.6) share = 0.66;  // scarce: want margin
    else share = 0.82;                               // very scarce: only rich orders
    if (state.size >= 4) share += 0.08;
    if (state.ordersLeft <= 3 && state.myCapacity >= state.size) share = 0.15;
    return validBidOrPass(state, state.cost + Math.max(1, Math.round(headroom * share)));
  }

  /*
   * Taktik v2: the revision under test. V1 discounted too early and won
   * cheap volume; v2 holds about 70% of the headroom as margin, asks more
   * when capacity is scarce relative to the orders left, and only drops
   * its price in the last three orders, when unspent capacity is wasted.
   */
  function taktikV2Bot(state) {
    var headroom = state.ceiling - state.cost;
    if (headroom < 1 || state.myCapacity < state.size) return null;
    var capacityPerOrder = state.myCapacity / Math.max(1, state.ordersLeft);
    var share = 0.70;
    if (capacityPerOrder < 0.8) share += 0.10;       // scarce: margin first
    else if (capacityPerOrder < 1.2) share += 0.05;
    if (state.size >= 4) share += 0.05;              // big orders cost more
    if (state.ordersLeft <= 3) share = 0.20;         // spend it or lose it
    var margin = Math.max(1, Math.round(headroom * Math.min(0.95, share)));
    return validBidOrPass(state, state.cost + margin);
  }

  /* Zufall-fix: seeded pseudo-random margin, fixed for a given seed. */
  function zufallFixBot(state) {
    var headroom = state.ceiling - state.cost;
    if (headroom < 1) return null;
    if (state.random() < 0.12) return null;
    var margin = 1 + Math.floor(state.random() * headroom);
    return validBidOrPass(state, state.cost + margin);
  }

  /* Sparsam: hoards capacity for large, rich orders only. */
  function sparsamBot(state) {
    var marginPerUnit = (state.ceiling - state.cost) / state.size;
    if (state.ordersLeft > 6 && marginPerUnit < 1.6) return null;
    return validBidOrPass(state, state.cost + Math.max(1, Math.floor((state.ceiling - state.cost) * 0.4)));
  }

  var BUILT_IN_BOTS = [
    { id: 'sprint', name: 'Sprint', style: 'bids low to win volume', bid: sprintBot },
    { id: 'marge', name: 'Marge', style: 'bids for margin near the ceiling', bid: margeBot },
    { id: 'taktik', name: 'Taktik', style: 'adapts to capacity and orders left', bid: taktikBot },
    { id: 'taktik-v2', name: 'Taktik v2', style: 'holds margin, discounts only late', bid: taktikV2Bot },
    { id: 'zufall-fix', name: 'Zufall-fix', style: 'seeded pseudo-random bids', bid: zufallFixBot },
    { id: 'sparsam', name: 'Sparsam', style: 'hoards capacity for rich orders', bid: sparsamBot },
  ];

  function botById(id) {
    for (var i = 0; i < BUILT_IN_BOTS.length; i++)
      if (BUILT_IN_BOTS[i].id === id) return BUILT_IN_BOTS[i];
    return BUILT_IN_BOTS[0];
  }

  global.BotArenaBots = { BUILT_IN_BOTS: BUILT_IN_BOTS, botById: botById };
})(window);
