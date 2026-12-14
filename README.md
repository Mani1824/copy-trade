# Copy-trade replay

Replays top Solana memecoin wallets trade by trade to show what a copy trader would really make.

A wallet leaderboard shows what the wallet earned. A copier gets in later, at a worse price, and pays fees. This app replays each wallet's trades twice, once as the wallet traded and once as a copier would, then shows how much of the return survives. A slider sets how late you copy (0 seconds to 5 minutes).

Built for the Coingecko API x Superteam Long Tail hackathon, Analytics, Data & Media track.

## Run it

Requires Node 18 or newer. No packages to install.

```bash
cp .env.example .env        # then paste your CoinGecko API key into .env
npm start                   # http://localhost:3000
```

- With a key in `.env`, the app loads live Solana data.
- Without a key, it shows `data/snapshot.json` if present (run `npm run snapshot` once with a key to create it), otherwise clearly labelled sample data.
- `npm test` checks the replay engine against sample data.

Never commit `.env`. The key stays on the server and is never sent to the browser.

## How Coingecko API is used

All calls go to `https://pro-api.coingecko.com/api/v3` from `lib/coingecko.js`:

- `/onchain/networks/solana/trending_pools`: picks the memecoin pools to replay, with their liquidity.
- `/onchain/networks/solana/pools/{pool}/trades`: recent DEX trades with the wallet (`tx_from_address`), side, USD size and USD price. These give both each wallet's trades and the price series used to work out what a delayed copier would have paid.
- `/onchain/networks/solana/tokens/{token}/top_traders`: wallets Coingecko ranks as top traders get a "CoinGecko top trader" tag and are replayed first.

Pool liquidity (`reserve_in_usd`) feeds the price-impact estimate for the copier's trades.

## How Solana is used

The data is Solana DEX trading: every wallet is a Solana account, every trade a Solana swap. Wallet names link to Solscan. The app answers a Solana question: do on-chain memecoin wallets stay profitable when you copy them?

## How the replay works

For each wallet and token (`public/sim.js`):

1. **Wallet result:** buys add to the position and sells reduce it, valued at the wallet's own trade prices. Open positions are valued at the latest price. Sells of tokens bought before the data window are ignored, since a copier could not copy them either.
2. **Copier result:** each wallet buy is copied with a fixed dollar size at the first market price at or after `wallet time + delay`. Each sell mirrors the share of the position the wallet sold. Every copier trade pays slippage (your setting plus an estimate of price impact from pool liquidity), a percentage fee and a fixed priority fee.
3. **Return** is profit divided by money put in. **Kept** is the copier's return divided by the wallet's.

## Limits

- Trade history is the last 24 hours and at most 300 trades per pool, so each wallet has few trades.
- The wallet figure covers only trades inside that window and ignores the wallet's own fees.
- Price at your entry time comes from the next recorded trade in the pool, not from a quote.
- Price impact is an estimate from pool liquidity, not a simulated swap.
- Past wallet results do not predict future results. This is not financial advice.

Data by Coingecko API.
