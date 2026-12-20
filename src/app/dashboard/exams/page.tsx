import { redirect } from "next/navigation";
import { eq, and, inArray, asc } from "drizzle-orm";
import { getDb, hasDb } from "@/lib/db";
import { requireRole, getTeacherClassIds } from "@/lib/auth";
import { exams, examSubjects, marks, students, classes } from "@/lib/schema";
import { formatGregorian } from "@/lib/dates";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  SubmitButton,
  TextField,
} from "@/components/ui";
import { createExam, deleteExam, addSubject, deleteSubject, saveMarks } from "./actions";
import { rankMerit } from "./logic";

export default async function ExamsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireRole("principal", "admin", "teacher");
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const selExamId = Number(sp.exam ?? 0) || null;
  const selSubjectId = Number(sp.subject ?? 0) || null;
  const meritExamId = Number(sp.merit ?? 0) || null;

  if (!hasDb()) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="امتحانات و نتائج" />
        <Alert tone="warn">DATABASE_URL سیٹ نہیں ہے — ڈیٹا بیس کے بغیر امتحانات نہیں دکھائے جا سکتے۔</Alert>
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
  const className = new Map(classList.map((c) => [c.id, `${c.name}${c.section ? ` (${c.section})` : ""}`]));

  const examList = await db
    .select()
    .from(exams)
    .where(
      teacherClassIds
        ? and(
            eq(exams.schoolId, user.schoolId),
            inArray(exams.classId, teacherClassIds),
          )
        : eq(exams.schoolId, user.schoolId),
    )
    .orderBy(asc(exams.date));

  const selExam = selExamId
    ? examList.find((e) => e.id === selExamId) ?? null
    : null;
  const subjects = selExam
    ? await db
        .select()
        .from(examSubjects)
        .where(eq(examSubjects.examId, selExam.id))
        .orderBy(asc(examSubjects.id))
    : [];
  const selSubject = selSubjectId
    ? subjects.find((s) => s.id === selSubjectId) ?? null
    : null;

  // Marks grid data: roster + saved marks for the chosen subject.
  const roster = selExam
    ? await db
        .select()
        .from(students)
        .where(
          and(
            eq(students.schoolId, user.schoolId),
            eq(students.classId, selExam.classId),
            eq(students.status, "active"),
          ),
        )
        .orderBy(asc(students.rollNo))
    : [];
  const savedMarks = new Map<number, number>();
  if (selExam && selSubject) {
    const rows = await db
      .select()
      .from(marks)
      .where(
        and(
          eq(marks.examId, selExam.id),
          eq(marks.subjectId, selSubject.id),
        ),
      );
    rows.forEach((r) => savedMarks.set(r.studentId, r.obtained));
  }

  // Merit list: total obtained / total possible per student, ranked by %.
  let merit: ReturnType<typeof rankMerit> = [];
  if (meritExamId) {
    const exam = examList.find((e) => e.id === meritExamId);
    if (exam) {
      const subs = await db
        .select()
        .from(examSubjects)
        .where(eq(examSubjects.examId, exam.id));
      const totalMax = subs.reduce((s, x) => s + x.totalMarks, 0);
      const mRows = await db
        .select()
        .from(marks)
        .where(eq(marks.examId, exam.id));
      const byStudent = new Map<number, number>();
      mRows.forEach((m) =>
        byStudent.set(m.studentId, (byStudent.get(m.studentId) ?? 0) + m.obtained),
      );
      const studs = await db
        .select()
        .from(students)
        .where(
          and(
            eq(students.schoolId, user.schoolId),
            eq(students.classId, exam.classId),
            eq(students.status, "active"),
          ),
        );
      merit = rankMerit(
        studs.map((s) => ({
          studentId: s.id,
          name: s.name,
          rollNo: s.rollNo,
          obtained: byStudent.get(s.id) ?? 0,
          total: totalMax,
        })),
      );
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="امتحانات و نتائج"
        subtitle="امتحان بنائیں، مضامین اور کل نمبر طے کریں، نمبر درج کریں، رپورٹ کارڈ اور میرٹ لسٹ دیکھیں۔"
      />
      {error ? <Alert tone="error">{error}</Alert> : null}
      {ok ? <Alert tone="ok">{ok}</Alert> : null}

      <Card>
        <h2 className="mb-2 text-lg font-bold">نیا امتحان</h2>
        <form action={createExam} className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <TextField label="امتحان کا نام" name="name" required placeholder="مثلاً: پہلا ٹرم" />
            <label className="flex flex-col gap-1">
              <span className="font-semibold">کلاس</span>
              <select name="classId" required className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
                <option value="">— منتخب کریں —</option>
                {classList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {className.get(c.id)}
                  </option>
                ))}
              </select>
            </label>
            <TextField label="تاریخ" name="date" type="date" />
          </div>
          <div>
            <SubmitButton label="امتحان بنائیں" />
          </div>
        </form>
      </Card>

      {examList.length === 0 ? (
        <EmptyState text="ابھی کوئی امتحان نہیں ہے — اوپر سے پہلا امتحان بنائیں۔" />
      ) : (
        <div className="flex flex-col gap-3">
          {examList.map((e) => (
            <Card key={e.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong className="text-lg">{e.name}</strong>
                  <span className="text-zinc-600">
                    {" "}— {className.get(e.classId) ?? ""}{e.date ? ` — ${formatGregorian(e.date)}` : ""}
                  </span>
                </div>
                <div className="no-print flex flex-wrap gap-2">
                  <a href={`/dashboard/exams?exam=${e.id}`} className="rounded-lg bg-zinc-100 px-3 py-2 font-semibold">
                    مضامین / نمبر
                  </a>
                  <a href={`/dashboard/exams?merit=${e.id}`} className="rounded-lg bg-zinc-100 px-3 py-2 font-semibold">
                    میرٹ لسٹ
                  </a>
                  <form action={deleteExam}>
                    <input type="hidden" name="examId" value={e.id} />
                    <button type="submit" className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-700">
                      حذف کریں
                    </button>
                  </form>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {meritExamId && merit.length > 0 ? (
        <Card>
          <h2 className="mb-2 text-lg font-bold">
            میرٹ لسٹ — {examList.find((e) => e.id === meritExamId)?.name ?? ""}
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-80 text-start">
              <thead>
                <tr className="border-b">
                  <th className="py-2 text-start">رینک</th>
                  <th className="py-2 text-start">طالب علم</th>
                  <th className="py-2 text-start">رول نمبر</th>
                  <th className="py-2 text-start">حاصل / کل</th>
                  <th className="py-2 text-start">فیصد</th>
                </tr>
              </thead>
              <tbody>
                {merit.map((m) => (
                  <tr key={m.studentId} className="border-b border-zinc-100">
                    <td className="py-2 font-bold">{m.rank}</td>
                    <td className="py-2">
                      <a
                        className="text-emerald-800 underline"
                        href={`/dashboard/exams/${meritExamId}/report/${m.studentId}`}
                      >
                        {m.name}
                      </a>
                    </td>
                    <td className="py-2">{m.rollNo}</td>
                    <td className="py-2">
                      {m.obtained} / {m.total}
                    </td>
                    <td className="py-2">{m.percent}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
      {meritExamId && merit.length === 0 ? (
        <Alert tone="info">اس امتحان کے لیے ابھی کوئی نمبر درج نہیں ہوئے۔</Alert>
      ) : null}

      {selExam ? (
        <Card>
          <h2 className="mb-2 text-lg font-bold">
            {selExam.name} — مضامین اور نمبر ({className.get(selExam.classId) ?? ""})
          </h2>
          <form action={addSubject} className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <input type="hidden" name="examId" value={selExam.id} />
            <TextField label="مضمون" name="subjectName" required placeholder="مثلاً: ریاضی" />
            <TextField label="کل نمبر" name="totalMarks" type="number" min={1} required />
            <SubmitButton label="مضمون شامل کریں" />
          </form>
          {subjects.length === 0 ? (
            <EmptyState text="ابھی کوئی مضمون نہیں — پہلے مضمون اور کل نمبر شامل کریں۔" />
          ) : (
            <div className="mb-4 flex flex-wrap gap-2">
              {subjects.map((s) => (
                <span key={s.id} className="inline-flex items-center gap-2 rounded-full bg-zinc-100 px-3 py-1">
                  <a href={`/dashboard/exams?exam=${selExam.id}&subject=${s.id}`}>
                    {s.name} ({s.totalMarks})
                  </a>
                  <form action={deleteSubject} className="inline">
                    <input type="hidden" name="examId" value={selExam.id} />
                    <input type="hidden" name="subjectId" value={s.id} />
                    <button type="submit" className="text-red-700" title="حذف کریں">✕</button>
                  </form>
                </span>
              ))}
            </div>
          )}

          {selSubject ? (
            <form action={saveMarks}>
              <input type="hidden" name="examId" value={selExam.id} />
              <input type="hidden" name="subjectId" value={selSubject.id} />
              <h3 className="mb-2 font-bold">
                نمبر درج کریں — {selSubject.name} (کل {selSubject.totalMarks})
              </h3>
              {roster.length === 0 ? (
                <EmptyState text="اس کلاس میں ابھی کوئی فعال طالب علم نہیں ہے۔" />
              ) : (
                <>
                  <div className="flex flex-col gap-2">
                    {roster.map((s) => (
                      <label key={s.id} className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 px-3 py-2">
                        <span>
                          {s.name} <span className="text-zinc-500">({s.rollNo})</span>
                        </span>
                        <input
                          type="number"
                          name={`mark_${s.id}`}
                          min={0}
                          max={selSubject.totalMarks}
                          defaultValue={savedMarks.get(s.id) ?? ""}
                          placeholder={`0–${selSubject.totalMarks}`}
                          className="w-24 rounded-lg border border-zinc-300 px-3 py-2"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="mt-3">
                    <SubmitButton label="نمبر محفوظ کریں" />
                  </div>
                </>
              )}
            </form>
          ) : (
            <p className="text-zinc-500">نمبر درج کرنے کے لیے اوپر کسی مضمون پر کلک کریں۔</p>
          )}

          {roster.length > 0 ? (
            <div className="mt-4">
              <h3 className="mb-2 font-bold">رپورٹ کارڈ</h3>
              <div className="flex flex-wrap gap-2">
                {roster.map((s) => (
                  <a
                    key={s.id}
                    href={`/dashboard/exams/${selExam.id}/report/${s.id}`}
                    className="rounded-lg bg-emerald-50 px-3 py-2 font-semibold text-emerald-800"
                  >
                    {s.name}
                  </a>
                ))}
              </div>
            </div>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
