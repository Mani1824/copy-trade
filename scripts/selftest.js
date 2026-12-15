// Sanity checks for the replay engine, using sample data. Run: npm test
const assert = require('assert');
const { simulate, sweep } = require('../public/sim.js');
const { buildSample } = require('../lib/sample.js');

const data = buildSample(1_800_000_000);
const p = { delaySec: 0, copyUsd: 100, slipBps: 0, feeBps: 0, priorityUsd: 0, };
const free = simulate(data, p).total;
assert(free.wRoi > 0, 'sample wallets should be profitable in total');
assert(Math.abs(free.cRoi - free.wRoi) < free.wRoi * 0.35, 'with no delay and no costs the copier should be close to the wallet');

const real = { delaySec: 30, copyUsd: 100, slipBps: 100, feeBps: 100, priorityUsd: 0.5 };
const s = sweep(data, real, [0, 15, 60, 300], 'SAMPLE-A');
console.log(s.map((r) => `${r.delay}s: wallet ${(r.w * 100).toFixed(0)}%  copier ${(r.c * 100).toFixed(0)}%`).join('\n'));
assert(s[0].c > s[3].c, 'copier return should shrink as the delay grows');
assert(s[3].c < s[3].w, 'copier should earn less than the wallet');
console.log('selftest passed');
