# OnAir SDK (`@tokenonair/sdk`)

Bring [OnAir](https://app.tokenonair.com) prediction markets to your own app, bot or site, and earn from the trades you send.

- **Pool markets on BNB Chain**: exact quotes and ready-to-send transactions for buying, selling and collecting
- **Tipster credit**: add your handle to a trade and earn 45% of the trading fee ($0.81 for every $100 traded) once you are approved
- **Slip codes**: share a pick as a short code or link
- **Contract ABIs** for viem

The SDK makes no network calls and holds no keys. It runs in browsers and in Node 18 or newer. Its one dependency is `viem` v2.

> OnAir is a test version on BNB Chain testnet (chain ID 97) with free test USDT. No real money is used. The contract addresses will be listed in the [docs](https://docs.tokenonair.com/docs/developers) when they are live there.

## Install

The package is not on npm yet. Build it from this repository:

```bash
pnpm install
pnpm test
pnpm build
```

## Buy in a pool market

```ts
import { encodeBuilderId, encodePoolBuy, quotePoolBuy, withSlippage } from "@tokenonair/sdk";

// Read these four numbers from the market with POOL_MARKET_ABI.
const pool = {
  pot: 150n * 10n ** 18n,
  yesShares: 106_066_017_177_982_128_660n,
  noShares: 106_066_017_177_982_128_660n,
  feeBps: 180,
};

const amountIn = 5n * 10n ** 18n; // 5 USDT, 18 decimals on BNB Chain
const quote = quotePoolBuy(pool, true, amountIn);

quote.payoutIfWins; // 9_380_887_523_283_811_027n, about 9.38 USDT if Yes wins
quote.chanceYesBps; // 5311, Yes moves from 50% to 53%

// The user approves amountIn of USDT for the market, then sends this from their own wallet.
const tx = encodePoolBuy({
  market: "0x4444444444444444444444444444444444444444", // example address
  isYes: true,
  amountIn,
  minShares: withSlippage(quote.shares), // refuses a price more than 2% worse
  tipsterId: encodeBuilderId("lagos-footy"), // your handle
});
```

The payout is an estimate. It changes as other people trade, until the market closes.

| Function | Use |
| --- | --- |
| `quotePoolBuy`, `quotePoolSell` | Price a trade |
| `withSlippage` | The lowest amount to accept |
| `encodePoolBuy`, `encodePoolSell` | Build a trade |
| `encodePoolClaim` | Collect a win or a refund |
| `encodePoolClaimFees` | Collect your fees |
| `encodePoolOpen`, `maxMakerLossBps` | Fund a market, if you are its market maker |

## Get approved to earn

Any handle can be added to a trade, but only approved handles earn. Apply on the **Earn** tab at [app.tokenonair.com](https://app.tokenonair.com).

## Older order-book API

`OnAirClient`, `quoteBuy`, `quoteSell` and the EIP-712 order helpers belong to the older order-book API. They use 6-decimal amounts and stay exported for existing code. Use pool markets for new work.

## Documentation

- Docs and playground: https://docs.tokenonair.com
- Plain text for AI tools: https://docs.tokenonair.com/llms.txt

Author: RSA. Licence: MIT.
