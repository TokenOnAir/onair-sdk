import { describe, expect, it } from "vitest";
import { decodeFunctionData } from "viem";
import {
  HOUSE_VAULT_ABI,
  POOL_MARKET_ABI,
  VAULT_FEE_SHARE_BPS,
  encodePoolBuy,
  encodeVaultCancelRedeem,
  encodeVaultClaimRedeem,
  encodeVaultDeposit,
  encodeVaultRequestRedeem,
  maxMakerLossBps,
  poolChanceYesBps,
  quotePoolBuy,
  quotePoolSell,
  withSlippage,
} from "../src/index.js";

const E18 = 10n ** 18n;
// A $1,000 pot opened at 50/50, as the contract sets it up.
const half = 707106781186547524400n;
const open = { pot: 1000n * E18, yesShares: half, noShares: half, feeBps: 350 };

describe("pool market quotes", () => {
  it("moves the chance up for the side bought and keeps every share worth at least 1", () => {
    const q = quotePoolBuy(open, true, 100n * E18);
    expect(q.fee).toBe(35n * 10n ** 17n);
    expect(q.chanceYesBps).toBeGreaterThan(5000);
    expect(q.payoutIfWins).toBeGreaterThanOrEqual(q.shares);
    expect(poolChanceYesBps(half, half)).toBe(5000);
  });

  it("never returns more than was paid on an instant round trip", () => {
    const amount = 250n * E18;
    for (const isYes of [true, false]) {
      const b = quotePoolBuy(open, isYes, amount);
      const after = {
        ...open,
        pot: open.pot + amount - b.fee,
        yesShares: open.yesShares + (isYes ? b.shares : 0n),
        noShares: open.noShares + (isYes ? 0n : b.shares),
      };
      const s = quotePoolSell(after, isYes, b.shares);
      expect(s.amountOut).toBeLessThan(amount);
      expect(s.amountOut).toBeGreaterThan((amount * 92n) / 100n);
    }
  });

  it("encodes a buy with the slippage floor and no tipster by default", () => {
    const tx = encodePoolBuy({
      market: "0x0000000000000000000000000000000000000001",
      isYes: false,
      amountIn: 5n * E18,
      minShares: withSlippage(1000n, 100),
    });
    const { functionName, args } = decodeFunctionData({ abi: POOL_MARKET_ABI, data: tx.data });
    expect(functionName).toBe("buy");
    expect(args).toEqual([false, 5n * E18, 990n, `0x${"0".repeat(64)}`]);
  });

  it("states the market maker's maximum loss", () => {
    expect(maxMakerLossBps(5000)).toBe(2929);
    expect(maxMakerLossBps(2000)).toBe(maxMakerLossBps(8000));
  });

  it("encodes house vault deposits and async redemptions", () => {
    const vault = "0x0000000000000000000000000000000000000002" as const;
    const lp = "0x0000000000000000000000000000000000000003" as const;
    expect(VAULT_FEE_SHARE_BPS).toBe(3500);
    expect(decodeFunctionData({ abi: HOUSE_VAULT_ABI, data: encodeVaultDeposit({ vault, assets: 50n * E18, receiver: lp }).data })).toEqual({
      functionName: "deposit",
      args: [50n * E18, lp],
    });
    expect(decodeFunctionData({ abi: HOUSE_VAULT_ABI, data: encodeVaultRequestRedeem({ vault, shares: 10n * E18 }).data })).toEqual({
      functionName: "requestRedeem",
      args: [10n * E18],
    });
    expect(decodeFunctionData({ abi: HOUSE_VAULT_ABI, data: encodeVaultClaimRedeem({ vault, receiver: lp, minAssetsOut: 49n * E18 }).data })).toEqual({
      functionName: "claimRedeem",
      args: [lp, 49n * E18],
    });
    expect(decodeFunctionData({ abi: HOUSE_VAULT_ABI, data: encodeVaultCancelRedeem(vault).data })).toEqual({
      functionName: "cancelRedeem",
      args: undefined,
    });
  });
});

describe("tipsters without sign-up", () => {
  it("turns a wallet into a handle and back, and into the ID the contracts pay directly", async () => {
    const { encodeBuilderId, isValidBuilderSlug, walletFromHandle, walletHandle } = await import("../src/builder.js");
    for (const a of ["0x230d48CbC670Ad9dA39745e182a4c39Fdc81E1C9", "0x0000000000000000000000000000000000000001", "0xffffffffffffffffffffffffffffffffffffffff"]) {
      const handle = walletHandle(a);
      expect(isValidBuilderSlug(handle)).toBe(true);
      expect(walletFromHandle(handle)?.toLowerCase()).toBe(a.toLowerCase());
      expect(encodeBuilderId(handle)).toBe(`0x${"0".repeat(24)}${a.slice(2).toLowerCase()}`);
    }
    for (const other of ["lagos-footy", "w".repeat(32), `w${"z".repeat(31)}`, `w${"0".repeat(31)}`, "warri-tips"]) expect(walletFromHandle(other)).toBe(null);
    expect(encodeBuilderId("warri-tips")).toMatch(/^0x(?!0{24})/);
  });
});
