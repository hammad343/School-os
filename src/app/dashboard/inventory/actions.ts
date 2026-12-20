"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { inventoryItems, inventoryMoves } from "@/lib/schema";
import { todayStr } from "@/lib/dates";

const ROLES = ["principal", "admin", "accountant"] as const;

function fail(msg: string): never {
  redirect(`/dashboard/inventory?error=${encodeURIComponent(msg)}`);
}

function ok(msg: string): never {
  revalidatePath("/dashboard/inventory");
  redirect(`/dashboard/inventory?ok=${encodeURIComponent(msg)}`);
}

function intVal(v: FormDataEntryValue | null): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? n : NaN;
}

export async function addItem(formData: FormData) {
  const user = await requireRole(...ROLES);
  const name = String(formData.get("name") ?? "").trim();
  const qty = intVal(formData.get("qty"));
  const lowStockAt = intVal(formData.get("lowStockAt"));
  if (!name) return fail("چیز کا نام ضروری ہے۔");
  if (!Number.isFinite(qty) || qty < 0) return fail("تعداد درست عدد میں لکھیں۔");
  if (!Number.isFinite(lowStockAt) || lowStockAt < 0)
    return fail("کم اسٹاک کی حد درست عدد میں لکھیں۔");
  await getDb().insert(inventoryItems).values({
    schoolId: user.schoolId,
    name,
    qty,
    lowStockAt,
  });
  return ok("چیز شامل کر دی گئی۔");
}

export async function updateItem(formData: FormData) {
  const user = await requireRole(...ROLES);
  const id = intVal(formData.get("itemId"));
  const name = String(formData.get("name") ?? "").trim();
  const lowStockAt = intVal(formData.get("lowStockAt"));
  if (!Number.isFinite(id) || !name) return fail("چیز کا نام ضروری ہے۔");
  if (!Number.isFinite(lowStockAt) || lowStockAt < 0)
    return fail("کم اسٹاک کی حد درست عدد میں لکھیں۔");
  const db = getDb();
  const [item] = await db
    .select({ id: inventoryItems.id })
    .from(inventoryItems)
    .where(
      and(
        eq(inventoryItems.id, id),
        eq(inventoryItems.schoolId, user.schoolId),
      ),
    )
    .limit(1);
  if (!item) return fail("چیز نہیں ملی۔");
  await db
    .update(inventoryItems)
    .set({ name, lowStockAt })
    .where(eq(inventoryItems.id, id));
  return ok("چیز اپ ڈیٹ کر دی گئی۔");
}

export async function deleteItem(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const id = intVal(formData.get("itemId"));
  if (!Number.isFinite(id)) return fail("غلط انتخاب۔");
  const db = getDb();
  const [item] = await db
    .select({ id: inventoryItems.id })
    .from(inventoryItems)
    .where(
      and(
        eq(inventoryItems.id, id),
        eq(inventoryItems.schoolId, user.schoolId),
      ),
    )
    .limit(1);
  if (!item) return fail("چیز نہیں ملی۔");
  await db.delete(inventoryMoves).where(eq(inventoryMoves.itemId, id));
  await db.delete(inventoryItems).where(eq(inventoryItems.id, id));
  return ok("چیز حذف کر دی گئی۔");
}

export async function addMove(formData: FormData) {
  const user = await requireRole(...ROLES);
  const itemId = intVal(formData.get("itemId"));
  const qty = intVal(formData.get("qty"));
  const type = String(formData.get("type") ?? "") as "in" | "out";
  const toWhom = String(formData.get("toWhom") ?? "").trim() || null;
  const date = String(formData.get("date") ?? "").trim() || todayStr();
  if (!Number.isFinite(itemId) || !Number.isFinite(qty) || qty <= 0)
    return fail("تعداد درست عدد میں لکھیں۔");
  if (!["in", "out"].includes(type)) return fail("غلط انتخاب۔");
  const db = getDb();
  const [item] = await db
    .select()
    .from(inventoryItems)
    .where(
      and(
        eq(inventoryItems.id, itemId),
        eq(inventoryItems.schoolId, user.schoolId),
      ),
    )
    .limit(1);
  if (!item) return fail("چیز نہیں ملی۔");
  const newQty = type === "in" ? item.qty + qty : item.qty - qty;
  if (newQty < 0)
    return fail(
      `نکالنے سے انکار — اسٹاک ${item.qty} ہے، ${qty} نکالنے پر تعداد منفی ہو جائے گی۔`,
    );
  await db.transaction(async (tx) => {
    await tx.insert(inventoryMoves).values({ itemId, qty, type, toWhom, date });
    await tx
      .update(inventoryItems)
      .set({ qty: newQty })
      .where(eq(inventoryItems.id, itemId));
  });
  return ok(type === "in" ? "اسٹاک میں اضافہ درج کر دیا گیا۔" : "اسٹاک سے نکالنا درج کر دیا گیا۔");
}
