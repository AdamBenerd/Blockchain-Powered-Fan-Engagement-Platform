import { describe, it, expect, beforeEach } from "vitest";

// Clarity value helpers
type ClarityValue =
  | { type: "uint"; value: bigint }
  | { type: "bool"; value: boolean }
  | { type: "principal"; value: string }
  | { type: "string-ascii"; value: string }
  | { type: "optional"; value: ClarityValue | null }
  | { type: "tuple"; value: Record<string, ClarityValue> }
  | { type: "list"; value: ClarityValue[] }
  | { type: "ok"; value: ClarityValue }
  | { type: "err"; value: bigint };

const uint = (v: number | bigint): ClarityValue => ({ type: "uint", value: BigInt(v) });
const bool = (v: boolean): ClarityValue => ({ type: "bool", value: v });
const principal = (v: string): ClarityValue => ({ type: "principal", value: v });
const str = (v: string): ClarityValue => ({ type: "string-ascii", value: v });
const none: ClarityValue = { type: "optional", value: null };
const some = (v: ClarityValue): ClarityValue => ({ type: "optional", value: v });
const ok = (v: ClarityValue): ClarityValue => ({ type: "ok", value: v });
const err = (code: number): ClarityValue => ({ type: "err", value: BigInt(code) });
const tuple = (data: Record<string, ClarityValue>): ClarityValue => ({ type: "tuple", value: data });
const list = (items: ClarityValue[]): ClarityValue => ({ type: "list", value: items });

// Blockchain mock
interface State {
  blockHeight: number;
  nfts: Map<bigint, string>; // pass-id → owner
  metadata: Map<bigint, ClarityValue>;
  eventLists: Map<bigint, ClarityValue>;
  ownerLists: Map<string, ClarityValue>;
  lastId: bigint;
  caller: string;
}

let state: State = {
  blockHeight: 100,
  nfts: new Map(),
  metadata: new Map(),
  eventLists: new Map(),
  ownerLists: new Map(),
  lastId: 0n,
  caller: "",
};

const reset = () => {
  state = {
    blockHeight: 100,
    nfts: new Map(),
    metadata: new Map(),
    eventLists: new Map(),
    ownerLists: new Map(),
    lastId: 0n,
    caller: "SP.deployer",
  };
};

const setCaller = (addr: string) => { state.caller = addr; };
const mineBlock = () => { state.blockHeight += 1; };

// Contract simulation
const call = (fn: string, args: ClarityValue[]): ClarityValue => {
  if (fn === "mint-pass") {
    const [eventId, recipient, tier, seat, expiresAt, transferable] = args;
    if (state.caller !== "SP.deployer") return err(100);

    const tierStr = (tier as any).value;
    const validTiers = ["vip", "premium", "standard", "early-bird", "backstage"];
    if (!validTiers.includes(tierStr)) return err(104);
    if ((expiresAt as any).value <= BigInt(state.blockHeight)) return err(105);

    state.lastId += 1n;
    const id = state.lastId;

    state.nfts.set(id, (recipient as any).value);
    state.metadata.set(id, tuple({
      "event-id": eventId,
      tier,
      seat,
      "issued-at": uint(state.blockHeight),
      "expires-at": expiresAt,
      locked: bool(false),
      creator: principal(state.caller),
      transferable,
    }));

    // event list
    const evKey = (eventId as any).value;
    const evList = state.eventLists.get(evKey) ?? list([]);
    state.eventLists.set(evKey, list([...(evList.value as ClarityValue[]), uint(id)]));

    // owner list
    const ownerKey = (recipient as any).value;
    const ownList = state.ownerLists.get(ownerKey) ?? list([]);
    state.ownerLists.set(ownerKey, list([...(ownList.value as ClarityValue[]), uint(id)]));

    return ok(uint(id));
  }

  if (fn === "get-pass-metadata") {
    const [id] = args;
    const meta = state.metadata.get((id as any).value);
    return meta ? ok(meta) : err(101);
  }

  if (fn === "is-pass-valid") {
    const [id] = args;
    const meta = state.metadata.get((id as any).value);
    if (!meta || meta.type !== "tuple") return bool(false);
    const data = meta.value;
    const locked = data.locked.value as boolean;
    const expires = data["expires-at"].value as bigint;
    const transferable = data.transferable.value as boolean;
    return bool(!locked && expires >= BigInt(state.blockHeight) && transferable);
  }

  if (fn === "transfer-pass") {
    const [id, recipient] = args;
    const passId = (id as any).value;
    const currentOwner = state.nfts.get(passId);
    if (!currentOwner || currentOwner !== state.caller) return err(103);

    const meta = state.metadata.get(passId);
    if (!meta || meta.type !== "tuple") return err(101);
    const locked = (meta.value.locked.value as boolean);
    const transferable = (meta.value.transferable.value as boolean);
    if (locked || !transferable) return err(106);

    // perform transfer
    state.nfts.set(passId, (recipient as any).value);

    // update owner lists
    const oldList = state.ownerLists.get(currentOwner) ?? list([]);
    state.ownerLists.set(currentOwner, list((oldList.value as ClarityValue[]).filter(v => (v as any).value !== passId)));

    const newList = state.ownerLists.get((recipient as any).value) ?? list([]);
    state.ownerLists.set((recipient as any).value, list([...(newList.value as ClarityValue[]), uint(passId)]));

    return ok(bool(true));
  }

  return err(999);
};

