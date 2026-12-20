// School OS — PIN auth + sessions + server-side role scoping.
// PINs are bcrypt hashes, 4-6 digits. 5 wrong PINs -> 15-minute lockout (per user).
// Sessions are DB rows; the token lives in an httpOnly cookie.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { eq, and, gt } from "drizzle-orm";
import { getDb } from "./db";
import { users, sessions, teacherClasses, parentStudents } from "./schema";

export const SESSION_COOKIE = "sos_session";
export const SESSION_DAYS = 30;
export const LOCKOUT_AFTER = 5;
export const LOCKOUT_MINUTES = 15;

export type Role =
  | "principal"
  | "admin"
  | "teacher"
  | "accountant"
  | "parent";

export interface SessionUser {
  id: number;
  schoolId: number;
  role: Role;
  name: string;
  phone: string | null;
}

export async function hashPin(pin: string): Promise<string> {
  return bcrypt.hash(pin, 10);
}

export async function verifyPin(pin: string, hash: string): Promise<boolean> {
  return bcrypt.compare(pin, hash);
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

export async function createSession(userId: number): Promise<string> {
  const db = getDb();
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db.insert(sessions).values({ userId, token, expiresAt });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
  return token;
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    try {
      await getDb().delete(sessions).where(eq(sessions.token, token));
    } catch {
      // DB down: still clear the cookie.
    }
  }
  jar.delete(SESSION_COOKIE);
}

export async function getSession(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const db = getDb();
    const rows = await db
      .select({
        id: users.id,
        schoolId: users.schoolId,
        role: users.role,
        name: users.name,
        phone: users.phone,
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(
        and(eq(sessions.token, token), gt(sessions.expiresAt, new Date())),
      )
      .limit(1);
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      id: r.id,
      schoolId: r.schoolId,
      role: r.role as Role,
      name: r.name,
      phone: r.phone,
    };
  } catch {
    return null;
  }
}

/** Redirect to /login unless the session role is one of the allowed roles. */
export async function requireRole(...roles: Role[]): Promise<SessionUser> {
  const user = await getSession();
  if (!user || !roles.includes(user.role)) redirect("/login");
  return user;
}

export async function recordFailedPin(userId: number): Promise<void> {
  const db = getDb();
  const [u] = await db
    .select({ failedAttempts: users.failedAttempts })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const attempts = (u?.failedAttempts ?? 0) + 1;
  const lockedUntil =
    attempts >= LOCKOUT_AFTER
      ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000)
      : null;
  await db
    .update(users)
    .set({ failedAttempts: attempts, lockedUntil })
    .where(eq(users.id, userId));
}

export async function clearFailedPin(userId: number): Promise<void> {
  await getDb()
    .update(users)
    .set({ failedAttempts: 0, lockedUntil: null })
    .where(eq(users.id, userId));
}

export function isLocked(lockedUntil: Date | null): boolean {
  return !!lockedUntil && lockedUntil.getTime() > Date.now();
}

/** Class IDs a teacher may see (server-side scope). Empty = none. */
export async function getTeacherClassIds(userId: number): Promise<number[]> {
  const db = getDb();
  const rows = await db
    .select({ classId: teacherClasses.classId })
    .from(teacherClasses)
    .where(eq(teacherClasses.teacherId, userId));
  return rows.map((r) => r.classId);
}

/** Student IDs a parent may see (server-side scope). Empty = none. */
export async function getParentStudentIds(userId: number): Promise<number[]> {
  const db = getDb();
  const rows = await db
    .select({ studentId: parentStudents.studentId })
    .from(parentStudents)
    .where(eq(parentStudents.parentId, userId));
  return rows.map((r) => r.studentId);
}
