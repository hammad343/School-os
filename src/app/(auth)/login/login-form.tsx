"use client";

import { useState } from "react";
import { loginAction } from "./actions";

export interface LoginUser {
  id: number;
  role: string;
  name: string;
  phone: string | null;
}

const ROLE_LABELS: Record<string, string> = {
  principal: "پرنسپل",
  admin: "ایڈمن",
  teacher: "استاد",
  accountant: "اکاؤنٹنٹ",
  parent: "والدین",
};

export default function LoginForm({ users }: { users: LoginUser[] }) {
  const roles = ["principal", "admin", "teacher", "accountant", "parent"].filter(
    (r) => users.some((u) => u.role === r),
  );
  const [role, setRole] = useState(roles[0] ?? "principal");
  const [userId, setUserId] = useState<number | null>(null);
  const inRole = users.filter((u) => u.role === role);

  return (
    <form action={loginAction} className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {roles.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => {
              setRole(r);
              setUserId(null);
            }}
            className={`rounded-full px-4 py-2 font-semibold ${
              role === r
                ? "bg-emerald-700 text-white"
                : "bg-white text-emerald-800 ring-1 ring-emerald-300"
            }`}
          >
            {ROLE_LABELS[r] ?? r}
          </button>
        ))}
      </div>

      <label className="flex flex-col gap-1">
        <span className="font-semibold">نام چنیں</span>
        <select
          name="userId"
          required
          value={userId ?? ""}
          onChange={(e) => setUserId(Number(e.target.value))}
          className="rounded-lg border border-zinc-300 bg-white px-4 py-3"
        >
          <option value="" disabled>
            — چنیں —
          </option>
          {inRole.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
              {u.phone ? ` (${u.phone})` : ""}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1">
        <span className="font-semibold">PIN لکھیں</span>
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

      <button
        type="submit"
        className="rounded-lg bg-emerald-700 px-6 py-4 text-lg font-bold text-white shadow-lg"
      >
        لاگ اِن
      </button>
    </form>
  );
}
