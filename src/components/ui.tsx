// School OS — small shared UI primitives (Tailwind, RTL-safe).
import type { ReactNode } from "react";
import Link from "next/link";

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle ? <p className="text-zinc-600">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-zinc-200">
      {children}
    </div>
  );
}

export function Alert({
  tone,
  children,
}: {
  tone: "info" | "warn" | "error" | "ok";
  children: ReactNode;
}) {
  const tones = {
    info: "border-sky-300 bg-sky-50 text-sky-900",
    warn: "border-amber-300 bg-amber-50 text-amber-900",
    error: "border-red-300 bg-red-50 text-red-900",
    ok: "border-emerald-300 bg-emerald-50 text-emerald-900",
  } as const;
  return (
    <div className={`rounded-lg border p-4 text-sm ${tones[tone]}`}>
      {children}
    </div>
  );
}

export function EmptyState({ text }: { text: string }) {
  return <p className="py-6 text-center text-zinc-500">{text}</p>;
}

export function PrimaryButton({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="inline-block rounded-lg bg-emerald-700 px-5 py-3 font-bold text-white shadow"
    >
      {children}
    </Link>
  );
}

export function SubmitButton({ label }: { label: string }) {
  return (
    <button
      type="submit"
      className="rounded-lg bg-emerald-700 px-6 py-3 font-bold text-white shadow"
    >
      {label}
    </button>
  );
}

export function TextField({
  label,
  ...props
}: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1">
      <span className="font-semibold">{label}</span>
      <input
        {...props}
        className="rounded-lg border border-zinc-300 bg-white px-4 py-3"
      />
    </label>
  );
}
