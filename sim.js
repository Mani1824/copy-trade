// Replay engine. Runs in the browser and in Node (selftest).
// A "run" is one wallet trading one token. We replay each run twice:
//   1. as the wallet actually traded it (the number a leaderboard shows)
//   2. as a copier would: later, at a worse price, and after fees.
(function (root) {
  // First price at or after time t (seconds). Series is [[ts, price], ...] sorted by ts.
  function priceAt(series, t) {
    if (!series.length) return NaN;
    if (t <= series[0][0]) return series[0][1];
    let lo = 0, hi = series.length - 1;
    if (t > series[hi][0]) return series[hi][1];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (series[mid][0] >= t) hi = mid; else lo = mid + 1;
    }
    return series[lo][1];
  }

  // The wallet's own result. Sells of tokens bought before our data window are ignored,
  // because a copier could not have copied them either.
  function walletResult(run, token) {
    const last = token.prices[token.prices.length - 1][1];
    let bal = 0, cash = 0, invested = 0;
    const steps = [];
    const trades = run.trades.slice().sort((a, b) => a.ts - b.ts);
    for (const tr of trades) {
      if (!(tr.price > 0) || !(tr.usd > 0)) continue;
      if (tr.side === 'buy') {
        bal += tr.usd / tr.price; cash -= tr.usd; invested += tr.usd;
        steps.push({ tr, frac: null });
      } else if (bal > 0) {
        const q = Math.min(bal, tr.usd / tr.price);
        steps.push({ tr, frac: q / bal });
        cash += q * tr.price; bal -= q;
      }
    }
    return { steps, invested, pnl: cash + bal * last };
  }

  // The copier mirrors each buy with a fixed dollar size and each sell with the same
  // fraction of its own position the wallet sold.
  function copierResult(steps, token, p) {
    const last = token.prices[token.prices.length - 1][1];
    const impactBps = Math.min((p.copyUsd / Math.max(token.liquidityUsd || 1, 1)) * 2 * 1e4, 2500);
    const slip = (p.slipBps + impactBps) / 1e4;
    let bal = 0, cash = 0, fees = 0, invested = 0;
    for (const s of steps) {
      const px = priceAt(token.prices, s.tr.ts + p.delaySec);
      if (!(px > 0)) continue;
      if (s.frac === null) {
        const fee = p.copyUsd * p.feeBps / 1e4 + p.priorityUsd;
        bal += (p.copyUsd - fee) / (px * (1 + slip));
        cash -= p.copyUsd; invested += p.copyUsd; fees += fee;
      } else if (bal > 0) {
        const q = bal * s.frac;
        const gross = q * px * (1 - slip);
        const fee = gross * p.feeBps / 1e4 + p.priorityUsd;
        cash += gross - fee; bal -= q; fees += fee;
      }
    }
    return { invested, fees, pnl: cash + bal * last };
  }

  const roi = (pnl, inv) => (inv > 0 ? pnl / inv : 0);

  // Replays every run. Optional `only` limits the result to one wallet address.
  function simulate(data, p, only) {
    const tokens = {};
    data.tokens.forEach((t) => { if (t.prices && t.prices.length) tokens[t.id] = t; });
    const byWallet = new Map();
    for (const run of data.runs) {
      if (only && run.wallet !== only) continue;
      const tok = tokens[run.token];
      if (!tok) continue;
      const w = walletResult(run, tok);
      if (!w.invested) continue;
      const c = copierResult(w.steps, tok, p);
      let row = byWallet.get(run.wallet);
      if (!row) {
        row = { address: run.wallet, label: run.label || run.wallet, tags: run.tags || [], tokens: [],
          wPnl: 0, wInv: 0, cPnl: 0, cInv: 0, fees: 0, trades: 0 };
        byWallet.set(run.wallet, row);
      }
      row.tokens.push(tok.symbol);
      row.wPnl += w.pnl; row.wInv += w.invested;
      row.cPnl += c.pnl; row.cInv += c.invested; row.fees += c.fees;
      row.trades += w.steps.length;
    }
    const rows = [...byWallet.values()].map((r) => {
      r.wRoi = roi(r.wPnl, r.wInv); r.cRoi = roi(r.cPnl, r.cInv);
      r.keep = r.wRoi > 0 ? r.cRoi / r.wRoi : null;
      return r;
    }).sort((a, b) => b.wRoi - a.wRoi);
    const t = rows.reduce((a, r) => ({ wPnl: a.wPnl + r.wPnl, wInv: a.wInv + r.wInv,
      cPnl: a.cPnl + r.cPnl, cInv: a.cInv + r.cInv, fees: a.fees + r.fees }),
      { wPnl: 0, wInv: 0, cPnl: 0, cInv: 0, fees: 0 });
    t.wRoi = roi(t.wPnl, t.wInv); t.cRoi = roi(t.cPnl, t.cInv);
    t.keep = t.wRoi > 0 ? t.cRoi / t.wRoi : null;
    return { rows, total: t };
  }

  function sweep(data, p, delays, only) {
    return delays.map((d) => {
      const { total } = simulate(data, Object.assign({}, p, { delaySec: d }), only);
      return { delay: d, w: total.wRoi, c: total.cRoi };
    });
  }

  const api = { priceAt, simulate, sweep };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Sim = api;
})(typeof window !== 'undefined' ? window : globalThis);
