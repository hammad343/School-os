// School OS — payroll probe (contract-verified math).
import { describe, it, expect } from "vitest";
import { payrollNet } from "@/lib/math";
import { computePayroll } from "./payroll-math";

describe("payroll net (contract)", () => {
  it("26000 - 2500 - 1000 = 22500", () => {
    expect(payrollNet(26000, 2500, 1000)).toBe(22500);
  });
  it("net never goes below 0", () => {
    expect(payrollNet(5000, 4000, 3000)).toBe(0);
  });
});

describe("computePayroll", () => {
  it("daily rate is floor(salary/30); absent deduction = days x daily rate", () => {
    const p = computePayroll(30000, 2, 0);
    expect(p.dailyRate).toBe(1000);
    expect(p.absentDeduction).toBe(2000);
    expect(p.netPay).toBe(28000);
  });
  it("no absence, no advance -> net = base", () => {
    const p = computePayroll(26000, 0, 0);
    expect(p.netPay).toBe(26000);
  });
  it("advance deduction reduces net, floored at 0", () => {
    const p = computePayroll(26000, 0, 30000);
    expect(p.advanceDeduction).toBe(30000);
    expect(p.netPay).toBe(0);
  });
});
