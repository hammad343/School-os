import { eq, and, like } from "drizzle-orm";
import { getDb, hasDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { students, classes } from "@/lib/schema";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  SubmitButton,
  TextField,
} from "@/components/ui";
import { markAlumni, revertAlumni } from "./actions";

export default async function AlumniPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string; ok?: string; q?: string; year?: string }>;
}) {
  const user = await requireRole("principal", "admin");
  const sp = (await searchParams) ?? {};
  const q = (sp.q ?? "").trim();
  const year = /^\d{4}$/.test(sp.year ?? "") ? sp.year! : "";

  if (!hasDb()) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="سابق طلبہ" />
        <Alert tone="warn">DATABASE_URL سیٹ نہیں ہے — ڈیٹا بیس کے بغیر یہ صفحہ نہیں چلے گا۔</Alert>
      </div>
    );
  }
  const db = getDb();
  const classList = await db
    .select()
    .from(classes)
    .where(eq(classes.schoolId, user.schoolId));
  const className = new Map(
    classList.map((c) => [c.id, `${c.name}${c.section ? ` (${c.section})` : ""}`]),
  );

  const conditions = [
    eq(students.schoolId, user.schoolId),
    eq(students.status, "alumni"),
  ];
  if (q) conditions.push(like(students.name, `%${q}%`));
  if (year) conditions.push(eq(students.alumniYear, Number(year)));
  const alumni = await db
    .select()
    .from(students)
    .where(and(...conditions))
    .orderBy(students.name);

  const active = await db
    .select()
    .from(students)
    .where(
      and(eq(students.schoolId, user.schoolId), eq(students.status, "active")),
    )
    .orderBy(students.name);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="سابق طلبہ" subtitle="فارغ التحصیل طلبہ — سال اور رابطے کے ساتھ۔" />
      {sp.error ? <Alert tone="error">{sp.error}</Alert> : null}
      {sp.ok ? <Alert tone="ok">{sp.ok}</Alert> : null}

      <Card>
        <form method="get" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <TextField label="نام سے تلاش کریں" name="q" defaultValue={q} placeholder="نام" />
          <TextField label="سال" name="year" defaultValue={year} placeholder="مثلاً 2025" inputMode="numeric" />
          <div className="flex items-end gap-2">
            <SubmitButton label="تلاش کریں" />
            {q || year ? (
              <a href="/dashboard/alumni" className="rounded-lg border border-zinc-300 px-4 py-3 font-semibold">
                صاف کریں
              </a>
            ) : null}
          </div>
        </form>
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-bold">سابق طلبہ ({alumni.length})</h2>
        {alumni.length === 0 ? (
          <EmptyState text={q || year ? "اس تلاش پر کوئی سابق طالب علم نہیں ملا۔" : "ابھی کوئی سابق طالب علم درج نہیں ہے — نیچے سے کسی فعال طالب علم کو سابق طلبہ میں شامل کریں۔"} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-100 text-sm">
              <thead>
                <tr className="border-b text-right">
                  <th className="py-2">نام</th>
                  <th className="py-2">کلاس</th>
                  <th className="py-2">رول نمبر</th>
                  <th className="py-2">سال</th>
                  <th className="py-2">رابطہ</th>
                  <th className="py-2">اگلا ادارہ</th>
                  <th className="py-2">واپس</th>
                </tr>
              </thead>
              <tbody>
                {alumni.map((a) => (
                  <tr key={a.id} className="border-b border-zinc-100">
                    <td className="py-2 font-semibold">{a.name}</td>
                    <td className="py-2">{className.get(a.classId) ?? "—"}</td>
                    <td className="py-2">{a.rollNo || "—"}</td>
                    <td className="py-2">{a.alumniYear ?? "—"}</td>
                    <td className="py-2">{a.alumniContact || "—"}</td>
                    <td className="py-2">{a.nextInstitution || "—"}</td>
                    <td className="py-2">
                      <form action={revertAlumni}>
                        <input type="hidden" name="studentId" value={a.id} />
                        <button type="submit" className="text-sm text-emerald-700 underline">
                          واپس فعال کریں
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-bold">کسی طالب علم کو سابق طلبہ میں شامل کریں</h2>
        {active.length === 0 ? (
          <EmptyState text="ابھی کوئی فعال طالب علم نہیں ہے۔" />
        ) : (
          <form action={markAlumni} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">طالب علم</span>
              <select name="studentId" required className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
                <option value="">— منتخب کریں —</option>
                {active.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({className.get(s.classId) ?? "—"})
                  </option>
                ))}
              </select>
            </label>
            <TextField label="فارغ التحصیل سال" name="year" type="number" min="1900" max="2100" defaultValue={new Date().getFullYear()} required />
            <TextField label="رابطہ (فون/ای میل)" name="contact" />
            <TextField label="اگلا ادارہ" name="nextInstitution" placeholder="کالج / یونیورسٹی" />
            <div className="flex items-end sm:col-span-4">
              <SubmitButton label="سابق طلبہ میں شامل کریں" />
            </div>
          </form>
        )}
      </Card>
    </div>
  );
}
