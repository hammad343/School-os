// School OS — M1: QR/typed attendance codes (pure logic, tested).
// 6 digits, one use per student per day; second attempt returns alreadyMarked.

/** Random 6-digit code (first digit never 0). */
export function generateAttendanceCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function isCodeValid(code: string): boolean {
  return /^\d{6}$/.test(code);
}

export interface CodeRow {
  code: string;
  classId: number;
  expiresAt: Date;
  usedByStudentIds: number[];
}

export type RedeemResult =
  | "ok"
  | "invalidCode"
  | "notFound"
  | "expired"
  | "wrongClass"
  | "alreadyMarked";

export function redeemDecision(input: {
  codeRow: CodeRow | null;
  inputCode: string;
  studentId: number;
  studentClassId: number;
  alreadyHasRecord: boolean;
  now: Date;
}): RedeemResult {
  if (!isCodeValid(input.inputCode)) return "invalidCode";
  if (!input.codeRow) return "notFound";
  if (input.now.getTime() > input.codeRow.expiresAt.getTime()) return "expired";
  if (input.studentClassId !== input.codeRow.classId) return "wrongClass";
  if (
    input.codeRow.usedByStudentIds.includes(input.studentId) ||
    input.alreadyHasRecord
  ) {
    return "alreadyMarked";
  }
  return "ok";
}

/** Urdu message for each redeem outcome (shown after redirect). */
export function redeemMessage(result: RedeemResult): string {
  switch (result) {
    case "ok":
      return "حاضری لگ گئی — حاضر۔";
    case "invalidCode":
      return "کوڈ 6 ہندسوں کا ہونا چاہیے۔";
    case "notFound":
      return "یہ کوڈ نہیں ملا — کوڈ دوبارہ چیک کریں۔";
    case "expired":
      return "کوڈ کی میعاد ختم ہو گئی ہے — استاد سے نیا کوڈ لیں۔";
    case "wrongClass":
      return "یہ کوڈ اس طالب علم کی کلاس کا نہیں ہے۔";
    case "alreadyMarked":
      return "اس طالب علم کی آج کی حاضری پہلے ہی لگ چکی ہے۔";
  }
}
