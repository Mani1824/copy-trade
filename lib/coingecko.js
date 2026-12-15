// Live data from the CoinGecko onchain API (Analyst plan key, Solana network).
//   trending_pools      -> which memecoin pools to look at
//   pools/{pool}/trades -> recent DEX trades, with the wallet (tx_from_address) behind each
//   tokens/{t}/top_traders -> wallets CoinGecko ranks as top traders (used as a tag)
const BASE = 'https://pro-api.coingecko.com/api/v3';
const NET = 'solana';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function cg(path, key, retries = 3) {
  for (let i = 0; i <= retries; i++) {
    const res = await fetch(BASE + path, { headers: { accept: 'application/json', 'x-cg-pro-api-key': key } });
    if (res.status === 429) { await sleep(1500 * (i + 1)); continue; }
    if (!res.ok) {
      const body = (await res.text()).slice(0, 200);
      throw new Error(`CoinGecko ${res.status} on ${path.split('?')[0]}: ${body}`);
    }
    return res.json();
  }
  throw new Error('CoinGecko rate limit hit; try again in a minute.');
}

// Collects every string found under an "address" key, whatever the response shape is.
function findAddresses(node, out = new Set()) {
  if (Array.isArray(node)) node.forEach((n) => findAddresses(n, out));
  else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === 'address' && typeof v === 'string') out.add(v);
      else findAddresses(v, out);
    }
  }
  return out;
}

function parseTrade(a, baseAddr) {
  const bought = a.to_token_address === baseAddr;
  const sold = a.from_token_address === baseAddr;
  if (!bought && !sold) return null;
  const price = Number(bought ? a.price_to_in_usd : a.price_from_in_usd);
  const usd = Number(a.volume_in_usd);
  const ts = Math.floor(Date.parse(a.block_timestamp) / 1000);
  if (!(price > 0) || !(usd > 0) || !ts || !a.tx_from_address) return null;
  return { wallet: a.tx_from_address, ts, side: bought ? 'buy' : 'sell', usd, price, tx: a.tx_hash };
}

async function buildLive(key, opts = {}) {
  const maxPools = opts.maxPools || 5;
  const perPool = opts.walletsPerPool || 6;
  const warnings = [];
  const trending = await cg(`/onchain/networks/${NET}/trending_pools?include=base_token&duration=24h`, key);
  const pools = (trending.data || []).map((p) => {
    const a = p.attributes || {};
    const baseId = p.relationships && p.relationships.base_token && p.relationships.base_token.data && p.relationships.base_token.data.id;
    return {
      pool: a.address,
      symbol: String(a.name || '').split(' / ')[0].trim() || 'TOKEN',
      liquidityUsd: Number(a.reserve_in_usd) || 0,
      baseAddr: baseId ? baseId.replace(new RegExp('^' + NET + '_'), '') : null,
    };
  }).filter((p) => p.pool && p.baseAddr && p.liquidityUsd >= 10000).slice(0, maxPools);
  if (!pools.length) throw new Error('No usable trending Solana pools returned.');

  const tokens = [], runs = [];
  for (const p of pools) {
    let trades;
    try {
      const res = await cg(`/onchain/networks/${NET}/pools/${p.pool}/trades`, key);
      trades = (res.data || []).map((t) => parseTrade(t.attributes || {}, p.baseAddr)).filter(Boolean);
    } catch (e) { warnings.push(`${p.symbol}: ${e.message}`); continue; }
    if (trades.length < 10) { warnings.push(`${p.symbol}: only ${trades.length} usable trades, skipped.`); continue; }
    trades.sort((a, b) => a.ts - b.ts);

    const prices = trades.map((t) => [t.ts, t.price]);
    tokens.push({ id: p.baseAddr, symbol: p.symbol, pool: p.pool, liquidityUsd: p.liquidityUsd, prices });

    let top = new Set();
    try { top = findAddresses(await cg(`/onchain/networks/${NET}/tokens/${p.baseAddr}/top_traders`, key)); }
    catch (e) { warnings.push(`${p.symbol} top traders: ${e.message}`); }

    const groups = new Map();
    for (const t of trades) {
      if (!groups.has(t.wallet)) groups.set(t.wallet, []);
      groups.get(t.wallet).push(t);
    }
    const candidates = [...groups.entries()]
      .filter(([, ts]) => ts.some((t) => t.side === 'buy') && ts.some((t) => t.side === 'sell'))
      .map(([wallet, ts]) => ({ wallet, ts, vol: ts.reduce((s, t) => s + t.usd, 0), isTop: top.has(wallet) }))
      .sort((a, b) => (b.isTop - a.isTop) || (b.vol - a.vol))
      .slice(0, perPool);
    for (const c of candidates) {
      runs.push({
        wallet: c.wallet,
        label: c.wallet.slice(0, 4) + '...' + c.wallet.slice(-4),
        tags: c.isTop ? ['CoinGecko top trader'] : ['most active'],
        token: p.baseAddr,
        trades: c.ts.map(({ ts, side, usd, price }) => ({ ts, side, usd, price })),
      });
    }
    await sleep(300);
  }
  if (!runs.length) throw new Error('No wallets with both a buy and a sell were found in the recent trades.');
  return { mode: 'live', generatedAt: new Date().toISOString(), tokens, runs, warnings };
}

module.exports = { buildLive };
