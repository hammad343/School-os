// School OS — payroll computation (pure, testable). All money is integer PKR.
// Daily rate = floor(salary / 30); absent deduction = absent days x daily rate.
// Advance deduction = outstanding advances (amount - recovered).
// Net via payrollNet from src/lib/math.ts — never inline arithmetic in a route.
import { payrollNet } from "@/lib/math";

export interface PayrollComputation {
  baseSalary: number;
  dailyRate: number;
  absentDays: number;
  absentDeduction: number;
  advanceDeduction: number;
  netPay: number;
}

export function computePayroll(
  baseSalary: number,
  absentDays: number,
  outstandingAdvance: number,
): PayrollComputation {
  const base = Math.floor(baseSalary);
  const dailyRate = Math.floor(base / 30);
  const absentDeduction = Math.floor(absentDays) * dailyRate;
  const advanceDeduction = Math.max(0, Math.floor(outstandingAdvance));
  return {
    baseSalary: base,
    dailyRate,
    absentDays: Math.floor(absentDays),
    absentDeduction,
    advanceDeduction,
    netPay: payrollNet(base, absentDeduction, advanceDeduction),
  };
}
