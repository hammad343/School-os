"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { requireRole, getTeacherClassIds } from "@/lib/auth";
import { homework, homeworkSubmissions, students } from "@/lib/schema";

function back(msg: string, ok = false) {
  const p = ok ? "ok" : "error";
  redirect(`/dashboard/homework?${p}=${encodeURIComponent(msg)}`);
}

export async function createHomework(formData: FormData) {
  const user = await requireRole("principal", "admin", "teacher");
  const classId = Number(formData.get("classId"));
  const subject = String(formData.get("subject") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const dueDate = String(formData.get("dueDate") ?? "").trim();
  if (!classId || !subject || !title || !dueDate)
    return back("کلاس، مضمون، عنوان اور آخری تاریخ سب چاہیے۔");
  if (user.role === "teacher") {
    const allowed = await getTeacherClassIds(user.id);
    if (!allowed.includes(classId)) return back("یہ کلاس آپ کی نہیں ہے۔");
  }
  await getDb().insert(homework).values({
    schoolId: user.schoolId,
    classId,
    subject,
    title,
    dueDate,
    createdBy: user.id,
  });
  revalidatePath("/dashboard/homework");
  return back("ہوم ورک دے دیا گیا۔", true);
}

export async function deleteHomework(formData: FormData) {
  const user = await requireRole("principal", "admin", "teacher");
  const id = Number(formData.get("homeworkId"));
  const db = getDb();
  const [hw] = await db
    .select()
    .from(homework)
    .where(and(eq(homework.id, id), eq(homework.schoolId, user.schoolId)))
    .limit(1);
  if (!hw) return back("ہوم ورک نہیں ملا۔");
  if (user.role === "teacher") {
    const allowed = await getTeacherClassIds(user.id);
    if (!allowed.includes(hw.classId)) return back("یہ کلاس آپ کی نہیں ہے۔");
  }
  await db
    .delete(homeworkSubmissions)
    .where(eq(homeworkSubmissions.homeworkId, id));
  await db.delete(homework).where(eq(homework.id, id));
  revalidatePath("/dashboard/homework");
  return back("ہوم ورک حذف کر دیا گیا۔", true);
}

/** Teacher marks a student's homework as received (or back to pending). */
export async function markSubmission(formData: FormData) {
  const user = await requireRole("principal", "admin", "teacher");
  const homeworkId = Number(formData.get("homeworkId"));
  const studentId = Number(formData.get("studentId"));
  const received = formData.get("received") === "1";
  const db = getDb();
  const [hw] = await db
    .select()
    .from(homework)
    .where(
      and(eq(homework.id, homeworkId), eq(homework.schoolId, user.schoolId)),
    )
    .limit(1);
  if (!hw) return back("ہوم ورک نہیں ملا۔");
  if (user.role === "teacher") {
    const allowed = await getTeacherClassIds(user.id);
    if (!allowed.includes(hw.classId)) return back("یہ کلاس آپ کی نہیں ہے۔");
  }
  const [s] = await db
    .select()
    .from(students)
    .where(
      and(
        eq(students.id, studentId),
        eq(students.schoolId, user.schoolId),
        eq(students.classId, hw.classId),
      ),
    )
    .limit(1);
  if (!s) return back("طالب علم نہیں ملا۔");
  await db
    .insert(homeworkSubmissions)
    .values({
      homeworkId,
      studentId,
      submitted: received,
      submittedAt: received ? new Date() : null,
    })
    .onConflictDoUpdate({
      target: [homeworkSubmissions.homeworkId, homeworkSubmissions.studentId],
      set: {
        submitted: received,
        submittedAt: received ? new Date() : null,
      },
    });
  revalidatePath("/dashboard/homework");
  return back(received ? "موصول نشان کر دیا گیا۔" : "زیر التواء کر دیا گیا۔", true);
}
