import { redirect } from "next/navigation";
import { getDb, hasDb } from "@/lib/db";
import { users } from "@/lib/schema";
import { getSession } from "@/lib/auth";
import { count } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * Root route: decides where the user goes.
 * - No DATABASE_URL -> plain "not configured" page (never a crash).
 * - No users yet -> first-run setup.
 * - Logged in -> dashboard. Otherwise -> login.
 */
export default async function Home() {
  if (!hasDb()) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="text-3xl font-bold text-emerald-800">School OS</h1>
        <p className="text-lg">
          DATABASE_URL set nahi hai. Pehle <code>.env.local</code> mein
          Postgres connection lagayein, phir <code>npm run db:push</code>{" "}
          chalakar dobara kholein.
        </p>
      </main>
    );
  }

  // NOTE: redirect() works by throwing, so it must NEVER be inside the
  // try/catch below — the catch would swallow it and render the error page.
  let userCount: number | null = null;
  let dbError: Error | null = null;
  try {
    const db = getDb();
    const [{ value }] = await db.select({ value: count() }).from(users);
    userCount = value;
  } catch (e) {
    dbError = e instanceof Error ? e : new Error("Database error");
  }
  if (dbError) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="text-3xl font-bold text-emerald-800">School OS</h1>
        <p className="text-lg">
          Database se rabta nahi ho saka. Postgres chal raha hai ya nahi check
          karein, phir dobara koshish karein.
        </p>
        <p className="text-sm text-zinc-500">{dbError.message}</p>
        <a
          href="/"
          className="rounded-lg bg-emerald-700 px-6 py-3 text-white"
        >
          دوبارہ کوشش کریں
        </a>
      </main>
    );
  }
  if (userCount === 0) redirect("/setup");
  const session = await getSession();
  if (session) redirect("/dashboard");
  redirect("/login");
}
