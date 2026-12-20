import { redirect } from "next/navigation";
import Link from "next/link";
import { eq, and, inArray, ilike, desc, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { students, classes } from "@/lib/schema";
import { requireRole, getTeacherClassIds } from "@/lib/auth";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  TextField,
  SubmitButton,
} from "@/components/ui";
import { createStudent, createClass, deleteClass } from "./actions";
import { todayStr } from "@/lib/dates";

const STATUS_LABELS: Record<string, string> = {
  active: "فعال",
  alumni: "سابق طالب علم",
  left: "چھوڑ گیا",
};

/**
 * Students list. Role scope is server-side, in the query:
 * a teacher only sees students of their assigned classes, and for teachers
 * B-Form / DOB / address are selected as SQL NULL — never loaded at all.
 */
export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    classId?: string;
    status?: string;
    q?: string;
    error?: string;
    ok?: string;
  }>;
}) {
  const user = await requireRole("principal", "admin", "teacher", "accountant");
  const params = await searchParams;
  const { error, ok } = params;
  const q = (params.q ?? "").trim();
  const statusFilter =
    params.status === "active" ||
    params.status === "alumni" ||
    params.status === "left"
      ? params.status
      : "all";
  const classFilter = Number(params.classId) || null;

  const db = getDb();
  const isTeacher = user.role === "teacher";
  const teacherClassIds = isTeacher
    ? await getTeacherClassIds(user.id)
    : null;

  // Classes the user may see (teacher: assigned only).
  const classRows = await db
    .select()
    .from(classes)
    .where(
      and(
        eq(classes.schoolId, user.schoolId),
        teacherClassIds ? inArray(classes.id, teacherClassIds) : sql`true`,
      ),
    )
    .orderBy(classes.name);

  // Students per class (for the delete guard on the classes card).
  const classCounts = await db
    .select({ classId: students.classId, n: sql<number>`count(*)` })
    .from(students)
    .where(eq(students.schoolId, user.schoolId))
    .groupBy(students.classId);
  const countByClass = new Map(
    classCounts.map((r) => [r.classId, Number(r.n)]),
  );

  // If a teacher has no assigned classes, they see nobody.
  const noAccess = isTeacher && (teacherClassIds?.length ?? 0) === 0;

  const where = and(
    eq(students.schoolId, user.schoolId),
    ...(statusFilter !== "all"
      ? [eq(students.status, statusFilter)]
      : []),
    ...(classFilter ? [eq(students.classId, classFilter)] : []),
    ...(teacherClassIds && teacherClassIds.length > 0
      ? [inArray(students.classId, teacherClassIds)]
      : []),
    ...(q ? [ilike(students.name, `%${q}%`)] : []),
  );

  // Same row shape in both branches; teachers get SQL NULL for the
  // sensitive columns so the values never leave the database.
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

  const rows = noAccess
    ? []
    : await db
        .select({
          id: students.id,
          name: students.name,
          rollNo: students.rollNo,
          guardianName: students.guardianName,
          guardianPhone: students.guardianPhone,
          admissionDate: students.admissionDate,
          status: students.status,
          classId: students.classId,
          className: classes.name,
          classSection: classes.section,
          concessionPercent: students.concessionPercent,
          concessionFixed: students.concessionFixed,
          ...sensitive,
        })
        .from(students)
        .leftJoin(classes, eq(students.classId, classes.id))
        .where(where)
        .orderBy(desc(students.id))
        .limit(200);

  const canCreate = user.role === "principal" || user.role === "admin";

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="طلبہ"
        subtitle={
          isTeacher
            ? "آپ کو صرف اپنی کلاسوں کے طلبہ دکھائے جا رہے ہیں۔ B-Form، تاریخ پیدائش اور پتہ استاد کو نہیں دکھائے جاتے۔"
            : "تمام طلبہ — نیا طالب علم شامل کریں یا تفصیل دیکھیں۔"
        }
      />

      {error ? <Alert tone="error">{error}</Alert> : null}
      {ok ? <Alert tone="ok">{ok}</Alert> : null}

      {/* Filters (GET — no JS needed) */}
      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">کلاس</span>
            <select
              name="classId"
              defaultValue={classFilter ?? ""}
              className="rounded-lg border border-zinc-300 bg-white px-4 py-3"
            >
              <option value="">تمام کلاسیں</option>
              {classRows.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.section ? ` — ${c.section}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">حالت</span>
            <select
              name="status"
              defaultValue={statusFilter}
              className="rounded-lg border border-zinc-300 bg-white px-4 py-3"
            >
              <option value="all">تمام</option>
              <option value="active">فعال</option>
              <option value="alumni">سابق طالب علم</option>
              <option value="left">چھوڑ گیا</option>
            </select>
          </label>
          <TextField
            label="نام سے تلاش"
            name="q"
            defaultValue={q}
            placeholder="نام لکھیں…"
          />
          <SubmitButton label="تلاش کریں" />
        </form>
      </Card>

      {/* Classes (principal / admin only) — a class must exist before any
          student, attendance or fee bill can reference it. */}
      {canCreate ? (
        <Card>
          <h2 className="mb-3 text-lg font-bold">کلاسیں</h2>
          <form action={createClass} className="grid gap-3 md:grid-cols-3">
            <TextField label="کلاس کا نام *" name="name" required placeholder="مثلاً پنجم" />
            <TextField label="سیکشن" name="section" placeholder="مثلاً A" />
            <div className="flex items-end">
              <SubmitButton label="کلاس شامل کریں" />
            </div>
          </form>
          {classRows.length === 0 ? (
            <p className="mt-3 text-sm text-zinc-600">
              ابھی کوئی کلاس نہیں — اوپر سے پہلی کلاس بنائیں۔
            </p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {classRows.map((c) => {
                const n = countByClass.get(c.id) ?? 0;
                return (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 p-3"
                  >
                    <span className="font-bold">
                      {c.name}
                      {c.section ? ` — ${c.section}` : ""}{" "}
                      <span className="font-normal text-zinc-600">
                        ({n} طلبہ)
                      </span>
                    </span>
                    {n === 0 ? (
                      <form action={deleteClass}>
                        <input type="hidden" name="classId" value={c.id} />
                        <button
                          type="submit"
                          className="rounded-lg border border-red-300 px-3 py-1 text-sm text-red-700"
                        >
                          حذف کریں
                        </button>
                      </form>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      ) : null}

      {/* Create form (principal / admin only) */}
      {canCreate ? (
        <Card>
          <h2 className="mb-3 text-lg font-bold">نیا طالب علم شامل کریں</h2>
          {classRows.length === 0 ? (
            <EmptyState text="پہلے کوئی کلاس بنائیں — کلاس کے بغیر طالب علم شامل نہیں ہو سکتا۔" />
          ) : (
            <form action={createStudent} className="grid gap-3 md:grid-cols-2">
              <TextField label="طالب علم کا نام *" name="name" required />
              <TextField label="رول نمبر" name="rollNo" />
              <label className="flex flex-col gap-1">
                <span className="font-semibold">کلاس *</span>
                <select
                  name="classId"
                  required
                  defaultValue=""
                  className="rounded-lg border border-zinc-300 bg-white px-4 py-3"
                >
                  <option value="" disabled>
                    کلاس چنیں
                  </option>
                  {classRows.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.section ? ` — ${c.section}` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <TextField
                label="داخلہ تاریخ *"
                name="admissionDate"
                type="date"
                defaultValue={todayStr()}
                required
              />
              <TextField label="سرپرست کا نام *" name="guardianName" required />
              <TextField
                label="سرپرست کا فون *"
                name="guardianPhone"
                type="tel"
                dir="ltr"
                placeholder="03XX-XXXXXXX"
                required
              />
              <TextField label="B-Form نمبر" name="bForm" dir="ltr" />
              <TextField
                label="تاریخ پیدائش"
                name="dob"
                type="date"
              />
              <TextField label="پتہ" name="address" />
              <TextField
                label="رعایت % (فیس پر)"
                name="concessionPercent"
                type="number"
                min={0}
                max={100}
                defaultValue={0}
              />
              <TextField
                label="رعایت مقررہ رقم (روپے)"
                name="concessionFixed"
                type="number"
                min={0}
                defaultValue={0}
              />
              <TextField label="اسکالرشپ نوٹ" name="scholarshipNote" />
              <div className="md:col-span-2">
                <SubmitButton label="طالب علم محفوظ کریں" />
              </div>
            </form>
          )}
        </Card>
      ) : null}

      {/* List */}
      <Card>
        <h2 className="mb-3 text-lg font-bold">
          طلبہ کی فہرست ({rows.length})
        </h2>
        {rows.length === 0 ? (
          <EmptyState
            text={
              noAccess
                ? "آپ کو ابھی کوئی کلاس تفویض نہیں ہوئی — پرنسپل سے رابطہ کریں۔"
                : "ابھی کوئی طالب علم نہیں ہے۔ اوپر والے فارم سے پہلا طالب علم شامل کریں۔"
            }
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {rows.map((r) => (
              <li
                key={r.id}
                className="rounded-lg border border-zinc-200 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    href={`/dashboard/students/${r.id}`}
                    className="font-bold text-emerald-800 underline"
                  >
                    {r.name}
                  </Link>
                  <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-bold">
                    {STATUS_LABELS[r.status] ?? r.status}
                  </span>
                </div>
                <div className="mt-1 text-sm text-zinc-600">
                  {r.className ?? "—"}
                  {r.classSection ? ` — ${r.classSection}` : ""}
                  {r.rollNo ? ` · رول نمبر ${r.rollNo}` : ""}
                </div>
                <div className="text-sm text-zinc-600">
                  سرپرست: {r.guardianName} ·{" "}
                  <span dir="ltr">{r.guardianPhone}</span>
                </div>
                {r.bForm ? (
                  <div className="text-sm text-zinc-600">
                    B-Form: <span dir="ltr">{r.bForm}</span>
                  </div>
                ) : null}
                {r.dob ? (
                  <div className="text-sm text-zinc-600">
                    تاریخ پیدائش: <span dir="ltr">{r.dob}</span>
                  </div>
                ) : null}
                {r.address ? (
                  <div className="text-sm text-zinc-600">پتہ: {r.address}</div>
                ) : null}
                {(r.concessionPercent > 0 || r.concessionFixed > 0) && (
                  <div className="text-sm text-emerald-700">
                    رعایت: {r.concessionPercent > 0 ? `${r.concessionPercent}%` : ""}
                    {r.concessionPercent > 0 && r.concessionFixed > 0 ? " + " : ""}
                    {r.concessionFixed > 0
                      ? `Rs ${r.concessionFixed.toLocaleString("ur-PK")}`
                      : ""}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
