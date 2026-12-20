// School OS — M1 probe: teacher masking must null out sensitive fields.
import { describe, it, expect } from "vitest";
import { maskStudentForRole } from "./masking";

const row = {
  bForm: "35202-1234567-1",
  dob: "2015-03-02",
  address: "گلی 4، محلہ",
};

describe("maskStudentForRole", () => {
  it("teacher gets null B-Form / DOB / address", () => {
    const m = maskStudentForRole(row, "teacher");
    expect(m.bForm).toBeNull();
    expect(m.dob).toBeNull();
    expect(m.address).toBeNull();
  });
  it("principal keeps the fields", () => {
    const m = maskStudentForRole(row, "principal");
    expect(m.bForm).toBe("35202-1234567-1");
    expect(m.dob).toBe("2015-03-02");
    expect(m.address).toBe("گلی 4، محلہ");
  });
  it("admin and accountant keep the fields", () => {
    expect(maskStudentForRole(row, "admin").bForm).toBe("35202-1234567-1");
    expect(maskStudentForRole(row, "accountant").dob).toBe("2015-03-02");
  });
});
