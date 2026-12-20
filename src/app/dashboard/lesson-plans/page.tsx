import { eq, and, inArray, asc, desc } from "drizzle-orm";
import { getDb, hasDb } from "@/lib/db";
import { requireRole, getTeacherClassIds } from "@/lib/auth";
import { lessonPlans, classes } from "@/lib/schema";
import { formatGregorian } from "@/lib/dates";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  SubmitButton,
  TextField,
} from "@/components/ui";
import { createLessonPlan, deleteLessonPlan } from "./actions";

export default async function LessonPlansPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireRole("principal", "admin", "teacher");
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const classFilter = Number(sp.classId ?? 0) || null;
  const weekFilter = typeof sp.weekStart === "string" ? sp.weekStart : "";

  if (!hasDb()) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="سبق منصوبہ" />
        <Alert tone="warn">DATABASE_URL سیٹ نہیں ہے۔</Alert>
      </div>
    );
  }
  const db = getDb();
  const teacherClassIds =
    user.role === "teacher" ? await getTeacherClassIds(user.id) : null;
  const classList = await db
    .select()
    .from(classes)
    .where(
      teacherClassIds
        ? and(
            eq(classes.schoolId, user.schoolId),
            inArray(classes.id, teacherClassIds),
          )
        : eq(classes.schoolId, user.schoolId),
    )
    .orderBy(asc(classes.name));
  const className = new Map(
    classList.map((c) => [c.id, `${c.name}${c.section ? ` (${c.section})` : ""}`]),
  );
  const visibleClassIds = classList.map((c) => c.id);

  const filters = [eq(lessonPlans.schoolId, user.schoolId)];
  if (visibleClassIds.length > 0)
    filters.push(inArray(lessonPlans.classId, visibleClassIds));
  if (classFilter) filters.push(eq(lessonPlans.classId, classFilter));
  if (weekFilter) filters.push(eq(lessonPlans.weekStart, weekFilter));

  const plans =
    visibleClassIds.length > 0
      ? await db
          .select()
          .from(lessonPlans)
          .where(and(...filters))
          .orderBy(desc(lessonPlans.weekStart))
          .limit(50)
      : [];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="سبق منصوبہ"
        subtitle={
          user.role === "teacher"
            ? "آپ کی کلاسوں کے ہفتہ وار سبق منصوبے۔"
            : "تمام کلاسوں کے ہفتہ وار سبق منصوبے۔"
        }
      />
      {error ? <Alert tone="error">{error}</Alert> : null}
      {ok ? <Alert tone="ok">{ok}</Alert> : null}

      <Card>
        <h2 className="mb-2 text-lg font-bold">نیا سبق منصوبہ</h2>
        <form action={createLessonPlan} className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">کلاس</span>
              <select name="classId" required className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
                <option value="">— منتخب کریں —</option>
                {classList.map((c) => (
                  <option key={c.id} value={c.id}>{className.get(c.id)}</option>
                ))}
              </select>
            </label>
            <TextField label="مضمون" name="subject" required placeholder="مثلاً: ریاضی" />
            <TextField label="ہفتے کی شروعات" name="weekStart" type="date" required />
            <TextField label="موضوع" name="topic" required placeholder="مثلاً: کسر کی جمع" />
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">مقاصد</span>
            <textarea
              name="objectives"
              rows={3}
              placeholder="اس ہفتے طالب علم کیا سیکھیں گے؟"
              className="rounded-lg border border-zinc-300 bg-white px-4 py-3"
            />
          </label>
          <div>
            <SubmitButton label="منصوبہ محفوظ کریں" />
          </div>
        </form>
      </Card>

      <Card>
        <form method="get" className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">کلاس</span>
            <select name="classId" defaultValue={classFilter ?? ""} className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
              <option value="">سب کلاسیں</option>
              {classList.map((c) => (
                <option key={c.id} value={c.id}>{className.get(c.id)}</option>
              ))}
            </select>
          </label>
          <TextField label="ہفتہ" name="weekStart" type="date" defaultValue={weekFilter} />
          <SubmitButton label="فلٹر کریں" />
        </form>
      </Card>

      {plans.length === 0 ? (
        <EmptyState text="ابھی کوئی سبق منصوبہ نہیں ہے — اوپر سے پہلا منصوبہ بنائیں۔" />
      ) : (
        <div className="flex flex-col gap-3">
          {plans.map((p) => (
            <Card key={p.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong className="text-lg">{p.topic}</strong>
                  <div className="text-sm text-zinc-600">
                    {p.subject} • {className.get(p.classId) ?? ""} • ہفتہ:{" "}
                    {formatGregorian(p.weekStart)}
                  </div>
                  {p.objectives ? (
                    <div className="mt-1 text-sm">{p.objectives}</div>
                  ) : null}
                </div>
                <form action={deleteLessonPlan}>
                  <input type="hidden" name="planId" value={p.id} />
                  <button type="submit" className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-700">
                    حذف کریں
                  </button>
                </form>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
