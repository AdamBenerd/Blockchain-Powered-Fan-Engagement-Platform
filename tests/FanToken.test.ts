import { describe, it, expect, beforeEach } from "vitest";
import { Cl } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_PAUSED = 101;
const ERR_INVALID_AMOUNT = 102;
const ERR_INSUFFICIENT_BALANCE = 103;
const ERR_INVALID_RECIPIENT = 104;
const ERR_TRANSFER_LIMIT_EXCEEDED = 105;
const ERR_BURN_DISABLED = 106;
const ERR_BLACKLISTED = 107;
const ERR_INVALID_FEE = 108;

interface FanTokenState {
  admin: string;
  paused: boolean;
  burnEnabled: boolean;
  maxTransferLimit: number;
  transferFee: number;
  feeCollector: string;
  balances: Map<string, number>;
  allowances: Map<string, number>;
  blacklisted: Map<string, boolean>;
  totalSupply: number;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class FanTokenMock {
  state: FanTokenState;
  caller: string;

  constructor() {
    this.state = {
      admin: "ST1TEST",
      paused: false,
      burnEnabled: false,
      maxTransferLimit: 1000000,
      transferFee: 100,
      feeCollector: "ST1TEST",
      balances: new Map(),
      allowances: new Map(),
      blacklisted: new Map(),
      totalSupply: 0,
    };
    this.caller = "ST1TEST";
  }

  reset(): void {
    this.state = {
      admin: "ST1TEST",
      paused: false,
      burnEnabled: false,
      maxTransferLimit: 1000000,
      transferFee: 100,
      feeCollector: "ST1TEST",
      balances: new Map(),
      allowances: new Map(),
      blacklisted: new Map(),
      totalSupply: 0,
    };
    this.caller = "ST1TEST";
  }

  getBalance(account: string): Result<number> {
    return { ok: true, value: this.state.balances.get(account) || 0 };
  }

  getTotalSupply(): Result<number> {
    return { ok: true, value: this.state.totalSupply };
  }

  getName(): Result<string> {
    return { ok: true, value: "FanToken" };
  }

  getSymbol(): Result<string> {
    return { ok: true, value: "FAN" };
  }

  getDecimals(): Result<number> {
    return { ok: true, value: 6 };
  }

  getTokenUri(): Result<null> {
    return { ok: true, value: null };
  }

  getAllowance(owner: string, spender: string): Result<number> {
    return { ok: true, value: this.state.allowances.get(`${owner}:${spender}`) || 0 };
  }

  isPaused(): Result<boolean> {
    return { ok: true, value: this.state.paused };
  }

  getTransferFee(): Result<number> {
    return { ok: true, value: this.state.transferFee };
  }

  isBlacklisted(account: string): Result<boolean> {
    return { ok: true, value: this.state.blacklisted.get(account) || false };
  }

  setAdmin(newAdmin: string): Result<boolean> {
    if (this.caller !== this.state.admin) {
      return { ok: false, value: false };
    }
    this.state.admin = newAdmin;
    return { ok: true, value: true };
  }

  setPaused(state: boolean): Result<boolean> {
    if (this.caller !== this.state.admin) {
      return { ok: false, value: false };
    }
    this.state.paused = state;
    return { ok: true, value: true };
  }

  setBurnEnabled(enabled: boolean): Result<boolean> {
    if (this.caller !== this.state.admin) {
      return { ok: false, value: false };
    }
    this.state.burnEnabled = enabled;
    return { ok: true, value: true };
  }

  setTransferFee(fee: number): Result<boolean> {
    if (this.caller !== this.state.admin) {
      return { ok: false, value: false };
    }
    if (fee > 10000) {
      return { ok: false, value: false };
    }
    this.state.transferFee = fee;
    return { ok: true, value: true };
  }

  setFeeCollector(collector: string): Result<boolean> {
    if (this.caller !== this.state.admin) {
      return { ok: false, value: false };
    }
    if (collector === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: false };
    }
    this.state.feeCollector = collector;
    return { ok: true, value: true };
  }

