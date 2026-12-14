// Deterministic SAMPLE data so the app runs without an API key. It is clearly labelled
// as sample data in the UI and is never presented as real market data.
const { priceAt } = require('../public/sim.js');

function rng(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ARCHETYPES = [
  { id: 'A', tags: ['early buyer'], buys: [-25, 20], sells: [540, 590] },
  { id: 'B', tags: ['momentum'], buys: [120, 260], sells: [640, 760] },
  { id: 'C', tags: ['dip buyer'], buys: [1400, 1800], sells: [3000, 3400] },
  { id: 'D', tags: ['late entry'], buys: [520, 700], sells: [2800] },
  { id: 'E', tags: ['scalper'], buys: [30, 90, 150, 210], sells: [100, 170, 260, 330] },
];

function makeToken(symbol, seed, now) {
  const r = rng(seed);
  const span = 6 * 3600, step = 5, start = now - span;
  const pumpAt = Math.round(start + span * (0.25 + r() * 0.2));
  const peak = 4 + r() * 6;
  let price = 0.00002 * (1 + r());
  const prices = [];
  for (let t = start; t <= now; t += step) {
    const x = t - pumpAt;
    let drift = 0;
    if (x >= 0 && x < 600) drift = Math.log(peak) / (600 / step);
    else if (x >= 600 && x < 3000) drift = -Math.log(peak * 0.7) / (2400 / step);
    const noise = (r() - 0.5) * (x >= 0 && x < 3000 ? 0.06 : 0.015);
    price *= Math.exp(drift + noise);
    prices.push([t, price]);
  }
  return { id: 'sample-' + symbol, symbol, pool: null, liquidityUsd: Math.round(40000 + r() * 80000), prices, pumpAt };
}

function buildSample(now = Math.floor(Date.now() / 1000)) {
  const tokens = ['PEPEJR', 'WIFHAT', 'BONKY'].map((s, i) => makeToken(s, 11 + i * 7, now));
  const r = rng(99);
  const runs = [];
  for (const tok of tokens) {
    for (const a of ARCHETYPES) {
      const trades = [];
      const add = (rel, side) => {
        const ts = Math.round(tok.pumpAt + rel + (r() - 0.5) * 20);
        const price = priceAt(tok.prices, ts) * (1 + (r() - 0.5) * 0.01);
        trades.push({ ts, side, usd: Math.round(800 + r() * 5200), price });
      };
      a.buys.forEach((t) => add(t, 'buy'));
      a.sells.forEach((t) => add(t, 'sell'));
      runs.push({ wallet: 'SAMPLE-' + a.id, label: 'Sample wallet ' + a.id, tags: a.tags, token: tok.id, trades });
    }
  }
  return { mode: 'sample', generatedAt: new Date(now * 1000).toISOString(), tokens, runs, warnings: [] };
}

module.exports = { buildSample };
