"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { biseEntries, students, classes } from "@/lib/schema";
import { biseIsReady } from "../exams/logic";

function back(msg: string, ok = false, extra = "") {
  const p = ok ? "ok" : "error";
  redirect(
    `/dashboard/bise?${p}=${encodeURIComponent(msg)}${extra ? `&${extra}` : ""}`,
  );
}

/**
 * Build the registration list from student records for one exam year + class.
 * Existing entries are kept: a "submitted" entry is never downgraded, and
 * challan details are never overwritten. Other entries get their
 * ready/incomplete status recomputed from the student's B-Form + DOB.
 */
export async function buildBiseList(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const examYear = Number(formData.get("examYear"));
  const classId = Number(formData.get("classId"));
  const thisYear = new Date().getFullYear();
  if (!Number.isFinite(examYear) || examYear < 2000 || examYear > thisYear + 2)
    return back("امتحان کا سال درست نہیں ہے۔");
  if (!classId) return back("کلاس منتخب کریں۔");
  const db = getDb();
  const [cls] = await db
    .select()
    .from(classes)
    .where(and(eq(classes.id, classId), eq(classes.schoolId, user.schoolId)))
    .limit(1);
  if (!cls) return back("کلاس نہیں ملی۔");

  const roster = await db
    .select()
    .from(students)
    .where(
      and(
        eq(students.schoolId, user.schoolId),
        eq(students.classId, classId),
        eq(students.status, "active"),
      ),
    );
  if (roster.length === 0)
    return back("اس کلاس میں کوئی فعال طالب علم نہیں ہے۔");

  let created = 0;
  let updated = 0;
  for (const s of roster) {
    const ready = biseIsReady(s);
    const [existing] = await db
      .select()
      .from(biseEntries)
      .where(
        and(
          eq(biseEntries.studentId, s.id),
          eq(biseEntries.examYear, examYear),
        ),
      )
      .limit(1);
    if (!existing) {
      await db.insert(biseEntries).values({
        schoolId: user.schoolId,
        studentId: s.id,
        examYear,
        status: ready ? "ready" : "incomplete",
      });
      created += 1;
    } else if (existing.status !== "submitted") {
      const next = ready ? "ready" : "incomplete";
      if (existing.status !== next) {
        await db
          .update(biseEntries)
          .set({ status: next })
          .where(eq(biseEntries.id, existing.id));
        updated += 1;
      }
    }
  }
  revalidatePath("/dashboard/bise");
  return back(
    `فہرست تیار — ${created} نئے، ${updated} کی حیثیت تازہ ہوئی، کل ${roster.length} طالب علم۔`,
    true,
    `year=${examYear}&classId=${classId}`,
  );
}

/** Save challan number / paid flag; optionally mark the entry submitted. */
export async function updateBiseEntry(formData: FormData) {
  const user = await requireRole("principal", "admin");
  const entryId = Number(formData.get("entryId"));
  const challanNo = String(formData.get("challanNo") ?? "").trim() || null;
  const challanPaid = formData.get("challanPaid") === "on";
  const markSubmitted = formData.get("markSubmitted") === "on";
  const year = String(formData.get("year") ?? "");
  const classId = String(formData.get("classId") ?? "");
  const db = getDb();
  const [entry] = await db
    .select()
    .from(biseEntries)
    .where(
      and(eq(biseEntries.id, entryId), eq(biseEntries.schoolId, user.schoolId)),
    )
    .limit(1);
  if (!entry) return back("اندراج نہیں ملا۔");
  let status = entry.status;
  if (markSubmitted) {
    status = "submitted";
  } else if (entry.status === "submitted") {
    status = "submitted"; // once submitted, stays submitted
  } else {
    const [s] = await db
      .select()
      .from(students)
      .where(eq(students.id, entry.studentId))
      .limit(1);
    status = s && biseIsReady(s) ? "ready" : "incomplete";
  }
  await db
    .update(biseEntries)
    .set({ challanNo, challanPaid, status })
    .where(eq(biseEntries.id, entry.id));
  revalidatePath("/dashboard/bise");
  return back("محفوظ کر دیا گیا۔", true, `year=${year}&classId=${classId}`);
}
