"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and, ne } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { requireRole, getTeacherClassIds } from "@/lib/auth";
import { timetable, classes } from "@/lib/schema";
import { generateTimetable, type TimetableSubjectInput } from "../exams/logic";

function back(msg: string, ok = false, extra = "") {
  const p = ok ? "ok" : "error";
  redirect(
    `/dashboard/timetable?${p}=${encodeURIComponent(msg)}${extra ? `&${extra}` : ""}`,
  );
}

async function assertClass(classId: number) {
  const user = await requireRole("principal", "admin", "teacher");
  if (user.role === "teacher") {
    const allowed = await getTeacherClassIds(user.id);
    if (!allowed.includes(classId)) redirect("/login");
  }
  const db = getDb();
  const [cls] = await db
    .select()
    .from(classes)
    .where(and(eq(classes.id, classId), eq(classes.schoolId, user.schoolId)))
    .limit(1);
  if (!cls) redirect("/dashboard/timetable");
  return user;
}

/** Manual edit: set subject/teacher/room for one class+day+period cell. */
export async function setCell(formData: FormData) {
  const classId = Number(formData.get("classId"));
  const day = Number(formData.get("day"));
  const period = Number(formData.get("period"));
  const subject = String(formData.get("subject") ?? "").trim();
  const teacherId = Number(formData.get("teacherId") ?? 0) || null;
  const room = String(formData.get("room") ?? "").trim() || null;
  const user = await assertClass(classId);
  if (!subject || !Number.isFinite(day) || day < 0 || day > 5)
    return back("مضمون، دن اور پیریڈ درست ہوں۔");
  if (!Number.isFinite(period) || period < 1 || period > 8)
    return back("پیریڈ 1 سے 8 کے درمیان ہونا چاہیے۔");
  const db = getDb();

  // Refuse a teacher/room double-booking in the same day+period (other class).
  const clash = await db
    .select()
    .from(timetable)
    .where(
      and(
        eq(timetable.schoolId, user.schoolId),
        eq(timetable.day, day),
        eq(timetable.period, period),
        ne(timetable.classId, classId),
      ),
    );
  if (teacherId != null && clash.some((c) => c.teacherId === teacherId))
    return back("یہ استاد اس دن اور پیریڈ میں دوسری کلاس میں مصروف ہے۔");
  if (room && clash.some((c) => c.room === room))
    return back("یہ کمرہ اس دن اور پیریڈ میں دوسری کلاس میں مصروف ہے۔");

  await db
    .insert(timetable)
    .values({ schoolId: user.schoolId, classId, day, period, subject, teacherId, room })
    .onConflictDoUpdate({
      target: [timetable.classId, timetable.day, timetable.period],
      set: { subject, teacherId, room },
    });
  revalidatePath("/dashboard/timetable");
  return back("ٹائم ٹیبل محفوظ ہوا۔", true, `classId=${classId}`);
}

export async function clearCell(formData: FormData) {
  const classId = Number(formData.get("classId"));
  const day = Number(formData.get("day"));
  const period = Number(formData.get("period"));
  await assertClass(classId);
  await getDb()
    .delete(timetable)
    .where(
      and(
        eq(timetable.classId, classId),
        eq(timetable.day, day),
        eq(timetable.period, period),
      ),
    );
  revalidatePath("/dashboard/timetable");
  return back("خانہ خالی کر دیا گیا۔", true, `classId=${classId}`);
}

/**
 * AI generator (greedy place-all): subjects with weekly counts, teachers and
 * rooms from the form. Replaces this class's timetable. Reports unplaced.
 */
export async function generateTimetableAction(formData: FormData) {
  const classId = Number(formData.get("classId"));
  const periodsPerDay = Number(formData.get("periodsPerDay") ?? 6) || 6;
  const user = await assertClass(classId);
  if (periodsPerDay < 1 || periodsPerDay > 8)
    return back("روزانہ پیریڈ 1 سے 8 کے درمیان ہوں۔");

  const subjects: TimetableSubjectInput[] = [];
  for (let i = 0; i < 8; i++) {
    const name = String(formData.get(`subject_${i}`) ?? "").trim();
    const weekly = Number(formData.get(`count_${i}`) ?? 0) || 0;
    if (!name || weekly <= 0) continue;
    subjects.push({
      name,
      weekly: Math.floor(weekly),
      teacherId: Number(formData.get(`teacher_${i}`) ?? 0) || null,
      room: String(formData.get(`room_${i}`) ?? "").trim() || null,
    });
  }
  if (subjects.length === 0)
    return back("کم از کم ایک مضمون اور اس کے ہفتہ وار پیریڈ لکھیں۔");

  const db = getDb();
  // Other classes' bookings block the same teacher/room in a day+period.
  const occupied = await db
    .select()
    .from(timetable)
    .where(
      and(
        eq(timetable.schoolId, user.schoolId),
        ne(timetable.classId, classId),
      ),
    );

  const result = generateTimetable(subjects, {
    days: 6,
    periodsPerDay,
    occupied: occupied.map((o) => ({
      day: o.day,
      period: o.period,
      teacherId: o.teacherId,
      room: o.room,
    })),
  });

  await db.delete(timetable).where(eq(timetable.classId, classId));
  if (result.placements.length > 0) {
    await db.insert(timetable).values(
      result.placements.map((p) => ({
        schoolId: user.schoolId,
        classId,
        day: p.day,
        period: p.period,
        subject: p.subject,
        teacherId: p.teacherId,
        room: p.room,
      })),
    );
  }
  revalidatePath("/dashboard/timetable");
  const unplacedNote =
    result.unplaced > 0
      ? ` — ${result.unplaced} پیریڈ نہیں رکھے جا سکے: ` +
        Object.entries(result.unplacedBySubject)
          .map(([s, n]) => `${s} (${n})`)
          .join("، ")
      : "";
  return back(
    `ٹائم ٹیبل بن گیا — ${result.placements.length} پیریڈ رکھے گئے، ${result.unplaced} رہ گئے۔${unplacedNote}`,
    result.unplaced === 0,
    `classId=${classId}`,
  );
}
