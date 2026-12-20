"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { students, classes } from "@/lib/schema";
import { requireRole } from "@/lib/auth";

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

function num(fd: FormData, key: string): number {
  const n = Number(fd.get(key));
  return Number.isFinite(n) ? n : 0;
}

/** Create a student (principal / admin only). */
export async function createStudent(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const fail = (msg: string) =>
    redirect(`/dashboard/students?error=${encodeURIComponent(msg)}`);
  const name = str(formData, "name");
  const classId = num(formData, "classId");
  const rollNo = str(formData, "rollNo");
  const guardianName = str(formData, "guardianName");
  const guardianPhone = str(formData, "guardianPhone");
  const admissionDate = str(formData, "admissionDate");
  if (!name) return fail("طالب علم کا نام ضروری ہے۔");
  if (!classId) return fail("کلاس چنیں۔");
  if (!guardianName || !guardianPhone) {
    return fail("سرپرست کا نام اور فون ضروری ہے۔");
  }
  if (!admissionDate) return fail("داخلہ تاریخ ضروری ہے۔");

  const db = getDb();
  const [cls] = await db
    .select()
    .from(classes)
    .where(
      and(eq(classes.id, classId), eq(classes.schoolId, user.schoolId)),
    )
    .limit(1);
  if (!cls) return fail("کلاس نہیں ملی۔");

  const concessionPercent = Math.min(
    100,
    Math.max(0, num(formData, "concessionPercent")),
  );
  const concessionFixed = Math.max(0, num(formData, "concessionFixed"));

  await db.insert(students).values({
    schoolId: user.schoolId,
    classId,
    name,
    rollNo,
    guardianName,
    guardianPhone,
    bForm: str(formData, "bForm") || null,
    dob: str(formData, "dob") || null,
    address: str(formData, "address") || null,
    admissionDate,
    concessionPercent,
    concessionFixed,
    scholarshipNote: str(formData, "scholarshipNote") || null,
  });
  revalidatePath("/dashboard/students");
  redirect(
    `/dashboard/students?ok=${encodeURIComponent("طالب علم شامل کر دیا گیا۔")}`,
  );
}

/** Mark a student as alumni (principal / admin only). */
export async function markAlumni(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const studentId = num(formData, "studentId");
  const fail = (msg: string) =>
    redirect(
      `/dashboard/students/${studentId}?error=${encodeURIComponent(msg)}`,
    );
  if (!studentId) return fail("طالب علم نہیں ملا۔");
  const alumniYear = num(formData, "alumniYear");
  if (!alumniYear) return fail("سابق طالب علم کا سال ضروری ہے۔");

  const db = getDb();
  const [s] = await db
    .select()
    .from(students)
    .where(
      and(
        eq(students.id, studentId),
        eq(students.schoolId, user.schoolId),
      ),
    )
    .limit(1);
  if (!s) return fail("طالب علم نہیں ملا۔");

  await db
    .update(students)
    .set({
      status: "alumni",
      alumniYear,
      alumniContact: str(formData, "alumniContact") || null,
      nextInstitution: str(formData, "nextInstitution") || null,
    })
    .where(eq(students.id, studentId));
  revalidatePath("/dashboard/students");
  redirect(
    `/dashboard/students/${studentId}?ok=${encodeURIComponent(
      "طالب علم کو سابق طلبہ میں شامل کر دیا گیا۔",
    )}`,
  );
}

/** Create a class (principal / admin only). */
export async function createClass(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const fail = (msg: string) =>
    redirect(`/dashboard/students?error=${encodeURIComponent(msg)}`);
  const name = str(formData, "name");
  const section = str(formData, "section");
  if (!name) return fail("کلاس کا نام ضروری ہے۔");
  const db = getDb();
  const [dup] = await db
    .select()
    .from(classes)
    .where(
      and(
        eq(classes.schoolId, user.schoolId),
        eq(classes.name, name),
        eq(classes.section, section),
      ),
    )
    .limit(1);
  if (dup) return fail("یہ کلاس پہلے سے موجود ہے۔");
  await db.insert(classes).values({
    schoolId: user.schoolId,
    name,
    section,
  });
  revalidatePath("/dashboard/students");
  redirect(
    `/dashboard/students?ok=${encodeURIComponent("کلاس شامل کر دی گئی۔")}`,
  );
}

/** Delete a class (principal / admin only) — only when it has no students. */
export async function deleteClass(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const fail = (msg: string) =>
    redirect(`/dashboard/students?error=${encodeURIComponent(msg)}`);
  const classId = num(formData, "classId");
  if (!classId) return fail("کلاس چنیں۔");
  const db = getDb();
  const [cls] = await db
    .select()
    .from(classes)
    .where(
      and(eq(classes.id, classId), eq(classes.schoolId, user.schoolId)),
    )
    .limit(1);
  if (!cls) return fail("کلاس نہیں ملی۔");
  const inClass = await db
    .select({ id: students.id })
    .from(students)
    .where(
      and(
        eq(students.classId, classId),
        eq(students.schoolId, user.schoolId),
      ),
    )
    .limit(1);
  if (inClass.length > 0)
    return fail("اس کلاس میں طلبہ موجود ہیں — پہلے انہیں دوسری کلاس میں منتقل کریں۔");
  await db
    .delete(classes)
    .where(
      and(eq(classes.id, classId), eq(classes.schoolId, user.schoolId)),
    );
  revalidatePath("/dashboard/students");
  redirect(
    `/dashboard/students?ok=${encodeURIComponent("کلاس حذف کر دی گئی۔")}`,
  );
}
