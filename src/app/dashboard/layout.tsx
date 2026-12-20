import { redirect } from "next/navigation";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { getSession, destroySession, type Role } from "@/lib/auth";
import { getDb, hasDb } from "@/lib/db";
import { schools } from "@/lib/schema";
import { formatHijri, todayStr } from "@/lib/dates";

interface NavItem {
  href: string;
  label: string;
  roles: Role[];
}

const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: "اہم",
    items: [
      { href: "/dashboard", label: "ڈیش بورڈ", roles: ["principal", "admin", "teacher", "accountant", "parent"] },
    ],
  },
  {
    section: "طلبہ",
    items: [
      { href: "/dashboard/students", label: "طلبہ", roles: ["principal", "admin", "teacher", "accountant"] },
      { href: "/dashboard/admissions", label: "داخلے", roles: ["principal", "admin"] },
      { href: "/dashboard/enquiries", label: "داخلہ درخواستیں", roles: ["principal", "admin"] },
      { href: "/dashboard/attendance", label: "حاضری", roles: ["principal", "admin", "teacher"] },
      { href: "/dashboard/parents", label: "والدین پورٹل", roles: ["principal", "admin", "parent"] },
    ],
  },
  {
    section: "فیس",
    items: [
      { href: "/dashboard/fees", label: "فیس", roles: ["principal", "admin", "accountant"] },
      { href: "/dashboard/expenses", label: "خرچہ رجسٹر", roles: ["principal", "admin", "accountant"] },
    ],
  },
  {
    section: "تعلیم",
    items: [
      { href: "/dashboard/exams", label: "امتحانات و نتائج", roles: ["principal", "admin", "teacher"] },
      { href: "/dashboard/bise", label: "BISE", roles: ["principal", "admin"] },
      { href: "/dashboard/timetable", label: "ٹائم ٹیبل", roles: ["principal", "admin", "teacher"] },
      { href: "/dashboard/papers", label: "پیپر بینک", roles: ["principal", "admin", "teacher"] },
      { href: "/dashboard/homework", label: "ہوم ورک", roles: ["principal", "admin", "teacher", "parent"] },
      { href: "/dashboard/lesson-plans", label: "سبق منصوبہ", roles: ["principal", "admin", "teacher"] },
    ],
  },
  {
    section: "عملہ و انتظام",
    items: [
      { href: "/dashboard/staff", label: "عملہ و تنخواہ", roles: ["principal", "admin", "accountant"] },
      { href: "/dashboard/transport", label: "ٹرانسپورٹ", roles: ["principal", "admin", "teacher"] },
      { href: "/dashboard/library", label: "لائبریری", roles: ["principal", "admin", "teacher"] },
      { href: "/dashboard/inventory", label: "انوینٹری", roles: ["principal", "admin", "accountant"] },
      { href: "/dashboard/notices", label: "نوٹس بورڈ", roles: ["principal", "admin", "teacher", "parent"] },
      { href: "/dashboard/alumni", label: "سابق طلبہ", roles: ["principal", "admin"] },
      { href: "/dashboard/id-cards", label: "شناختی کارڈ", roles: ["principal", "admin"] },
      { href: "/dashboard/reports", label: "رپورٹس", roles: ["principal", "admin", "accountant"] },
      { href: "/dashboard/backup", label: "بیک اپ / ایکسپورٹ", roles: ["principal", "admin"] },
    ],
  },
];

async function logout() {
  "use server";
  await destroySession();
  redirect("/login");
}

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSession();
  if (!user) redirect("/login");
  // No DB configured -> back to the root page, which renders the
  // "DATABASE_URL not set" guidance instead of throwing here.
  if (!hasDb()) redirect("/");
  const db = getDb();
  const [school] = await db
    .select()
    .from(schools)
    .where(eq(schools.id, user.schoolId))
    .limit(1);

  const visible = NAV.map((s) => ({
    ...s,
    items: s.items.filter((i) => i.roles.includes(user.role)),
  })).filter((s) => s.items.length > 0);

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="no-print w-full bg-emerald-800 p-4 text-white md:w-64 md:shrink-0">
        <div className="mb-1 text-2xl font-bold">School OS</div>
        <div className="mb-4 text-sm text-emerald-200">
          {school?.name ?? ""} — {user.name}
        </div>
        <nav className="flex flex-row flex-wrap gap-4 md:flex-col md:flex-nowrap md:gap-0">
          {visible.map((s) => (
            <div key={s.section} className="mb-3">
              <div className="mb-1 text-xs font-bold text-emerald-300">
                {s.section}
              </div>
              {s.items.map((i) => (
                <Link
                  key={i.href}
                  href={i.href}
                  className="block rounded px-2 py-1.5 hover:bg-emerald-700"
                >
                  {i.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <form action={logout} className="mt-4">
          <button
            type="submit"
            className="w-full rounded-lg bg-emerald-900 px-4 py-2 font-semibold"
          >
            لاگ آؤٹ
          </button>
        </form>
      </aside>
      <main className="flex-1 p-4 md:p-6">
        <div className="no-print mb-4 text-sm text-zinc-500">
          {formatHijri(todayStr())} — {todayStr()}
        </div>
        {children}
      </main>
    </div>
  );
}
