"use client";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-lg bg-emerald-700 px-5 py-3 font-bold text-white shadow"
    >
      کارڈ پرنٹ کریں
    </button>
  );
}
