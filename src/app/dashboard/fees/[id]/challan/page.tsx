// School OS — M2 Fees: print-friendly bank challan.
// The dashboard sidebar and header already carry `no-print`, so only
// this challan prints. Roles: principal / admin / accountant only.
import Link from "next/link";
import { eq, and } from "drizzle-orm";
import { requireRole } from "@/lib/auth";
import { getDb, hasDb } from "@/lib/db";
import { feeBills, classes, students, schools } from "@/lib/schema";
import { monthLabel, formatGregorian } from "@/lib/dates";
import { Alert, Card } from "@/components/ui";

function fmtPKR(n: number): string {
  return `Rs ${n.toLocaleString("ur-PK")}`;
}

export default async function ChallanPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!hasDb()) {
    return (
      <Alert tone="warn">
        ڈیٹا بیس سیٹ نہیں ہوا — DATABASE_URL سیٹ کریں پھر دوبارہ کوشش کریں۔
      </Alert>
    );
  }
  const user = await requireRole("principal", "admin", "accountant");
  const billId = Number((await params).id);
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
  const [school] = await db
    .select()
    .from(schools)
    .where(eq(schools.id, user.schoolId))
    .limit(1);
  const { bill } = row;
  const remaining = bill.totalAmount - bill.amountPaid;
  // Due date: the 10th of the bill month.
  const dueDate = `${bill.month}-10`;

  const lines: { label: string; value: string }[] = [
    { label: "چالان نمبر", value: bill.challanNo },
    { label: "طالب علم", value: `${row.studentName}${row.rollNo ? ` (${row.rollNo})` : ""}` },
    { label: "سرپرست", value: row.guardianName },
    {
      label: "کلاس",
      value: `${row.className}${row.classSection ? ` (${row.classSection})` : ""}`,
    },
    { label: "مہینہ", value: monthLabel(bill.month) },
    { label: "آخری تاریخ", value: formatGregorian(dueDate) },
    { label: "رعایت", value: `− ${fmtPKR(bill.discountAmount)}` },
    { label: "جرمانہ", value: fmtPKR(bill.fineAmount) },
    { label: "پچھلا بقایا", value: fmtPKR(bill.arrearsCarried) },
    { label: "کل رقم", value: fmtPKR(bill.totalAmount) },
    { label: "ادا شدہ", value: fmtPKR(bill.amountPaid) },
    { label: "بقایا (واجب الادا)", value: fmtPKR(remaining) },
  ];

  return (
    <div className="flex flex-col gap-4">
      <p className="no-print text-sm text-zinc-500">
        پرنٹ کرنے کے لیے Ctrl+P دبائیں (یا براؤزر مینیو → Print)۔ صرف چالان
        پرنٹ ہوگا، مینیو نہیں۔
      </p>
      <Card>
        <div className="border-b-2 border-zinc-900 pb-3 text-center">
          <h1 className="text-2xl font-bold">{school?.name ?? "School OS"}</h1>
          {school?.city ? <p className="text-sm">{school.city}</p> : null}
          {school?.phone ? (
            <p className="text-sm">فون: {school.phone}</p>
          ) : null}
          <p className="mt-2 text-xl font-bold">بینک چالان — فیس</p>
        </div>

        <dl className="mt-4 flex flex-col gap-2">
          {lines.map((l) => (
            <div
              key={l.label}
              className="flex items-center justify-between gap-4 border-b border-zinc-200 pb-2"
            >
              <dt className="text-zinc-600">{l.label}</dt>
              <dd className="font-bold">{l.value}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-6">
          <h2 className="mb-2 font-bold">بینک تفصیل</h2>
          <div className="flex flex-col gap-3 text-sm">
            <p>
              بینک کا نام:{" "}
              <span className="inline-block w-48 border-b border-zinc-400">
                &nbsp;
              </span>
            </p>
            <p>
              اکاؤنٹ ٹائٹل:{" "}
              <span className="inline-block w-48 border-b border-zinc-400">
                &nbsp;
              </span>
            </p>
            <p>
              اکاؤنٹ نمبر:{" "}
              <span className="inline-block w-48 border-b border-zinc-400">
                &nbsp;
              </span>
            </p>
          </div>
          <p className="mt-2 text-xs text-zinc-500">
            بینک تفصیل اسکول کی طرف سے اوپر لکھی جائے گی — یہ چالان صرف رقم
            اور طالب علم کی تفصیل دکھاتا ہے۔
          </p>
        </div>

        <div className="mt-10 flex justify-between gap-4 text-sm">
          <p>
            جمع کنندہ کے دستخط:{" "}
            <span className="inline-block w-32 border-b border-zinc-400">
              &nbsp;
            </span>
          </p>
          <p>
            بینک مہر:{" "}
            <span className="inline-block w-32 border-b border-zinc-400">
              &nbsp;
            </span>
          </p>
        </div>
      </Card>

      <p className="no-print">
        <Link
          href={`/dashboard/fees/${bill.id}`}
          className="font-bold text-emerald-700"
        >
          ← بل کی تفصیل پر واپس جائیں
        </Link>
      </p>
    </div>
  );
}
