import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { users, schools } from "@/lib/schema";
import { hashPin, isValidPin, createSession } from "@/lib/auth";
import { count } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * First-run setup. Only works when NO users exist yet.
 * Creates the school + the Principal user, then logs them in.
 */
async function setupSchool(formData: FormData) {
  "use server";
  const schoolName = String(formData.get("schoolName") ?? "").trim();
  const principalName = String(formData.get("principalName") ?? "").trim();
  const pin = String(formData.get("pin") ?? "").trim();
  const pin2 = String(formData.get("pin2") ?? "").trim();

  const fail = (msg: string) => redirect(`/setup?error=${encodeURIComponent(msg)}`);
  if (!schoolName) return fail("اسکول کا نام لکھیں۔");
  if (!principalName) return fail("پرنسپل کا نام لکھیں۔");
  if (!isValidPin(pin)) return fail("PIN 4 سے 6 ہندسوں کا ہونا چاہیے۔");
  if (pin !== pin2) return fail("دونوں PIN ایک جیسے نہیں ہیں۔");

  const db = getDb();
  const [{ value }] = await db.select({ value: count() }).from(users);
  if (value > 0) redirect("/login");

  const [school] = await db
    .insert(schools)
    .values({ name: schoolName })
    .returning({ id: schools.id });
  const [user] = await db
    .insert(users)
    .values({
      schoolId: school.id,
      role: "principal",
      name: principalName,
      pinHash: await hashPin(pin),
    })
    .returning({ id: users.id });
  await createSession(user.id);
  redirect("/dashboard");
}

export default async function SetupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const db = getDb();
  const [{ value }] = await db.select({ value: count() }).from(users);
  if (value > 0) redirect("/login");

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-6 p-6">
      <div className="text-center">
        <h1 className="text-3xl font-bold text-emerald-800">پہلی دفعہ سیٹ اپ</h1>
        <p className="mt-2 text-zinc-600">
          یہ نئی ایپ ہے — ابھی کوئی لاگ اِن نہیں ہے۔ نیچے اسکول کا نام اور
          پرنسپل کا نیا PIN لکھیں۔
        </p>
        <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-start text-sm">
          <strong>نوٹ:</strong> یہ ایپ Madrasa OS سے بالکل الگ ہے — اس کا ڈیٹا
          اور لاگ اِن بھی الگ ہے۔ Madrasa OS والا PIN یہاں نہیں چلے گا۔ یہاں جو
          نیا PIN لگے گا، آئندہ اسی سے لاگ اِن ہوگا — اس لیے یاد رکھیں۔
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-800">
          {error}
        </div>
      ) : null}

      <form action={setupSchool} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1">
          <span className="font-semibold">1۔ اسکول کا نام</span>
          <input
            name="schoolName"
            required
            placeholder="مثلاً مدنیہ اسکول سسٹم"
            className="rounded-lg border border-zinc-300 bg-white px-4 py-3"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">2۔ پرنسپل کا نام</span>
          <input
            name="principalName"
            required
            placeholder="مثلاً Naeem Ullah"
            className="rounded-lg border border-zinc-300 bg-white px-4 py-3"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">3۔ نیا PIN (4 سے 6 ہندسے)</span>
          <input
            name="pin"
            required
            inputMode="numeric"
            pattern="[0-9]{4,6}"
            maxLength={6}
            placeholder="••••"
            className="rounded-lg border border-zinc-300 bg-white px-4 py-3"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">4۔ PIN دوبارہ لکھیں</span>
          <input
            name="pin2"
            required
            inputMode="numeric"
            pattern="[0-9]{4,6}"
            maxLength={6}
            placeholder="••••"
            className="rounded-lg border border-zinc-300 bg-white px-4 py-3"
          />
        </label>
        <button
          type="submit"
          className="sticky bottom-4 mt-2 rounded-lg bg-emerald-700 px-6 py-4 text-lg font-bold text-white shadow-lg"
        >
          شروع کریں
        </button>
      </form>
    </main>
  );
}