  setMaxTransferLimit(limit: number): Result<boolean> {
    if (this.caller !== this.state.admin) {
      return { ok: false, value: false };
    }
    if (limit <= 0) {
      return { ok: false, value: false };
    }
    this.state.maxTransferLimit = limit;
    return { ok: true, value: true };
  }

  blacklistAccount(account: string): Result<boolean> {
    if (this.caller !== this.state.admin) {
      return { ok: false, value: false };
    }
    if (account === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: false };
    }
    this.state.blacklisted.set(account, true);
    return { ok: true, value: true };
  }

  unblacklistAccount(account: string): Result<boolean> {
    if (this.caller !== this.state.admin) {
      return { ok: false, value: false };
    }
    this.state.blacklisted.delete(account);
    return { ok: true, value: true };
  }

  approve(spender: string, amount: number): Result<boolean> {
    if (this.state.paused) {
      return { ok: false, value: false };
    }
    if (amount <= 0) {
      return { ok: false, value: false };
    }
    if (spender === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: false };
    }
    if (this.state.blacklisted.get(this.caller) || this.state.blacklisted.get(spender)) {
      return { ok: false, value: false };
    }
    this.state.allowances.set(`${this.caller}:${spender}`, amount);
    return { ok: true, value: true };
  }

  transfer(amount: number, sender: string, recipient: string): Result<boolean> {
    if (this.state.paused) {
      return { ok: false, value: false };
    }
    if (amount <= 0) {
      return { ok: false, value: false };
    }
    if (recipient === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: false };
    }
    if (amount > this.state.maxTransferLimit) {
      return { ok: false, value: false };
    }
    if (this.state.blacklisted.get(sender) || this.state.blacklisted.get(recipient)) {
      return { ok: false, value: false };
    }
    const senderBalance = this.state.balances.get(sender) || 0;
    if (senderBalance < amount) {
      return { ok: false, value: false };
    }
    const fee = this.state.transferFee;
    const totalDeduction = fee > 0 ? amount + fee : amount;
    if (senderBalance < totalDeduction) {
      return { ok: false, value: false };
    }
    this.state.balances.set(sender, senderBalance - totalDeduction);
    this.state.balances.set(recipient, (this.state.balances.get(recipient) || 0) + (amount - (fee > 0 ? fee : 0)));
    if (fee > 0) {
      this.state.balances.set(this.state.feeCollector, (this.state.balances.get(this.state.feeCollector) || 0) + fee);
    }
    return { ok: true, value: true };
  }

  transferFrom(amount: number, owner: string, spender: string, recipient: string): Result<boolean> {
    if (this.state.paused) {
      return { ok: false, value: false };
    }
    if (amount <= 0) {
      return { ok: false, value: false };
    }
    if (recipient === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: false };
    }
    if (amount > this.state.maxTransferLimit) {
      return { ok: false, value: false };
    }
    if (this.state.blacklisted.get(owner) || this.state.blacklisted.get(recipient)) {
      return { ok: false, value: false };
    }
    if (this.caller !== spender) {
      return { ok: false, value: false };
    }
    const allowance = this.state.allowances.get(`${owner}:${spender}`) || 0;
    if (allowance < amount) {
      return { ok: false, value: false };
    }
    const ownerBalance = this.state.balances.get(owner) || 0;
    if (ownerBalance < amount) {
      return { ok: false, value: false };
    }
    const fee = this.state.transferFee;
    const totalDeduction = fee > 0 ? amount + fee : amount;
    if (ownerBalance < totalDeduction) {
      return { ok: false, value: false };
    }
    this.state.allowances.set(`${owner}:${spender}`, allowance - amount);
    this.state.balances.set(owner, ownerBalance - totalDeduction);
    this.state.balances.set(recipient, (this.state.balances.get(recipient) || 0) + (amount - (fee > 0 ? fee : 0)));
    if (fee > 0) {
      this.state.balances.set(this.state.feeCollector, (this.state.balances.get(this.state.feeCollector) || 0) + fee);
    }
    return { ok: true, value: true };
  }

  mint(amount: number, recipient: string): Result<boolean> {
    if (this.caller !== this.state.admin) {
      return { ok: false, value: false };
    }
    if (amount <= 0) {
      return { ok: false, value: false };
    }
    if (recipient === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: false };
    }
    if (this.state.blacklisted.get(recipient)) {
      return { ok: false, value: false };
    }
    this.state.balances.set(recipient, (this.state.balances.get(recipient) || 0) + amount);
    this.state.totalSupply += amount;
    return { ok: true, value: true };
  }

  burn(amount: number, sender: string): Result<boolean> {
    if (!this.state.burnEnabled) {
      return { ok: false, value: false };
    }
    if (amount <= 0) {
      return { ok: false, value: false };
    }
    if (this.caller !== sender) {
      return { ok: false, value: false };
    }
    if (this.state.blacklisted.get(sender)) {
      return { ok: false, value: false };
    }
    const senderBalance = this.state.balances.get(sender) || 0;
    if (senderBalance < amount) {
      return { ok: false, value: false };
    }
    this.state.balances.set(sender, senderBalance - amount);
    this.state.totalSupply -= amount;
    return { ok: true, value: true };
  }
}

