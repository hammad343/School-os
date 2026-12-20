import { eq, and, asc } from "drizzle-orm";
import { getDb, hasDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { biseEntries, students, classes } from "@/lib/schema";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  SubmitButton,
  TextField,
} from "@/components/ui";
import { buildBiseList, updateBiseEntry } from "./actions";
import { biseMissing } from "../exams/logic";

const STATUS_LABEL: Record<string, string> = {
  ready: "تیار",
  incomplete: "نامکمل",
  submitted: "جمع کر دی گئی",
};

export default async function BisePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireRole("principal", "admin");
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const year = Number(sp.year ?? 0) || new Date().getFullYear();
  const classId = Number(sp.classId ?? 0) || null;

  if (!hasDb()) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="BISE" subtitle="بورڈ رجسٹریشن فہرست" />
        <Alert tone="warn">DATABASE_URL سیٹ نہیں ہے۔</Alert>
      </div>
    );
  }
  const db = getDb();
  const classList = await db
    .select()
    .from(classes)
    .where(eq(classes.schoolId, user.schoolId))
    .orderBy(asc(classes.name));

  let rows: {
    entry: typeof biseEntries.$inferSelect;
    student: typeof students.$inferSelect;
  }[] = [];
  if (classId) {
    const roster = await db
      .select()
      .from(students)
      .where(
        and(
          eq(students.schoolId, user.schoolId),
          eq(students.classId, classId),
          eq(students.status, "active"),
        ),
      )
      .orderBy(asc(students.rollNo));
    const entries = await db
      .select()
      .from(biseEntries)
      .where(
        and(
          eq(biseEntries.schoolId, user.schoolId),
          eq(biseEntries.examYear, year),
        ),
      );
    const byStudent = new Map(entries.map((e) => [e.studentId, e]));
    rows = roster
      .filter((s) => byStudent.has(s.id))
      .map((s) => ({ entry: byStudent.get(s.id)!, student: s }));
  }
  const readyCount = rows.filter((r) => r.entry.status === "ready").length;
  const incompleteCount = rows.filter((r) => r.entry.status === "incomplete").length;
  const submittedCount = rows.filter((r) => r.entry.status === "submitted").length;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="BISE — بورڈ رجسٹریشن"
        subtitle="فہرست طالب علموں کے ریکارڈ سے خود بنتی ہے۔ تیار ہونے کے لیے B-Form اور تاریخ پیدائش دونوں چاہیے۔"
      />
      {error ? <Alert tone="error">{error}</Alert> : null}
      {ok ? <Alert tone="ok">{ok}</Alert> : null}

      <Card>
        <h2 className="mb-2 text-lg font-bold">رجسٹریشن فہرست بنائیں</h2>
        <form action={buildBiseList} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <TextField
            label="امتحان کا سال"
            name="examYear"
            type="number"
            defaultValue={year}
            required
          />
          <label className="flex flex-col gap-1">
            <span className="font-semibold">کلاس</span>
            <select name="classId" required defaultValue={classId ?? ""} className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
              <option value="">— منتخب کریں —</option>
              {classList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.section ? ` (${c.section})` : ""}
                </option>
              ))}
            </select>
          </label>
          <SubmitButton label="فہرست بنائیں" />
        </form>
        {classId ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <a
              href={`/dashboard/bise/export?year=${year}&classId=${classId}&format=csv`}
              className="rounded-lg bg-zinc-100 px-3 py-2 font-semibold"
            >
              CSV ڈاؤن لوڈ کریں
            </a>
            <a
              href={`/dashboard/bise/export?year=${year}&classId=${classId}&format=txt`}
              className="rounded-lg bg-zinc-100 px-3 py-2 font-semibold"
            >
              سادہ فہرست (متن)
            </a>
          </div>
        ) : null}
      </Card>

      {classId ? (
        rows.length === 0 ? (
          <EmptyState text="اس سال/کلاس کی کوئی فہرست نہیں بنی — اوپر سے فہرست بنائیں۔" />
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3">
              <Card>
                <div className="text-sm text-zinc-500">تیار</div>
                <div className="text-2xl font-bold text-emerald-700">{readyCount}</div>
              </Card>
              <Card>
                <div className="text-sm text-zinc-500">نامکمل</div>
                <div className="text-2xl font-bold text-amber-700">{incompleteCount}</div>
              </Card>
              <Card>
                <div className="text-sm text-zinc-500">جمع کر دی گئی</div>
                <div className="text-2xl font-bold">{submittedCount}</div>
              </Card>
            </div>
            <div className="flex flex-col gap-3">
              {rows.map(({ entry, student }) => {
                const missing = biseMissing(student);
                return (
                  <Card key={entry.id}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong>{student.name}</strong>
                        <span className="text-zinc-600"> ({student.rollNo})</span>
                        <div className="text-sm">
                          حیثیت: <strong>{STATUS_LABEL[entry.status]}</strong>
                          {missing.length > 0 ? (
                            <span className="text-amber-700">
                              {" "}— کمی: {missing.join("، ")}
                            </span>
                          ) : (
                            <span className="text-emerald-700"> — B-Form اور تاریخ پیدائش موجود ہیں</span>
                          )}
                        </div>
                        <div className="text-sm text-zinc-600">
                          چالان: {entry.challanNo ?? "—"} •{" "}
                          {entry.challanPaid ? "چالان ادا شدہ" : "چالان باقی"}
                        </div>
                      </div>
                      <form action={updateBiseEntry} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="entryId" value={entry.id} />
                        <input type="hidden" name="year" value={year} />
                        <input type="hidden" name="classId" value={classId} />
                        <TextField
                          label="چالان نمبر"
                          name="challanNo"
                          defaultValue={entry.challanNo ?? ""}
                          placeholder="مثلاً: 12345"
                        />
                        <label className="flex items-center gap-2 rounded-lg border border-zinc-300 px-3 py-3">
                          <input type="checkbox" name="challanPaid" defaultChecked={entry.challanPaid} />
                          چالان ادا
                        </label>
                        <label className="flex items-center gap-2 rounded-lg border border-zinc-300 px-3 py-3">
                          <input
                            type="checkbox"
                            name="markSubmitted"
                            defaultChecked={entry.status === "submitted"}
                          />
                          بورڈ کو جمع
                        </label>
                        <SubmitButton label="محفوظ کریں" />
                      </form>
                    </div>
                  </Card>
                );
              })}
            </div>
          </>
        )
      ) : (
        <EmptyState text="سال اور کلاس منتخب کر کے فہرست دیکھیں۔" />
      )}
    </div>
  );
}
