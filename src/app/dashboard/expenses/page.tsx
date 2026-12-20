// School OS — M2 Expenses: kharcha register + monthly income-vs-expense
// summary (fee payments received that month vs expenses that month).
// Roles: principal / admin / accountant only (server-side, requireRole).
import { eq, and, gte, lt, desc, sum } from "drizzle-orm";
import { requireRole } from "@/lib/auth";
import { getDb, hasDb } from "@/lib/db";
import { expenses, feeBills, feePayments } from "@/lib/schema";
import { currentMonth, monthLabel, formatGregorian, todayStr } from "@/lib/dates";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  SubmitButton,
  TextField,
} from "@/components/ui";
import {
  createExpenseAction,
  updateExpenseAction,
  deleteExpenseAction,
} from "./actions";

const CATEGORY_LABEL: Record<string, string> = {
  bijli: "بجلی",
  rent: "کرایہ",
  maintenance: "مرمت / دیکھ بھال",
  stationery: "اسٹیشنری",
  other: "دیگر",
};

function fmtPKR(n: number): string {
  return `Rs ${n.toLocaleString("ur-PK")}`;
}

/** "2026-12" -> "2027-01" (rolls over the year boundary). */
function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const SELECT_CLASS =
  "rounded-lg border border-zinc-300 bg-white px-4 py-3";

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{
    month?: string;
    edit?: string;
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
  const monthStart = `${month}-01`;
  const monthEnd = `${nextMonth(month)}-01`;

  // Income: fee payments received in the month (by paidAt).
  const [incomeRow] = await db
    .select({ value: sum(feePayments.amount) })
    .from(feePayments)
    .innerJoin(feeBills, eq(feePayments.billId, feeBills.id))
    .where(
      and(
        eq(feeBills.schoolId, user.schoolId),
        gte(feePayments.paidAt, new Date(`${monthStart}T00:00:00`)),
        lt(feePayments.paidAt, new Date(`${monthEnd}T00:00:00`)),
      ),
    );
  const income = Number(incomeRow.value ?? 0);

  // Expenses in the month (by date string, YYYY-MM-DD).
  const [expenseRow] = await db
    .select({ value: sum(expenses.amount) })
    .from(expenses)
    .where(
      and(
        eq(expenses.schoolId, user.schoolId),
        gte(expenses.date, monthStart),
        lt(expenses.date, monthEnd),
      ),
    );
  const expenseTotal = Number(expenseRow.value ?? 0);
  const balance = income - expenseTotal;

  const list = await db
    .select()
    .from(expenses)
    .where(
      and(
        eq(expenses.schoolId, user.schoolId),
        gte(expenses.date, monthStart),
        lt(expenses.date, monthEnd),
      ),
    )
    .orderBy(desc(expenses.date), desc(expenses.id));

  const editId = Number(sp.edit ?? 0);
  const editing = editId
    ? list.find((e) => e.id === editId) ?? null
    : null;

  const summary = [
    { label: `آمدنی (فیس وصولی) — ${monthLabel(month)}`, value: fmtPKR(income) },
    { label: `خرچہ — ${monthLabel(month)}`, value: fmtPKR(expenseTotal) },
    { label: "بقیہ (آمدنی − خرچہ)", value: fmtPKR(balance) },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="خرچہ رجسٹر"
        subtitle={`ماہانہ آمدنی بمقابلہ خرچہ — ${monthLabel(month)}`}
      />

      {sp.error ? <Alert tone="error">{sp.error}</Alert> : null}
      {sp.ok ? <Alert tone="ok">{sp.ok}</Alert> : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {summary.map((s) => (
          <div
            key={s.label}
            className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-zinc-200"
          >
            <div className="text-sm text-zinc-500">{s.label}</div>
            <div className="text-2xl font-bold">{s.value}</div>
          </div>
        ))}
      </div>

      <Card>
        <h2 className="mb-3 text-lg font-bold">
          {editing ? "خرچہ تبدیل کریں" : "نیا خرچہ درج کریں"}
        </h2>
        <form
          action={editing ? updateExpenseAction : createExpenseAction}
          className="flex flex-wrap items-end gap-2"
        >
          {editing ? (
            <input type="hidden" name="expenseId" value={editing.id} />
          ) : null}
          <label className="flex flex-col gap-1">
            <span className="font-semibold">قسم</span>
            <select
              name="category"
              required
              defaultValue={editing?.category ?? "bijli"}
              className={SELECT_CLASS}
            >
              {Object.entries(CATEGORY_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <TextField
            label="رقم (روپے)"
            name="amount"
            type="number"
            min={1}
            step={1}
            required
            defaultValue={editing?.amount}
            placeholder="5000"
          />
          <TextField
            label="تاریخ"
            name="date"
            type="date"
            required
            defaultValue={editing?.date ?? todayStr()}
          />
          <TextField
            label="تفصیل / نوٹ (اختیاری)"
            name="note"
            defaultValue={editing?.note ?? ""}
            placeholder="مثلاً بجلی کا بل"
          />
          <TextField
            label="رسید حوالہ (اختیاری)"
            name="receiptRef"
            defaultValue={editing?.receiptRef ?? ""}
            placeholder="مثلاً بل نمبر"
          />
          <SubmitButton
            label={editing ? "تبدیلی محفوظ کریں" : "خرچہ درج کریں"}
          />
        </form>
        {editing ? (
          <p className="mt-2 text-sm">
            <a
              href={`/dashboard/expenses?month=${month}`}
              className="font-bold text-emerald-700"
            >
              ← تبدیلی منسوخ کریں
            </a>
          </p>
        ) : null}
      </Card>

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">خرچے — {monthLabel(month)}</h2>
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
        {list.length === 0 ? (
          <EmptyState text="اس مہینے کوئی خرچہ درج نہیں ہے۔" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-140 text-right text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500">
                  <th className="py-2">تاریخ</th>
                  <th className="py-2">قسم</th>
                  <th className="py-2">رقم</th>
                  <th className="py-2">نوٹ</th>
                  <th className="py-2">رسید حوالہ</th>
                  <th className="py-2"></th>
                </tr>
              </thead>
              <tbody>
                {list.map((e) => (
                  <tr key={e.id} className="border-b border-zinc-100">
                    <td className="py-2">{formatGregorian(e.date)}</td>
                    <td className="py-2">{CATEGORY_LABEL[e.category]}</td>
                    <td className="py-2 font-bold">{fmtPKR(e.amount)}</td>
                    <td className="py-2">{e.note ?? "—"}</td>
                    <td className="py-2">{e.receiptRef ?? "—"}</td>
                    <td className="py-2">
                      <span className="flex gap-3">
                        <a
                          href={`/dashboard/expenses?month=${month}&edit=${e.id}`}
                          className="font-bold text-emerald-700"
                        >
                          تبدیل
                        </a>
                        <form action={deleteExpenseAction}>
                          <input
                            type="hidden"
                            name="expenseId"
                            value={e.id}
                          />
                          <input type="hidden" name="month" value={month} />
                          <button
                            type="submit"
                            className="font-bold text-red-700"
                          >
                            حذف
                          </button>
                        </form>
                      </span>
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
