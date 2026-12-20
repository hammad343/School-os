import { eq, and, inArray, asc } from "drizzle-orm";
import { getDb, hasDb } from "@/lib/db";
import { requireRole, getTeacherClassIds } from "@/lib/auth";
import { timetable, classes, users } from "@/lib/schema";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  SubmitButton,
  TextField,
} from "@/components/ui";
import { setCell, clearCell, generateTimetableAction } from "./actions";
import { PrintButton } from "../exams/print-button";

const DAYS = ["پیر", "منگل", "بدھ", "جمعرات", "جمعہ", "ہفتہ"];
const PERIODS = [1, 2, 3, 4, 5, 6];

export default async function TimetablePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireRole("principal", "admin", "teacher");
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const classId = Number(sp.classId ?? 0) || null;

  if (!hasDb()) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="ٹائم ٹیبل" />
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
  const teachers = await db
    .select()
    .from(users)
    .where(
      and(eq(users.schoolId, user.schoolId), eq(users.role, "teacher")),
    )
    .orderBy(asc(users.name));
  const teacherName = new Map(teachers.map((t) => [t.id, t.name]));

  const rows = classId
    ? await db
        .select()
        .from(timetable)
        .where(eq(timetable.classId, classId))
    : [];
  const cell = new Map(rows.map((r) => [`${r.day}-${r.period}`, r]));
  const selClass = classList.find((c) => c.id === classId) ?? null;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="ٹائم ٹیبل"
        subtitle="ہفتہ وار جدول — پیر تا ہفتہ۔ مشکل مضامین (ریاضی، سائنس) پہلے دو پیریڈ میں رکھے جاتے ہیں۔"
        action={selClass ? <PrintButton label="پرنٹ کریں" /> : undefined}
      />
      {error ? <Alert tone="error">{error}</Alert> : null}
      {ok ? <Alert tone="ok">{ok}</Alert> : null}

      <Card>
        <form method="get" className="flex flex-col gap-3 sm:flex-row sm:items-end">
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
          <SubmitButton label="دکھائیں" />
        </form>
      </Card>

      {selClass ? (
        <>
          <Card>
            <h2 className="mb-2 text-lg font-bold">
              {selClass.name}
              {selClass.section ? ` (${selClass.section})` : ""} — ہفتہ وار جدول
            </h2>
            {rows.length === 0 ? (
              <EmptyState text="ابھی کوئی ٹائم ٹیبل نہیں — نیچے دستی طور پر بھریں یا جنریٹر استعمال کریں۔" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-130 text-start text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="py-2 text-start">دن / پیریڈ</th>
                      {PERIODS.map((p) => (
                        <th key={p} className="py-2 text-start">پیریڈ {p}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {DAYS.map((d, day) => (
                      <tr key={d} className="border-b border-zinc-100 align-top">
                        <td className="py-2 font-bold">{d}</td>
                        {PERIODS.map((p) => {
                          const c = cell.get(`${day}-${p}`);
                          return (
                            <td key={p} className="py-2 pe-2">
                              {c ? (
                                <div>
                                  <div className="font-semibold">{c.subject}</div>
                                  <div className="text-xs text-zinc-600">
                                    {c.teacherId ? teacherName.get(c.teacherId) ?? "" : ""}
                                    {c.room ? ` • ${c.room}` : ""}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-zinc-400">—</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card>
            <h2 className="mb-2 text-lg font-bold">خانہ بدلیں (دستی)</h2>
            <form action={setCell} className="flex flex-col gap-3">
              <input type="hidden" name="classId" value={selClass.id} />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">دن</span>
                  <select name="day" required className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
                    {DAYS.map((d, i) => (
                      <option key={d} value={i}>{d}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">پیریڈ</span>
                  <select name="period" required className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
                    {PERIODS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </label>
                <TextField label="مضمون" name="subject" required placeholder="مثلاً: ریاضی" />
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">استاد</span>
                  <select name="teacherId" className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
                    <option value="">— کوئی نہیں —</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </label>
                <TextField label="کمرہ" name="room" placeholder="مثلاً: کمرہ 3" />
              </div>
              <div>
                <SubmitButton label="محفوظ کریں" />
              </div>
            </form>
            <form action={clearCell} className="mt-3 flex flex-wrap items-end gap-2">
              <input type="hidden" name="classId" value={selClass.id} />
              <label className="flex flex-col gap-1">
                <span className="font-semibold">دن</span>
                <select name="day" required className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
                  {DAYS.map((d, i) => (
                    <option key={d} value={i}>{d}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">پیریڈ</span>
                <select name="period" required className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
                  {PERIODS.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </label>
              <button type="submit" className="rounded-lg bg-red-50 px-6 py-3 font-bold text-red-700">
                خانہ خالی کریں
              </button>
            </form>
          </Card>

          <Card>
            <h2 className="mb-2 text-lg font-bold">جنریٹر — خودکار ٹائم ٹیبل</h2>
            <p className="mb-3 text-sm text-zinc-600">
              ہر مضمون کے ہفتہ وار پیریڈ لکھیں۔ جنریٹر ایک ہی دن+پیریڈ میں استاد، کلاس یا کمرہ دو بار نہیں رکھتا؛
              ریاضی اور سائنس پہلے دو پیریڈ میں ترجیح پاتے ہیں۔ یہ اس کلاس کا پرانا ٹائم ٹیبل بدل دے گا۔
            </p>
            <form action={generateTimetableAction} className="flex flex-col gap-3">
              <input type="hidden" name="classId" value={selClass.id} />
              <TextField label="روزانہ پیریڈ" name="periodsPerDay" type="number" min={1} max={8} defaultValue={6} />
              <div className="flex flex-col gap-2">
                {Array.from({ length: 6 }, (_, i) => (
                  <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <input
                      name={`subject_${i}`}
                      placeholder={`مضمون ${i + 1}`}
                      defaultValue={i === 0 ? "ریاضی" : i === 1 ? "سائنس" : i === 2 ? "اردو" : i === 3 ? "انگریزی" : ""}
                      className="rounded-lg border border-zinc-300 bg-white px-3 py-2"
                    />
                    <input
                      name={`count_${i}`}
                      type="number"
                      min={0}
                      max={36}
                      placeholder="ہفتہ وار پیریڈ"
                      defaultValue={i < 4 ? 5 : ""}
                      className="rounded-lg border border-zinc-300 bg-white px-3 py-2"
                    />
                    <select name={`teacher_${i}`} className="rounded-lg border border-zinc-300 bg-white px-3 py-2">
                      <option value="">— استاد —</option>
                      {teachers.map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                    <input name={`room_${i}`} placeholder="کمرہ" className="rounded-lg border border-zinc-300 bg-white px-3 py-2" />
                  </div>
                ))}
              </div>
              <div>
                <SubmitButton label="ٹائم ٹیبل بنائیں" />
              </div>
            </form>
          </Card>
        </>
      ) : (
        <EmptyState text="ٹائم ٹیبل دیکھنے کے لیے کلاس منتخب کریں۔" />
      )}
    </div>
  );
}
