"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { requireRole, getTeacherClassIds } from "@/lib/auth";
import { exams, examSubjects, marks, students, classes } from "@/lib/schema";

function back(msg: string, ok = false) {
  const p = ok ? "ok" : "error";
  redirect(`/dashboard/exams?${p}=${encodeURIComponent(msg)}`);
}

async function assertExamAllowed(examId: number) {
  const user = await requireRole("principal", "admin", "teacher");
  const db = getDb();
  const [exam] = await db
    .select()
    .from(exams)
    .where(and(eq(exams.id, examId), eq(exams.schoolId, user.schoolId)))
    .limit(1);
  if (!exam) redirect("/dashboard/exams");
  if (user.role === "teacher") {
    const allowed = await getTeacherClassIds(user.id);
    if (!allowed.includes(exam.classId)) redirect("/login");
  }
  return { user, exam };
}

export async function createExam(formData: FormData) {
  const user = await requireRole("principal", "admin", "teacher");
  const name = String(formData.get("name") ?? "").trim();
  const classId = Number(formData.get("classId"));
  const date = String(formData.get("date") ?? "").trim() || null;
  if (!name || !classId) return back("امتحان کا نام اور کلاس دونوں چاہیے۔");
  if (user.role === "teacher") {
    const allowed = await getTeacherClassIds(user.id);
    if (!allowed.includes(classId)) return back("یہ کلاس آپ کی نہیں ہے۔");
  }
  const db = getDb();
  const [cls] = await db
    .select()
    .from(classes)
    .where(and(eq(classes.id, classId), eq(classes.schoolId, user.schoolId)))
    .limit(1);
  if (!cls) return back("کلاس نہیں ملی۔");
  await db.insert(exams).values({ schoolId: user.schoolId, name, classId, date });
  revalidatePath("/dashboard/exams");
  return back("امتحان بن گیا۔", true);
}

export async function deleteExam(formData: FormData) {
  const { user, exam } = await assertExamAllowed(Number(formData.get("examId")));
  const db = getDb();
  // Remove marks + subjects first (no cascade in schema).
  const subs = await db
    .select({ id: examSubjects.id })
    .from(examSubjects)
    .where(eq(examSubjects.examId, exam.id));
  const subIds = subs.map((s) => s.id);
  if (subIds.length > 0) {
    await db.delete(marks).where(inArray(marks.subjectId, subIds));
    await db.delete(examSubjects).where(eq(examSubjects.examId, exam.id));
  }
  await db.delete(marks).where(eq(marks.examId, exam.id));
  await db.delete(exams).where(eq(exams.id, exam.id));
  void user;
  revalidatePath("/dashboard/exams");
  return back("امتحان حذف کر دیا گیا۔", true);
}

export async function addSubject(formData: FormData) {
  const examId = Number(formData.get("examId"));
  const { exam } = await assertExamAllowed(examId);
  const name = String(formData.get("subjectName") ?? "").trim();
  const totalMarks = Number(formData.get("totalMarks"));
  if (!name || !Number.isFinite(totalMarks) || totalMarks <= 0)
    return back("مضمون کا نام اور کل نمبر (1 سے زیادہ) چاہیے۔");
  await getDb()
    .insert(examSubjects)
    .values({ examId: exam.id, name, totalMarks: Math.floor(totalMarks) });
  revalidatePath("/dashboard/exams");
  return back("مضمون شامل کر دیا گیا۔", true);
}

export async function deleteSubject(formData: FormData) {
  const subjectId = Number(formData.get("subjectId"));
  const examId = Number(formData.get("examId"));
  await assertExamAllowed(examId);
  const db = getDb();
  await db.delete(marks).where(eq(marks.subjectId, subjectId));
  await db.delete(examSubjects).where(eq(examSubjects.id, subjectId));
  revalidatePath("/dashboard/exams");
  return back("مضمون حذف کر دیا گیا۔", true);
}

/** Marks grid: one obtained mark per student for one exam+subject. */
export async function saveMarks(formData: FormData) {
  const examId = Number(formData.get("examId"));
  const subjectId = Number(formData.get("subjectId"));
  const { user, exam } = await assertExamAllowed(examId);
  const db = getDb();
  const [subj] = await db
    .select()
    .from(examSubjects)
    .where(
      and(eq(examSubjects.id, subjectId), eq(examSubjects.examId, examId)),
    )
    .limit(1);
  if (!subj) return back("مضمون نہیں ملا۔");

  const roster = await db
    .select({ id: students.id })
    .from(students)
    .where(
      and(
        eq(students.schoolId, user.schoolId),
        eq(students.classId, exam.classId),
        eq(students.status, "active"),
      ),
    );
  const rosterIds = new Set(roster.map((s) => s.id));
  let saved = 0;
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("mark_")) continue;
    const studentId = Number(key.slice(5));
    if (!rosterIds.has(studentId)) continue; // never trust the form's roster
    const raw = String(value).trim();
    if (raw === "") continue;
    const obtained = Number(raw);
    if (
      !Number.isFinite(obtained) ||
      obtained < 0 ||
      obtained > subj.totalMarks
    ) {
      return back(
        `نمبر 0 سے ${subj.totalMarks} کے درمیان ہونا چاہیے (طالب علم #${studentId})۔`,
      );
    }
    await db
      .insert(marks)
      .values({
        examId,
        subjectId,
        studentId,
        obtained: Math.floor(obtained),
      })
      .onConflictDoUpdate({
        target: [marks.examId, marks.subjectId, marks.studentId],
        set: { obtained: Math.floor(obtained) },
      });
    saved += 1;
  }
  revalidatePath("/dashboard/exams");
  return back(`${saved} طالب علموں کے نمبر محفوظ ہوئے۔`, true);
}
