import { eq, and, inArray, gte, lte, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  students,
  classes,
  attendance,
  attendanceCodes,
  schools,
} from "@/lib/schema";
import {
  requireRole,
  getTeacherClassIds,
  getParentStudentIds,
} from "@/lib/auth";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  SubmitButton,
} from "@/components/ui";
import { attendanceStats } from "@/lib/math";
import { todayStr } from "@/lib/dates";
import { waLink, absenceMessage } from "@/lib/whatsapp";
import {
  saveAttendance,
  markAllPresent,
  generateCode,
  redeemCode,
} from "./actions";

const STATUS_LABELS: Record<string, string> = {
  present: "حاضر",
  absent: "غیر حاضر",
  leave: "رخصت",
  half: "آدھا دن",
};

/**
 * Attendance: class + date register, one-tap "sab hazir", monthly % with
 * <75% flag, WhatsApp absence links, and the 6-digit code redemption form.
 * Teachers only see their assigned classes (server-side, in the query).
 * Parents only see the code-redemption form + their own children's %.
 */
export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{
    classId?: string;
    date?: string;
    error?: string;
    ok?: string;
  }>;
}) {
  const user = await requireRole(
    "principal",
    "admin",
    "teacher",
    "parent",
  );
  const params = await searchParams;
  const { error, ok } = params;
  const date = params.date || todayStr();
  const classFilter = Number(params.classId) || null;
  const isParent = user.role === "parent";
  const isTeacher = user.role === "teacher";

  const db = getDb();
  const [school] = await db
    .select({ name: schools.name })
    .from(schools)
    .where(eq(schools.id, user.schoolId))
    .limit(1);
  const schoolName = school?.name ?? "School OS";

  const teacherClassIds = isTeacher
    ? await getTeacherClassIds(user.id)
    : null;

  // Classes the staff user may see.
  const classRows = isParent
    ? []
    : await db
        .select()
        .from(classes)
        .where(
          and(
            eq(classes.schoolId, user.schoolId),
            teacherClassIds
              ? inArray(classes.id, teacherClassIds)
              : sql`true`,
          ),
        )
        .orderBy(classes.name);

  const selectedClass =
    classFilter && !isParent
      ? classRows.find((c) => c.id === classFilter) ?? null
      : null;

  // Register data for the selected class + date.
  const classStudents = selectedClass
    ? await db
        .select()
        .from(students)
        .where(
          and(
            eq(students.classId, selectedClass.id),
            eq(students.schoolId, user.schoolId),
            eq(students.status, "active"),
          ),
        )
        .orderBy(students.name)
    : [];

  const dayRows = selectedClass
    ? await db
        .select()
        .from(attendance)
        .where(
          and(
            eq(attendance.classId, selectedClass.id),
            eq(attendance.date, date),
          ),
        )
    : [];
  const dayStatus = new Map(dayRows.map((r) => [r.studentId, r.status]));

  // Monthly % per student (month of the chosen date), <75% flagged.
  const month = date.slice(0, 7);
  const monthRows = selectedClass
    ? await db
        .select({ studentId: attendance.studentId, status: attendance.status })
        .from(attendance)
        .where(
          and(
            eq(attendance.classId, selectedClass.id),
            gte(attendance.date, `${month}-01`),
            lte(attendance.date, `${month}-31`),
          ),
        )
    : [];
  const monthByStudent = new Map<number, { status: string }[]>();
  for (const r of monthRows) {
    const arr = monthByStudent.get(r.studentId) ?? [];
    arr.push({ status: r.status });
    monthByStudent.set(r.studentId, arr);
  }

  // Today's code for the selected class + date (if any).
  const [codeRow] = selectedClass
    ? await db
        .select()
        .from(attendanceCodes)
        .where(
          and(
            eq(attendanceCodes.classId, selectedClass.id),
            eq(attendanceCodes.date, date),
          ),
        )
        .limit(1)
    : [undefined];

  // Parent view: their linked children + each child's monthly %.
  const parentChildIds = isParent ? await getParentStudentIds(user.id) : [];
  const parentChildren = isParent
    ? await db
        .select({
          id: students.id,
          name: students.name,
          classId: students.classId,
          className: classes.name,
        })
        .from(students)
        .leftJoin(classes, eq(students.classId, classes.id))
        .where(
          and(
            eq(students.schoolId, user.schoolId),
            parentChildIds.length > 0
              ? inArray(students.id, parentChildIds)
              : sql`false`,
          ),
        )
        .orderBy(students.name)
    : [];
  const parentMonthRows = isParent
    ? await db
        .select({ studentId: attendance.studentId, status: attendance.status })
        .from(attendance)
        .where(
          and(
            eq(attendance.schoolId, user.schoolId),
            parentChildIds.length > 0
              ? inArray(attendance.studentId, parentChildIds)
              : sql`false`,
            gte(attendance.date, `${month}-01`),
            lte(attendance.date, `${month}-31`),
          ),
        )
    : [];
  const parentMonthByStudent = new Map<number, { status: string }[]>();
  for (const r of parentMonthRows) {
    const arr = parentMonthByStudent.get(r.studentId) ?? [];
    arr.push({ status: r.status });
    parentMonthByStudent.set(r.studentId, arr);
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="حاضری"
        subtitle={
          isParent
            ? "استاد کا دیا ہوا 6 ہندسوں کا کوڈ درج کر کے اپنے بچے کی حاضری لگائیں۔"
            : "کلاس اور تاریخ چنیں، پھر ہر طالب علم کی حاضری لگائیں۔"
        }
      />

      {error ? <Alert tone="error">{error}</Alert> : null}
      {ok ? <Alert tone="ok">{ok}</Alert> : null}

      {/* ---- Parent: code redemption ---- */}
      {isParent ? (
        <>
          <Card>
            <h2 className="mb-3 text-lg font-bold">کوڈ سے حاضری لگائیں</h2>
            {parentChildren.length === 0 ? (
              <EmptyState text="آپ سے ابھی کوئی بچہ منسلک نہیں ہے — اسکول انتظامیہ سے رابطہ کریں۔" />
            ) : (
              <form action={redeemCode} className="grid gap-3 md:grid-cols-3">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">بچہ *</span>
                  <select
                    name="studentId"
                    required
                    defaultValue=""
                    className="rounded-lg border border-zinc-300 bg-white px-4 py-3"
                  >
                    <option value="" disabled>
                      بچہ چنیں
                    </option>
                    {parentChildren.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.className ?? "—"})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">6 ہندسوں کا کوڈ *</span>
                  <input
                    name="code"
                    required
                    inputMode="numeric"
                    dir="ltr"
                    maxLength={6}
                    placeholder="مثلاً 482915"
                    className="rounded-lg border border-zinc-300 bg-white px-4 py-3"
                  />
                </label>
                <div className="flex items-end">
                  <SubmitButton label="حاضری لگائیں" />
                </div>
              </form>
            )}
            <p className="mt-2 text-sm text-zinc-600">
              ایک کوڈ ایک بچے کے لیے ایک دن میں صرف ایک بار استعمال ہو سکتا
              ہے۔ دوسری بار وہی کوڈ درج کرنے پر "پہلے ہی لگ چکی ہے" بتایا جائے
              گا۔
            </p>
          </Card>

          <Card>
            <h2 className="mb-3 text-lg font-bold">
              میرے بچوں کی حاضری — <span dir="ltr">{month}</span>
            </h2>
            {parentChildren.length === 0 ? (
              <EmptyState text="ابھی کوئی بچہ منسلک نہیں ہے۔" />
            ) : (
              <ul className="flex flex-col gap-2">
                {parentChildren.map((c) => {
                  const st = attendanceStats(
                    (parentMonthByStudent.get(c.id) ?? []) as {
                      status: "present" | "absent" | "leave" | "half";
                    }[],
                  );
                  return (
                    <li
                      key={c.id}
                      className="flex flex-wrap justify-between gap-2 rounded-lg border border-zinc-200 p-3"
                    >
                      <span className="font-bold">
                        {c.name} ({c.className ?? "—"})
                      </span>
                      <span>
                        {st.percent}%{" "}
                        {st.flagged ? (
                          <span className="font-bold text-red-700">
                            — 75% سے کم!
                          </span>
                        ) : (
                          <span className="text-emerald-700">— ٹھیک ہے</span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </>
      ) : null}

      {/* ---- Staff: class + date picker ---- */}
      {!isParent ? (
        <>
          <Card>
            <form method="get" className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">کلاس</span>
                <select
                  name="classId"
                  defaultValue={selectedClass?.id ?? ""}
                  className="rounded-lg border border-zinc-300 bg-white px-4 py-3"
                >
                  <option value="">کلاس چنیں</option>
                  {classRows.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.section ? ` — ${c.section}` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">تاریخ</span>
                <input
                  type="date"
                  name="date"
                  defaultValue={date}
                  className="rounded-lg border border-zinc-300 bg-white px-4 py-3"
                />
              </label>
              <SubmitButton label="دکھائیں" />
            </form>
            {isTeacher && classRows.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-500">
                آپ کو ابھی کوئی کلاس تفویض نہیں ہوئی — پرنسپل سے رابطہ کریں۔
              </p>
            ) : null}
          </Card>

          {selectedClass ? (
            <>
              {/* Code generation */}
              <Card>
                <h2 className="mb-2 text-lg font-bold">
                  حاضری کوڈ — {selectedClass.name} ·{" "}
                  <span dir="ltr">{date}</span>
                </h2>
                {codeRow ? (
                  <p className="text-lg">
                    آج کا کوڈ:{" "}
                    <strong dir="ltr" className="text-2xl tracking-widest">
                      {codeRow.code}
                    </strong>{" "}
                    <span className="text-sm text-zinc-600">
                      (طلبہ/والدین اسے نیچے درج کر سکتے ہیں)
                    </span>
                  </p>
                ) : (
                  <p className="text-zinc-600">
                    اس کلاس اور تاریخ کے لیے ابھی کوئی کوڈ نہیں بنا۔
                  </p>
                )}
                <form action={generateCode} className="mt-3">
                  <input type="hidden" name="classId" value={selectedClass.id} />
                  <input type="hidden" name="date" value={date} />
                  <SubmitButton
                    label={codeRow ? "نیا کوڈ بنائیں" : "کوڈ بنائیں"}
                  />
                </form>
              </Card>

              {/* Register */}
              {classStudents.length === 0 ? (
                <Card>
                  <EmptyState text="اس کلاس میں ابھی کوئی فعال طالب علم نہیں ہے۔" />
                </Card>
              ) : (
                <Card>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-bold">
                      رجسٹر — {selectedClass.name} ·{" "}
                      <span dir="ltr">{date}</span> ({classStudents.length}{" "}
                      طلبہ)
                    </h2>
                    <form action={markAllPresent}>
                      <input
                        type="hidden"
                        name="classId"
                        value={selectedClass.id}
                      />
                      <input type="hidden" name="date" value={date} />
                      <button
                        type="submit"
                        className="rounded-lg bg-emerald-700 px-5 py-3 font-bold text-white shadow"
                      >
                        سب حاضر
                      </button>
                    </form>
                  </div>
                  <form action={saveAttendance} className="flex flex-col gap-3">
                    <input
                      type="hidden"
                      name="classId"
                      value={selectedClass.id}
                    />
                    <input type="hidden" name="date" value={date} />
                    <ul className="flex flex-col gap-3">
                      {classStudents.map((s) => {
                        const st = attendanceStats(
                          (monthByStudent.get(s.id) ?? []) as {
                            status:
                              | "present"
                              | "absent"
                              | "leave"
                              | "half";
                          }[],
                        );
                        const current = dayStatus.get(s.id) ?? "present";
                        return (
                          <li
                            key={s.id}
                            className="rounded-lg border border-zinc-200 p-3"
                          >
                            <input
                              type="hidden"
                              name="studentId"
                              value={s.id}
                            />
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold">{s.name}</span>
                              <span className="text-sm text-zinc-600">
                                ماہانہ: {st.percent}%{" "}
                                {st.flagged ? (
                                  <span className="font-bold text-red-700">
                                    — 75% سے کم!
                                  </span>
                                ) : null}
                              </span>
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <select
                                name={`status-${s.id}`}
                                defaultValue={current}
                                className="rounded-lg border border-zinc-300 bg-white px-4 py-2"
                              >
                                {(Object.keys(STATUS_LABELS) as (keyof typeof STATUS_LABELS)[]).map(
                                  (k) => (
                                    <option key={k} value={k}>
                                      {STATUS_LABELS[k]}
                                    </option>
                                  ),
                                )}
                              </select>
                              {current === "absent" ? (
                                <a
                                  href={waLink(
                                    s.guardianPhone,
                                    absenceMessage(schoolName, s.name, date),
                                  )}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="rounded-lg bg-green-600 px-4 py-2 text-sm font-bold text-white"
                                >
                                  واٹس ایپ پر سرپرست کو بتائیں
                                </a>
                              ) : null}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    <div className="sticky bottom-0 bg-white pt-2">
                      <SubmitButton label="حاضری محفوظ کریں" />
                    </div>
                  </form>
                </Card>
              )}
            </>
          ) : (
            <Card>
              <EmptyState text="حاضری لگانے کے لیے اوپر سے کلاس چنیں۔" />
            </Card>
          )}
        </>
      ) : null}
    </div>
  );
}
