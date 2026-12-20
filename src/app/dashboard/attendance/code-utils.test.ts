// School OS — M1 probe: attendance-code rules (CONTRACT: 6 digits, one use
// per student per day, second attempt returns alreadyMarked).
import { describe, it, expect } from "vitest";
import {
  generateAttendanceCode,
  isCodeValid,
  redeemDecision,
  type CodeRow,
} from "./code-utils";

const now = new Date("2026-12-20T09:00:00");
const row: CodeRow = {
  code: "482915",
  classId: 3,
  expiresAt: new Date("2026-12-20T23:59:59"),
  usedByStudentIds: [11],
};
const base = {
  codeRow: row,
  inputCode: "482915",
  studentId: 12,
  studentClassId: 3,
  alreadyHasRecord: false,
  now,
};

describe("attendance codes", () => {
  it("generates a 6-digit code", () => {
    expect(generateAttendanceCode()).toMatch(/^\d{6}$/);
    expect(isCodeValid("482915")).toBe(true);
    expect(isCodeValid("48291")).toBe(false);
    expect(isCodeValid("48291a")).toBe(false);
  });
  it("ok for a fresh student in the right class", () => {
    expect(redeemDecision(base)).toBe("ok");
  });
  it("second attempt by the same student returns alreadyMarked", () => {
    expect(redeemDecision({ ...base, studentId: 11 })).toBe("alreadyMarked");
    expect(redeemDecision({ ...base, alreadyHasRecord: true })).toBe(
      "alreadyMarked",
    );
  });
  it("wrong class is rejected", () => {
    expect(redeemDecision({ ...base, studentClassId: 4 })).toBe("wrongClass");
  });
  it("expired code is rejected", () => {
    expect(
      redeemDecision({
        ...base,
        now: new Date("2026-12-21T09:00:00"),
      }),
    ).toBe("expired");
  });
  it("unknown code is notFound, malformed code is invalidCode", () => {
    expect(redeemDecision({ ...base, codeRow: null })).toBe("notFound");
    expect(redeemDecision({ ...base, inputCode: "123" })).toBe("invalidCode");
  });
});