describe("FanToken", () => {
  let contract: FanTokenMock;

  beforeEach(() => {
    contract = new FanTokenMock();
    contract.reset();
  });

  it("mints tokens successfully", () => {
    const result = contract.mint(1000, "ST2USER");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.getBalance("ST2USER").value).toBe(1000);
    expect(contract.getTotalSupply().value).toBe(1000);
  });

  it("rejects mint by non-admin", () => {
    contract.caller = "ST2USER";
    const result = contract.mint(1000, "ST2USER");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("rejects transfer when paused", () => {
    contract.setPaused(true);
    const result = contract.transfer(1000, "ST1TEST", "ST2USER");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("rejects transfer-from by non-spender", () => {
    contract.mint(2000, "ST1TEST");
    contract.approve("ST3SPENDER", 1000);
    contract.caller = "ST4FAKE";
    const result = contract.transferFrom(1000, "ST1TEST", "ST3SPENDER", "ST2USER");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("burns tokens successfully", () => {
    contract.setBurnEnabled(true);
    contract.mint(1000, "ST1TEST");
    const result = contract.burn(500, "ST1TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.getBalance("ST1TEST").value).toBe(500);
    expect(contract.getTotalSupply().value).toBe(500);
  });

  it("rejects burn when disabled", () => {
    contract.mint(1000, "ST1TEST");
    const result = contract.burn(500, "ST1TEST");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("blacklists and prevents transfer", () => {
    contract.mint(2000, "ST1TEST");
    contract.blacklistAccount("ST2USER");
    const result = contract.transfer(1000, "ST1TEST", "ST2USER");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("unblacklists and allows transfer", () => {
    contract.mint(2000, "ST1TEST");
    contract.blacklistAccount("ST2USER");
    contract.unblacklistAccount("ST2USER");
    const result = contract.transfer(1000, "ST1TEST", "ST2USER");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
  });

  it("sets transfer fee successfully", () => {
    const result = contract.setTransferFee(200);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.getTransferFee().value).toBe(200);
  });

  it("rejects invalid transfer fee", () => {
    const result = contract.setTransferFee(10001);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("rejects transfer exceeding limit", () => {
    contract.mint(2000000, "ST1TEST");
    contract.setMaxTransferLimit(500);
    const result = contract.transfer(1000, "ST1TEST", "ST2USER");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("rejects invalid recipient", () => {
    contract.mint(1000, "ST1TEST");
    const result = contract.transfer(500, "ST1TEST", "SP000000000000000000002Q6VF78");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("parses token name with Clarity", () => {
    const name = Cl.stringAscii("FanToken");
    expect(name.value).toBe("FanToken");
  });

  it("parses token amount with Clarity", () => {
    const amount = Cl.uint(1000);
    expect(amount.value).toEqual(BigInt(1000));
  });
});