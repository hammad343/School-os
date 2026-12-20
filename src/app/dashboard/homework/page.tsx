import { eq, and, inArray, asc, desc } from "drizzle-orm";
import { getDb, hasDb } from "@/lib/db";
import { requireRole, getTeacherClassIds, getParentStudentIds } from "@/lib/auth";
import { homework, homeworkSubmissions, students, classes } from "@/lib/schema";
import { formatGregorian } from "@/lib/dates";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  SubmitButton,
  TextField,
} from "@/components/ui";
import { createHomework, deleteHomework, markSubmission } from "./actions";

export default async function HomeworkPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireRole("principal", "admin", "teacher", "parent");
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const isParent = user.role === "parent";

  if (!hasDb()) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="ہوم ورک" />
        <Alert tone="warn">DATABASE_URL سیٹ نہیں ہے۔</Alert>
      </div>
    );
  }
  const db = getDb();
  const teacherClassIds =
    user.role === "teacher" ? await getTeacherClassIds(user.id) : null;
  const parentStudentIds = isParent
    ? await getParentStudentIds(user.id)
    : null;

  // Classes visible to this user (server-side scope).
  const classList = await db
    .select()
    .from(classes)
    .where(eq(classes.schoolId, user.schoolId))
    .orderBy(asc(classes.name));
  let visibleClassIds = classList.map((c) => c.id);
  if (teacherClassIds) visibleClassIds = teacherClassIds;
  if (isParent) {
    const kids =
      parentStudentIds && parentStudentIds.length > 0
        ? await db
            .select()
            .from(students)
            .where(inArray(students.id, parentStudentIds))
        : [];
    visibleClassIds = [...new Set(kids.map((k) => k.classId))];
  }
  const className = new Map(
    classList.map((c) => [c.id, `${c.name}${c.section ? ` (${c.section})` : ""}`]),
  );

  const hwList =
    visibleClassIds.length > 0
      ? await db
          .select()
          .from(homework)
          .where(
            and(
              eq(homework.schoolId, user.schoolId),
              inArray(homework.classId, visibleClassIds),
            ),
          )
          .orderBy(desc(homework.dueDate))
          .limit(30)
      : [];

  // Per-homework roster + submission status.
  const detail: {
    hw: typeof homework.$inferSelect;
    rows: { student: typeof students.$inferSelect; submitted: boolean }[];
  }[] = [];
  for (const hw of hwList) {
    let roster: (typeof students.$inferSelect)[] = [];
    if (isParent) {
      roster =
        parentStudentIds && parentStudentIds.length > 0
          ? await db
              .select()
              .from(students)
              .where(
                and(
                  inArray(students.id, parentStudentIds),
                  eq(students.classId, hw.classId),
                ),
              )
          : [];
    } else {
      roster = await db
        .select()
        .from(students)
        .where(
          and(
            eq(students.schoolId, user.schoolId),
            eq(students.classId, hw.classId),
            eq(students.status, "active"),
          ),
        )
        .orderBy(asc(students.rollNo));
    }
    const subs = roster.length
      ? await db
          .select()
          .from(homeworkSubmissions)
          .where(
            and(
              eq(homeworkSubmissions.homeworkId, hw.id),
              inArray(
                homeworkSubmissions.studentId,
                roster.map((s) => s.id),
              ),
            ),
          )
      : [];
    const subMap = new Map(subs.map((s) => [s.studentId, s.submitted]));
    detail.push({
      hw,
      rows: roster.map((s) => ({
        student: s,
        submitted: subMap.get(s.id) ?? false,
      })),
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="ہوم ورک"
        subtitle={
          isParent
            ? "صرف آپ کے بچوں کا ہوم ورک دکھایا جا رہا ہے۔"
            : "ہوم ورک دیں اور ہر طالب علم کی جمع شدہ / زیر التواء حیثیت دیکھیں۔"
        }
      />
      {error ? <Alert tone="error">{error}</Alert> : null}
      {ok ? <Alert tone="ok">{ok}</Alert> : null}

      {!isParent ? (
        <Card>
          <h2 className="mb-2 text-lg font-bold">نیا ہوم ورک</h2>
          <form action={createHomework} className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">کلاس</span>
                <select name="classId" required className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
                  <option value="">— منتخب کریں —</option>
                  {classList
                    .filter((c) => visibleClassIds.includes(c.id))
                    .map((c) => (
                      <option key={c.id} value={c.id}>{className.get(c.id)}</option>
                    ))}
                </select>
              </label>
              <TextField label="مضمون" name="subject" required placeholder="مثلاً: ریاضی" />
              <TextField label="عنوان" name="title" required placeholder="مثلاً: مشق 3.2 مکمل کریں" />
              <TextField label="آخری تاریخ" name="dueDate" type="date" required />
            </div>
            <div>
              <SubmitButton label="ہوم ورک دیں" />
            </div>
          </form>
        </Card>
      ) : null}

      {detail.length === 0 ? (
        <EmptyState
          text={
            isParent
              ? "آپ کے بچوں کے لیے ابھی کوئی ہوم ورک نہیں ہے۔"
              : "ابھی کوئی ہوم ورک نہیں ہے۔"
          }
        />
      ) : (
        <div className="flex flex-col gap-3">
          {detail.map(({ hw, rows }) => {
            const done = rows.filter((r) => r.submitted).length;
            return (
              <Card key={hw.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong className="text-lg">{hw.title}</strong>
                    <div className="text-sm text-zinc-600">
                      {hw.subject} • {className.get(hw.classId) ?? ""} • آخری تاریخ:{" "}
                      {formatGregorian(hw.dueDate)} • {done}/{rows.length} جمع شدہ
                    </div>
                  </div>
                  {!isParent ? (
                    <form action={deleteHomework}>
                      <input type="hidden" name="homeworkId" value={hw.id} />
                      <button type="submit" className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-700">
                        حذف کریں
                      </button>
                    </form>
                  ) : null}
                </div>
                {rows.length === 0 ? (
                  <p className="mt-2 text-zinc-500">اس کلاس میں کوئی طالب علم نہیں ہے۔</p>
                ) : (
                  <div className="mt-3 flex flex-col gap-2">
                    {rows.map(({ student, submitted }) => (
                      <div
                        key={student.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 px-3 py-2"
                      >
                        <span>
                          {student.name}{" "}
                          <span className="text-zinc-500">({student.rollNo})</span>
                        </span>
                        <span className="flex items-center gap-2">
                          <span
                            className={
                              submitted ? "font-semibold text-emerald-700" : "font-semibold text-amber-700"
                            }
                          >
                            {submitted ? "جمع شدہ" : "زیر التواء"}
                          </span>
                          {!isParent ? (
                            <form action={markSubmission} className="inline">
                              <input type="hidden" name="homeworkId" value={hw.id} />
                              <input type="hidden" name="studentId" value={student.id} />
                              <input type="hidden" name="received" value={submitted ? "0" : "1"} />
                              <button
                                type="submit"
                                className="rounded-lg bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-800"
                              >
                                {submitted ? "واپس زیر التواء کریں" : "موصول نشان کریں"}
                              </button>
                            </form>
                          ) : null}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
