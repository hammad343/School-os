"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { users } from "@/lib/schema";
import {
  verifyPin,
  createSession,
  recordFailedPin,
  clearFailedPin,
  isLocked,
} from "@/lib/auth";

/** PIN login. 5 wrong PINs -> 15-minute lockout. */
export async function loginAction(formData: FormData) {
  const userId = Number(formData.get("userId"));
  const pin = String(formData.get("pin") ?? "").trim();
  const fail = (msg: string) =>
    redirect(`/login?error=${encodeURIComponent(msg)}`);
  if (!userId || !pin) return fail("صارف اور PIN دونوں چاہیے۔");

  const db = getDb();
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) return fail("صارف نہیں ملا۔");
  if (isLocked(user.lockedUntil)) {
    return fail("5 غلط PIN کے بعد 15 منٹ کا لاک لگا ہے۔ تھوڑی دیر بعد کوشش کریں۔");
  }
  const ok = await verifyPin(pin, user.pinHash);
  if (!ok) {
    await recordFailedPin(user.id);
    return fail("غلط PIN ہے۔");
  }
  await clearFailedPin(user.id);
  await createSession(user.id);
  redirect("/dashboard");
}
