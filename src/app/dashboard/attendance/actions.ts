"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  attendance,
  attendanceCodes,
  students,
  classes,
} from "@/lib/schema";
import { requireRole, getTeacherClassIds, getParentStudentIds } from "@/lib/auth";
import {
  generateAttendanceCode,
  redeemDecision,
  redeemMessage,
  type CodeRow,
} from "./code-utils";
import type { SessionUser } from "@/lib/auth";

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

function num(fd: FormData, key: string): number {
  const n = Number(fd.get(key));
  return Number.isFinite(n) ? n : 0;
}

const ATT_STATUSES = ["present", "absent", "leave", "half"] as const;
type AttStatus = (typeof ATT_STATUSES)[number];

function isAttStatus(v: string): v is AttStatus {
  return (ATT_STATUSES as readonly string[]).includes(v);
}

/** Teacher scope: a teacher may only touch their assigned classes. */
async function assertClassAccess(
  user: SessionUser,
  classId: number,
): Promise<void> {
  if (user.role === "teacher") {
    const ids = await getTeacherClassIds(user.id);
    if (!ids.includes(classId)) {
      redirect(
        `/dashboard/attendance?error=${encodeURIComponent(
          "یہ کلاس آپ کو تفویض نہیں ہوئی۔",
        )}`,
      );
    }
  }
}

async function assertClassInSchool(
  user: SessionUser,
  classId: number,
): Promise<boolean> {
  const db = getDb();
  const [cls] = await db
    .select()
    .from(classes)
    .where(
      and(eq(classes.id, classId), eq(classes.schoolId, user.schoolId)),
    )
    .limit(1);
  return !!cls;
}

/** Save the register: one status per student (upsert per student+date). */
export async function saveAttendance(formData: FormData) {
  const user = await requireRole("principal", "admin", "teacher");
  const classId = num(formData, "classId");
  const date = str(formData, "date");
  const fail = (msg: string) =>
    redirect(
      `/dashboard/attendance?classId=${classId}&date=${date}&error=${encodeURIComponent(msg)}`,
    );
  if (!classId || !date) return fail("کلاس اور تاریخ ضروری ہیں۔");
  if (!(await assertClassInSchool(user, classId))) return fail("کلاس نہیں ملی۔");
  await assertClassAccess(user, classId);

  const db = getDb();
  const classStudents = await db
    .select({ id: students.id })
    .from(students)
    .where(
      and(
        eq(students.classId, classId),
        eq(students.schoolId, user.schoolId),
        eq(students.status, "active"),
      ),
    );
  const ids = new Set(classStudents.map((s) => s.id));
  const submitted = formData
    .getAll("studentId")
    .map(Number)
    .filter((id) => ids.has(id));

  for (const studentId of submitted) {
    const status = str(formData, `status-${studentId}`);
    if (!isAttStatus(status)) continue;
    await db
      .insert(attendance)
      .values({
        schoolId: user.schoolId,
        studentId,
        classId,
        date,
        status,
        markedBy: user.id,
      })
      .onConflictDoUpdate({
        target: [attendance.studentId, attendance.date],
        set: { status, markedBy: user.id },
      });
  }
  revalidatePath("/dashboard/attendance");
  redirect(
    `/dashboard/attendance?classId=${classId}&date=${date}&ok=${encodeURIComponent(
      "حاضری محفوظ ہو گئی۔",
    )}`,
  );
}

/** One tap: mark every active student of the class present. */
export async function markAllPresent(formData: FormData) {
  const user = await requireRole("principal", "admin", "teacher");
  const classId = num(formData, "classId");
  const date = str(formData, "date");
  const fail = (msg: string) =>
    redirect(
      `/dashboard/attendance?classId=${classId}&date=${date}&error=${encodeURIComponent(msg)}`,
    );
  if (!classId || !date) return fail("کلاس اور تاریخ ضروری ہیں۔");
  if (!(await assertClassInSchool(user, classId))) return fail("کلاس نہیں ملی۔");
  await assertClassAccess(user, classId);

  const db = getDb();
  const classStudents = await db
    .select({ id: students.id })
    .from(students)
    .where(
      and(
        eq(students.classId, classId),
        eq(students.schoolId, user.schoolId),
        eq(students.status, "active"),
      ),
    );
  for (const s of classStudents) {
    await db
      .insert(attendance)
      .values({
        schoolId: user.schoolId,
        studentId: s.id,
        classId,
        date,
        status: "present",
        markedBy: user.id,
      })
      .onConflictDoUpdate({
        target: [attendance.studentId, attendance.date],
        set: { status: "present", markedBy: user.id },
      });
  }
  revalidatePath("/dashboard/attendance");
  redirect(
    `/dashboard/attendance?classId=${classId}&date=${date}&ok=${encodeURIComponent(
      "سب حاضر لگا دیے گئے۔",
    )}`,
  );
}

