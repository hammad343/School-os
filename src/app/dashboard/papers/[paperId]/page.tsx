import { redirect } from "next/navigation";
import { eq, and, inArray, asc } from "drizzle-orm";
import { getDb, hasDb } from "@/lib/db";
import { requireRole, getTeacherClassIds } from "@/lib/auth";
import { papers, paperQuestions, questionBank, classes } from "@/lib/schema";
import { PageHeader, Card, Alert, EmptyState } from "@/components/ui";
import { PrintButton } from "../../exams/print-button";

const TYPE_LABEL: Record<string, string> = {
  mcq: "MCQ",
  short: "مختصر سوال",
  long: "تفصیلی سوال",
};

export default async function PaperViewPage({
  params,
  searchParams,
}: {
  params: Promise<{ paperId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireRole("principal", "admin", "teacher");
  const { paperId } = await params;
  const sp = await searchParams;
  const showKey = sp.key === "1";
  const paperIdNum = Number(paperId);
  if (!Number.isFinite(paperIdNum)) redirect("/dashboard/papers");
  if (!hasDb()) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="پیپر" />
        <Alert tone="warn">DATABASE_URL سیٹ نہیں ہے۔</Alert>
      </div>
    );
  }
  const db = getDb();
  const [paper] = await db
    .select()
    .from(papers)
    .where(and(eq(papers.id, paperIdNum), eq(papers.schoolId, user.schoolId)))
    .limit(1);
  if (!paper) redirect("/dashboard/papers");
  if (user.role === "teacher") {
    const allowed = await getTeacherClassIds(user.id);
    if (!allowed.includes(paper.classId)) redirect("/login");
  }
  const [cls] = await db
    .select()
    .from(classes)
    .where(eq(classes.id, paper.classId))
    .limit(1);
  const links = await db
    .select()
    .from(paperQuestions)
    .where(eq(paperQuestions.paperId, paper.id))
    .orderBy(asc(paperQuestions.sortOrder));
  const questions =
    links.length > 0
      ? await db
          .select()
          .from(questionBank)
          .where(inArray(questionBank.id, links.map((l) => l.questionId)))
      : [];
  const byId = new Map(questions.map((q) => [q.id, q]));
  const ordered = links
    .map((l) => byId.get(l.questionId))
    .filter((q): q is typeof questionBank.$inferSelect => !!q);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={paper.title}
        subtitle={`${paper.subject} — ${cls?.name ?? ""}${cls?.section ? ` (${cls.section})` : ""} • کل ${paper.totalMarks} نمبر`}
        action={<PrintButton label="پرنٹ کریں" />}
      />
      <Alert tone="info">سوال question bank سے آتے ہیں — AI سوال نہیں بناتی۔</Alert>
      <div className="no-print flex flex-wrap gap-2">
        <a
          href={`/dashboard/papers/${paper.id}`}
          className={`rounded-lg px-3 py-2 font-semibold ${showKey ? "bg-zinc-100" : "bg-emerald-700 text-white"}`}
        >
          پیپر
        </a>
        <a
          href={`/dashboard/papers/${paper.id}?key=1`}
          className={`rounded-lg px-3 py-2 font-semibold ${showKey ? "bg-emerald-700 text-white" : "bg-zinc-100"}`}
        >
          جوابی کلید
        </a>
        <a href="/dashboard/papers" className="rounded-lg bg-zinc-100 px-3 py-2 font-semibold">
          ← پیپر بینک
        </a>
      </div>
      {ordered.length === 0 ? (
        <EmptyState text="اس پیپر میں کوئی سوال نہیں ہے۔" />
      ) : (
        <Card>
          <ol className="flex list-decimal flex-col gap-4 pe-4">
            {ordered.map((q) => (
              <li key={q.id}>
                <div className="flex flex-wrap justify-between gap-2">
                  <span>
                    <strong>{TYPE_LABEL[q.type]}</strong>
                    {q.chapter ? ` — ${q.chapter}` : ""}
                  </span>
                  <span className="font-semibold">{q.marks} نمبر</span>
                </div>
                <div>{q.questionText}</div>
                {showKey && q.answerKey ? (
                  <div className="mt-1 rounded bg-emerald-50 px-2 py-1 text-sm text-emerald-900">
                    جواب: {q.answerKey}
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
          <p className="mt-4 font-bold">کل نمبر: {paper.totalMarks}</p>
        </Card>
      )}
    </div>
  );
}
