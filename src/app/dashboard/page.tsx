import { redirect } from "next/navigation";
import { eq, and, count, sum } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { getDb, hasDb } from "@/lib/db";
import {
  students,
  classes,
  staff,
  feeBills,
  notices,
} from "@/lib/schema";
import { currentMonth, monthLabel } from "@/lib/dates";

export const dynamic = "force-dynamic";

/** Dashboard home: counts + notices. Module pages fill in the details. */
export default async function DashboardPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (!hasDb()) redirect("/");

  const db = getDb();
  const s = user.schoolId;
  const [studentCount] = await db
    .select({ value: count() })
    .from(students)
    .where(
      and(eq(students.schoolId, s), eq(students.status, "active")),
    );
  const [classCount] = await db
    .select({ value: count() })
    .from(classes)
    .where(eq(classes.schoolId, s));
  const [staffCount] = await db
    .select({ value: count() })
    .from(staff)
    .where(eq(staff.schoolId, s));
  const [unpaid] = await db
    .select({ value: sum(feeBills.totalAmount) })
    .from(feeBills)
    .where(
      and(
        eq(feeBills.schoolId, s),
        eq(feeBills.month, currentMonth()),
        eq(feeBills.status, "unpaid"),
      ),
    );
  const noticeList = await db
    .select()
    .from(notices)
    .where(eq(notices.schoolId, s))
    .orderBy(notices.date)
    .limit(5);

  const cards = [
    { label: "طلبہ", value: studentCount.value },
    { label: "کلاسیں", value: classCount.value },
    { label: "عملہ", value: staffCount.value },
    {
      label: `بقایا فیس (${monthLabel(currentMonth())})`,
      value: `Rs ${Number(unpaid.value ?? 0).toLocaleString("ur-PK")}`,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">ڈیش بورڈ</h1>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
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

      <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-zinc-200">
        <h2 className="mb-2 text-lg font-bold">نوٹس بورڈ</h2>
        {noticeList.length === 0 ? (
          <p className="text-zinc-500">ابھی کوئی نوٹس نہیں ہے۔</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {noticeList.map((n) => (
              <li key={n.id} className="border-b border-zinc-100 pb-2">
                <strong>{n.title}</strong>
                <div className="text-sm text-zinc-600">{n.text}</div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
