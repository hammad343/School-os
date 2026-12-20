import { eq, and, gte, lte, inArray } from "drizzle-orm";
import { getDb, hasDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import {
  feeBills,
  expenses,
  payroll,
  attendance,
  classes,
  staff,
} from "@/lib/schema";
import { currentMonth, monthLabel } from "@/lib/dates";
import { attendanceStats } from "@/lib/math";
import { PageHeader, Card, Alert, EmptyState } from "@/components/ui";

function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const mm = String(m).padStart(2, "0");
  return {
    from: `${y}-${mm}-01`,
    to: `${y}-${mm}-${String(lastDay).padStart(2, "0")}`,
  };
}

/** Read-only management report for one month. Computed from the tables. */
export default async function ReportsPage({
  searchParams,
}: {
  searchParams?: Promise<{ month?: string }>;
}) {
  const user = await requireRole("principal", "admin", "accountant");
  const sp = (await searchParams) ?? {};
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : currentMonth();
  const { from, to } = monthRange(month);

  if (!hasDb()) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="رپورٹس" />
        <Alert tone="warn">DATABASE_URL سیٹ نہیں ہے — ڈیٹا بیس کے بغیر یہ صفحہ نہیں چلے گا۔</Alert>
      </div>
    );
  }
  const db = getDb();

  const bills = await db
    .select()
    .from(feeBills)
    .where(
      and(eq(feeBills.schoolId, user.schoolId), eq(feeBills.month, month)),
    );
  const billsTotal = bills.reduce((s, b) => s + b.totalAmount, 0);
  const billsPaid = bills.reduce((s, b) => s + b.amountPaid, 0);
  const defaulters = bills.filter((b) => b.status !== "paid").length;

  const expenseRows = await db
    .select()
    .from(expenses)
    .where(
      and(
        eq(expenses.schoolId, user.schoolId),
        gte(expenses.date, from),
        lte(expenses.date, to),
      ),
    );
  const expensesTotal = expenseRows.reduce((s, e) => s + e.amount, 0);

  const staffList = await db
    .select({ id: staff.id })
    .from(staff)
    .where(eq(staff.schoolId, user.schoolId));
  const staffIds = staffList.map((s) => s.id);
  const payrollRows =
    staffIds.length > 0
      ? await db
          .select()
          .from(payroll)
          .where(
            and(inArray(payroll.staffId, staffIds), eq(payroll.month, month)),
          )
      : [];
  const payrollTotal = payrollRows.reduce((s, p) => s + p.netPay, 0);

  const classList = await db
    .select()
    .from(classes)
    .where(eq(classes.schoolId, user.schoolId));
  const className = new Map(
    classList.map((c) => [c.id, `${c.name}${c.section ? ` (${c.section})` : ""}`]),
  );
  const classIds = classList.map((c) => c.id);
  const attRows =
    classIds.length > 0
      ? await db
          .select()
          .from(attendance)
          .where(
            and(
              eq(attendance.schoolId, user.schoolId),
              inArray(attendance.classId, classIds),
              gte(attendance.date, from),
              lte(attendance.date, to),
            ),
          )
      : [];
  const byClass = new Map<number, typeof attRows>();
  for (const r of attRows) {
    const list = byClass.get(r.classId) ?? [];
    list.push(r);
    byClass.set(r.classId, list);
  }
  const attAverages = classList.map((c) => {
    const stats = attendanceStats(byClass.get(c.id) ?? []);
    return { classId: c.id, name: className.get(c.id) ?? "—", ...stats };
  });

  const money = (n: number) => `Rs ${n.toLocaleString("ur-PK")}`;
  const cards = [
    { label: "فیس واجب (کل بل)", value: money(billsTotal) },
    { label: "فیس وصول شدہ", value: money(billsPaid) },
    { label: "فیس بقایا", value: money(Math.max(0, billsTotal - billsPaid)) },
    { label: "اخراجات", value: money(expensesTotal) },
    { label: "تنخواہ (خالص)", value: money(payrollTotal) },
    { label: "بقایا دار (ڈیفالٹر)", value: String(defaulters) },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="رپورٹس"
        subtitle={`انتظامی رپورٹ — ${monthLabel(month)} (صرف دیکھنے کے لیے)`}
      />
      <Card>
        <form method="get" className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">مہینہ</span>
            <input
              type="month"
              name="month"
              defaultValue={month}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-2"
            />
          </label>
          <button type="submit" className="rounded-lg bg-emerald-700 px-5 py-2 font-bold text-white">
            رپورٹ دیکھیں
          </button>
        </form>
      </Card>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        {cards.map((c) => (
          <div
            key={c.label}
            className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-zinc-200"
          >
            <div className="text-sm text-zinc-500">{c.label}</div>
            <div className="text-2xl font-bold">{c.value}</div>
          </div>
        ))}
      </div>

      <Card>
        <h2 className="mb-3 text-lg font-bold">کلاس کے حساب سے حاضری کی اوسط</h2>
        {attAverages.length === 0 ? (
          <EmptyState text="ابھی کوئی کلاس نہیں ہے۔" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-100 text-sm">
              <thead>
                <tr className="border-b text-right">
                  <th className="py-2">کلاس</th>
                  <th className="py-2">اوسط حاضری</th>
                  <th className="py-2">گنے گئے دن</th>
                  <th className="py-2">حالت</th>
                </tr>
              </thead>
              <tbody>
                {attAverages.map((a) => (
                  <tr key={a.classId} className="border-b border-zinc-100">
                    <td className="py-2 font-semibold">{a.name}</td>
                    <td className="py-2">{a.counted === 0 ? "— (کوئی ریکارڈ نہیں)" : `${a.percent}%`}</td>
                    <td className="py-2">{a.counted}</td>
                    <td className="py-2">
                      {a.counted === 0
                        ? "—"
                        : a.flagged
                          ? "75% سے کم — توجہ چاہیے"
                          : "ٹھیک ہے"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-sm text-zinc-600">
          حاضری: حاضر = 1، آدھا دن = 0.5، غائب = 0، چھٹی گنتی سے باہر۔ 75% سے کم
          والی کلاس نشان زد ہوتی ہے۔
        </p>
      </Card>
    </div>
  );
}
