import Link from "next/link";
import { eq, desc } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { students, classes } from "@/lib/schema";
import { requireRole } from "@/lib/auth";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  TextField,
  SubmitButton,
} from "@/components/ui";
import { createAdmission } from "./actions";
import { todayStr } from "@/lib/dates";

/** New admission: student + optional parent user (phone + PIN). */
export default async function AdmissionsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const user = await requireRole("principal", "admin");
  const { error, ok } = await searchParams;
  const db = getDb();

  const classRows = await db
    .select()
    .from(classes)
    .where(eq(classes.schoolId, user.schoolId))
    .orderBy(classes.name);

  const recent = await db
    .select({
      id: students.id,
      name: students.name,
      rollNo: students.rollNo,
      className: classes.name,
      admissionDate: students.admissionDate,
    })
    .from(students)
    .leftJoin(classes, eq(students.classId, classes.id))
    .where(eq(students.schoolId, user.schoolId))
    .orderBy(desc(students.id))
    .limit(10);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="نئے داخلے"
        subtitle="نیا طالب علم شامل کریں — چاہیں تو اسی وقت والدین کا پورٹل اکاؤنٹ بھی بنا دیں۔"
      />

      {error ? <Alert tone="error">{error}</Alert> : null}
      {ok ? <Alert tone="ok">{ok}</Alert> : null}

      <Card>
        <h2 className="mb-3 text-lg font-bold">داخلہ فارم</h2>
        {classRows.length === 0 ? (
          <EmptyState text="پہلے کوئی کلاس بنائیں — کلاس کے بغیر داخلہ نہیں ہو سکتا۔" />
        ) : (
          <form action={createAdmission} className="grid gap-3 md:grid-cols-2">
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
            <TextField label="تاریخ پیدائش" name="dob" type="date" />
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

            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 md:col-span-2">
              <label className="flex items-center gap-2 font-bold">
                <input type="checkbox" name="makeParent" className="h-5 w-5" />
                والدین کا پورٹل اکاؤنٹ بھی بنائیں
              </label>
              <p className="mt-1 text-sm text-zinc-600">
                والدین اسی فون نمبر اور PIN سے لاگ ان کر کے اپنے بچے کی حاضری،
                فیس اور نتائج دیکھ سکیں گے۔ PIN والدین کو خود بتائیں — یہ یہاں
                محفوظ نہیں دکھایا جاتا۔
              </p>
              <div className="mt-3 grid gap-3 md:grid-cols-3">
                <TextField label="والدین کا نام" name="parentName" />
                <TextField
                  label="والدین کا فون"
                  name="parentPhone"
                  type="tel"
                  dir="ltr"
                  placeholder="03XX-XXXXXXX"
                />
                <TextField
                  label="والدین کا PIN (4–6 ہندسے)"
                  name="parentPin"
                  type="password"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={6}
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <SubmitButton label="داخلہ مکمل کریں" />
            </div>
          </form>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-bold">حالیہ داخلے</h2>
        {recent.length === 0 ? (
          <EmptyState text="ابھی کوئی داخلہ نہیں ہوا۔" />
        ) : (
          <ul className="flex flex-col gap-2">
            {recent.map((s) => (
              <li key={s.id} className="flex flex-wrap justify-between gap-2 border-b border-zinc-100 pb-2">
                <Link
                  href={`/dashboard/students/${s.id}`}
                  className="font-bold text-emerald-800 underline"
                >
                  {s.name}
                </Link>
                <span className="text-sm text-zinc-600">
                  {s.className ?? "—"}
                  {s.rollNo ? ` · رول نمبر ${s.rollNo}` : ""} ·{" "}
                  <span dir="ltr">{s.admissionDate}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
