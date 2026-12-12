import { describe, expect, it } from "vitest";
import { verifyTypedData } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  OjaPredictClient,
  buildBuyOrderTypedData,
  buildSellOrderTypedData,
  calculateCryptoRailFee,
  computeFeeSplit,
  decodeSlipCode,
  normalizeEvmAddress,
  sanitizeDisplayText,
  encodeBuilderId,
  encodeSlipCode,
  getCryptoDepositInstruction,
  getProbabilities,
  getQuotedPrices,
  listCryptoDepositRails,
  quoteBuy,
  quoteSell,
  simulateMonthlyBuilderEarnings,
} from "../src/index.js";

describe("@ojapredict/sdk (USDT Edition)", () => {
  it("computes exact 5-way inclusive fee split + LP anti-arb spread summing to totalFee", () => {
    const gross = 100_000_000n; // $100 USDT
    const split = computeFeeSplit(gross, 100n, true);

    expect(split.baseFee).toBe(1_800_000n);
    expect(split.customFee).toBe(1_000_000n);
    expect(split.lpSpread).toBe(500_000n);
    expect(split.totalFee).toBe(2_800_000n);
    expect(split.builderAmount).toBe(1_810_000n);
    expect(split.creatorAmount).toBe(220_000n);
    expect(split.lpAmount).toBe(500_000n);
    expect(split.oracleAmount).toBe(90_000n);
    expect(split.treasuryAmount).toBe(180_000n);

    expect(
      split.builderAmount +
        split.creatorAmount +
        split.lpAmount +
        split.oracleAmount +
        split.treasuryAmount
    ).toBe(split.totalFee);
  });

  it("quotes $1.01 minimum both-legs spread via getQuotedPrices and enforces spreadBps bounds", () => {
    const quoted = getQuotedPrices(1_000_000_000n, 1_000_000_000n);
    expect(quoted.yesMidE6).toBe(500_000n);
    expect(quoted.yesAskE6).toBe(505_000n);
    expect(quoted.yesBidE6).toBe(495_000n);
    expect(quoted.noAskE6).toBe(505_000n);
    expect(quoted.noBidE6).toBe(495_000n);
    expect(quoted.bothLegsAskE6).toBe(1_010_000n);
    expect(quoted.spreadCents).toBe(1);

    const wide = computeFeeSplit(100_000_000n, 0n, false, 150n);
    expect(wide.lpSpread).toBe(1_500_000n);
    expect(wide.baseFee).toBe(2_800_000n);

    expect(() => getQuotedPrices(1_000_000_000n, 1_000_000_000n, 49n)).toThrow();
    expect(() => getQuotedPrices(1_000_000_000n, 1_000_000_000n, 501n)).toThrow();
    expect(() => computeFeeSplit(100_000_000n, 0n, true, 49n)).toThrow();
    expect(() => computeFeeSplit(100_000_000n, 0n, true, 501n)).toThrow();
  });

  it("maintains k' >= k invariant on quoteBuy & quoteSell and prevents round-trip arbitrage", () => {
    const yesReserve = 1_000_000_000n;
    const noReserve = 1_000_000_000n;
    const initialK = yesReserve * noReserve;

    const initialProbs = getProbabilities(yesReserve, noReserve);
    expect(initialProbs.yesPriceE6).toBe(500_000n);
    expect(initialProbs.noPriceE6).toBe(500_000n);

    const collateralIn = 50_000_000n; // $50 USDT
    const buyRes = quoteBuy({
      yesReserve,
      noReserve,
      isYes: true,
      collateralIn,
      customFeeBps: 75n,
      hasActiveBuilder: true,
    });

    expect(buyRes.newYesReserve * buyRes.newNoReserve).toBeGreaterThanOrEqual(initialK);
    expect(buyRes.yesPriceAfterE6).toBeGreaterThan(500_000n);

    const sellRes = quoteSell({
      yesReserve: buyRes.newYesReserve,
      noReserve: buyRes.newNoReserve,
      isYes: true,
      sharesIn: buyRes.sharesOut,
      customFeeBps: 75n,
      hasActiveBuilder: true,
    });

    expect(sellRes.newYesReserve * sellRes.newNoReserve).toBeGreaterThanOrEqual(
      buyRes.newYesReserve * buyRes.newNoReserve
    );
    expect(sellRes.netCollateralOut).toBeLessThan(collateralIn);
  });

  it("deterministically encodes builderId and round-trips shareable PRED- slip codes", () => {
    const id1 = encodeBuilderId("Lagos-Footy-Bot");
    const id2 = encodeBuilderId("  lagos-footy-bot ");
    expect(id1).toBe(id2);
    expect(id1.startsWith("0x")).toBe(true);
    expect(id1.length).toBe(66);

    const code = encodeSlipCode({
      marketId: "cbn-mpc-feb-2027",
      side: "NO",
      amountUsdt: 12.5,
      builderSlug: "lagos-footy-bot",
      tipsterNote: "CBN hold rate at 23% — Naira stability first",
    });

    expect(code.startsWith("PRED-")).toBe(true);
    const decoded = decodeSlipCode(code);
    expect(decoded).toEqual({
      marketId: "cbn-mpc-feb-2027",
      side: "NO",
      amountUsdt: 12.5,
      builderSlug: "lagos-footy-bot",
      tipsterNote: "CBN hold rate at 23% — Naira stability first",
    });
    expect(decodeSlipCode("INVALID-123")).toBeNull();
  });

  it("rejects hostile slip codes and spoofed text", () => {
    const forge = (obj: unknown) =>
      "PRED-" + Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
    const base = { m: "cbn-mpc-feb-2027", s: "Y", a: 5, b: "lagos-footy-bot" };
    expect(decodeSlipCode(forge(base))).not.toBeNull();
    expect(decodeSlipCode(forge({ ...base, a: 1e9 }))).toBeNull();
    expect(decodeSlipCode(forge({ ...base, a: -1 }))).toBeNull();
    expect(decodeSlipCode(forge({ ...base, b: "<script>" }))).toBeNull();
    expect(decodeSlipCode(forge({ ...base, m: "../../etc" }))).toBeNull();
    expect(decodeSlipCode(forge([1, 2]))).toBeNull();
    expect(decodeSlipCode("PRED-" + "A".repeat(2000))).toBeNull();
    const spoof = decodeSlipCode(forge({ ...base, n: "safe\u202Etxt.exe\u0000" }));
    expect(spoof?.tipsterNote).toBe("safetxt.exe");
    expect(sanitizeDisplayText("a\u200Bb")).toBe("ab");
    expect(normalizeEvmAddress("0x70997970c51812dc3a010c7d01b50e0d17dc79c8")).toBe(
      "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"
    );
    expect(normalizeEvmAddress("0x70997970C51812dc3A010C7d01b50e0d17dc79c8")).toBeNull();
    expect(normalizeEvmAddress("0x123")).toBeNull();
  });

  it("quotes crypto deposit rails, per-rail fees & guardrails, and builder earnings", () => {
    const rails = listCryptoDepositRails();
    expect(rails.map((r) => r.rail)).toEqual(["bep20", "base-usdt0", "minipay", "trc20"]);

    const bep20 = rails.find((r) => r.rail === "bep20")!;
    const base = rails.find((r) => r.rail === "base-usdt0")!;
    const trc = getCryptoDepositInstruction("trc20", "0x1234567890abcdef1234567890abcdef12345678");

    expect(bep20.minDepositUsd).toBe(2);
    expect(bep20.minWithdrawUsd).toBe(2);
    expect(bep20.estimatedFeeUsd).toBe(0.05);
    expect(base.minDepositUsd).toBe(1);
    expect(base.minWithdrawUsd).toBe(1);
    expect(base.estimatedFeeUsd).toBe(0.01);

    expect(trc.depositAddress.startsWith("T")).toBe(true);
    expect(trc.minDepositUsd).toBe(15);
    expect(trc.minWithdrawUsd).toBe(15);
    expect(trc.estimatedFeeUsd).toBe(1.5);
    expect(trc.feeWaiverAboveUsd).toBe(250);

    expect(calculateCryptoRailFee("trc20", 100, "deposit")).toBe(1.5);
    expect(calculateCryptoRailFee("trc20", 250, "deposit")).toBe(0);
    expect(calculateCryptoRailFee("trc20", 250, "withdraw")).toBe(1.5);
    expect(calculateCryptoRailFee("bep20", 10, "deposit")).toBe(0.05);
    expect(calculateCryptoRailFee("base-usdt0", 10, "deposit")).toBe(0.01);

    const earnings = simulateMonthlyBuilderEarnings({
      monthlyVolumeUsd: 250_000,
      customFeeBps: 75,
      creatorMarketsVolumeUsd: 100_000,
      lpTvlUsd: 20_000,
      yieldApyPct: 5,
      oracleResolutionsPerMonth: 4,
      ngnPerUsd: 1550,
    });

    expect(earnings.totalMonthlyUsd).toBeCloseTo(4260, 2);
    expect(earnings.totalMonthlyNgn).toBeCloseTo(4260 * 1550, 0);
  });

  it("encodes calldata cleanly from OjaPredictClient", () => {
    const client = new OjaPredictClient({
      builderSlug: "yaba-dev",
      customFeeBps: 100,
      contracts: {
        predictionRouter: "0x1111111111111111111111111111111111111111",
        builderRegistry: "0x2222222222222222222222222222222222222222",
        feeDistributor: "0x3333333333333333333333333333333333333333",
      },
    });

    const buyTx = client.encodeBuyTx({
      market: "0x4444444444444444444444444444444444444444",
      isYes: true,
      collateralIn: 5_000_000n,
      minSharesOut: 4_500_000n,
    });
    expect(buyTx.to).toBe("0x1111111111111111111111111111111111111111");
    expect(buyTx.data.startsWith("0x")).toBe(true);
    expect(client.generateSdkSnippet()).toContain("USDT");
  });

  it("builds valid EIP-712 gasless buy/sell orders for Base Sepolia and BSC Testnet", async () => {
    const signer = privateKeyToAccount(
      "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
    );
    const router = "0x1111111111111111111111111111111111111111" as const;
    const market = "0x4444444444444444444444444444444444444444" as const;

    const baseClient = new OjaPredictClient({
      builderSlug: "lagos-footy-bot",
      chainId: 84532, // Base Sepolia
      contracts: { predictionRouter: router },
    });

    const typedBuy = baseClient.buildGaslessBuyTypedData({
      trader: signer.address,
      market,
      isYes: true,
      collateralIn: 10_000_000n,
      minSharesOut: 9_000_000n,
      maxRelayerFee: 10_000n,
      nonce: 0n,
      deadline: 1_900_000_000n,
    });

    const buySig = await signer.signTypedData(typedBuy);
    const buyOk = await verifyTypedData({
      address: signer.address,
      ...typedBuy,
      signature: buySig,
    });
    expect(buyOk).toBe(true);

    const relayedBuyTx = baseClient.encodeBuyWithSigTx({
      order: typedBuy.message,
      relayerFee: 5_000n,
      feeRecipient: "0x2222222222222222222222222222222222222222",
      signature: buySig,
    });
    expect(relayedBuyTx.to).toBe(router);
    expect(relayedBuyTx.data.startsWith("0x")).toBe(true);

    // 18-decimal BSC Testnet typed SellOrder
    const typedSell = buildSellOrderTypedData({
      chainId: 97,
      routerAddress: router,
      order: {
        trader: signer.address,
        market,
        isYes: true,
        sharesIn: 5_000_000_000_000_000_000n,
        minCollateralOut: 4_500_000_000_000_000_000n,
        builderId: encodeBuilderId("lagos-footy-bot"),
        maxRelayerFee: 10_000_000_000_000_000n,
        nonce: 1n,
        deadline: 1_900_000_000n,
      },
    });
    const sellSig = await signer.signTypedData(typedSell);
    const sellOk = await verifyTypedData({
      address: signer.address,
      ...typedSell,
      signature: sellSig,
    });
    expect(sellOk).toBe(true);

    const rawBuyCheck = buildBuyOrderTypedData({
      chainId: 97,
      routerAddress: router,
      order: typedBuy.message,
    });
    expect(rawBuyCheck.domain.chainId).toBe(97);
  });
});
