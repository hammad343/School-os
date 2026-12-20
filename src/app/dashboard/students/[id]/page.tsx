import { redirect } from "next/navigation";
import Link from "next/link";
import { eq, and, desc, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  students,
  classes,
  attendance,
  feeBills,
  marks,
  examSubjects,
  exams,
} from "@/lib/schema";
import { requireRole, getTeacherClassIds } from "@/lib/auth";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  TextField,
  SubmitButton,
} from "@/components/ui";
import { attendanceStats, billStatus } from "@/lib/math";
import { markAlumni } from "../actions";

const STATUS_LABELS: Record<string, string> = {
  active: "فعال",
  alumni: "سابق طالب علم",
  left: "چھوڑ گیا",
};

/**
 * Student detail: attendance %, fee summary, marks summary.
 * Teacher scope is enforced in the query (class must be assigned) and
 * B-Form / DOB / address are selected as SQL NULL for teachers.
 */
export default async function StudentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const user = await requireRole("principal", "admin", "teacher", "accountant");
  const { id } = await params;
  const { error, ok } = await searchParams;
  const studentId = Number(id);
  if (!studentId) redirect("/dashboard/students");

  const db = getDb();
  const isTeacher = user.role === "teacher";
  const teacherClassIds = isTeacher
    ? await getTeacherClassIds(user.id)
    : null;

  const sensitive = isTeacher
    ? {
        bForm: sql<string | null>`NULL`,
        dob: sql<string | null>`NULL`,
        address: sql<string | null>`NULL`,
      }
    : {
        bForm: students.bForm,
        dob: students.dob,
        address: students.address,
      };

  const [row] = await db
    .select({
      id: students.id,
      name: students.name,
      rollNo: students.rollNo,
      guardianName: students.guardianName,
      guardianPhone: students.guardianPhone,
      admissionDate: students.admissionDate,
      status: students.status,
      alumniYear: students.alumniYear,
      alumniContact: students.alumniContact,
      nextInstitution: students.nextInstitution,
      classId: students.classId,
      className: classes.name,
      classSection: classes.section,
      concessionPercent: students.concessionPercent,
      concessionFixed: students.concessionFixed,
      scholarshipNote: students.scholarshipNote,
      ...sensitive,
    })
    .from(students)
    .leftJoin(classes, eq(students.classId, classes.id))
    .where(
      and(
        eq(students.id, studentId),
        eq(students.schoolId, user.schoolId),
      ),
    )
    .limit(1);

  if (!row) redirect("/dashboard/students");
  // Teacher may only open students of their assigned classes.
  if (isTeacher && !(teacherClassIds ?? []).includes(row.classId)) {
    redirect("/dashboard/students");
  }

  const attRows = await db
    .select({ status: attendance.status })
    .from(attendance)
    .where(eq(attendance.studentId, studentId));
  const att = attendanceStats(attRows);

  const bills = await db
    .select()
    .from(feeBills)
    .where(eq(feeBills.studentId, studentId))
    .orderBy(desc(feeBills.month));
  const totalBilled = bills.reduce((a, b) => a + b.totalAmount, 0);
  const totalPaid = bills.reduce((a, b) => a + b.amountPaid, 0);
  const totalDue = Math.max(0, totalBilled - totalPaid);

  const markRows = await db
    .select({
      examName: exams.name,
      subjectName: examSubjects.name,
      totalMarks: examSubjects.totalMarks,
      obtained: marks.obtained,
    })
    .from(marks)
    .innerJoin(examSubjects, eq(marks.subjectId, examSubjects.id))
    .innerJoin(exams, eq(marks.examId, exams.id))
    .where(eq(marks.studentId, studentId))
    .orderBy(desc(exams.id));

  // Group marks per exam.
  const examMap = new Map<
    string,
    { obtained: number; total: number; subjects: typeof markRows }
  >();
  for (const m of markRows) {
    const cur = examMap.get(m.examName) ?? { obtained: 0, total: 0, subjects: [] };
    cur.obtained += m.obtained;
    cur.total += m.totalMarks;
    cur.subjects.push(m);
    examMap.set(m.examName, cur);
  }
  const examSummaries = [...examMap.entries()];

  const canAlumni =
    (user.role === "principal" || user.role === "admin") &&
    row.status === "active";

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={row.name}
        subtitle={`${row.className ?? "—"}${row.classSection ? ` — ${row.classSection}` : ""}${row.rollNo ? ` · رول نمبر ${row.rollNo}` : ""}`}
        action={
          <Link
            href="/dashboard/students"
            className="rounded-lg bg-zinc-200 px-4 py-2 font-bold"
          >
            واپس طلبہ کی فہرست
          </Link>
        }
      />

      {error ? <Alert tone="error">{error}</Alert> : null}
      {ok ? <Alert tone="ok">{ok}</Alert> : null}

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <h2 className="mb-2 font-bold">حاضری</h2>
          <div className="text-3xl font-bold">{att.percent}%</div>
          <p className="text-sm text-zinc-600">
            {att.counted} دن گنے گئے · حاضر {att.present} دن
          </p>
          {att.flagged ? (
            <p className="mt-2 font-bold text-red-700">
              حاضری 75% سے کم ہے — توجہ چاہیے۔
            </p>
          ) : (
            <p className="mt-2 text-emerald-700">حاضری ٹھیک ہے۔</p>
          )}
        </Card>
        <Card>
          <h2 className="mb-2 font-bold">فیس خلاصہ</h2>
          <div className="text-sm text-zinc-600">
            کل بل: Rs {totalBilled.toLocaleString("ur-PK")}
          </div>
          <div className="text-sm text-zinc-600">
            جمع شدہ: Rs {totalPaid.toLocaleString("ur-PK")}
          </div>
          <div className="text-lg font-bold">
            بقایا: Rs {totalDue.toLocaleString("ur-PK")}
          </div>
          {bills.length === 0 ? (
            <p className="text-sm text-zinc-500">ابھی کوئی فیس بل نہیں ہے۔</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {bills.slice(0, 5).map((b) => (
                <li key={b.id} className="flex justify-between gap-2">
                  <span dir="ltr">{b.month}</span>
                  <span>
                    Rs {(b.totalAmount - b.amountPaid).toLocaleString("ur-PK")}{" "}
                    بقایا · {billStatus(b.totalAmount, b.amountPaid)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="mb-2 font-bold">طالب علم کی معلومات</h2>
          <div className="text-sm text-zinc-600">
            حالت: {STATUS_LABELS[row.status] ?? row.status}
          </div>
          <div className="text-sm text-zinc-600">
            سرپرست: {row.guardianName} ·{" "}
            <span dir="ltr">{row.guardianPhone}</span>
          </div>
          <div className="text-sm text-zinc-600">
            داخلہ: <span dir="ltr">{row.admissionDate}</span>
          </div>
          {row.bForm ? (
            <div className="text-sm text-zinc-600">
              B-Form: <span dir="ltr">{row.bForm}</span>
            </div>
          ) : null}
          {row.dob ? (
            <div className="text-sm text-zinc-600">
              تاریخ پیدائش: <span dir="ltr">{row.dob}</span>
            </div>
          ) : null}
          {row.address ? (
            <div className="text-sm text-zinc-600">پتہ: {row.address}</div>
          ) : null}
          {isTeacher ? (
            <p className="mt-2 text-sm text-zinc-500">
              B-Form، تاریخ پیدائش اور پتہ استاد کو نہیں دکھائے جاتے۔
            </p>
          ) : null}
          {(row.concessionPercent > 0 || row.concessionFixed > 0) && (
            <div className="text-sm text-emerald-700">
              رعایت: {row.concessionPercent > 0 ? `${row.concessionPercent}%` : ""}
              {row.concessionPercent > 0 && row.concessionFixed > 0 ? " + " : ""}
              {row.concessionFixed > 0
                ? `Rs ${row.concessionFixed.toLocaleString("ur-PK")}`
                : ""}
              {row.scholarshipNote ? ` · ${row.scholarshipNote}` : ""}
            </div>
          )}
          {row.status === "alumni" ? (
            <div className="mt-2 text-sm text-zinc-600">
              سابق طالب علم — سال {row.alumniYear}
              {row.nextInstitution ? ` · اگلا ادارہ: ${row.nextInstitution}` : ""}
              {row.alumniContact ? ` · رابطہ: ${row.alumniContact}` : ""}
            </div>
          ) : null}
        </Card>
      </div>

      {/* Marks summary */}
      <Card>
        <h2 className="mb-3 text-lg font-bold">نتائج کا خلاصہ</h2>
        {examSummaries.length === 0 ? (
          <EmptyState text="ابھی کوئی نمبر درج نہیں ہوئے۔" />
        ) : (
          <ul className="flex flex-col gap-3">
            {examSummaries.map(([examName, s]) => (
              <li key={examName} className="rounded-lg border border-zinc-200 p-3">
                <div className="flex flex-wrap justify-between gap-2 font-bold">
                  <span>{examName}</span>
                  <span dir="ltr">
                    {s.obtained}/{s.total} (
                    {s.total > 0
                      ? Math.round((s.obtained / s.total) * 100)
                      : 0}
                    %)
                  </span>
                </div>
                <ul className="mt-1 text-sm text-zinc-600">
                  {s.subjects.map((sub, i) => (
                    <li key={i} className="flex justify-between gap-2">
                      <span>{sub.subjectName}</span>
                      <span dir="ltr">
                        {sub.obtained}/{sub.totalMarks}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Mark as alumni */}
      {canAlumni ? (
        <Card>
          <h2 className="mb-3 text-lg font-bold">سابق طالب علم بنائیں</h2>
          <form action={markAlumni} className="grid gap-3 md:grid-cols-2">
            <input type="hidden" name="studentId" value={row.id} />
            <TextField
              label="سابق طالب علم کا سال *"
              name="alumniYear"
              type="number"
              min={2000}
              max={2100}
              defaultValue={new Date().getFullYear()}
              required
            />
            <TextField label="رابطہ (فون)" name="alumniContact" type="tel" dir="ltr" />
            <TextField label="اگلا ادارہ" name="nextInstitution" />
            <div className="md:col-span-2">
              <SubmitButton label="سابق طالب علم قرار دیں" />
            </div>
          </form>
        </Card>
      ) : null}
    </div>
  );
}