/** Teacher generates a fresh 6-digit code for a class+date. */
export async function generateCode(formData: FormData) {
  const user = await requireRole("principal", "admin", "teacher");
  const classId = num(formData, "classId");
  const date = str(formData, "date");
  const fail = (msg: string) =>
    redirect(
      `/dashboard/attendance?classId=${classId}&date=${date}&error=${encodeURIComponent(msg)}`,
    );
  if (!classId || !date) return fail("کلاس اور تاریخ ضروری ہیں۔");
  if (!(await assertClassInSchool(user, classId))) return fail("کلاس نہیں ملی۔");
  await assertClassAccess(user, classId);

  const db = getDb();
  const code = generateAttendanceCode();
  await db
    .insert(attendanceCodes)
    .values({
      classId,
      date,
      code,
      expiresAt: new Date(`${date}T23:59:59`),
      usedByStudentIds: [],
    })
    .onConflictDoUpdate({
      target: [attendanceCodes.classId, attendanceCodes.date],
      set: {
        code,
        expiresAt: new Date(`${date}T23:59:59`),
        usedByStudentIds: [],
      },
    });
  revalidatePath("/dashboard/attendance");
  redirect(
    `/dashboard/attendance?classId=${classId}&date=${date}&ok=${encodeURIComponent(
      `آج کا کوڈ: ${code} — طلبہ اسے درج کر کے حاضر لگا سکتے ہیں۔`,
    )}`,
  );
}

/**
 * Parent redeems a code for one of their linked children.
 * One use per student per day; second attempt returns alreadyMarked.
 */
export async function redeemCode(formData: FormData) {
  const user = await requireRole("parent");
  const studentId = num(formData, "studentId");
  const inputCode = str(formData, "code");
  const fail = (msg: string) =>
    redirect(`/dashboard/attendance?error=${encodeURIComponent(msg)}`);
  if (!studentId) return fail("بچہ چنیں۔");
  if (!inputCode) return fail("کوڈ لکھیں۔");

  const db = getDb();
  const [student] = await db
    .select()
    .from(students)
    .where(
      and(
        eq(students.id, studentId),
        eq(students.schoolId, user.schoolId),
      ),
    )
    .limit(1);
  if (!student) return fail("طالب علم نہیں ملا۔");

  // Parent may only redeem for their own linked children.
  const linked = await getParentStudentIds(user.id);
  if (!linked.includes(studentId)) {
    return fail("یہ بچہ آپ سے منسلک نہیں ہے۔");
  }

  const candidates = await db
    .select()
    .from(attendanceCodes)
    .where(eq(attendanceCodes.code, inputCode));

  const now = new Date();
  let chosen: CodeRow | null = null;
  let chosenDate: string | null = null;
  let outcome: ReturnType<typeof redeemDecision> | null = null;
  for (const c of candidates) {
    const row: CodeRow = {
      code: c.code,
      classId: c.classId,
      expiresAt: c.expiresAt,
      usedByStudentIds: c.usedByStudentIds ?? [],
    };
    const [existing] = await db
      .select()
      .from(attendance)
      .where(
        and(eq(attendance.studentId, studentId), eq(attendance.date, c.date)),
      )
      .limit(1);
    const decision = redeemDecision({
      codeRow: row,
      inputCode,
      studentId,
      studentClassId: student.classId,
      alreadyHasRecord: !!existing,
      now,
    });
    if (decision === "ok") {
      chosen = row;
      chosenDate = c.date;
      outcome = decision;
      break;
    }
    // Keep the most specific failure to report.
    if (!outcome || decision === "alreadyMarked") outcome = decision;
  }
  if (!chosen || outcome !== "ok" || !chosenDate) {
    return fail(redeemMessage(outcome ?? "notFound"));
  }
  const codeDate = chosenDate;

  await db
    .insert(attendance)
    .values({
      schoolId: user.schoolId,
      studentId,
      classId: student.classId,
      date: codeDate,
      status: "present",
      markedBy: user.id,
    })
    .onConflictDoNothing();
  const [codeRow] = await db
    .select()
    .from(attendanceCodes)
    .where(
      and(
        eq(attendanceCodes.classId, student.classId),
        eq(attendanceCodes.date, codeDate),
      ),
    )
    .limit(1);
  if (codeRow && !codeRow.usedByStudentIds.includes(studentId)) {
    await db
      .update(attendanceCodes)
      .set({
        usedByStudentIds: [...codeRow.usedByStudentIds, studentId],
      })
      .where(eq(attendanceCodes.id, codeRow.id));
  }
  revalidatePath("/dashboard/attendance");
  redirect(
    `/dashboard/attendance?ok=${encodeURIComponent(redeemMessage("ok"))}`,
  );
}
