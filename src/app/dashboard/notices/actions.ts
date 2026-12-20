"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { notices } from "@/lib/schema";
import { todayStr } from "@/lib/dates";

type Audience = "all" | "parents" | "teachers" | "students";
const AUDIENCES: Audience[] = ["all", "parents", "teachers", "students"];

function fail(msg: string): never {
  redirect(`/dashboard/notices?error=${encodeURIComponent(msg)}`);
}

function ok(msg: string): never {
  revalidatePath("/dashboard/notices");
  revalidatePath("/dashboard");
  redirect(`/dashboard/notices?ok=${encodeURIComponent(msg)}`);
}

function intVal(v: FormDataEntryValue | null): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? n : NaN;
}

export async function addNotice(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const title = String(formData.get("title") ?? "").trim();
  const text = String(formData.get("text") ?? "").trim();
  const audience = String(formData.get("audience") ?? "all") as Audience;
  const date = String(formData.get("date") ?? "").trim() || todayStr();
  if (!title || !text) return fail("عنوان اور متن دونوں ضروری ہیں۔");
  if (!AUDIENCES.includes(audience)) return fail("غلط سامعین۔");
  await getDb().insert(notices).values({
    schoolId: user.schoolId,
    title,
    text,
    audience,
    date,
    createdBy: user.id,
  });
  return ok("نوٹس لگا دیا گیا۔");
}

export async function deleteNotice(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const id = intVal(formData.get("noticeId"));
  if (!Number.isFinite(id)) return fail("غلط انتخاب۔");
  await getDb()
    .delete(notices)
    .where(and(eq(notices.id, id), eq(notices.schoolId, user.schoolId)));
  return ok("نوٹس ہٹا دیا گیا۔");
}
