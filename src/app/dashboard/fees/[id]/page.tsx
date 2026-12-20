// School OS — M2 Fees: bill detail + record a payment (record only).
// Overpayment is rejected by recordPaymentAction. Roles: principal /
// admin / accountant only (server-side, requireRole).
import Link from "next/link";
import { eq, and, desc } from "drizzle-orm";
import { requireRole } from "@/lib/auth";
import { getDb, hasDb } from "@/lib/db";
import { feeBills, feePayments, classes, students } from "@/lib/schema";
import { monthLabel, formatGregorian } from "@/lib/dates";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  PrimaryButton,
  SubmitButton,
  TextField,
} from "@/components/ui";
import { recordPaymentAction } from "../actions";

const STATUS_LABEL: Record<string, string> = {
  unpaid: "بقایا",
  partial: "جزوی ادا",
  paid: "ادا شدہ",
};

const METHOD_LABEL: Record<string, string> = {
  jazzcash: "جاز کیش",
  easypaisa: "ایزی پیسہ",
  onebill: "ون بل",
  raast: "راست",
  bank: "بینک",
  cash: "نقد",
};

function fmtPKR(n: number): string {
  return `Rs ${n.toLocaleString("ur-PK")}`;
}

const SELECT_CLASS =
  "rounded-lg border border-zinc-300 bg-white px-4 py-3";

