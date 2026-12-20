import Link from "next/link";
import { eq, and, inArray, desc, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  users,
  students,
  classes,
  parentStudents,
  attendance,
  feeBills,
  marks,
  examSubjects,
  exams,
  homework,
  homeworkSubmissions,
  notices,
} from "@/lib/schema";
import { requireRole, getParentStudentIds } from "@/lib/auth";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  TextField,
  SubmitButton,
} from "@/components/ui";
import { attendanceStats, billStatus } from "@/lib/math";
import { formatGregorian } from "@/lib/dates";
import { createParent, linkParent, unlinkParent } from "./actions";

/**
 * Parent portal.
 * A parent sees ONLY their own linked children (server-side, via
 * parentStudents). Principal/admin manage parent users and links here.
 */
export default async function ParentsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const user = await requireRole("principal", "admin", "parent");
  const { error, ok } = await searchParams;
  const isParent = user.role === "parent";
  const db = getDb();

  // ---- Parent view: own children only ----
  const childIds = isParent ? await getParentStudentIds(user.id) : [];
  const children = isParent
    ? await db
        .select({
          id: students.id,
          name: students.name,
          rollNo: students.rollNo,
          classId: students.classId,
          className: classes.name,
          classSection: classes.section,
          guardianName: students.guardianName,
          status: students.status,
        })
        .from(students)
        .leftJoin(classes, eq(students.classId, classes.id))
        .where(
          and(
            eq(students.schoolId, user.schoolId),
            childIds.length > 0
              ? inArray(students.id, childIds)
              : sql`false`,
          ),
        )
        .orderBy(students.name)
    : [];

  // Per-child data, loaded only for linked children.
  const childData = new Map<
    number,
    {
      att: ReturnType<typeof attendanceStats>;
      bills: typeof feeBills.$inferSelect[];
      examSummaries: {
        examName: string;
        obtained: number;
        total: number;
      }[];
      hw: {
        title: string;
        subject: string;
        dueDate: string;
        submitted: boolean;
      }[];
    }
  >();
  for (const c of children) {
    const attRows = await db
      .select({ status: attendance.status })
      .from(attendance)
      .where(eq(attendance.studentId, c.id));
    const bills = await db
      .select()
      .from(feeBills)
      .where(eq(feeBills.studentId, c.id))
      .orderBy(desc(feeBills.month))
      .limit(6);
    const markRows = await db
      .select({
        examName: exams.name,
        totalMarks: examSubjects.totalMarks,
        obtained: marks.obtained,
      })
      .from(marks)
      .innerJoin(examSubjects, eq(marks.subjectId, examSubjects.id))
      .innerJoin(exams, eq(marks.examId, exams.id))
      .where(eq(marks.studentId, c.id));
    const examMap = new Map<string, { obtained: number; total: number }>();
    for (const m of markRows) {
      const cur = examMap.get(m.examName) ?? { obtained: 0, total: 0 };
      cur.obtained += m.obtained;
      cur.total += m.totalMarks;
      examMap.set(m.examName, cur);
    }
    const hwRows = await db
      .select({
        title: homework.title,
        subject: homework.subject,
        dueDate: homework.dueDate,
        submitted: homeworkSubmissions.submitted,
      })
      .from(homework)
      .leftJoin(
        homeworkSubmissions,
        and(
          eq(homeworkSubmissions.homeworkId, homework.id),
          eq(homeworkSubmissions.studentId, c.id),
        ),
      )
      .where(eq(homework.classId, c.classId))
      .orderBy(desc(homework.dueDate))
      .limit(10);
    childData.set(c.id, {
      att: attendanceStats(attRows),
      bills,
      examSummaries: [...examMap.entries()].map(([examName, v]) => ({
        examName,
        ...v,
      })),
      hw: hwRows.map((h) => ({ ...h, submitted: h.submitted ?? false })),
    });
  }

  const noticeList = isParent
    ? await db
        .select()
        .from(notices)
        .where(
          and(
            eq(notices.schoolId, user.schoolId),
            inArray(notices.audience, ["all", "parents"]),
          ),
        )
        .orderBy(desc(notices.date))
        .limit(10)
    : [];

  // ---- Admin view: all parents + all students for linking ----
  const parentUsers = !isParent
    ? await db
        .select()
        .from(users)
        .where(
          and(
            eq(users.schoolId, user.schoolId),
            eq(users.role, "parent"),
          ),
        )
        .orderBy(users.name)
    : [];
  const allStudents = !isParent
    ? await db
        .select({
          id: students.id,
          name: students.name,
          className: classes.name,
        })
        .from(students)
        .leftJoin(classes, eq(students.classId, classes.id))
        .where(
          and(
            eq(students.schoolId, user.schoolId),
            eq(students.status, "active"),
          ),
        )
        .orderBy(students.name)
        .limit(300)
    : [];
  const links = !isParent
    ? await db
        .select({
          parentId: parentStudents.parentId,
          studentId: parentStudents.studentId,
          studentName: students.name,
        })
        .from(parentStudents)
        .innerJoin(students, eq(parentStudents.studentId, students.id))
        .where(eq(students.schoolId, user.schoolId))
    : [];
  const linksByParent = new Map<number, typeof links>();
  for (const l of links) {
    const arr = linksByParent.get(l.parentId) ?? [];
    arr.push(l);
    linksByParent.set(l.parentId, arr);
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="والدین پورٹل"
        subtitle={
          isParent
            ? "آپ کو صرف اپنے بچوں کی معلومات دکھائی جا رہی ہیں۔"
            : "والدین کے اکاؤنٹ بنائیں اور بچوں سے منسلک کریں۔"
        }
      />

      {error ? <Alert tone="error">{error}</Alert> : null}
      {ok ? <Alert tone="ok">{ok}</Alert> : null}

      {/* ================= PARENT VIEW ================= */}
      {isParent ? (
        <>
          {children.length === 0 ? (
            <Card>
              <EmptyState text="آپ سے ابھی کوئی بچہ منسلک نہیں ہے — اسکول انتظامیہ سے رابطہ کریں۔" />
            </Card>
          ) : (
            children.map((c) => {
              const d = childData.get(c.id);
              if (!d) return null;
              const due = d.bills.reduce(
                (a, b) => a + Math.max(0, b.totalAmount - b.amountPaid),
                0,
              );
              return (
                <Card key={c.id}>
                  <h2 className="text-lg font-bold">
                    {c.name} — {c.className ?? "—"}
                    {c.classSection ? ` — ${c.classSection}` : ""}
                    {c.rollNo ? ` · رول نمبر ${c.rollNo}` : ""}
                  </h2>

                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    <div>
                      <h3 className="font-bold">حاضری</h3>
                      <p>
                        {d.att.percent}% ({d.att.counted} دن گنے گئے)
                        {d.att.flagged ? (
                          <span className="font-bold text-red-700">
                            {" "}
                            — 75% سے کم!
                          </span>
                        ) : null}
                      </p>
                    </div>
                    <div>
                      <h3 className="font-bold">فیس</h3>
                      {d.bills.length === 0 ? (
                        <p className="text-sm text-zinc-500">
                          ابھی کوئی فیس بل نہیں ہے۔
                        </p>
                      ) : (
                        <>
                          <p className="font-bold">
                            کل بقایا: Rs {due.toLocaleString("ur-PK")}
                          </p>
                          <ul className="text-sm text-zinc-600">
                            {d.bills.map((b) => (
                              <li
                                key={b.id}
                                className="flex justify-between gap-2"
                              >
                                <span dir="ltr">{b.month}</span>
                                <span>
                                  Rs{" "}
                                  {Math.max(
                                    0,
                                    b.totalAmount - b.amountPaid,
                                  ).toLocaleString("ur-PK")}{" "}
                                  بقایا ·{" "}
                                  {billStatus(b.totalAmount, b.amountPaid)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                    </div>
                    <div>
                      <h3 className="font-bold">نتائج</h3>
                      {d.examSummaries.length === 0 ? (
                        <p className="text-sm text-zinc-500">
                          ابھی کوئی نمبر درج نہیں ہوئے۔
                        </p>
                      ) : (
                        <ul className="text-sm text-zinc-600">
                          {d.examSummaries.map((e) => (
                            <li
                              key={e.examName}
                              className="flex justify-between gap-2"
                            >
                              <span>{e.examName}</span>
                              <span dir="ltr">
                                {e.obtained}/{e.total} (
                                {e.total > 0
                                  ? Math.round((e.obtained / e.total) * 100)
                                  : 0}
                                %)
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <h3 className="font-bold">ہوم ورک</h3>
                      {d.hw.length === 0 ? (
                        <p className="text-sm text-zinc-500">
                          ابھی کوئی ہوم ورک نہیں ہے۔
                        </p>
                      ) : (
                        <ul className="text-sm text-zinc-600">
                          {d.hw.map((h, i) => (
                            <li key={i} className="flex justify-between gap-2">
                              <span>
                                {h.subject}: {h.title}
                              </span>
                              <span>
                                {h.submitted ? "جمع ✓" : "باقی"} ·{" "}
                                <span dir="ltr">{h.dueDate}</span>
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })
          )}

          <Card>
            <h2 className="mb-3 text-lg font-bold">نوٹس بورڈ</h2>
            {noticeList.length === 0 ? (
              <EmptyState text="ابھی کوئی نوٹس نہیں ہے۔" />
            ) : (
              <ul className="flex flex-col gap-2">
                {noticeList.map((n) => (
                  <li key={n.id} className="border-b border-zinc-100 pb-2">
                    <strong>{n.title}</strong>{" "}
                    <span className="text-sm text-zinc-500">
                      {formatGregorian(n.date)}
                    </span>
                    <div className="text-sm text-zinc-600">{n.text}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      ) : null}

      {/* ================= ADMIN VIEW ================= */}
      {!isParent ? (
        <>
          <Card>
            <h2 className="mb-3 text-lg font-bold">
              نیا والدین اکاؤنٹ بنائیں
            </h2>
            <form action={createParent} className="grid gap-3 md:grid-cols-2">
              <TextField label="والدین کا نام *" name="name" required />
              <TextField
                label="فون *"
                name="phone"
                type="tel"
                dir="ltr"
                placeholder="03XX-XXXXXXX"
                required
              />
              <TextField
                label="PIN (4–6 ہندسے) *"
                name="pin"
                type="password"
                inputMode="numeric"
                dir="ltr"
                maxLength={6}
                required
              />
              <div className="md:col-span-2">
                <span className="font-semibold">
                  بچے منسلک کریں (ایک سے زیادہ چن سکتے ہیں)
                </span>
                {allStudents.length === 0 ? (
                  <p className="text-sm text-zinc-500">
                    ابھی کوئی فعال طالب علم نہیں ہے۔
                  </p>
                ) : (
                  <div className="mt-1 flex flex-wrap gap-3">
                    {allStudents.map((s) => (
                      <label
                        key={s.id}
                        className="flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-2"
                      >
                        <input
                          type="checkbox"
                          name="studentId"
                          value={s.id}
                          className="h-4 w-4"
                        />
                        {s.name} ({s.className ?? "—"})
                      </label>
                    ))}
                  </div>
                )}
              </div>
              <p className="text-sm text-zinc-600 md:col-span-2">
                PIN والدین کو خود بتائیں — یہ یہاں محفوظ نہیں دکھایا جاتا۔
              </p>
              <div className="md:col-span-2">
                <SubmitButton label="والدین اکاؤنٹ بنائیں" />
              </div>
            </form>
          </Card>

          <Card>
            <h2 className="mb-3 text-lg font-bold">
              موجودہ والدین سے بچہ منسلک کریں
            </h2>
            {parentUsers.length === 0 || allStudents.length === 0 ? (
              <EmptyState text="پہلے والدین اکاؤنٹ اور طالب علم دونوں ہوں۔" />
            ) : (
              <form action={linkParent} className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">والدین</span>
                  <select
                    name="parentId"
                    required
                    defaultValue=""
                    className="rounded-lg border border-zinc-300 bg-white px-4 py-3"
                  >
                    <option value="" disabled>
                      والدین چنیں
                    </option>
                    {parentUsers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.phone ?? "—"})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">طالب علم</span>
                  <select
                    name="studentId"
                    required
                    defaultValue=""
                    className="rounded-lg border border-zinc-300 bg-white px-4 py-3"
                  >
                    <option value="" disabled>
                      طالب علم چنیں
                    </option>
                    {allStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.className ?? "—"})
                      </option>
                    ))}
                  </select>
                </label>
                <SubmitButton label="منسلک کریں" />
              </form>
            )}
          </Card>

          <Card>
            <h2 className="mb-3 text-lg font-bold">
              والدین کی فہرست ({parentUsers.length})
            </h2>
            {parentUsers.length === 0 ? (
              <EmptyState text="ابھی کوئی والدین اکاؤنٹ نہیں ہے۔" />
            ) : (
              <ul className="flex flex-col gap-3">
                {parentUsers.map((p) => {
                  const kids = linksByParent.get(p.id) ?? [];
                  return (
                    <li
                      key={p.id}
                      className="rounded-lg border border-zinc-200 p-3"
                    >
                      <div className="font-bold">
                        {p.name} · <span dir="ltr">{p.phone ?? "—"}</span>
                      </div>
                      {kids.length === 0 ? (
                        <p className="text-sm text-zinc-500">
                          کوئی بچہ منسلک نہیں ہے۔
                        </p>
                      ) : (
                        <ul className="mt-1 flex flex-col gap-1">
                          {kids.map((k) => (
                            <li
                              key={k.studentId}
                              className="flex flex-wrap items-center justify-between gap-2 text-sm"
                            >
                              <Link
                                href={`/dashboard/students/${k.studentId}`}
                                className="text-emerald-800 underline"
                              >
                                {k.studentName}
                              </Link>
                              <form action={unlinkParent}>
                                <input
                                  type="hidden"
                                  name="parentId"
                                  value={p.id}
                                />
                                <input
                                  type="hidden"
                                  name="studentId"
                                  value={k.studentId}
                                />
                                <button
                                  type="submit"
                                  className="rounded bg-red-100 px-3 py-1 text-xs font-bold text-red-700"
                                >
                                  لنک ختم کریں
                                </button>
                              </form>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}
