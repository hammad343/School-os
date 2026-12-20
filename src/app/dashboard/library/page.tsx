import { eq, and, inArray, desc, isNull } from "drizzle-orm";
import { getDb, hasDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { libraryBooks, libraryIssues, students } from "@/lib/schema";
import {
  PageHeader,
  Card,
  Alert,
  EmptyState,
  SubmitButton,
  TextField,
} from "@/components/ui";
import {
  addBook,
  updateBook,
  deleteBook,
  issueBook,
  returnBook,
} from "./actions";

export default async function LibraryPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string; ok?: string }>;
}) {
  const user = await requireRole("principal", "admin", "teacher");
  const sp = (await searchParams) ?? {};

  if (!hasDb()) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="لائبریری" />
        <Alert tone="warn">DATABASE_URL سیٹ نہیں ہے — ڈیٹا بیس کے بغیر یہ صفحہ نہیں چلے گا۔</Alert>
      </div>
    );
  }
  const db = getDb();
  const books = await db
    .select()
    .from(libraryBooks)
    .where(eq(libraryBooks.schoolId, user.schoolId))
    .orderBy(libraryBooks.title);
  const studentList = await db
    .select()
    .from(students)
    .where(
      and(
        eq(students.schoolId, user.schoolId),
        eq(students.status, "active"),
      ),
    )
    .orderBy(students.name);
  const studentName = new Map(studentList.map((s) => [s.id, s.name]));
  const bookIds = books.map((b) => b.id);
  const openIssues =
    bookIds.length > 0
      ? await db
          .select()
          .from(libraryIssues)
          .where(
            and(
              inArray(libraryIssues.bookId, bookIds),
              isNull(libraryIssues.returnedAt),
            ),
          )
          .orderBy(desc(libraryIssues.issuedAt))
      : [];
  const bookTitle = new Map(books.map((b) => [b.id, b.title]));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="لائبریری" subtitle="کتابیں، اجراء اور واپسی۔" />
      {sp.error ? <Alert tone="error">{sp.error}</Alert> : null}
      {sp.ok ? <Alert tone="ok">{sp.ok}</Alert> : null}

      <Card>
        <h2 className="mb-3 text-lg font-bold">نئی کتاب شامل کریں</h2>
        <form action={addBook} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <TextField label="کتاب کا نام" name="title" required />
          <TextField label="مصنف" name="author" />
          <TextField label="تعداد" name="qty" type="number" min="0" step="1" defaultValue="1" required />
          <div className="flex items-end sm:col-span-3">
            <SubmitButton label="کتاب شامل کریں" />
          </div>
        </form>
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-bold">کتابیں ({books.length})</h2>
        {books.length === 0 ? (
          <EmptyState text="ابھی کوئی کتاب نہیں ہے — اوپر سے پہلی کتاب شامل کریں۔" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-100 text-sm">
              <thead>
                <tr className="border-b text-right">
                  <th className="py-2">کتاب</th>
                  <th className="py-2">مصنف</th>
                  <th className="py-2">کل</th>
                  <th className="py-2">دستیاب</th>
                  <th className="py-2">تبدیل کریں</th>
                </tr>
              </thead>
              <tbody>
                {books.map((b) => (
                  <tr key={b.id} className="border-b border-zinc-100">
                    <td className="py-2 font-semibold">{b.title}</td>
                    <td className="py-2">{b.author || "—"}</td>
                    <td className="py-2">{b.qty}</td>
                    <td className="py-2">
                      <strong className={b.available === 0 ? "text-red-700" : ""}>
                        {b.available}
                      </strong>
                    </td>
                    <td className="py-2">
                      <form action={updateBook} className="flex flex-wrap items-center gap-1">
                        <input type="hidden" name="bookId" value={b.id} />
                        <input
                          type="hidden"
                          name="title"
                          defaultValue={b.title}
                        />
                        <input
                          type="hidden"
                          name="author"
                          defaultValue={b.author}
                        />
                        <input
                          type="number"
                          name="qty"
                          min="0"
                          step="1"
                          defaultValue={b.qty}
                          aria-label="کل تعداد"
                          className="w-20 rounded-lg border border-zinc-300 px-2 py-1"
                        />
                        <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-1 text-white">
                          محفوظ کریں
                        </button>
                      </form>
                      {user.role !== "teacher" ? (
                        <form action={deleteBook} className="mt-1">
                          <input type="hidden" name="bookId" value={b.id} />
                          <button type="submit" className="text-sm text-red-700 underline">
                            حذف کریں
                          </button>
                        </form>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-bold">کتاب جاری کریں</h2>
        {books.length === 0 || studentList.length === 0 ? (
          <EmptyState text="جاری کرنے کے لیے پہلے کتاب اور طالب علم دونوں چاہیے۔" />
        ) : (
          <form action={issueBook} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">کتاب</span>
              <select name="bookId" required className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
                <option value="">— منتخب کریں —</option>
                {books.map((b) => (
                  <option key={b.id} value={b.id} disabled={b.available <= 0}>
                    {b.title} (دستیاب: {b.available})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">طالب علم</span>
              <select name="studentId" required className="rounded-lg border border-zinc-300 bg-white px-4 py-3">
                <option value="">— منتخب کریں —</option>
                {studentList.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </label>
            <div className="flex items-end">
              <SubmitButton label="جاری کریں" />
            </div>
          </form>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-bold">جاری شدہ کتابیں ({openIssues.length})</h2>
        {openIssues.length === 0 ? (
          <EmptyState text="ابھی کوئی کتاب جاری نہیں ہے۔" />
        ) : (
          <ul className="flex flex-col gap-2">
            {openIssues.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 p-3">
                <div>
                  <strong>{bookTitle.get(i.bookId) ?? "—"}</strong>
                  <span className="text-zinc-600">
                    {" — "}{studentName.get(i.studentId) ?? "—"} · جاری: {i.issuedAt.toISOString().slice(0, 10)}
                  </span>
                </div>
                <form action={returnBook}>
                  <input type="hidden" name="issueId" value={i.id} />
                  <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white">
                    واپس کریں
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
