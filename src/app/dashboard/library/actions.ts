"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { libraryBooks, libraryIssues, students } from "@/lib/schema";

const ROLES = ["principal", "admin", "teacher"] as const;

function fail(msg: string): never {
  redirect(`/dashboard/library?error=${encodeURIComponent(msg)}`);
}

function ok(msg: string): never {
  revalidatePath("/dashboard/library");
  redirect(`/dashboard/library?ok=${encodeURIComponent(msg)}`);
}

function intVal(v: FormDataEntryValue | null): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? n : NaN;
}

export async function addBook(formData: FormData) {
  const user = await requireRole(...ROLES);
  const title = String(formData.get("title") ?? "").trim();
  const author = String(formData.get("author") ?? "").trim();
  const qty = intVal(formData.get("qty"));
  if (!title) return fail("کتاب کا نام ضروری ہے۔");
  if (!Number.isFinite(qty) || qty < 0) return fail("تعداد درست عدد میں لکھیں۔");
  await getDb().insert(libraryBooks).values({
    schoolId: user.schoolId,
    title,
    author,
    qty,
    available: qty,
  });
  return ok("کتاب شامل کر دی گئی۔");
}

export async function updateBook(formData: FormData) {
  const user = await requireRole(...ROLES);
  const id = intVal(formData.get("bookId"));
  const title = String(formData.get("title") ?? "").trim();
  const author = String(formData.get("author") ?? "").trim();
  const qty = intVal(formData.get("qty"));
  if (!Number.isFinite(id) || !title) return fail("کتاب کا نام ضروری ہے۔");
  if (!Number.isFinite(qty) || qty < 0) return fail("تعداد درست عدد میں لکھیں۔");
  const db = getDb();
  const [book] = await db
    .select()
    .from(libraryBooks)
    .where(
      and(eq(libraryBooks.id, id), eq(libraryBooks.schoolId, user.schoolId)),
    )
    .limit(1);
  if (!book) return fail("کتاب نہیں ملی۔");
  // Keep issued copies constant: available moves with qty, never below 0.
  const issued = book.qty - book.available;
  const available = Math.max(0, qty - issued);
  await db
    .update(libraryBooks)
    .set({ title, author, qty, available })
    .where(eq(libraryBooks.id, id));
  return ok("کتاب اپ ڈیٹ کر دی گئی۔");
}

export async function deleteBook(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const id = intVal(formData.get("bookId"));
  if (!Number.isFinite(id)) return fail("غلط انتخاب۔");
  const db = getDb();
  const [book] = await db
    .select()
    .from(libraryBooks)
    .where(
      and(eq(libraryBooks.id, id), eq(libraryBooks.schoolId, user.schoolId)),
    )
    .limit(1);
  if (!book) return fail("کتاب نہیں ملی۔");
  if (book.available < book.qty)
    return fail("یہ کتاب ابھی کسی طالب علم کے پاس ہے — پہلے واپس لیں، پھر حذف کریں۔");
  await db.delete(libraryIssues).where(eq(libraryIssues.bookId, id));
  await db.delete(libraryBooks).where(eq(libraryBooks.id, id));
  return ok("کتاب حذف کر دی گئی۔");
}

export async function issueBook(formData: FormData) {
  const user = await requireRole(...ROLES);
  const bookId = intVal(formData.get("bookId"));
  const studentId = intVal(formData.get("studentId"));
  if (!Number.isFinite(bookId) || !Number.isFinite(studentId))
    return fail("کتاب اور طالب علم دونوں منتخب کریں۔");
  const db = getDb();
  const [book] = await db
    .select()
    .from(libraryBooks)
    .where(
      and(
        eq(libraryBooks.id, bookId),
        eq(libraryBooks.schoolId, user.schoolId),
      ),
    )
    .limit(1);
  if (!book) return fail("کتاب نہیں ملی۔");
  const [student] = await db
    .select({ id: students.id })
    .from(students)
    .where(
      and(
        eq(students.id, studentId),
        eq(students.schoolId, user.schoolId),
      ),
    )
    .limit(1);
  if (!student) return fail("طالب علم نہیں ملا۔");
  if (book.available <= 0)
    return fail("یہ کتاب اب دستیاب نہیں ہے — سب کاپیاں جاری ہو چکی ہیں۔");
  await db.transaction(async (tx) => {
    await tx.insert(libraryIssues).values({ bookId, studentId });
    await tx
      .update(libraryBooks)
      .set({ available: book.available - 1 })
      .where(eq(libraryBooks.id, bookId));
  });
  return ok("کتاب جاری کر دی گئی۔");
}

export async function returnBook(formData: FormData) {
  const user = await requireRole(...ROLES);
  const issueId = intVal(formData.get("issueId"));
  if (!Number.isFinite(issueId)) return fail("غلط انتخاب۔");
  const db = getDb();
  const [issue] = await db
    .select()
    .from(libraryIssues)
    .where(eq(libraryIssues.id, issueId))
    .limit(1);
  if (!issue || issue.returnedAt) return fail("یہ اجراء نہیں ملا یا واپس ہو چکا ہے۔");
  const [book] = await db
    .select()
    .from(libraryBooks)
    .where(
      and(
        eq(libraryBooks.id, issue.bookId),
        eq(libraryBooks.schoolId, user.schoolId),
      ),
    )
    .limit(1);
  if (!book) return fail("کتاب نہیں ملی۔");
  await db.transaction(async (tx) => {
    await tx
      .update(libraryIssues)
      .set({ returnedAt: new Date() })
      .where(eq(libraryIssues.id, issueId));
    await tx
      .update(libraryBooks)
      .set({ available: Math.min(book.qty, book.available + 1) })
      .where(eq(libraryBooks.id, book.id));
  });
  return ok("کتاب واپس کر دی گئی۔");
}
