// Small client button for window.print() (server components can't take handlers).
"use client";

export function PrintButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="no-print rounded-lg bg-emerald-700 px-5 py-3 font-bold text-white shadow"
    >
      {label}
    </button>
  );
}