export default async function BillDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  if (!hasDb()) {
    return (
      <Alert tone="warn">
        ڈیٹا بیس سیٹ نہیں ہوا — DATABASE_URL سیٹ کریں پھر دوبارہ کوشش کریں۔
      </Alert>
    );
  }
  const user = await requireRole("principal", "admin", "accountant");
  const billId = Number(id);
  if (!billId) {
    return <Alert tone="error">بل نہیں ملا۔</Alert>;
  }
  const db = getDb();
  const [row] = await db
    .select({
      bill: feeBills,
      studentName: students.name,
      rollNo: students.rollNo,
      guardianName: students.guardianName,
      guardianPhone: students.guardianPhone,
      concessionPercent: students.concessionPercent,
      concessionFixed: students.concessionFixed,
      className: classes.name,
      classSection: classes.section,
    })
    .from(feeBills)
    .innerJoin(students, eq(feeBills.studentId, students.id))
    .innerJoin(classes, eq(students.classId, classes.id))
    .where(
      and(eq(feeBills.id, billId), eq(feeBills.schoolId, user.schoolId)),
    )
    .limit(1);
  if (!row) {
    return <Alert tone="error">بل نہیں ملا۔</Alert>;
  }
  const { bill } = row;
  const remaining = bill.totalAmount - bill.amountPaid;
  const payments = await db
    .select()
    .from(feePayments)
    .where(eq(feePayments.billId, bill.id))
    .orderBy(desc(feePayments.paidAt));

  const summary: { label: string; value: string }[] = [
    { label: "کل رقم", value: fmtPKR(bill.totalAmount) },
    { label: "رعایت", value: `− ${fmtPKR(bill.discountAmount)}` },
    { label: "جرمانہ", value: fmtPKR(bill.fineAmount) },
    { label: "پچھلا بقایا", value: fmtPKR(bill.arrearsCarried) },
    { label: "ادا شدہ", value: fmtPKR(bill.amountPaid) },
    { label: "بقایا", value: fmtPKR(remaining) },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={`بل — ${row.studentName}`}
        subtitle={`${row.className}${row.classSection ? ` (${row.classSection})` : ""} · ${monthLabel(bill.month)} · چالان ${bill.challanNo}`}
        action={
          <PrimaryButton href={`/dashboard/fees/${bill.id}/challan`}>
            چالان پرنٹ کریں
          </PrimaryButton>
        }
      />

      {sp.error ? <Alert tone="error">{sp.error}</Alert> : null}
      {sp.ok ? <Alert tone="ok">{sp.ok}</Alert> : null}

      <Alert tone="info">
        App khud paisay nahi leti — yahan payment record hoti hai, gateway
        nahi hai۔
      </Alert>

      <Card>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">بل کی تفصیل</h2>
          <span className="rounded-full bg-zinc-100 px-3 py-1 text-sm font-bold">
            {STATUS_LABEL[bill.status]}
          </span>
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm md:grid-cols-3">
          <div>
            <dt className="text-zinc-500">طالب علم</dt>
            <dd className="font-bold">
              {row.studentName}
              {row.rollNo ? ` (${row.rollNo})` : ""}
            </dd>
          </div>
          <div>
            <dt className="text-zinc-500">سرپرست</dt>
            <dd className="font-bold">
              {row.guardianName}
              {row.guardianPhone ? ` — ${row.guardianPhone}` : ""}
            </dd>
          </div>
          <div>
            <dt className="text-zinc-500">رعایت (طالب علم)</dt>
            <dd className="font-bold">
              {row.concessionPercent > 0 ? `${row.concessionPercent}%` : ""}
              {row.concessionPercent > 0 && row.concessionFixed > 0
                ? " + "
                : ""}
              {row.concessionFixed > 0 ? fmtPKR(row.concessionFixed) : ""}
              {row.concessionPercent === 0 && row.concessionFixed === 0
                ? "—"
                : ""}
            </dd>
          </div>
          {summary.map((s) => (
            <div key={s.label}>
              <dt className="text-zinc-500">{s.label}</dt>
              <dd className="font-bold">{s.value}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-3">
          <Link href="/dashboard/fees" className="font-bold text-emerald-700">
            ← تمام بل دیکھیں
          </Link>
        </div>
      </Card>

      {/* Record a payment */}
      <Card>
        <h2 className="mb-3 text-lg font-bold">ادائیگی ریکارڈ کریں</h2>
        {remaining <= 0 ? (
          <EmptyState text="یہ بل مکمل ادا ہو چکا ہے — مزید ادائیگی کی ضرورت نہیں۔" />
        ) : (
          <form action={recordPaymentAction} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="billId" value={bill.id} />
            <TextField
              label={`رقم (روپے) — بقایا ${fmtPKR(remaining)}`}
              name="amount"
              type="number"
              min={1}
              max={remaining}
              step={1}
              required
              placeholder={String(remaining)}
            />
            <label className="flex flex-col gap-1">
              <span className="font-semibold">طریقہ</span>
              <select name="method" required className={SELECT_CLASS}>
                <option value="cash">نقد</option>
                <option value="jazzcash">جاز کیش</option>
                <option value="easypaisa">ایزی پیسہ</option>
                <option value="onebill">ون بل</option>
                <option value="raast">راست</option>
                <option value="bank">بینک</option>
              </select>
            </label>
            <TextField
              label="ٹرانزیکشن نمبر (اختیاری)"
              name="txnId"
              placeholder="مثلاً 1234567890"
            />
            <SubmitButton label="ادائیگی محفوظ کریں" />
          </form>
        )}
        <p className="mt-2 text-sm text-zinc-500">
          بقایا سے زیادہ رقم ریکارڈ نہیں ہو سکتی — زیادہ رقم لکھنے پر غلطی
          دکھائی جائے گی۔
        </p>
      </Card>

      {/* Payment list */}
      <Card>
        <h2 className="mb-3 text-lg font-bold">ادائیگیاں</h2>
        {payments.length === 0 ? (
          <EmptyState text="اس بل کی کوئی ادائیگی ریکارڈ نہیں ہے۔" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-120 text-right text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500">
                  <th className="py-2">رسید نمبر</th>
                  <th className="py-2">رقم</th>
                  <th className="py-2">طریقہ</th>
                  <th className="py-2">ٹرانزیکشن</th>
                  <th className="py-2">تاریخ</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className="border-b border-zinc-100">
                    <td className="py-2 font-bold">{p.receiptNo}</td>
                    <td className="py-2">{fmtPKR(p.amount)}</td>
                    <td className="py-2">{METHOD_LABEL[p.method]}</td>
                    <td className="py-2">{p.txnId ?? "—"}</td>
                    <td className="py-2">
                      {formatGregorian(p.paidAt.toISOString().slice(0, 10))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
