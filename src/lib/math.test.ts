// School OS — exact-math tests (verified against the live demo).
import { describe, it, expect } from "vitest";
import {
  applyConcession,
  discountOf,
  billTotal,
  billStatus,
  payrollNet,
  attendanceStats,
  nextSeries,
  seriesNumber,
} from "./math";

describe("fee concession", () => {
  it("10% on 3000 = 2700", () => {
    expect(applyConcession(3000, { percent: 10 })).toBe(2700);
  });
  it("10% on 8500 = 7650", () => {
    expect(applyConcession(8500, { percent: 10 })).toBe(7650);
  });
  it("fixed 500 on 4000 = 3500", () => {
    expect(applyConcession(4000, { fixed: 500 })).toBe(3500);
  });
  it("percent then fixed, floored at 0", () => {
    expect(applyConcession(1000, { percent: 50, fixed: 600 })).toBe(0);
    expect(discountOf(3000, 2700)).toBe(300);
  });
});

describe("bill total + status", () => {
  it("heads + fine + arrears - discount", () => {
    expect(billTotal(5000, 200, 1000, 500)).toBe(5700);
  });
  it("overpayment is a paid bill; status transitions", () => {
    expect(billStatus(5700, 0)).toBe("unpaid");
    expect(billStatus(5700, 2000)).toBe("partial");
    expect(billStatus(5700, 5700)).toBe("paid");
  });
});

describe("payroll net", () => {
  it("26000 - 2500 - 1000 = 22500", () => {
    expect(payrollNet(26000, 2500, 1000)).toBe(22500);
  });
});

describe("attendance %", () => {
  it("1P/1A/1 half/1 leave = 50% (leave excluded)", () => {
    const s = attendanceStats([
      { status: "present" },
      { status: "absent" },
      { status: "half" },
      { status: "leave" },
    ]);
    expect(s.percent).toBe(50);
    expect(s.counted).toBe(3);
    expect(s.flagged).toBe(true);
  });
  it("exactly 75% is NOT flagged", () => {
    const s = attendanceStats([
      { status: "present" },
      { status: "present" },
      { status: "present" },
      { status: "absent" },
    ]);
    expect(s.percent).toBe(75);
    expect(s.flagged).toBe(false);
  });
  it("no countable days -> 100%, not flagged", () => {
    const s = attendanceStats([{ status: "leave" }]);
    expect(s.percent).toBe(100);
    expect(s.flagged).toBe(false);
  });
});

describe("series numbers", () => {
  it("CH-000001 then CH-000002", () => {
    expect(nextSeries("CH", 0)).toBe("CH-000001");
    expect(nextSeries("CH", 1)).toBe("CH-000002");
    expect(seriesNumber("RCP-000042")).toBe(42);
  });
});
