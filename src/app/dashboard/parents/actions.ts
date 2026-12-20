"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { users, students, parentStudents } from "@/lib/schema";
import { requireRole, hashPin, isValidPin } from "@/lib/auth";

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

function num(fd: FormData, key: string): number {
  const n = Number(fd.get(key));
  return Number.isFinite(n) ? n : 0;
}

async function assertStudentInSchool(
  schoolId: number,
  studentId: number,
): Promise<boolean> {
  const db = getDb();
  const [s] = await db
    .select()
    .from(students)
    .where(
      and(eq(students.id, studentId), eq(students.schoolId, schoolId)),
    )
    .limit(1);
  return !!s;
}

/** Create a parent user (phone + 4–6 digit PIN) and link children. */
export async function createParent(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const fail = (msg: string) =>
    redirect(`/dashboard/parents?error=${encodeURIComponent(msg)}`);
  const name = str(formData, "name");
  const phone = str(formData, "phone");
  const pin = str(formData, "pin");
  if (!name) return fail("والدین کا نام ضروری ہے۔");
  if (!phone) return fail("والدین کا فون ضروری ہے۔");
  if (!isValidPin(pin)) return fail("PIN 4 سے 6 ہندسوں کا ہونا چاہیے۔");

  const studentIds = formData
    .getAll("studentId")
    .map(Number)
    .filter((n) => n > 0);

  const db = getDb();
  const [existing] = await db
    .select()
    .from(users)
    .where(
      and(
        eq(users.schoolId, user.schoolId),
        eq(users.role, "parent"),
        eq(users.phone, phone),
      ),
    )
    .limit(1);
  if (existing) {
    return fail(
      "اس فون نمبر پر والدین کا اکاؤنٹ پہلے سے موجود ہے — نیچے لنک کرنے والا فارم استعمال کریں۔",
    );
  }

  const [created] = await db
    .insert(users)
    .values({
      schoolId: user.schoolId,
      role: "parent",
      name,
      phone,
      pinHash: await hashPin(pin),
    })
    .returning({ id: users.id });

  for (const studentId of studentIds) {
    if (!(await assertStudentInSchool(user.schoolId, studentId))) continue;
    await db
      .insert(parentStudents)
      .values({ parentId: created.id, studentId })
      .onConflictDoNothing();
  }
  revalidatePath("/dashboard/parents");
  redirect(
    `/dashboard/parents?ok=${encodeURIComponent(
      "والدین کا اکاؤنٹ بن گیا — PIN انہیں خود بتائیں۔",
    )}`,
  );
}

/** Link an existing parent user to a student. */
export async function linkParent(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const fail = (msg: string) =>
    redirect(`/dashboard/parents?error=${encodeURIComponent(msg)}`);
  const parentId = num(formData, "parentId");
  const studentId = num(formData, "studentId");
  if (!parentId || !studentId) return fail("والدین اور طالب علم دونوں چنیں۔");

  const db = getDb();
  const [parent] = await db
    .select()
    .from(users)
    .where(
      and(
        eq(users.id, parentId),
        eq(users.schoolId, user.schoolId),
        eq(users.role, "parent"),
      ),
    )
    .limit(1);
  if (!parent) return fail("والدین نہیں ملے۔");
  if (!(await assertStudentInSchool(user.schoolId, studentId))) {
    return fail("طالب علم نہیں ملا۔");
  }

  await db
    .insert(parentStudents)
    .values({ parentId, studentId })
    .onConflictDoNothing();
  revalidatePath("/dashboard/parents");
  redirect(
    `/dashboard/parents?ok=${encodeURIComponent("بچہ والدین سے منسلک کر دیا گیا۔")}`,
  );
}

/** Unlink a child from a parent. */
export async function unlinkParent(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const parentId = num(formData, "parentId");
  const studentId = num(formData, "studentId");
  if (!parentId || !studentId) {
    redirect(`/dashboard/parents?error=${encodeURIComponent("غلط درخواست۔")}`);
  }
  await getDb()
    .delete(parentStudents)
    .where(
      and(
        eq(parentStudents.parentId, parentId),
        eq(parentStudents.studentId, studentId),
      ),
    );
  revalidatePath("/dashboard/parents");
  redirect(
    `/dashboard/parents?ok=${encodeURIComponent("بچے کا لنک ختم کر دیا گیا۔")}`,
  );
}
