import { eq, desc } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { admissionEnquiries, classes } from "@/lib/schema";
import { requireRole } from "@/lib/auth";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  TextField,
  SubmitButton,
} from "@/components/ui";
import { createEnquiry, approveEnquiry, rejectEnquiry } from "./actions";

const STATUS_LABELS: Record<string, string> = {
  pending: "زیر غور",
  approved: "منظور",
  rejected: "مسترد",
};

/** Admission enquiries: in-app form, approve creates a student. */
export default async function EnquiriesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const user = await requireRole("principal", "admin");
  const { error, ok } = await searchParams;
  const db = getDb();

  const classRows = await db
    .select()
    .from(classes)
    .where(eq(classes.schoolId, user.schoolId))
    .orderBy(classes.name);

  const list = await db
    .select()
    .from(admissionEnquiries)
    .where(eq(admissionEnquiries.schoolId, user.schoolId))
    .orderBy(desc(admissionEnquiries.id))
    .limit(100);
  const pending = list.filter((e) => e.status === "pending");
  const decided = list.filter((e) => e.status !== "pending");

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="داخلہ درخواستیں"
        subtitle="جو والدین اسکول آ کر یا فون پر داخلہ پوچھتے ہیں، ان کی درخواست یہاں درج کریں۔"
      />

      {error ? <Alert tone="error">{error}</Alert> : null}
      {ok ? <Alert tone="ok">{ok}</Alert> : null}

      <Alert tone="info">Public link nahi hai — form app ke andar hai.</Alert>

      <Card>
        <h2 className="mb-3 text-lg font-bold">نئی درخواست درج کریں</h2>
        <form action={createEnquiry} className="grid gap-3 md:grid-cols-2">
          <TextField label="طالب علم کا نام *" name="studentName" required />
          <TextField
            label="جس کلاس میں داخلہ چاہیے *"
            name="classApplied"
            placeholder="مثلاً Class 5"
            required
          />
          <TextField label="سرپرست کا نام *" name="guardianName" required />
          <TextField
            label="سرپرست کا فون *"
            name="guardianPhone"
            type="tel"
            dir="ltr"
            placeholder="03XX-XXXXXXX"
            required
          />
          <div className="md:col-span-2">
            <SubmitButton label="درخواست محفوظ کریں" />
          </div>
        </form>
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-bold">
          زیر غور درخواستیں ({pending.length})
        </h2>
        {pending.length === 0 ? (
          <EmptyState text="ابھی کوئی درخواست زیر غور نہیں ہے۔" />
        ) : (
          <ul className="flex flex-col gap-3">
            {pending.map((e) => (
              <li
                key={e.id}
                className="rounded-lg border border-zinc-200 p-3"
              >
                <div className="font-bold">{e.studentName}</div>
                <div className="text-sm text-zinc-600">
                  کلاس: {e.classApplied} · سرپرست: {e.guardianName} ·{" "}
                  <span dir="ltr">{e.guardianPhone}</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-3">
                  {classRows.length > 0 ? (
                    <form action={approveEnquiry} className="flex flex-wrap items-end gap-2">
                      <input type="hidden" name="enquiryId" value={e.id} />
                      <label className="flex flex-col gap-1">
                        <span className="text-sm font-semibold">کلاس چنیں</span>
                        <select
                          name="classId"
                          required
                          defaultValue=""
                          className="rounded-lg border border-zinc-300 bg-white px-4 py-2"
                        >
                          <option value="" disabled>
                            کلاس
                          </option>
                          {classRows.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                              {c.section ? ` — ${c.section}` : ""}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="submit"
                        className="rounded-lg bg-emerald-700 px-5 py-2 font-bold text-white shadow"
                      >
                        منظور کریں
                      </button>
                    </form>
                  ) : (
                    <p className="text-sm text-zinc-500">
                      منظور کرنے کے لیے پہلے کوئی کلاس بنائیں۔
                    </p>
                  )}
                  <form action={rejectEnquiry}>
                    <input type="hidden" name="enquiryId" value={e.id} />
                    <button
                      type="submit"
                      className="rounded-lg bg-red-700 px-5 py-2 font-bold text-white shadow"
                    >
                      مسترد کریں
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-bold">فیصلہ شدہ درخواستیں</h2>
        {decided.length === 0 ? (
          <EmptyState text="ابھی کوئی فیصلہ شدہ درخواست نہیں ہے۔" />
        ) : (
          <ul className="flex flex-col gap-2">
            {decided.map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-2 border-b border-zinc-100 pb-2">
                <span className="font-bold">{e.studentName}</span>
                <span className="text-sm text-zinc-600">
                  {e.classApplied} · {STATUS_LABELS[e.status] ?? e.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
