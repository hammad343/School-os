"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and, inArray, gte, lte } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import {
  staff,
  staffAttendance,
  advances,
  payroll,
  leaveRequests,
} from "@/lib/schema";
import { computePayroll } from "./payroll-math";
import { todayStr } from "@/lib/dates";

const STAFF_ROLES = ["principal", "admin", "accountant"] as const;

function fail(msg: string): never {
  redirect(`/dashboard/staff?error=${encodeURIComponent(msg)}`);
}

function ok(msg: string): never {
  revalidatePath("/dashboard/staff");
  redirect(`/dashboard/staff?ok=${encodeURIComponent(msg)}`);
}

function intVal(v: FormDataEntryValue | null): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? n : NaN;
}

function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const mm = String(m).padStart(2, "0");
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(lastDay).padStart(2, "0")}` };
}

export async function addStaff(formData: FormData) {
  const user = await requireRole(...STAFF_ROLES);
  const name = String(formData.get("name") ?? "").trim();
  const jobTitle = String(formData.get("jobTitle") ?? "").trim();
  const salary = intVal(formData.get("salary"));
  const phone = String(formData.get("phone") ?? "").trim();
  const joiningDate = String(formData.get("joiningDate") ?? "").trim() || null;
  if (!name) return fail("نام ضروری ہے۔");
  if (!Number.isFinite(salary) || salary < 0)
    return fail("تنخواہ درست عدد میں لکھیں۔");
  await getDb().insert(staff).values({
    schoolId: user.schoolId,
    name,
    jobTitle,
    salary,
    phone,
    joiningDate,
  });
  return ok("عملے کا رکن شامل کر دیا گیا۔");
}

export async function deleteStaff(formData: FormData) {
  const user = await requireRole(...STAFF_ROLES);
  const id = intVal(formData.get("staffId"));
  if (!Number.isFinite(id)) return fail("غلط انتخاب۔");
  try {
    await getDb()
      .delete(staff)
      .where(and(eq(staff.id, id), eq(staff.schoolId, user.schoolId)));
  } catch {
    return fail(
      "یہ رکن حذف نہیں ہو سکتا — اس کی حاضری، ایڈوانس یا تنخواہ کا ریکارڈ موجود ہے۔",
    );
  }
  return ok("رکن حذف کر دیا گیا۔");
}

export async function markStaffAttendance(formData: FormData) {
  const user = await requireRole(...STAFF_ROLES);
  const staffId = intVal(formData.get("staffId"));
  const date = String(formData.get("date") ?? "").trim() || todayStr();
  const status = String(formData.get("status") ?? "") as
    | "present"
    | "absent"
    | "leave"
    | "half";
  if (!Number.isFinite(staffId) || !["present", "absent", "leave", "half"].includes(status))
    return fail("غلط انتخاب۔");
  // Staff must belong to this school.
  const [row] = await getDb()
    .select({ id: staff.id })
    .from(staff)
    .where(and(eq(staff.id, staffId), eq(staff.schoolId, user.schoolId)))
    .limit(1);
  if (!row) return fail("عملے کا رکن نہیں ملا۔");
  await getDb()
    .insert(staffAttendance)
    .values({ staffId, date, status })
    .onConflictDoUpdate({
      target: [staffAttendance.staffId, staffAttendance.date],
      set: { status },
    });
  return ok("حاضری محفوظ ہو گئی۔");
}

export async function addAdvance(formData: FormData) {
  const user = await requireRole(...STAFF_ROLES);
  const staffId = intVal(formData.get("staffId"));
  const amount = intVal(formData.get("amount"));
  const date = String(formData.get("date") ?? "").trim() || todayStr();
  if (!Number.isFinite(staffId) || !Number.isFinite(amount) || amount <= 0)
    return fail("ایڈوانس کی رقم درست عدد میں لکھیں۔");
  const [row] = await getDb()
    .select({ id: staff.id })
    .from(staff)
    .where(and(eq(staff.id, staffId), eq(staff.schoolId, user.schoolId)))
    .limit(1);
  if (!row) return fail("عملے کا رکن نہیں ملا۔");
  await getDb().insert(advances).values({ staffId, amount, date });
  return ok("ایڈوانس درج کر دیا گیا۔");
}

export async function recordAdvanceRecovery(formData: FormData) {
  const user = await requireRole(...STAFF_ROLES);
  const id = intVal(formData.get("advanceId"));
  const amount = intVal(formData.get("amount"));
  if (!Number.isFinite(id) || !Number.isFinite(amount) || amount <= 0)
    return fail("وصولی کی رقم درست عدد میں لکھیں۔");
  const [adv] = await getDb()
    .select()
    .from(advances)
    .where(eq(advances.id, id))
    .limit(1);
  if (!adv) return fail("ایڈوانس نہیں ملا۔");
  // The advance must belong to this school's staff.
  const [owner] = await getDb()
    .select({ id: staff.id })
    .from(staff)
    .where(
      and(eq(staff.id, adv.staffId), eq(staff.schoolId, user.schoolId)),
    )
    .limit(1);
  if (!owner) return fail("ایڈوانس نہیں ملا۔");
  const outstanding = adv.amount - adv.recovered;
  if (amount > outstanding)
    return fail(`وصولی بقایا (${outstanding} روپے) سے زیادہ نہیں ہو سکتی۔`);
  await getDb()
    .update(advances)
    .set({ recovered: adv.recovered + amount })
    .where(eq(advances.id, id));
  return ok("وصولی درج کر دی گئی۔");
}

export async function generatePayroll(formData: FormData) {
  const user = await requireRole(...STAFF_ROLES);
  const month = String(formData.get("month") ?? "").trim();
  if (!/^\d{4}-\d{2}$/.test(month)) return fail("مہینہ درست نہیں ہے۔");
  const db = getDb();
  const { from, to } = monthRange(month);
  const staffList = await db
    .select()
    .from(staff)
    .where(eq(staff.schoolId, user.schoolId));
  if (staffList.length === 0) return fail("پہلے عملہ شامل کریں۔");
  const staffIds = staffList.map((s) => s.id);

  const attRows = await db
    .select()
    .from(staffAttendance)
    .where(
      and(
        inArray(staffAttendance.staffId, staffIds),
        gte(staffAttendance.date, from),
        lte(staffAttendance.date, to),
      ),
    );
  const absentByStaff = new Map<number, number>();
  for (const r of attRows) {
    if (r.status === "absent")
      absentByStaff.set(r.staffId, (absentByStaff.get(r.staffId) ?? 0) + 1);
  }

  const advRows = await db
    .select()
    .from(advances)
    .where(inArray(advances.staffId, staffIds));
  const outstandingByStaff = new Map<number, number>();
  const advIdsByStaff = new Map<number, number[]>();
  for (const a of advRows) {
    const out = a.amount - a.recovered;
    if (out > 0) {
      outstandingByStaff.set(
        a.staffId,
        (outstandingByStaff.get(a.staffId) ?? 0) + out,
      );
      const list = advIdsByStaff.get(a.staffId) ?? [];
      list.push(a.id);
      advIdsByStaff.set(a.staffId, list);
    }
  }

  const existing = await db
    .select()
    .from(payroll)
    .where(
      and(
        inArray(payroll.staffId, staffIds),
        eq(payroll.month, month),
      ),
    );
  const existingByStaff = new Map(existing.map((p) => [p.staffId, p]));

  for (const s of staffList) {
    const prev = existingByStaff.get(s.id);
    // On regeneration, keep the advance deduction already booked; only
    // first generation deducts outstanding advances (and marks them recovered).
    const advanceDeduction = prev
      ? prev.advanceDeduction
      : (outstandingByStaff.get(s.id) ?? 0);
    const calc = computePayroll(
      s.salary,
      absentByStaff.get(s.id) ?? 0,
      advanceDeduction,
    );
    await db
      .insert(payroll)
      .values({
        staffId: s.id,
        month,
        baseSalary: calc.baseSalary,
        absentDeduction: calc.absentDeduction,
        advanceDeduction: calc.advanceDeduction,
        netPay: calc.netPay,
      })
      .onConflictDoUpdate({
        target: [payroll.staffId, payroll.month],
        set: {
          baseSalary: calc.baseSalary,
          absentDeduction: calc.absentDeduction,
          advanceDeduction: calc.advanceDeduction,
          netPay: calc.netPay,
        },
      });
    if (!prev && advanceDeduction > 0) {
      // Advances deducted through this payroll are now fully recovered.
      for (const advId of advIdsByStaff.get(s.id) ?? []) {
        const [a] = await db
          .select()
          .from(advances)
          .where(eq(advances.id, advId))
          .limit(1);
        if (a)
          await db
            .update(advances)
            .set({ recovered: a.amount })
            .where(eq(advances.id, advId));
      }
    }
  }
  return ok(`تنخواہ (${month}) تیار کر دی گئی۔`);
}

export async function markPayrollPaid(formData: FormData) {
  const user = await requireRole(...STAFF_ROLES);
  const id = intVal(formData.get("payrollId"));
  if (!Number.isFinite(id)) return fail("غلط انتخاب۔");
  const [row] = await getDb()
    .select({ staffId: payroll.staffId })
    .from(payroll)
    .where(eq(payroll.id, id))
    .limit(1);
  if (!row) return fail("تنخواہ کا ریکارڈ نہیں ملا۔");
  const [owner] = await getDb()
    .select({ id: staff.id })
    .from(staff)
    .where(
      and(eq(staff.id, row.staffId), eq(staff.schoolId, user.schoolId)),
    )
    .limit(1);
  if (!owner) return fail("تنخواہ کا ریکارڈ نہیں ملا۔");
  await getDb()
    .update(payroll)
    .set({ paidAt: new Date() })
    .where(eq(payroll.id, id));
  revalidatePath("/dashboard/staff");
  revalidatePath(`/dashboard/staff/payroll/${id}`);
  redirect(`/dashboard/staff/payroll/${id}?ok=${encodeURIComponent("تنخواہ ادا شدہ نشان زد کر دی گئی۔")}`);
}

export async function requestLeave(formData: FormData) {
  const user = await requireRole(...STAFF_ROLES);
  const staffId = intVal(formData.get("staffId"));
  const type = String(formData.get("type") ?? "") as
    | "sick"
    | "casual"
    | "annual";
  const fromDate = String(formData.get("fromDate") ?? "").trim();
  const toDate = String(formData.get("toDate") ?? "").trim();
  if (
    !Number.isFinite(staffId) ||
    !["sick", "casual", "annual"].includes(type) ||
    !fromDate ||
    !toDate
  )
    return fail("چھٹی کی تفصیل مکمل کریں۔");
  if (toDate < fromDate) return fail("آخری تاریخ پہلی تاریخ سے پہلے نہیں ہو سکتی۔");
  const [row] = await getDb()
    .select({ id: staff.id })
    .from(staff)
    .where(and(eq(staff.id, staffId), eq(staff.schoolId, user.schoolId)))
    .limit(1);
  if (!row) return fail("عملے کا رکن نہیں ملا۔");
  await getDb()
    .insert(leaveRequests)
    .values({ staffId, type, fromDate, toDate });
  return ok("چھٹی کی درخواست درج کر دی گئی۔");
}

export async function decideLeave(formData: FormData) {
  // Leave approve/reject: principal only.
  const user = await requireRole("principal");
  const id = intVal(formData.get("leaveId"));
  const decision = String(formData.get("decision") ?? "") as
    | "approved"
    | "rejected";
  if (!Number.isFinite(id) || !["approved", "rejected"].includes(decision))
    return fail("غلط انتخاب۔");
  const [row] = await getDb()
    .select({ staffId: leaveRequests.staffId })
    .from(leaveRequests)
    .where(eq(leaveRequests.id, id))
    .limit(1);
  if (!row) return fail("درخواست نہیں ملی۔");
  const [owner] = await getDb()
    .select({ id: staff.id })
    .from(staff)
    .where(
      and(eq(staff.id, row.staffId), eq(staff.schoolId, user.schoolId)),
    )
    .limit(1);
  if (!owner) return fail("درخواست نہیں ملی۔");
  await getDb()
    .update(leaveRequests)
    .set({ status: decision, decidedBy: user.id })
    .where(eq(leaveRequests.id, id));
  return ok(
    decision === "approved" ? "چھٹی منظور کر دی گئی۔" : "چھٹی مسترد کر دی گئی۔",
  );
}
