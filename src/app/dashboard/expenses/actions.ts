"use server";

// School OS — M2 Expenses: kharcha register CRUD (category, amount,
// date, note, receiptRef). Money is integer PKR.
// Roles: principal / admin / accountant only (server-side, requireRole).
import { redirect } from "next/navigation";
import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { expenses } from "@/lib/schema";

const CATEGORIES = [
  "bijli",
  "rent",
  "maintenance",
  "stationery",
  "other",
] as const;
type Category = (typeof CATEGORIES)[number];

function parseAmount(raw: FormDataEntryValue | null): number {
  const n = Math.floor(Number(raw ?? NaN));
  return Number.isFinite(n) ? n : NaN;
}

function readFields(formData: FormData) {
  return {
    category: String(formData.get("category") ?? ""),
    amount: parseAmount(formData.get("amount")),
    date: String(formData.get("date") ?? "").trim(),
    note: String(formData.get("note") ?? "").trim() || null,
    receiptRef: String(formData.get("receiptRef") ?? "").trim() || null,
  };
}

function validate(f: ReturnType<typeof readFields>): string | null {
  if (!(CATEGORIES as readonly string[]).includes(f.category))
    return "خرچے کی قسم چنیں۔";
  if (!Number.isFinite(f.amount) || f.amount <= 0)
    return "رقم 0 سے زیادہ ہونی چاہیے۔";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) return "تاریخ درست لکھیں۔";
  return null;
}

export async function createExpenseAction(formData: FormData) {
  const user = await requireRole("principal", "admin", "accountant");
  const f = readFields(formData);
  const month = f.date.slice(0, 7);
  const fail = (msg: string) =>
    redirect(
      `/dashboard/expenses?month=${month}&error=${encodeURIComponent(msg)}`,
    );
  const err = validate(f);
  if (err) return fail(err);
  const db = getDb();
  await db.insert(expenses).values({
    schoolId: user.schoolId,
    category: f.category as Category,
    amount: f.amount,
    date: f.date,
    note: f.note,
    receiptRef: f.receiptRef,
  });
  redirect(
    `/dashboard/expenses?month=${month}&ok=${encodeURIComponent("خرچہ درج ہو گیا۔")}`,
  );
}

export async function updateExpenseAction(formData: FormData) {
  const user = await requireRole("principal", "admin", "accountant");
  const expenseId = Number(formData.get("expenseId"));
  const f = readFields(formData);
  const month = f.date.slice(0, 7);
  const fail = (msg: string) =>
    redirect(
      `/dashboard/expenses?month=${month}&error=${encodeURIComponent(msg)}`,
    );
  if (!expenseId) return fail("خرچہ نہیں ملا۔");
  const err = validate(f);
  if (err) return fail(err);
  const db = getDb();
  const [row] = await db
    .select({ id: expenses.id })
    .from(expenses)
    .where(
      and(eq(expenses.id, expenseId), eq(expenses.schoolId, user.schoolId)),
    )
    .limit(1);
  if (!row) return fail("خرچہ نہیں ملا۔");
  await db
    .update(expenses)
    .set({
      category: f.category as Category,
      amount: f.amount,
      date: f.date,
      note: f.note,
      receiptRef: f.receiptRef,
    })
    .where(eq(expenses.id, expenseId));
  redirect(
    `/dashboard/expenses?month=${month}&ok=${encodeURIComponent("خرچہ اپ ڈیٹ ہو گیا۔")}`,
  );
}

export async function deleteExpenseAction(formData: FormData) {
  const user = await requireRole("principal", "admin", "accountant");
  const expenseId = Number(formData.get("expenseId"));
  const month = String(formData.get("month") ?? "").trim();
  if (!expenseId) redirect("/dashboard/expenses");
  const db = getDb();
  await db
    .delete(expenses)
    .where(
      and(
        eq(expenses.id, expenseId),
        eq(expenses.schoolId, user.schoolId),
      ),
    );
  redirect(
    `/dashboard/expenses?month=${month}&ok=${encodeURIComponent("خرچہ حذف ہو گیا۔")}`,
  );
}
