// School OS — M2 Fees probe: the exact bill/payment math the fee actions
// rely on, composed end to end (no DB needed).
//   heads 5000 + fine 200 + arrears 1000, 10% concession on 5000
//   -> discount 500 -> bill total 5700.
//   Overpayment is rejected: payment must be <= remaining.
import { describe, it, expect } from "vitest";
import {
  applyConcession,
  discountOf,
  billTotal,
  billStatus,
  nextSeries,
  seriesNumber,
} from "../../../lib/math";

/** The bill a generateBills run would store for one student. */
function buildBill(opts: {
  headsSum: number;
  fine: number;
  prevTotal: number;
  prevPaid: number;
  concessionPercent: number;
  concessionFixed: number;
}) {
  const after = applyConcession(opts.headsSum, {
    percent: opts.concessionPercent,
    fixed: opts.concessionFixed,
  });
  const discount = discountOf(opts.headsSum, after);
  const arrears = Math.max(0, opts.prevTotal - opts.prevPaid);
  const total = billTotal(opts.headsSum, opts.fine, arrears, discount);
  return { total, discount, arrears, status: billStatus(total, 0) };
}

/** The overpayment rule recordPayment enforces. */
function paymentAccepted(total: number, paid: number, amount: number) {
  return amount > 0 && amount <= total - paid;
}

describe("M2 bill generation", () => {
  it("heads 5000 + fine 200 + arrears 1000 - 10% discount = 5700", () => {
    const b = buildBill({
      headsSum: 5000,
      fine: 200,
      prevTotal: 4000,
      prevPaid: 3000,
      concessionPercent: 10,
      concessionFixed: 0,
    });
    expect(b.discount).toBe(500);
    expect(b.arrears).toBe(1000);
    expect(b.total).toBe(5700);
    expect(b.status).toBe("unpaid");
  });

  it("no previous bill and no concession -> heads + fine only", () => {
    const b = buildBill({
      headsSum: 3000,
      fine: 0,
      prevTotal: 0,
      prevPaid: 0,
      concessionPercent: 0,
      concessionFixed: 0,
    });
    expect(b.total).toBe(3000);
    expect(b.discount).toBe(0);
    expect(b.arrears).toBe(0);
  });

  it("fixed concession stacks after percent; fully-paid previous bill carries 0", () => {
    const b = buildBill({
      headsSum: 4000,
      fine: 0,
      prevTotal: 4000,
      prevPaid: 4000,
      concessionPercent: 10,
      concessionFixed: 500,
    });
    // 4000 -10% = 3600, -500 fixed = 3100; discount = 900.
    expect(b.discount).toBe(900);
    expect(b.arrears).toBe(0);
    expect(b.total).toBe(3100);
  });
});

describe("M2 payment + overpayment rejection", () => {
  it("partial then full payment flips status to paid", () => {
    expect(billStatus(5700, 2000)).toBe("partial");
    expect(billStatus(5700, 5700)).toBe("paid");
  });

  it("payment above the remaining amount is rejected", () => {
    // total 5700, already paid 2000 -> remaining 3700.
    expect(paymentAccepted(5700, 2000, 3700)).toBe(true);
    expect(paymentAccepted(5700, 2000, 3701)).toBe(false);
    expect(paymentAccepted(5700, 5700, 1)).toBe(false);
    expect(paymentAccepted(5700, 0, 0)).toBe(false);
  });
});

describe("M2 challan / receipt series", () => {
  it("CH and RCP series are sequential and zero-padded per school", () => {
    expect(nextSeries("CH", 0)).toBe("CH-000001");
    expect(nextSeries("CH", seriesNumber("CH-000041"))).toBe("CH-000042");
    expect(nextSeries("RCP", seriesNumber("RCP-000009"))).toBe("RCP-000010");
  });
});
