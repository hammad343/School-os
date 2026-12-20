import { eq, and } from "drizzle-orm";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getDb, hasDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { staff, payroll, schools } from "@/lib/schema";
import { monthLabel } from "@/lib/dates";
import { Alert, Card } from "@/components/ui";
import { markPayrollPaid } from "../../actions";
import { PrintButton } from "./print-button";

/** Print-friendly payslip for one staff member, one month. */
export default async function PayslipPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ ok?: string }>;
}) {
  const user = await requireRole("principal", "admin", "accountant");
  const { id } = await params;
  const sp = (await searchParams) ?? {};
  const payrollId = Number(id);
  if (!Number.isFinite(payrollId)) notFound();

  if (!hasDb()) {
    return <Alert tone="warn">DATABASE_URL سیٹ نہیں ہے۔</Alert>;
  }
  const db = getDb();
  const [row] = await db
    .select()
    .from(payroll)
    .where(eq(payroll.id, payrollId))
    .limit(1);
  if (!row) notFound();
  const [member] = await db
    .select()
    .from(staff)
    .where(
      and(eq(staff.id, row.staffId), eq(staff.schoolId, user.schoolId)),
    )
    .limit(1);
  if (!member) notFound();
  const [school] = await db
    .select()
    .from(schools)
    .where(eq(schools.id, user.schoolId))
    .limit(1);

  const lines: [string, string][] = [
    ["بنیادی تنخواہ", `Rs ${row.baseSalary.toLocaleString("ur-PK")}`],
    ["غائب کٹوتی", `− Rs ${row.absentDeduction.toLocaleString("ur-PK")}`],
    ["ایڈوانس کٹوتی", `− Rs ${row.advanceDeduction.toLocaleString("ur-PK")}`],
    ["خالص تنخواہ", `Rs ${row.netPay.toLocaleString("ur-PK")}`],
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link href="/dashboard/staff" className="text-emerald-700 underline">
          ← عملہ پر واپس
        </Link>
        <PrintButton />
      </div>
      {sp.ok ? <Alert tone="ok">{sp.ok}</Alert> : null}
      <Card>
        <div className="text-center">
          <h1 className="text-2xl font-bold">{school?.name ?? "اسکول"}</h1>
          <p className="text-zinc-600">تنخواہ کی پرچی — {monthLabel(row.month)}</p>
        </div>
        <dl className="mt-4 flex flex-col gap-1 border-t border-zinc-200 pt-4">
          <div className="flex justify-between">
            <dt className="font-semibold">نام</dt>
            <dd>{member.name}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="font-semibold">عہدہ</dt>
            <dd>{member.jobTitle || "—"}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="font-semibold">فون</dt>
            <dd>{member.phone || "—"}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="font-semibold">حالت</dt>
            <dd>{row.paidAt ? `ادا شدہ (${row.paidAt.toISOString().slice(0, 10)})` : "بقایا"}</dd>
          </div>
        </dl>
        <table className="mt-4 w-full text-sm">
          <tbody>
            {lines.map(([label, value], i) => (
              <tr
                key={label}
                className={`border-t border-zinc-200 ${i === lines.length - 1 ? "font-bold text-base" : ""}`}
              >
                <td className="py-2">{label}</td>
                <td className="py-2 text-left">{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-8 flex justify-between text-sm">
          <span>دستخطِ وصول کنندہ: ____________</span>
          <span>دستخطِ پرنسپل: ____________</span>
        </div>
      </Card>
      {!row.paidAt ? (
        <form action={markPayrollPaid} className="no-print">
          <input type="hidden" name="payrollId" value={row.id} />
          <button
            type="submit"
            className="rounded-lg bg-emerald-700 px-6 py-3 font-bold text-white shadow"
          >
            ادا شدہ نشان زد کریں
          </button>
        </form>
      ) : null}
    </div>
  );
}
