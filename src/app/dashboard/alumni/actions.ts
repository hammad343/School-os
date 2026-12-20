"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { students } from "@/lib/schema";

const ROLES = ["principal", "admin"] as const;

function fail(msg: string): never {
  redirect(`/dashboard/alumni?error=${encodeURIComponent(msg)}`);
}

function ok(msg: string): never {
  revalidatePath("/dashboard/alumni");
  redirect(`/dashboard/alumni?ok=${encodeURIComponent(msg)}`);
}

function intVal(v: FormDataEntryValue | null): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? n : NaN;
}

export async function markAlumni(formData: FormData) {
  const user = await requireRole(...ROLES);
  const studentId = intVal(formData.get("studentId"));
  const year = intVal(formData.get("year"));
  const contact = String(formData.get("contact") ?? "").trim() || null;
  const nextInstitution = String(formData.get("nextInstitution") ?? "").trim() || null;
  if (!Number.isFinite(studentId)) return fail("طالب علم منتخب کریں۔");
  if (!Number.isFinite(year) || year < 1900 || year > 2100)
    return fail("فارغ التحصیل ہونے کا سال درست لکھیں۔");
  const [row] = await getDb()
    .select({ id: students.id })
    .from(students)
    .where(
      and(
        eq(students.id, studentId),
        eq(students.schoolId, user.schoolId),
      ),
    )
    .limit(1);
  if (!row) return fail("طالب علم نہیں ملا۔");
  await getDb()
    .update(students)
    .set({
      status: "alumni",
      alumniYear: year,
      alumniContact: contact,
      nextInstitution,
    })
    .where(eq(students.id, studentId));
  return ok("طالب علم سابق طلبہ میں شامل کر دیا گیا۔");
}

export async function revertAlumni(formData: FormData) {
  const user = await requireRole(...ROLES);
  const studentId = intVal(formData.get("studentId"));
  if (!Number.isFinite(studentId)) return fail("غلط انتخاب۔");
  const [row] = await getDb()
    .select({ id: students.id })
    .from(students)
    .where(
      and(
        eq(students.id, studentId),
        eq(students.schoolId, user.schoolId),
      ),
    )
    .limit(1);
  if (!row) return fail("طالب علم نہیں ملا۔");
  await getDb()
    .update(students)
    .set({
      status: "active",
      alumniYear: null,
      alumniContact: null,
      nextInstitution: null,
    })
    .where(eq(students.id, studentId));
  return ok("طالب علم واپس فعال کر دیا گیا۔");
}
