"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { requireRole, getTeacherClassIds } from "@/lib/auth";
import { questionBank, papers, paperQuestions, classes } from "@/lib/schema";
import {
  missingPaperTypes,
  paperTotalMarks,
  type QuestionType,
} from "../exams/logic";

function back(msg: string, ok = false) {
  const p = ok ? "ok" : "error";
  redirect(`/dashboard/papers?${p}=${encodeURIComponent(msg)}`);
}

const TYPES: QuestionType[] = ["mcq", "short", "long"];

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export async function addQuestion(formData: FormData) {
  const user = await requireRole("principal", "admin", "teacher");
  const subject = String(formData.get("subject") ?? "").trim();
  const chapter = String(formData.get("chapter") ?? "").trim();
  const type = String(formData.get("type") ?? "") as QuestionType;
  const marks = Number(formData.get("marks"));
  const difficulty = String(formData.get("difficulty") ?? "medium") as
    | "easy"
    | "medium"
    | "hard";
  const questionText = String(formData.get("questionText") ?? "").trim();
  const answerKey = String(formData.get("answerKey") ?? "").trim();
  if (!subject || !questionText)
    return back("مضمون اور سوال دونوں چاہیے۔");
  if (!TYPES.includes(type)) return back("سوال کی قسم درست نہیں ہے۔");
  if (!Number.isFinite(marks) || marks <= 0)
    return back("نمبر 1 سے زیادہ ہونا چاہیے۔");
  if (!["easy", "medium", "hard"].includes(difficulty))
    return back("مشکل کی سطح درست نہیں ہے۔");
  await getDb().insert(questionBank).values({
    schoolId: user.schoolId,
    subject,
    chapter,
    type,
    marks: Math.floor(marks),
    difficulty,
    questionText,
    answerKey,
  });
  revalidatePath("/dashboard/papers");
  return back("سوال بینک میں شامل کر دیا گیا۔", true);
}

export async function deleteQuestion(formData: FormData) {
  const user = await requireRole("principal", "admin", "teacher");
  const id = Number(formData.get("questionId"));
  const db = getDb();
  const [q] = await db
    .select()
    .from(questionBank)
    .where(and(eq(questionBank.id, id), eq(questionBank.schoolId, user.schoolId)))
    .limit(1);
  if (!q) return back("سوال نہیں ملا۔");
  // Already used in a paper? Keep the paper intact — refuse the delete.
  const used = await db
    .select()
    .from(paperQuestions)
    .where(eq(paperQuestions.questionId, id))
    .limit(1);
  if (used.length > 0)
    return back("یہ سوال کسی پیپر میں استعمال ہو چکا ہے — حذف نہیں ہو سکتا۔");
  await db.delete(questionBank).where(eq(questionBank.id, id));
  revalidatePath("/dashboard/papers");
  return back("سوال حذف کر دیا گیا۔", true);
}

/**
 * Paper generator — assembles ONLY from the question bank. If the bank is
 * short for any requested type, returns a clear error naming the missing
 * type. It never invents a question.
 */
export async function generatePaper(formData: FormData) {
  const user = await requireRole("principal", "admin", "teacher");
  const subject = String(formData.get("subject") ?? "").trim();
  const classId = Number(formData.get("classId"));
  const title = String(formData.get("title") ?? "").trim();
  const requested: Record<QuestionType, number> = {
    mcq: Math.max(0, Number(formData.get("mcqCount") ?? 0) || 0),
    short: Math.max(0, Number(formData.get("shortCount") ?? 0) || 0),
    long: Math.max(0, Number(formData.get("longCount") ?? 0) || 0),
  };
  if (!subject || !title || !classId)
    return back("مضمون، کلاس اور پیپر کا عنوان تینوں چاہیے۔");
  if (TYPES.every((t) => requested[t] === 0))
    return back("کم از کم ایک قسم کے سوالات کی تعداد لکھیں۔");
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

  const bank = await db
    .select()
    .from(questionBank)
    .where(
      and(
        eq(questionBank.schoolId, user.schoolId),
        eq(questionBank.subject, subject),
      ),
    );
  const available: Record<QuestionType, number> = {
    mcq: bank.filter((q) => q.type === "mcq").length,
    short: bank.filter((q) => q.type === "short").length,
    long: bank.filter((q) => q.type === "long").length,
  };
  const missing = missingPaperTypes(available, requested);
  if (missing.length > 0) {
    return back(
      `بینک میں سوال کم ہیں — ${missing.join("؛ ")}۔ پہلے بینک میں سوال شامل کریں؛ پیپر سوال خود نہیں بناتا۔`,
    );
  }
  const picked: typeof bank = [];
  for (const t of TYPES) {
    picked.push(...shuffle(bank.filter((q) => q.type === t)).slice(0, requested[t]));
  }
  const totalMarks = paperTotalMarks(picked);
  const [paper] = await db
    .insert(papers)
    .values({
      schoolId: user.schoolId,
      subject,
      classId,
      title,
      totalMarks,
    })
    .returning({ id: papers.id });
  await db.insert(paperQuestions).values(
    picked.map((q, i) => ({
      paperId: paper.id,
      questionId: q.id,
      sortOrder: i,
    })),
  );
  revalidatePath("/dashboard/papers");
  redirect(`/dashboard/papers/${paper.id}`);
}
