"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { requireRole, getTeacherClassIds } from "@/lib/auth";
import { lessonPlans } from "@/lib/schema";

function back(msg: string, ok = false) {
  const p = ok ? "ok" : "error";
  redirect(`/dashboard/lesson-plans?${p}=${encodeURIComponent(msg)}`);
}

export async function createLessonPlan(formData: FormData) {
  const user = await requireRole("principal", "admin", "teacher");
  const classId = Number(formData.get("classId"));
  const subject = String(formData.get("subject") ?? "").trim();
  const weekStart = String(formData.get("weekStart") ?? "").trim();
  const topic = String(formData.get("topic") ?? "").trim();
  const objectives = String(formData.get("objectives") ?? "").trim();
  if (!classId || !subject || !weekStart || !topic)
    return back("کلاس، مضمون، ہفتے کی شروعات اور موضوع سب چاہیے۔");
  if (user.role === "teacher") {
    const allowed = await getTeacherClassIds(user.id);
    if (!allowed.includes(classId)) return back("یہ کلاس آپ کی نہیں ہے۔");
  }
  await getDb().insert(lessonPlans).values({
    schoolId: user.schoolId,
    classId,
    subject,
    weekStart,
    topic,
    objectives,
  });
  revalidatePath("/dashboard/lesson-plans");
  return back("سبق منصوبہ محفوظ ہوا۔", true);
}

export async function deleteLessonPlan(formData: FormData) {
  const user = await requireRole("principal", "admin", "teacher");
  const id = Number(formData.get("planId"));
  const db = getDb();
  const [plan] = await db
    .select()
    .from(lessonPlans)
    .where(and(eq(lessonPlans.id, id), eq(lessonPlans.schoolId, user.schoolId)))
    .limit(1);
  if (!plan) return back("منصوبہ نہیں ملا۔");
  if (user.role === "teacher") {
    const allowed = await getTeacherClassIds(user.id);
    if (!allowed.includes(plan.classId)) return back("یہ کلاس آپ کی نہیں ہے۔");
  }
  await db.delete(lessonPlans).where(eq(lessonPlans.id, id));
  revalidatePath("/dashboard/lesson-plans");
  return back("سبق منصوبہ حذف کر دیا گیا۔", true);
}
