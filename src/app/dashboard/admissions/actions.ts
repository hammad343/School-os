"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { students, classes, users, parentStudents } from "@/lib/schema";
import { requireRole, hashPin, isValidPin } from "@/lib/auth";

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

function num(fd: FormData, key: string): number {
  const n = Number(fd.get(key));
  return Number.isFinite(n) ? n : 0;
}

/**
 * New admission: creates a student and, if requested, a parent user
 * (phone + 4–6 digit PIN) linked via parentStudents. An existing parent
 * with the same phone in this school is re-used, never duplicated.
 */
export async function createAdmission(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const fail = (msg: string) =>
    redirect(`/dashboard/admissions?error=${encodeURIComponent(msg)}`);
  const name = str(formData, "name");
  const classId = num(formData, "classId");
  const guardianName = str(formData, "guardianName");
  const guardianPhone = str(formData, "guardianPhone");
  const admissionDate = str(formData, "admissionDate");
  if (!name) return fail("طالب علم کا نام ضروری ہے۔");
  if (!classId) return fail("کلاس چنیں۔");
  if (!guardianName || !guardianPhone) {
    return fail("سرپرست کا نام اور فون ضروری ہے۔");
  }
  if (!admissionDate) return fail("داخلہ تاریخ ضروری ہے۔");

  const makeParent = formData.get("makeParent") === "on";
  const parentName = str(formData, "parentName") || guardianName;
  const parentPhone = str(formData, "parentPhone") || guardianPhone;
  const parentPin = str(formData, "parentPin");
  if (makeParent && !isValidPin(parentPin)) {
    return fail("والدین کا PIN 4 سے 6 ہندسوں کا ہونا چاہیے۔");
  }

  const db = getDb();
  const [cls] = await db
    .select()
    .from(classes)
    .where(
      and(eq(classes.id, classId), eq(classes.schoolId, user.schoolId)),
    )
    .limit(1);
  if (!cls) return fail("کلاس نہیں ملی۔");

  const [student] = await db
    .insert(students)
    .values({
      schoolId: user.schoolId,
      classId,
      name,
      rollNo: str(formData, "rollNo"),
      guardianName,
      guardianPhone,
      bForm: str(formData, "bForm") || null,
      dob: str(formData, "dob") || null,
      address: str(formData, "address") || null,
      admissionDate,
      concessionPercent: Math.min(
        100,
        Math.max(0, num(formData, "concessionPercent")),
      ),
      concessionFixed: Math.max(0, num(formData, "concessionFixed")),
      scholarshipNote: str(formData, "scholarshipNote") || null,
    })
    .returning({ id: students.id });

  if (makeParent) {
    const [existing] = await db
      .select()
      .from(users)
      .where(
        and(
          eq(users.schoolId, user.schoolId),
          eq(users.role, "parent"),
          eq(users.phone, parentPhone),
        ),
      )
      .limit(1);
    let parentId = existing?.id;
    if (!parentId) {
      const [created] = await db
        .insert(users)
        .values({
          schoolId: user.schoolId,
          role: "parent",
          name: parentName,
          phone: parentPhone,
          pinHash: await hashPin(parentPin),
        })
        .returning({ id: users.id });
      parentId = created.id;
    }
    await db
      .insert(parentStudents)
      .values({ parentId, studentId: student.id })
      .onConflictDoNothing();
  }

  revalidatePath("/dashboard/admissions");
  revalidatePath("/dashboard/students");
  redirect(
    `/dashboard/admissions?ok=${encodeURIComponent(
      makeParent
        ? "داخلہ ہو گیا اور والدین کا اکاؤنٹ بھی بن گیا۔"
        : "داخلہ ہو گیا۔",
    )}`,
  );
}
