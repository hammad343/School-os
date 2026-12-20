import { eq, and, inArray, desc } from "drizzle-orm";
import { getDb, hasDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import {
  staff,
  staffAttendance,
  advances,
  payroll,
  leaveRequests,
} from "@/lib/schema";
import { currentMonth, monthLabel, todayStr } from "@/lib/dates";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  SubmitButton,
  TextField,
} from "@/components/ui";
import {
  addStaff,
  deleteStaff,
  markStaffAttendance,
  addAdvance,
  recordAdvanceRecovery,
  generatePayroll,
  requestLeave,
  decideLeave,
} from "./actions";

const STATUS_LABEL: Record<string, string> = {
  present: "حاضر",
  absent: "غائب",
  leave: "چھٹی",
  half: "آدھا دن",
};

const LEAVE_TYPE_LABEL: Record<string, string> = {
  sick: "بیماری",
  casual: "عارضی",
  annual: "سالانہ",
};

const LEAVE_STATUS_LABEL: Record<string, string> = {
  pending: "زیرِ غور",
  approved: "منظور",
  rejected: "مسترد",
};

export default async function StaffPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string; ok?: string; month?: string }>;
}) {
  const user = await requireRole("principal", "admin", "accountant");
  const sp = (await searchParams) ?? {};
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : currentMonth();
  const today = todayStr();

  if (!hasDb()) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="عملہ و تنخواہ" />
        <Alert tone="warn">DATABASE_URL سیٹ نہیں ہے — ڈیٹا بیس کے بغیر یہ صفحہ نہیں چلے گا۔</Alert>
      </div>
    );
  }
  const db = getDb();
  const staffList = await db
    .select()
    .from(staff)
    .where(eq(staff.schoolId, user.schoolId))
    .orderBy(staff.name);
  const staffIds = staffList.map((s) => s.id);
  const staffName = new Map(staffList.map((s) => [s.id, s.name]));

  const todayAtt =
    staffIds.length > 0
      ? await db
          .select()
          .from(staffAttendance)
          .where(
            and(
              inArray(staffAttendance.staffId, staffIds),
              eq(staffAttendance.date, today),
            ),
          )
      : [];
  const todayStatus = new Map(todayAtt.map((a) => [a.staffId, a.status]));

  const advanceList =
    staffIds.length > 0
      ? await db
          .select()
          .from(advances)
          .where(inArray(advances.staffId, staffIds))
          .orderBy(desc(advances.date))
      : [];

  const payrollList =
    staffIds.length > 0
      ? await db
          .select()
          .from(payroll)
          .where(
            and(
              inArray(payroll.staffId, staffIds),
              eq(payroll.month, month),
            ),
          )
          .orderBy(payroll.id)
      : [];

  const leaveList =
    staffIds.length > 0
      ? await db
          .select()
          .from(leaveRequests)
          .where(inArray(leaveRequests.staffId, staffIds))
          .orderBy(desc(leaveRequests.fromDate))
      : [];

  const payrollTotal = payrollList.reduce((sum, p) => sum + p.netPay, 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="عملہ و تنخواہ"
        subtitle="عملہ، حاضری، ایڈوانس، تنخواہ اور چھٹیاں — سب روپے میں۔"
      />
      {sp.error ? <Alert tone="error">{sp.error}</Alert> : null}
      {sp.ok ? <Alert tone="ok">{sp.ok}</Alert> : null}

      <Card>
        <h2 className="mb-3 text-lg font-bold">نیا رکن شامل کریں</h2>
        <form action={addStaff} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField label="نام" name="name" required />
          <TextField label="عہدہ" name="jobTitle" placeholder="استاد / چوکیدار / ڈرائیور" />
          <TextField label="ماہانہ تنخواہ (روپے)" name="salary" type="number" min="0" step="1" required />
          <TextField label="فون" name="phone" type="tel" />
          <TextField label="تاریخِ شمولیت" name="joiningDate" type="date" defaultValue={today} />
          <div className="flex items-end sm:col-span-2">
            <SubmitButton label="شامل کریں" />
          </div>
        </form>
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-bold">عملہ ({staffList.length})</h2>
        {staffList.length === 0 ? (
          <EmptyState text="ابھی کوئی عملہ درج نہیں ہے — اوپر سے پہلا رکن شامل کریں۔" />
        ) : (
          <ul className="flex flex-col gap-4">
            {staffList.map((s) => (
              <li key={s.id} className="rounded-lg border border-zinc-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong>{s.name}</strong>
                    <span className="text-zinc-600">
                      {" — "}{s.jobTitle || "—"} · Rs {s.salary.toLocaleString("ur-PK")}
                      {s.phone ? ` · ${s.phone}` : ""}
                      {s.joiningDate ? ` · شامل: ${s.joiningDate}` : ""}
                    </span>
                  </div>
                  <form action={deleteStaff}>
                    <input type="hidden" name="staffId" value={s.id} />
                    <button
                      type="submit"
                      className="rounded-lg border border-red-300 px-3 py-1.5 text-sm text-red-700"
                    >
                      حذف کریں
                    </button>
                  </form>
                </div>
                <form action={markStaffAttendance} className="mt-2 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="staffId" value={s.id} />
                  <label className="flex flex-col gap-1">
                    <span className="text-sm font-semibold">تاریخ</span>
                    <input
                      type="date"
                      name="date"
                      defaultValue={today}
                      className="rounded-lg border border-zinc-300 bg-white px-3 py-2"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-sm font-semibold">
                      حاضری {todayStatus.get(s.id) ? `(آج: ${STATUS_LABEL[todayStatus.get(s.id)!]})` : "(آج: —)"}
                    </span>
                    <select
                      name="status"
                      defaultValue={todayStatus.get(s.id) ?? "present"}
                      className="rounded-lg border border-zinc-300 bg-white px-3 py-2"
                    >
                      <option value="present">حاضر</option>
                      <option value="absent">غائب</option>
                      <option value="leave">چھٹی</option>
                      <option value="half">آدھا دن</option>
                    </select>
                  </label>
                  <button
                    type="submit"
                    className="rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white"
                  >
                    حاضری محفوظ کریں
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-bold">ایڈوانس</h2>
        <form action={addAdvance} className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">رکن</span>
            <select name="staffId" required className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
              <option value="">— منتخب کریں —</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
          <TextField label="رقم (روپے)" name="amount" type="number" min="1" step="1" required />
          <TextField label="تاریخ" name="date" type="date" defaultValue={today} />
          <div className="flex items-end">
            <SubmitButton label="ایڈوانس دیں" />
          </div>
        </form>
        {advanceList.length === 0 ? (
          <EmptyState text="ابھی کوئی ایڈوانس نہیں ہے۔" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-100 text-sm">
              <thead>
                <tr className="border-b text-right">
                  <th className="py-2">رکن</th>
                  <th className="py-2">رقم</th>
                  <th className="py-2">وصول شدہ</th>
                  <th className="py-2">بقایا</th>
                  <th className="py-2">تاریخ</th>
                  <th className="py-2">وصولی</th>
                </tr>
              </thead>
              <tbody>
                {advanceList.map((a) => (
                  <tr key={a.id} className="border-b border-zinc-100">
                    <td className="py-2">{staffName.get(a.staffId) ?? "—"}</td>
                    <td className="py-2">Rs {a.amount.toLocaleString("ur-PK")}</td>
                    <td className="py-2">Rs {a.recovered.toLocaleString("ur-PK")}</td>
                    <td className="py-2">Rs {(a.amount - a.recovered).toLocaleString("ur-PK")}</td>
                    <td className="py-2">{a.date}</td>
                    <td className="py-2">
                      {a.amount - a.recovered > 0 ? (
                        <form action={recordAdvanceRecovery} className="flex gap-1">
                          <input type="hidden" name="advanceId" value={a.id} />
                          <input
                            type="number"
                            name="amount"
                            min="1"
                            max={a.amount - a.recovered}
                            step="1"
                            placeholder="رقم"
                            required
                            className="w-24 rounded-lg border border-zinc-300 px-2 py-1"
                          />
                          <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-1 text-white">
                            وصول کریں
                          </button>
                        </form>
                      ) : (
                        "مکمل وصول"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-bold">تنخواہ — {monthLabel(month)}</h2>
        <p className="mb-3 text-sm text-zinc-600">
          حساب: بنیادی تنخواہ − غیر حاضری کٹوتی (غائب دن × روزانہ شرح = تنخواہ ÷ 30) − ایڈوانس کٹوتی۔
        </p>
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <form method="get" className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-sm font-semibold">مہینہ دیکھیں</span>
              <input
                type="month"
                name="month"
                defaultValue={month}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-2"
              />
            </label>
            <button type="submit" className="rounded-lg border border-zinc-300 px-4 py-2 font-semibold">
              دیکھیں
            </button>
          </form>
          <form action={generatePayroll} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="month" value={month} />
            <SubmitButton label={`تنخواہ تیار کریں (${monthLabel(month)})`} />
          </form>
        </div>
        {payrollList.length === 0 ? (
          <EmptyState text="اس مہینے کی تنخواہ ابھی تیار نہیں ہوئی — اوپر سے تیار کریں۔" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-100 text-sm">
                <thead>
                  <tr className="border-b text-right">
                    <th className="py-2">رکن</th>
                    <th className="py-2">بنیادی</th>
                    <th className="py-2">غائب کٹوتی</th>
                    <th className="py-2">ایڈوانس کٹوتی</th>
                    <th className="py-2">خالص تنخواہ</th>
                    <th className="py-2">حالت</th>
                    <th className="py-2">پے سلپ</th>
                  </tr>
                </thead>
                <tbody>
                  {payrollList.map((p) => (
                    <tr key={p.id} className="border-b border-zinc-100">
                      <td className="py-2">{staffName.get(p.staffId) ?? "—"}</td>
                      <td className="py-2">Rs {p.baseSalary.toLocaleString("ur-PK")}</td>
                      <td className="py-2">Rs {p.absentDeduction.toLocaleString("ur-PK")}</td>
                      <td className="py-2">Rs {p.advanceDeduction.toLocaleString("ur-PK")}</td>
                      <td className="py-2 font-bold">Rs {p.netPay.toLocaleString("ur-PK")}</td>
                      <td className="py-2">{p.paidAt ? "ادا شدہ" : "بقایا"}</td>
                      <td className="py-2">
                        <a href={`/dashboard/staff/payroll/${p.id}`} className="text-emerald-700 underline">
                          دیکھیں / پرنٹ
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 font-bold">
              کل خالص تنخواہ: Rs {payrollTotal.toLocaleString("ur-PK")}
            </p>
            <p className="text-sm text-zinc-600">
              تنخواہ "ادا شدہ" نشان زد کرنے کے لیے پے سلپ کھولیں۔
            </p>
          </>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-bold">چھٹی کی درخواستیں</h2>
        <form action={requestLeave} className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">رکن</span>
            <select name="staffId" required className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
              <option value="">— منتخب کریں —</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">قسم</span>
            <select name="type" required className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
              <option value="casual">عارضی</option>
              <option value="sick">بیماری</option>
              <option value="annual">سالانہ</option>
            </select>
          </label>
          <TextField label="سے" name="fromDate" type="date" defaultValue={today} required />
          <TextField label="تک" name="toDate" type="date" defaultValue={today} required />
          <div className="flex items-end sm:col-span-4">
            <SubmitButton label="درخواست درج کریں" />
          </div>
        </form>
        {leaveList.length === 0 ? (
          <EmptyState text="ابھی کوئی چھٹی کی درخواست نہیں ہے۔" />
        ) : (
          <ul className="flex flex-col gap-2">
            {leaveList.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 p-3">
                <div>
                  <strong>{staffName.get(l.staffId) ?? "—"}</strong>
                  <span className="text-zinc-600">
                    {" — "}{LEAVE_TYPE_LABEL[l.type]} · {l.fromDate} سے {l.toDate} تک · {LEAVE_STATUS_LABEL[l.status]}
                  </span>
                </div>
                {l.status === "pending" && user.role === "principal" ? (
                  <div className="flex gap-2">
                    <form action={decideLeave}>
                      <input type="hidden" name="leaveId" value={l.id} />
                      <input type="hidden" name="decision" value="approved" />
                      <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-1.5 text-white">
                        منظور کریں
                      </button>
                    </form>
                    <form action={decideLeave}>
                      <input type="hidden" name="leaveId" value={l.id} />
                      <input type="hidden" name="decision" value="rejected" />
                      <button type="submit" className="rounded-lg border border-red-300 px-3 py-1.5 text-red-700">
                        مسترد کریں
                      </button>
                    </form>
                  </div>
                ) : l.status === "pending" ? (
                  <span className="text-sm text-zinc-500">منظوری صرف پرنسپل دے سکتا ہے۔</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
