import { describe, expect, it } from "vitest";
import {
  decodeSlipCode,
  encodeBuilderId,
  encodeSlipCode,
  isValidBuilderSlug,
  normalizeEvmAddress,
  sanitizeDisplayText,
  walletFromHandle,
  walletHandle,
} from "../src/index.js";

describe("@tokenonair/sdk builder helpers", () => {
  it("deterministically encodes builderId and round-trips wallet handles and PRED- slip codes", () => {
    const id1 = encodeBuilderId("Lagos-Footy-Bot");
    const id2 = encodeBuilderId("  lagos-footy-bot ");
    expect(id1).toBe(id2);
    expect(id1.startsWith("0x")).toBe(true);
    expect(id1.length).toBe(66);

    const addr = "0x2222222222222222222222222222222222222222";
    const handle = walletHandle(addr);
    expect(isValidBuilderSlug(handle)).toBe(true);
    expect(walletFromHandle(handle)).toBe(addr);
    expect(walletFromHandle("lagos-footy-bot")).toBeNull();
    expect(encodeBuilderId(handle)).toBe(
      "0x0000000000000000000000002222222222222222222222222222222222222222"
    );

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

  it("rejects hostile slip codes, invalid slugs, and spoofed text", () => {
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

    expect(isValidBuilderSlug("lagos-footy-bot")).toBe(true);
    expect(isValidBuilderSlug("ab")).toBe(false);
    expect(isValidBuilderSlug("a--b")).toBe(false);
    expect(isValidBuilderSlug("-abc")).toBe(false);
    expect(isValidBuilderSlug("Abc")).toBe(false);

    expect(normalizeEvmAddress("0x70997970c51812dc3a010c7d01b50e0d17dc79c8")).toBe(
      "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"
    );
    expect(normalizeEvmAddress("0x70997970C51812dc3A010C7d01b50e0d17dc79c8")).toBeNull();
    expect(normalizeEvmAddress("0x123")).toBeNull();
  });
});
