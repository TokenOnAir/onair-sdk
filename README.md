# OnAir TypeScript SDK (`@ojapredict/sdk`)

TypeScript builder SDK for **OnAir** prediction markets (`tokenonair.com`):

- **Exact `bigint` FPMM market math** (`quoteBuy`, `quoteSell`, `getProbabilities`, `getQuotedPrices`, `computeFeeSplit`) matching on-chain 6-decimal USDT settlement
- **Builder attribution & earnings** (`encodeBuilderId`, `encodeSlipCode`, `decodeSlipCode`, `simulateMonthlyBuilderEarnings`)
- **`OjaPredictClient`** for quoting trades, encoding router/builder calldata, and generating shareable `PRED-` prediction slips
- **EIP-712 gasless order helpers** (`buildBuyOrderTypedData`, `buildSellOrderTypedData`)
- **Multi-rail USDT deposit/withdraw helpers** (`listCryptoDepositRails`, `getCryptoDepositInstruction`, `calculateCryptoRailFee`) for BEP-20, Base USDT0, Opera MiniPay, and TRC-20

## Install

Requires Node 18+ (or modern ESM bundler) and `viem` v2.

```bash
pnpm install
pnpm test
pnpm build
```

## Quick Example

```ts
import { OjaPredictClient, quoteBuy, USDT_SCALE } from "@ojapredict/sdk";

const client = new OjaPredictClient({
  builderSlug: "lagos-footy-bot",
  customFeeBps: 75,
});

const quote = quoteBuy({
  yesReserve: 1_000n * USDT_SCALE,
  noReserve: 1_000n * USDT_SCALE,
  isYes: true,
  collateralIn: 10n * USDT_SCALE,
  customFeeBps: 75n,
  hasActiveBuilder: true,
});

console.log({
  builderId: client.builderId,
  sharesOut: quote.sharesOut.toString(),
});
```

## Documentation

Full guides, interactive SDK playground, and machine-readable `llms.txt` index:

- Live docs: https://docs.tokenonair.com
- Docs repo: https://github.com/TokenOnAir/onair-docs
- `llms.txt`: https://docs.tokenonair.com/llms.txt and https://docs.tokenonair.com/llms-full.txt
