"use server";

// School OS — M2 Fees: fee heads CRUD, monthly bill generation, payments.
// Money is integer PKR; all fee math goes through src/lib/math.ts.
// Roles: principal / admin / accountant only (server-side, requireRole).
import { redirect } from "next/navigation";
import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import {
  feeHeads,
  feeBills,
  feePayments,
  classes,
  students,
} from "@/lib/schema";
import {
  applyConcession,
  discountOf,
  billTotal,
  billStatus,
  nextSeries,
  seriesNumber,
} from "@/lib/math";

const PAYMENT_METHODS = [
  "jazzcash",
  "easypaisa",
  "onebill",
  "raast",
  "bank",
  "cash",
] as const;
type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** "2026-12" -> "2026-11" (also rolls over the year boundary). */
function prevMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function isMonth(value: string): boolean {
  return /^\d{4}-\d{2}$/.test(value);
}

function parseAmount(raw: FormDataEntryValue | null): number {
  const n = Math.floor(Number(raw ?? NaN));
  return Number.isFinite(n) ? n : NaN;
}

/* ---------------- Fee heads ---------------- */

export async function createFeeHeadAction(formData: FormData) {
  const user = await requireRole("principal", "admin", "accountant");
  const name = String(formData.get("name") ?? "").trim();
  const amount = parseAmount(formData.get("amount"));
  const classRaw = String(formData.get("classId") ?? "").trim();
  const fail = (msg: string) =>
    redirect(`/dashboard/fees?error=${encodeURIComponent(msg)}`);
  if (!name) return fail("فیس ہیڈ کا نام لکھیں۔");
  if (!Number.isFinite(amount) || amount <= 0)
    return fail("رقم 0 سے زیادہ ہونی چاہیے۔");
  const classId = classRaw ? Number(classRaw) : null;
  if (classId !== null && !Number.isFinite(classId))
    return fail("کلاس درست نہیں ہے۔");
  const db = getDb();
  if (classId !== null) {
    const [cls] = await db
      .select({ id: classes.id })
      .from(classes)
      .where(
        and(eq(classes.id, classId), eq(classes.schoolId, user.schoolId)),
      )
      .limit(1);
    if (!cls) return fail("کلاس نہیں ملی۔");
  }
  await db.insert(feeHeads).values({
    schoolId: user.schoolId,
    name,
    amount,
    classId,
  });
  redirect(
    `/dashboard/fees?ok=${encodeURIComponent("فیس ہیڈ شامل ہو گیا۔")}`,
  );
}

export async function updateFeeHeadAction(formData: FormData) {
  const user = await requireRole("principal", "admin", "accountant");
  const headId = Number(formData.get("headId"));
  const name = String(formData.get("name") ?? "").trim();
  const amount = parseAmount(formData.get("amount"));
  const fail = (msg: string) =>
    redirect(`/dashboard/fees?error=${encodeURIComponent(msg)}`);
  if (!headId || !name) return fail("نام اور رقم دونوں چاہیے۔");
  if (!Number.isFinite(amount) || amount <= 0)
    return fail("رقم 0 سے زیادہ ہونی چاہیے۔");
  const db = getDb();
  const [head] = await db
    .select({ id: feeHeads.id })
    .from(feeHeads)
    .where(
      and(eq(feeHeads.id, headId), eq(feeHeads.schoolId, user.schoolId)),
    )
    .limit(1);
  if (!head) return fail("فیس ہیڈ نہیں ملا۔");
  await db
    .update(feeHeads)
    .set({ name, amount })
    .where(eq(feeHeads.id, headId));
  redirect(
    `/dashboard/fees?ok=${encodeURIComponent("فیس ہیڈ اپ ڈیٹ ہو گیا۔")}`,
  );
}

export async function deleteFeeHeadAction(formData: FormData) {
  const user = await requireRole("principal", "admin", "accountant");
  const headId = Number(formData.get("headId"));
  if (!headId) redirect("/dashboard/fees");
  const db = getDb();
  await db
    .delete(feeHeads)
    .where(
      and(eq(feeHeads.id, headId), eq(feeHeads.schoolId, user.schoolId)),
    );
  redirect(
    `/dashboard/fees?ok=${encodeURIComponent("فیس ہیڈ حذف ہو گیا۔")}`,
  );
}

/* ---------------- Monthly bill generation ---------------- */

/**
 * One bill per active student of the class for the given month.
 * total = heads sum + fine + arrearsCarried - discount (billTotal),
 * discount from the student's concessionPercent/concessionFixed
 * (applyConcession, percent first then fixed). Arrears = unpaid
 * remainder of the student's previous-month bill. Challan numbers
 * come from the per-school CH-000001 series, sequential, never reused.
 * Students who already have a bill for the month are skipped.
 */