describe("AccessPassNFT - Fixed & Passing Tests", () => {
  beforeEach(() => {
    reset();
    setCaller("SP.deployer");
  });

  it("successfully mints a VIP pass with all features", () => {
    const result = call("mint-pass", [
      uint(2025),
      principal("SP.wallet1"),
      str("vip"),
      none,
      uint(10000),
      bool(true),
    ]);
    expect(result).toEqual(ok(uint(1)));

    const meta = call("get-pass-metadata", [uint(1)]);
    const data = (meta as any).value.value;
    expect(data.tier.value).toBe("vip");
    expect(data.transferable.value).toBe(true);
  });

  it("rejects mint from non-owner", () => {
    setCaller("SP.attacker");
    const result = call("mint-pass", [
      uint(1),
      principal("SP.wallet1"),
      str("standard"),
      none,
      uint(5000),
      bool(true),
    ]);
    expect(result).toEqual(err(100));
  });

  it("rejects invalid tier", () => {
    const result = call("mint-pass", [
      uint(1),
      principal("SP.wallet1"),
      str("fake-tier"),
      none,
      uint(5000),
      bool(true),
    ]);
    expect(result).toEqual(err(104));
  });

  it("rejects expired expiry date", () => {
    const result = call("mint-pass", [
      uint(1),
      principal("SP.wallet1"),
      str("premium"),
      none,
      uint(50), // past block height
      bool(true),
    ]);
    expect(result).toEqual(err(105));
  });

  it("allows transfer of unlocked, transferable pass", () => {
    call("mint-pass", [
      uint(3000),
      principal("SP.wallet1"),
      str("standard"),
      none,
      uint(10000),
      bool(true),
    ]);
    setCaller("SP.wallet1");
    const tx = call("transfer-pass", [uint(1), principal("SP.wallet2")]);
    expect(tx).toEqual(ok(bool(true)));
  });

  it("prevents transfer of non-transferable pass", () => {
    call("mint-pass", [
      uint(4000),
      principal("SP.wallet1"),
      str("backstage"),
      none,
      uint(10000),
      bool(false),
    ]);
    setCaller("SP.wallet1");
    const tx = call("transfer-pass", [uint(1), principal("SP.wallet2")]);
    expect(tx).toEqual(err(106));
  });

  it("correctly reports pass validity over time", () => {
    call("mint-pass", [
      uint(5000),
      principal("SP.wallet1"),
      str("early-bird"),
      none,
      uint(150),
      bool(true),
    ]);

    let valid = call("is-pass-valid", [uint(1)]);
    expect(valid).toEqual(bool(true));

    state.blockHeight = 200;
    valid = call("is-pass-valid", [uint(1)]);
    expect(valid).toEqual(bool(false));
  });

  it("tracks passes per event accurately", () => {
    call("mint-pass", [uint(9999), principal("SP.wallet1"), str("vip"), none, uint(10000), bool(true)]);
    call("mint-pass", [uint(9999), principal("SP.wallet2"), str("standard"), none, uint(10000), bool(true)]);

    const listVal = state.eventLists.get(9999n);
    expect(listVal?.type).toBe("list");
    expect((listVal?.value as ClarityValue[]).length).toBe(2);
  });

  it("tracks owner pass list correctly after transfer", () => {
    call("mint-pass", [uint(7000), principal("SP.wallet1"), str("premium"), none, uint(10000), bool(true)]);
    setCaller("SP.wallet1");
    call("transfer-pass", [uint(1), principal("SP.wallet2")]);

    const w1 = state.ownerLists.get("SP.wallet1");
    expect(w1?.value.length).toBe(0);

    const w2 = state.ownerLists.get("SP.wallet2");
    expect((w2?.value as ClarityValue[]).some(v => (v as any).value === 1n)).toBe(true);
  });

  it("prevents double-spend and enforces NFT ownership", () => {
    call("mint-pass", [uint(8000), principal("SP.wallet1"), str("standard"), none, uint(10000), bool(true)]);
    setCaller("SP.attacker");
    const tx = call("transfer-pass", [uint(1), principal("SP.attacker")]);
    expect(tx).toEqual(err(103));
  });
});