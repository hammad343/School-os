"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { admissionEnquiries, students, classes } from "@/lib/schema";
import { requireRole } from "@/lib/auth";
import { todayStr } from "@/lib/dates";

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

function num(fd: FormData, key: string): number {
  const n = Number(fd.get(key));
  return Number.isFinite(n) ? n : 0;
}

/** Record a new admission enquiry (in-app form only — no public link). */
export async function createEnquiry(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const fail = (msg: string) =>
    redirect(`/dashboard/enquiries?error=${encodeURIComponent(msg)}`);
  const studentName = str(formData, "studentName");
  const guardianName = str(formData, "guardianName");
  const guardianPhone = str(formData, "guardianPhone");
  const classApplied = str(formData, "classApplied");
  if (!studentName) return fail("طالب علم کا نام ضروری ہے۔");
  if (!guardianName || !guardianPhone) {
    return fail("سرپرست کا نام اور فون ضروری ہے۔");
  }
  if (!classApplied) return fail("جس کلاس میں داخلہ چاہیے، وہ لکھیں۔");

  await getDb().insert(admissionEnquiries).values({
    schoolId: user.schoolId,
    studentName,
    guardianName,
    guardianPhone,
    classApplied,
  });
  revalidatePath("/dashboard/enquiries");
  redirect(
    `/dashboard/enquiries?ok=${encodeURIComponent("درخواست درج کر لی گئی۔")}`,
  );
}

/** Approve: creates an active student and marks the enquiry approved. */
export async function approveEnquiry(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const enquiryId = num(formData, "enquiryId");
  const classId = num(formData, "classId");
  const fail = (msg: string) =>
    redirect(`/dashboard/enquiries?error=${encodeURIComponent(msg)}`);
  if (!enquiryId) return fail("درخواست نہیں ملی۔");
  if (!classId) return fail("منظوری کے لیے کلاس چنیں۔");

  const db = getDb();
  const [enq] = await db
    .select()
    .from(admissionEnquiries)
    .where(
      and(
        eq(admissionEnquiries.id, enquiryId),
        eq(admissionEnquiries.schoolId, user.schoolId),
      ),
    )
    .limit(1);
  if (!enq) return fail("درخواست نہیں ملی۔");
  if (enq.status !== "pending") return fail("اس درخواست پر پہلے فیصلہ ہو چکا ہے۔");

  const [cls] = await db
    .select()
    .from(classes)
    .where(
      and(eq(classes.id, classId), eq(classes.schoolId, user.schoolId)),
    )
    .limit(1);
  if (!cls) return fail("کلاس نہیں ملی۔");

  await db.insert(students).values({
    schoolId: user.schoolId,
    classId,
    name: enq.studentName,
    rollNo: "",
    guardianName: enq.guardianName,
    guardianPhone: enq.guardianPhone,
    admissionDate: todayStr(),
    status: "active",
  });
  await db
    .update(admissionEnquiries)
    .set({ status: "approved" })
    .where(eq(admissionEnquiries.id, enquiryId));
  revalidatePath("/dashboard/enquiries");
  revalidatePath("/dashboard/students");
  redirect(
    `/dashboard/enquiries?ok=${encodeURIComponent("درخواست منظور — طالب علم شامل کر دیا گیا۔")}`,
  );
}

/** Reject an enquiry. */
export async function rejectEnquiry(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const enquiryId = num(formData, "enquiryId");
  const fail = (msg: string) =>
    redirect(`/dashboard/enquiries?error=${encodeURIComponent(msg)}`);
  if (!enquiryId) return fail("درخواست نہیں ملی۔");

  const db = getDb();
  const [enq] = await db
    .select()
    .from(admissionEnquiries)
    .where(
      and(
        eq(admissionEnquiries.id, enquiryId),
        eq(admissionEnquiries.schoolId, user.schoolId),
      ),
    )
    .limit(1);
  if (!enq) return fail("درخواست نہیں ملی۔");
  if (enq.status !== "pending") return fail("اس درخواست پر پہلے فیصلہ ہو چکا ہے۔");

  await db
    .update(admissionEnquiries)
    .set({ status: "rejected" })
    .where(eq(admissionEnquiries.id, enquiryId));
  revalidatePath("/dashboard/enquiries");
  redirect(
    `/dashboard/enquiries?ok=${encodeURIComponent("درخواست مسترد کر دی گئی۔")}`,
  );
}