export async function generateBillsAction(formData: FormData) {
  const user = await requireRole("principal", "admin", "accountant");
  const classId = Number(formData.get("classId"));
  const month = String(formData.get("month") ?? "").trim();
  const fine = parseAmount(formData.get("fine"));
  const fail = (msg: string) =>
    redirect(`/dashboard/fees?error=${encodeURIComponent(msg)}`);
  if (!classId || !isMonth(month))
    return fail("کلاس اور مہینہ (YYYY-MM) درست لکھیں۔");
  if (!Number.isFinite(fine) || fine < 0)
    return fail("جرمانہ 0 یا اس سے زیادہ ہونا چاہیے۔");

  const db = getDb();
  const [cls] = await db
    .select()
    .from(classes)
    .where(
      and(eq(classes.id, classId), eq(classes.schoolId, user.schoolId)),
    )
    .limit(1);
  if (!cls) return fail("کلاس نہیں ملی۔");

  // Heads that apply to this class: class-specific + school-wide (null).
  const heads = await db
    .select()
    .from(feeHeads)
    .where(eq(feeHeads.schoolId, user.schoolId));
  const applicable = heads.filter(
    (h) => h.classId === null || h.classId === classId,
  );
  const headsSum = applicable.reduce((s, h) => s + h.amount, 0);

  const studentList = await db
    .select()
    .from(students)
    .where(
      and(
        eq(students.schoolId, user.schoolId),
        eq(students.classId, classId),
        eq(students.status, "active"),
      ),
    )
    .orderBy(students.name);
  if (studentList.length === 0)
    return fail("اس کلاس میں کوئی فعال طالب علم نہیں ہے۔");

  const existing = await db
    .select({ studentId: feeBills.studentId })
    .from(feeBills)
    .where(
      and(eq(feeBills.schoolId, user.schoolId), eq(feeBills.month, month)),
    );
  const existingIds = new Set(existing.map((e) => e.studentId));

  const prevBills = await db
    .select()
    .from(feeBills)
    .where(
      and(
        eq(feeBills.schoolId, user.schoolId),
        eq(feeBills.month, prevMonth(month)),
      ),
    );
  const prevByStudent = new Map(prevBills.map((b) => [b.studentId, b]));

  const challans = await db
    .select({ challanNo: feeBills.challanNo })
    .from(feeBills)
    .where(eq(feeBills.schoolId, user.schoolId));
  let last = challans.reduce(
    (m, c) => Math.max(m, seriesNumber(c.challanNo)),
    0,
  );

  let created = 0;
  let skipped = 0;
  await db.transaction(async (tx) => {
    for (const st of studentList) {
      if (existingIds.has(st.id)) {
        skipped += 1;
        continue;
      }
      const after = applyConcession(headsSum, {
        percent: st.concessionPercent,
        fixed: st.concessionFixed,
      });
      const discount = discountOf(headsSum, after);
      const prevBill = prevByStudent.get(st.id);
      const arrears = prevBill
        ? Math.max(0, prevBill.totalAmount - prevBill.amountPaid)
        : 0;
      const total = billTotal(headsSum, fine, arrears, discount);
      last += 1;
      await tx.insert(feeBills).values({
        schoolId: user.schoolId,
        studentId: st.id,
        month,
        totalAmount: total,
        concessionPercent: st.concessionPercent,
        concessionFixed: st.concessionFixed,
        discountAmount: discount,
        fineAmount: fine,
        arrearsCarried: arrears,
        amountPaid: 0,
        status: billStatus(total, 0),
        challanNo: nextSeries("CH", last - 1),
      });
      created += 1;
    }
  });

  redirect(
    `/dashboard/fees?month=${month}&ok=${encodeURIComponent(
      `${created} نئے بل بنے، ${skipped} پہلے سے موجود تھے۔`,
    )}`,
  );
}

/* ---------------- Payments (record only — no gateway) ---------------- */

/**
 * Records a payment against a bill. Overpayment is REJECTED:
 * payment must be <= remaining (total - paid). Receipt numbers come
 * from the per-school RCP-000001 series, sequential, never reused.
 */
export async function recordPaymentAction(formData: FormData) {
  const user = await requireRole("principal", "admin", "accountant");
  const billId = Number(formData.get("billId"));
  const amount = parseAmount(formData.get("amount"));
  const method = String(formData.get("method") ?? "");
  const txnId = String(formData.get("txnId") ?? "").trim() || null;
  const fail = (msg: string) =>
    redirect(
      `/dashboard/fees/${billId}?error=${encodeURIComponent(msg)}`,
    );
  if (!billId || !Number.isFinite(amount) || amount <= 0)
    return fail("رقم درست لکھیں (0 سے زیادہ)۔");
  if (!(PAYMENT_METHODS as readonly string[]).includes(method))
    return fail("ادائیگی کا طریقہ چنیں۔");

  const db = getDb();
  const [bill] = await db
    .select()
    .from(feeBills)
    .where(
      and(eq(feeBills.id, billId), eq(feeBills.schoolId, user.schoolId)),
    )
    .limit(1);
  if (!bill) return fail("بل نہیں ملا۔");

  const remaining = bill.totalAmount - bill.amountPaid;
  if (amount > remaining) {
    return fail(
      `زیادہ رقم ہے — اس بل کا بقایا Rs ${remaining.toLocaleString("ur-PK")} ہے، اس سے زیادہ ریکارڈ نہیں ہو سکتا۔`,
    );
  }

  const receipts = await db
    .select({ receiptNo: feePayments.receiptNo })
    .from(feePayments)
    .innerJoin(feeBills, eq(feePayments.billId, feeBills.id))
    .where(eq(feeBills.schoolId, user.schoolId));
  const lastRcp = receipts.reduce(
    (m, r) => Math.max(m, seriesNumber(r.receiptNo)),
    0,
  );
  const receiptNo = nextSeries("RCP", lastRcp);
  const newPaid = bill.amountPaid + amount;

  await db.transaction(async (tx) => {
    await tx.insert(feePayments).values({
      billId: bill.id,
      amount,
      method: method as PaymentMethod,
      txnId,
      receiptNo,
    });
    await tx
      .update(feeBills)
      .set({
        amountPaid: newPaid,
        status: billStatus(bill.totalAmount, newPaid),
      })
      .where(eq(feeBills.id, bill.id));
  });

  redirect(
    `/dashboard/fees/${billId}?ok=${encodeURIComponent(
      `ادائیگی محفوظ ہو گئی — رسید نمبر ${receiptNo}`,
    )}`,
  );
}
