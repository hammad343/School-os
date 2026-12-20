import { eq, and, inArray, asc, desc } from "drizzle-orm";
import { getDb, hasDb } from "@/lib/db";
import { requireRole, getTeacherClassIds } from "@/lib/auth";
import { questionBank, papers, classes } from "@/lib/schema";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  SubmitButton,
  TextField,
} from "@/components/ui";
import { addQuestion, deleteQuestion, generatePaper } from "./actions";

const TYPE_LABEL: Record<string, string> = {
  mcq: "MCQ",
  short: "مختصر سوال",
  long: "تفصیلی سوال",
};

export default async function PapersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireRole("principal", "admin", "teacher");
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const subjectFilter = typeof sp.subject === "string" ? sp.subject : "";

  if (!hasDb()) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="پیپر بینک" />
        <Alert tone="warn">DATABASE_URL سیٹ نہیں ہے۔</Alert>
      </div>
    );
  }
  const db = getDb();
  const teacherClassIds =
    user.role === "teacher" ? await getTeacherClassIds(user.id) : null;
  const classList = await db
    .select()
    .from(classes)
    .where(
      teacherClassIds
        ? and(
            eq(classes.schoolId, user.schoolId),
            inArray(classes.id, teacherClassIds),
          )
        : eq(classes.schoolId, user.schoolId),
    )
    .orderBy(asc(classes.name));
  const className = new Map(
    classList.map((c) => [c.id, `${c.name}${c.section ? ` (${c.section})` : ""}`]),
  );

  const bank = await db
    .select()
    .from(questionBank)
    .where(
      subjectFilter
        ? and(
            eq(questionBank.schoolId, user.schoolId),
            eq(questionBank.subject, subjectFilter),
          )
        : eq(questionBank.schoolId, user.schoolId),
    )
    .orderBy(desc(questionBank.id))
    .limit(100);
  const counts = {
    mcq: bank.filter((q) => q.type === "mcq").length,
    short: bank.filter((q) => q.type === "short").length,
    long: bank.filter((q) => q.type === "long").length,
  };
  const paperList = await db
    .select()
    .from(papers)
    .where(
      teacherClassIds
        ? and(
            eq(papers.schoolId, user.schoolId),
            inArray(papers.classId, teacherClassIds),
          )
        : eq(papers.schoolId, user.schoolId),
    )
    .orderBy(desc(papers.createdAt))
    .limit(20);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="پیپر بینک"
        subtitle="سوال بینک سے پیپر بنتا ہے — AI سوال نہیں بناتی۔"
      />
      <Alert tone="info">سوال question bank سے آتے ہیں — AI سوال نہیں بناتی۔</Alert>
      {error ? <Alert tone="error">{error}</Alert> : null}
      {ok ? <Alert tone="ok">{ok}</Alert> : null}

      <Card>
        <h2 className="mb-2 text-lg font-bold">پیپر بنائیں (بینک سے)</h2>
        <form action={generatePaper} className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <TextField label="مضمون" name="subject" required placeholder="مثلاً: ریاضی" />
            <label className="flex flex-col gap-1">
              <span className="font-semibold">کلاس</span>
              <select name="classId" required className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
                <option value="">— منتخب کریں —</option>
                {classList.map((c) => (
                  <option key={c.id} value={c.id}>{className.get(c.id)}</option>
                ))}
              </select>
            </label>
            <TextField label="پیپر کا عنوان" name="title" required placeholder="مثلاً: پہلا ٹرم — ریاضی" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <TextField label="MCQ تعداد" name="mcqCount" type="number" min={0} defaultValue={5} />
            <TextField label="مختصر سوال" name="shortCount" type="number" min={0} defaultValue={3} />
            <TextField label="تفصیلی سوال" name="longCount" type="number" min={0} defaultValue={2} />
          </div>
          <p className="text-sm text-zinc-600">
            ہر سوال کے نمبر بینک والے سوال کے نمبر سے آتے ہیں۔ اگر بینک میں کسی قسم کے سوال کم ہوئے تو پیپر نہیں بنے گا اور کمی بتا دی جائے گی۔
          </p>
          <div>
            <SubmitButton label="پیپر بنائیں" />
          </div>
        </form>
      </Card>

      {paperList.length > 0 ? (
        <Card>
          <h2 className="mb-2 text-lg font-bold">بنے ہوئے پیپر</h2>
          <div className="flex flex-col gap-2">
            {paperList.map((p) => (
              <a
                key={p.id}
                href={`/dashboard/papers/${p.id}`}
                className="rounded-lg border border-zinc-200 px-3 py-2 font-semibold text-emerald-800"
              >
                {p.title} — {p.subject} ({className.get(p.classId) ?? ""}) — کل {p.totalMarks} نمبر
              </a>
            ))}
          </div>
        </Card>
      ) : null}

      <Card>
        <h2 className="mb-2 text-lg font-bold">بینک میں سوال شامل کریں</h2>
        <form action={addQuestion} className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <TextField label="مضمون" name="subject" required placeholder="مثلاً: ریاضی" />
            <TextField label="باب / چیپٹر" name="chapter" placeholder="مثلاً: باب 3" />
            <label className="flex flex-col gap-1">
              <span className="font-semibold">قسم</span>
              <select name="type" required className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
                <option value="mcq">MCQ</option>
                <option value="short">مختصر سوال</option>
                <option value="long">تفصیلی سوال</option>
              </select>
            </label>
            <TextField label="نمبر" name="marks" type="number" min={1} required />
            <label className="flex flex-col gap-1">
              <span className="font-semibold">مشکل</span>
              <select name="difficulty" className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
                <option value="easy">آسان</option>
                <option value="medium">درمیانہ</option>
                <option value="hard">مشکل</option>
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">سوال</span>
            <textarea name="questionText" required rows={3} className="rounded-lg border border-zinc-300 bg-white px-4 py-3" />
          </label>
          <TextField label="جواب / جوابی کلید" name="answerKey" placeholder="جواب لکھیں" />
          <div>
            <SubmitButton label="سوال شامل کریں" />
          </div>
        </form>
      </Card>

      <Card>
        <h2 className="mb-2 text-lg font-bold">
          سوال بینک {subjectFilter ? `— ${subjectFilter}` : ""}
        </h2>
        <p className="mb-3 text-sm text-zinc-600">
          MCQ: {counts.mcq} • مختصر: {counts.short} • تفصیلی: {counts.long}
          {subjectFilter ? "" : " (مضمون کے حساب سے دیکھنے کے لیے پیپر فارم میں مضمون لکھ کر فلٹر لگائیں — یا نیچے پہلے 100 سوال دیکھیں)"}
        </p>
        <form method="get" className="mb-3 flex flex-wrap items-end gap-2">
          <TextField label="مضمون سے فلٹر کریں" name="subject" defaultValue={subjectFilter} />
          <SubmitButton label="فلٹر کریں" />
        </form>
        {bank.length === 0 ? (
          <EmptyState text="بینک خالی ہے — اوپر سے پہلا سوال شامل کریں۔" />
        ) : (
          <div className="flex flex-col gap-2">
            {bank.map((q) => (
              <div key={q.id} className="rounded-lg border border-zinc-200 px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong>{TYPE_LABEL[q.type]}</strong> • {q.subject}
                    {q.chapter ? ` • ${q.chapter}` : ""} • {q.marks} نمبر • {q.difficulty}
                  </div>
                  <form action={deleteQuestion}>
                    <input type="hidden" name="questionId" value={q.id} />
                    <button type="submit" className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-700">
                      حذف کریں
                    </button>
                  </form>
                </div>
                <div>{q.questionText}</div>
                {q.answerKey ? (
                  <div className="text-sm text-zinc-600">جواب: {q.answerKey}</div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
