// School OS — M2 Fees: fee heads + monthly bill generation + bills list.
// Roles: principal / admin / accountant only (server-side, requireRole).
import Link from "next/link";
import { eq, and, desc } from "drizzle-orm";
import { requireRole } from "@/lib/auth";
import { getDb, hasDb } from "@/lib/db";
import { feeHeads, feeBills, classes, students } from "@/lib/schema";
import { currentMonth, monthLabel } from "@/lib/dates";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  PrimaryButton,
  SubmitButton,
  TextField,
} from "@/components/ui";
import {
  createFeeHeadAction,
  updateFeeHeadAction,
  deleteFeeHeadAction,
  generateBillsAction,
} from "./actions";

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

function concessionLabel(percent: number, fixed: number): string {
  const parts: string[] = [];
  if (percent > 0) parts.push(`${percent}%`);
  if (fixed > 0) parts.push(fmtPKR(fixed));
  return parts.length > 0 ? parts.join(" + ") : "—";
}

const SELECT_CLASS =
  "rounded-lg border border-zinc-300 bg-white px-4 py-3";

export default async function FeesPage({
  searchParams,
}: {
  searchParams: Promise<{
    month?: string;
    ok?: string;
    error?: string;
  }>;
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

  const classList = await db
    .select()
    .from(classes)
    .where(eq(classes.schoolId, user.schoolId))
    .orderBy(classes.name);
  const headList = await db
    .select()
    .from(feeHeads)
    .where(eq(feeHeads.schoolId, user.schoolId))
    .orderBy(feeHeads.name);
  const billRows = await db
    .select({
      bill: feeBills,
      studentName: students.name,
      rollNo: students.rollNo,
      className: classes.name,
      classSection: classes.section,
    })
    .from(feeBills)
    .innerJoin(students, eq(feeBills.studentId, students.id))
    .innerJoin(classes, eq(students.classId, classes.id))
    .where(
      and(eq(feeBills.schoolId, user.schoolId), eq(feeBills.month, month)),
    )
    .orderBy(desc(feeBills.createdAt));

  const className = (id: number | null) => {
    if (id === null) return "تمام کلاسیں";
    const c = classList.find((x) => x.id === id);
    return c ? `${c.name}${c.section ? ` (${c.section})` : ""}` : "—";
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="فیس"
        subtitle={`بل اور فیس ہیڈز — ${monthLabel(month)}`}
        action={
          <PrimaryButton href="/dashboard/fees/defaulters">
            نادہندگان دیکھیں
          </PrimaryButton>
        }
      />

      {sp.error ? <Alert tone="error">{sp.error}</Alert> : null}
      {sp.ok ? <Alert tone="ok">{sp.ok}</Alert> : null}

      {/* Fee heads */}
      <Card>
        <h2 className="mb-3 text-lg font-bold">فیس ہیڈز</h2>
        {headList.length === 0 ? (
          <EmptyState text="ابھی کوئی فیس ہیڈ نہیں ہے — پہلے ٹیوشن فیس جیسا ہیڈ شامل کریں۔" />
        ) : (
          <ul className="mb-4 flex flex-col gap-2">
            {headList.map((h) => (
              <li
                key={h.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 p-3"
              >
                <form
                  action={updateFeeHeadAction}
                  className="flex flex-1 flex-wrap items-center gap-2"
                >
                  <input type="hidden" name="headId" value={h.id} />
                  <input
                    name="name"
                    defaultValue={h.name}
                    required
                    aria-label="ہیڈ کا نام"
                    className="min-w-32 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2"
                  />
                  <input
                    name="amount"
                    type="number"
                    min={1}
                    step={1}
                    defaultValue={h.amount}
                    required
                    aria-label="رقم (روپے)"
                    className="w-28 rounded-lg border border-zinc-300 bg-white px-3 py-2"
                  />
                  <span className="text-sm text-zinc-500">
                    {className(h.classId)}
                  </span>
                  <button
                    type="submit"
                    className="rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white"
                  >
                    محفوظ کریں
                  </button>
                </form>
                <form action={deleteFeeHeadAction}>
                  <input type="hidden" name="headId" value={h.id} />
                  <button
                    type="submit"
                    className="rounded-lg bg-red-100 px-4 py-2 font-bold text-red-800"
                  >
                    حذف
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <form
          action={createFeeHeadAction}
          className="flex flex-wrap items-end gap-2 border-t border-zinc-100 pt-4"
        >
          <TextField
            label="نیا ہیڈ — نام"
            name="name"
            required
            placeholder="مثلاً ٹیوشن فیس"
          />
          <TextField
            label="رقم (روپے)"
            name="amount"
            type="number"
            min={1}
            step={1}
            required
            placeholder="3000"
          />
          <label className="flex flex-col gap-1">
            <span className="font-semibold">کلاس (خالی = تمام کلاسیں)</span>
            <select name="classId" defaultValue="" className={SELECT_CLASS}>
              <option value="">تمام کلاسیں</option>
              {classList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.section ? ` (${c.section})` : ""}
                </option>
              ))}
            </select>
          </label>
          <SubmitButton label="ہیڈ شامل کریں" />
        </form>
      </Card>

      {/* Bill generation */}
      <Card>
        <h2 className="mb-3 text-lg font-bold">ماہانہ بل بنائیں</h2>
        {classList.length === 0 ? (
          <EmptyState text="پہلے کوئی کلاس شامل کریں — بل کلاس کے طلبہ کے لیے بنتے ہیں۔" />
        ) : (
          <form
            action={generateBillsAction}
            className="flex flex-wrap items-end gap-2"
          >
            <label className="flex flex-col gap-1">
              <span className="font-semibold">کلاس</span>
              <select name="classId" required className={SELECT_CLASS}>
                {classList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.section ? ` (${c.section})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <TextField
              label="مہینہ"
              name="month"
              type="month"
              required
              defaultValue={month}
            />
            <TextField
              label="جرمانہ فی بل (روپے، اختیاری)"
              name="fine"
              type="number"
              min={0}
              step={1}
              defaultValue={0}
            />
            <SubmitButton label="بل بنائیں" />
          </form>
        )}
        <p className="mt-2 text-sm text-zinc-500">
          ہر فعال طالب علم کا بل بنتا ہے: ہیڈز کا مجموعہ + جرمانہ + پچھلے
          مہینے کا بقایا − طالب علم کی رعایت۔ جن طلبہ کا اس مہینے کا بل پہلے
          سے موجود ہے وہ چھوڑ دیے جاتے ہیں۔
        </p>
      </Card>

      {/* Bills list */}
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">بل — {monthLabel(month)}</h2>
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
        {billRows.length === 0 ? (
          <EmptyState text="اس مہینے کا کوئی بل نہیں ہے — اوپر سے بل بنائیں۔" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-150 text-right text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500">
                  <th className="py-2">طالب علم</th>
                  <th className="py-2">کلاس</th>
                  <th className="py-2">چالان</th>
                  <th className="py-2">رعایت</th>
                  <th className="py-2">کل رقم</th>
                  <th className="py-2">ادا شدہ</th>
                  <th className="py-2">بقایا</th>
                  <th className="py-2">حالت</th>
                  <th className="py-2"></th>
                </tr>
              </thead>
              <tbody>
                {billRows.map((r) => {
                  const remaining = r.bill.totalAmount - r.bill.amountPaid;
                  return (
                    <tr
                      key={r.bill.id}
                      className="border-b border-zinc-100"
                    >
                      <td className="py-2 font-semibold">
                        {r.studentName}
                        {r.rollNo ? ` (${r.rollNo})` : ""}
                      </td>
                      <td className="py-2">
                        {r.className}
                        {r.classSection ? ` (${r.classSection})` : ""}
                      </td>
                      <td className="py-2">{r.bill.challanNo}</td>
                      <td className="py-2">
                        {concessionLabel(
                          r.bill.concessionPercent,
                          r.bill.concessionFixed,
                        )}
                        {r.bill.discountAmount > 0
                          ? ` (−${fmtPKR(r.bill.discountAmount)})`
                          : ""}
                      </td>
                      <td className="py-2">{fmtPKR(r.bill.totalAmount)}</td>
                      <td className="py-2">{fmtPKR(r.bill.amountPaid)}</td>
                      <td className="py-2 font-bold">{fmtPKR(remaining)}</td>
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
