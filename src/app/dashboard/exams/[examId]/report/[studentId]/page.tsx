import { redirect } from "next/navigation";
import { eq, and } from "drizzle-orm";
import { getDb, hasDb } from "@/lib/db";
import { requireRole, getTeacherClassIds } from "@/lib/auth";
import { exams, examSubjects, marks, students } from "@/lib/schema";
import { formatGregorian } from "@/lib/dates";
import { PageHeader, Card, Alert, EmptyState } from "@/components/ui";
import { reportTotals } from "../../../logic";
import { PrintButton } from "../../../print-button";

export default async function ReportCardPage({
  params,
}: {
  params: Promise<{ examId: string; studentId: string }>;
}) {
  const user = await requireRole("principal", "admin", "teacher");
  const { examId, studentId } = await params;
  const examIdNum = Number(examId);
  const studentIdNum = Number(studentId);
  if (!Number.isFinite(examIdNum) || !Number.isFinite(studentIdNum))
    redirect("/dashboard/exams");
  if (!hasDb()) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="رپورٹ کارڈ" />
        <Alert tone="warn">DATABASE_URL سیٹ نہیں ہے۔</Alert>
      </div>
    );
  }
  const db = getDb();
  const [exam] = await db
    .select()
    .from(exams)
    .where(and(eq(exams.id, examIdNum), eq(exams.schoolId, user.schoolId)))
    .limit(1);
  if (!exam) redirect("/dashboard/exams");
  if (user.role === "teacher") {
    const allowed = await getTeacherClassIds(user.id);
    if (!allowed.includes(exam.classId)) redirect("/login");
  }
  const [student] = await db
    .select()
    .from(students)
    .where(
      and(
        eq(students.id, studentIdNum),
        eq(students.schoolId, user.schoolId),
        eq(students.classId, exam.classId),
      ),
    )
    .limit(1);
  if (!student) redirect(`/dashboard/exams?exam=${exam.id}`);

  const subjects = await db
    .select()
    .from(examSubjects)
    .where(eq(examSubjects.examId, exam.id));
  const markRows = await db
    .select()
    .from(marks)
    .where(
      and(eq(marks.examId, exam.id), eq(marks.studentId, student.id)),
    );
  const bySubject = new Map(markRows.map((m) => [m.subjectId, m.obtained]));
  const rows = subjects.map((s) => ({
    name: s.name,
    obtained: bySubject.get(s.id) ?? null,
    totalMarks: s.totalMarks,
  }));
  const totals = reportTotals(
    rows.map((r) => ({ obtained: r.obtained ?? 0, totalMarks: r.totalMarks })),
  );
  const entered = rows.filter((r) => r.obtained !== null).length;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={`رپورٹ کارڈ — ${student.name}`}
        subtitle={`${exam.name}${exam.date ? ` — ${formatGregorian(exam.date)}` : ""} • رول نمبر ${student.rollNo}`}
        action={<PrintButton label="پرنٹ کریں" />}
      />
      {subjects.length === 0 ? (
        <EmptyState text="اس امتحان میں ابھی کوئی مضمون نہیں ہے۔" />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full min-w-80 text-start">
              <thead>
                <tr className="border-b">
                  <th className="py-2 text-start">مضمون</th>
                  <th className="py-2 text-start">حاصل نمبر</th>
                  <th className="py-2 text-start">کل نمبر</th>
                  <th className="py-2 text-start">فیصد</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.name} className="border-b border-zinc-100">
                    <td className="py-2">{r.name}</td>
                    <td className="py-2">{r.obtained ?? "—"}</td>
                    <td className="py-2">{r.totalMarks}</td>
                    <td className="py-2">
                      {r.obtained !== null
                        ? `${Math.round((r.obtained / r.totalMarks) * 1000) / 10}%`
                        : "—"}
                    </td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <td className="py-2">کل</td>
                  <td className="py-2">{totals.obtained}</td>
                  <td className="py-2">{totals.total}</td>
                  <td className="py-2">{totals.percent}%</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm text-zinc-600">
            {entered} / {subjects.length} مضامین کے نمبر درج ہوئے ہیں۔
            {entered < subjects.length
              ? " جن مضامین کے نمبر نہیں درج ہوئے، وہ کل میں صفر شمار ہوئے ہیں۔"
              : ""}
          </p>
          <div className="no-print mt-4">
            <a href={`/dashboard/exams?exam=${exam.id}`} className="text-emerald-800 underline">
              ← امتحان پر واپس جائیں
            </a>
          </div>
        </Card>
      )}
    </div>
  );
}
