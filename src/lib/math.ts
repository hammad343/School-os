// School OS — exact money/attendance math. All modules MUST use these helpers.
// Money is integer PKR (rupees, never floats). Verified against the demo:
//   10% concession on 3000 = 2700; on 8500 = 7650; fixed 500 on 4000 = 3500.
//   Payroll: 26000 - 2500 - 1000 = 22500.
//   Attendance: 1P/1A/1 half/1 leave = 50% (leave excluded from denominator).

export function applyConcession(
  amount: number,
  opts: { percent?: number; fixed?: number },
): number {
  let result = Math.floor(amount);
  if (opts.percent) {
    result = Math.floor((result * (100 - opts.percent)) / 100);
  }
  if (opts.fixed) {
    result = result - Math.floor(opts.fixed);
  }
  return Math.max(0, result);
}

export function discountOf(amount: number, after: number): number {
  return Math.max(0, Math.floor(amount) - after);
}

/** Bill total = heads sum + fine + arrears carried - discount. Never negative. */
export function billTotal(
  headsSum: number,
  fine: number,
  arrearsCarried: number,
  discount: number,
): number {
  return Math.max(
    0,
    Math.floor(headsSum) + Math.floor(fine) + Math.floor(arrearsCarried) - Math.floor(discount),
  );
}

export function billStatus(
  total: number,
  paid: number,
): "unpaid" | "partial" | "paid" {
  if (paid >= total) return "paid";
  if (paid > 0) return "partial";
  return "unpaid";
}

/** Payroll net = base - absent deduction - advance deduction. Never negative. */
export function payrollNet(
  base: number,
  absentDeduction: number,
  advanceDeduction: number,
): number {
  return Math.max(
    0,
    Math.floor(base) - Math.floor(absentDeduction) - Math.floor(advanceDeduction),
  );
}

export type AttendanceStatus = "present" | "absent" | "leave" | "half";

export interface AttendanceStats {
  /** Display percent, one decimal (e.g. 66.7). */
  percent: number;
  /** Days counted (leave excluded). */
  counted: number;
  /** Present-equivalent days (half counts 0.5). */
  present: number;
  /** True when raw ratio is strictly below 0.75 (exactly 75% is NOT flagged). */
  flagged: boolean;
}

/**
 * Attendance %: present = 1, half = 0.5, absent = 0, leave = EXCLUDED from
 * the denominator. 1P/1A/1 half/1 leave -> (1 + 0.5) / 3 = 50%.
 * No countable days -> 100% (nothing to flag).
 */
export function attendanceStats(
  records: { status: AttendanceStatus }[],
): AttendanceStats {
  let num = 0;
  let den = 0;
  for (const r of records) {
    if (r.status === "leave") continue;
    den += 1;
    if (r.status === "present") num += 1;
    else if (r.status === "half") num += 0.5;
  }
  if (den === 0) return { percent: 100, counted: 0, present: 0, flagged: false };
  const raw = num / den;
  return {
    percent: Math.round(raw * 1000) / 10,
    counted: den,
    present: num,
    flagged: raw < 0.75,
  };
}

/** Zero-padded series numbers: CH-000001, RCP-000001. `last` = last used number. */
export function nextSeries(prefix: string, last: number): string {
  return `${prefix}-${String(last + 1).padStart(6, "0")}`;
}

/** Parse a series number back to its numeric part (for "last used" lookups). */
export function seriesNumber(value: string): number {
  const n = parseInt(value.split("-").pop() ?? "0", 10);
  return Number.isFinite(n) ? n : 0;
}
