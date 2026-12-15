// Saves live data to data/snapshot.json so the app also runs for anyone without a key.
const fs = require('fs');
const path = require('path');
require('../lib/env').loadEnv();
const { buildLive } = require('../lib/coingecko');

const key = process.env.COINGECKO_API_KEY;
if (!key || key === 'your_key_here') { console.error('Set COINGECKO_API_KEY in .env first.'); process.exit(1); }
buildLive(key).then((d) => {
  fs.writeFileSync(path.join(__dirname, '..', 'data', 'snapshot.json'), JSON.stringify(d));
  console.log(`Saved ${d.runs.length} wallet runs across ${d.tokens.length} tokens.`);
  d.warnings.forEach((w) => console.warn('warning:', w));
}).catch((e) => { console.error(e.message); process.exit(1); });
