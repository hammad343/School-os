import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { users, schools } from "@/lib/schema";
import { count } from "drizzle-orm";
import LoginForm, { type LoginUser } from "./login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const db = getDb();
  const [{ value }] = await db.select({ value: count() }).from(users);
  if (value === 0) redirect("/setup");

  const [school] = await db.select().from(schools).limit(1);
  const list: LoginUser[] = await db
    .select({ id: users.id, role: users.role, name: users.name, phone: users.phone })
    .from(users)
    .orderBy(users.role, users.name);

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-6 p-6">
      <div className="text-center">
        <h1 className="text-3xl font-bold text-emerald-800">
          {school?.name ?? "School OS"}
        </h1>
        <p className="mt-2 text-zinc-600">
          اپنا کردار چنیں، نام چنیں، PIN لکھیں۔
        </p>
      </div>

      {error ? (
        <div className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-800">
          {error}
        </div>
      ) : null}

      <LoginForm users={list} />
    </main>
  );
}
