"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { students } from "@/lib/schema";

// Photo upload cap: ~200 KB (file bytes; stored as a base64 data URL).
const MAX_PHOTO_BYTES = 200 * 1024;

function fail(msg: string): never {
  redirect(`/dashboard/id-cards?error=${encodeURIComponent(msg)}`);
}

function ok(msg: string, classId?: string): never {
  revalidatePath("/dashboard/id-cards");
  const qs = classId ? `?classId=${encodeURIComponent(classId)}` : "";
  redirect(`/dashboard/id-cards${qs}`);
}

export async function uploadPhoto(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const studentId = Math.floor(Number(formData.get("studentId")));
  const classId = String(formData.get("classId") ?? "");
  const file = formData.get("photo");
  if (!Number.isFinite(studentId)) return fail("غلط انتخاب۔");
  if (!(file instanceof File) || file.size === 0)
    return fail("پہلے تصویر منتخب کریں۔");
  if (file.size > MAX_PHOTO_BYTES)
    return fail("تصویر 200 KB سے بڑی ہے — چھوٹی تصویر منتخب کریں۔");
  if (!file.type.startsWith("image/"))
    return fail("صرف تصویر والی فائل اپ لوڈ کریں۔");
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
  const buf = Buffer.from(await file.arrayBuffer());
  const photoData = `data:${file.type};base64,${buf.toString("base64")}`;
  await getDb()
    .update(students)
    .set({ photoData })
    .where(eq(students.id, studentId));
  return ok("تصویر محفوظ ہو گئی۔", classId || undefined);
}

export async function removePhoto(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const studentId = Math.floor(Number(formData.get("studentId")));
  const classId = String(formData.get("classId") ?? "");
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
    .set({ photoData: null })
    .where(eq(students.id, studentId));
  return ok("تصویر ہٹا دی گئی۔", classId || undefined);
}
