// School OS — M2 Fees: defaulter list for a month (unpaid / partial
// bills with remaining amounts). Roles: principal / admin / accountant.
import Link from "next/link";
import { eq, and, inArray, desc } from "drizzle-orm";
import { requireRole } from "@/lib/auth";
import { getDb, hasDb } from "@/lib/db";
import { feeBills, classes, students } from "@/lib/schema";
import { currentMonth, monthLabel } from "@/lib/dates";
import { PageHeader, Card, Alert, EmptyState } from "@/components/ui";

const STATUS_LABEL: Record<string, string> = {
  unpaid: "بقایا",
  partial: "جزوی ادا",
  paid: "ادا شدہ",
};

const STATUS_STYLE: Record<string, string> = {
  unpaid: "bg-red-100 text-red-800",
  partial: "bg-amber-100 text-amber-800",
  paid: "bg-emerald-100 text-emerald-800",
};

function fmtPKR(n: number): string {
  return `Rs ${n.toLocaleString("ur-PK")}`;
}

export default async function DefaultersPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const sp = await searchParams;
  if (!hasDb()) {
    return (
      <Alert tone="warn">
        ڈیٹا بیس سیٹ نہیں ہوا — DATABASE_URL سیٹ کریں پھر دوبارہ کوشش کریں۔
      </Alert>
    );
  }
  const user = await requireRole("principal", "admin", "accountant");
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "")
    ? (sp.month as string)
    : currentMonth();
  const db = getDb();

  const rows = await db
    .select({
      bill: feeBills,
      studentName: students.name,
      rollNo: students.rollNo,
      guardianName: students.guardianName,
      guardianPhone: students.guardianPhone,
      className: classes.name,
      classSection: classes.section,
    })
    .from(feeBills)
    .innerJoin(students, eq(feeBills.studentId, students.id))
    .innerJoin(classes, eq(students.classId, classes.id))
    .where(
      and(
        eq(feeBills.schoolId, user.schoolId),
        eq(feeBills.month, month),
        inArray(feeBills.status, ["unpaid", "partial"]),
      ),
    )
    .orderBy(desc(feeBills.totalAmount));

  const totalRemaining = rows.reduce(
    (s, r) => s + (r.bill.totalAmount - r.bill.amountPaid),
    0,
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="نادہندگان"
        subtitle={`${monthLabel(month)} — جن کی فیس بقایا ہے`}
      />

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="font-bold">
            {rows.length} طالب علم · کل بقایا {fmtPKR(totalRemaining)}
          </p>
          <form method="get" className="flex items-end gap-2">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">مہینہ</span>
              <input
                name="month"
                type="month"
                required
                defaultValue={month}
                className="rounded-lg border border-zinc-300 bg-white px-4 py-2"
              />
            </label>
            <button
              type="submit"
              className="rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white"
            >
              دیکھیں
            </button>
          </form>
        </div>
        {rows.length === 0 ? (
          <EmptyState text="اس مہینے کوئی نادہندہ نہیں ہے — سب کی فیس ادا ہو چکی ہے۔" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-150 text-right text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500">
                  <th className="py-2">طالب علم</th>
                  <th className="py-2">کلاس</th>
                  <th className="py-2">سرپرست / فون</th>
                  <th className="py-2">چالان</th>
                  <th className="py-2">کل رقم</th>
                  <th className="py-2">ادا شدہ</th>
                  <th className="py-2">بقایا</th>
                  <th className="py-2">حالت</th>
                  <th className="py-2"></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const remaining =
                    r.bill.totalAmount - r.bill.amountPaid;
                  return (
                    <tr key={r.bill.id} className="border-b border-zinc-100">
                      <td className="py-2 font-semibold">
                        {r.studentName}
                        {r.rollNo ? ` (${r.rollNo})` : ""}
                      </td>
                      <td className="py-2">
                        {r.className}
                        {r.classSection ? ` (${r.classSection})` : ""}
                      </td>
                      <td className="py-2">
                        {r.guardianName}
                        {r.guardianPhone ? ` — ${r.guardianPhone}` : ""}
                      </td>
                      <td className="py-2">{r.bill.challanNo}</td>
                      <td className="py-2">{fmtPKR(r.bill.totalAmount)}</td>
                      <td className="py-2">{fmtPKR(r.bill.amountPaid)}</td>
                      <td className="py-2 font-bold">
                        {fmtPKR(remaining)}
                      </td>
                      <td className="py-2">
                        <span
                          className={`rounded-full px-2 py-1 text-xs font-bold ${STATUS_STYLE[r.bill.status]}`}
                        >
                          {STATUS_LABEL[r.bill.status]}
                        </span>
                      </td>
                      <td className="py-2">
                        <Link
                          href={`/dashboard/fees/${r.bill.id}`}
                          className="font-bold text-emerald-700"
                        >
                          تفصیل
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
