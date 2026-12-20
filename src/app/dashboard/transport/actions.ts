"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and, max } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { transportRoutes, routeStops, busStatus } from "@/lib/schema";

const ROLES = ["principal", "admin", "teacher"] as const;

type BusStatusValue = "at_school" | "departed" | "at_stop" | "dropped" | "idle";
const BUS_STATUSES: BusStatusValue[] = [
  "at_school",
  "departed",
  "at_stop",
  "dropped",
  "idle",
];

function fail(msg: string): never {
  redirect(`/dashboard/transport?error=${encodeURIComponent(msg)}`);
}

function ok(msg: string): never {
  revalidatePath("/dashboard/transport");
  redirect(`/dashboard/transport?ok=${encodeURIComponent(msg)}`);
}

function intVal(v: FormDataEntryValue | null): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? n : NaN;
}

async function ownRoute(routeId: number, schoolId: number) {
  const [row] = await getDb()
    .select({ id: transportRoutes.id })
    .from(transportRoutes)
    .where(
      and(
        eq(transportRoutes.id, routeId),
        eq(transportRoutes.schoolId, schoolId),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function addRoute(formData: FormData) {
  const user = await requireRole(...ROLES);
  const name = String(formData.get("name") ?? "").trim();
  const driverName = String(formData.get("driverName") ?? "").trim();
  const driverPhone = String(formData.get("driverPhone") ?? "").trim();
  if (!name) return fail("روٹ کا نام ضروری ہے۔");
  await getDb().insert(transportRoutes).values({
    schoolId: user.schoolId,
    name,
    driverName,
    driverPhone,
  });
  return ok("روٹ شامل کر دیا گیا۔");
}

export async function deleteRoute(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const id = intVal(formData.get("routeId"));
  if (!Number.isFinite(id)) return fail("غلط انتخاب۔");
  const route = await ownRoute(id, user.schoolId);
  if (!route) return fail("روٹ نہیں ملا۔");
  const db = getDb();
  await db.delete(routeStops).where(eq(routeStops.routeId, id));
  await db.delete(busStatus).where(eq(busStatus.routeId, id));
  await db.delete(transportRoutes).where(eq(transportRoutes.id, id));
  return ok("روٹ حذف کر دیا گیا۔");
}

export async function addStop(formData: FormData) {
  const user = await requireRole(...ROLES);
  const routeId = intVal(formData.get("routeId"));
  const name = String(formData.get("name") ?? "").trim();
  if (!Number.isFinite(routeId) || !name) return fail("اسٹاپ کا نام ضروری ہے۔");
  const route = await ownRoute(routeId, user.schoolId);
  if (!route) return fail("روٹ نہیں ملا۔");
  const db = getDb();
  const [m] = await db
    .select({ value: max(routeStops.sortOrder) })
    .from(routeStops)
    .where(eq(routeStops.routeId, routeId));
  await db.insert(routeStops).values({
    routeId,
    name,
    sortOrder: (m?.value ?? -1) + 1,
  });
  return ok("اسٹاپ شامل کر دیا گیا۔");
}

export async function deleteStop(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const id = intVal(formData.get("stopId"));
  if (!Number.isFinite(id)) return fail("غلط انتخاب۔");
  const db = getDb();
  const [stop] = await db
    .select({ routeId: routeStops.routeId })
    .from(routeStops)
    .where(eq(routeStops.id, id))
    .limit(1);
  if (!stop) return fail("اسٹاپ نہیں ملا۔");
  const route = await ownRoute(stop.routeId, user.schoolId);
  if (!route) return fail("اسٹاپ نہیں ملا۔");
  await db.delete(routeStops).where(eq(routeStops.id, id));
  return ok("اسٹاپ حذف کر دیا گیا۔");
}

export async function updateBusStatus(formData: FormData) {
  const user = await requireRole(...ROLES);
  const routeId = intVal(formData.get("routeId"));
  const status = String(formData.get("status") ?? "") as BusStatusValue;
  const note = String(formData.get("note") ?? "").trim() || null;
  if (!Number.isFinite(routeId) || !BUS_STATUSES.includes(status))
    return fail("غلط انتخاب۔");
  const route = await ownRoute(routeId, user.schoolId);
  if (!route) return fail("روٹ نہیں ملا۔");
  await getDb()
    .insert(busStatus)
    .values({ routeId, status, note, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: busStatus.routeId,
      set: { status, note, updatedAt: new Date() },
    });
  return ok("بس کی حالت اپ ڈیٹ کر دی گئی۔");
}
