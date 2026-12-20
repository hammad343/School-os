import { eq, asc } from "drizzle-orm";
import { getDb, hasDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { transportRoutes, routeStops, busStatus } from "@/lib/schema";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  SubmitButton,
  TextField,
} from "@/components/ui";
import {
  addRoute,
  deleteRoute,
  addStop,
  deleteStop,
  updateBusStatus,
} from "./actions";

const STATUS_LABEL: Record<string, string> = {
  at_school: "اسکول میں",
  departed: "روانہ ہو گئی",
  at_stop: "اسٹاپ پر",
  dropped: "بچے اتار دیے",
  idle: "کھڑی ہے",
};

const STATUS_BUTTONS: { value: string; label: string }[] = [
  { value: "at_school", label: "اسکول میں" },
  { value: "departed", label: "روانہ" },
  { value: "at_stop", label: "اسٹاپ پر" },
  { value: "dropped", label: "اتار دیے" },
  { value: "idle", label: "کھڑی ہے" },
];

export default async function TransportPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string; ok?: string }>;
}) {
  const user = await requireRole("principal", "admin", "teacher");
  const sp = (await searchParams) ?? {};

  if (!hasDb()) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="ٹرانسپورٹ" />
        <Alert tone="warn">DATABASE_URL سیٹ نہیں ہے — ڈیٹا بیس کے بغیر یہ صفحہ نہیں چلے گا۔</Alert>
      </div>
    );
  }
  const db = getDb();
  const routes = await db
    .select()
    .from(transportRoutes)
    .where(eq(transportRoutes.schoolId, user.schoolId))
    .orderBy(transportRoutes.name);
  const stopsByRoute = new Map<number, { id: number; name: string }[]>();
  const statusByRoute = new Map<
    number,
    { status: string; note: string | null; updatedAt: Date }
  >();
  for (const r of routes) {
    const stops = await db
      .select()
      .from(routeStops)
      .where(eq(routeStops.routeId, r.id))
      .orderBy(asc(routeStops.sortOrder), asc(routeStops.id));
    stopsByRoute.set(r.id, stops);
    const [st] = await db
      .select()
      .from(busStatus)
      .where(eq(busStatus.routeId, r.id))
      .limit(1);
    if (st) statusByRoute.set(r.id, st);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="ٹرانسپورٹ" subtitle="روٹس، اسٹاپس اور ڈرائیور کی حالت۔" />
      <Alert tone="info">
        Live GPS nahi hai — driver phone app chahiye; yahan routes, stops aur
        driver status updates hain.
      </Alert>
      {sp.error ? <Alert tone="error">{sp.error}</Alert> : null}
      {sp.ok ? <Alert tone="ok">{sp.ok}</Alert> : null}

      <Card>
        <h2 className="mb-3 text-lg font-bold">نیا روٹ شامل کریں</h2>
        <form action={addRoute} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <TextField label="روٹ کا نام" name="name" placeholder="روٹ 1 — صدر" required />
          <TextField label="ڈرائیور کا نام" name="driverName" />
          <TextField label="ڈرائیور کا فون" name="driverPhone" type="tel" />
          <div className="flex items-end sm:col-span-3">
            <SubmitButton label="روٹ شامل کریں" />
          </div>
        </form>
      </Card>

      {routes.length === 0 ? (
        <Card>
          <EmptyState text="ابھی کوئی روٹ نہیں ہے — اوپر سے پہلا روٹ شامل کریں۔" />
        </Card>
      ) : (
        routes.map((r) => {
          const stops = stopsByRoute.get(r.id) ?? [];
          const st = statusByRoute.get(r.id);
          return (
            <Card key={r.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold">{r.name}</h2>
                  <p className="text-sm text-zinc-600">
                    ڈرائیور: {r.driverName || "—"}
                    {r.driverPhone ? ` · ${r.driverPhone}` : ""}
                  </p>
                  <p className="text-sm">
                    حالت:{" "}
                    <strong>{st ? STATUS_LABEL[st.status] : "— (ابھی کوئی اپ ڈیٹ نہیں)"}</strong>
                    {st?.note ? ` — ${st.note}` : ""}
                    {st ? ` · ${st.updatedAt.toISOString().slice(0, 16).replace("T", " ")}` : ""}
                  </p>
                </div>
                {user.role !== "teacher" ? (
                  <form action={deleteRoute}>
                    <input type="hidden" name="routeId" value={r.id} />
                    <button
                      type="submit"
                      className="rounded-lg border border-red-300 px-3 py-1.5 text-sm text-red-700"
                    >
                      روٹ حذف کریں
                    </button>
                  </form>
                ) : null}
              </div>

              <h3 className="mt-4 font-bold">اسٹاپس (ترتیب سے)</h3>
              {stops.length === 0 ? (
                <p className="py-2 text-sm text-zinc-500">ابھی کوئی اسٹاپ نہیں ہے۔</p>
              ) : (
                <ol className="mt-2 flex flex-col gap-1">
                  {stops.map((s, i) => (
                    <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 px-3 py-2">
                      <span>
                        {i + 1}. {s.name}
                      </span>
                      {user.role !== "teacher" ? (
                        <form action={deleteStop}>
                          <input type="hidden" name="stopId" value={s.id} />
                          <button type="submit" className="text-sm text-red-700 underline">
                            حذف کریں
                          </button>
                        </form>
                      ) : null}
                    </li>
                  ))}
                </ol>
              )}
              <form action={addStop} className="mt-2 flex flex-wrap items-end gap-2">
                <input type="hidden" name="routeId" value={r.id} />
                <TextField label="نیا اسٹاپ" name="name" placeholder="اسٹاپ کا نام" required />
                <SubmitButton label="اسٹاپ شامل کریں" />
              </form>

              <h3 className="mt-4 font-bold">بس کی حالت (ایک ٹیپ)</h3>
              <form action={updateBusStatus} className="mt-2 flex flex-wrap items-end gap-2">
                <input type="hidden" name="routeId" value={r.id} />
                <TextField label="نوٹ (اختیاری)" name="note" placeholder="مثلاً: 10 منٹ دیر" />
                <div className="flex flex-wrap gap-2">
                  {STATUS_BUTTONS.map((b) => (
                    <button
                      key={b.value}
                      type="submit"
                      name="status"
                      value={b.value}
                      className={`rounded-lg px-4 py-2 font-bold text-white ${
                        st?.status === b.value ? "bg-emerald-800 ring-2 ring-emerald-400" : "bg-emerald-700"
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </form>
            </Card>
          );
        })
      )}
    </div>
  );
}
