import { eq, and, inArray, desc } from "drizzle-orm";
import { getDb, hasDb } from "@/lib/db";
import { requireRole, type Role } from "@/lib/auth";
import { notices } from "@/lib/schema";
import { todayStr } from "@/lib/dates";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  SubmitButton,
  TextField,
} from "@/components/ui";
import { addNotice, deleteNotice } from "./actions";

const AUDIENCE_LABEL: Record<string, string> = {
  all: "سب کے لیے",
  parents: "والدین",
  teachers: "اساتذہ",
  students: "طلبہ",
};

/** Server-side audience scope: what each role may see. */
function visibleAudiences(role: Role): string[] {
  if (role === "principal" || role === "admin") return ["all", "parents", "teachers", "students"];
  if (role === "teacher") return ["all", "teachers"];
  if (role === "parent") return ["all", "parents"];
  return ["all"];
}

export default async function NoticesPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string; ok?: string; audience?: string }>;
}) {
  const user = await requireRole("principal", "admin", "teacher", "parent");
  const sp = (await searchParams) ?? {};
  const filter =
    sp.audience && ["all", "parents", "teachers", "students"].includes(sp.audience)
      ? sp.audience
      : "all";

  if (!hasDb()) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="نوٹس بورڈ" />
        <Alert tone="warn">DATABASE_URL سیٹ نہیں ہے — ڈیٹا بیس کے بغیر یہ صفحہ نہیں چلے گا۔</Alert>
      </div>
    );
  }
  const db = getDb();
  const allowed = visibleAudiences(user.role);
  const list = await db
    .select()
    .from(notices)
    .where(
      and(
        eq(notices.schoolId, user.schoolId),
        inArray(
          notices.audience,
          allowed as ("all" | "parents" | "teachers" | "students")[],
        ),
      ),
    )
    .orderBy(desc(notices.date), desc(notices.id));
  const shown =
    filter === "all" ? list : list.filter((n) => n.audience === filter);
  const canManage = user.role === "principal" || user.role === "admin";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="نوٹس بورڈ" subtitle="اسکول کے اعلانات — سامعین کے حساب سے۔" />
      {sp.error ? <Alert tone="error">{sp.error}</Alert> : null}
      {sp.ok ? <Alert tone="ok">{sp.ok}</Alert> : null}

      {canManage ? (
        <Card>
          <h2 className="mb-3 text-lg font-bold">نیا نوٹس لگائیں</h2>
          <form action={addNotice} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField label="عنوان" name="title" required />
            <label className="flex flex-col gap-1">
              <span className="font-semibold">سامعین</span>
              <select name="audience" required className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
                <option value="all">سب کے لیے</option>
                <option value="parents">والدین</option>
                <option value="teachers">اساتذہ</option>
                <option value="students">طلبہ</option>
              </select>
            </label>
            <TextField label="تاریخ" name="date" type="date" defaultValue={todayStr()} />
            <div className="sm:col-span-2">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">متن</span>
                <textarea
                  name="text"
                  required
                  rows={3}
                  className="rounded-lg border border-zinc-300 bg-white px-4 py-3"
                />
              </label>
            </div>
            <div className="flex items-end sm:col-span-2">
              <SubmitButton label="نوٹس لگائیں" />
            </div>
          </form>
        </Card>
      ) : null}

      <Card>
        <form method="get" className="mb-3 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-semibold">سامعین کے حساب سے دیکھیں</span>
            <select
              name="audience"
              defaultValue={filter}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-2"
            >
              <option value="all">سب</option>
              {allowed
                .filter((a) => a !== "all")
                .map((a) => (
                  <option key={a} value={a}>
                    {AUDIENCE_LABEL[a]}
                  </option>
                ))}
            </select>
          </label>
          <button type="submit" className="rounded-lg border border-zinc-300 px-4 py-2 font-semibold">
            دیکھیں
          </button>
        </form>
        {shown.length === 0 ? (
          <EmptyState text="ابھی کوئی نوٹس نہیں ہے۔" />
        ) : (
          <ul className="flex flex-col gap-3">
            {shown.map((n) => (
              <li key={n.id} className="rounded-lg border border-zinc-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>{n.title}</strong>
                  <span className="text-sm text-zinc-500">
                    {AUDIENCE_LABEL[n.audience]} · {n.date}
                  </span>
                </div>
                <p className="text-zinc-700">{n.text}</p>
                {canManage ? (
                  <form action={deleteNotice} className="mt-1">
                    <input type="hidden" name="noticeId" value={n.id} />
                    <button type="submit" className="text-sm text-red-700 underline">
                      ہٹا دیں
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
