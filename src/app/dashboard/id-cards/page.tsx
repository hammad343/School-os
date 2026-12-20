import { eq, and } from "drizzle-orm";
import { getDb, hasDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { students, classes, schools } from "@/lib/schema";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  SubmitButton,
} from "@/components/ui";
import { uploadPhoto, removePhoto } from "./actions";
import { PrintButton } from "./print-button";

export default async function IdCardsPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string; ok?: string; classId?: string }>;
}) {
  const user = await requireRole("principal", "admin");
  const sp = (await searchParams) ?? {};
  const classId = /^\d+$/.test(sp.classId ?? "") ? Number(sp.classId) : null;

  if (!hasDb()) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="شناختی کارڈ" />
        <Alert tone="warn">DATABASE_URL سیٹ نہیں ہے — ڈیٹا بیس کے بغیر یہ صفحہ نہیں چلے گا۔</Alert>
      </div>
    );
  }
  const db = getDb();
  const [school] = await db
    .select()
    .from(schools)
    .where(eq(schools.id, user.schoolId))
    .limit(1);
  const classList = await db
    .select()
    .from(classes)
    .where(eq(classes.schoolId, user.schoolId))
    .orderBy(classes.name);
  const className = new Map(
    classList.map((c) => [c.id, `${c.name}${c.section ? ` (${c.section})` : ""}`]),
  );

  const conditions = [
    eq(students.schoolId, user.schoolId),
    eq(students.status, "active"),
  ];
  if (classId) conditions.push(eq(students.classId, classId));
  const list = await db
    .select()
    .from(students)
    .where(and(...conditions))
    .orderBy(students.classId, students.rollNo, students.name);

  return (
    <div className="flex flex-col gap-6">
      <div className="no-print flex flex-col gap-4">
        <PageHeader
          title="شناختی کارڈ"
          subtitle="طالب علم کی تصویر (زیادہ سے زیادہ 200 KB) اپ لوڈ کریں، پھر کلاس کے حساب سے کارڈ پرنٹ کریں۔"
        />
        {sp.error ? <Alert tone="error">{sp.error}</Alert> : null}
        {sp.ok ? <Alert tone="ok">{sp.ok}</Alert> : null}

        <Card>
          <form method="get" className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">کلاس منتخب کریں</span>
              <select
                name="classId"
                defaultValue={classId ?? ""}
                className="rounded-lg border border-zinc-300 bg-white px-4 py-3"
              >
                <option value="">— سب کلاسیں —</option>
                {classList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {className.get(c.id)}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="rounded-lg border border-zinc-300 px-4 py-3 font-semibold">
              دیکھیں
            </button>
            {classId ? <PrintButton /> : null}
          </form>
          <p className="mt-2 text-sm text-zinc-600">
            پرنٹ کرتے وقت صرف کارڈ چھپیں گے — مینیو اور فارم چھپ جائیں گے۔
          </p>
        </Card>
      </div>

      {list.length === 0 ? (
        <Card>
          <EmptyState text={classId ? "اس کلاس میں ابھی کوئی فعال طالب علم نہیں ہے۔" : "ابھی کوئی فعال طالب علم نہیں ہے — پہلے کلاس منتخب کریں یا طلبہ شامل کریں۔"} />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-2">
          {list.map((s) => (
            <div
              key={s.id}
              className="rounded-xl border-2 border-emerald-700 bg-white p-4 shadow-sm break-inside-avoid"
            >
              <div className="flex items-start gap-3">
                {s.photoData ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={s.photoData}
                    alt={s.name}
                    className="h-24 w-20 rounded-lg border border-zinc-300 object-cover"
                  />
                ) : (
                  <div className="flex h-24 w-20 items-center justify-center rounded-lg border border-zinc-300 bg-zinc-100 text-center text-xs text-zinc-500">
                    تصویر نہیں ہے
                  </div>
                )}
                <div className="flex-1">
                  <div className="text-sm font-bold text-emerald-800">
                    {school?.name ?? "اسکول"}
                  </div>
                  <div className="text-lg font-bold">{s.name}</div>
                  <div className="text-sm">
                    کلاس: {className.get(s.classId) ?? "—"}
                  </div>
                  <div className="text-sm">رول نمبر: {s.rollNo || "—"}</div>
                  <div className="text-sm">سرپرست: {s.guardianName || "—"}</div>
                </div>
              </div>
              <div className="no-print mt-3 flex flex-wrap items-end gap-2 border-t border-zinc-200 pt-3">
                <form action={uploadPhoto} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="studentId" value={s.id} />
                  <input type="hidden" name="classId" value={classId ?? ""} />
                  <label className="flex flex-col gap-1">
                    <span className="text-sm font-semibold">تصویر (زیادہ سے زیادہ 200 KB)</span>
                    <input
                      type="file"
                      name="photo"
                      accept="image/*"
                      required
                      className="max-w-50 rounded-lg border border-zinc-300 bg-white px-2 py-2 text-sm"
                    />
                  </label>
                  <SubmitButton label="تصویر محفوظ کریں" />
                </form>
                {s.photoData ? (
                  <form action={removePhoto}>
                    <input type="hidden" name="studentId" value={s.id} />
                    <input type="hidden" name="classId" value={classId ?? ""} />
                    <button type="submit" className="text-sm text-red-700 underline">
                      تصویر ہٹا دیں
                    </button>
                  </form>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
